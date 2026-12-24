"""Database-backed CPIC/DPWG snapshot metadata & phenotype lookup tables.

All data is read from PostgreSQL (pgx_cpic_snapshot_meta and public.cpic_* tables).
Raises RuntimeError when required snapshot data has not been imported.
"""

from __future__ import annotations

import re as _re
from dataclasses import dataclass
from typing import Any, Optional

from app.services.pgx_db_reference import load_cpic_snapshot_meta

_STAR_TOKEN_RE = _re.compile(r"\*[0-9][A-Za-z0-9]*")
_RSID_REFVAR_RE = _re.compile(r"(rs\d+)\s+(?:reference|variant)\s*\(([ACGT])\)", _re.IGNORECASE)


@dataclass(frozen=True)
class GenePhenotypeTable:
    gene: str
    lookup_method: str
    source: str
    version: str
    retrieved_at_utc: str
    verified_by: str
    as_map: tuple[tuple[float, str, int], ...]
    pair_map: tuple[tuple[tuple[str, str], str, int], ...]


def normalize_cpic_allele_key(name: str) -> str:
    raw = str(name or "").strip()
    m = _RSID_REFVAR_RE.search(raw)
    if m:
        return f"{m.group(1).lower()}:{m.group(2).upper()}"
    star = _STAR_TOKEN_RE.search(raw)
    if star:
        return star.group(0).lower()
    return raw.lower()


def get_license_attribution() -> dict[str, Any]:
    return dict(load_cpic_snapshot_meta().get("license_attribution_json") or {})


def get_snapshot_provenance() -> dict[str, Any]:
    meta = load_cpic_snapshot_meta()
    manifest = dict(meta.get("manifest_json") or {})
    retrieved = str(meta.get("retrieved_at_utc") or manifest.get("retrieved_at_utc") or "")
    sha = str(manifest.get("snapshot_sha256") or "")
    return {
        "snapshot_file": "postgresql://public.pgx_cpic_snapshot_meta",
        "snapshot_sha256": sha,
        "reviewed_snapshot_sha256": manifest.get("reviewed_snapshot_sha256") or sha,
        "reviewed_by": manifest.get("reviewed_by") or "unverified",
        "review_status": manifest.get("review_status") or "unverified",
        "retrieved_at_utc": retrieved,
        "api_versions": manifest.get("api_versions") or {},
        "license_and_attribution": dict(meta.get("license_attribution_json") or {}),
        "attribution_footer_text": (
            f"Knowledge Sources: CPIC API (CC0 1.0) & ClinPGx/PharmGKB/DPWG (CC BY-SA 4.0, "
            f"creativecommons.org/licenses/by-sa/4.0/) | Snapshot Retrieved: {retrieved[:10] if retrieved else 'unknown'} UTC"
        ),
    }


def load_pinned_cpic_snapshot() -> dict[str, Any]:
    meta = load_cpic_snapshot_meta()
    return {
        "source": meta.get("source"),
        "retrieved_at_utc": meta.get("retrieved_at_utc"),
        "manifest": meta.get("manifest_json") or {},
        "known_function_alleles": meta.get("known_function_alleles_json") or {},
        "gene_phenotype_tables": meta.get("gene_phenotype_tables_json") or {},
    }


def get_cpic_known_function_allele_keys() -> dict[str, frozenset[str]]:
    raw = load_cpic_snapshot_meta().get("known_function_alleles_json") or {}
    return {gene: frozenset(keys) for gene, keys in raw.items()}


def get_per_gene_phenotype_tables() -> dict[str, GenePhenotypeTable]:
    raw = load_cpic_snapshot_meta().get("gene_phenotype_tables_json") or {}
    out: dict[str, GenePhenotypeTable] = {}
    for gene, item in raw.items():
        as_map = tuple((float(a), str(b), int(c)) for a, b, c in (item.get("as_map") or []))
        pair_map = tuple(
            ((str(pair[0]), str(pair[1])), str(res), int(tier))
            for pair, res, tier in (item.get("pair_map") or [])
        )
        out[gene] = GenePhenotypeTable(
            gene=str(item.get("gene") or gene),
            lookup_method=str(item.get("lookup_method") or ""),
            source=str(item.get("source") or ""),
            version=str(item.get("version") or ""),
            retrieved_at_utc=str(item.get("retrieved_at_utc") or ""),
            verified_by=str(item.get("verified_by") or ""),
            as_map=as_map,
            pair_map=pair_map,
        )
    return out


def _normalize_func_name(func_name: str) -> str:
    raw = " ".join(str(func_name or "").strip().lower().replace("_", " ").split())
    mapping = {
        "normal function": "normal function",
        "normal": "normal function",
        "no function": "no function",
        "no": "no function",
        "decreased function": "decreased function",
        "decreased": "decreased function",
        "increased function": "increased function",
        "increased": "increased function",
        "uncertain function": "uncertain function",
        "unknown function": "unknown function",
    }
    return mapping.get(raw, raw)


def lookup_gene_tier_from_snapshot(
    gene: str,
    *,
    activity_score: Optional[float] = None,
    fn_pair: Optional[tuple[str, str]] = None,
) -> Optional[tuple[int, str]]:
    tables = get_per_gene_phenotype_tables()
    tbl = tables.get(gene)
    if tbl is None:
        return None
    if tbl.lookup_method == "ACTIVITY_SCORE" and activity_score is not None:
        rounded = round(float(activity_score), 4)
        for val, label, tier in tbl.as_map:
            if abs(val - rounded) < 1e-6:
                return tier, label
        if rounded > 2.25 and gene == "CYP2D6":
            for val, label, tier in tbl.as_map:
                if val >= 2.5:
                    return tier, label
    if fn_pair is not None and tbl.pair_map:
        norm = tuple(sorted((_normalize_func_name(fn_pair[0]), _normalize_func_name(fn_pair[1]))))
        for pair, label, tier in tbl.pair_map:
            if pair == norm:
                return tier, label
    return None


def __getattr__(name: str):
    if name == "LICENSE_ATTRIBUTION":
        return get_license_attribution()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
