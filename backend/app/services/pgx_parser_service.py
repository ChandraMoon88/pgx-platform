import csv
import gzip
import io
import re
from dataclasses import dataclass, field
from typing import Iterator, Optional, Union

from app.services.pgx_db_reference import load_dosage_convention_config
from app.services.pgx_reference_data import POSITION_INDEX, SNP_PANEL


def _get_dosage_convention_config() -> dict:
    return load_dosage_convention_config()


class _LazyDosageConfigProxy(dict):
    def _data(self) -> dict:
        return load_dosage_convention_config()

    def get(self, key, default=None):
        return self._data().get(key, default)

    def __getitem__(self, key):
        return self._data()[key]

    def __iter__(self):
        return iter(self._data())

    def __len__(self):
        return len(self._data())

    def keys(self):
        return self._data().keys()

    def values(self):
        return self._data().values()

    def items(self):
        return self._data().items()

    def copy(self):
        return dict(self._data())


DOSAGE_CONVENTION_CONFIG = _LazyDosageConfigProxy()

_VALID_CHROMS = {str(i) for i in range(1, 23)} | {"X", "Y", "MT", "M"}
_SEX_OR_MT_CHROMS = {"X", "Y", "MT", "M"}
_RSID_RE = re.compile(r"rs\d+", re.IGNORECASE)
_CANONICAL_RSID_RE = re.compile(r"(?<![A-Za-z0-9])(rs[1-9]\d*)(?![A-Za-z0-9])", re.IGNORECASE)
_PROBE_SUFFIX_RE = re.compile(r"^rs[1-9]\d*(\.\d+)$", re.IGNORECASE)
_COORD_PREFIX_RE = re.compile(
    r"^(?:chr)?(?P<chrom>(?:[1-9]|1[0-9]|2[0-2]|X|Y|MT|M))[-:_](?P<pos>\d+)(?:[-:_]|$)",
    re.IGNORECASE,
)
_GENOTYPE_RE = re.compile(r"^[ACGTDI]{1,2}$", re.IGNORECASE)
_DIPLOID_ACGT_RE = re.compile(r"^[ACGT]{2}$", re.IGNORECASE)
_NUMERIC_TOKEN_RE = re.compile(r"^[+-]?\d+(?:\.\d+)?$")
_NOCALL_VALUES = {"--", "00", "NN", "..", "-", "N", "", ".", "./.", ".|.", "NC", "NA", "N/A", "NULL", "?"}
_BASE_COMPLEMENT = {"A": "T", "T": "A", "C": "G", "G": "C"}

REASON_FILTER_FAILED = "FILTER_FAILED"
REASON_FILTER_UNKNOWN_ACCEPTED = "FILTER_UNKNOWN_ACCEPTED"
REASON_NO_CALL = "NO_CALL"
REASON_GENOTYPE_UNPARSEABLE = "GENOTYPE_UNPARSEABLE"
REASON_DISCORDANT_DUPLICATE = "DISCORDANT_DUPLICATE"
REASON_ALLELE_NOT_IN_PANEL = "ALLELE_NOT_IN_PANEL"
REASON_STRAND_FLIP_RESOLVED = "STRAND_FLIP_RESOLVED"
REASON_STRAND_AMBIGUOUS_PALINDROMIC = "STRAND_AMBIGUOUS_PALINDROMIC"
REASON_BUILD_MISMATCH = "BUILD_MISMATCH"
REASON_BUILD_UNDETERMINED = "BUILD_UNDETERMINED"
REASON_POSITION_NOT_FOUND = "POSITION_NOT_FOUND"
REASON_RSID_RETIRED_MAPPED = "RSID_RETIRED_MAPPED"
REASON_RSID_NOT_FOUND = "RSID_NOT_FOUND"
REASON_DOSAGE_CONVENTION_UNVERIFIED = "DOSAGE_CONVENTION_UNVERIFIED"
REASON_DOSAGE_CODING_UNDECLARED = "DOSAGE_CODING_UNDECLARED"
REASON_ORIENTATION_UNVERIFIED = "ORIENTATION_UNVERIFIED"
REASON_NOT_ASSAYABLE_FROM_SNP_DOSAGE = "NOT_ASSAYABLE_FROM_SNP_DOSAGE"
REASON_MULTIALLELIC_UNRESOLVED = "MULTIALLELIC_UNRESOLVED"
REASON_MISSING_FROM_FILE = "MISSING_FROM_FILE"
REASON_CALLED = "CALLED"

_CHROM_TOKEN_RE = re.compile(r"^(?:[1-9]|1[0-9]|2[0-2]|X|Y|MT|M)$", re.IGNORECASE)
_ID_FIELD_RE = re.compile(
    r"chr(?P<chrom>\w+)-(?P<pos>\d+):(?P<rsid>rs\d+)(?:-(?P<alleles>[ACGT]{2}))?",
    re.IGNORECASE,
)
_NAME_FIELD_RE = re.compile(
    r"^(?:chr)?(?P<chrom>(?:[1-9]|1[0-9]|2[0-2]|X|Y|MT|M)):(?P<pos>\d+)"
    r"(?::(?P<ref>[ACGT-]+):(?P<alt>[ACGT-]+))?(?:_(?P<suffix>.+))?$",
    re.IGNORECASE,
)
_BUILD37_RE = re.compile(r"(?:\bgrch37\b|\bhg19\b|\bb37\b|build\s*37|\bncbi37\b|human_g1k_v37)", re.IGNORECASE)
_BUILD38_RE = re.compile(r"(?:\bgrch38\b|\bhg38\b|\bb38\b|build\s*38|\bncbi38\b|hs38)", re.IGNORECASE)
_INFO_RS_RE = re.compile(r"(?:^|;)(?:RS|DBSNP)=(?:rs)?(\d+)(?:;|$)", re.IGNORECASE)
_MAX_EXPOSED_FILE_VARIANTS = 5000
_MAX_RECORDED_REJECTIONS = 500
_MAX_RECORDED_DUPLICATES = 200
_MAX_INPUT_BYTES = 50 * 1024 * 1024


@dataclass
class ParseReport:
    rows_read: int = 0
    rows_parsed: int = 0
    malformed_rows: int = 0
    duplicate_ids: int = 0
    discordant_duplicates: int = 0
    duplicate_resolutions: list = field(default_factory=list)
    detected_delimiter: str = ","
    detected_columns: list = field(default_factory=list)
    detected_encoding: str = "unknown"
    matched_panel_ids: int = 0
    dosage_counted_allele: str = "alt"
    dosage_build: str = "unspecified"
    dosage_convention_assumed: bool = False
    palindromic_withheld_loci: list = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "rows_read": self.rows_read,
            "rows_parsed": self.rows_parsed,
            "malformed_rows": self.malformed_rows,
            "duplicate_ids": self.duplicate_ids,
            "discordant_duplicates": self.discordant_duplicates,
            "duplicate_resolutions": list(self.duplicate_resolutions),
            "detected_delimiter": self.detected_delimiter,
            "detected_columns": list(self.detected_columns),
            "detected_encoding": self.detected_encoding,
            "matched_panel_ids": self.matched_panel_ids,
            "dosage_counted_allele": self.dosage_counted_allele,
            "dosage_build": self.dosage_build,
            "dosage_convention_assumed": self.dosage_convention_assumed,
            "palindromic_withheld_loci": list(self.palindromic_withheld_loci),
        }


@dataclass(frozen=True)
class CanonicalVariantId:
    """Normalized variant identifier preserving the raw input token alongside canonical rsID."""

    raw_id: str
    canonical_rsid: Optional[str]
    probe_suffix: Optional[str] = None
    chrom: Optional[str] = None
    pos: Optional[int] = None
    declared_alleles: Optional[str] = None
    matched_pattern: str = "none"


def canonicalize_variant_id(raw_id: Optional[str]) -> CanonicalVariantId:
    """Extract a canonical lowercase dbSNP rsID from provider/chip-specific variant IDs.

    Preserves ``raw_id`` unchanged (trimmed of outer quotes/whitespace) while normalizing
    formats such as ``chr10-96521657:rs12248560-TC``, ``GSA-rs188179374``,
    ``exm-rs10259085``, ``rs4244285.1``, ``rs1135824_CYP2D6``, and ``rs4244285:G>A``.
    """
    cleaned = _strip_wrapping_quotes(raw_id or "").strip()
    if not cleaned:
        return CanonicalVariantId(raw_id="", canonical_rsid=None)

    id_m = _ID_FIELD_RE.search(cleaned)
    if id_m:
        return CanonicalVariantId(
            raw_id=cleaned,
            canonical_rsid=id_m.group("rsid").lower(),
            chrom=_normalize_chrom(id_m.group("chrom")),
            pos=int(id_m.group("pos")),
            declared_alleles=id_m.group("alleles"),
            matched_pattern="coord_rsid_composite",
        )

    probe_m = _PROBE_SUFFIX_RE.match(cleaned)
    if probe_m:
        rsid_norm = cleaned.split(".", 1)[0].lower()
        return CanonicalVariantId(
            raw_id=cleaned,
            canonical_rsid=rsid_norm,
            probe_suffix=probe_m.group(1),
            matched_pattern="rsid_probe_suffix",
        )

    rs_m = _CANONICAL_RSID_RE.search(cleaned)
    if rs_m:
        rsid_norm = rs_m.group(1).lower()
        coord_m = _COORD_PREFIX_RE.match(cleaned)
        chrom = _normalize_chrom(coord_m.group("chrom")) if coord_m else None
        pos = int(coord_m.group("pos")) if coord_m else None
        if cleaned.lower() == rsid_norm:
            pattern = "pure_rsid"
        elif coord_m:
            pattern = "coord_rsid_composite"
        elif cleaned.lower().startswith(rsid_norm):
            pattern = "rsid_annotated_suffix"
        else:
            pattern = "prefixed_rsid"
        return CanonicalVariantId(
            raw_id=cleaned,
            canonical_rsid=rsid_norm,
            chrom=chrom,
            pos=pos,
            matched_pattern=pattern,
        )

    return CanonicalVariantId(raw_id=cleaned, canonical_rsid=None)


def extract_all_canonical_rsids(raw_id: Optional[str]) -> list[str]:
    """Extract all distinct canonical rsIDs in appearance order from delimited IDs (e.g. VCF ID)."""
    cleaned = _strip_wrapping_quotes(raw_id or "").strip()
    if not cleaned or cleaned == ".":
        return []
    seen: list[str] = []
    for part in re.split(r"[;,|]", cleaned):
        canon = canonicalize_variant_id(part).canonical_rsid
        if canon and canon not in seen:
            seen.append(canon)
    return seen


@dataclass
class MatchedVariant:
    rsid: str
    genotype: Optional[str]
    chrom: Optional[str] = None
    pos: Optional[int] = None
    matched_by: str = "rsid"
    gene_hint: Optional[str] = None
    raw_field: str = ""
    call_status: str = "called"
    phased: Optional[bool] = None
    filter_status: Optional[str] = None
    genome_build: Optional[str] = None
    warning: Optional[str] = None
    is_panel_locus: bool = True
    sheet_name: Optional[str] = None
    reason_code: Optional[str] = None
    retired_from_rsid: Optional[str] = None
    alt_allele_count: Optional[int] = None
    dosage_convention_assumed: bool = False
    raw_variant_id: Optional[str] = None
    is_numeric_dosage: bool = False


@dataclass
class UploadedVariantRecord:
    rsid: Optional[str] = None
    gene: Optional[str] = None
    chrom: Optional[str] = None
    pos: Optional[int] = None
    raw_genotype: Optional[str] = None
    normalized_genotype: Optional[str] = None
    call_status: str = "called"
    matched_panel: bool = False
    source_sheet: Optional[str] = None
    source_row_number: Optional[int] = None
    raw_line: str = ""
    extra_fields: dict = field(default_factory=dict)
    coordinate_note: Optional[str] = None
    row_reason: Optional[str] = None
    reason_code: Optional[str] = None
    dosage_convention_assumed: bool = False
    alt_allele_count: Optional[int] = None
    locus_status: Optional[str] = None
    raw_variant_id: Optional[str] = None


@dataclass
class ParseResult:
    format_id: int
    format_label: str
    total_data_rows: int
    rows_parsed: int = 0
    rows_rejected: int = 0
    duplicate_rows: int = 0
    discordant_duplicate_groups: int = 0
    rejected_row_reasons: list = field(default_factory=list)
    matched_variants: list = field(default_factory=list)
    uploaded_variants: list = field(default_factory=list)
    uploaded_variants_truncated: bool = False
    cnv_rows_skipped: int = 0
    warnings: list = field(default_factory=list)
    sample_column: Optional[str] = None
    genome_build: Optional[str] = None
    dosage_convention: dict = field(default_factory=dict)
    problem_variants: list = field(default_factory=list)
    file_metadata_lines: list = field(default_factory=list)
    source_sheets: list = field(default_factory=list)
    all_called_rsids: dict = field(default_factory=dict)
    reason_counts: dict = field(default_factory=dict)
    confirmed_mapping: Optional[dict] = None
    parse_report: dict = field(default_factory=dict)
    dosage_convention_assumed: bool = False
    dosage_counted_allele: str = "alt"
    dosage_build: str = "unspecified"


class _VariantMap(dict):
    def __init__(self, companion_alleles: Optional[dict[str, str]] = None):
        super().__init__()
        self.called_rsids: dict[str, str] = {}
        self.discordant_rsids: set[str] = set()
        self.exposed_rows: list[UploadedVariantRecord] = []
        self.first_seen_by_rsid: dict[str, UploadedVariantRecord] = {}
        self.exposed_indices_by_rsid: dict[str, list[int]] = {}
        self.seen_probe_ids_by_rsid: dict[str, list[str]] = {}
        self.dosage_only_by_rsid: dict[str, bool] = {}
        self.tiebreak_audit_by_rsid: dict[str, str] = {}
        self.companion_alleles: dict[str, str] = {
            str(k).strip().lower(): str(v).strip().upper()
            for k, v in (companion_alleles or {}).items()
            if k and v
        }
        self.duplicate_rows: int = 0
        self.discordant_duplicate_groups: set[str] = set()
        self.duplicate_resolutions: list[dict] = []
        self.rejected_reasons: list[dict] = []
        self.malformed_rows: int = 0
        self.parsed_count: int = 0


class GenomeFileParseError(ValueError):
    def __init__(self, message: str, parse_report: Optional[dict] = None):
        super().__init__(message)
        self.parse_report = parse_report or {}


def _normalize_chrom(chrom: str) -> str:
    val = re.sub(r"^chr", "", (chrom or "").strip(), flags=re.IGNORECASE).upper()
    return "MT" if val == "M" else val


def _strip_wrapping_quotes(value: str) -> str:
    s = (value or "").strip()
    if len(s) >= 2 and ((s[0] == '"' and s[-1] == '"') or (s[0] == "'" and s[-1] == "'")):
        return s[1:-1].strip()
    return s


def _decode_bytes(raw: bytes) -> str:
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        return raw.decode("utf-16", errors="replace").lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    if len(raw) >= 4 and b"\x00" in raw[:4096]:
        sample = raw[:4096]
        even_nulls = sample[0::2].count(0) / max(1, len(sample[0::2]))
        odd_nulls = sample[1::2].count(0) / max(1, len(sample[1::2]))
        if odd_nulls >= 0.25 and even_nulls <= 0.05:
            return raw.decode("utf-16-le", errors="replace").lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
        if even_nulls >= 0.25 and odd_nulls <= 0.05:
            return raw.decode("utf-16-be", errors="replace").lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    if raw.startswith(b"\xef\xbb\xbf"):
        raw = raw[3:]
    text = None
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            text = raw.decode(enc)
            break
        except (UnicodeDecodeError, LookupError):
            continue
    if text is None:
        text = raw.decode("utf-8", errors="replace")
    return text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")


def _iter_source_lines(raw_source: Union[bytes, str, io.BufferedIOBase]) -> Iterator[str]:
    if isinstance(raw_source, str):
        text = raw_source.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
        for ln in io.StringIO(text):
            yield ln.rstrip("\n")
        return
    if isinstance(raw_source, (bytes, bytearray)):
        text = _decode_bytes(bytes(raw_source))
        for ln in io.StringIO(text):
            yield ln.rstrip("\n")
        return
    stream = io.TextIOWrapper(raw_source, encoding="utf-8-sig", errors="replace", newline=None)
    for ln in stream:
        yield ln.lstrip("\ufeff").rstrip("\r\n")


def _detect_genome_build(header_lines: list[str]) -> tuple[Optional[str], list[str]]:
    found_37 = False
    found_38 = False
    for ln in header_lines:
        s = ln.strip()
        if not s.startswith("#"):
            if s:
                break
            continue
        if _BUILD37_RE.search(s):
            found_37 = True
        if _BUILD38_RE.search(s):
            found_38 = True
    if found_37 and found_38:
        return (
            "ambiguous",
            [
                "Conflicting genome build declarations (both GRCh37/hg19 and GRCh38/hg38) found in file header; positional coordinates cannot be safely disambiguated."
            ],
        )
    if found_37:
        return "37", []
    if found_38:
        return "38", []
    return None, []


def _extract_header_metadata(header_lines: list[str], limit: int = 100) -> list[str]:
    notes = []
    for ln in header_lines:
        s = ln.strip()
        if not s:
            continue
        if not s.startswith("#"):
            break
        cleaned = s.lstrip("#").strip()
        if cleaned and len(notes) < limit:
            notes.append(cleaned[:300])
    return notes


def _is_palindromic_snp(snp_def) -> bool:
    if snp_def is None:
        return False
    ref = str(getattr(snp_def, "ref_allele", "") or "").upper()
    alt = str(getattr(snp_def, "alt_allele", "") or "").upper()
    return {ref, alt} in ({"A", "T"}, {"C", "G"})


def _compute_alt_allele_count(genotype: Optional[str], snp_def) -> Optional[int]:
    if not genotype or snp_def is None:
        return None
    alt = str(getattr(snp_def, "alt_allele", "") or "").upper()
    if alt not in ("A", "C", "G", "T"):
        return None
    clean = re.sub(r"[|/]", "", str(genotype).upper())
    if not clean or any(ch not in "ACGT" for ch in clean):
        return None
    return sum(1 for ch in clean if ch == alt)


def _locus_status_from_call(call_status: str) -> str:
    if call_status == "called":
        return "CALLED"
    if call_status == "no_call":
        return "MISSING"
    if call_status in ("not_assayable", "unsupported_indel_or_cnv"):
        return "NOT_ASSAYABLE"
    if call_status == "orientation_unverified":
        return "ORIENTATION_UNVERIFIED"
    return "INVALID"


_NON_SNV_EXEMPT_RSIDS = frozenset({"rs8175347", "rs3064744", "rs35742686", "rs5030655"})

# Round 12 Part 1 (legacy engine): palindromic loci whose panel orientation is the
# complement of dbSNP forward strand and which legacy letter handling cannot verify.
# Letter-based calls at these loci are withheld (never inverted); dosage unaffected.
_STRAND_UNVERIFIABLE_RSIDS = frozenset({"rs1800462", "rs67376798", "rs75017182"})


def _is_snv_panel_rsid(rsid_l: str) -> bool:
    if rsid_l in _NON_SNV_EXEMPT_RSIDS:
        return False
    snp = SNP_PANEL.get(rsid_l)
    if snp is None:
        return True
    if snp.alt_allele == "-" or snp.ref_allele not in "ACGT" or snp.alt_allele not in "ACGT":
        return False
    return str(getattr(snp, "variant_type", "snv") or "snv").lower() == "snv"


def _normalize_retired_map(retired_rsid_map: Optional[dict]) -> dict[str, str]:
    """Filter retired_rsid_mappings so only verified SNVs (or allele_equivalence_verified=True) auto-merge."""
    out: dict[str, str] = {}
    if not retired_rsid_map:
        return out
    for k, raw_val in retired_rsid_map.items():
        if not k or not raw_val:
            continue
        ret_k = str(k).strip().lower()
        if isinstance(raw_val, dict):
            can_v = str(raw_val.get("canonical_rsid") or raw_val.get("canonical") or "").strip().lower()
            vclass = str(raw_val.get("variant_class") or "snv").strip().lower()
            verified_eq = bool(raw_val.get("allele_equivalence_verified", False))
            if not can_v:
                continue
            if not verified_eq and (vclass != "snv" or not _is_snv_panel_rsid(ret_k) or not _is_snv_panel_rsid(can_v)):
                continue
            out[ret_k] = can_v
        else:
            can_v = str(raw_val).strip().lower()
            if not _is_snv_panel_rsid(ret_k) or not _is_snv_panel_rsid(can_v):
                continue
            out[ret_k] = can_v
    return out


def resolve_rsid_merge_chain(
    rsid: str,
    retired_rsid_map: Optional[dict] = None,
    max_hops: int = 16,
) -> tuple[str, Optional[str]]:
    """Follow retired -> current dbSNP merge chains for verified SNV / allele-equivalent loci with cycle guard."""
    cur = str(rsid or "").strip().lower()
    norm_map = _normalize_retired_map(retired_rsid_map)
    if not cur or not norm_map:
        return cur, None
    start = cur
    visited = {cur}
    for _ in range(max_hops):
        nxt = norm_map.get(cur)
        if not nxt or nxt in visited:
            break
        visited.add(nxt)
        cur = nxt
    if cur != start:
        return cur, start
    return cur, None


def _build_panel_rsid_resolver(retired_rsid_map: Optional[dict] = None) -> dict[str, str]:
    """Map both direct panel rsIDs and retired->current canonicalized SNV/verified panel rsIDs back to SNP_PANEL keys."""
    resolved: dict[str, str] = {}
    for panel_key in SNP_PANEL:
        pk = str(panel_key).strip().lower()
        resolved[pk] = pk
        if retired_rsid_map:
            canon_pk, _ = resolve_rsid_merge_chain(pk, retired_rsid_map)
            resolved.setdefault(canon_pk, pk)
    return resolved


def resolve_panel_or_rule_rsid(
    rsid: str,
    retired_rsid_map: Optional[dict] = None,
    panel_resolver: Optional[dict[str, str]] = None,
) -> tuple[str, Optional[str]]:
    """Resolve an uploaded/rule rsID through retired->current SNV/verified merge chains on both sides."""
    canon_up, retired_from = resolve_rsid_merge_chain(rsid, retired_rsid_map)
    if canon_up in SNP_PANEL:
        return canon_up, retired_from
    resolver = panel_resolver if panel_resolver is not None else _build_panel_rsid_resolver(retired_rsid_map)
    mapped_panel = resolver.get(canon_up)
    if mapped_panel:
        orig = str(rsid or "").strip().lower()
        return mapped_panel, retired_from or (orig if orig != mapped_panel else None)
    return canon_up, retired_from


def _map_retired_rsid(
    rsid_l: str,
    retired_rsid_map: Optional[dict] = None,
) -> tuple[str, Optional[str]]:
    return resolve_panel_or_rule_rsid(rsid_l, retired_rsid_map)


def _parse_genotype_token(
    raw: Optional[str],
    snp_def=None,
    allow_general_indel: bool = False,
    strand_mode: str = "auto",
    chrom_hint: Optional[str] = None,
) -> tuple[Optional[str], str, Optional[bool], Optional[str], str, Optional[int]]:
    if raw is None:
        return None, "no_call", None, None, REASON_NO_CALL, None
    s = _strip_wrapping_quotes(raw).upper()
    if s in _NOCALL_VALUES:
        return None, "no_call", None, None, REASON_NO_CALL, None

    if snp_def is not None and str(getattr(snp_def, "rsid", "") or "").lower() in _STRAND_UNVERIFIABLE_RSIDS:
        return None, "strand_ambiguous_palindromic", ("|" in s), (
            f"strand not verifiable for this variant ({snp_def.rsid}): letter-based call withheld, never inverted."
        ), REASON_STRAND_AMBIGUOUS_PALINDROMIC, None

    phased: Optional[bool] = None
    compact = re.sub(r"\s+", "", s)
    if "|" in compact or "/" in compact:
        phased = "|" in compact
        parts = [_strip_wrapping_quotes(p) for p in re.split(r"[|/]", compact)]
        if any(p in _NOCALL_VALUES for p in parts):
            return None, "no_call", phased, f"No-call or partial no-call token '{raw.strip()}'.", REASON_NO_CALL, None
        if len(parts) > 2:
            return None, "unsupported_indel_or_cnv", phased, f"Non-diploid genotype '{raw.strip()}' cannot be called as diploid SNV.", REASON_GENOTYPE_UNPARSEABLE, None
        if len(parts) == 1:
            compact = parts[0]
        elif all(len(p) == 1 and p in "ACGT" for p in parts):
            compact = parts[0] + parts[1]
        elif any("D" in p or "I" in p or "-" in p or len(p) > 1 for p in parts):
            if allow_general_indel and snp_def is None:
                return raw.strip(), "called", phased, None, REASON_CALLED, None
            return None, "unsupported_indel_or_cnv", phased, (
                f"Indel, repeat, or multi-base allele '{raw.strip()}' requires dedicated assay validation and cannot be reliably typed by SNV calling."
            ), REASON_GENOTYPE_UNPARSEABLE, None
        else:
            return None, "invalid_allele", phased, f"Unrecognized separated genotype '{raw.strip()}'.", REASON_GENOTYPE_UNPARSEABLE, None

    effective_chrom = _normalize_chrom(
        (getattr(snp_def, "chrom", None) if snp_def is not None else None) or (chrom_hint or "")
    )
    if len(compact) == 1 and compact in "ACGT":
        if effective_chrom in _SEX_OR_MT_CHROMS:
            if snp_def is not None and snp_def.ref_allele in "ACGT" and snp_def.alt_allele in "ACGT":
                expected = {snp_def.ref_allele, snp_def.alt_allele}
                is_pal = _is_palindromic_snp(snp_def)
                if strand_mode == "ambiguous" and is_pal:
                    return None, "strand_ambiguous_palindromic", phased, (
                        f"Palindromic {snp_def.ref_allele}/{snp_def.alt_allele} locus {snp_def.rsid} cannot resolve strand."
                    ), REASON_STRAND_AMBIGUOUS_PALINDROMIC, None
                if compact in expected:
                    cnt = 1 if compact == snp_def.alt_allele else 0
                    return compact, "called", phased, None, REASON_CALLED, cnt
                comp = _BASE_COMPLEMENT[compact]
                if not is_pal and strand_mode != "plus_strict" and comp in expected:
                    cnt = 1 if comp == snp_def.alt_allele else 0
                    return comp, "called", phased, (
                        f"Hemizygous strand flip resolved for {snp_def.rsid}: '{compact}' complemented to '{comp}'."
                    ), REASON_STRAND_FLIP_RESOLVED, cnt
                return None, "invalid_allele", phased, (
                    f"Hemizygous allele '{compact}' at {snp_def.rsid} does not match panel alleles ({snp_def.ref_allele}/{snp_def.alt_allele})."
                ), REASON_ALLELE_NOT_IN_PANEL, None
            return compact, "called", phased, None, REASON_CALLED, None
        return None, "invalid_allele", phased, (
            f"Single-base call '{raw.strip()}' is invalid on autosomal diploid locus; homozygous genotype must contain two alleles."
        ), REASON_GENOTYPE_UNPARSEABLE, None

    if len(compact) == 2 and _DIPLOID_ACGT_RE.match(compact):
        if snp_def is not None:
            if snp_def.alt_allele == "-":
                if compact == f"{snp_def.ref_allele}{snp_def.ref_allele}":
                    return compact, "called", phased, None, REASON_CALLED, 0
                return None, "unsupported_indel_or_cnv", phased, (
                    f"Locus {snp_def.rsid} ({snp_def.gene}) is a deletion/indel locus; observed genotype '{raw.strip()}' cannot be safely called without explicit indel notation."
                ), REASON_GENOTYPE_UNPARSEABLE, None
            if snp_def.ref_allele in "ACGT" and snp_def.alt_allele in "ACGT":
                expected = {snp_def.ref_allele, snp_def.alt_allele}
                is_pal = _is_palindromic_snp(snp_def)
                if strand_mode == "ambiguous" and is_pal:
                    return None, "strand_ambiguous_palindromic", phased, (
                        f"Palindromic {snp_def.ref_allele}/{snp_def.alt_allele} locus {snp_def.rsid} ({snp_def.gene}) cannot resolve strand without strand evidence."
                    ), REASON_STRAND_AMBIGUOUS_PALINDROMIC, None
                if strand_mode == "minus" and set(compact).issubset({_BASE_COMPLEMENT[b] for b in expected}):
                    flipped = "".join(_BASE_COMPLEMENT[b] for b in compact)
                    return flipped, "called", phased, (
                        f"Minus-strand genotype '{compact}' at {snp_def.rsid} flipped to panel strand '{flipped}'."
                    ), REASON_STRAND_FLIP_RESOLVED, _compute_alt_allele_count(flipped, snp_def)
                if set(compact).issubset(expected):
                    return compact, "called", phased, None, REASON_CALLED, _compute_alt_allele_count(compact, snp_def)
                if not is_pal and strand_mode != "plus_strict":
                    comp_expected = {_BASE_COMPLEMENT[b] for b in expected}
                    if set(compact).issubset(comp_expected):
                        flipped = "".join(_BASE_COMPLEMENT[b] for b in compact)
                        return flipped, "called", phased, (
                            f"Strand flip resolved for {snp_def.rsid} ({snp_def.gene}): '{compact}' complemented to '{flipped}'."
                        ), REASON_STRAND_FLIP_RESOLVED, _compute_alt_allele_count(flipped, snp_def)
                return None, "invalid_allele", phased, (
                    f"Observed alleles '{compact}' at {snp_def.rsid} ({snp_def.gene}) do not match expected reference alleles ({snp_def.ref_allele}/{snp_def.alt_allele})."
                ), REASON_ALLELE_NOT_IN_PANEL, None
            return None, "unsupported_indel_or_cnv", phased, (
                f"Locus {snp_def.rsid} ({snp_def.gene}) involves a non-SNV/repeat marker requiring dedicated calling."
            ), REASON_GENOTYPE_UNPARSEABLE, None
        return compact, "called", phased, None, REASON_CALLED, None

    if any(ch in compact for ch in ("D", "I", "<", ">", "*")) or compact in ("DEL", "INS") or any(ch.isdigit() for ch in compact):
        return None, "unsupported_indel_or_cnv", phased, (
            f"Indel, repeat, CNV, or structural genotype '{raw.strip()}' is unsupported for automated SNV star-allele calling."
        ), REASON_GENOTYPE_UNPARSEABLE, None

    return None, "invalid_allele", phased, f"Invalid genotype token '{raw.strip()}'.", REASON_GENOTYPE_UNPARSEABLE, None


def _normalize_genotype(raw: str) -> Optional[str]:
    gt, status, _, _, _, _ = _parse_genotype_token(raw, None)
    return gt if status == "called" else None


def _track_called_rsid(all_variants_map: dict, mv: MatchedVariant) -> None:
    if not isinstance(all_variants_map, _VariantMap) or not mv.rsid:
        return
    rsid_l = str(mv.rsid).lower()
    if not rsid_l.startswith("rs"):
        return
    if mv.call_status != "called" or not mv.genotype:
        if mv.call_status in (
            "discordant_duplicate",
            "failed_filter",
            "invalid_allele",
            "strand_ambiguous_palindromic",
            "multiallelic_unresolved",
            "build_mismatch",
            "build_undetermined",
            "orientation_unverified",
            "not_assayable",
            "unsupported_indel_or_cnv",
        ):
            all_variants_map.called_rsids.pop(rsid_l, None)
            all_variants_map.discordant_rsids.add(rsid_l)
        return
    if rsid_l in all_variants_map.discordant_rsids:
        return
    prev = all_variants_map.called_rsids.get(rsid_l)
    if prev is None:
        if mv.is_panel_locus or len(all_variants_map.called_rsids) < _MAX_EXPOSED_FILE_VARIANTS:
            all_variants_map.called_rsids[rsid_l] = mv.genotype
    elif "".join(sorted(prev)) != "".join(sorted(mv.genotype)):
        all_variants_map.called_rsids.pop(rsid_l, None)
        all_variants_map.discordant_rsids.add(rsid_l)


def _decode_numeric_dosage(
    rsid: str,
    code: str,
    declared_alleles: Optional[str] = None,
    dosage_override: Optional[dict] = None,
    dosage_counted_allele: str = "alt",
    dosage_build: str = "unspecified",
    explicit_ref: Optional[str] = None,
    explicit_alt: Optional[str] = None,
) -> tuple[Optional[str], str, Optional[str], str, Optional[int], bool]:
    rsid_l = str(rsid or "").lower()
    snp_def = SNP_PANEL.get(rsid_l)
    mapping = DOSAGE_CONVENTION_CONFIG.get("rsid_mappings", {}).get(rsid_l)

    if mapping and not mapping.get("numeric_supported", True):
        return None, "not_assayable", (
            "Not assayable from SNP dosage; needs CNV / repeat assay"
        ), REASON_NOT_ASSAYABLE_FROM_SNP_DOSAGE, None, False

    canon_ref = ""
    canon_alt = ""
    effect_allele = ""
    non_effect_allele = ""

    if snp_def is not None:
        if snp_def.alt_allele == "-" or snp_def.ref_allele not in "ACGT" or snp_def.alt_allele not in "ACGT":
            return None, "not_assayable", (
                "Not assayable from SNP dosage; needs CNV / repeat assay"
            ), REASON_NOT_ASSAYABLE_FROM_SNP_DOSAGE, None, False
        canon_ref = str(snp_def.ref_allele).upper()
        canon_alt = str(snp_def.alt_allele).upper()
        eff_raw = str(getattr(snp_def, "effect_allele", "") or "").upper()
        effect_allele = eff_raw if eff_raw in (canon_ref, canon_alt) else canon_alt
        non_effect_allele = canon_ref if effect_allele == canon_alt else canon_alt
        ref, alt = canon_ref, canon_alt
    elif mapping:
        ref = str(mapping.get("reference_allele", "")).upper()
        alt = str(mapping.get("alternate_allele", "")).upper()
        if ref not in "ACGT" or alt not in "ACGT":
            return None, "unverified_convention", (
                f"No valid SNV alleles configured for {rsid_l}."
            ), REASON_DOSAGE_CONVENTION_UNVERIFIED, None, False
        canon_ref, canon_alt = ref, alt
        effect_allele, non_effect_allele = canon_alt, canon_ref
    else:
        if explicit_ref and explicit_alt and explicit_ref.upper() in "ACGT" and explicit_alt.upper() in "ACGT":
            ref, alt = explicit_ref.upper(), explicit_alt.upper()
            canon_ref, canon_alt = ref, alt
            effect_allele, non_effect_allele = canon_alt, canon_ref
        else:
            return None, "called", None, REASON_RSID_NOT_FOUND, None, False

    strand_flipped = False
    has_explicit_pair = False
    exp_r = ""
    exp_a = ""
    if explicit_ref and explicit_alt:
        er, ea = explicit_ref.upper(), explicit_alt.upper()
        if er in "ACGT" and ea in "ACGT":
            is_pal = {ref, alt} in ({"A", "T"}, {"C", "G"})
            if {er, ea} == {ref, alt}:
                has_explicit_pair = True
                exp_r, exp_a = er, ea
            elif not is_pal and {er, ea} == {_BASE_COMPLEMENT[ref], _BASE_COMPLEMENT[alt]}:
                strand_flipped = True
                has_explicit_pair = True
                exp_r, exp_a = _BASE_COMPLEMENT[er], _BASE_COMPLEMENT[ea]
            else:
                return None, "invalid_allele", (
                    f"Declared REF/ALT ({er}/{ea}) for {rsid_l} do not match panel alleles ({ref}/{alt})."
                ), REASON_ALLELE_NOT_IN_PANEL, None, False

    if declared_alleles:
        alleles = declared_alleles.upper()
        if len(alleles) != 2 or set(alleles) != {ref, alt}:
            return None, "invalid_allele", (
                f"Alleles '{declared_alleles}' for {rsid_l} do not match expected alleles ({ref}/{alt})."
            ), REASON_ALLELE_NOT_IN_PANEL, None, False

    confirmed_counted = str((dosage_override or {}).get("dosage_counted_allele") or "").strip().lower()
    param_counted = str(dosage_counted_allele or "").strip().lower()
    if confirmed_counted in ("alt", "effect", "ref"):
        active_basis = confirmed_counted
        assumed = False
    elif param_counted in ("alt", "effect", "ref"):
        active_basis = param_counted
        assumed = False
    else:
        return (
            None,
            "unverified_convention",
            f"Numeric 0/1/2 dosage coding is undeclared for {rsid_l}; declare dosage_counted_allele ('alt', 'ref', or 'effect') at ingest.",
            REASON_DOSAGE_CODING_UNDECLARED,
            None,
            True,
        )

    if code not in ("0", "1", "2"):
        return None, "invalid_allele", (
            f"Numeric value '{code}' for {rsid_l} is outside valid biallelic dosage range (0, 1, 2)."
        ), REASON_GENOTYPE_UNPARSEABLE, None, False

    num_code = int(code)
    build_norm = str(dosage_build or "unspecified").strip()
    is_orient_sensitive = bool(getattr(snp_def, "orientation_sensitive", False)) if snp_def is not None else False

    if is_orient_sensitive:
        if active_basis == "effect":
            counted, other = effect_allele, non_effect_allele
        elif has_explicit_pair:
            counted, other = (exp_a, exp_r) if active_basis == "alt" else (exp_r, exp_a)
        elif build_norm in ("GRCh37", "GRCh38") and hasattr(snp_def, "alleles_for_build"):
            b_ref, b_alt = snp_def.alleles_for_build(build_norm)
            b_ref = str(b_ref).upper()
            b_alt = str(b_alt).upper()
            counted, other = (b_alt, b_ref) if active_basis == "alt" else (b_ref, b_alt)
        else:
            return None, "orientation_unverified", (
                "Orientation unverified - provide build / counted allele or nucleotide genotypes"
            ), REASON_ORIENTATION_UNVERIFIED, None, False
    else:
        if active_basis == "effect":
            counted, other = effect_allele, non_effect_allele
        elif build_norm in ("GRCh37", "GRCh38") and snp_def is not None and hasattr(snp_def, "alleles_for_build"):
            b_ref, b_alt = snp_def.alleles_for_build(build_norm)
            b_ref = str(b_ref).upper()
            b_alt = str(b_alt).upper()
            counted, other = (b_alt, b_ref) if active_basis == "alt" else (b_ref, b_alt)
        elif active_basis == "ref":
            counted, other = canon_ref, canon_alt
        else:
            counted, other = canon_alt, canon_ref

    alt_count = num_code if counted == canon_alt else (2 - num_code)

    if num_code == 0:
        gt = other * 2
    elif num_code == 1:
        gt = "".join(sorted(other + counted))
    else:
        gt = counted * 2

    rc = REASON_STRAND_FLIP_RESOLVED if strand_flipped else REASON_CALLED
    msg = f"Strand flip resolved for {rsid_l}: coordinates complemented to panel strand." if strand_flipped else None
    return gt, "called", msg, rc, alt_count, assumed


def _uploaded_variant_record(mv: MatchedVariant, row_number: Optional[int]) -> UploadedVariantRecord:
    snp_meta = SNP_PANEL.get(str(mv.rsid or "").lower()) if mv.rsid else None
    dosage_mapping = DOSAGE_CONVENTION_CONFIG.get("rsid_mappings", {}).get(str(mv.rsid or "").lower())
    plausibility_mapping = next(
        (
            rule
            for rule in DOSAGE_CONVENTION_CONFIG.get("plausibility_checks", [])
            if str(rule.get("rsid", "")).lower() == str(mv.rsid or "").lower()
        ),
        {},
    )
    raw_call = re.split(r"[\t,|;]", mv.raw_field)[-1].strip()
    numeric_dosage_call = raw_call in {"0", "1", "2"}
    configured_pos = dosage_mapping.get("position") if dosage_mapping else None
    if configured_pos is None:
        configured_pos = (
            getattr(snp_meta, "grch37_pos", None)
            if DOSAGE_CONVENTION_CONFIG.get("genome_build") == "GRCh37"
            else getattr(snp_meta, "grch38_pos", None)
        )
    display_chrom = mv.chrom or (dosage_mapping.get("chrom") if dosage_mapping else None) or (
        snp_meta.chrom if snp_meta else None
    )
    display_pos = mv.pos or configured_pos
    reason = mv.warning
    if mv.call_status not in ("called", "no_call") and not reason:
        reason = f"Call rejected: {mv.call_status}."
    reason_code = mv.reason_code
    if not reason_code:
        if mv.call_status == "called":
            reason_code = REASON_CALLED
        elif mv.call_status == "no_call":
            reason_code = REASON_NO_CALL
        elif mv.call_status == "failed_filter":
            reason_code = REASON_FILTER_FAILED
        elif mv.call_status == "unverified_convention":
            reason_code = REASON_DOSAGE_CONVENTION_UNVERIFIED
        elif mv.call_status == "orientation_unverified":
            reason_code = REASON_ORIENTATION_UNVERIFIED
        elif mv.call_status in ("not_assayable", "unsupported_indel_or_cnv"):
            reason_code = REASON_NOT_ASSAYABLE_FROM_SNP_DOSAGE
        elif mv.call_status == "build_mismatch":
            reason_code = REASON_BUILD_MISMATCH
        elif mv.call_status == "build_undetermined":
            reason_code = REASON_BUILD_UNDETERMINED
        elif mv.call_status == "strand_ambiguous_palindromic":
            reason_code = REASON_STRAND_AMBIGUOUS_PALINDROMIC
        elif mv.call_status == "multiallelic_unresolved":
            reason_code = REASON_MULTIALLELIC_UNRESOLVED
        elif mv.call_status == "invalid_allele":
            reason_code = REASON_ALLELE_NOT_IN_PANEL
        else:
            reason_code = REASON_GENOTYPE_UNPARSEABLE
    locus_status = _locus_status_from_call(mv.call_status)
    return UploadedVariantRecord(
        rsid=mv.rsid,
        gene=(
            (snp_meta.gene if snp_meta else None)
            or mv.gene_hint
            or plausibility_mapping.get("gene")
            or "Not in curated scope"
        ),
        chrom=display_chrom,
        pos=display_pos,
        raw_genotype=mv.raw_field,
        normalized_genotype=mv.genotype,
        call_status=mv.call_status,
        matched_panel=mv.is_panel_locus,
        source_sheet=mv.sheet_name,
        source_row_number=row_number,
        raw_line=mv.raw_field if len(mv.raw_field) <= 300 else mv.raw_field[:300],
        extra_fields={
            k: str(v)
            for k, v in (
                ("matched_by", mv.matched_by),
                ("raw_variant_id", mv.raw_variant_id),
                ("filter_status", mv.filter_status),
                ("genome_build", mv.genome_build),
                ("phased", mv.phased),
                ("reason_code", reason_code),
                ("locus_status", locus_status),
                ("retired_from_rsid", mv.retired_from_rsid),
                ("alt_allele_count", mv.alt_allele_count),
                ("dosage_convention_assumed", mv.dosage_convention_assumed),
                ("dosage_convention_version", DOSAGE_CONVENTION_CONFIG["version"]),
                (
                    "dosage_convention_status",
                    "assumed_alt_allele"
                    if mv.dosage_convention_assumed
                    else "configured"
                    if numeric_dosage_call and (snp_meta or dosage_mapping)
                    else "not_applicable",
                ),
                ("dosage_strand", dosage_mapping.get("strand") if dosage_mapping else None),
                ("row_parse_status", "parsed" if mv.call_status in ("called", "no_call", "orientation_unverified", "not_assayable", "unsupported_indel_or_cnv") else "rejected"),
                ("row_reason", reason),
            )
            if v is not None
        },
        coordinate_note=(
            None
            if display_pos is not None
            else f"No {DOSAGE_CONVENTION_CONFIG['genome_build']} coordinate is configured for {mv.rsid}."
        ),
        row_reason=reason,
        reason_code=reason_code,
        dosage_convention_assumed=mv.dosage_convention_assumed,
        alt_allele_count=mv.alt_allele_count,
        locus_status=locus_status,
        raw_variant_id=mv.raw_variant_id,
    )


def _try_resolve_dosage_tiebreak_with_companion(
    rsid_l: str,
    all_variants_map: _VariantMap,
) -> tuple[Optional[str], Optional[int], Optional[str]]:
    """Resolve discordant numeric-dosage duplicate probes ONLY when paired same-sample allele letters are supplied and agree."""
    if not all_variants_map.companion_alleles:
        return None, None, None
    if not all_variants_map.dosage_only_by_rsid.get(rsid_l, False):
        return None, None, None
    probe_ids = all_variants_map.seen_probe_ids_by_rsid.get(rsid_l) or []
    if not probe_ids:
        return None, None, None
    snp_def = SNP_PANEL.get(rsid_l)
    if snp_def is None:
        return None, None, None
    resolved_gts: list[str] = []
    alt_cnts: list[Optional[int]] = []
    raw_letters_seen: list[str] = []
    for pid in probe_ids:
        raw_let = (
            all_variants_map.companion_alleles.get(pid.lower())
            or all_variants_map.companion_alleles.get(rsid_l)
        )
        if not raw_let:
            return None, None, None
        gt_norm, st, _, _, _, alt_cnt = _parse_genotype_token(raw_let, snp_def, allow_general_indel=False, strand_mode="auto")
        if st != "called" or not gt_norm:
            return None, None, None
        resolved_gts.append("".join(sorted(gt_norm)))
        alt_cnts.append(alt_cnt)
        raw_letters_seen.append(raw_let)
    if len(set(resolved_gts)) != 1:
        return None, None, None
    canon_gt = resolved_gts[0]
    audit_note = (
        f"Discordant numeric dosage duplicate probes ({', '.join(probe_ids)}) for {rsid_l} "
        f"resolved via concordant same-sample allele letters ({raw_letters_seen[0]} -> {canon_gt})."
    )
    return canon_gt, alt_cnts[0], audit_note


def _record_variant(
    matched: dict,
    all_variants_map: _VariantMap,
    warnings: list,
    mv: MatchedVariant,
    row_number: Optional[int],
) -> None:
    original_mv = mv
    if mv.call_status in (
        "called",
        "no_call",
        "orientation_unverified",
        "not_assayable",
        "unsupported_indel_or_cnv",
        "unverified_convention",
        "build_mismatch",
        "build_undetermined",
    ):
        all_variants_map.parsed_count += 1
    row_record = _uploaded_variant_record(original_mv, row_number)
    duplicate_key = str(original_mv.rsid or "").lower()
    if duplicate_key:
        raw_pid = str(original_mv.raw_variant_id or original_mv.rsid or duplicate_key).strip()
        seen_pids = all_variants_map.seen_probe_ids_by_rsid.setdefault(duplicate_key, [])
        if raw_pid not in seen_pids:
            seen_pids.append(raw_pid)
        prev_dos = all_variants_map.dosage_only_by_rsid.get(duplicate_key)
        all_variants_map.dosage_only_by_rsid[duplicate_key] = (
            bool(original_mv.is_numeric_dosage) if prev_dos is None else (prev_dos and bool(original_mv.is_numeric_dosage))
        )
    first_record = all_variants_map.first_seen_by_rsid.get(duplicate_key) if duplicate_key else None
    duplicate_conflict = False
    tiebreak_used = False
    if first_record is not None:
        all_variants_map.duplicate_rows += 1
        concordant_called = (
            first_record.call_status == "called"
            and row_record.call_status == "called"
            and first_record.normalized_genotype
            and row_record.normalized_genotype
            and "".join(sorted(first_record.normalized_genotype))
            == "".join(sorted(row_record.normalized_genotype))
        )
        concordant_nocall = first_record.call_status == "no_call" and row_record.call_status == "no_call"
        duplicate_conflict = not (concordant_called or concordant_nocall)
        tiebreak_gt = None
        tiebreak_alt = None
        tiebreak_note = None
        if duplicate_conflict and mv.is_panel_locus:
            tiebreak_gt, tiebreak_alt, tiebreak_note = _try_resolve_dosage_tiebreak_with_companion(duplicate_key, all_variants_map)
            if tiebreak_gt:
                tiebreak_used = True
                duplicate_conflict = False
        resolution_kind = (
            "discordant_dosage_resolved_by_companion_letters"
            if tiebreak_used
            else ("discordant_marked_invalid" if duplicate_conflict else "concordant_deduplicated")
        )
        if len(all_variants_map.duplicate_resolutions) < _MAX_RECORDED_DUPLICATES:
            all_variants_map.duplicate_resolutions.append(
                {
                    "rsid": duplicate_key,
                    "resolution": resolution_kind,
                    "row": row_number,
                }
            )
        row_record.extra_fields["duplicate_status"] = (
            "resolved_by_companion_letters" if tiebreak_used else ("discordant" if duplicate_conflict else "concordant")
        )
        if tiebreak_used:
            all_variants_map.discordant_duplicate_groups.discard(duplicate_key)
            all_variants_map.discordant_rsids.discard(duplicate_key)
            all_variants_map.tiebreak_audit_by_rsid[duplicate_key] = tiebreak_note
            first_record.call_status = "called"
            first_record.normalized_genotype = tiebreak_gt
            first_record.alt_allele_count = tiebreak_alt
            first_record.locus_status = "CALLED"
            first_record.reason_code = REASON_CALLED
            first_record.row_reason = tiebreak_note
            row_record.call_status = "called"
            row_record.normalized_genotype = tiebreak_gt
            row_record.alt_allele_count = tiebreak_alt
            row_record.locus_status = "CALLED"
            row_record.reason_code = REASON_CALLED
            row_record.row_reason = tiebreak_note
            for idx in all_variants_map.exposed_indices_by_rsid.get(duplicate_key, []):
                prev_exposed = all_variants_map.exposed_rows[idx]
                prev_exposed.call_status = "called"
                prev_exposed.normalized_genotype = tiebreak_gt
                prev_exposed.alt_allele_count = tiebreak_alt
                prev_exposed.locus_status = "CALLED"
                prev_exposed.reason_code = REASON_CALLED
                prev_exposed.row_reason = tiebreak_note
                prev_exposed.extra_fields["duplicate_status"] = "resolved_by_companion_letters"
                prev_exposed.extra_fields["row_parse_status"] = "accepted"
                prev_exposed.extra_fields["reason_code"] = REASON_CALLED
                prev_exposed.extra_fields["locus_status"] = "CALLED"
        elif duplicate_conflict:
            all_variants_map.discordant_duplicate_groups.add(duplicate_key)
            first_record.call_status = "discordant_duplicate"
            first_record.normalized_genotype = None
            first_record.alt_allele_count = None
            first_record.locus_status = "INVALID"
            first_record.reason_code = REASON_DISCORDANT_DUPLICATE
            first_record.row_reason = (
                f"Conflicting duplicate calls for {original_mv.rsid}; all copies are indeterminate."
            )
            first_record.extra_fields["duplicate_status"] = "discordant"
            first_record.extra_fields["row_parse_status"] = "rejected"
            first_record.extra_fields["reason_code"] = REASON_DISCORDANT_DUPLICATE
            first_record.extra_fields["locus_status"] = "INVALID"
            for idx in all_variants_map.exposed_indices_by_rsid.get(duplicate_key, []):
                prev_exposed = all_variants_map.exposed_rows[idx]
                prev_exposed.call_status = "discordant_duplicate"
                prev_exposed.normalized_genotype = None
                prev_exposed.alt_allele_count = None
                prev_exposed.locus_status = "INVALID"
                prev_exposed.reason_code = REASON_DISCORDANT_DUPLICATE
                prev_exposed.row_reason = first_record.row_reason
                prev_exposed.extra_fields["duplicate_status"] = "discordant"
                prev_exposed.extra_fields["row_parse_status"] = "rejected"
                prev_exposed.extra_fields["reason_code"] = REASON_DISCORDANT_DUPLICATE
                prev_exposed.extra_fields["locus_status"] = "INVALID"
    elif duplicate_key:
        if mv.is_panel_locus or len(all_variants_map.first_seen_by_rsid) < _MAX_EXPOSED_FILE_VARIANTS:
            all_variants_map.first_seen_by_rsid[duplicate_key] = row_record

    _track_called_rsid(all_variants_map, mv)
    if mv.is_panel_locus:
        existing = matched.get(mv.rsid)
        if existing is None:
            matched[mv.rsid] = mv
            if mv.warning and mv.warning not in warnings:
                warnings.append(mv.warning)
        elif tiebreak_used and duplicate_key in all_variants_map.tiebreak_audit_by_rsid:
            tb_note = all_variants_map.tiebreak_audit_by_rsid[duplicate_key]
            tb_gt = first_record.normalized_genotype
            tb_alt = first_record.alt_allele_count
            tb_mv = MatchedVariant(
                rsid=mv.rsid,
                genotype=tb_gt,
                chrom=existing.chrom or mv.chrom,
                pos=existing.pos or mv.pos,
                matched_by=existing.matched_by,
                gene_hint=existing.gene_hint or mv.gene_hint,
                raw_field=f"{existing.raw_field} || {mv.raw_field}",
                call_status="called",
                phased=None,
                filter_status=existing.filter_status or mv.filter_status,
                genome_build=existing.genome_build or mv.genome_build,
                warning=tb_note,
                is_panel_locus=True,
                sheet_name=existing.sheet_name or mv.sheet_name,
                reason_code=REASON_CALLED,
                alt_allele_count=tb_alt,
                dosage_convention_assumed=False,
                raw_variant_id=existing.raw_variant_id or mv.raw_variant_id,
            )
            matched[mv.rsid] = tb_mv
            all_variants_map.called_rsids[duplicate_key] = tb_gt
            if tb_note not in warnings:
                warnings.append(tb_note)
            mv = tb_mv
        elif (
            existing.call_status == "called"
            and mv.call_status == "called"
            and existing.genotype
            and mv.genotype
            and "".join(sorted(existing.genotype)) == "".join(sorted(mv.genotype))
        ):
            if mv.phased and not existing.phased:
                matched[mv.rsid] = mv
            note = f"Duplicate concordant entry for {mv.rsid} ({existing.genotype}) deduplicated."
            if note not in warnings:
                warnings.append(note)
        elif existing.call_status == "no_call" and mv.call_status == "no_call":
            pass
        else:
            prev_desc = existing.genotype if existing.call_status == "called" and existing.genotype else existing.call_status
            new_desc = mv.genotype if mv.call_status == "called" and mv.genotype else mv.call_status
            msg = existing.warning if (
                existing.call_status == "discordant_duplicate" and existing.warning
            ) else (
                f"Discordant duplicate entries for {mv.rsid}: '{prev_desc}' vs '{new_desc}' — "
                f"marked Indeterminate instead of overwriting."
            )
            conflict_mv = MatchedVariant(
                rsid=mv.rsid,
                genotype=None,
                chrom=existing.chrom or mv.chrom,
                pos=existing.pos or mv.pos,
                matched_by=existing.matched_by,
                gene_hint=existing.gene_hint or mv.gene_hint,
                raw_field=f"{existing.raw_field} || {mv.raw_field}",
                call_status="discordant_duplicate",
                phased=None,
                filter_status=existing.filter_status or mv.filter_status,
                genome_build=existing.genome_build or mv.genome_build,
                warning=msg,
                is_panel_locus=True,
                sheet_name=existing.sheet_name or mv.sheet_name,
                reason_code=REASON_DISCORDANT_DUPLICATE,
                alt_allele_count=None,
                dosage_convention_assumed=existing.dosage_convention_assumed or mv.dosage_convention_assumed,
                raw_variant_id=existing.raw_variant_id or mv.raw_variant_id,
            )
            matched[mv.rsid] = conflict_mv
            _track_called_rsid(all_variants_map, conflict_mv)
            if msg not in warnings:
                warnings.append(msg)
            mv = conflict_mv

    if duplicate_conflict:
        row_record.call_status = "discordant_duplicate"
        row_record.normalized_genotype = None
        row_record.alt_allele_count = None
        row_record.locus_status = "INVALID"
        row_record.reason_code = REASON_DISCORDANT_DUPLICATE
        row_record.row_reason = (
            mv.warning
            or f"Conflicting duplicate calls for {original_mv.rsid}; all copies are indeterminate."
        )
        row_record.extra_fields["row_parse_status"] = "rejected"
        row_record.extra_fields["reason_code"] = REASON_DISCORDANT_DUPLICATE
        row_record.extra_fields["locus_status"] = "INVALID"

    if row_record.call_status not in ("called", "no_call") and len(all_variants_map.rejected_reasons) < _MAX_RECORDED_REJECTIONS:
        all_variants_map.rejected_reasons.append(
            {
                "row": row_number,
                "reason": row_record.row_reason or row_record.call_status,
                "reason_code": row_record.reason_code or row_record.call_status,
            }
        )

    should_expose = mv.is_panel_locus or len(all_variants_map.exposed_rows) < 200
    if should_expose:
        if len(all_variants_map.exposed_rows) < _MAX_EXPOSED_FILE_VARIANTS or mv.is_panel_locus:
            idx = len(all_variants_map.exposed_rows)
            all_variants_map.exposed_rows.append(row_record)
            if duplicate_key:
                all_variants_map.exposed_indices_by_rsid.setdefault(duplicate_key, []).append(idx)
            if mv.is_panel_locus or len(all_variants_map) < _MAX_EXPOSED_FILE_VARIANTS or mv.rsid in all_variants_map:
                all_variants_map[mv.rsid] = row_record


def _record_rejected_input_row(all_variants_map: _VariantMap, row_number: int, raw_line: str, reason: str, reason_code: str = REASON_GENOTYPE_UNPARSEABLE) -> None:
    all_variants_map.malformed_rows += 1
    if len(all_variants_map.rejected_reasons) < _MAX_RECORDED_REJECTIONS:
        all_variants_map.rejected_reasons.append(
            {
                "row": row_number,
                "reason": reason,
                "reason_code": reason_code,
            }
        )
    if len(all_variants_map.exposed_rows) < 200:
        all_variants_map.exposed_rows.append(
            UploadedVariantRecord(
                call_status="invalid_row",
                source_row_number=row_number,
                raw_genotype=raw_line[:300],
                raw_line=raw_line[:300],
                row_reason=reason,
                reason_code=reason_code,
                locus_status="INVALID",
                extra_fields={"row_parse_status": "rejected", "row_reason": reason, "reason_code": reason_code, "locus_status": "INVALID"},
            )
        )


def _resolve_position(
    chrom: str, pos: int, header_build: Optional[str]
) -> tuple[Optional[str], Optional[str], bool, Optional[str]]:
    chrom_norm = _normalize_chrom(chrom)
    if header_build == "ambiguous":
        rs37 = POSITION_INDEX.get(("37", chrom_norm, pos))
        rs38 = POSITION_INDEX.get(("38", chrom_norm, pos))
        if rs37 or rs38:
            return None, "ambiguous", True, (
                f"Positional lookup at {chrom_norm}:{pos} failed due to conflicting genome build headers."
            )
        return None, None, False, None

    if header_build in ("37", "38"):
        rsid_l = POSITION_INDEX.get((header_build, chrom_norm, pos))
        return rsid_l, (f"GRCh{header_build}" if rsid_l else None), False, None

    rs37 = POSITION_INDEX.get(("37", chrom_norm, pos))
    rs38 = POSITION_INDEX.get(("38", chrom_norm, pos))
    if rs37 and rs38 and rs37 != rs38:
        return None, "undetermined", True, (
            f"Ambiguous coordinate {chrom_norm}:{pos} matches distinct rsIDs across GRCh37 ({rs37}) and GRCh38 ({rs38}) without a declared build header."
        )
    if rs37 and rs38 and rs37 == rs38:
        return rs37, "GRCh37/GRCh38 (inferred)", False, None
    if rs37:
        return rs37, "GRCh37 (inferred)", False, None
    if rs38:
        return rs38, "GRCh38 (inferred)", False, None
    return None, None, False, None


def _apply_build_override(header_build: Optional[str], warnings: list, confirmed_mapping: Optional[dict]) -> tuple[Optional[str], bool]:
    req_build_raw = str((confirmed_mapping or {}).get("genome_build") or "").strip().upper()
    req_build = "37" if "37" in req_build_raw else "38" if "38" in req_build_raw else None
    if req_build and header_build in ("37", "38") and req_build != header_build:
        warnings.append(
            f"Confirmed build GRCh{req_build} conflicts with file header GRCh{header_build}; marked {REASON_BUILD_MISMATCH}."
        )
        return header_build, True
    if req_build and header_build is None:
        return req_build, False
    return header_build, False


def _detect_delimiter_from_sample(lines: list[str]) -> str:
    counts = {"\t": 0, ";": 0, ",": 0}
    for ln in lines[:10]:
        for delim in ("\t", ";", ","):
            counts[delim] += ln.count(delim)
    best = max(counts.items(), key=lambda kv: kv[1])
    if best[1] > 0:
        return best[0]
    for ln in lines[:5]:
        if re.search(r"\S+\s+\S+", ln.strip()):
            return "whitespace"
    return ","


def _split_delimited_line(line: str, delim: str) -> list[str]:
    if delim == "whitespace":
        return [_strip_wrapping_quotes(p) for p in line.strip().split()]
    return [_strip_wrapping_quotes(p) for p in next(csv.reader([line], delimiter=delim))]


def _looks_like_data_token(tok: str) -> bool:
    s = _strip_wrapping_quotes(tok)
    if canonicalize_variant_id(s).canonical_rsid is not None or _NAME_FIELD_RE.match(s) or re.fullmatch(r"i\d+", s, re.IGNORECASE):
        return True
    return False


def _is_header_row(cols: list[str]) -> bool:
    if not cols:
        return False
    lower = [c.strip().lower() for c in cols]
    id_aliases = {"rsid", "rs_id", "snp", "snp_id", "variant", "variant_id", "marker", "marker_id", "id", "name"}
    gt_aliases = {"genotype", "gt", "call", "dosage", "result", "alleles", "allele1", "allele_1", "a1", "chromosome", "chrom", "chr", "position", "pos", "bp"}
    if any(c in id_aliases for c in lower) and any(c in gt_aliases or "allele" in c or "genotype" in c for c in lower):
        return True
    if lower[0] == "name" and any("plus" in c and "minus" in c and "allele" in c for c in lower[1:]):
        return True
    if sum(1 for c in cols if _RSID_RE.fullmatch(c.strip())) >= 2:
        return True
    if any(_looks_like_data_token(c) for c in cols):
        return False
    if any(tok in c for c in lower for tok in ("rsid", "rs_id", "snp", "variant", "marker", "genotype", "dosage", "allele", "chrom")):
        return True
    return False


def detect_format(text: str) -> int:
    normalized = text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    raw_lines = []
    for ln in io.StringIO(normalized):
        raw_lines.append(ln.rstrip("\n"))
        if len(raw_lines) >= 120:
            break

    for ln in raw_lines:
        s = ln.strip()
        if not s:
            continue
        if s.startswith("##fileformat=VCF") or s.startswith("#CHROM\tPOS\tID") or (s.startswith("#CHROM") and "\tPOS\t" in s):
            return 4
        if not s.startswith("#"):
            break

    for idx, ln in enumerate(raw_lines[:20]):
        s = ln.strip()
        if s.startswith("@") and idx + 3 < len(raw_lines):
            nxt2 = raw_lines[idx + 2].strip()
            if (
                nxt2.startswith("+")
                and len(raw_lines[idx + 1].strip()) == len(raw_lines[idx + 3].strip())
                and len(raw_lines[idx + 1].strip()) > 0
            ):
                return 5

    data_sample = [ln for ln in raw_lines if ln.strip() and not ln.lstrip().startswith("#")]
    if not data_sample:
        raise GenomeFileParseError("The file appears to be empty.")

    delim = _detect_delimiter_from_sample(data_sample)
    first_cols = _split_delimited_line(data_sample[0], delim)
    if len(first_cols) < 2:
        raise GenomeFileParseError("Could not recognize a valid multi-column genotype file layout.")

    first_lower = [c.strip().lower() for c in first_cols]
    is_hdr = _is_header_row(first_cols)

    if sum(1 for c in first_cols if _RSID_RE.fullmatch(c.strip())) >= 2:
        return 6

    if is_hdr and first_lower[0] == "name" and any("plus" in c and "minus" in c and "allele" in c for c in first_lower[1:]):
        return 3

    if delim == "whitespace" or (delim == "\t" and not is_hdr and len(first_cols) >= 4):
        sample_row = _split_delimited_line(data_sample[1], delim) if (is_hdr and len(data_sample) > 1) else first_cols
        if len(sample_row) >= 4 and (_RSID_RE.fullmatch(sample_row[0]) or re.fullmatch(r"i\d+", sample_row[0], re.IGNORECASE)):
            if _CHROM_TOKEN_RE.match(re.sub(r"^chr", "", sample_row[1], flags=re.IGNORECASE)) and sample_row[2].isdigit():
                return 1

    sample_row = _split_delimited_line(data_sample[1], delim) if (is_hdr and len(data_sample) > 1) else first_cols
    last_val = sample_row[-1].strip() if sample_row else ""
    if last_val in ("0", "1", "2") and delim in (",", ";"):
        return 2

    return 6


def _apply_file_level_strand_qc(
    matched: dict,
    all_variants_map: _VariantMap,
    warnings: list,
    strand_mode: str = "auto",
    is_vcf: bool = False,
    encoding: str = "unknown",
) -> list[str]:
    if strand_mode in ("plus", "plus_strict", "minus") or is_vcf or encoding == "dosage":
        return []
    flipped_present = any(
        mv.call_status == "called" and mv.reason_code == REASON_STRAND_FLIP_RESOLVED
        for mv in matched.values()
    )
    is_nuc_file = encoding == "nucleotide"
    called_nuc_non_pal = [
        mv for rsid, mv in matched.items()
        if mv.call_status == "called"
        and mv.genotype
        and not mv.dosage_convention_assumed
        and not _is_palindromic_snp(SNP_PANEL.get(rsid.lower()))
    ]
    called_nuc_pal = [
        mv for rsid, mv in matched.items()
        if mv.call_status == "called"
        and mv.genotype
        and not mv.dosage_convention_assumed
        and _is_palindromic_snp(SNP_PANEL.get(rsid.lower()))
    ]
    palindromic_only_no_evidence = bool(is_nuc_file and called_nuc_pal and not called_nuc_non_pal)
    if not flipped_present and strand_mode != "ambiguous" and not palindromic_only_no_evidence:
        return []
    flagged_pal = []
    for rsid, mv in list(matched.items()):
        snp_def = SNP_PANEL.get(rsid.lower())
        if mv.call_status == "called" and _is_palindromic_snp(snp_def):
            if palindromic_only_no_evidence:
                msg = (
                    f"Palindromic {snp_def.ref_allele}/{snp_def.alt_allele} locus {mv.rsid} ({snp_def.gene}) "
                    f"was withheld because the file contains only palindromic calls with no other strand evidence."
                )
            else:
                msg = (
                    f"Palindromic {snp_def.ref_allele}/{snp_def.alt_allele} locus {mv.rsid} ({snp_def.gene}) "
                    f"cannot confirm strand without explicit strand annotation alongside strand-flipped loci."
                )
            demoted = MatchedVariant(
                rsid=mv.rsid,
                genotype=None,
                chrom=mv.chrom,
                pos=mv.pos,
                matched_by=mv.matched_by,
                gene_hint=mv.gene_hint,
                raw_field=mv.raw_field,
                call_status="strand_ambiguous_palindromic",
                phased=mv.phased,
                filter_status=mv.filter_status,
                genome_build=mv.genome_build,
                warning=msg,
                is_panel_locus=mv.is_panel_locus,
                sheet_name=mv.sheet_name,
                reason_code=REASON_STRAND_AMBIGUOUS_PALINDROMIC,
                retired_from_rsid=mv.retired_from_rsid,
                alt_allele_count=None,
                dosage_convention_assumed=mv.dosage_convention_assumed,
            )
            matched[rsid] = demoted
            _track_called_rsid(all_variants_map, demoted)
            for idx in all_variants_map.exposed_indices_by_rsid.get(rsid.lower(), []):
                rec = all_variants_map.exposed_rows[idx]
                rec.normalized_genotype = None
                rec.alt_allele_count = None
                rec.call_status = "strand_ambiguous_palindromic"
                rec.locus_status = "INVALID"
                rec.reason_code = REASON_STRAND_AMBIGUOUS_PALINDROMIC
                rec.row_reason = msg
                rec.extra_fields["reason_code"] = REASON_STRAND_AMBIGUOUS_PALINDROMIC
                rec.extra_fields["locus_status"] = "INVALID"
                rec.extra_fields["row_parse_status"] = "rejected"
            if rsid in all_variants_map:
                all_variants_map[rsid].normalized_genotype = None
                all_variants_map[rsid].alt_allele_count = None
                all_variants_map[rsid].call_status = "strand_ambiguous_palindromic"
                all_variants_map[rsid].locus_status = "INVALID"
                all_variants_map[rsid].reason_code = REASON_STRAND_AMBIGUOUS_PALINDROMIC
                all_variants_map[rsid].row_reason = msg
            flagged_pal.append(mv.rsid)
    if flagged_pal:
        if palindromic_only_no_evidence:
            note = (
                f"Palindromic locus/loci {', '.join(flagged_pal)} were withheld because the upload contains only "
                f"palindromic calls with no other strand evidence."
            )
        else:
            note = (
                f"Minus-strand alleles resolved for non-palindromic SNP(s); palindromic locus/loci "
                f"{', '.join(flagged_pal)} marked indeterminate ({REASON_STRAND_AMBIGUOUS_PALINDROMIC}) pending strand evidence."
            )
        if note not in warnings:
            warnings.append(note)
    return flagged_pal


def _check_dosage_sanity(matched: dict, warnings: list, active_basis: str) -> None:
    rare_panel_dosages = []
    for rsid, mv in matched.items():
        if not mv.is_panel_locus or mv.call_status != "called" or mv.alt_allele_count is None:
            continue
        snp_def = SNP_PANEL.get(rsid.lower())
        if snp_def is None or snp_def.alt_function == "normal_function":
            continue
        if snp_def.ref_function != "normal_function":
            continue
        rare_panel_dosages.append(mv.alt_allele_count)
    if len(rare_panel_dosages) >= 3:
        high_cnt = sum(1 for c in rare_panel_dosages if c == 2)
        if high_cnt >= 3 and (high_cnt / len(rare_panel_dosages)) >= 0.6:
            msg = (
                f"Dosage sanity check warning (population-frequency plausibility): {high_cnt}/{len(rare_panel_dosages)} actionable panel variants have "
                f"dosage=2 under the '{active_basis}' convention; verify that your file does not count "
                f"the opposite allele."
            )
            if msg not in warnings:
                warnings.append(msg)


def _finalize_result(
    format_id: int,
    format_label: str,
    total_rows: int,
    matched: dict,
    all_variants_map: _VariantMap,
    warnings: list,
    cnv_skipped: int = 0,
    sample_column: Optional[str] = None,
    genome_build: Optional[str] = None,
    header_metadata: Optional[list] = None,
    source_sheets: Optional[list] = None,
    total_variants_seen: int = 0,
    dosage_convention: Optional[dict] = None,
    confirmed_mapping: Optional[dict] = None,
    detected_delimiter: str = ",",
    detected_columns: Optional[list[str]] = None,
    detected_encoding: str = "unknown",
    dosage_counted_allele: str = "alt",
    dosage_build: str = "unspecified",
    dosage_convention_assumed: bool = False,
    allow_empty_panel_match: bool = False,
) -> ParseResult:
    variants = list(matched.values())
    all_uploaded = list(all_variants_map.exposed_rows)
    problems = [mv for mv in variants if mv.call_status != "called"]
    parsed_rows = min(total_rows, all_variants_map.parsed_count)
    rejected_rows = max(0, total_rows - parsed_rows)
    matched_panel_ids = sum(1 for mv in variants if mv.is_panel_locus)

    if any(mv.alt_allele_count is not None for mv in variants if mv.is_panel_locus):
        _check_dosage_sanity(matched, warnings, dosage_counted_allele)

    palindromic_withheld = [
        mv.rsid for mv in variants
        if mv.call_status == "strand_ambiguous_palindromic"
    ]

    report_obj = ParseReport(
        rows_read=total_rows,
        rows_parsed=parsed_rows,
        malformed_rows=rejected_rows,
        duplicate_ids=all_variants_map.duplicate_rows,
        discordant_duplicates=len(all_variants_map.discordant_duplicate_groups),
        duplicate_resolutions=list(all_variants_map.duplicate_resolutions),
        detected_delimiter=detected_delimiter,
        detected_columns=list(detected_columns or []),
        detected_encoding=detected_encoding,
        matched_panel_ids=matched_panel_ids,
        dosage_counted_allele=dosage_counted_allele,
        dosage_build=dosage_build,
        dosage_convention_assumed=dosage_convention_assumed,
        palindromic_withheld_loci=palindromic_withheld,
    )
    report_dict = report_obj.to_dict()

    if total_rows == 0 or parsed_rows == 0:
        raise GenomeFileParseError(
            f"No valid genotype rows could be parsed (rows_read={total_rows}, rows_parsed={parsed_rows}, "
            f"malformed_rows={rejected_rows}, delimiter='{detected_delimiter}', encoding='{detected_encoding}').",
            parse_report=report_dict,
        )

    if not allow_empty_panel_match and matched_panel_ids == 0:
        raise GenomeFileParseError(
            f"Zero variant IDs in the uploaded file matched the pharmacogenomic rules panel "
            f"(rows_read={total_rows}, rows_parsed={parsed_rows}, matched_panel_ids=0, "
            f"delimiter='{detected_delimiter}', encoding='{detected_encoding}').",
            parse_report=report_dict,
        )

    reason_counts: dict[str, int] = {}
    for mv in variants:
        rc = mv.reason_code or (REASON_CALLED if mv.call_status == "called" else mv.call_status)
        reason_counts[rc] = reason_counts.get(rc, 0) + 1

    dosage_cfg = dict(dosage_convention or DOSAGE_CONVENTION_CONFIG)
    dosage_cfg["active_counted_allele"] = dosage_counted_allele
    dosage_cfg["dosage_build"] = dosage_build
    dosage_cfg["dosage_convention_assumed"] = dosage_convention_assumed

    return ParseResult(
        format_id=format_id,
        format_label=format_label,
        total_data_rows=total_rows,
        rows_parsed=parsed_rows,
        rows_rejected=rejected_rows,
        duplicate_rows=all_variants_map.duplicate_rows,
        discordant_duplicate_groups=len(all_variants_map.discordant_duplicate_groups),
        rejected_row_reasons=list(all_variants_map.rejected_reasons),
        matched_variants=variants,
        uploaded_variants=all_uploaded,
        uploaded_variants_truncated=total_variants_seen > len(all_uploaded),
        cnv_rows_skipped=cnv_skipped,
        warnings=warnings,
        sample_column=sample_column,
        genome_build=genome_build,
        dosage_convention=dosage_cfg,
        problem_variants=problems,
        file_metadata_lines=header_metadata or [],
        source_sheets=source_sheets or [],
        all_called_rsids=dict(all_variants_map.called_rsids),
        reason_counts=reason_counts,
        confirmed_mapping=confirmed_mapping,
        parse_report=report_dict,
        dosage_convention_assumed=dosage_convention_assumed,
        dosage_counted_allele=dosage_counted_allele,
        dosage_build=dosage_build,
    )


def _find_col_index(headers_lower: list[str], candidates: tuple[str, ...]) -> Optional[int]:
    for cand in candidates:
        for idx, col in enumerate(headers_lower):
            if col == cand:
                return idx
    for cand in candidates:
        for idx, col in enumerate(headers_lower):
            if cand in col:
                return idx
    return None


def _map_override_index(headers: list[str], mapping_dict: Optional[dict], role_names: tuple[str, ...]) -> Optional[int]:
    if not mapping_dict:
        return None
    header_map = {h.strip().lower(): idx for idx, h in enumerate(headers)}
    for col_name, role in mapping_dict.items():
        if str(role or "").strip().lower() in role_names:
            idx = header_map.get(str(col_name or "").strip().lower())
            if idx is not None:
                return idx
    return None


def _is_valid_genotype_or_dosage_sample(tok: str) -> bool:
    s = _strip_wrapping_quotes(tok)
    if not s:
        return True
    low = s.lower()
    if low in (".", "./.", ".|.", "--", "-", "na", "n/a", "nocall", "no_call", "nn", "0", "1", "2", "0.0", "1.0", "2.0"):
        return True
    if _RSID_RE.fullmatch(s):
        return False
    if re.fullmatch(r"[012]/[012]|[012]\|[012]", s):
        return True
    cleaned = re.sub(r"[/|,\s;]", "", s.upper())
    if 1 <= len(cleaned) <= 2 and all(ch in "ACGTIDN-?" for ch in cleaned):
        return True
    return False


def validate_column_mapping(
    col_override: Optional[dict],
    header_row: list[str],
    sample_rows: list[list[str]],
    *,
    is_header: bool = True,
    confirmed_mapping: Optional[dict] = None,
) -> tuple[dict[str, str], list[str], dict[str, str]]:
    if not col_override or not isinstance(col_override, dict):
        return {}, [], {}
    header_lookup = {(c.strip().lower() if is_header else f"col_{i + 1}"): i for i, c in enumerate(header_row)}
    conf_lookup: dict[str, float] = {}
    if isinstance(confirmed_mapping, dict):
        for col_meta in confirmed_mapping.get("columns") or []:
            if isinstance(col_meta, dict) and col_meta.get("source_column"):
                try:
                    conf_lookup[str(col_meta["source_column"]).strip().lower()] = float(col_meta.get("confidence", 1.0))
                except (TypeError, ValueError):
                    pass

    accepted: dict[str, str] = {}
    rejected_warnings: list[str] = []
    for col_name, raw_role in col_override.items():
        role = str(raw_role or "").strip().lower()
        if not role or role in ("ignore", "unknown"):
            continue
        col_key = str(col_name or "").strip().lower()
        conf = conf_lookup.get(col_key, 1.0)
        if conf < 0.7:
            rejected_warnings.append(
                f"Rejected proposed column mapping '{col_name}' -> '{role}' due to low confidence ({conf:.2f} < 0.70)."
            )
            continue
        idx = header_lookup.get(col_key)
        if idx is None:
            rejected_warnings.append(
                f"Rejected proposed column mapping '{col_name}' -> '{role}': column header not found in file."
            )
            continue
        vals = [
            _strip_wrapping_quotes(r[idx])
            for r in sample_rows
            if idx < len(r) and _strip_wrapping_quotes(r[idx])
        ]
        if vals:
            if role == "variant_id":
                rs_or_coord = sum(
                    1
                    for v in vals
                    if canonicalize_variant_id(v).canonical_rsid is not None
                    or re.search(r"(?:chr)?[0-9xyXYMT]+[-:]\d+", v)
                )
                pure_digits = sum(1 for v in vals if v in ("0", "1", "2"))
                if pure_digits == len(vals) or rs_or_coord == 0:
                    rejected_warnings.append(
                        f"Rejected proposed column mapping '{col_name}' -> 'variant_id': sampled values do not match rsID/coordinate identifiers."
                    )
                    continue
            elif role in ("genotype", "dosage"):
                valid_gt = sum(1 for v in vals if _is_valid_genotype_or_dosage_sample(v))
                if valid_gt < max(1, int(0.6 * len(vals))):
                    rejected_warnings.append(
                        f"Rejected proposed column mapping '{col_name}' -> '{role}': sampled values do not match valid genotype/dosage calls."
                    )
                    continue
            elif role == "chromosome":
                valid_chr = sum(1 for v in vals if _CHROM_TOKEN_RE.fullmatch(v.upper().replace("CHR", "")))
                if valid_chr < max(1, int(0.6 * len(vals))):
                    rejected_warnings.append(
                        f"Rejected proposed column mapping '{col_name}' -> 'chromosome': sampled values are not chromosome tokens."
                    )
                    continue
            elif role == "position":
                valid_pos = sum(1 for v in vals if v.isdigit() and int(v) > 0)
                if valid_pos < max(1, int(0.6 * len(vals))):
                    rejected_warnings.append(
                        f"Rejected proposed column mapping '{col_name}' -> 'position': sampled values are not positive genomic coordinates."
                    )
                    continue
            elif role in ("allele1", "allele2", "ref", "alt"):
                valid_al = sum(
                    1
                    for v in vals
                    if not _RSID_RE.fullmatch(v) and v not in ("0", "1", "2") and len(v) <= 20
                )
                if valid_al < max(1, int(0.6 * len(vals))):
                    rejected_warnings.append(
                        f"Rejected proposed column mapping '{col_name}' -> '{role}': sampled values do not match nucleotide alleles."
                    )
                    continue
        accepted[str(col_name)] = role

    applied = {str(col_name): role for col_name, role in accepted.items()}
    return accepted, rejected_warnings, applied


def _resolve_active_dosage_basis(
    dosage_counted_allele: Optional[str],
    confirmed_mapping: Optional[dict],
) -> tuple[str, bool]:
    override_val = str((confirmed_mapping or {}).get("dosage_counted_allele") or "").strip().lower()
    if override_val in ("alt", "effect", "ref"):
        return override_val, True
    param_val = str(dosage_counted_allele or "").strip().lower()
    if param_val in ("alt", "effect", "ref"):
        return param_val, True
    return "undeclared", False


def _resolve_active_dosage_build(
    header_build: Optional[str],
    warnings: list,
    confirmed_mapping: Optional[dict],
    dosage_build: Optional[str] = None,
) -> tuple[Optional[str], bool, str]:
    merged = dict(confirmed_mapping or {})
    if dosage_build and not merged.get("dosage_build") and not merged.get("genome_build"):
        merged["genome_build"] = dosage_build
    eff_hdr, conflict = _apply_build_override(header_build, warnings, merged)
    if eff_hdr == "37":
        return eff_hdr, conflict, "GRCh37"
    if eff_hdr == "38":
        return eff_hdr, conflict, "GRCh38"
    return eff_hdr, conflict, "unspecified"


def _resolve_tabular_columns(
    header_row: list[str],
    col_override: Optional[dict],
    fallback_format_id: int,
) -> tuple[dict[str, Optional[int]], bool, list[str]]:
    first_lower = [c.strip().lower() for c in header_row]
    is_hdr = _is_header_row(header_row)

    rs_idx = _map_override_index(first_lower, col_override, ("variant_id",))
    chr_idx = _map_override_index(first_lower, col_override, ("chromosome",))
    pos_idx = _map_override_index(first_lower, col_override, ("position",))
    gt_idx = _map_override_index(first_lower, col_override, ("genotype", "dosage"))
    a1_idx = _map_override_index(first_lower, col_override, ("allele1",))
    a2_idx = _map_override_index(first_lower, col_override, ("allele2",))
    ref_idx = _map_override_index(first_lower, col_override, ("ref",))
    alt_idx = _map_override_index(first_lower, col_override, ("alt",))
    gene_idx = _map_override_index(first_lower, col_override, ("gene",))

    if is_hdr:
        if rs_idx is None:
            rs_idx = _find_col_index(first_lower, ("rsid", "rs_id", "snp", "snp_id", "marker", "marker_id", "variant_id", "variant", "id", "name"))
        if chr_idx is None:
            chr_idx = _find_col_index(first_lower, ("chromosome", "chrom", "chr"))
        if pos_idx is None:
            pos_idx = _find_col_index(first_lower, ("position", "pos", "bp"))
        if a1_idx is None:
            a1_idx = _find_col_index(first_lower, ("allele1", "allele_1", "a1"))
        if a2_idx is None:
            a2_idx = _find_col_index(first_lower, ("allele2", "allele_2", "a2"))
        if ref_idx is None:
            ref_idx = _find_col_index(first_lower, ("ref", "ref_allele", "reference"))
        if alt_idx is None:
            alt_idx = _find_col_index(first_lower, ("alt", "alt_allele", "alternate"))
        if gene_idx is None:
            gene_idx = _find_col_index(first_lower, ("gene", "genes", "symbol"))
        if gt_idx is None:
            gt_idx = _find_col_index(first_lower, ("genotype", "gt", "call", "dosage", "result", "alleles"))
        if gt_idx is None and a1_idx is None and fallback_format_id == 3 and len(header_row) >= 2:
            gt_idx = 1
        cols_desc = [c.strip() for c in header_row]
    else:
        n_cols = len(header_row)
        if rs_idx is None:
            rs_idx = 0
        if gt_idx is None:
            if n_cols >= 4:
                chr_idx = 1 if chr_idx is None else chr_idx
                pos_idx = 2 if pos_idx is None else pos_idx
                if n_cols >= 5 and len(_strip_wrapping_quotes(header_row[3])) == 1 and len(_strip_wrapping_quotes(header_row[4])) == 1 and _strip_wrapping_quotes(header_row[3]).upper() in "ACGT-0?" and _strip_wrapping_quotes(header_row[4]).upper() in "ACGT-0?":
                    a1_idx = 3
                    a2_idx = 4
                else:
                    gt_idx = 3
            else:
                gt_idx = 1
        cols_desc = [f"col_{i + 1}" for i in range(n_cols)]

    return (
        {
            "rs": rs_idx,
            "chr": chr_idx,
            "pos": pos_idx,
            "gt": gt_idx,
            "a1": a1_idx,
            "a2": a2_idx,
            "ref": ref_idx,
            "alt": alt_idx,
            "gene": gene_idx,
        },
        is_hdr,
        cols_desc,
    )


def _process_tabular_row(
    row: list[str],
    row_number: int,
    col_map: dict[str, Optional[int]],
    sheet_name: Optional[str],
    header_build: Optional[str],
    explicit_build_conflict: bool,
    strand_mode: str,
    confirmed_mapping: Optional[dict],
    retired_rsid_map: Optional[dict[str, str]],
    active_dosage_basis: str,
    matched: dict,
    all_variants_map: _VariantMap,
    warnings: list,
    stats: dict,
    active_dosage_build: str = "unspecified",
) -> None:
    rs_idx = col_map["rs"]
    chr_idx = col_map["chr"]
    pos_idx = col_map["pos"]
    gt_idx = col_map["gt"]
    a1_idx = col_map["a1"]
    a2_idx = col_map["a2"]
    ref_idx = col_map["ref"]
    alt_idx = col_map["alt"]
    gene_idx = col_map["gene"]

    raw_rs = _strip_wrapping_quotes(row[rs_idx]) if rs_idx is not None and rs_idx < len(row) else ""
    raw_chr = _strip_wrapping_quotes(row[chr_idx]) if chr_idx is not None and chr_idx < len(row) else ""
    raw_pos = _strip_wrapping_quotes(row[pos_idx]) if pos_idx is not None and pos_idx < len(row) else ""
    raw_ref = _strip_wrapping_quotes(row[ref_idx]) if ref_idx is not None and ref_idx < len(row) else ""
    raw_alt = _strip_wrapping_quotes(row[alt_idx]) if alt_idx is not None and alt_idx < len(row) else ""
    raw_gene = _strip_wrapping_quotes(row[gene_idx]) if gene_idx is not None and gene_idx < len(row) else None

    if a1_idx is not None and a2_idx is not None and a1_idx < len(row) and a2_idx < len(row):
        a1_val = _strip_wrapping_quotes(row[a1_idx])
        a2_val = _strip_wrapping_quotes(row[a2_idx])
        raw_gt = f"{a1_val}/{a2_val}" if (a1_val or a2_val) else ""
    elif gt_idx is not None and gt_idx < len(row):
        raw_gt = _strip_wrapping_quotes(row[gt_idx])
    else:
        raw_gt = ""

    if not raw_rs and not (raw_chr and raw_pos):
        _record_rejected_input_row(
            all_variants_map,
            row_number,
            "|".join(row),
            "No rsID or resolvable coordinate was found in the variant identifier columns.",
        )
        return

    canon = canonicalize_variant_id(raw_rs)
    name_m = _NAME_FIELD_RE.match(raw_rs)

    pos = None
    try:
        pos = int(float(raw_pos)) if raw_pos else None
    except ValueError:
        pos = None
    chrom = _normalize_chrom(raw_chr) if raw_chr else None
    declared_alleles = canon.declared_alleles

    rsid_l = None
    retired_from = None
    matched_by = "rsid"
    used_build = f"GRCh{header_build}" if header_build in ("37", "38") else None

    if name_m and (name_m.group("ref") or name_m.group("alt")):
        raw_ref = raw_ref or (name_m.group("ref") or "")
        raw_alt = raw_alt or (name_m.group("alt") or "")

    if canon.canonical_rsid:
        rsid_l, retired_from = _map_retired_rsid(canon.canonical_rsid, retired_rsid_map)
        if retired_from:
            matched_by = "retired_rsid"
        if canon.chrom:
            chrom = chrom or canon.chrom
        if canon.pos is not None:
            pos = pos or canon.pos
    elif name_m:
        suffix = name_m.group("suffix")
        if suffix and suffix.upper().startswith("CNV"):
            stats["cnv_skipped"] += 1
            _record_rejected_input_row(
                all_variants_map,
                row_number,
                "|".join(row),
                "CNV/structural marker requires a dedicated assay and is not callable from this SNP parser.",
            )
            return
        chrom = _normalize_chrom(name_m.group("chrom"))
        pos = int(name_m.group("pos"))
        raw_gene = raw_gene or suffix
        rs_pos, used_build, build_issue, build_err = _resolve_position(chrom, pos, header_build)
        if build_issue and build_err:
            stats["total_seen"] += 1
            is_amb_hdr = used_build == "ambiguous"
            _record_variant(
                matched,
                all_variants_map,
                warnings,
                MatchedVariant(
                    rsid=f"undetermined_{chrom}_{pos}",
                    genotype=None,
                    chrom=chrom,
                    pos=pos,
                    matched_by="position",
                    gene_hint=raw_gene,
                    raw_field="|".join(row),
                    call_status="build_mismatch" if is_amb_hdr else "build_undetermined",
                    genome_build=used_build,
                    warning=build_err,
                    is_panel_locus=True,
                    sheet_name=sheet_name,
                    reason_code=REASON_BUILD_MISMATCH if is_amb_hdr else REASON_BUILD_UNDETERMINED,
                ),
                row_number,
            )
            return
        if rs_pos and used_build and "inferred" in used_build and not stats["inferred_build_warned"]:
            stats["inferred_build_warned"] = True
            warnings.append(
                f"Coordinate lookup {chrom}:{pos} uniquely inferred {used_build} (no build header declared); verify assembly."
            )
        rsid_l = rs_pos or f"chr{chrom}:{pos}"
        matched_by = "position" if rs_pos else "coordinate"
    elif chrom and pos is not None:
        rs_pos, used_build, build_issue, build_err = _resolve_position(chrom, pos, header_build)
        if build_issue and build_err:
            stats["total_seen"] += 1
            is_amb_hdr = used_build == "ambiguous"
            _record_variant(
                matched,
                all_variants_map,
                warnings,
                MatchedVariant(
                    rsid=f"undetermined_{chrom}_{pos}",
                    genotype=None,
                    chrom=chrom,
                    pos=pos,
                    matched_by="position",
                    gene_hint=raw_gene,
                    raw_field="|".join(row),
                    call_status="build_mismatch" if is_amb_hdr else "build_undetermined",
                    genome_build=used_build,
                    warning=build_err,
                    is_panel_locus=True,
                    sheet_name=sheet_name,
                    reason_code=REASON_BUILD_MISMATCH if is_amb_hdr else REASON_BUILD_UNDETERMINED,
                ),
                row_number,
            )
            return
        if rs_pos and used_build and "inferred" in used_build and not stats["inferred_build_warned"]:
            stats["inferred_build_warned"] = True
            warnings.append(
                f"Coordinate lookup {chrom}:{pos} uniquely inferred {used_build} (no build header declared); verify assembly."
            )
        rsid_l = rs_pos or f"chr{chrom}:{pos}"
        matched_by = "position" if rs_pos else "coordinate"
    else:
        _record_rejected_input_row(
            all_variants_map,
            row_number,
            "|".join(row),
            f"Unrecognized variant identifier '{raw_rs}'.",
            REASON_RSID_NOT_FOUND,
        )
        return

    is_panel = rsid_l in SNP_PANEL
    snp_def = SNP_PANEL.get(rsid_l)
    gt_clean = raw_gt.strip()
    gt_upper = gt_clean.upper()
    alt_count = None
    assumed_flag = False
    phased = None

    is_num_dosage = False
    if explicit_build_conflict:
        norm_gt, call_status, warn_msg, reason_code = (
            None, "build_mismatch", "Build mismatch between header and selection.", REASON_BUILD_MISMATCH
        )
    elif gt_upper in _NOCALL_VALUES:
        norm_gt, call_status, warn_msg, reason_code = None, "no_call", None, REASON_NO_CALL
    elif _NUMERIC_TOKEN_RE.match(gt_clean):
        is_num_dosage = True
        stats["saw_dosage"] = True
        norm_gt, call_status, warn_msg, reason_code, alt_count, assumed_flag = _decode_numeric_dosage(
            rsid_l,
            gt_clean,
            declared_alleles=declared_alleles,
            dosage_override=confirmed_mapping,
            dosage_counted_allele=active_dosage_basis,
            dosage_build=active_dosage_build,
            explicit_ref=raw_ref or None,
            explicit_alt=raw_alt or None,
        )
        if assumed_flag:
            stats["dosage_assumed"] = True
    else:
        stats["saw_nucleotide"] = True
        norm_gt, call_status, phased, warn_msg, reason_code, alt_count = _parse_genotype_token(
            gt_clean,
            snp_def,
            allow_general_indel=not is_panel,
            strand_mode=strand_mode,
            chrom_hint=chrom,
        )

    if retired_from and call_status == "called":
        reason_code = REASON_RSID_RETIRED_MAPPED
        warn_msg = warn_msg or f"Retired rsID {retired_from} mapped to canonical {rsid_l}."
    elif not is_panel and call_status == "called" and reason_code == REASON_CALLED:
        reason_code = REASON_POSITION_NOT_FOUND if matched_by == "coordinate" else REASON_RSID_NOT_FOUND

    stats["total_seen"] += 1
    mv = MatchedVariant(
        rsid=rsid_l,
        genotype=norm_gt,
        chrom=chrom,
        pos=pos,
        matched_by=matched_by,
        gene_hint=raw_gene or (snp_def.gene if snp_def else None),
        raw_field="|".join(row[:6]),
        call_status=call_status,
        phased=phased,
        genome_build=used_build,
        warning=warn_msg if (is_panel or retired_from) else None,
        is_panel_locus=is_panel,
        sheet_name=sheet_name,
        reason_code=reason_code,
        retired_from_rsid=retired_from,
        alt_allele_count=alt_count,
        dosage_convention_assumed=assumed_flag,
        raw_variant_id=canon.raw_id or raw_rs or None,
        is_numeric_dosage=is_num_dosage,
    )
    _record_variant(matched, all_variants_map, warnings, mv, row_number)


def _stream_tabular_text(
    raw_source: Union[bytes, str, io.BufferedIOBase],
    format_id: int,
    format_label: str,
    confirmed_mapping: Optional[dict] = None,
    retired_rsid_map: Optional[dict] = None,
    dosage_counted_allele: Optional[str] = None,
    dosage_build: Optional[str] = None,
    allow_empty_panel_match: bool = False,
    companion_alleles_by_variant: Optional[dict[str, str]] = None,
    vcf_sample: Optional[str] = None,
) -> ParseResult:
    header_meta: list[str] = []
    comment_lines: list[str] = []
    preview_data_lines: list[str] = []
    line_iter = _iter_source_lines(raw_source)

    for ln in line_iter:
        s = ln.strip()
        if not s:
            continue
        if s.startswith("#"):
            comment_lines.append(ln)
            cleaned = s.lstrip("#").strip()
            if cleaned and len(header_meta) < 100:
                header_meta.append(cleaned[:300])
            continue
        preview_data_lines.append(ln)
        if len(preview_data_lines) >= 10:
            break

    header_build, warnings = _detect_genome_build(comment_lines)
    header_build, explicit_build_conflict, active_dosage_build = _resolve_active_dosage_build(
        header_build, warnings, confirmed_mapping, dosage_build=dosage_build
    )
    explicit_build_requested = str(
        (confirmed_mapping or {}).get("dosage_build")
        or (confirmed_mapping or {}).get("genome_build")
        or dosage_build
        or ""
    ).strip().lower() in ("grch37", "37", "hg19", "grch38", "38", "hg38")
    strand_mode = str((confirmed_mapping or {}).get("strand") or "auto").strip().lower()
    if strand_mode == "unknown":
        strand_mode = "auto"

    active_basis, _ = _resolve_active_dosage_basis(dosage_counted_allele, confirmed_mapping)
    col_override = (confirmed_mapping or {}).get("column_mapping") or {}

    matched: dict[str, MatchedVariant] = {}
    all_variants_map = _VariantMap(companion_alleles=companion_alleles_by_variant)
    stats = {
        "total": 0,
        "total_seen": 0,
        "cnv_skipped": 0,
        "inferred_build_warned": False,
        "saw_dosage": False,
        "saw_nucleotide": False,
        "dosage_assumed": False,
    }

    if not preview_data_lines:
        return _finalize_result(
            format_id,
            format_label,
            0,
            matched,
            all_variants_map,
            warnings,
            header_metadata=header_meta,
            confirmed_mapping=confirmed_mapping,
            detected_delimiter=",",
            detected_columns=[],
            detected_encoding="unknown",
            dosage_counted_allele=active_basis,
            dosage_build=active_dosage_build,
            dosage_convention_assumed=False,
            allow_empty_panel_match=allow_empty_panel_match,
        )

    delim = _detect_delimiter_from_sample(preview_data_lines)
    delim_label = "TAB" if delim == "\t" else delim
    first_parsed = _split_delimited_line(preview_data_lines[0], delim)

    if sum(1 for c in first_parsed if canonicalize_variant_id(c).canonical_rsid is not None) >= 2 and len(preview_data_lines) >= 2:
        # Round 13 (b): wide multi-row files are multi-sample; reject unless the
        # selector is a 1-based data-row number identifying exactly one row.
        _wide_data = list(preview_data_lines[1:])
        _wide_data += [ln for ln in line_iter if ln.strip() and not ln.lstrip().startswith("#")]
        if len(_wide_data) > 1:
            _sel = str(vcf_sample or "").strip()
            if _sel.isdigit() and 1 <= int(_sel) <= len(_wide_data):
                preview_data_lines = [preview_data_lines[0], _wide_data[int(_sel) - 1]]
            else:
                raise GenomeFileParseError(
                    "Multi-sample wide tabular file detected (more than one data row). "
                    "Specify a sample selector (vcf_sample as 1-based data-row number) or upload one sample per file."
                )
        wide_headers = first_parsed
        wide_values = _split_delimited_line(preview_data_lines[1], delim)
        col_map = {"rs": 0, "chr": None, "pos": None, "gt": 1, "a1": None, "a2": None, "ref": None, "alt": None, "gene": None}
        detected_cols = ["rsid", "genotype"]
        for col_i, col_hdr in enumerate(wide_headers):
            if canonicalize_variant_id(col_hdr).canonical_rsid is not None and col_i < len(wide_values):
                stats["total"] += 1
                _process_tabular_row(
                    [col_hdr.strip(), wide_values[col_i].strip()],
                    stats["total"],
                    col_map,
                    None,
                    header_build,
                    explicit_build_conflict,
                    strand_mode,
                    confirmed_mapping,
                    retired_rsid_map,
                    active_basis,
                    matched,
                    all_variants_map,
                    warnings,
                    stats,
                    active_dosage_build=active_dosage_build,
                )
        enc = "dosage" if stats["saw_dosage"] and not stats["saw_nucleotide"] else "mixed" if stats["saw_dosage"] and stats["saw_nucleotide"] else "nucleotide" if stats["saw_nucleotide"] else "unknown"
        _apply_file_level_strand_qc(matched, all_variants_map, warnings, strand_mode=strand_mode, encoding=enc)
        wide_dosage_cfg = dict(DOSAGE_CONVENTION_CONFIG)
        if stats["saw_dosage"] and not stats["dosage_assumed"]:
            wide_dosage_cfg["source_file_verified"] = True
        if explicit_build_requested and not explicit_build_conflict and active_dosage_build in ("GRCh37", "GRCh38"):
            wide_dosage_cfg["genome_build"] = active_dosage_build
        return _finalize_result(
            format_id,
            format_label,
            stats["total"],
            matched,
            all_variants_map,
            warnings,
            cnv_skipped=stats["cnv_skipped"],
            genome_build=f"GRCh{header_build}" if header_build in ("37", "38") else header_build,
            header_metadata=header_meta,
            total_variants_seen=stats["total_seen"],
            dosage_convention=wide_dosage_cfg,
            confirmed_mapping=confirmed_mapping,
            detected_delimiter=delim_label,
            detected_columns=detected_cols,
            detected_encoding=enc,
            dosage_counted_allele=active_basis,
            dosage_build=active_dosage_build,
            dosage_convention_assumed=stats["dosage_assumed"],
            allow_empty_panel_match=allow_empty_panel_match,
        )

    is_hdr_preview = _is_header_row(first_parsed)
    parsed_preview = [_split_delimited_line(ln, delim) for ln in preview_data_lines]
    sample_preview = parsed_preview[1:] if is_hdr_preview else parsed_preview
    validated_col_override, col_val_warnings, applied_col_map = validate_column_mapping(
        col_override,
        first_parsed,
        sample_preview,
        is_header=is_hdr_preview,
        confirmed_mapping=confirmed_mapping,
    )
    warnings.extend(col_val_warnings)

    col_map, is_hdr, detected_cols = _resolve_tabular_columns(first_parsed, validated_col_override, format_id)

    role_by_idx = {}
    for role_key, col_idx in col_map.items():
        if col_idx is not None and col_idx < len(detected_cols):
            role_by_idx[detected_cols[col_idx]] = role_key
    effective_applied_mapping = dict(applied_col_map) if applied_col_map else role_by_idx

    def _chained_data_lines() -> Iterator[str]:
        start_idx = 1 if is_hdr else 0
        for p_ln in preview_data_lines[start_idx:]:
            yield p_ln
        for rem_ln in line_iter:
            s = rem_ln.strip()
            if not s or s.startswith("#"):
                continue
            yield rem_ln

    if delim == "whitespace":
        row_iter = ([_strip_wrapping_quotes(p) for p in ln.strip().split()] for ln in _chained_data_lines())
    else:
        row_iter = ([_strip_wrapping_quotes(c) for c in row] for row in csv.reader(_chained_data_lines(), delimiter=delim))

    # Round 13 (b): long-format multi-sample files must not be pooled silently.
    _sample_idx = (
        _find_col_index([c.strip().lower() for c in first_parsed], ("sample_id", "sample", "iid", "individual_id"))
        if is_hdr else None
    )
    _seen_samples: set[str] = set()
    for row in row_iter:
        if not row or not any(row):
            continue
        stats["total"] += 1
        if _sample_idx is not None and _sample_idx < len(row):
            _sval = str(row[_sample_idx] or "").strip()
            if _sval:
                if vcf_sample:
                    if _sval != str(vcf_sample).strip():
                        continue
                else:
                    _seen_samples.add(_sval)
                    if len(_seen_samples) > 1:
                        raise GenomeFileParseError(
                            "Multi-sample tabular file detected (sample_id column with more than one sample). "
                            "Specify a sample selector (vcf_sample) or upload one sample per file; samples are never pooled."
                        )
        _process_tabular_row(
            row,
            stats["total"],
            col_map,
            None,
            header_build,
            explicit_build_conflict,
            strand_mode,
            confirmed_mapping,
            retired_rsid_map,
            active_basis,
            matched,
            all_variants_map,
            warnings,
            stats,
            active_dosage_build=active_dosage_build,
        )

    enc = (
        "dosage" if stats["saw_dosage"] and not stats["saw_nucleotide"]
        else "mixed" if stats["saw_dosage"] and stats["saw_nucleotide"]
        else "nucleotide" if stats["saw_nucleotide"]
        else "unknown"
    )
    dosage_cfg = dict(DOSAGE_CONVENTION_CONFIG)
    if stats["saw_dosage"] and not stats["dosage_assumed"]:
        dosage_cfg["source_file_verified"] = True
    if explicit_build_requested and not explicit_build_conflict and active_dosage_build in ("GRCh37", "GRCh38"):
        dosage_cfg["genome_build"] = active_dosage_build

    _apply_file_level_strand_qc(matched, all_variants_map, warnings, strand_mode=strand_mode, encoding=enc)
    res = _finalize_result(
        format_id,
        format_label,
        stats["total"],
        matched,
        all_variants_map,
        warnings,
        cnv_skipped=stats["cnv_skipped"],
        genome_build=f"GRCh{header_build}" if header_build in ("37", "38") else header_build,
        header_metadata=header_meta,
        total_variants_seen=stats["total_seen"],
        dosage_convention=dosage_cfg,
        confirmed_mapping=confirmed_mapping,
        detected_delimiter=delim_label,
        detected_columns=detected_cols,
        detected_encoding=enc,
        dosage_counted_allele=active_basis,
        dosage_build=active_dosage_build,
        dosage_convention_assumed=stats["dosage_assumed"],
        allow_empty_panel_match=allow_empty_panel_match,
    )
    res.parse_report["applied_column_mapping"] = effective_applied_mapping
    if isinstance(res.confirmed_mapping, dict):
        res.confirmed_mapping["applied_column_mapping"] = effective_applied_mapping
    return res


def _evaluate_vcf_sample_genotype(
    ref: str,
    alt: str,
    flt: str,
    format_field: str,
    sample_field: str,
    snp_def,
    rsid_l: str,
    chrom_hint: Optional[str] = None,
    allow_general_indel: bool = False,
) -> tuple[Optional[str], str, Optional[bool], str, Optional[str], str, Optional[int]]:
    flt_clean = (flt or ".").strip()
    if flt_clean.upper() not in (".", "PASS"):
        return (
            None,
            "failed_filter",
            None,
            flt_clean,
            f"VCF record for {rsid_l} has FILTER='{flt_clean}' (not PASS); excluded from allele calling.",
            REASON_FILTER_FAILED,
            None,
        )

    if not format_field or not sample_field or sample_field.strip() in (".", ""):
        return (
            None,
            "no_call",
            None,
            flt_clean,
            f"VCF record for {rsid_l} lacks sample GT field; missing calls are never inferred from REF/ALT.",
            REASON_NO_CALL,
            None,
        )

    fmt_parts = format_field.split(":")
    if "GT" not in fmt_parts:
        return (
            None,
            "no_call",
            None,
            flt_clean,
            f"VCF FORMAT '{format_field}' for {rsid_l} does not contain GT.",
            REASON_NO_CALL,
            None,
        )
    gt_idx = fmt_parts.index("GT")
    sample_parts = sample_field.split(":")
    if gt_idx >= len(sample_parts):
        return (
            None,
            "no_call",
            None,
            flt_clean,
            f"VCF sample column missing GT at index {gt_idx} for {rsid_l}.",
            REASON_NO_CALL,
            None,
        )

    raw_gt = sample_parts[gt_idx].strip()
    if not raw_gt or raw_gt.upper() in _NOCALL_VALUES:
        return None, "no_call", None, flt_clean, None, REASON_NO_CALL, None

    phased = "|" in raw_gt
    if rsid_l in _STRAND_UNVERIFIABLE_RSIDS:
        # Phase 3 fix: verifiable when the VCF REF/ALT columns match the
        # panel ref/alt exactly (file declares its orientation), or when GT
        # is heterozygous (orientation-invariant alt count for palindromes).
        _gt_toks = re.split(r"[|/]", raw_gt)
        _panel_exact = (
            snp_def is not None
            and str(ref).strip().upper() == str(snp_def.ref_allele).upper()
            and str(alt).strip().upper() == str(snp_def.alt_allele).upper()
        )
        _het_gt = set(_gt_toks) == {"0", "1"}
        if not (_panel_exact or _het_gt):
            return (
                None,
                "strand_ambiguous_palindromic",
                phased,
                flt_clean,
                f"strand not verifiable for this variant ({rsid_l}): letter-based call withheld, never inverted.",
                REASON_STRAND_AMBIGUOUS_PALINDROMIC,
                None,
            )
    gt_tokens = re.split(r"[|/]", raw_gt)
    if any(t == "." or t == "" for t in gt_tokens):
        return (
            None,
            "no_call",
            phased,
            flt_clean,
            f"VCF GT '{raw_gt}' at {rsid_l} includes missing allele '.'.",
            REASON_NO_CALL,
            None,
        )
    if len(gt_tokens) > 2:
        return (
            None,
            "unsupported_indel_or_cnv",
            phased,
            flt_clean,
            f"Non-diploid VCF GT '{raw_gt}' at {rsid_l} cannot be typed as SNV diploid.",
            REASON_GENOTYPE_UNPARSEABLE,
            None,
        )

    try:
        allele_indices = [int(t) for t in gt_tokens]
    except ValueError:
        return (
            None,
            "invalid_allele",
            phased,
            flt_clean,
            f"Non-integer VCF GT '{raw_gt}' at {rsid_l}.",
            REASON_GENOTYPE_UNPARSEABLE,
            None,
        )

    alt_list = [] if alt in (".", "") else [a.strip().upper() for a in alt.split(",") if a.strip()]
    vcf_alleles = [ref.upper()] + alt_list
    is_multiallelic = len(alt_list) > 1

    if any(idx < 0 or idx >= len(vcf_alleles) for idx in allele_indices):
        return (
            None,
            "invalid_allele",
            phased,
            flt_clean,
            f"VCF GT '{raw_gt}' references out-of-range allele index for {rsid_l} ({ref}/{alt}).",
            REASON_GENOTYPE_UNPARSEABLE,
            None,
        )

    selected = [vcf_alleles[idx] for idx in allele_indices]
    if any(len(a) != 1 or a not in "ACGT" or a.startswith("<") or a == "*" for a in selected):
        if allow_general_indel and snp_def is None:
            ok_rc = REASON_FILTER_UNKNOWN_ACCEPTED if flt_clean == "." else REASON_CALLED
            return "/".join(selected), "called", phased, flt_clean, None, ok_rc, None
        return (
            None,
            "multiallelic_unresolved" if is_multiallelic else "unsupported_indel_or_cnv",
            phased,
            flt_clean,
            f"VCF indel, CNV, or symbolic allele '{raw_gt}' ({ref}/{alt}) at {rsid_l} is unsupported for automated SNV calling.",
            REASON_MULTIALLELIC_UNRESOLVED if is_multiallelic else REASON_GENOTYPE_UNPARSEABLE,
            None,
        )

    effective_chrom = _normalize_chrom(
        (getattr(snp_def, "chrom", None) if snp_def is not None else None) or (chrom_hint or "")
    )
    if len(selected) == 1:
        if effective_chrom not in _SEX_OR_MT_CHROMS:
            return (
                None,
                "invalid_allele",
                phased,
                flt_clean,
                f"Hemizygous/single VCF GT '{raw_gt}' at autosomal {rsid_l} cannot establish diploid zygosity.",
                REASON_GENOTYPE_UNPARSEABLE,
                None,
            )
        gt_str = selected[0]
    else:
        gt_str = selected[0] + selected[1]

    if snp_def is not None:
        if snp_def.alt_allele == "-":
            if gt_str == f"{snp_def.ref_allele}{snp_def.ref_allele}" and len(ref) == 1:
                ok_rc = REASON_FILTER_UNKNOWN_ACCEPTED if flt_clean == "." else REASON_CALLED
                return gt_str, "called", phased, flt_clean, None, ok_rc, 0
            return (
                None,
                "unsupported_indel_or_cnv",
                phased,
                flt_clean,
                f"Deletion locus {rsid_l} ({snp_def.gene}) requires explicit indel handling.",
                REASON_GENOTYPE_UNPARSEABLE,
                None,
            )
        if snp_def.ref_allele in "ACGT" and snp_def.alt_allele in "ACGT":
            expected = {snp_def.ref_allele, snp_def.alt_allele}
            if not set(gt_str).issubset(expected):
                if is_multiallelic:
                    return (
                        None,
                        "multiallelic_unresolved",
                        phased,
                        flt_clean,
                        f"Multi-allelic VCF site {rsid_l} ({ref}/{alt}) carried non-panel allele '{gt_str}'.",
                        REASON_MULTIALLELIC_UNRESOLVED,
                        None,
                    )
                if not _is_palindromic_snp(snp_def):
                    comp_expected = {_BASE_COMPLEMENT[snp_def.ref_allele], _BASE_COMPLEMENT[snp_def.alt_allele]}
                    if set(gt_str).issubset(comp_expected):
                        flipped = "".join(_BASE_COMPLEMENT[b] for b in gt_str)
                        return (
                            flipped,
                            "called",
                            phased,
                            flt_clean,
                            f"VCF strand flip resolved at {rsid_l}: '{gt_str}' complemented to '{flipped}'.",
                            REASON_STRAND_FLIP_RESOLVED,
                            _compute_alt_allele_count(flipped, snp_def),
                        )
                return (
                    None,
                    "invalid_allele",
                    phased,
                    flt_clean,
                    f"VCF alleles '{gt_str}' at {rsid_l} ({snp_def.gene}) do not match reference alleles ({snp_def.ref_allele}/{snp_def.alt_allele}).",
                    REASON_ALLELE_NOT_IN_PANEL,
                    None,
                )
        else:
            return (
                None,
                "unsupported_indel_or_cnv",
                phased,
                flt_clean,
                f"Repeat/structural locus {rsid_l} ({snp_def.gene}) requires dedicated assay typing.",
                REASON_GENOTYPE_UNPARSEABLE,
                None,
            )

    ok_rc = REASON_FILTER_UNKNOWN_ACCEPTED if flt_clean == "." else REASON_CALLED
    warn_flt = (
        f"VCF record for {rsid_l} has FILTER='.' (unspecified); accepted with warning."
        if flt_clean == "." and snp_def is not None
        else None
    )
    return gt_str, "called", phased, flt_clean, warn_flt, ok_rc, _compute_alt_allele_count(gt_str, snp_def)


def _parse_format_4(
    raw_source: Union[bytes, str, io.BufferedIOBase],
    confirmed_mapping: Optional[dict] = None,
    retired_rsid_map: Optional[dict[str, str]] = None,
    vcf_sample: Optional[str] = None,
    allow_empty_panel_match: bool = False,
) -> ParseResult:
    header_meta_lines: list[str] = []
    matched: dict[str, MatchedVariant] = {}
    all_variants_map = _VariantMap()
    total = 0
    total_seen = 0
    sample_column = None
    sample_col_idx: Optional[int] = None
    detected_cols: list[str] = []
    inferred_build_warned = False
    missing_sample_warned = False
    dot_filter_count = 0
    header_build: Optional[str] = None
    warnings: list[str] = []
    explicit_build_conflict = False
    header_checked = False
    strand_mode = str((confirmed_mapping or {}).get("strand") or "auto").strip().lower()
    if strand_mode == "unknown":
        strand_mode = "auto"

    for ln in _iter_source_lines(raw_source):
        s = ln.strip()
        if not s:
            continue
        if s.startswith("##"):
            header_meta_lines.append(s)
            continue
        if s.startswith("#CHROM"):
            header_meta_lines.append(s)
            header_build, build_warns = _detect_genome_build(header_meta_lines)
            warnings.extend(build_warns)
            header_build, explicit_build_conflict = _apply_build_override(header_build, warnings, confirmed_mapping)
            header_checked = True
            cols = [c.strip() for c in s.split("\t")]
            detected_cols = cols
            sample_names = cols[9:] if len(cols) > 9 else []
            if not sample_names:
                raise GenomeFileParseError(
                    "VCF header lacks any sample genotype columns (FORMAT / SAMPLE columns required).",
                    parse_report=ParseReport(detected_delimiter="TAB", detected_columns=cols, detected_encoding="vcf").to_dict(),
                )
            if vcf_sample and vcf_sample.strip():
                target = vcf_sample.strip()
                if target in sample_names:
                    sample_col_idx = 9 + sample_names.index(target)
                    sample_column = target
                else:
                    lower_map = {sn.lower(): i for i, sn in enumerate(sample_names)}
                    if target.lower() in lower_map:
                        pos_i = lower_map[target.lower()]
                        sample_col_idx = 9 + pos_i
                        sample_column = sample_names[pos_i]
                    else:
                        raise GenomeFileParseError(
                            f"Requested VCF sample '{target}' not found. Available samples: {', '.join(sample_names[:20])}.",
                            parse_report=ParseReport(detected_delimiter="TAB", detected_columns=cols, detected_encoding="vcf").to_dict(),
                        )
            elif len(sample_names) > 1:
                raise GenomeFileParseError(
                    f"Multi-sample VCF detected ({len(sample_names)} samples: {', '.join(sample_names[:10])}). "
                    "Specify 'vcf_sample' to select which sample column to analyze.",
                    parse_report=ParseReport(detected_delimiter="TAB", detected_columns=cols, detected_encoding="vcf").to_dict(),
                )
            else:
                sample_col_idx = 9
                sample_column = sample_names[0]
            continue

        if not header_checked:
            header_build, build_warns = _detect_genome_build(header_meta_lines)
            warnings.extend(build_warns)
            header_build, explicit_build_conflict = _apply_build_override(header_build, warnings, confirmed_mapping)
            header_checked = True

        parts = s.split("\t")
        total += 1
        if len(parts) < 5:
            _record_rejected_input_row(
                all_variants_map,
                total,
                s,
                "VCF data row has fewer than five mandatory columns.",
            )
            continue

        chrom_raw = parts[0].strip()
        chrom = _normalize_chrom(chrom_raw)
        pos_s = parts[1].strip()
        id_field = parts[2].strip()
        ref = parts[3].strip().upper()
        alt = parts[4].strip().upper()
        flt = parts[6].strip() if len(parts) > 6 else "."
        info_field = parts[7].strip() if len(parts) > 7 else ""
        format_field = parts[8].strip() if len(parts) > 8 else ""
        if sample_col_idx is not None:
            sample_field = parts[sample_col_idx].strip() if len(parts) > sample_col_idx else ""
        else:
            sample_field = parts[9].strip() if len(parts) > 9 else ""

        pos = None
        try:
            pos = int(pos_s)
        except ValueError:
            pos = None

        candidate_pairs: list[tuple[str, Optional[str]]] = []
        matched_by = "rsid"
        used_build = f"GRCh{header_build}" if header_build in ("37", "38") else None
        if id_field and id_field != ".":
            for token_l in extract_all_canonical_rsids(id_field):
                mapped_rs, ret_from = _map_retired_rsid(token_l, retired_rsid_map)
                if ret_from:
                    matched_by = "retired_rsid"
                candidate_pairs.append((mapped_rs, ret_from))

        if not candidate_pairs and info_field and info_field != ".":
            m_rs = _INFO_RS_RE.search(info_field)
            if m_rs:
                mapped_rs, ret_from = _map_retired_rsid(f"rs{m_rs.group(1)}".lower(), retired_rsid_map)
                candidate_pairs.append((mapped_rs, ret_from))
                matched_by = "retired_rsid" if ret_from else "info_rs"

        if not candidate_pairs and pos is not None:
            matched_by = "position"
            rsid_pos, pos_build, build_issue, build_err = _resolve_position(chrom, pos, header_build)
            if build_issue and build_err:
                if build_err not in warnings:
                    warnings.append(build_err)
                is_amb_hdr = pos_build == "ambiguous"
                total_seen += 1
                _record_variant(
                    matched,
                    all_variants_map,
                    warnings,
                    MatchedVariant(
                        rsid=f"undetermined_{chrom}_{pos}",
                        genotype=None,
                        chrom=chrom,
                        pos=pos,
                        matched_by="position",
                        raw_field=f"{chrom_raw}\t{pos_s}\t{id_field}\t{ref}\t{alt}",
                        call_status="build_mismatch" if is_amb_hdr else "build_undetermined",
                        filter_status=flt,
                        genome_build=pos_build,
                        warning=build_err,
                        is_panel_locus=True,
                        reason_code=REASON_BUILD_MISMATCH if is_amb_hdr else REASON_BUILD_UNDETERMINED,
                    ),
                    total,
                )
                continue
            if rsid_pos:
                candidate_pairs.append((rsid_pos.lower(), None))
                used_build = pos_build
                if pos_build and "inferred" in pos_build and not inferred_build_warned:
                    inferred_build_warned = True
                    warnings.append(
                        "VCF lacks assembly build header (GRCh37/GRCh38); positional variant coordinates uniquely inferred assembly."
                    )

        if not candidate_pairs:
            coord_id = id_field if (id_field and id_field != ".") else f"chr{chrom}:{pos_s}"
            candidate_pairs = [(coord_id.lower(), None)]
            matched_by = "coordinate"

        for rsid_l, retired_from in candidate_pairs:
            is_panel = rsid_l in SNP_PANEL
            snp_def = SNP_PANEL.get(rsid_l)
            if is_panel and (not format_field or not sample_field) and not missing_sample_warned:
                missing_sample_warned = True
                warnings.append(
                    "VCF rows without a valid FORMAT/SAMPLE GT call are treated as no-call rather than synthesized from REF/ALT."
                )

            if explicit_build_conflict:
                norm_gt, call_status, phased, flt_clean, warn_msg, reason_code, alt_cnt = (
                    None,
                    "build_mismatch",
                    None,
                    (flt or ".").strip(),
                    "Build mismatch between VCF header and selected build.",
                    REASON_BUILD_MISMATCH,
                    None,
                )
            else:
                norm_gt, call_status, phased, flt_clean, warn_msg, reason_code, alt_cnt = _evaluate_vcf_sample_genotype(
                    ref,
                    alt,
                    flt,
                    format_field,
                    sample_field,
                    snp_def,
                    rsid_l,
                    chrom_hint=chrom,
                    allow_general_indel=not is_panel,
                )
            if flt_clean == "." and call_status == "called":
                dot_filter_count += 1
            if retired_from and call_status == "called":
                reason_code = REASON_RSID_RETIRED_MAPPED
                warn_msg = warn_msg or f"Retired rsID {retired_from} mapped to canonical {rsid_l}."
            elif not is_panel and call_status == "called" and reason_code == REASON_CALLED:
                reason_code = REASON_POSITION_NOT_FOUND if matched_by == "coordinate" else REASON_RSID_NOT_FOUND
            total_seen += 1
            _record_variant(
                matched,
                all_variants_map,
                warnings,
                MatchedVariant(
                    rsid=rsid_l,
                    genotype=norm_gt,
                    chrom=chrom,
                    pos=pos,
                    matched_by=matched_by,
                    raw_field=f"{chrom_raw}\t{pos_s}\t{id_field}\t{ref}\t{alt}\t{flt_clean}\t{sample_field}",
                    call_status=call_status,
                    phased=phased,
                    filter_status=flt_clean,
                    genome_build=used_build,
                    warning=warn_msg if (is_panel or retired_from) else None,
                    is_panel_locus=is_panel,
                    reason_code=reason_code,
                    retired_from_rsid=retired_from,
                    alt_allele_count=alt_cnt,
                    raw_variant_id=id_field if (id_field and id_field != ".") else None,
                ),
                total,
            )

    if dot_filter_count > 0:
        warnings.append(
            f"VCF FILTER='.' (unspecified) accepted with warning for {dot_filter_count} locus/loci ({REASON_FILTER_UNKNOWN_ACCEPTED})."
        )

    _apply_file_level_strand_qc(matched, all_variants_map, warnings, strand_mode=strand_mode, is_vcf=True)
    return _finalize_result(
        4,
        "Format 4 - Variant Call Format (VCF)",
        total,
        matched,
        all_variants_map,
        warnings,
        sample_column=sample_column,
        genome_build=f"GRCh{header_build}" if header_build in ("37", "38") else header_build,
        header_metadata=_extract_header_metadata(header_meta_lines),
        total_variants_seen=total_seen,
        confirmed_mapping=confirmed_mapping,
        detected_delimiter="TAB",
        detected_columns=detected_cols,
        detected_encoding="vcf",
        allow_empty_panel_match=allow_empty_panel_match,
    )


def _parse_excel_workbook(
    raw_bytes: bytes,
    confirmed_mapping: Optional[dict] = None,
    retired_rsid_map: Optional[dict[str, str]] = None,
    dosage_counted_allele: Optional[str] = None,
    dosage_build: Optional[str] = None,
    allow_empty_panel_match: bool = False,
    companion_alleles_by_variant: Optional[dict[str, str]] = None,
) -> ParseResult:
    try:
        import pandas as pd
    except ImportError as exc:
        raise GenomeFileParseError("Excel parsing dependency (pandas/openpyxl) is not available.") from exc

    try:
        workbook = pd.read_excel(io.BytesIO(raw_bytes), sheet_name=None, header=None, dtype=str, keep_default_na=False)
    except Exception as exc:
        raise GenomeFileParseError(f"Failed to read Excel workbook: {exc}") from exc

    matched: dict[str, MatchedVariant] = {}
    all_variants_map = _VariantMap()
    warnings: list[str] = []
    source_sheets: list[str] = []
    detected_cols: list[str] = []
    active_basis, _ = _resolve_active_dosage_basis(dosage_counted_allele, confirmed_mapping)
    col_override = (confirmed_mapping or {}).get("column_mapping") or {}
    strand_mode = str((confirmed_mapping or {}).get("strand") or "auto").strip().lower()
    if strand_mode == "unknown":
        strand_mode = "auto"
    header_build, explicit_build_conflict, active_dosage_build = _resolve_active_dosage_build(
        None, warnings, confirmed_mapping, dosage_build=dosage_build
    )

    stats = {
        "total": 0,
        "total_seen": 0,
        "cnv_skipped": 0,
        "inferred_build_warned": False,
        "saw_dosage": False,
        "saw_nucleotide": False,
        "dosage_assumed": False,
    }

    for sheet_name, df in workbook.items():
        if df.empty:
            continue
        rows = [
            [_strip_wrapping_quotes(str(val)) for val in row]
            for row in df.values.tolist()
            if any(str(val or "").strip() for val in row)
        ]
        while rows and rows[0][0].startswith("#"):
            rows.pop(0)
        if not rows:
            continue
        source_sheets.append(str(sheet_name))
        is_hdr_x = _is_header_row(rows[0])
        sample_x = rows[1:11] if is_hdr_x else rows[:10]
        val_override_x, x_warnings, _ = validate_column_mapping(
            col_override, rows[0], sample_x, is_header=is_hdr_x, confirmed_mapping=confirmed_mapping
        )
        warnings.extend(x_warnings)
        col_map, is_hdr, cols_desc = _resolve_tabular_columns(rows[0], val_override_x, 7)
        if not detected_cols:
            detected_cols = cols_desc
        data_rows = rows[1:] if is_hdr else rows
        for row in data_rows:
            if not any(row):
                continue
            stats["total"] += 1
            _process_tabular_row(
                row,
                stats["total"],
                col_map,
                str(sheet_name),
                header_build,
                explicit_build_conflict,
                strand_mode,
                confirmed_mapping,
                retired_rsid_map,
                active_basis,
                matched,
                all_variants_map,
                warnings,
                stats,
                active_dosage_build=active_dosage_build,
            )

    if not source_sheets:
        raise GenomeFileParseError("The uploaded Excel workbook contains no data rows.")

    enc = (
        "dosage" if stats["saw_dosage"] and not stats["saw_nucleotide"]
        else "mixed" if stats["saw_dosage"] and stats["saw_nucleotide"]
        else "nucleotide" if stats["saw_nucleotide"]
        else "unknown"
    )
    _apply_file_level_strand_qc(matched, all_variants_map, warnings, strand_mode=strand_mode, encoding=enc)
    excel_dosage_cfg = dict(DOSAGE_CONVENTION_CONFIG)
    if stats["saw_dosage"] and not stats["dosage_assumed"]:
        excel_dosage_cfg["source_file_verified"] = True
    if str((confirmed_mapping or {}).get("dosage_build") or (confirmed_mapping or {}).get("genome_build") or dosage_build or "").strip().lower() in ("grch37", "37", "hg19", "grch38", "38", "hg38") and not explicit_build_conflict and active_dosage_build in ("GRCh37", "GRCh38"):
        excel_dosage_cfg["genome_build"] = active_dosage_build
    return _finalize_result(
        7,
        "Format 7 - Excel Genotype Workbook (.xlsx/.xls)",
        stats["total"],
        matched,
        all_variants_map,
        warnings,
        cnv_skipped=stats["cnv_skipped"],
        genome_build=f"GRCh{header_build}" if header_build in ("37", "38") else None,
        source_sheets=source_sheets,
        total_variants_seen=stats["total_seen"],
        dosage_convention=excel_dosage_cfg,
        confirmed_mapping=confirmed_mapping,
        detected_delimiter="XLSX",
        detected_columns=detected_cols,
        detected_encoding=enc,
        dosage_counted_allele=active_basis,
        dosage_build=active_dosage_build,
        dosage_convention_assumed=stats["dosage_assumed"],
        allow_empty_panel_match=allow_empty_panel_match,
    )


def _parse_format_5(text: str) -> ParseResult:
    del text
    raise GenomeFileParseError(
        "Raw unaligned FASTQ sequencing reads (.fastq/.fq) are not supported for clinical PGx genotype calling. "
        "Substring matching across raw reads cannot establish read alignment, base quality, zygosity, phasing, or CYP2D6 copy number. "
        "Upload a QC-filtered aligned VCF with valid GT/FILTER calls or a validated microarray/spreadsheet genotype export."
    )


def _read_bounded_prefix(raw_bytes: Union[bytes, io.BufferedIOBase], limit: int = 262144) -> tuple[bytes, Union[bytes, io.BufferedIOBase]]:
    if isinstance(raw_bytes, (bytes, bytearray)):
        return bytes(raw_bytes[:limit]), raw_bytes
    head = raw_bytes.read(limit)
    rest = raw_bytes.read()
    combined = head + rest
    if len(combined) > _MAX_INPUT_BYTES:
        raise GenomeFileParseError("File too large (max 50 MB).")
    return head, combined


def parse_genome_file(
    raw_bytes: Union[bytes, io.BufferedIOBase],
    filename: str = "",
    confirmed_mapping: Optional[dict] = None,
    retired_rsid_map: Optional[dict] = None,
    dosage_counted_allele: Optional[str] = None,
    dosage_build: Optional[str] = None,
    vcf_sample: Optional[str] = None,
    allow_empty_panel_match: bool = False,
    companion_alleles_by_variant: Optional[dict[str, str]] = None,
) -> ParseResult:
    if isinstance(raw_bytes, (bytes, bytearray)):
        if len(raw_bytes) > _MAX_INPUT_BYTES:
            raise GenomeFileParseError("File too large (max 50 MB).")
    head, payload = _read_bounded_prefix(raw_bytes)
    if not head:
        raise GenomeFileParseError("The uploaded file is empty.", parse_report=ParseReport().to_dict())

    fn_lower = (filename or "").lower()
    if fn_lower.endswith(".fastq") or fn_lower.endswith(".fq"):
        return _parse_format_5("")

    if head[:2] == b"\x1f\x8b" or fn_lower.endswith(".gz"):
        full_gz = payload if isinstance(payload, (bytes, bytearray)) else payload.read()
        try:
            decompressed = gzip.decompress(bytes(full_gz))
        except Exception as exc:
            raise GenomeFileParseError(f"Invalid gzip archive: {exc}") from exc
        if len(decompressed) > 200 * 1024 * 1024:
            raise GenomeFileParseError("Decompressed payload exceeds 200 MB safety limit.")
        payload = decompressed
        head = decompressed[:262144]
        if not head:
            raise GenomeFileParseError("The uploaded file is empty.", parse_report=ParseReport().to_dict())

    is_excel_sig = head[:4] == b"PK\x03\x04" or head[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
    if fn_lower.endswith(".xlsx") or fn_lower.endswith(".xls") or is_excel_sig:
        full_bytes = payload if isinstance(payload, (bytes, bytearray)) else payload.read()
        return _parse_excel_workbook(
            bytes(full_bytes),
            confirmed_mapping=confirmed_mapping,
            retired_rsid_map=retired_rsid_map,
            dosage_counted_allele=dosage_counted_allele,
            dosage_build=dosage_build,
            allow_empty_panel_match=allow_empty_panel_match,
            companion_alleles_by_variant=companion_alleles_by_variant,
        )

    head_text = _decode_bytes(head)
    if not head_text.strip():
        raise GenomeFileParseError("The uploaded file is empty.", parse_report=ParseReport().to_dict())

    if fn_lower.endswith(".vcf") or fn_lower.endswith(".vcf.gz"):
        return _parse_format_4(
            payload,
            confirmed_mapping=confirmed_mapping,
            retired_rsid_map=retired_rsid_map,
            vcf_sample=vcf_sample,
            allow_empty_panel_match=allow_empty_panel_match,
        )

    fmt = detect_format(head_text)
    if fmt == 4:
        return _parse_format_4(
            payload,
            confirmed_mapping=confirmed_mapping,
            retired_rsid_map=retired_rsid_map,
            vcf_sample=vcf_sample,
            allow_empty_panel_match=allow_empty_panel_match,
        )
    if fmt == 5:
        return _parse_format_5(head_text)
    labels = {
        1: "Format 1 - 23andMe-style TXT (rsid/chromosome/position/genotype)",
        2: "Format 2 - Numeric-coded CSV (ID, Genotype)",
        3: "Format 3 - Plus/Minus allele CSV (Name, Sample.Plus.Minus.Alleles)",
        6: "Format 6 - Structured Delimited Table",
    }
    return _stream_tabular_text(
        payload,
        format_id=fmt,
        format_label=labels.get(fmt, "Format 6 - Structured Delimited Table"),
        confirmed_mapping=confirmed_mapping,
        retired_rsid_map=retired_rsid_map,
        dosage_counted_allele=dosage_counted_allele,
        dosage_build=dosage_build,
        allow_empty_panel_match=allow_empty_panel_match,
        companion_alleles_by_variant=companion_alleles_by_variant,
        vcf_sample=vcf_sample,
    )


def _compute_cell_shape_token(val: str) -> str:
    s = _strip_wrapping_quotes(val or "")
    if not s:
        return "EMPTY"
    up = s.upper()
    if up in _NOCALL_VALUES:
        return "NOCALL"
    if re.fullmatch(r"rs\d+", s, re.IGNORECASE):
        return "RSID"
    if s in ("0", "1", "2"):
        return "DOSAGE_012"
    if re.fullmatch(r"[012][|/][012]", s):
        return "GT_NUM01"
    if re.fullmatch(r"[ACGT]/[ACGT]", up):
        return "GT_SLASH"
    if re.fullmatch(r"[ACGT]\|[ACGT]", up):
        return "GT_PIPE"
    if re.fullmatch(r"[ACGT]{2}", up):
        return "GT_CONCAT"
    if up in ("A", "C", "G", "T"):
        return "BASE"
    if re.fullmatch(r"-?\d+", s):
        return "INT"
    if re.fullmatch(r"-?\d+\.\d+", s):
        return "FLOAT"
    return "TEXT"


def _aggregate_column_shape(tokens: list[str]) -> str:
    non_empty = [t for t in tokens if t != "EMPTY"]
    if not non_empty:
        return "EMPTY"
    non_nc = [t for t in non_empty if t != "NOCALL"]
    if not non_nc:
        return "NOCALL"
    counts: dict[str, int] = {}
    for tok in non_nc:
        counts[tok] = counts.get(tok, 0) + 1
    return max(counts.items(), key=lambda kv: kv[1])[0]


def inspect_genotype_file(raw_bytes: bytes, filename: str = "") -> dict:
    if not raw_bytes:
        raise GenomeFileParseError("The uploaded file is empty.")
    fn_lower = (filename or "").lower()
    ext = ".vcf.gz" if fn_lower.endswith(".vcf.gz") else (f".{fn_lower.rsplit('.', 1)[-1]}" if "." in fn_lower else ".txt")
    if raw_bytes[:2] == b"\x1f\x8b" or fn_lower.endswith(".gz"):
        try:
            raw_bytes = gzip.decompress(raw_bytes)
        except Exception as exc:
            raise GenomeFileParseError(f"Invalid gzip archive: {exc}") from exc
        if not raw_bytes:
            raise GenomeFileParseError("The uploaded file is empty.")
    is_excel_sig = raw_bytes[:4] == b"PK\x03\x04" or raw_bytes[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"

    headers: list[str] = []
    sample_rows: list[list[str]] = []
    vcf_meta_lines: list[str] = []
    has_dot_filter = False
    has_filter_col = False
    header_build: Optional[str] = None

    if fn_lower.endswith(".xlsx") or fn_lower.endswith(".xls") or is_excel_sig:
        import pandas as pd
        workbook = pd.read_excel(io.BytesIO(raw_bytes), sheet_name=None, header=None, dtype=str, keep_default_na=False)
        for _sheet_name, df in workbook.items():
            if df.empty:
                continue
            rows = [[str(v).strip() for v in r] for r in df.values.tolist() if any(str(v or "").strip() for v in r)]
            if rows:
                headers = rows[0]
                sample_rows = rows[1:11]
                break
        file_format_guess = "excel"
    else:
        text_data = _decode_bytes(raw_bytes[:256 * 1024])
        raw_lines = text_data.splitlines()
        header_build, _ = _detect_genome_build(raw_lines)
        for ln in raw_lines[:80]:
            s = ln.strip()
            if s.startswith("##"):
                low_s = s.lower()
                if any(low_s.startswith(p) for p in ("##fileformat", "##reference", "##contig", "##filter", "##format")):
                    vcf_meta_lines.append(s[:220])
            elif s.startswith("#CHROM"):
                cols = s.lstrip("#").split("\t")
                headers = [c.strip() if i < 9 else f"SAMPLE_{i - 8}" for i, c in enumerate(cols)]
                vcf_meta_lines.append("#" + "\t".join(headers))
                has_filter_col = len(cols) > 6
                break
        data_lines = [ln for ln in raw_lines if ln.strip() and not ln.lstrip().startswith("#")]
        if headers and vcf_meta_lines:
            file_format_guess = "vcf"
            for ln in data_lines[:10]:
                parts = ln.split("\t")
                if len(parts) > 6 and parts[6].strip() == ".":
                    has_dot_filter = True
                if len(parts) > 9:
                    sample_parts = parts[9].split(":")
                    gt_tok = sample_parts[0].strip() if sample_parts else "."
                    row_masked = parts[:9] + [gt_tok]
                else:
                    row_masked = parts
                sample_rows.append(row_masked[:len(headers)])
        else:
            if not data_lines:
                raise GenomeFileParseError("The file contains no readable rows.")
            delim = _detect_delimiter_from_sample(data_lines)
            parsed_rows = [_split_delimited_line(ln, delim) for ln in data_lines[:15]]
            first = parsed_rows[0]
            if _is_header_row(first):
                headers = [c.strip() for c in first]
                sample_rows = parsed_rows[1:11]
            else:
                headers = [f"col_{i + 1}" for i in range(len(first))]
                sample_rows = parsed_rows[:10]
            if delim == "\t":
                if sum(1 for c in headers if _RSID_RE.fullmatch(c)) >= 2:
                    file_format_guess = "tsv_wide"
                elif len(headers) >= 4 and "rsid" in [h.lower() for h in headers]:
                    file_format_guess = "array_raw"
                else:
                    file_format_guess = "tsv_long"
            else:
                if sum(1 for c in headers if _RSID_RE.fullmatch(c)) >= 2:
                    file_format_guess = "csv_wide"
                else:
                    file_format_guess = "csv_long"

    col_shapes = []
    for idx, col_name in enumerate(headers):
        col_tokens = [_compute_cell_shape_token(r[idx] if idx < len(r) else "") for r in sample_rows]
        shape_tok = _aggregate_column_shape(col_tokens)
        col_shapes.append({"source_column": col_name, "shape_token": shape_tok})

    shapes_set = {c["shape_token"] for c in col_shapes}
    if "GT_NUM01" in shapes_set and file_format_guess == "vcf":
        notation = "vcf_numeric"
    elif "DOSAGE_012" in shapes_set:
        notation = "dosage_012"
    elif "GT_SLASH" in shapes_set:
        notation = "slash_bases"
    elif "GT_PIPE" in shapes_set:
        notation = "pipe_bases"
    elif "GT_CONCAT" in shapes_set:
        notation = "concatenated_bases"
    elif sum(1 for c in col_shapes if c["shape_token"] == "BASE") >= 2:
        notation = "allele1_allele2_columns"
    else:
        notation = "unknown"

    proposed_cols = []
    ambiguities = []
    for c in col_shapes:
        nm = c["source_column"].lower()
        tok = c["shape_token"]
        role = "unknown"
        conf = 0.55
        if file_format_guess in ("tsv_wide", "csv_wide") and _RSID_RE.fullmatch(nm):
            role = "variant_id"
            conf = 0.95
        elif nm in ("rsid", "rs_id", "snp", "snp_id", "marker", "marker_id", "variant_id", "variant", "id") or tok == "RSID":
            role = "variant_id"
            conf = 0.95
        elif nm in ("chrom", "chromosome", "chr"):
            role = "chromosome"
            conf = 0.95
        elif nm in ("pos", "position", "bp") or (tok == "INT" and "pos" in nm):
            role = "position"
            conf = 0.95
        elif nm == "ref":
            role = "ref"
            conf = 0.95
        elif nm == "alt":
            role = "alt"
            conf = 0.95
        elif nm == "filter":
            role = "filter"
            conf = 0.95
        elif nm == "qual":
            role = "quality"
            conf = 0.95
        elif nm in ("allele1", "allele_1", "a1"):
            role = "allele1"
            conf = 0.92
        elif nm in ("allele2", "allele_2", "a2"):
            role = "allele2"
            conf = 0.92
        elif nm in ("gene", "genes", "symbol"):
            role = "gene"
            conf = 0.92
        elif nm.startswith("sample_"):
            role = "genotype"
            conf = 0.95
        elif tok == "DOSAGE_012":
            role = "dosage"
            conf = 0.90
        elif tok in ("GT_CONCAT", "GT_SLASH", "GT_PIPE", "GT_NUM01") or any(k in nm for k in ("genotype", "gt", "call", "alleles", "result")):
            role = "genotype"
            conf = 0.90
        elif nm in ("info", "format"):
            role = "ignore"
            conf = 0.90
        if role == "unknown":
            ambiguities.append(f"Column '{c['source_column']}' ({tok}) role could not be determined automatically.")
        proposed_cols.append(
            {"source_column": c["source_column"], "role": role, "confidence": conf, "evidence": f"header='{c['source_column']}', shape={tok}"}
        )

    build_val = "GRCh37" if header_build == "37" else "GRCh38" if header_build == "38" else "unknown"
    if build_val == "unknown":
        ambiguities.append("No reference genome build (GRCh37 or GRCh38) declared in file headers.")
    dosage_counted = "alt" if notation == "dosage_012" else "not_applicable"
    if has_dot_filter:
        filter_sem = "dot_means_unknown_accept_with_warning"
    elif has_filter_col:
        filter_sem = "pass_only_explicit"
    else:
        filter_sem = "no_filter_column"

    requires_confirm = any(col["confidence"] < 0.7 or col["role"] == "unknown" for col in proposed_cols)
    return {
        "ext": ext,
        "vcf_meta_lines": vcf_meta_lines,
        "column_shapes": col_shapes,
        "deterministic_proposal": {
            "file_format": file_format_guess if file_format_guess in ("vcf", "tsv_wide", "tsv_long", "csv_wide", "csv_long", "array_raw", "excel") else "unknown",
            "genome_build": {
                "value": build_val,
                "evidence": next((ln for ln in vcf_meta_lines if "reference" in ln.lower() or "contig" in ln.lower()), "No build declaration in headers"),
                "confidence": 0.95 if build_val != "unknown" else 0.2,
            },
            "genotype_notation": notation,
            "dosage_counted_allele": dosage_counted,
            "strand": "plus" if file_format_guess == "vcf" else "unknown",
            "filter_semantics": filter_sem,
            "columns": proposed_cols,
            "ambiguities": ambiguities,
            "requires_human_confirmation": requires_confirm,
        },
    }
