"""
Parses a patient's raw genotype export and extracts calls for the SNPs in
our PGx panel (app.services.pgx_reference_data.SNP_PANEL).

Supports exactly the three formats described in the product spec:

  Format 1 - 23andMe-style TXT/TSV
      Columns: rsid, chromosome, position, genotype
      e.g.    rs548049170 <TAB> 1 <TAB> 69869 <TAB> TT
      May be preceded by '#' comment lines (which we skip).

  Format 2 - Numeric-coded CSV
      Columns: ID, Genotype
      ID looks like chr10-96521657:rs12248560-TC (chrom-pos:rsid[-alleles])
      Genotype is 0 (hom-ref) / 1 (het) / 2 (hom-alt)

  Format 3 - Plus/Minus allele CSV
      Columns: Name, <SampleID>.Plus.Minus.Alleles
      Name looks like 10:94781859 or 10:94781859_CYP2C19 (no rsID at all -
      matched purely by chromosome:position). Entries with a _CNV_GENENAME
      suffix are copy-number probes, not simple biallelic SNPs, and are
      skipped for star-allele purposes but counted separately for transparency.

Only rows that match a SNP in our built-in panel are kept; everything else
in the uploaded file is discarded immediately (never persisted) - we only
need pharmacogenomically relevant positions.
"""

import csv
import io
import re
from dataclasses import dataclass, field
from typing import Optional

from app.services.pgx_reference_data import SNP_PANEL, POSITION_INDEX

_VALID_CHROMS = {str(i) for i in range(1, 23)} | {"X", "Y", "MT", "M"}
_RSID_RE = re.compile(r"rs\d+", re.IGNORECASE)
_GENOTYPE_RE = re.compile(r"^[ACGTDI]{1,2}$", re.IGNORECASE)
_NOCALL_VALUES = {"--", "00", "NN", "..", "-", "N", ""}


@dataclass
class MatchedVariant:
    rsid: str                       # lowercase, canonical
    genotype: Optional[str]         # normalized 2-letter uppercase, or None if no-call/unparseable
    chrom: Optional[str] = None
    pos: Optional[int] = None
    matched_by: str = "rsid"        # "rsid" | "position"
    gene_hint: Optional[str] = None
    raw_field: str = ""


@dataclass
class ParseResult:
    format_id: int
    format_label: str
    total_data_rows: int
    matched_variants: list = field(default_factory=list)     # list[MatchedVariant], deduped by rsid
    cnv_rows_skipped: int = 0
    warnings: list = field(default_factory=list)
    sample_column: Optional[str] = None


class GenomeFileParseError(ValueError):
    pass


def _normalize_genotype(raw: str) -> Optional[str]:
    if raw is None:
        return None
    g = raw.strip().upper()
    if g in _NOCALL_VALUES:
        return None
    if _GENOTYPE_RE.match(g):
        return g
    return None


def _decode_bytes(raw: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return raw.decode(enc)
        except (UnicodeDecodeError, LookupError):
            continue
    return raw.decode("utf-8", errors="replace")


def _strip_comments_and_blank(lines: list) -> list:
    return [ln for ln in lines if ln.strip() and not ln.lstrip().startswith("#")]


_CHROM_TOKEN_RE = re.compile(r"^(?:[1-9]|1[0-9]|2[0-2]|X|Y|MT|M)$", re.IGNORECASE)


def _looks_like_format1_row(parts: list) -> bool:
    """Validates that a candidate Format-1 data row actually has the right
    shape (rsid, chromosome, position, genotype) rather than just 4+
    whitespace-separated tokens - guards against misdetecting plain text."""
    if len(parts) < 4:
        return False
    rsid, chrom, pos, genotype = parts[0], parts[1], parts[2], parts[3]
    if not (_RSID_RE.fullmatch(rsid) or re.fullmatch(r"i\d+", rsid, re.IGNORECASE)):
        return False
    if not _CHROM_TOKEN_RE.match(chrom):
        return False
    if not pos.isdigit():
        return False
    if not (_GENOTYPE_RE.match(genotype) or genotype in _NOCALL_VALUES):
        return False
    return True


def detect_format(text: str) -> int:
    """Returns 1, 2, or 3. Raises GenomeFileParseError if unrecognized."""
    raw_lines = text.splitlines()
    lines = _strip_comments_and_blank(raw_lines)
    if not lines:
        raise GenomeFileParseError("The file appears to be empty.")

    header = lines[0]

    # Format 1 is tab/whitespace separated, not comma separated.
    if "," not in header:
        first_data = header
        # Skip an optional literal header row for format 1.
        low = header.lower()
        if "rsid" in low and "chromosome" in low and "genotype" in low:
            first_data = lines[1] if len(lines) > 1 else ""
        parts = re.split(r"\t+", first_data.strip()) if "\t" in first_data else first_data.split()
        if len(parts) >= 4 and _looks_like_format1_row(parts):
            return 1
        raise GenomeFileParseError(
            "Could not recognize the file layout as Format 1 (rsid / chromosome / position / genotype)."
        )

    # Formats 2 & 3 are CSV.
    cols = [c.strip() for c in next(csv.reader([header]))]
    cols_lower = [c.lower() for c in cols]
    if len(cols) >= 2:
        if "id" in cols_lower[0] and "genotype" in cols_lower[-1]:
            return 2
        if cols_lower[0] == "name" and any(
            "plus" in c and "minus" in c and "allele" in c for c in cols_lower[1:]
        ):
            return 3

    # Fallback: sniff the shape of the first data row.
    data_lines = lines[1:] if len(lines) > 1 else []
    if data_lines:
        parts = next(csv.reader([data_lines[0]]))
        if len(parts) >= 2:
            last = parts[-1].strip()
            if re.match(r"^[012]$", last):
                return 2
            if _GENOTYPE_RE.match(last) or last in _NOCALL_VALUES:
                return 3

    raise GenomeFileParseError(
        "Could not auto-detect the file format. Expected one of: 23andMe-style TXT "
        "(rsid/chromosome/position/genotype), numeric-coded CSV (ID,Genotype), or "
        "Plus/Minus allele CSV (Name,<Sample>.Plus.Minus.Alleles)."
    )


def _parse_format_1(text: str) -> ParseResult:
    raw_lines = text.splitlines()
    lines = _strip_comments_and_blank(raw_lines)
    if lines and "rsid" in lines[0].lower() and "chromosome" in lines[0].lower():
        lines = lines[1:]

    matched = {}
    total = 0
    for ln in lines:
        parts = re.split(r"\t+", ln.strip()) if "\t" in ln else ln.split()
        if len(parts) < 4:
            continue
        total += 1
        rsid, chrom, pos_s, genotype = parts[0].strip(), parts[1].strip(), parts[2].strip(), parts[3].strip()
        rsid_l = rsid.lower()
        if rsid_l not in SNP_PANEL:
            continue
        norm_gt = _normalize_genotype(genotype)
        try:
            pos = int(pos_s)
        except ValueError:
            pos = None
        matched[rsid_l] = MatchedVariant(
            rsid=rsid_l, genotype=norm_gt, chrom=chrom, pos=pos,
            matched_by="rsid", raw_field=f"{rsid}\t{chrom}\t{pos_s}\t{genotype}",
        )

    return ParseResult(
        format_id=1, format_label="Format 1 - 23andMe-style TXT (rsid/chromosome/position/genotype)",
        total_data_rows=total, matched_variants=list(matched.values()),
    )


_ID_FIELD_RE = re.compile(
    r"chr(?P<chrom>\w+)-(?P<pos>\d+):(?P<rsid>rs\d+)(?:-(?P<alleles>[ACGT]{2}))?", re.IGNORECASE
)


def _parse_format_2(text: str) -> ParseResult:
    reader = csv.reader(io.StringIO(text))
    rows = [r for r in reader if any(c.strip() for c in r)]
    if not rows:
        raise GenomeFileParseError("The file appears to be empty.")
    header = [c.strip().lower() for c in rows[0]]
    data_rows = rows[1:] if ("id" in header[0] and "genotype" in header[-1]) else rows

    matched = {}
    total = 0
    warnings = []
    for row in data_rows:
        if len(row) < 2:
            continue
        total += 1
        id_field, genotype_code = row[0].strip(), row[1].strip()
        m = _ID_FIELD_RE.search(id_field)
        if not m:
            # Fall back to a bare rsID search anywhere in the ID field.
            bare = _RSID_RE.search(id_field)
            if not bare:
                continue
            rsid_l = bare.group(0).lower()
            chrom, pos, alleles = None, None, None
        else:
            rsid_l = m.group("rsid").lower()
            chrom = m.group("chrom")
            pos = int(m.group("pos"))
            alleles = m.group("alleles")

        if rsid_l not in SNP_PANEL:
            continue

        snp = SNP_PANEL[rsid_l]
        genotype = None
        if genotype_code in ("0", "1", "2"):
            ref, alt = snp.ref_allele, snp.alt_allele
            if alleles and len(alleles) == 2:
                # Alleles explicitly given in the ID (e.g. "-TC"): use them directly.
                ref_a, alt_a = alleles[0], alleles[1]
            else:
                ref_a, alt_a = ref, alt
            if genotype_code == "0":
                genotype = ref_a + ref_a
            elif genotype_code == "2":
                genotype = alt_a + alt_a
            else:  # "1"
                genotype = "".join(sorted(ref_a + alt_a))
        else:
            warnings.append(f"Row for {rsid_l}: unrecognized genotype code '{genotype_code}' (expected 0/1/2).")

        matched[rsid_l] = MatchedVariant(
            rsid=rsid_l, genotype=genotype, chrom=chrom, pos=pos,
            matched_by="rsid", raw_field=f"{id_field},{genotype_code}",
        )

    return ParseResult(
        format_id=2, format_label="Format 2 - Numeric-coded CSV (ID, Genotype)",
        total_data_rows=total, matched_variants=list(matched.values()), warnings=warnings,
    )


_NAME_FIELD_RE = re.compile(
    r"^(?P<chrom>\w+):(?P<pos>\d+)(?:_(?P<suffix>.+))?$"
)


def _parse_format_3(text: str) -> ParseResult:
    reader = csv.reader(io.StringIO(text))
    rows = [r for r in reader if any(c.strip() for c in r)]
    if not rows:
        raise GenomeFileParseError("The file appears to be empty.")
    header = rows[0]
    sample_col = header[1].strip() if len(header) > 1 else None
    data_rows = rows[1:]

    matched = {}
    total = 0
    cnv_skipped = 0
    for row in data_rows:
        if len(row) < 2:
            continue
        total += 1
        name_field, allele_field = row[0].strip(), row[1].strip()
        m = _NAME_FIELD_RE.match(name_field)
        if not m:
            continue
        suffix = m.group("suffix")
        if suffix and suffix.upper().startswith("CNV"):
            cnv_skipped += 1
            continue

        chrom = m.group("chrom")
        pos = int(m.group("pos"))
        gene_hint = suffix

        rsid_l = None
        for build in ("37", "38"):
            key = (build, chrom, pos)
            if key in POSITION_INDEX:
                rsid_l = POSITION_INDEX[key]
                break
        if not rsid_l:
            continue

        genotype = _normalize_genotype(allele_field)
        matched[rsid_l] = MatchedVariant(
            rsid=rsid_l, genotype=genotype, chrom=chrom, pos=pos,
            matched_by="position", gene_hint=gene_hint, raw_field=f"{name_field},{allele_field}",
        )

    return ParseResult(
        format_id=3, format_label="Format 3 - Plus/Minus allele CSV (Name, Sample.Plus.Minus.Alleles)",
        total_data_rows=total, matched_variants=list(matched.values()),
        cnv_rows_skipped=cnv_skipped, sample_column=sample_col,
    )


def parse_genome_file(raw_bytes: bytes, filename: str = "") -> ParseResult:
    text = _decode_bytes(raw_bytes)
    if not text.strip():
        raise GenomeFileParseError("The uploaded file is empty.")

    fmt = detect_format(text)
    if fmt == 1:
        return _parse_format_1(text)
    if fmt == 2:
        return _parse_format_2(text)
    return _parse_format_3(text)
