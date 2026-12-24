"""Universal genotype file parser and canonical converter.

Converts uploaded PGx genotype files in any supported format into canonical
forward-strand DNA letter records ``CanonicalRecord`` without any hardcoded
genes, rsIDs, sample IDs, or counts. All reference metadata (variant positions,
ref/alt bases, retired rsID mappings, non-SNV flags) comes from the database.
"""

from __future__ import annotations

import abc
import csv
import datetime
import gzip
import hashlib
import io
import json
import logging
import os
import re
import uuid
import zipfile
from dataclasses import dataclass, field
from typing import Any, Optional, Sequence

from sqlalchemy import text

logger = logging.getLogger(__name__)

_MAX_INPUT_BYTES = 50 * 1024 * 1024
_MAX_DECOMPRESSED_BYTES = 200 * 1024 * 1024
_NOCALL_TOKENS: frozenset[str] = frozenset(
    {"", ".", "./.", ".|.", "--", "-", "NN", "NC", "NO CALL", "NOCALL", "NO-CALL", "NA", "N/A", "?", "00", "II", "DD", "DI", "ID"}
)
_COMPLEMENT: dict[str, str] = {"A": "T", "T": "A", "C": "G", "G": "C"}
_ACGT: frozenset[str] = frozenset({"A", "C", "G", "T"})
_NON_SNV_TYPES: frozenset[str] = frozenset({"deletion", "insertion", "indel", "repeat", "cnv", "structural"})

_EMBEDDED_RSID_RE = re.compile(r"(?<![a-z0-9])(rs\d+)(?![a-z0-9])", re.IGNORECASE)
_REPLICATE_SUFFIX_RE = re.compile(r"^(?:[A-Za-z0-9._-]+:)?(rs\d+)(?:[._-][A-Za-z0-9_]+)?$", re.IGNORECASE)

ALLOWED_AI_COLUMN_ROLES: frozenset[str] = frozenset(
    {"rsid", "chrom", "pos", "ref", "alt", "genotype", "allele1", "allele2", "sample_id", "ignore"}
)

_ID_HEADER_ALIASES: frozenset[str] = frozenset(
    {"id", "rsid", "rs_id", "snp", "snp_id", "snp name", "snp_name", "marker", "marker_id", "name", "variant", "variant_id"}
)
_GT_HEADER_ALIASES: frozenset[str] = frozenset(
    {"genotype", "gt", "call", "dosage", "alleles", "result", "plus.minus.alleles", "sample.plus.minus.alleles"}
)
_A1_HEADER_ALIASES: frozenset[str] = frozenset(
    {"allele1", "allele_1", "a1", "allele1 - forward", "allele1 - plus", "allele1 - top", "allele1 - ab"}
)
_A2_HEADER_ALIASES: frozenset[str] = frozenset(
    {"allele2", "allele_2", "a2", "allele2 - forward", "allele2 - plus", "allele2 - top", "allele2 - ab"}
)
_CHROM_HEADER_ALIASES: frozenset[str] = frozenset({"chrom", "chr", "chromosome"})
_POS_HEADER_ALIASES: frozenset[str] = frozenset({"pos", "position", "bp", "mapinfo"})
_REF_HEADER_ALIASES: frozenset[str] = frozenset({"ref", "ref_allele", "reference"})
_ALT_HEADER_ALIASES: frozenset[str] = frozenset({"alt", "alt_allele", "alternate"})
_SAMPLE_HEADER_ALIASES: frozenset[str] = frozenset({"sample_id", "sample", "iid", "individual_id"})


@dataclass(frozen=True)
class StrandConventionSpec:
    format_id: str
    strand_mode: str
    fixed_forward: bool
    spec_url: str
    description: str


FORMAT_STRAND_SPECS: dict[str, StrandConventionSpec] = {
    "vcf": StrandConventionSpec(
        format_id="vcf",
        strand_mode="forward_ref_alt",
        fixed_forward=True,
        spec_url="https://samtools.github.io/hts-specs/VCFv4.3.pdf",
        description="VCF v4.x specifies REF/ALT on the reference forward (+) strand.",
    ),
    "vcf_gz": StrandConventionSpec(
        format_id="vcf_gz",
        strand_mode="forward_ref_alt",
        fixed_forward=True,
        spec_url="https://samtools.github.io/hts-specs/VCFv4.3.pdf",
        description="Gzipped VCF v4.x specifies REF/ALT on the reference forward (+) strand.",
    ),
    "23andme": StrandConventionSpec(
        format_id="23andme",
        strand_mode="forward_plus",
        fixed_forward=True,
        spec_url="https://customercare.23andme.com/hc/en-us/articles/212196868-Accessing-Your-Raw-Genetic-Data",
        description="23andMe raw data exports are oriented to the GRCh37 forward (+) strand.",
    ),
    "ancestrydna": StrandConventionSpec(
        format_id="ancestrydna",
        strand_mode="forward_plus",
        fixed_forward=True,
        spec_url="https://support.ancestry.com/s/article/AncestryDNA-Raw-Data",
        description="AncestryDNA raw data exports report alleles on the forward (+) strand.",
    ),
    "illumina_final_report_forward": StrandConventionSpec(
        format_id="illumina_final_report_forward",
        strand_mode="forward_plus",
        fixed_forward=True,
        spec_url="https://knowledge.illumina.com/microarray/general/microarray-general-reference_material-list/000007314",
        description="Illumina GenomeStudio Forward/Plus columns report alleles on forward/plus strand.",
    ),
    "illumina_final_report_top": StrandConventionSpec(
        format_id="illumina_final_report_top",
        strand_mode="top_bot_unspecified_plus",
        fixed_forward=False,
        spec_url="https://knowledge.illumina.com/microarray/general/microarray-general-reference_material-list/000007314",
        description="Illumina TOP/BOT convention does not guarantee forward strand; palindromic SNPs require explicit strand.",
    ),
    "illumina_plus_minus": StrandConventionSpec(
        format_id="illumina_plus_minus",
        strand_mode="mixed_unspecified",
        fixed_forward=False,
        spec_url="https://knowledge.illumina.com/microarray/general/microarray-general-reference_material-list/000007314",
        description="Illumina Plus/Minus exports require explicit forward/plus declaration for A/T or C/G palindromic SNPs.",
    ),
    "plink_tped": StrandConventionSpec(
        format_id="plink_tped",
        strand_mode="unspecified",
        fixed_forward=False,
        spec_url="https://www.cog-genomics.org/plink/1.9/formats#tped",
        description="PLINK TPED has no intrinsic strand metadata; palindromic SNPs are withheld unless strand is declared.",
    ),
    "plink_ped_map": StrandConventionSpec(
        format_id="plink_ped_map",
        strand_mode="unspecified",
        fixed_forward=False,
        spec_url="https://www.cog-genomics.org/plink/1.9/formats#ped",
        description="PLINK PED/MAP has no intrinsic strand metadata; palindromic SNPs are withheld unless strand is declared.",
    ),
    "delimited_letters": StrandConventionSpec(
        format_id="delimited_letters",
        strand_mode="unspecified",
        fixed_forward=False,
        spec_url="https://www.ncbi.nlm.nih.gov/snp/docs/rs_json/",
        description="Generic delimited letter exports lack guaranteed strand metadata unless header declares +/forward.",
    ),
    "numeric_dosage": StrandConventionSpec(
        format_id="numeric_dosage",
        strand_mode="declared_or_companion",
        fixed_forward=False,
        spec_url="internal://pgx_dosage_declaration_policy",
        description="Numeric 0/1/2 dosage counts require user-declared allele or 100%-concordant companion letters file.",
    ),
    "excel_letters": StrandConventionSpec(
        format_id="excel_letters",
        strand_mode="unspecified",
        fixed_forward=False,
        spec_url="https://www.ncbi.nlm.nih.gov/snp/docs/rs_json/",
        description="Excel letter exports lack guaranteed strand metadata unless header declares +/forward.",
    ),
    "json": StrandConventionSpec(
        format_id="json",
        strand_mode="unspecified",
        fixed_forward=False,
        spec_url="https://www.ncbi.nlm.nih.gov/snp/docs/rs_json/",
        description="JSON exports lack guaranteed strand metadata unless payload declares forward/plus strand.",
    ),
}


class UniversalParseError(ValueError):
    def __init__(self, message: str, *, error_code: str = "PARSE_ERROR", details: Optional[dict[str, Any]] = None):
        super().__init__(message)
        self.error_code = error_code
        self.details = details or {}


class EmptyGenotypeFileError(UniversalParseError):
    def __init__(self, message: str = "The uploaded genotype file is empty or contains no rows."):
        super().__init__(message, error_code="EMPTY_FILE")


class EncodingUnknownError(UniversalParseError):
    def __init__(
        self,
        message: str = (
            "encoding unknown: numeric dosage values (0/1/2) cannot be converted without an explicit "
            "counted-allele declaration ('alt' or 'ref') or a concordant companion letters file."
        ),
        details: Optional[dict[str, Any]] = None,
    ):
        super().__init__(message, error_code="ENCODING_UNKNOWN", details=details)


class EncodingDiscordanceError(UniversalParseError):
    def __init__(self, message: str, *, discordant_loci: list[dict[str, Any]]):
        super().__init__(message, error_code="ENCODING_DISCORDANT", details={"discordant_loci": discordant_loci})
        self.discordant_loci = discordant_loci


class GenomeBuildAmbiguousError(UniversalParseError):
    def __init__(self, message: str, *, details: Optional[dict[str, Any]] = None):
        super().__init__(message, error_code="BUILD_AMBIGUOUS", details=details)


class MultiSampleSelectionRequiredError(UniversalParseError):
    def __init__(self, samples: list[str]):
        super().__init__(
            f"Multiple samples detected ({len(samples)}): specify which sample to analyze or request multi-sample batch conversion.",
            error_code="MULTI_SAMPLE_REQUIRED",
            details={"samples": samples},
        )
        self.samples = samples


class ColumnMappingRequiredError(UniversalParseError):
    def __init__(self, message: str, *, headers: list[str], masked_rows: list[list[str]]):
        super().__init__(
            message,
            error_code="MAPPING_REQUIRED",
            details={"headers": headers, "masked_rows": masked_rows, "allowed_roles": sorted(ALLOWED_AI_COLUMN_ROLES)},
        )
        self.headers = headers
        self.masked_rows = masked_rows


class InvalidMappingError(UniversalParseError):
    def __init__(self, message: str):
        super().__init__(message, error_code="INVALID_MAPPING")


@dataclass(frozen=True)
class MasterVariantSpec:
    variant_id: int
    gene_symbol: str
    rsid: str
    chrom: str
    pos_grch37: Optional[int]
    pos_grch38: Optional[int]
    ref_allele: str
    alt_allele: str
    variant_type: str
    is_structural_or_cnv: bool
    allele_equivalence_verified: bool
    defining_alleles: tuple[str, ...] = ()
    forward_ref_grch37: Optional[str] = None
    forward_ref_grch38: Optional[str] = None
    forward_alts_grch37: tuple[str, ...] = ()
    forward_alts_grch38: tuple[str, ...] = ()
    forward_strand_verified: bool = False
    alt_frequency: Optional[float] = None


@dataclass(frozen=True)
class RetiredRsidEntry:
    retired_rsid: str
    canonical_rsid: str
    variant_class: str
    allele_equivalence_verified: bool


@dataclass
class VariantReferenceIndex:
    variants: list[MasterVariantSpec]
    retired_map: dict[str, RetiredRsidEntry]
    by_rsid: dict[str, MasterVariantSpec] = field(init=False)
    by_grch37: dict[tuple[str, int], list[MasterVariantSpec]] = field(init=False)
    by_grch38: dict[tuple[str, int], list[MasterVariantSpec]] = field(init=False)

    def __post_init__(self) -> None:
        self.by_rsid = {}
        self.by_grch37 = {}
        self.by_grch38 = {}
        for v in self.variants:
            r = v.rsid.strip().lower()
            self.by_rsid[r] = v
            c = _normalize_chrom(v.chrom)
            if v.pos_grch37 is not None and c:
                self.by_grch37.setdefault((c, int(v.pos_grch37)), []).append(v)
            if v.pos_grch38 is not None and c:
                self.by_grch38.setdefault((c, int(v.pos_grch38)), []).append(v)


def load_variant_catalog_sync(conn, release_id: Optional[int] = None) -> VariantReferenceIndex:
    """Load master_variants and retired_rsid_mappings from PostgreSQL cleanly."""
    if release_id is None:
        rel_row = conn.execute(
            text("SELECT id FROM knowledge_releases WHERE is_active = TRUE ORDER BY id DESC LIMIT 1")
        ).mappings().first()
        release_id = int(rel_row["id"]) if rel_row else None

    ret_rows = conn.execute(
        text(
            "SELECT LOWER(retired_rsid) AS retired_rsid, LOWER(canonical_rsid) AS canonical_rsid, "
            "COALESCE(variant_class, 'snv') AS variant_class, "
            "COALESCE(allele_equivalence_verified, FALSE) AS allele_equivalence_verified "
            "FROM retired_rsid_mappings"
        )
    ).mappings().all()
    retired_map = {
        str(r["retired_rsid"]): RetiredRsidEntry(
            retired_rsid=str(r["retired_rsid"]),
            canonical_rsid=str(r["canonical_rsid"]),
            variant_class=str(r["variant_class"]),
            allele_equivalence_verified=bool(r["allele_equivalence_verified"]),
        )
        for r in ret_rows
        if r.get("retired_rsid") and r.get("canonical_rsid")
    }
    unverified_canonical = {e.canonical_rsid for e in retired_map.values() if not e.allele_equivalence_verified}

    where_sql = "WHERE mv.release_id = :rid" if release_id is not None else ""
    params = {"rid": release_id} if release_id is not None else {}
    v_rows = conn.execute(
        text(
            f"SELECT mv.id, mv.gene_symbol, LOWER(mv.rsid) AS rsid, COALESCE(mv.chrom, '') AS chrom, "
            f"mv.pos_grch37, mv.pos_grch38, UPPER(COALESCE(mv.ref_allele, '')) AS ref_allele, "
            f"UPPER(COALESCE(mv.alt_allele, '')) AS alt_allele, "
            f"LOWER(COALESCE(mv.variant_type, 'snv')) AS variant_type, "
            f"mv.forward_ref_grch37, mv.forward_ref_grch38, mv.forward_alts_grch37, mv.forward_alts_grch38, "
            f"COALESCE(mv.forward_strand_verified, FALSE) AS forward_strand_verified, "
            f"COALESCE(mv.is_structural_or_cnv, FALSE) AS is_structural_or_cnv, "
            f"(SELECT SUM(ma.frequency_global) FROM allele_variant_map avm "
            f"JOIN master_alleles ma ON ma.id = avm.allele_id "
            f"WHERE avm.variant_id = mv.id AND ma.release_id = mv.release_id "
            f"AND UPPER(COALESCE(avm.defining_allele,'')) = UPPER(COALESCE(mv.alt_allele,''))) AS alt_frequency "
            f"FROM master_variants mv {where_sql} ORDER BY mv.id"
        ),
        params,
    ).mappings().all()

    # Defining (effect) alleles per variant from allele_variant_map, used to
    # verify numeric-dosage counted-allele declarations per rsID.
    defining_by_variant: dict[int, set[str]] = {}
    avm_where = "WHERE ma.release_id = :rid" if release_id is not None else ""
    avm_params = {"rid": release_id} if release_id is not None else {}
    for ar in conn.execute(
        text(
            "SELECT avm.variant_id, UPPER(COALESCE(avm.defining_allele, '')) AS defining_allele "
            f"FROM allele_variant_map avm JOIN master_alleles ma ON ma.id = avm.allele_id {avm_where}"
        ),
        avm_params,
    ).mappings().all():
        if ar.get("defining_allele"):
            defining_by_variant.setdefault(int(ar["variant_id"]), set()).add(str(ar["defining_allele"]).strip().upper())

    specs = [
        MasterVariantSpec(
            variant_id=int(r["id"]),
            gene_symbol=str(r["gene_symbol"]),
            rsid=str(r["rsid"]).strip().lower(),
            chrom=_normalize_chrom(str(r["chrom"] or "")),
            pos_grch37=int(r["pos_grch37"]) if r["pos_grch37"] is not None else None,
            pos_grch38=int(r["pos_grch38"]) if r["pos_grch38"] is not None else None,
            ref_allele=str(r["ref_allele"] or "").strip().upper(),
            alt_allele=str(r["alt_allele"] or "").strip().upper(),
            variant_type=str(r["variant_type"] or "snv").strip().lower(),
            is_structural_or_cnv=bool(r["is_structural_or_cnv"]),
            allele_equivalence_verified=str(r["rsid"]).strip().lower() not in unverified_canonical,
            defining_alleles=tuple(sorted(defining_by_variant.get(int(r["id"]), set()))),
            forward_ref_grch37=(str(r["forward_ref_grch37"]).strip().upper() or None) if r.get("forward_ref_grch37") else None,
            forward_ref_grch38=(str(r["forward_ref_grch38"]).strip().upper() or None) if r.get("forward_ref_grch38") else None,
            forward_alts_grch37=tuple(str(x).strip().upper() for x in (r.get("forward_alts_grch37") or [])),
            forward_alts_grch38=tuple(str(x).strip().upper() for x in (r.get("forward_alts_grch38") or [])),
            forward_strand_verified=bool(r.get("forward_strand_verified")),
            alt_frequency=(float(r["alt_frequency"]) if r.get("alt_frequency") is not None else None),
        )
        for r in v_rows
    ]
    return VariantReferenceIndex(variants=specs, retired_map=retired_map)


@dataclass(frozen=True)
class RawVariantRow:
    row_number: int
    raw_variant_id: str
    rsid_token: Optional[str] = None
    embedded_rsid: Optional[str] = None
    chrom: Optional[str] = None
    pos: Optional[int] = None
    ref: Optional[str] = None
    alt: Optional[str] = None
    allele1: Optional[str] = None
    allele2: Optional[str] = None
    dosage_value: Optional[int] = None
    phased: bool = False
    is_no_call: bool = False
    raw_genotype: str = ""
    sample_id_label: str = "SAMPLE_1"
    row_flags: tuple[str, ...] = ()


@dataclass
class ParsedFormatOutput:
    source_format: str
    source_encoding: str
    strand_convention: StrandConventionSpec
    genome_build: Optional[str]
    explicit_strand_forward: bool
    samples: dict[str, list[RawVariantRow]]
    total_data_rows: int = 0
    blank_lines_skipped: int = 0
    non_rs_rows: int = 0
    warnings: list[str] = field(default_factory=list)
    extra_columns_ignored: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class CanonicalRecord:
    """Canonical internal record defined by Addendum 2 A1."""

    sample_id: str
    rsid: Optional[str]
    chrom: Optional[str]
    pos: Optional[int]
    genome_build: Optional[str]
    allele1: Optional[str]
    allele2: Optional[str]
    phased: bool
    source_format: str
    source_encoding: str
    qc_flags: tuple[str, ...]
    raw_variant_id: str = ""
    raw_genotype: Optional[str] = None
    master_variant_id: Optional[int] = None
    matched_by: str = "unmatched"
    call_status: str = "no_call"  # called | no_call | unmatched
    alt_allele_count: Optional[int] = None
    row_number: Optional[int] = None
    counted_allele: Optional[str] = None
    interpretation: Optional[str] = None


@dataclass
class SampleConversionResult:
    sample_id: str
    sample_label: str
    file_sha256: str
    source_format: str
    source_encoding: str
    genome_build: Optional[str]
    strand_convention: str
    strand_spec_url: str
    convention_verified: bool
    dosage_counted_allele: Optional[str]
    mapping_id: Optional[int]
    records: list[CanonicalRecord]
    matched_by_rsid: dict[str, CanonicalRecord]
    total_data_rows: int
    rows_parsed: int
    matched_count: int
    unmatched_count: int
    called_count: int
    no_call_count: int
    non_rs_rows: int
    blank_lines_skipped: int
    duplicate_identical_count: int
    discordant_duplicates: list[dict[str, Any]]
    match_by_method: dict[str, int]
    call_rate: float
    match_rate: float
    low_coverage_banner: bool
    warnings: list[str]
    counted_allele_verification: dict[str, Any] = field(default_factory=dict)

    def to_audit_dict(self) -> dict[str, Any]:
        return {
            "sample_id": self.sample_id,
            "sample_label": self.sample_label,
            "file_sha256": self.file_sha256,
            "source_format": self.source_format,
            "source_encoding": self.source_encoding,
            "genome_build": self.genome_build,
            "strand_convention": self.strand_convention,
            "strand_spec_url": self.strand_spec_url,
            "convention_verified": self.convention_verified,
            "dosage_counted_allele": self.dosage_counted_allele,
            "mapping_id": self.mapping_id,
            "total_data_rows": self.total_data_rows,
            "rows_parsed": self.rows_parsed,
            "matched_count": self.matched_count,
            "unmatched_count": self.unmatched_count,
            "called_count": self.called_count,
            "no_call_count": self.no_call_count,
            "non_rs_rows": self.non_rs_rows,
            "blank_lines_skipped": self.blank_lines_skipped,
            "duplicate_identical_count": self.duplicate_identical_count,
            "discordant_duplicates": list(self.discordant_duplicates),
            "match_by_method": dict(self.match_by_method),
            "call_rate": round(self.call_rate, 6),
            "match_rate": round(self.match_rate, 6),
            "low_coverage_banner": self.low_coverage_banner,
            "warnings": list(self.warnings),
            "counted_allele_verification": self.counted_allele_verification,
            "record_provenance": [
                {
                    "rsid": r.rsid,
                    "row_number": r.row_number,
                    "raw_variant_id": r.raw_variant_id,
                    "raw_genotype": r.raw_genotype,
                    "interpretation": r.interpretation,
                    "counted_allele": r.counted_allele,
                    "matched_by": r.matched_by,
                    "call_status": r.call_status,
                    "qc_flags": list(r.qc_flags),
                }
                for r in self.records
            ],
        }


def _normalize_chrom(chrom: str) -> str:
    c = (chrom or "").strip()
    if c.lower().startswith("chr"):
        c = c[3:]
    c_up = c.upper()
    if c_up in ("MT", "M"):
        return "MT"
    return c_up


def _clean_cell(val: Any) -> str:
    s = "" if val is None else str(val).strip()
    if len(s) >= 2 and s[0] == s[-1] and s[0] in ('"', "'"):
        s = s[1:-1].strip()
    return s


SUPPORTED_UPLOAD_CONFIG: dict[str, Any] = {
    "extensions": [
        ".txt",
        ".csv",
        ".tsv",
        ".vcf",
        ".vcf.gz",
        ".gz",
        ".xlsx",
        ".xls",
        ".ped",
        ".map",
        ".tped",
        ".tfam",
        ".json",
    ],
    "unsupported_extensions": [".fastq", ".fq"],
    "max_file_size_bytes": _MAX_INPUT_BYTES,
    "max_file_size_mb": 50,
    "accept": ".txt,.csv,.tsv,.vcf,.vcf.gz,.gz,.xlsx,.xls,.ped,.map,.tped,.tfam,.json",
}


def parse_locale_decimal(raw: Any) -> Optional[float]:
    """Parse decimal-point or decimal-comma numbers (e.g. '1,5' -> 1.5, '1.234,56' -> 1234.56)."""
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        return float(raw)
    s = str(raw).strip().replace("\u00a0", "").replace(" ", "")
    if not s:
        return None
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        if s.count(",") == 1:
            s = s.replace(",", ".")
        else:
            s = s.replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


def _detect_bomless_utf16(payload: bytes) -> Optional[str]:
    sample = payload[:4096]
    if len(sample) < 4 or b"\x00" not in sample:
        return None
    even = sample[0::2]
    odd = sample[1::2]
    n = max(1, len(odd))
    even_null_ratio = even.count(0) / max(1, len(even))
    odd_null_ratio = odd.count(0) / n
    if odd_null_ratio >= 0.25 and even_null_ratio <= 0.05:
        return "utf-16-le"
    if even_null_ratio >= 0.25 and odd_null_ratio <= 0.05:
        return "utf-16-be"
    return None


def _decode_and_decompress(raw_bytes: bytes, filename: str = "") -> tuple[str, bool, Optional[bytes]]:
    """Return (decoded_text_or_empty_for_binary, was_gzipped, excel_bytes)."""
    if not raw_bytes:
        raise EmptyGenotypeFileError()
    if len(raw_bytes) > _MAX_INPUT_BYTES:
        raise UniversalParseError("Uploaded file exceeds 50 MB limit.", error_code="FILE_TOO_LARGE")

    was_gzip = False
    payload = raw_bytes
    if raw_bytes[:2] == b"\x1f\x8b" or (filename or "").lower().endswith(".gz"):
        try:
            payload = gzip.decompress(raw_bytes)
        except Exception as exc:
            raise UniversalParseError(f"Invalid gzip archive: {exc}", error_code="CORRUPT_GZIP") from exc
        if len(payload) > _MAX_DECOMPRESSED_BYTES:
            raise UniversalParseError("Decompressed payload exceeds 200 MB safety limit.", error_code="FILE_TOO_LARGE")
        was_gzip = True

    if not payload:
        raise EmptyGenotypeFileError()

    if payload[:4] == b"PK\x03\x04" or payload[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        return "", was_gzip, payload

    bomless_u16 = _detect_bomless_utf16(payload)
    if payload.startswith(b"\xff\xfe") or payload.startswith(b"\xfe\xff"):
        text_data = payload.decode("utf-16", errors="replace")
    elif bomless_u16 is not None:
        text_data = payload.decode(bomless_u16, errors="replace")
    elif payload.startswith(b"\xef\xbb\xbf"):
        text_data = payload.decode("utf-8-sig", errors="replace")
    else:
        text_data = None
        for enc in ("utf-8", "cp1252", "latin-1"):
            try:
                text_data = payload.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        if text_data is None:
            text_data = payload.decode("latin-1", errors="replace")

    text_data = text_data.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    if not text_data.strip():
        raise EmptyGenotypeFileError()
    return text_data, was_gzip, None


def _extract_rsid_and_embedded(raw_id: str) -> tuple[Optional[str], Optional[str]]:
    """Return (exact_rsid, embedded_rsid) after whitespace/quote trim."""
    cleaned = _clean_cell(raw_id)
    if not cleaned:
        return None, None
    low = cleaned.lower()
    if re.fullmatch(r"rs\d+", low):
        return low, None
    rep_m = _REPLICATE_SUFFIX_RE.match(cleaned)
    if rep_m:
        return None, rep_m.group(1).lower()
    emb_m = _EMBEDDED_RSID_RE.search(cleaned)
    if emb_m:
        return None, emb_m.group(1).lower()
    return None, None


def _detect_build_from_header_lines(lines: Sequence[str]) -> Optional[str]:
    joined = "\n".join(lines[:120]).lower()
    has38 = any(tok in joined for tok in ("grch38", "hg38", "b38", "build 38"))
    has37 = any(tok in joined for tok in ("grch37", "hg19", "b37", "build 37"))
    if has38 and has37:
        return "AMBIGUOUS"  # Round 13 (c): conflicting declarations -> no position matching
    if has38:
        return "GRCh38"
    if has37:
        return "GRCh37"
    return None


def _detect_explicit_forward_header(lines: Sequence[str]) -> bool:
    for ln in lines[:60]:
        s = ln.strip().lower()
        if not s.startswith("#"):
            break
        if any(p in s for p in ("strand=plus", "strand: plus", "strand=forward", "strand: forward", "strand:+", "strand: +")):
            return True
    return False


def _parse_allele_pair_token(token: str) -> tuple[Optional[str], Optional[str], bool, bool, Optional[int], str]:
    """Parse one cell token into (a1, a2, phased, is_nocall, dosage_int, shape_kind)."""
    s = _clean_cell(token)
    up = s.upper()
    if up in _NOCALL_TOKENS or s in ("0/.", "./0", ".|0", "0|.", "1/.", "./1", ".|1", "1|."):
        return None, None, False, True, None, "nocall"
    if s in ("0", "1", "2"):
        return None, None, False, False, int(s), "dosage_012"
    if re.fullmatch(r"\d+,\d+", s):
        dec_val = parse_locale_decimal(s)
        if dec_val is not None and dec_val in (0.0, 1.0, 2.0):
            return None, None, False, False, int(dec_val), "dosage_012"
        return None, None, False, True, None, "dosage_out_of_range"
    if re.fullmatch(r"[+-]?\d+(?:\.\d+)?", s):
        # Numeric but not a valid biallelic 0/1/2 dosage (handled above).
        return None, None, False, True, None, "dosage_out_of_range"
    m_sep = re.fullmatch(r"([ACGT])\s*([/|])\s*([ACGT])", up)
    if m_sep:
        return m_sep.group(1), m_sep.group(3), m_sep.group(2) == "|", False, None, "letters"
    if len(up) == 2 and up[0] in _ACGT and up[1] in _ACGT:
        return up[0], up[1], False, False, None, "letters"
    if len(up) == 1 and up in _ACGT:
        return up, up, False, False, None, "single_base"
    if "/" in s or "|" in s:
        parts = re.split(r"([/|])", s)
        if len(parts) == 3 and (parts[0].strip() in (".", "") or parts[2].strip() in (".", "")):
            return None, None, parts[1] == "|", True, None, "nocall"
    return None, None, False, True, None, "unparseable"


def validate_column_role_mapping(
    mapping: dict[str, Any],
    *,
    require_confirmed: bool = True,
) -> dict[str, str]:
    """Validate and extract {column_name: role} strictly against ALLOWED_AI_COLUMN_ROLES."""
    if not isinstance(mapping, dict):
        raise InvalidMappingError("Column mapping payload must be a JSON object.")

    if require_confirmed:
        is_conf = bool(mapping.get("confirmed") is True or mapping.get("confirmed_at"))
        if not is_conf:
            raise InvalidMappingError(
                "Unconfirmed column mapping cannot be used for parsing; confirm the mapping first."
            )

    raw_cols = mapping.get("columns") if "columns" in mapping else mapping.get("column_roles", mapping)
    role_map: dict[str, str] = {}
    if isinstance(raw_cols, list):
        for item in raw_cols:
            if not isinstance(item, dict):
                raise InvalidMappingError("Each column mapping entry must be an object.")
            col_name = str(item.get("source_column") or item.get("column") or "").strip()
            role = str(item.get("role") or "").strip().lower()
            if not col_name:
                continue
            if role not in ALLOWED_AI_COLUMN_ROLES:
                raise InvalidMappingError(
                    f"Disallowed column role '{role}' for '{col_name}'. Allowed roles: {sorted(ALLOWED_AI_COLUMN_ROLES)}."
                )
            role_map[col_name] = role
    elif isinstance(raw_cols, dict):
        for k, v in raw_cols.items():
            if k in ("confirmed", "confirmed_at", "confirmed_by_user_id", "request_id", "file_format"):
                continue
            role = str(v or "").strip().lower()
            if role not in ALLOWED_AI_COLUMN_ROLES:
                raise InvalidMappingError(
                    f"Disallowed column role '{role}' for '{k}'. Allowed roles: {sorted(ALLOWED_AI_COLUMN_ROLES)}."
                )
            role_map[str(k)] = role
    else:
        raise InvalidMappingError("Mapping must contain a dictionary or list of column roles.")

    if not any(r in ("rsid", "chrom") for r in role_map.values()):
        raise InvalidMappingError("Mapping must designate at least an 'rsid' or 'chrom'+'pos' identifier column.")
    if not any(r in ("genotype", "allele1") for r in role_map.values()):
        raise InvalidMappingError("Mapping must designate either 'genotype' or 'allele1'+'allele2'.")
    return role_map


def shape_token_for_cell(val: str) -> str:
    """Convert any cell value into a privacy-safe structural shape token (no PHI or rsID leaks)."""
    s = _clean_cell(val)
    if not s:
        return "<EMPTY>"
    up = s.upper()
    if up in _NOCALL_TOKENS:
        return "<NOCALL>"
    if re.fullmatch(r"rs\d+", s, re.IGNORECASE):
        return "<RSID>"
    if _EMBEDDED_RSID_RE.search(s):
        return "<PROBE_ID>"
    if s in ("0", "1", "2"):
        return "<DOSAGE>"
    if re.fullmatch(r"[012][|/][012]", s):
        return "<VCF_GT>"
    if re.fullmatch(r"[ACGT](?:[/|]?[ACGT])?", up):
        return "<ALLELES>"
    if re.fullmatch(r"-?\d+", s):
        return "<INT>"
    return "<TEXT>"


def build_redacted_mapping_prompt_payload(
    headers: Sequence[str],
    sample_rows: Sequence[Sequence[str]],
    *,
    max_rows: int = 5,
) -> dict[str, Any]:
    """Build outbound payload for AI column mapping using strictly redacted shape tokens."""
    safe_headers = []
    for idx, h in enumerate(headers):
        hs = _clean_cell(h)
        if re.fullmatch(r"rs\d+", hs, re.IGNORECASE) or _EMBEDDED_RSID_RE.search(hs):
            safe_headers.append(f"col_{idx + 1}")
        else:
            safe_headers.append(hs[:80] or f"col_{idx + 1}")

    masked_rows = []
    for row in list(sample_rows)[:max_rows]:
        masked_rows.append(
            [shape_token_for_cell(row[i] if i < len(row) else "") for i in range(len(headers))]
        )
    return {
        "headers": safe_headers,
        "sample_rows_masked": masked_rows,
        "allowed_roles": sorted(ALLOWED_AI_COLUMN_ROLES),
    }


class BaseGenotypeParser(abc.ABC):
    """Unified interface for all deterministic genotype file format parsers."""

    format_id: str

    @abc.abstractmethod
    def can_parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        companion_map_bytes: Optional[bytes] = None,
    ) -> bool:
        """Return True if this parser confidently claims the input."""

    @abc.abstractmethod
    def parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        confirmed_mapping: Optional[dict[str, Any]] = None,
        companion_map_bytes: Optional[bytes] = None,
        raw_bytes: Optional[bytes] = None,
    ) -> ParsedFormatOutput:
        """Parse input into RawVariantRow items per sample."""


class VcfGenotypeParser(BaseGenotypeParser):
    format_id = "vcf"

    def can_parse(self, *, text_data: str, excel_bytes: Optional[bytes], filename: str, companion_map_bytes: Optional[bytes] = None) -> bool:
        if excel_bytes is not None or not text_data:
            return False
        for ln in text_data.splitlines()[:100]:
            s = ln.strip()
            if not s:
                continue
            if s.startswith("##fileformat=VCF") or s.startswith("#CHROM\tPOS\tID") or (s.startswith("#CHROM") and "\tPOS\t" in s):
                return True
            if not s.startswith("#"):
                break
        return (filename or "").lower().endswith((".vcf", ".vcf.gz"))

    def parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        confirmed_mapping: Optional[dict[str, Any]] = None,
        companion_map_bytes: Optional[bytes] = None,
        raw_bytes: Optional[bytes] = None,
    ) -> ParsedFormatOutput:
        is_gz = (filename or "").lower().endswith(".gz") or bool(raw_bytes and raw_bytes[:2] == b"\x1f\x8b")
        fmt_key = "vcf_gz" if is_gz else "vcf"
        lines = text_data.splitlines()
        build = _detect_build_from_header_lines(lines)
        header_cols: Optional[list[str]] = None
        sample_names: list[str] = []
        samples: dict[str, list[RawVariantRow]] = {}
        total_rows = 0
        blanks = 0
        non_rs = 0
        warnings: list[str] = []

        for row_num, line in enumerate(lines, start=1):
            s = line.strip()
            if not s:
                blanks += 1
                continue
            if s.startswith("##"):
                continue
            if s.startswith("#CHROM"):
                header_cols = [c.strip() for c in line.lstrip("#").split("\t")]
                if len(header_cols) < 8:
                    raise UniversalParseError("VCF header line must have at least 8 tab-delimited columns.")
                if len(header_cols) >= 10:
                    sample_names = header_cols[9:]
                else:
                    sample_names = ["SAMPLE_1"]
                for sname in sample_names:
                    samples[sname] = []
                continue
            if s.startswith("#"):
                continue

            if header_cols is None:
                raise UniversalParseError("VCF data rows found without a #CHROM header line.")

            parts = line.split("\t")
            if len(parts) < 8:
                raise UniversalParseError(f"Malformed VCF data row at line {row_num}: expected >=8 columns.")
            total_rows += 1
            chrom = _normalize_chrom(parts[0])
            pos_str = parts[1].strip()
            pos = int(pos_str) if pos_str.isdigit() else None
            raw_id = parts[2].strip()
            ref = parts[3].strip().upper()
            alt_list = [a.strip().upper() for a in parts[4].split(",") if a.strip()]
            alleles_indexed = [ref] + alt_list
            flt = parts[6].strip()
            fmt_fields = parts[8].split(":") if len(parts) > 8 else ["GT"]
            gt_idx = fmt_fields.index("GT") if "GT" in fmt_fields else 0

            exact_rs, emb_rs = _extract_rsid_and_embedded(raw_id)
            if not exact_rs and not emb_rs:
                non_rs += 1

            for s_idx, sname in enumerate(sample_names):
                col_idx = 9 + s_idx
                if col_idx >= len(parts):
                    samples[sname].append(
                        RawVariantRow(
                            row_number=row_num,
                            raw_variant_id=raw_id,
                            rsid_token=exact_rs,
                            embedded_rsid=emb_rs,
                            chrom=chrom,
                            pos=pos,
                            ref=ref,
                            alt=",".join(alt_list),
                            is_no_call=True,
                            raw_genotype=".",
                            sample_id_label=sname,
                            row_flags=("missing_sample_column",),
                        )
                    )
                    continue
                sample_cell = parts[col_idx].strip()
                gt_tok = sample_cell.split(":")[gt_idx].strip() if gt_idx < len(sample_cell.split(":")) else "."
                flags: list[str] = []
                if flt not in (".", "PASS", ""):
                    flags.append(f"vcf_filter_{flt}")
                # Round 13 (a): FILTER other than PASS/. gates the call to no-call.
                # GQ: PGX_VCF_GQ_MIN env (default 0 = warn-only: flag when GQ < 20,
                # never gate; when set > 0, GQ below the minimum also gates to no-call).
                _gq_val: Optional[float] = None
                if "GQ" in fmt_fields:
                    _gi = fmt_fields.index("GQ")
                    _parts = sample_cell.split(":")
                    if _gi < len(_parts):
                        try:
                            _gq_val = float(_parts[_gi])
                        except ValueError:
                            _gq_val = None
                try:
                    _gq_min = float(os.environ.get("PGX_VCF_GQ_MIN", "0") or 0)
                except ValueError:
                    _gq_min = 0.0
                _gq_gate = _gq_val is not None and _gq_min > 0 and _gq_val < _gq_min
                if _gq_val is not None and _gq_val < 20:
                    flags.append("vcf_gq_low_warn")
                _filter_blocked = flt not in (".", "PASS", "")
                if _filter_blocked or _gq_gate:
                    flags.append("vcf_qc_blocked")
                    samples[sname].append(
                        RawVariantRow(
                            row_number=row_num,
                            raw_variant_id=raw_id,
                            rsid_token=exact_rs,
                            embedded_rsid=emb_rs,
                            chrom=chrom,
                            pos=pos,
                            ref=ref,
                            alt=",".join(alt_list),
                            phased="|" in gt_tok,
                            is_no_call=True,
                            raw_genotype=gt_tok,
                            sample_id_label=sname,
                            row_flags=tuple(flags),
                        )
                    )
                    continue

                phased = "|" in gt_tok
                m_gt = re.fullmatch(r"(\d+)\s*([/|])\s*(\d+)", gt_tok)
                if not m_gt:
                    samples[sname].append(
                        RawVariantRow(
                            row_number=row_num,
                            raw_variant_id=raw_id,
                            rsid_token=exact_rs,
                            embedded_rsid=emb_rs,
                            chrom=chrom,
                            pos=pos,
                            ref=ref,
                            alt=",".join(alt_list),
                            phased=phased,
                            is_no_call=True,
                            raw_genotype=gt_tok,
                            sample_id_label=sname,
                            row_flags=tuple(flags + ["vcf_nocall"]),
                        )
                    )
                    continue

                i1, sep, i2 = int(m_gt.group(1)), m_gt.group(2), int(m_gt.group(3))
                if i1 >= len(alleles_indexed) or i2 >= len(alleles_indexed):
                    samples[sname].append(
                        RawVariantRow(
                            row_number=row_num,
                            raw_variant_id=raw_id,
                            rsid_token=exact_rs,
                            embedded_rsid=emb_rs,
                            chrom=chrom,
                            pos=pos,
                            ref=ref,
                            alt=",".join(alt_list),
                            phased=(sep == "|"),
                            is_no_call=True,
                            raw_genotype=gt_tok,
                            sample_id_label=sname,
                            row_flags=tuple(flags + ["vcf_allele_index_out_of_range"]),
                        )
                    )
                    continue

                a1, a2 = alleles_indexed[i1], alleles_indexed[i2]
                samples[sname].append(
                    RawVariantRow(
                        row_number=row_num,
                        raw_variant_id=raw_id,
                        rsid_token=exact_rs,
                        embedded_rsid=emb_rs,
                        chrom=chrom,
                        pos=pos,
                        ref=ref,
                        alt=",".join(alt_list),
                        allele1=a1,
                        allele2=a2,
                        phased=(sep == "|"),
                        is_no_call=False,
                        raw_genotype=gt_tok,
                        sample_id_label=sname,
                        row_flags=tuple(flags),
                    )
                )

        if header_cols is None:
            raise UniversalParseError("VCF file lacks #CHROM header line.")
        if not samples:
            samples = {"SAMPLE_1": []}

        return ParsedFormatOutput(
            source_format=fmt_key,
            source_encoding="vcf_gt",
            strand_convention=FORMAT_STRAND_SPECS[fmt_key],
            genome_build=build,
            explicit_strand_forward=True,
            samples=samples,
            total_data_rows=total_rows,
            blank_lines_skipped=blanks,
            non_rs_rows=non_rs,
            warnings=warnings,
        )


class PlinkGenotypeParser(BaseGenotypeParser):
    format_id = "plink"

    def can_parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        companion_map_bytes: Optional[bytes] = None,
    ) -> bool:
        if excel_bytes is not None:
            return False
        fn = (filename or "").lower()
        if fn.endswith((".tped", ".tped.gz", ".ped", ".ped.gz")):
            return True
        if companion_map_bytes is not None and text_data:
            return True
        if text_data:
            first_rows = [ln.strip() for ln in text_data.splitlines()[:10] if ln.strip() and not ln.lstrip().startswith("#")]
            if first_rows:
                parts = first_rows[0].split()
                if len(parts) >= 6 and len(parts) % 2 == 0 and parts[0].lstrip("chr").isdigit() and parts[3].isdigit():
                    # chrom snp genetic_dist bp a1 a2 ...
                    if (_EMBEDDED_RSID_RE.search(parts[1]) or parts[1].startswith("var")) and parts[4].upper() in ("A", "C", "G", "T", "0", "N", "-"):
                        return True
        return False

    def parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        confirmed_mapping: Optional[dict[str, Any]] = None,
        companion_map_bytes: Optional[bytes] = None,
        raw_bytes: Optional[bytes] = None,
    ) -> ParsedFormatOutput:
        fn = (filename or "").lower()
        lines = text_data.splitlines()
        build = _detect_build_from_header_lines(lines)
        exp_fwd = _detect_explicit_forward_header(lines)

        if companion_map_bytes is not None or fn.endswith((".ped", ".ped.gz")):
            if companion_map_bytes is None:
                raise UniversalParseError(
                    "PLINK .ped format requires a companion .map file.",
                    error_code="PLINK_MAP_REQUIRED",
                )
            map_text, _, _ = _decode_and_decompress(companion_map_bytes, "companion.map")
            map_loci: list[tuple[str, str, Optional[int]]] = []
            for ln in map_text.splitlines():
                s = ln.strip()
                if not s or s.startswith("#"):
                    continue
                cols = s.split()
                if len(cols) < 4:
                    raise UniversalParseError("Invalid PLINK .map row: expected 4 columns (chrom snp cm bp).")
                map_loci.append((_normalize_chrom(cols[0]), cols[1], int(cols[3]) if cols[3].isdigit() else None))

            samples: dict[str, list[RawVariantRow]] = {}
            blanks = 0
            non_rs = 0
            total_rows = 0
            for rnum, ln in enumerate(lines, start=1):
                s = ln.strip()
                if not s:
                    blanks += 1
                    continue
                if s.startswith("#"):
                    continue
                cols = s.split()
                if len(cols) < 6 + 2 * len(map_loci):
                    raise UniversalParseError(
                        f"PLINK .ped row {rnum} has {len(cols)} tokens; expected at least {6 + 2 * len(map_loci)} for .map."
                    )
                sname = f"{cols[0]}:{cols[1]}" if cols[0] != cols[1] else cols[1]
                rows_for_sample: list[RawVariantRow] = []
                for idx, (chrom, snp_id, pos) in enumerate(map_loci):
                    total_rows += 1
                    a1 = cols[6 + 2 * idx].upper()
                    a2 = cols[6 + 2 * idx + 1].upper()
                    exact_rs, emb_rs = _extract_rsid_and_embedded(snp_id)
                    if not exact_rs and not emb_rs:
                        non_rs += 1
                    nc = a1 in _NOCALL_TOKENS or a2 in _NOCALL_TOKENS or a1 == "0" or a2 == "0"
                    rows_for_sample.append(
                        RawVariantRow(
                            row_number=idx + 1,
                            raw_variant_id=snp_id,
                            rsid_token=exact_rs,
                            embedded_rsid=emb_rs,
                            chrom=chrom,
                            pos=pos,
                            allele1=None if nc else a1,
                            allele2=None if nc else a2,
                            is_no_call=nc,
                            raw_genotype=f"{a1} {a2}",
                            sample_id_label=sname,
                        )
                    )
                samples[sname] = rows_for_sample

            return ParsedFormatOutput(
                source_format="plink_ped_map",
                source_encoding="plink_ped_letters",
                strand_convention=FORMAT_STRAND_SPECS["plink_ped_map"],
                genome_build=build,
                explicit_strand_forward=exp_fwd,
                samples=samples,
                total_data_rows=total_rows,
                blank_lines_skipped=blanks,
                non_rs_rows=non_rs,
            )

        # TPED format: chrom snp cm bp a1 a2 [a1 a2 ...]
        samples_tped: dict[str, list[RawVariantRow]] = {}
        blanks = 0
        non_rs = 0
        total_rows = 0
        n_samples: Optional[int] = None
        for rnum, ln in enumerate(lines, start=1):
            s = ln.strip()
            if not s:
                blanks += 1
                continue
            if s.startswith("#"):
                continue
            cols = s.split()
            if len(cols) < 6 or (len(cols) - 4) % 2 != 0:
                raise UniversalParseError(f"Malformed PLINK .tped row {rnum}: expected 4 + 2*N columns.")
            cur_samples = (len(cols) - 4) // 2
            if n_samples is None:
                n_samples = cur_samples
                for idx in range(n_samples):
                    samples_tped[f"SAMPLE_{idx + 1}"] = []
            elif cur_samples != n_samples:
                raise UniversalParseError(f"Inconsistent sample count in PLINK .tped at row {rnum}.")
            total_rows += 1
            chrom = _normalize_chrom(cols[0])
            snp_id = cols[1]
            pos = int(cols[3]) if cols[3].isdigit() else None
            exact_rs, emb_rs = _extract_rsid_and_embedded(snp_id)
            if not exact_rs and not emb_rs:
                non_rs += 1
            for idx in range(n_samples):
                sname = f"SAMPLE_{idx + 1}"
                a1 = cols[4 + 2 * idx].upper()
                a2 = cols[4 + 2 * idx + 1].upper()
                nc = a1 in _NOCALL_TOKENS or a2 in _NOCALL_TOKENS or a1 == "0" or a2 == "0"
                samples_tped[sname].append(
                    RawVariantRow(
                        row_number=rnum,
                        raw_variant_id=snp_id,
                        rsid_token=exact_rs,
                        embedded_rsid=emb_rs,
                        chrom=chrom,
                        pos=pos,
                        allele1=None if nc else a1,
                        allele2=None if nc else a2,
                        is_no_call=nc,
                        raw_genotype=f"{a1} {a2}",
                        sample_id_label=sname,
                    )
                )

        if not samples_tped:
            samples_tped = {"SAMPLE_1": []}
        return ParsedFormatOutput(
            source_format="plink_tped",
            source_encoding="plink_tped_letters",
            strand_convention=FORMAT_STRAND_SPECS["plink_tped"],
            genome_build=build,
            explicit_strand_forward=exp_fwd,
            samples=samples_tped,
            total_data_rows=total_rows,
            blank_lines_skipped=blanks,
            non_rs_rows=non_rs,
        )


class IlluminaFinalReportParser(BaseGenotypeParser):
    format_id = "illumina"

    def can_parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        companion_map_bytes: Optional[bytes] = None,
    ) -> bool:
        if excel_bytes is not None or not text_data:
            return False
        head = "\n".join(text_data.splitlines()[:40])
        if "[Header]" in head and "[Data]" in head:
            return True
        low = head.lower()
        if "plus.minus.alleles" in low or ("allele1 - forward" in low and "allele2 - forward" in low) or (
            "allele1 - plus" in low and "allele2 - plus" in low
        ) or ("allele1 - top" in low and "allele2 - top" in low) or ("allele1 - ab" in low and "allele2 - ab" in low):
            return True
        return False

    def parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        confirmed_mapping: Optional[dict[str, Any]] = None,
        companion_map_bytes: Optional[bytes] = None,
        raw_bytes: Optional[bytes] = None,
    ) -> ParsedFormatOutput:
        lines = text_data.splitlines()
        build = _detect_build_from_header_lines(lines)
        exp_fwd = _detect_explicit_forward_header(lines)

        data_start_idx = 0
        for i, ln in enumerate(lines):
            if ln.strip() == "[Data]":
                data_start_idx = i + 1
                break

        data_lines = [ln for ln in lines[data_start_idx:] if ln.strip() and not ln.lstrip().startswith("#")]
        if not data_lines:
            raise EmptyGenotypeFileError("Illumina report contains no [Data] rows.")

        delim = "\t" if "\t" in data_lines[0] else ("," if "," in data_lines[0] else ";")
        reader = csv.reader(data_lines, delimiter=delim)
        rows = list(reader)
        headers = [_clean_cell(c) for c in rows[0]]
        low_headers = [h.lower() for h in headers]

        if any("allele1 - ab" in h or "allele2 - ab" in h for h in low_headers):
            raise EncodingUnknownError(
                "encoding unknown: Illumina AB alleles (Allele1 - AB / Allele2 - AB) cannot be converted to ACGT without a strand manifest."
            )

        snp_idx = _first_matching_idx(low_headers, ("snp name", "name", "rsid", "snp", "marker", "id"))
        sample_idx = _first_matching_idx(low_headers, ("sample id", "sample_id", "sample"))
        chrom_idx = _first_matching_idx(low_headers, ("chr", "chrom", "chromosome"))
        pos_idx = _first_matching_idx(low_headers, ("position", "pos", "mapinfo"))

        a1_fwd = _first_matching_idx(low_headers, ("allele1 - forward", "allele1 - plus"))
        a2_fwd = _first_matching_idx(low_headers, ("allele2 - forward", "allele2 - plus"))
        a1_top = _first_matching_idx(low_headers, ("allele1 - top",))
        a2_top = _first_matching_idx(low_headers, ("allele2 - top",))
        pm_cols = [i for i, h in enumerate(low_headers) if "plus.minus.alleles" in h]

        if a1_fwd is not None and a2_fwd is not None:
            fmt_key = "illumina_final_report_forward"
            encoding = "illumina_forward_letters"
            exp_fwd = True
            a1_i, a2_i = a1_fwd, a2_fwd
        elif a1_top is not None and a2_top is not None:
            fmt_key = "illumina_final_report_top"
            encoding = "illumina_top_letters"
            a1_i, a2_i = a1_top, a2_top
        elif pm_cols:
            fmt_key = "illumina_plus_minus"
            encoding = "illumina_plus_minus_letters"
            a1_i = a2_i = None
        else:
            raise UniversalParseError("Unsupported Illumina report header layout.")

        if snp_idx is None:
            raise UniversalParseError("Illumina report missing SNP Name / Name column.")

        samples: dict[str, list[RawVariantRow]] = {}
        non_rs = 0
        total_rows = 0

        for rnum, r in enumerate(rows[1:], start=2):
            if not any(_clean_cell(c) for c in r):
                continue
            total_rows += 1
            raw_id = _clean_cell(r[snp_idx]) if snp_idx < len(r) else ""
            exact_rs, emb_rs = _extract_rsid_and_embedded(raw_id)
            if not exact_rs and not emb_rs:
                non_rs += 1
            chrom = _normalize_chrom(_clean_cell(r[chrom_idx])) if (chrom_idx is not None and chrom_idx < len(r)) else None
            pos_raw = _clean_cell(r[pos_idx]) if (pos_idx is not None and pos_idx < len(r)) else ""
            pos = int(pos_raw) if pos_raw.isdigit() else None

            if pm_cols:
                for ci in pm_cols:
                    col_hdr = headers[ci]
                    sname = col_hdr.split(".")[0].strip() or f"SAMPLE_{ci}"
                    val = _clean_cell(r[ci]) if ci < len(r) else ""
                    a1, a2, phased, nc, dosage_v, kind = _parse_allele_pair_token(val)
                    if kind == "dosage_012":
                        raise EncodingUnknownError(
                            "Numeric values found inside Plus.Minus.Alleles column without letter alleles."
                        )
                    samples.setdefault(sname, []).append(
                        RawVariantRow(
                            row_number=rnum,
                            raw_variant_id=raw_id,
                            rsid_token=exact_rs,
                            embedded_rsid=emb_rs,
                            chrom=chrom,
                            pos=pos,
                            allele1=a1,
                            allele2=a2,
                            phased=phased,
                            is_no_call=nc,
                            raw_genotype=val,
                            sample_id_label=sname,
                        )
                    )
            else:
                sname = _clean_cell(r[sample_idx]) if (sample_idx is not None and sample_idx < len(r) and _clean_cell(r[sample_idx])) else "SAMPLE_1"
                v1 = _clean_cell(r[a1_i]) if a1_i is not None and a1_i < len(r) else ""
                v2 = _clean_cell(r[a2_i]) if a2_i is not None and a2_i < len(r) else ""
                nc = v1.upper() in _NOCALL_TOKENS or v2.upper() in _NOCALL_TOKENS or v1.upper() not in _ACGT or v2.upper() not in _ACGT
                samples.setdefault(sname, []).append(
                    RawVariantRow(
                        row_number=rnum,
                        raw_variant_id=raw_id,
                        rsid_token=exact_rs,
                        embedded_rsid=emb_rs,
                        chrom=chrom,
                        pos=pos,
                        allele1=None if nc else v1.upper(),
                        allele2=None if nc else v2.upper(),
                        is_no_call=nc,
                        raw_genotype=f"{v1}{v2}",
                        sample_id_label=sname,
                    )
                )

        if not samples:
            samples = {"SAMPLE_1": []}
        return ParsedFormatOutput(
            source_format=fmt_key,
            source_encoding=encoding,
            strand_convention=FORMAT_STRAND_SPECS[fmt_key],
            genome_build=build,
            explicit_strand_forward=exp_fwd,
            samples=samples,
            total_data_rows=total_rows,
            non_rs_rows=non_rs,
        )


class Two3AndMeAncestryParser(BaseGenotypeParser):
    format_id = "23andme_ancestry"

    def can_parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        companion_map_bytes: Optional[bytes] = None,
    ) -> bool:
        if excel_bytes is not None or not text_data:
            return False
        lines = text_data.splitlines()[:60]
        joined = "\n".join(lines).lower()
        if "23andme" in joined or "ancestrydna" in joined:
            return True
        for ln in lines:
            s = ln.strip()
            if not s:
                continue
            low = s.lstrip("#").strip().lower()
            parts = re.split(r"[\t,;]+|\s{2,}", low) if ("\t" in low or "," in low or ";" in low) else low.split()
            if parts == ["rsid", "chromosome", "position", "genotype"] or parts == ["rsid", "chromosome", "position", "allele1", "allele2"]:
                return True
            if not s.startswith("#"):
                break
        return False

    def parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        confirmed_mapping: Optional[dict[str, Any]] = None,
        companion_map_bytes: Optional[bytes] = None,
        raw_bytes: Optional[bytes] = None,
    ) -> ParsedFormatOutput:
        lines = text_data.splitlines()
        joined = "\n".join(lines[:40]).lower()
        build = _detect_build_from_header_lines(lines)
        is_ancestry = "ancestrydna" in joined
        header_seen_ancestry = False
        rows_out: list[RawVariantRow] = []
        blanks = 0
        non_rs = 0
        total_rows = 0

        for rnum, ln in enumerate(lines, start=1):
            s = ln.strip()
            if not s:
                blanks += 1
                continue
            low_clean = s.lstrip("#").strip().lower()
            parts_hdr = low_clean.split("\t") if "\t" in low_clean else low_clean.split()
            if parts_hdr == ["rsid", "chromosome", "position", "allele1", "allele2"]:
                is_ancestry = True
                header_seen_ancestry = True
                continue
            if parts_hdr == ["rsid", "chromosome", "position", "genotype"]:
                continue
            if s.startswith("#"):
                continue

            cols = s.split("\t") if "\t" in s else s.split()
            if len(cols) < 4:
                continue
            total_rows += 1
            raw_id = _clean_cell(cols[0])
            chrom = _normalize_chrom(cols[1])
            pos = int(cols[2]) if cols[2].isdigit() else None
            exact_rs, emb_rs = _extract_rsid_and_embedded(raw_id)
            if not exact_rs and not emb_rs:
                non_rs += 1

            if (is_ancestry or header_seen_ancestry or len(cols) >= 5) and len(cols) >= 5:
                v1, v2 = _clean_cell(cols[3]).upper(), _clean_cell(cols[4]).upper()
                nc = v1 in _NOCALL_TOKENS or v2 in _NOCALL_TOKENS or v1 not in _ACGT or v2 not in _ACGT
                a1 = None if nc else v1
                a2 = None if nc else v2
                raw_gt = f"{v1}{v2}"
                phased = False
            else:
                raw_gt = _clean_cell(cols[3])
                a1, a2, phased, nc, dosage_v, kind = _parse_allele_pair_token(raw_gt)
                if kind == "dosage_012":
                    raise EncodingUnknownError(
                        "encoding unknown: 23andMe-layout file contains numeric dosage instead of nucleotide letters."
                    )

            rows_out.append(
                RawVariantRow(
                    row_number=rnum,
                    raw_variant_id=raw_id,
                    rsid_token=exact_rs,
                    embedded_rsid=emb_rs,
                    chrom=chrom,
                    pos=pos,
                    allele1=a1,
                    allele2=a2,
                    phased=phased,
                    is_no_call=nc,
                    raw_genotype=raw_gt,
                    sample_id_label="SAMPLE_1",
                )
            )

        fmt_key = "ancestrydna" if is_ancestry else "23andme"
        return ParsedFormatOutput(
            source_format=fmt_key,
            source_encoding="dtc_forward_letters",
            strand_convention=FORMAT_STRAND_SPECS[fmt_key],
            genome_build=build or ("GRCh37" if fmt_key == "23andme" else None),
            explicit_strand_forward=True,
            samples={"SAMPLE_1": rows_out},
            total_data_rows=total_rows,
            blank_lines_skipped=blanks,
            non_rs_rows=non_rs,
        )


class JsonGenotypeParser(BaseGenotypeParser):
    format_id = "json"

    def can_parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        companion_map_bytes: Optional[bytes] = None,
    ) -> bool:
        if excel_bytes is not None or not text_data:
            return False
        s = text_data.lstrip()
        return (filename or "").lower().endswith((".json", ".json.gz")) or s.startswith("{") or s.startswith("[")

    def parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        confirmed_mapping: Optional[dict[str, Any]] = None,
        companion_map_bytes: Optional[bytes] = None,
        raw_bytes: Optional[bytes] = None,
    ) -> ParsedFormatOutput:
        try:
            data = json.loads(text_data)
        except ValueError as exc:
            raise UniversalParseError(f"Malformed JSON genotype file: {exc}") from exc

        build = None
        exp_fwd = False
        items: list[dict[str, Any]] = []
        if isinstance(data, dict):
            build_raw = str(data.get("genome_build") or data.get("build") or "").lower()
            if "38" in build_raw:
                build = "GRCh38"
            elif "37" in build_raw or "19" in build_raw:
                build = "GRCh37"
            strand_raw = str(data.get("strand") or "").lower()
            exp_fwd = strand_raw in ("+", "plus", "forward")
            if isinstance(data.get("variants"), list):
                items = [x for x in data["variants"] if isinstance(x, dict)]
            elif isinstance(data.get("calls"), list):
                items = [x for x in data["calls"] if isinstance(x, dict)]
            else:
                for k, v in data.items():
                    if k in ("genome_build", "build", "strand", "sample_id", "metadata"):
                        continue
                    items.append({"rsid": k, "genotype": v})
        elif isinstance(data, list):
            items = [x for x in data if isinstance(x, dict)]
        else:
            raise UniversalParseError("JSON genotype root must be a list of call objects or a variant dictionary.")

        if not items:
            return ParsedFormatOutput(
                source_format="json",
                source_encoding="empty",
                strand_convention=FORMAT_STRAND_SPECS["json"],
                genome_build=build,
                explicit_strand_forward=exp_fwd,
                samples={"SAMPLE_1": []},
                total_data_rows=0,
            )

        # Inspect encoding across items
        samples: dict[str, list[RawVariantRow]] = {}
        seen_encodings: set[str] = set()
        non_rs = 0
        for idx, item in enumerate(items, start=1):
            lower_item = {str(k).strip().lower(): v for k, v in item.items()}
            raw_id = _clean_cell(
                lower_item.get("rsid")
                or lower_item.get("id")
                or lower_item.get("snp")
                or lower_item.get("variant")
                or lower_item.get("marker")
                or ""
            )
            sname = _clean_cell(lower_item.get("sample_id") or lower_item.get("sample") or "") or "SAMPLE_1"
            chrom = _normalize_chrom(str(lower_item.get("chrom") or lower_item.get("chromosome") or lower_item.get("chr") or "")) or None
            pos_v = lower_item.get("pos") or lower_item.get("position")
            pos = int(pos_v) if (pos_v is not None and str(pos_v).strip().isdigit()) else None
            exact_rs, emb_rs = _extract_rsid_and_embedded(raw_id)
            if not exact_rs and not emb_rs:
                non_rs += 1

            if "allele1" in lower_item and "allele2" in lower_item:
                v1 = _clean_cell(lower_item["allele1"]).upper()
                v2 = _clean_cell(lower_item["allele2"]).upper()
                nc = v1 in _NOCALL_TOKENS or v2 in _NOCALL_TOKENS or v1 not in _ACGT or v2 not in _ACGT
                seen_encodings.add("letter_alleles")
                samples.setdefault(sname, []).append(
                    RawVariantRow(
                        row_number=idx,
                        raw_variant_id=raw_id,
                        rsid_token=exact_rs,
                        embedded_rsid=emb_rs,
                        chrom=chrom,
                        pos=pos,
                        allele1=None if nc else v1,
                        allele2=None if nc else v2,
                        is_no_call=nc,
                        raw_genotype=f"{v1}/{v2}",
                        sample_id_label=sname,
                    )
                )
            else:
                gt_raw = _clean_cell(
                    lower_item.get("genotype")
                    if "genotype" in lower_item
                    else (lower_item.get("gt") if "gt" in lower_item else lower_item.get("dosage", ""))
                )
                a1, a2, phased, nc, dosage_v, kind = _parse_allele_pair_token(gt_raw)
                if kind in ("letters", "single_base"):
                    seen_encodings.add("letter_alleles")
                elif kind == "dosage_012":
                    seen_encodings.add("dosage_012")
                samples.setdefault(sname, []).append(
                    RawVariantRow(
                        row_number=idx,
                        raw_variant_id=raw_id,
                        rsid_token=exact_rs,
                        embedded_rsid=emb_rs,
                        chrom=chrom,
                        pos=pos,
                        allele1=a1,
                        allele2=a2,
                        dosage_value=dosage_v,
                        phased=phased,
                        is_no_call=nc,
                        raw_genotype=gt_raw,
                        sample_id_label=sname,
                    )
                )

        if "dosage_012" in seen_encodings and "letter_alleles" in seen_encodings:
            raise UniversalParseError("Mixed dosage (0/1/2) and letter alleles in JSON upload.")
        enc = "dosage_012" if "dosage_012" in seen_encodings else ("letter_alleles" if "letter_alleles" in seen_encodings else "all_nocall")
        return ParsedFormatOutput(
            source_format="json",
            source_encoding=enc,
            strand_convention=FORMAT_STRAND_SPECS["numeric_dosage" if enc == "dosage_012" else "json"],
            genome_build=build,
            explicit_strand_forward=exp_fwd,
            samples=samples,
            total_data_rows=len(items),
            non_rs_rows=non_rs,
        )


def _first_matching_idx(headers_lower: Sequence[str], aliases: Sequence[str] | frozenset[str]) -> Optional[int]:
    for i, h in enumerate(headers_lower):
        if h in aliases:
            return i
    return None


def _detect_delimiter(lines: Sequence[str]) -> str:
    sample = [ln for ln in lines[:25] if ln.strip() and not ln.lstrip().startswith("#")]
    if not sample:
        raise EmptyGenotypeFileError()
    for delim in ("\t", ",", ";", "|"):
        counts = [len(ln.split(delim)) for ln in sample[:10]]
        if counts[0] >= 2 and len(set(counts)) == 1:
            return delim
    for delim in ("\t", ",", ";", "|"):
        if sum(1 for ln in sample if delim in ln) >= max(1, len(sample) // 2):
            return delim
    raise UniversalParseError(
        "Unable to determine column delimiter (expected comma, tab, semicolon, or pipe).",
        error_code="DELIMITER_UNKNOWN",
    )


_EXCEL_DATE_TEXT_RE = re.compile(
    r"^(?:\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2})?"
    r"|\d{1,2}[-/](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:[-/]\d{2,4})?"
    r"|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[-/]\d{1,2})$",
    re.IGNORECASE,
)


def _col_index_to_excel_letters(idx0: int) -> str:
    n = idx0 + 1
    out = ""
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out = chr(65 + rem) + out
    return out


def _read_excel_rows_with_date_flags(
    excel_bytes: bytes,
) -> tuple[str, list[list[str]], list[tuple[int, int, str, str]]]:
    """Read first non-empty Excel sheet as text cells and record any date-typed cells."""
    date_cells: list[tuple[int, int, str, str]] = []  # (row_idx_in_all_rows, col_idx, coord, display_val)
    all_rows: list[list[str]] = []
    sheet_name = "Sheet1"

    if excel_bytes[:4] == b"PK\x03\x04":
        import openpyxl

        try:
            wb = openpyxl.load_workbook(io.BytesIO(excel_bytes), read_only=True, data_only=True)
        except Exception as exc:
            raise UniversalParseError(f"Failed to read Excel workbook: {exc}") from exc
        try:
            for sname in wb.sheetnames:
                ws = wb[sname]
                tmp_rows: list[list[str]] = []
                tmp_dates: list[tuple[int, int, str, str]] = []
                for r_num, row_cells in enumerate(ws.iter_rows(), start=1):
                    vals: list[str] = []
                    for c_idx, cell in enumerate(row_cells):
                        raw_v = cell.value
                        coord = getattr(cell, "coordinate", None) or f"{_col_index_to_excel_letters(c_idx)}{r_num}"
                        if raw_v is None:
                            vals.append("")
                            continue
                        is_dt = bool(getattr(cell, "is_date", False)) or isinstance(
                            raw_v, (datetime.date, datetime.datetime)
                        )
                        txt = _clean_cell(raw_v)
                        vals.append(txt)
                        if is_dt:
                            tmp_dates.append((len(tmp_rows), c_idx, coord, txt))
                    if any(vals):
                        tmp_rows.append(vals)
                if tmp_rows:
                    sheet_name = str(sname)
                    all_rows = tmp_rows
                    date_cells = tmp_dates
                    break
        finally:
            wb.close()
    else:
        import pandas as pd

        try:
            wb = pd.read_excel(io.BytesIO(excel_bytes), sheet_name=None, header=None, dtype=str, keep_default_na=False)
        except Exception as exc:
            raise UniversalParseError(f"Failed to read Excel workbook: {exc}") from exc
        for sname, df in wb.items():
            if df.empty:
                continue
            for r_i, r in enumerate(df.values.tolist(), start=1):
                vals = [_clean_cell(v) for v in r]
                if any(vals):
                    row_pos = len(all_rows)
                    for c_i, v in enumerate(vals):
                        if _EXCEL_DATE_TEXT_RE.match(v):
                            date_cells.append((row_pos, c_i, f"{_col_index_to_excel_letters(c_i)}{r_i}", v))
                    all_rows.append(vals)
            if all_rows:
                sheet_name = str(sname)
                break
    return sheet_name, all_rows, date_cells


class DelimitedTabularParser(BaseGenotypeParser):
    """Handles CSV, TSV, semicolon-delimited text, and Excel workbooks."""

    format_id = "delimited"

    def can_parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        companion_map_bytes: Optional[bytes] = None,
    ) -> bool:
        return excel_bytes is not None or bool(text_data and text_data.strip())

    def parse(
        self,
        *,
        text_data: str,
        excel_bytes: Optional[bytes],
        filename: str,
        confirmed_mapping: Optional[dict[str, Any]] = None,
        companion_map_bytes: Optional[bytes] = None,
        raw_bytes: Optional[bytes] = None,
    ) -> ParsedFormatOutput:
        is_excel = excel_bytes is not None
        meta_lines: list[str] = []
        blanks = 0
        excel_sheet_name = "Sheet1"
        excel_date_cells: list[tuple[int, int, str, str]] = []
        if is_excel:
            excel_sheet_name, all_rows, excel_date_cells = _read_excel_rows_with_date_flags(excel_bytes)
            if not all_rows:
                raise EmptyGenotypeFileError("Excel workbook contains no data rows.")
        else:
            raw_lines = text_data.splitlines()
            data_lines: list[str] = []
            for ln in raw_lines:
                if not ln.strip():
                    blanks += 1
                    continue
                if ln.lstrip().startswith("#"):
                    meta_lines.append(ln.strip())
                    continue
                data_lines.append(ln)
            if not data_lines:
                raise EmptyGenotypeFileError()
            delim = _detect_delimiter(data_lines)
            all_rows = [[_clean_cell(c) for c in row] for row in csv.reader(data_lines, delimiter=delim)]

        build = _detect_build_from_header_lines(meta_lines)
        exp_fwd = _detect_explicit_forward_header(meta_lines)

        first = all_rows[0]
        first_low = [c.lower() for c in first]
        has_header = any(
            c in (_ID_HEADER_ALIASES | _GT_HEADER_ALIASES | _A1_HEADER_ALIASES | _A2_HEADER_ALIASES | _CHROM_HEADER_ALIASES | _POS_HEADER_ALIASES | _SAMPLE_HEADER_ALIASES)
            for c in first_low
        )
        # Check if first row looks like data tokens instead of headers when no alias hit
        if not has_header:
            first_rs = any(_extract_rsid_and_embedded(c) != (None, None) for c in first)
            first_gt = any(_parse_allele_pair_token(c)[5] in ("letters", "dosage_012", "nocall") for c in first)
            _chrom_re = re.compile(r"^(chr)?(1[0-9]|2[0-2]|[1-9]|X|Y|M|MT)$", re.IGNORECASE)
            first_coord = any(_chrom_re.match(str(c).strip()) for c in first) and any(
                str(c).strip().isdigit() and len(str(c).strip()) >= 4 for c in first
            )
            if not ((first_rs or first_coord) and first_gt):
                # Treat row 0 as unrecognized headers!
                has_header = True

        headers = first if has_header else [f"col_{i + 1}" for i in range(len(first))]
        headers_low = [h.lower() for h in headers]
        data_rows = all_rows[1:] if has_header else all_rows

        if is_excel:
            # Fail loudly on date-mangled cells in genotype/allele/diplotype (or non-date) columns instead of guessing
            gt_like_cols: set[int] = set()
            date_like_cols: set[int] = set()
            for ci, hl in enumerate(headers_low):
                if any(k in hl for k in ("date", "dob", "birth", "time", "stamp")):
                    date_like_cols.add(ci)
                if hl in (_GT_HEADER_ALIASES | _A1_HEADER_ALIASES | _A2_HEADER_ALIASES) or any(
                    k in hl for k in ("genotype", "diplotype", "allele", "star", "call")
                ):
                    gt_like_cols.add(ci)
            start_r = 1 if has_header else 0
            for r_pos, c_pos, coord, disp_val in excel_date_cells:
                if r_pos >= start_r and c_pos not in date_like_cols:
                    col_lbl = headers[c_pos] if c_pos < len(headers) else f"col_{c_pos + 1}"
                    raise UniversalParseError(
                        f"Excel date-mangled cell detected in sheet '{excel_sheet_name}' cell {coord} "
                        f"(row {r_pos + 1}, column '{col_lbl}'): '{disp_val}'. "
                        "Format genotype/diplotype columns as Text in Excel before exporting.",
                        error_code="EXCEL_DATE_MANGLED",
                        details={
                            "sheet": excel_sheet_name,
                            "cell": coord,
                            "row": r_pos + 1,
                            "column": col_lbl,
                            "value": disp_val,
                        },
                    )
            for r_off, row_vals in enumerate(data_rows):
                r_num = r_off + (2 if has_header else 1)
                for c_pos in gt_like_cols:
                    if c_pos < len(row_vals) and _EXCEL_DATE_TEXT_RE.match(row_vals[c_pos]):
                        coord = f"{_col_index_to_excel_letters(c_pos)}{r_num}"
                        col_lbl = headers[c_pos] if c_pos < len(headers) else f"col_{c_pos + 1}"
                        raise UniversalParseError(
                            f"Excel date-mangled cell detected in sheet '{excel_sheet_name}' cell {coord} "
                            f"(row {r_num}, column '{col_lbl}'): '{row_vals[c_pos]}'. "
                            "Format genotype/diplotype columns as Text in Excel before exporting.",
                            error_code="EXCEL_DATE_MANGLED",
                            details={
                                "sheet": excel_sheet_name,
                                "cell": coord,
                                "row": r_num,
                                "column": col_lbl,
                                "value": row_vals[c_pos],
                            },
                        )

        id_idx: Optional[int] = None
        chrom_idx: Optional[int] = None
        pos_idx: Optional[int] = None
        ref_idx: Optional[int] = None
        alt_idx: Optional[int] = None
        gt_idx: Optional[int] = None
        a1_idx: Optional[int] = None
        a2_idx: Optional[int] = None
        sample_idx: Optional[int] = None
        extra_cols: list[str] = []

        if confirmed_mapping is not None:
            role_by_col = validate_column_role_mapping(confirmed_mapping, require_confirmed=True)
            for idx, h in enumerate(headers):
                role = role_by_col.get(h, "ignore")
                if role == "rsid" and id_idx is None:
                    id_idx = idx
                elif role == "chrom" and chrom_idx is None:
                    chrom_idx = idx
                elif role == "pos" and pos_idx is None:
                    pos_idx = idx
                elif role == "ref" and ref_idx is None:
                    ref_idx = idx
                elif role == "alt" and alt_idx is None:
                    alt_idx = idx
                elif role == "genotype" and gt_idx is None:
                    gt_idx = idx
                elif role == "allele1" and a1_idx is None:
                    a1_idx = idx
                elif role == "allele2" and a2_idx is None:
                    a2_idx = idx
                elif role == "sample_id" and sample_idx is None:
                    sample_idx = idx
                elif role == "ignore":
                    extra_cols.append(h)
        elif has_header:
            id_idx = _first_matching_idx(headers_low, _ID_HEADER_ALIASES)
            chrom_idx = _first_matching_idx(headers_low, _CHROM_HEADER_ALIASES)
            pos_idx = _first_matching_idx(headers_low, _POS_HEADER_ALIASES)
            ref_idx = _first_matching_idx(headers_low, _REF_HEADER_ALIASES)
            alt_idx = _first_matching_idx(headers_low, _ALT_HEADER_ALIASES)
            gt_idx = _first_matching_idx(headers_low, _GT_HEADER_ALIASES)
            a1_idx = _first_matching_idx(headers_low, _A1_HEADER_ALIASES)
            a2_idx = _first_matching_idx(headers_low, _A2_HEADER_ALIASES)
            sample_idx = _first_matching_idx(headers_low, _SAMPLE_HEADER_ALIASES)
            used = {x for x in (id_idx, chrom_idx, pos_idx, ref_idx, alt_idx, gt_idx, a1_idx, a2_idx, sample_idx) if x is not None}
            extra_cols = [headers[i] for i in range(len(headers)) if i not in used]
        else:
            # Headerless deterministic detection: 2 cols (id, gt) or 4 cols (rsid, chrom, pos, gt)
            _CHROM_TOKEN_RE = re.compile(r"^(chr)?(1[0-9]|2[0-2]|[1-9]|X|Y|M|MT)$", re.IGNORECASE)
            for i in range(len(first)):
                col_samples = [r[i] if i < len(r) else "" for r in data_rows[:15]]
                nonblank = [v.strip() for v in col_samples if str(v).strip()]
                if not nonblank:
                    continue
                if id_idx is None and any(_extract_rsid_and_embedded(v) != (None, None) for v in col_samples):
                    id_idx = i
                elif chrom_idx is None and sum(1 for v in nonblank if _CHROM_TOKEN_RE.match(v)) >= max(1, int(0.8 * len(nonblank))):
                    chrom_idx = i
                elif pos_idx is None and sum(1 for v in nonblank if v.isdigit() and len(v) >= 4) >= max(1, int(0.8 * len(nonblank))):
                    pos_idx = i
                elif gt_idx is None and any(_parse_allele_pair_token(v)[5] in ("letters", "dosage_012") for v in col_samples):
                    gt_idx = i

        has_identifier = id_idx is not None or (chrom_idx is not None and pos_idx is not None)
        has_call_col = gt_idx is not None or (a1_idx is not None and a2_idx is not None)
        if not (has_identifier and has_call_col):
            masked = build_redacted_mapping_prompt_payload(headers, data_rows)["sample_rows_masked"]
            raise ColumnMappingRequiredError(
                "Could not deterministically identify identifier and genotype columns; column mapping confirmation is required.",
                headers=headers,
                masked_rows=masked,
            )

        if not data_rows:
            return ParsedFormatOutput(
                source_format="excel_letters" if is_excel else "delimited_letters",
                source_encoding="header_only",
                strand_convention=FORMAT_STRAND_SPECS["excel_letters" if is_excel else "delimited_letters"],
                genome_build=build,
                explicit_strand_forward=exp_fwd,
                samples={"SAMPLE_1": []},
                total_data_rows=0,
                blank_lines_skipped=blanks,
                extra_columns_ignored=extra_cols,
            )

        samples: dict[str, list[RawVariantRow]] = {}
        seen_kinds: set[str] = set()
        non_rs = 0
        total_rows = 0

        for idx_offset, r in enumerate(data_rows):
            if not any(r):
                blanks += 1
                continue
            row_num = idx_offset + (2 if has_header else 1)
            total_rows += 1
            raw_id = r[id_idx] if (id_idx is not None and id_idx < len(r)) else ""
            exact_rs, emb_rs = _extract_rsid_and_embedded(raw_id)
            if not exact_rs and not emb_rs:
                non_rs += 1
            chrom = _normalize_chrom(r[chrom_idx]) if (chrom_idx is not None and chrom_idx < len(r) and r[chrom_idx]) else None
            pos_raw = r[pos_idx] if (pos_idx is not None and pos_idx < len(r)) else ""
            pos = int(pos_raw) if pos_raw.isdigit() else None
            ref = r[ref_idx].upper() if (ref_idx is not None and ref_idx < len(r) and r[ref_idx]) else None
            alt = r[alt_idx].upper() if (alt_idx is not None and alt_idx < len(r) and r[alt_idx]) else None
            sname = (r[sample_idx] if (sample_idx is not None and sample_idx < len(r) and r[sample_idx]) else "") or "SAMPLE_1"

            if a1_idx is not None and a2_idx is not None and gt_idx is None:
                v1 = r[a1_idx].upper() if a1_idx < len(r) else ""
                v2 = r[a2_idx].upper() if a2_idx < len(r) else ""
                nc = v1 in _NOCALL_TOKENS or v2 in _NOCALL_TOKENS or v1 not in _ACGT or v2 not in _ACGT
                if not nc:
                    seen_kinds.add("letters")
                samples.setdefault(sname, []).append(
                    RawVariantRow(
                        row_number=row_num,
                        raw_variant_id=raw_id,
                        rsid_token=exact_rs,
                        embedded_rsid=emb_rs,
                        chrom=chrom,
                        pos=pos,
                        ref=ref,
                        alt=alt,
                        allele1=None if nc else v1,
                        allele2=None if nc else v2,
                        is_no_call=nc,
                        raw_genotype=f"{v1}{v2}",
                        sample_id_label=sname,
                    )
                )
            else:
                gt_raw = r[gt_idx] if (gt_idx is not None and gt_idx < len(r)) else ""
                # Detect VCF-style 0/1 or 1|1 if ref & alt columns exist!
                m_vcf_gt = re.fullmatch(r"([01])\s*([/|])\s*([01])", gt_raw.strip())
                if m_vcf_gt and ref and alt and ref in _ACGT and alt in _ACGT:
                    i1, sep, i2 = int(m_vcf_gt.group(1)), m_vcf_gt.group(2), int(m_vcf_gt.group(3))
                    pair = [ref, alt]
                    seen_kinds.add("vcf_gt")
                    samples.setdefault(sname, []).append(
                        RawVariantRow(
                            row_number=row_num,
                            raw_variant_id=raw_id,
                            rsid_token=exact_rs,
                            embedded_rsid=emb_rs,
                            chrom=chrom,
                            pos=pos,
                            ref=ref,
                            alt=alt,
                            allele1=pair[i1],
                            allele2=pair[i2],
                            phased=(sep == "|"),
                            is_no_call=False,
                            raw_genotype=gt_raw,
                            sample_id_label=sname,
                        )
                    )
                    continue
                if m_vcf_gt and not (ref and alt):
                    # Convert VCF 0/1 numeric index only once ref/alt are resolved via master_variants? Wait:
                    # Wait: in VCF GT without ref/alt columns, `0/1` always counts REF(0) vs ALT(1)!
                    # Map 0->ref, 1->alt ONLY if format encoding is recorded as vcf_gt_indexed!
                    i1, sep, i2 = int(m_vcf_gt.group(1)), m_vcf_gt.group(2), int(m_vcf_gt.group(3))
                    seen_kinds.add("vcf_gt")
                    samples.setdefault(sname, []).append(
                        RawVariantRow(
                            row_number=row_num,
                            raw_variant_id=raw_id,
                            rsid_token=exact_rs,
                            embedded_rsid=emb_rs,
                            chrom=chrom,
                            pos=pos,
                            ref=ref,
                            alt=alt,
                            dosage_value=(i1 + i2),
                            phased=(sep == "|"),
                            is_no_call=False,
                            raw_genotype=gt_raw,
                            sample_id_label=sname,
                            row_flags=("vcf_gt_indexed",),
                        )
                    )
                    continue

                a1, a2, phased, nc, dosage_v, kind = _parse_allele_pair_token(gt_raw)
                row_flags_extra: tuple[str, ...] = ()
                if kind == "dosage_out_of_range":
                    nc = True
                    row_flags_extra = ("dosage_out_of_range",)
                elif kind == "unparseable":
                    # Record as no-call (never 0) and track kind
                    nc = True
                elif kind in ("letters", "single_base"):
                    seen_kinds.add("letters")
                elif kind == "dosage_012":
                    seen_kinds.add("dosage_012")

                samples.setdefault(sname, []).append(
                    RawVariantRow(
                        row_number=row_num,
                        raw_variant_id=raw_id,
                        rsid_token=exact_rs,
                        embedded_rsid=emb_rs,
                        chrom=chrom,
                        pos=pos,
                        ref=ref,
                        alt=alt,
                        allele1=a1,
                        allele2=a2,
                        dosage_value=dosage_v,
                        phased=phased,
                        is_no_call=nc,
                        raw_genotype=gt_raw,
                        sample_id_label=sname,
                        row_flags=row_flags_extra,
                    )
                )

        if "dosage_012" in seen_kinds and "letters" in seen_kinds:
            raise UniversalParseError(
                "Encoding cannot be mixed: column contains both numeric 0/1/2 dosage and DNA letters.",
                error_code="ENCODING_MIXED",
            )
        if "dosage_012" in seen_kinds:
            enc = "dosage_012"
            fmt_key = "numeric_dosage"
        elif "vcf_gt" in seen_kinds:
            enc = "vcf_gt"
            fmt_key = "delimited_letters"
        elif "letters" in seen_kinds:
            enc = "letter_alleles"
            fmt_key = "excel_letters" if is_excel else "delimited_letters"
        else:
            enc = "all_nocall"
            fmt_key = "excel_letters" if is_excel else "delimited_letters"

        if not samples:
            samples = {"SAMPLE_1": []}

        return ParsedFormatOutput(
            source_format=fmt_key,
            source_encoding=enc,
            strand_convention=FORMAT_STRAND_SPECS[fmt_key],
            genome_build=build,
            explicit_strand_forward=exp_fwd,
            samples=samples,
            total_data_rows=total_rows,
            blank_lines_skipped=blanks,
            non_rs_rows=non_rs,
            extra_columns_ignored=extra_cols,
        )


PARSER_REGISTRY: list[BaseGenotypeParser] = [
    VcfGenotypeParser(),
    PlinkGenotypeParser(),
    IlluminaFinalReportParser(),
    Two3AndMeAncestryParser(),
    JsonGenotypeParser(),
    DelimitedTabularParser(),
]


def _resolve_retired_rsid(rsid: str, retired_map: dict[str, RetiredRsidEntry]) -> tuple[str, bool, bool]:
    """Return (canonical_rsid, was_retired, allele_equivalence_verified)."""
    cur = rsid.strip().lower()
    visited = {cur}
    was_retired = False
    verified = True
    while cur in retired_map:
        entry = retired_map[cur]
        was_retired = True
        verified = verified and entry.allele_equivalence_verified
        nxt = entry.canonical_rsid.strip().lower()
        if nxt in visited:
            break
        visited.add(nxt)
        cur = nxt
    return cur, was_retired, verified


def _detect_build_by_coordinates(
    rows: Sequence[RawVariantRow],
    index: VariantReferenceIndex,
    header_build: Optional[str],
) -> tuple[Optional[str], int, int]:
    """Return (resolved_build_or_None, grch37_hits, grch38_hits)."""
    if header_build == "AMBIGUOUS":
        # Round 13 (c): conflicting build declarations -> build_mismatch semantics:
        # rsID matching still works, but no position matching and no inferred build.
        return None, 0, 0
    if header_build in ("GRCh37", "GRCh38"):
        return header_build, 0, 0
    hits37 = 0
    hits38 = 0
    needs_coord_matching = False
    for r in rows:
        if not r.chrom or r.pos is None:
            continue
        if not r.rsid_token and not r.embedded_rsid:
            needs_coord_matching = True
        key = (_normalize_chrom(r.chrom), int(r.pos))
        if key in index.by_grch37:
            hits37 += 1
        if key in index.by_grch38:
            hits38 += 1

    if hits37 > 0 and hits38 == 0:
        return "GRCh37", hits37, hits38
    if hits38 > 0 and hits37 == 0:
        return "GRCh38", hits37, hits38
    if needs_coord_matching:
        if hits37 > 0 and hits38 > 0:
            raise GenomeBuildAmbiguousError(
                f"Ambiguous genome build: coordinates match both GRCh37 ({hits37} hits) and GRCh38 ({hits38} hits). Specify genome_build explicitly."
            )
        raise GenomeBuildAmbiguousError(
            "Unable to determine genome build (GRCh37 vs GRCh38): no uploaded coordinates matched known panel positions."
        )
    return None, hits37, hits38


def _resolve_master_variant_for_row(
    row: RawVariantRow,
    index: VariantReferenceIndex,
    resolved_build: Optional[str],
) -> tuple[Optional[MasterVariantSpec], str, bool]:
    """Match order A3: exact rsid -> embedded rsid -> chrom+pos+ref/alt against master_variants."""
    # 1. Exact rsID
    if row.rsid_token:
        canon, was_retired, equiv_ok = _resolve_retired_rsid(row.rsid_token, index.retired_map)
        spec = index.by_rsid.get(canon)
        if spec is not None:
            return spec, ("rsid_retired" if was_retired else "rsid_exact"), equiv_ok
        return None, "unmatched", equiv_ok

    # 2. Embedded rsID token in probe name
    if row.embedded_rsid:
        canon, _, equiv_ok = _resolve_retired_rsid(row.embedded_rsid, index.retired_map)
        spec = index.by_rsid.get(canon)
        if spec is not None:
            return spec, "probe_embedded_rsid", equiv_ok
        return None, "unmatched", equiv_ok

    # 3. chrom + pos + ref/alt against detected genome build
    if row.chrom and row.pos is not None and resolved_build in ("GRCh37", "GRCh38"):
        lookup = index.by_grch37 if resolved_build == "GRCh37" else index.by_grch38
        cands = lookup.get((_normalize_chrom(row.chrom), int(row.pos)), [])
        if cands:
            for spec in cands:
                expected = {spec.ref_allele, spec.alt_allele}
                if row.ref and row.alt and {row.ref, row.alt} == expected:
                    return spec, f"chrom_pos_{resolved_build.lower()}", spec.allele_equivalence_verified
                if row.allele1 and row.allele2:
                    obs = {row.allele1, row.allele2}
                    comp_exp = {_COMPLEMENT.get(spec.ref_allele, ""), _COMPLEMENT.get(spec.alt_allele, "")}
                    if obs <= expected or obs <= comp_exp:
                        return spec, f"chrom_pos_{resolved_build.lower()}", spec.allele_equivalence_verified
            return cands[0], f"chrom_pos_{resolved_build.lower()}_refalt_unverified", cands[0].allele_equivalence_verified

    return None, "unmatched", True


def _resolve_companion_counted_allele(
    numeric_rows: Sequence[RawVariantRow],
    companion_bytes: bytes,
    companion_filename: str,
    index: VariantReferenceIndex,
) -> str:
    """Verify 100% concordance against a companion letter file to determine 'alt' vs 'ref'."""
    comp_parsed = _parse_raw_only(companion_bytes, companion_filename)
    first_comp_sample = next(iter(comp_parsed.samples.values()), [])
    comp_build, _, _ = _detect_build_by_coordinates(first_comp_sample, index, comp_parsed.genome_build)

    comp_letters: dict[str, tuple[str, str]] = {}
    for cr in first_comp_sample:
        spec, _mby, eq_ok = _resolve_master_variant_for_row(cr, index, comp_build)
        if spec is None or not eq_ok or cr.is_no_call or not cr.allele1 or not cr.allele2:
            continue
        if {spec.ref_allele, spec.alt_allele} in ({"A", "T"}, {"C", "G"}):
            continue
        a1, a2, ok, _flags = _orient_alleles_to_forward(
            cr.allele1,
            cr.allele2,
            spec,
            fixed_forward=(comp_parsed.strand_convention.fixed_forward or comp_parsed.explicit_strand_forward),
        )
        if ok and a1 and a2:
            comp_letters[spec.rsid] = tuple(sorted((a1, a2)))  # type: ignore[assignment]

    matches_alt = 0
    mismatches_alt: list[dict[str, Any]] = []
    matches_ref = 0
    mismatches_ref: list[dict[str, Any]] = []

    for nr in numeric_rows:
        if nr.is_no_call or nr.dosage_value is None:
            continue
        spec, _mby, _eq = _resolve_master_variant_for_row(nr, index, None)
        if spec is None or spec.rsid not in comp_letters:
            continue
        obs_pair = comp_letters[spec.rsid]
        d = int(nr.dosage_value)
        exp_alt = {
            0: (spec.ref_allele, spec.ref_allele),
            1: tuple(sorted((spec.ref_allele, spec.alt_allele))),
            2: (spec.alt_allele, spec.alt_allele),
        }[d]
        exp_ref = {
            0: (spec.alt_allele, spec.alt_allele),
            1: tuple(sorted((spec.ref_allele, spec.alt_allele))),
            2: (spec.ref_allele, spec.ref_allele),
        }[d]

        if obs_pair == exp_alt:
            matches_alt += 1
        else:
            mismatches_alt.append({"rsid": spec.rsid, "dosage": d, "expected_alt": "".join(exp_alt), "companion": "".join(obs_pair)})

        if obs_pair == exp_ref:
            matches_ref += 1
        else:
            mismatches_ref.append({"rsid": spec.rsid, "dosage": d, "expected_ref": "".join(exp_ref), "companion": "".join(obs_pair)})

    if (matches_alt + len(mismatches_alt)) == 0:
        raise EncodingUnknownError("Companion letters file has zero shared non-ambiguous SNPs with numeric file.")

    if not mismatches_alt and mismatches_ref:
        return "alt"
    if not mismatches_ref and mismatches_alt:
        return "ref"
    if not mismatches_alt and not mismatches_ref:
        raise EncodingUnknownError(
            "Companion file matched only heterozygous loci; cannot distinguish whether dosage counts alt or ref allele."
        )
    # Any discordance under best hypothesis halts run per A5/prompt 6
    worst = mismatches_alt if len(mismatches_alt) <= len(mismatches_ref) else mismatches_ref
    raise EncodingDiscordanceError(
        f"Companion letters file is discordant with numeric dosage at {len(worst)} non-ambiguous SNP(s).",
        discordant_loci=worst,
    )


def _orient_alleles_to_forward(
    a1: str,
    a2: str,
    spec: MasterVariantSpec,
    *,
    fixed_forward: bool,
) -> tuple[Optional[str], Optional[str], bool, tuple[str, ...]]:
    """Resolve raw DNA letters onto master_variants forward strand."""
    ref = spec.ref_allele.upper()
    alt = spec.alt_allele.upper()
    if ref not in _ACGT or alt not in _ACGT:
        return None, None, False, ("not_assayable_from_snv",)

    is_palindromic = {ref, alt} in ({"A", "T"}, {"C", "G"})
    if is_palindromic and not fixed_forward:
        return None, None, False, ("strand_ambiguous_palindromic",)

    obs = {a1, a2}
    if obs <= {ref, alt}:
        return a1, a2, True, ()

    if fixed_forward:
        return None, None, False, ("implausible_allele_for_variant",)

    c1 = _COMPLEMENT.get(a1, "")
    c2 = _COMPLEMENT.get(a2, "")
    if c1 and c2 and {c1, c2} <= {ref, alt}:
        return c1, c2, True, ("strand_complement_resolved",)

    return None, None, False, ("implausible_allele_for_variant",)


# Round 12/13: forward-strand comparison helpers. Panel ref/alt (spec.ref_allele/alt_allele)
# may be stored forward, complement, or swapped relative to dbSNP forward alleles;
# build-specific forward columns (master_variants.forward_*) resolve which.
# rs776746 forward columns were filled in Round 13 from dbSNP re-check, so no
# hard-coded special case remains.


def _forward_for_build(spec: MasterVariantSpec, build: Optional[str]) -> Optional[tuple[str, tuple[str, ...]]]:
    order = ["GRCh38", "GRCh37"] if (build or "").strip().upper().startswith("GRCH38") else ["GRCh37", "GRCh38"]
    for b in order:
        ref = spec.forward_ref_grch37 if b == "GRCh37" else spec.forward_ref_grch38
        alts = spec.forward_alts_grch37 if b == "GRCh37" else spec.forward_alts_grch38
        if ref and alts:
            return (ref, alts)
    return None


def _forward_verified(spec: MasterVariantSpec) -> bool:
    return bool(spec.forward_strand_verified)


def _forward_to_panel_map(spec: MasterVariantSpec, build: Optional[str]) -> Optional[dict[str, str]]:
    """Map forward-strand allele -> panel (master_variants) allele for this build."""
    fwd = _forward_for_build(spec, build)
    if not fwd:
        return None
    fref, falts = fwd[0].upper(), tuple(a.upper() for a in fwd[1])
    pref, palt = spec.ref_allele.upper(), spec.alt_allele.upper()
    if pref == fref and palt in falts:
        return {fref: pref, palt: palt}
    if pref == _COMPLEMENT.get(fref, "") and _COMPLEMENT.get(palt, "") in falts:
        return {fref: pref, _COMPLEMENT[palt]: palt}
    if pref in falts and palt == fref:
        return {fref: palt, pref: pref}
    return None


def _is_palindromic_pair(ref: str, alt: str) -> bool:
    return {ref, alt} in ({"A", "T"}, {"C", "G"})


def _spec_palindromic_forward(spec: "MasterVariantSpec", build: Optional[str]) -> bool:
    """Task D: palindromic on the panel-relevant forward allele pair.

    Compares forward(panel REF) vs forward(panel ALT) — not forward REF vs
    the first entry of a multi-allelic forward ALT list (which mis-flagged
    rs28371686/rs75017182 as non-palindromic).
    """
    fmap = _forward_to_panel_map(spec, build) if build else None
    if fmap:
        panel_to_fwd: dict[str, str] = {}
        for fb, pb in fmap.items():
            panel_to_fwd.setdefault(str(pb).upper(), str(fb).upper())
        fr = panel_to_fwd.get(spec.ref_allele.upper())
        fa = panel_to_fwd.get(spec.alt_allele.upper())
        if fr and fa:
            return _is_palindromic_pair(fr, fa)
    return _is_palindromic_pair(spec.ref_allele.upper(), spec.alt_allele.upper())


def _parse_raw_only(
    raw_bytes: bytes,
    filename: str = "",
    *,
    confirmed_mapping: Optional[dict[str, Any]] = None,
    companion_map_bytes: Optional[bytes] = None,
) -> ParsedFormatOutput:
    # Support zip bundle for PLINK .ped + .map
    if raw_bytes[:2] == b"PK" and (filename or "").lower().endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            names = zf.namelist()
            ped_name = next((n for n in names if n.lower().endswith(".ped")), None)
            map_name = next((n for n in names if n.lower().endswith(".map")), None)
            if ped_name and map_name:
                ped_bytes = zf.read(ped_name)
                map_bytes = zf.read(map_name)
                text_data, _, _ = _decode_and_decompress(ped_bytes, ped_name)
                return PlinkGenotypeParser().parse(
                    text_data=text_data,
                    excel_bytes=None,
                    filename=ped_name,
                    companion_map_bytes=map_bytes,
                    raw_bytes=ped_bytes,
                )

    text_data, _was_gz, excel_bytes = _decode_and_decompress(raw_bytes, filename)
    for parser in PARSER_REGISTRY:
        if parser.can_parse(
            text_data=text_data,
            excel_bytes=excel_bytes,
            filename=filename,
            companion_map_bytes=companion_map_bytes,
        ):
            return parser.parse(
                text_data=text_data,
                excel_bytes=excel_bytes,
                filename=filename,
                confirmed_mapping=confirmed_mapping,
                companion_map_bytes=companion_map_bytes,
                raw_bytes=raw_bytes,
            )
    raise UniversalParseError("Unsupported genotype file format.")


DOSAGE_SOURCE_ENCODINGS: frozenset[str] = frozenset({"dosage_012", "numeric_dosage_012", "numeric_dosage"})


def verify_counted_alleles(
    matched_by_rsid: dict[str, CanonicalRecord],
    index: VariantReferenceIndex,
    *,
    counted_allele: Optional[str],
    source_encoding: str,
    convention_verified: bool,
) -> dict[str, Any]:
    """Per-rsID counted-allele verification for numeric-dosage sources (derived).

    The declared counted allele (alt/ref) is checked per rsID against
    master_variants ref/alt and the allele_variant_map defining alleles:
    - companion-verified conversions: every rsID verified by companion letters;
    - declared counted base equals every defining allele: verified_by_db_definition;
    - defining alleles are all the *other* base (e.g. CYP3A5 rs776746, whose
      *3 defining allele is the reference base): ref-counted exception, unverified;
    - no defining-allele rows or mixed defining bases: unverified.
    Letter-based sources are self-describing letters and need no dosage check.
    """
    is_dosage = source_encoding in DOSAGE_SOURCE_ENCODINGS
    by_rsid: dict[str, Any] = {}
    unverified: list[str] = []
    for rsid in sorted(matched_by_rsid):
        spec = index.by_rsid.get(rsid)
        counted = (counted_allele or "").strip().lower() or None
        counted_base = None
        if spec is not None and counted == "alt":
            counted_base = spec.alt_allele or None
        elif spec is not None and counted == "ref":
            counted_base = spec.ref_allele or None
        defining = list(spec.defining_alleles) if spec is not None else []
        if not is_dosage:
            status, verified = "not_applicable_letters", True
        elif convention_verified:
            status, verified = "verified_companion", True
        elif spec is None:
            status, verified = "unverified_no_master_variant", False
        elif not defining:
            status, verified = "unverified_no_defining_allele", False
        elif counted_base is not None and all(d == counted_base for d in defining):
            status, verified = "verified_by_db_definition", True
        elif counted_base is not None and any(d == counted_base for d in defining):
            status, verified = "unverified_mixed_defining_alleles", False
        else:
            status, verified = "unverified_ref_counted_exception", False
        if not verified:
            unverified.append(rsid)
        by_rsid[rsid] = {
            "status": status,
            "verified": verified,
            "counted_allele": counted,
            "expected_counted_base": counted_base,
            "defining_alleles": defining,
            "ref_allele": (spec.ref_allele or None) if spec is not None else None,
            "alt_allele": (spec.alt_allele or None) if spec is not None else None,
            "gene_symbol": spec.gene_symbol if spec is not None else None,
        }
    return {
        "by_rsid": by_rsid,
        "unverified_rsids": unverified,
        "verified_count": len(by_rsid) - len(unverified),
        "total": len(by_rsid),
        "source_encoding": source_encoding,
        "convention_verified": convention_verified,
    }


def unverified_counted_alleles_from_payload(payload: dict[str, Any]) -> list[str]:
    """RsIDs whose counted allele is unverified in a stored report payload.

    Only numeric-dosage sources are gated; letter-based sources return [].
    Payloads generated before per-rsID verification existed return their
    recorded unverified list if present, else [] (no fabricated failures).
    """
    if not isinstance(payload, dict):
        return []
    conv = ((payload.get("audit") or {}).get("conversion") or {})
    if conv.get("source_encoding") not in DOSAGE_SOURCE_ENCODINGS:
        return []
    verification = conv.get("counted_allele_verification") or {}
    by_rsid = verification.get("by_rsid") or {}
    if by_rsid:
        return sorted(r for r, e in by_rsid.items() if isinstance(e, dict) and not e.get("verified"))
    recorded = verification.get("unverified_rsids")
    return sorted(recorded) if isinstance(recorded, list) else []


def convert_genotype_upload(
    raw_bytes: bytes,
    index: VariantReferenceIndex,
    *,
    filename: str = "",
    confirmed_mapping: Optional[dict[str, Any]] = None,
    dosage_counted_allele: Optional[str] = None,
    companion_bytes: Optional[bytes] = None,
    companion_filename: str = "",
    companion_map_bytes: Optional[bytes] = None,
    sample_selector: Optional[str] = None,
    multi_sample_mode: str = "ask",
    low_coverage_threshold: float = 0.50,
    mapping_id: Optional[int] = None,
    genome_build_override: Optional[str] = None,
    strand_override: Optional[str] = None,
) -> list[SampleConversionResult]:
    """Convert any uploaded genotype file into canonical forward-strand records per sample."""
    file_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    parsed = _parse_raw_only(
        raw_bytes,
        filename,
        confirmed_mapping=confirmed_mapping,
        companion_map_bytes=companion_map_bytes,
    )

    sample_labels = list(parsed.samples.keys())
    if sample_selector:
        if sample_selector not in parsed.samples:
            raise UniversalParseError(f"Requested sample '{sample_selector}' not found in file ({sample_labels}).")
        selected_labels = [sample_selector]
    elif len(sample_labels) > 1:
        if multi_sample_mode == "all":
            selected_labels = sample_labels
        elif multi_sample_mode == "ask":
            raise MultiSampleSelectionRequiredError(sample_labels)
        else:
            raise UniversalParseError(f"Invalid multi_sample_mode '{multi_sample_mode}'.")
    else:
        selected_labels = sample_labels

    # Numeric dosage resolution gate (A5)
    resolved_counted_allele: Optional[str] = None
    convention_verified = True
    counted_is_panel = False  # companion-resolved counted allele is in panel orientation; user-declared is forward (Round 12)
    if parsed.source_encoding == "dosage_012":
        first_rows = parsed.samples[selected_labels[0]]
        if companion_bytes is not None:
            resolved_counted_allele = _resolve_companion_counted_allele(
                first_rows, companion_bytes, companion_filename, index
            )
            convention_verified = True
            counted_is_panel = True
        elif dosage_counted_allele and dosage_counted_allele.strip().lower() in ("alt", "ref"):
            resolved_counted_allele = dosage_counted_allele.strip().lower()
            convention_verified = False
            parsed.warnings.append(
                f"numeric {resolved_counted_allele.upper()} dosage convention applied; source convention not verified"
            )
        else:
            raise EncodingUnknownError()

    results: list[SampleConversionResult] = []
    for s_label in selected_labels:
        rows = parsed.samples[s_label]
        sample_id = f"smp-{file_sha256[:12]}-{uuid.uuid4().hex[:8]}"
        effective_header_build = (
            parsed.genome_build
            if parsed.genome_build in ("GRCh37", "GRCh38")
            else (
                genome_build_override.strip()
                if genome_build_override and genome_build_override.strip() in ("GRCh37", "GRCh38")
                else parsed.genome_build
            )
        )
        resolved_build, _, _ = _detect_build_by_coordinates(rows, index, effective_header_build)

        fixed_fwd = (
            parsed.strand_convention.fixed_forward
            or parsed.explicit_strand_forward
            or (str(strand_override or "").strip().lower() in ("forward", "plus", "+"))
        )
        declared_orientation = (
            "forward" if fixed_fwd
            else ("minus" if str(strand_override or "").strip().lower() in ("minus", "-", "reverse") else None)
        )
        evidence_orientation: Optional[str] = None
        if declared_orientation is None:
            _vf = _vm = 0
            for _r in rows:
                if _r.is_no_call or not _r.allele1 or not _r.allele2 or _r.dosage_value is not None:
                    continue
                _spec, _, _ = _resolve_master_variant_for_row(_r, index, resolved_build)
                if _spec is None or not _forward_verified(_spec):
                    continue
                _fwd = _forward_for_build(_spec, resolved_build)
                if not _fwd or not _fwd[1] or _spec_palindromic_forward(_spec, resolved_build):
                    continue
                _obs = {_r.allele1.upper(), _r.allele2.upper()}
                _fset = {_fwd[0].upper()} | {a.upper() for a in _fwd[1]}
                _cset = {_COMPLEMENT.get(x, x) for x in _fset}
                if _obs <= _fset and not _obs <= _cset:
                    _vf += 1
                elif _obs <= _cset and not _obs <= _fset:
                    _vm += 1
            if _vm > 0 and _vf == 0:
                evidence_orientation = "minus"
            elif _vf > 0 and _vm == 0:
                evidence_orientation = "forward"
        records: list[CanonicalRecord] = []
        by_rsid: dict[str, CanonicalRecord] = {}
        state_history_by_rsid: dict[str, list[tuple[Optional[str], Optional[str], str, RawVariantRow]]] = {}
        match_by_method: dict[str, int] = {}
        matched_count = 0
        unmatched_count = 0

        for row in rows:
            spec, matched_by, equiv_ok = _resolve_master_variant_for_row(row, index, resolved_build)
            flags = list(row.row_flags)
            _raw_gt = str(row.raw_genotype or "").strip()
            if "dosage_out_of_range" not in flags and re.fullmatch(r"[+-]?\d+(?:\.\d+)?", _raw_gt):
                try:
                    _dv = float(_raw_gt)
                except ValueError:
                    _dv = None
                # Phase 2 fix: only flag values genuinely outside {0,1,2}
                # (previously every valid dosage 0/1/2 was flagged).
                if _dv is not None and _dv not in (0.0, 1.0, 2.0):
                    flags.append("dosage_out_of_range")

            if spec is None:
                unmatched_count += 1
                rec = CanonicalRecord(
                    sample_id=sample_id,
                    rsid=row.rsid_token or row.embedded_rsid,
                    chrom=row.chrom,
                    pos=row.pos,
                    genome_build=resolved_build,
                    allele1=None,
                    allele2=None,
                    phased=row.phased,
                    source_format=parsed.source_format,
                    source_encoding=parsed.source_encoding,
                    qc_flags=tuple(flags + (["unmatched_variant"] if not row.is_no_call else ["unmatched_variant", "no_call"])),
                    raw_variant_id=row.raw_variant_id,
                    raw_genotype=row.raw_genotype,
                    row_number=row.row_number,
                    counted_allele=(resolved_counted_allele if row.dosage_value is not None else None),
                    interpretation=f"source={row.raw_genotype} encoding={parsed.source_encoding} matched_by={matched_by}",
                    master_variant_id=None,
                    matched_by="unmatched",
                    call_status="unmatched",
                    alt_allele_count=None,
                )
                records.append(rec)
                continue

            matched_count += 1
            match_by_method[matched_by] = match_by_method.get(matched_by, 0) + 1

            # Non-SNV / CNV / unverified-equivalence guard (A4)
            if (
                spec.is_structural_or_cnv
                or spec.variant_type in _NON_SNV_TYPES
                or not spec.allele_equivalence_verified
                or not equiv_ok
            ):
                qc_reason = (
                    "allele_equivalence_unverified"
                    if (not spec.allele_equivalence_verified or not equiv_ok)
                    else "not_assayable_from_snv"
                )
                rec = CanonicalRecord(
                    sample_id=sample_id,
                    rsid=spec.rsid,
                    chrom=spec.chrom,
                    pos=(spec.pos_grch38 if resolved_build == "GRCh38" else spec.pos_grch37) or row.pos,
                    genome_build=resolved_build,
                    allele1=None,
                    allele2=None,
                    phased=False,
                    source_format=parsed.source_format,
                    source_encoding=parsed.source_encoding,
                    qc_flags=tuple(flags + [qc_reason]),
                    raw_variant_id=row.raw_variant_id,
                    raw_genotype=row.raw_genotype,
                    row_number=row.row_number,
                    counted_allele=(resolved_counted_allele if row.dosage_value is not None else None),
                    interpretation=f"source={row.raw_genotype} encoding={parsed.source_encoding} matched_by={matched_by}",
                    master_variant_id=spec.variant_id,
                    matched_by=matched_by,
                    call_status="no_call",
                    alt_allele_count=None,
                )
                records.append(rec)
                state_history_by_rsid.setdefault(spec.rsid, []).append((None, None, "no_call", row))
                by_rsid[spec.rsid] = rec
                continue

            # Explicit no-call
            if row.is_no_call:
                rec = CanonicalRecord(
                    sample_id=sample_id,
                    rsid=spec.rsid,
                    chrom=spec.chrom,
                    pos=(spec.pos_grch38 if resolved_build == "GRCh38" else spec.pos_grch37) or row.pos,
                    genome_build=resolved_build,
                    allele1=None,
                    allele2=None,
                    phased=False,
                    source_format=parsed.source_format,
                    source_encoding=parsed.source_encoding,
                    qc_flags=tuple(flags + ["no_call"]),
                    raw_variant_id=row.raw_variant_id,
                    raw_genotype=row.raw_genotype,
                    row_number=row.row_number,
                    counted_allele=(resolved_counted_allele if row.dosage_value is not None else None),
                    interpretation=f"source={row.raw_genotype} encoding={parsed.source_encoding} matched_by={matched_by}",
                    master_variant_id=spec.variant_id,
                    matched_by=matched_by,
                    call_status="no_call",
                    alt_allele_count=None,
                )
                records.append(rec)
                state_history_by_rsid.setdefault(spec.rsid, []).append((None, None, "no_call", row))
                by_rsid.setdefault(spec.rsid, rec)
                continue

            # Convert VCF 0/1 indexed without explicit REF/ALT columns or numeric 0/1/2 dosage
            a1, a2 = row.allele1, row.allele2
            if "vcf_gt_indexed" in flags and row.dosage_value is not None:
                # GT 0/0 -> 0 alt copies, 0/1 -> 1 alt copy, 1/1 -> 2 alt copies
                d = int(row.dosage_value)
                a1 = spec.ref_allele if d < 2 else spec.alt_allele
                a2 = spec.ref_allele if d == 0 else spec.alt_allele
            elif row.dosage_value is not None:
                d = int(row.dosage_value)
                counted = resolved_counted_allele or "alt"
                panel_alt_count: Optional[int] = None
                if not counted_is_panel and _forward_verified(spec):
                    # Round 12/13: user-declared counted allele is relative to FORWARD strand.
                    # The counted forward allele is the one corresponding (via the
                    # forward->panel map) to the panel alt (counted='alt') or panel ref
                    # (counted='ref'); this handles swapped builds such as rs776746 GRCh38
                    # and multi-allelic dbSNP alt lists whose first entry is not the panel alt.
                    _fwd = _forward_for_build(spec, resolved_build)
                    _fmap = _forward_to_panel_map(spec, resolved_build) if _fwd else None
                    if _fwd and _fmap:
                        _target_panel = spec.alt_allele.upper() if counted == "alt" else spec.ref_allele.upper()
                        _counted_fwd = next((fa.upper() for fa, pa in _fmap.items() if pa == _target_panel), None)
                        if _counted_fwd is not None:
                            panel_alt_count = d if _target_panel == spec.alt_allele.upper() else 2 - d
                if panel_alt_count is None:
                    panel_alt_count = d if counted == "alt" else 2 - d
                a1 = spec.alt_allele if panel_alt_count == 2 else spec.ref_allele
                a2 = spec.alt_allele if panel_alt_count >= 1 else spec.ref_allele
                if not convention_verified:
                    flags.append("dosage_declared_by_user_not_verified")

            if not a1 or not a2:
                rec = CanonicalRecord(
                    sample_id=sample_id,
                    rsid=spec.rsid,
                    chrom=spec.chrom,
                    pos=(spec.pos_grch38 if resolved_build == "GRCh38" else spec.pos_grch37) or row.pos,
                    genome_build=resolved_build,
                    allele1=None,
                    allele2=None,
                    phased=row.phased,
                    source_format=parsed.source_format,
                    source_encoding=parsed.source_encoding,
                    qc_flags=tuple(flags + ["no_call"]),
                    raw_variant_id=row.raw_variant_id,
                    raw_genotype=row.raw_genotype,
                    row_number=row.row_number,
                    counted_allele=(resolved_counted_allele if row.dosage_value is not None else None),
                    interpretation=f"source={row.raw_genotype} encoding={parsed.source_encoding} matched_by={matched_by}",
                    master_variant_id=spec.variant_id,
                    matched_by=matched_by,
                    call_status="no_call",
                    alt_allele_count=None,
                )
                records.append(rec)
                state_history_by_rsid.setdefault(spec.rsid, []).append((None, None, "no_call", row))
                by_rsid.setdefault(spec.rsid, rec)
                continue

            # Round 12: convert letters to forward strand first (declared strand, or
            # file-level evidence for non-palindromic sites), compare to forward
            # ref/alts, then translate to panel orientation. Palindromic sites are
            # never flipped by inference. Unverified-forward variants are not
            # callable from letter files.
            is_dosage_resolved = row.dosage_value is not None and resolved_counted_allele is not None
            if is_dosage_resolved or "vcf_gt_indexed" in flags:
                fa1, fa2, orient_ok, orient_flags = a1, a2, True, ()
            elif not _forward_verified(spec):
                fa1, fa2, orient_ok, orient_flags = None, None, False, ("forward_strand_unverified",)
            elif spec.ref_allele.upper() not in _ACGT or spec.alt_allele.upper() not in _ACGT:
                fa1, fa2, orient_ok, orient_flags = _orient_alleles_to_forward(a1, a2, spec, fixed_forward=False)
            else:
                _fwd = _forward_for_build(spec, resolved_build)
                _fmap = _forward_to_panel_map(spec, resolved_build) if _fwd else None
                if not _fwd or not _fmap or not _fwd[1]:
                    fa1, fa2, orient_ok, orient_flags = None, None, False, ("forward_strand_unverified",)
                else:
                    _fref, _falts = _fwd[0].upper(), tuple(a.upper() for a in _fwd[1])
                    _fset = {_fref} | set(_falts)
                    _pal = _spec_palindromic_forward(spec, resolved_build)
                    _orient = declared_orientation or evidence_orientation
                    _fwd_letters: Optional[tuple[str, str]] = None
                    orient_flags = ()
                    if _pal and declared_orientation is None:
                        orient_flags = ("strand_ambiguous_palindromic",)
                    elif _orient is not None:
                        _fwd_letters = (
                            (_COMPLEMENT.get(a1.upper(), ""), _COMPLEMENT.get(a2.upper(), ""))
                            if _orient == "minus" else (a1.upper(), a2.upper())
                        )
                        if _orient == "minus":
                            orient_flags = ("strand_file_level_minus",)
                    elif {a1.upper(), a2.upper()} <= _fset:
                        _fwd_letters = (a1.upper(), a2.upper())
                    else:
                        orient_flags = ("strand_evidence_absent",)
                    if _fwd_letters is None:
                        fa1, fa2, orient_ok = None, None, False
                    elif any(x not in _fmap for x in _fwd_letters):
                        fa1, fa2, orient_ok = None, None, False
                        orient_flags = orient_flags + ("implausible_allele_for_variant",)
                    else:
                        fa1, fa2 = _fmap[_fwd_letters[0]], _fmap[_fwd_letters[1]]
                        orient_ok = bool(fa1 and fa2)
            flags.extend(orient_flags)
            if not orient_ok or not fa1 or not fa2:
                rec = CanonicalRecord(
                    sample_id=sample_id,
                    rsid=spec.rsid,
                    chrom=spec.chrom,
                    pos=(spec.pos_grch38 if resolved_build == "GRCh38" else spec.pos_grch37) or row.pos,
                    genome_build=resolved_build,
                    allele1=None,
                    allele2=None,
                    phased=row.phased,
                    source_format=parsed.source_format,
                    source_encoding=parsed.source_encoding,
                    qc_flags=tuple(flags),
                    raw_variant_id=row.raw_variant_id,
                    raw_genotype=row.raw_genotype,
                    row_number=row.row_number,
                    counted_allele=(resolved_counted_allele if row.dosage_value is not None else None),
                    interpretation=f"source={row.raw_genotype} encoding={parsed.source_encoding} matched_by={matched_by}",
                    master_variant_id=spec.variant_id,
                    matched_by=matched_by,
                    call_status="no_call",
                    alt_allele_count=None,
                )
                records.append(rec)
                state_history_by_rsid.setdefault(spec.rsid, []).append((None, None, "no_call", row))
                by_rsid.setdefault(spec.rsid, rec)
                continue

            alt_count = (1 if fa1 == spec.alt_allele else 0) + (1 if fa2 == spec.alt_allele else 0)
            rec = CanonicalRecord(
                sample_id=sample_id,
                rsid=spec.rsid,
                chrom=spec.chrom,
                pos=(spec.pos_grch38 if resolved_build == "GRCh38" else spec.pos_grch37) or row.pos,
                genome_build=resolved_build,
                allele1=fa1,
                allele2=fa2,
                phased=row.phased,
                source_format=parsed.source_format,
                source_encoding=parsed.source_encoding,
                qc_flags=tuple(flags),
                raw_variant_id=row.raw_variant_id,
                raw_genotype=row.raw_genotype,
                row_number=row.row_number,
                counted_allele=(resolved_counted_allele if row.dosage_value is not None else None),
                interpretation=f"source={row.raw_genotype} encoding={parsed.source_encoding} matched_by={matched_by}",
                master_variant_id=spec.variant_id,
                matched_by=matched_by,
                call_status="called",
                alt_allele_count=alt_count,
            )
            records.append(rec)
            state_history_by_rsid.setdefault(spec.rsid, []).append((fa1, fa2, "called", row))
            by_rsid[spec.rsid] = rec

        # Replicate / duplicate discordance reconciliation (A7)
        dup_identical = 0
        discordant_dups: list[dict[str, Any]] = []
        for rsid, history in state_history_by_rsid.items():
            if len(history) <= 1:
                continue
            normalized_calls = set()
            for a1, a2, cstat, _raw in history:
                if cstat == "called" and a1 and a2:
                    normalized_calls.add(("called", tuple(sorted((a1, a2)))))
                else:
                    normalized_calls.add(("no_call", ()))
            if len(normalized_calls) == 1:
                dup_identical += len(history) - 1
            else:
                discordant_dups.append(
                    {
                        "rsid": rsid,
                        "replicates": [
                            {
                                "raw_variant_id": r.raw_variant_id,
                                "raw_genotype": r.raw_genotype,
                                "resolved_alleles": f"{a1}/{a2}" if (a1 and a2) else "no-call",
                                "row_number": r.row_number,
                            }
                            for a1, a2, _st, r in history
                        ],
                    }
                )
                prev = by_rsid[rsid]
                by_rsid[rsid] = CanonicalRecord(
                    sample_id=prev.sample_id,
                    rsid=prev.rsid,
                    chrom=prev.chrom,
                    pos=prev.pos,
                    genome_build=prev.genome_build,
                    allele1=None,
                    allele2=None,
                    phased=False,
                    source_format=prev.source_format,
                    source_encoding=prev.source_encoding,
                    qc_flags=tuple(list(prev.qc_flags) + ["replicate_discordant"]),
                    raw_variant_id=prev.raw_variant_id,
                    raw_genotype=prev.raw_genotype,
                    row_number=prev.row_number,
                    counted_allele=prev.counted_allele,
                    interpretation=prev.interpretation,
                    master_variant_id=prev.master_variant_id,
                    matched_by=prev.matched_by,
                    call_status="no_call",
                    alt_allele_count=None,
                )

        counted_verification = verify_counted_alleles(
            by_rsid,
            index,
            counted_allele=resolved_counted_allele,
            source_encoding=parsed.source_encoding,
            convention_verified=convention_verified,
        )

        # Phase 2: warn-only allele-frequency flip check for numeric dosage.
        # Compares the implied ALT allele frequency (as interpreted under the
        # declared encoding) with database reference frequencies; warns when
        # the flipped interpretation fits far better. Never blocks a call.
        extra_warnings: list[str] = []
        if parsed.source_encoding == "dosage_012" and resolved_counted_allele in ("alt", "ref"):
            _pairs: list[tuple[float, float]] = []
            for _rsid, _rec in by_rsid.items():
                if _rec.call_status != "called" or _rec.alt_allele_count is None:
                    continue
                _spec = index.by_rsid.get(_rsid)
                if _spec is None or _spec.alt_frequency is None:
                    continue
                _pairs.append((_rec.alt_allele_count / 2.0, float(_spec.alt_frequency)))
            if len(_pairs) >= 5:
                _implied = sum(p[0] for p in _pairs) / len(_pairs)
                _expected = sum(p[1] for p in _pairs) / len(_pairs)
                _direct_err = abs(_implied - _expected)
                _flipped_err = abs((1.0 - _implied) - _expected)
                if _direct_err > 0.30 and _flipped_err < _direct_err - 0.10:
                    extra_warnings.append(
                        "Dosage encoding may be flipped: implied ALT allele frequency "
                        f"{_implied:.2f} across {len(_pairs)} catalogued variants differs from "
                        f"database reference { _expected:.2f}; keeping declared encoding "
                        f"({resolved_counted_allele.upper()} counted) as a warning only."
                    )

        panel_total = len(index.by_rsid)
        called_panel = sum(1 for rec in by_rsid.values() if rec.call_status == "called")
        no_call_count = sum(1 for rec in by_rsid.values() if rec.call_status == "no_call")
        call_rate = (called_panel / len(by_rsid)) if by_rsid else 0.0
        match_rate = (len(by_rsid) / panel_total) if panel_total else 0.0
        low_cov = match_rate < low_coverage_threshold

        results.append(
            SampleConversionResult(
                sample_id=sample_id,
                sample_label=s_label,
                file_sha256=file_sha256,
                source_format=parsed.source_format,
                source_encoding=parsed.source_encoding,
                genome_build=resolved_build,
                strand_convention=parsed.strand_convention.strand_mode,
                strand_spec_url=parsed.strand_convention.spec_url,
                convention_verified=convention_verified,
                dosage_counted_allele=resolved_counted_allele,
                mapping_id=mapping_id,
                records=records,
                matched_by_rsid=by_rsid,
                total_data_rows=parsed.total_data_rows,
                rows_parsed=len(rows),
                matched_count=len(by_rsid),
                unmatched_count=unmatched_count,
                called_count=called_panel,
                no_call_count=no_call_count,
                non_rs_rows=parsed.non_rs_rows,
                blank_lines_skipped=parsed.blank_lines_skipped,
                duplicate_identical_count=dup_identical,
                discordant_duplicates=discordant_dups,
                match_by_method=match_by_method,
                call_rate=call_rate,
                match_rate=match_rate,
                low_coverage_banner=low_cov,
                warnings=list(parsed.warnings) + extra_warnings,
                counted_allele_verification=counted_verification,
            )
        )

    return results
