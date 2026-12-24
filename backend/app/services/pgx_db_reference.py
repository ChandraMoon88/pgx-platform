"""Read-only PostgreSQL loader for externalized PGx reference datasets.

All reference datasets live in PostgreSQL (loaded via scripts/import_pgx_data.py
from PGX_DATA_DIR). Missing tables or empty required datasets raise explicit
RuntimeError exceptions — never silent fallbacks to hardcoded values or files.
"""

from __future__ import annotations

import os
import threading
from typing import Any, Optional

import psycopg2
from psycopg2.extras import RealDictCursor

from app.config import get_settings

_CACHE_LOCK = threading.Lock()
_CACHE: dict[str, Any] = {}


def _resolve_read_dsn() -> str:
    settings = get_settings()
    raw = (
        os.environ.get("PGX_REF_DATABASE_URL")
        or os.environ.get("DATABASE_URL_APP_SYNC")
        or settings.DATABASE_URL_APP_SYNC
        or os.environ.get("DATABASE_URL")
        or settings.DATABASE_URL
        or os.environ.get("DATABASE_URL_SYNC")
        or settings.DATABASE_URL_SYNC
    )
    if not raw:
        raise RuntimeError(
            "PGx reference database URL is not configured. Set DATABASE_URL or DATABASE_URL_APP_SYNC."
        )
    return (
        raw.replace("postgresql+asyncpg://", "postgresql://")
        .replace("postgresql+psycopg2://", "postgresql://")
        .replace("postgresql+psycopg://", "postgresql://")
    )


def _fetch_all(sql: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
    dsn = _resolve_read_dsn()
    try:
        conn = psycopg2.connect(dsn, connect_timeout=5)
    except Exception as exc:
        raise RuntimeError(
            f"Cannot connect to PostgreSQL to load PGx reference data: {type(exc).__name__}"
        ) from exc
    try:
        conn.autocommit = True
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SET default_transaction_read_only = on")
            if params:
                cur.execute(sql, params)
            else:
                cur.execute(sql)
            return [dict(r) for r in cur.fetchall()]
    except Exception as exc:
        raise RuntimeError(
            f"Failed to query PGx reference data from PostgreSQL: {type(exc).__name__}: {exc}"
        ) from exc
    finally:
        conn.close()


def _cached(key: str, loader):
    with _CACHE_LOCK:
        if key in _CACHE:
            return _CACHE[key]
    value = loader()
    with _CACHE_LOCK:
        _CACHE[key] = value
    return value


def clear_reference_cache() -> None:
    with _CACHE_LOCK:
        _CACHE.clear()


def _require_non_empty(rows: list[dict[str, Any]], table_name: str) -> list[dict[str, Any]]:
    if not rows:
        raise RuntimeError(
            f"Required PGx reference table '{table_name}' is empty. "
            "Run `PGX_DATA_DIR=... python backend/scripts/import_pgx_data.py`."
        )
    return rows


def load_gene_metadata() -> list[dict[str, Any]]:
    return _cached(
        "gene_metadata",
        lambda: _require_non_empty(
            _fetch_all(
                "SELECT symbol AS gene, panel_display_name AS display_name, phenotype_system, "
                "default_star, chrom, COALESCE(panel_drugs, '[]'::jsonb) AS drugs "
                "FROM public.master_genes "
                "WHERE panel_sort_order IS NOT NULL "
                "ORDER BY panel_sort_order, symbol"
            ),
            "master_genes (panel metadata)",
        ),
    )


def load_snp_definitions() -> list[dict[str, Any]]:
    return _cached(
        "snp_definitions",
        lambda: _require_non_empty(
            _fetch_all(
                "SELECT rsid, gene, star_allele, hgvs, chrom, ref_allele, alt_allele, "
                "alt_function, ref_function, ref_star, grch37_pos, grch38_pos, notes, "
                "strand, genome_builds, effect_allele, reference_is_effect_allele, "
                "dosage_counted_allele, activity_value "
                "FROM public.pgx_panel_snp_definitions ORDER BY sort_order, rsid"
            ),
            "pgx_panel_snp_definitions",
        ),
    )


def load_engine_guideline_rules() -> list[dict[str, Any]]:
    return _cached(
        "engine_guideline_rules",
        lambda: [
            r["payload"]
            for r in _require_non_empty(
                _fetch_all("SELECT payload FROM public.pgx_engine_guideline_rules ORDER BY id"),
                "pgx_engine_guideline_rules",
            )
        ],
    )


def load_phenotype_labels() -> dict[str, dict[int, str]]:
    def _load() -> dict[str, dict[int, str]]:
        rows = _require_non_empty(
            _fetch_all(
                "SELECT substring(lookup_domain FROM '^phenotype_label:(.*)$') AS label_group, "
                "lookup_key AS label_key, lookup_value AS label_text "
                "FROM public.pgx_reference_lookups "
                "WHERE lookup_domain LIKE %s",
                ("phenotype_label:%",),
            ),
            "pgx_reference_lookups (phenotype_label)",
        )
        out: dict[str, dict[int, str]] = {}
        for r in rows:
            k: Any = int(r["label_key"]) if str(r["label_key"]).isdigit() else r["label_key"]
            out.setdefault(r["label_group"], {})[k] = r["label_text"]
        return out

    return _cached("phenotype_labels", _load)


def load_drug_taxonomy() -> dict[str, tuple[str, str]]:
    return _cached(
        "drug_taxonomy",
        lambda: {
            r["drug"]: (r["specialty"], r["drug_class"])
            for r in _require_non_empty(
                _fetch_all(
                    "SELECT drug_name AS drug, taxonomy_specialty AS specialty, "
                    "taxonomy_drug_class AS drug_class "
                    "FROM public.pgx_drug_catalog WHERE in_taxonomy = true"
                ),
                "pgx_drug_catalog (taxonomy)",
            )
        },
    )


def load_phenoconversion_table() -> dict[str, dict[str, list[str]]]:
    return _cached(
        "phenoconversion_table",
        lambda: {
            r["gene"]: {
                "strong_inhibitors": list(r["strong_inhibitors"] or []),
                "moderate_inhibitors": list(r["moderate_inhibitors"] or []),
                "inducers": list(r["inducers"] or []),
            }
            for r in _require_non_empty(
                _fetch_all("SELECT gene, strong_inhibitors, moderate_inhibitors, inducers FROM public.pgx_phenoconversion_table"),
                "pgx_phenoconversion_table",
            )
        },
    )


def load_phenoconversion_text() -> dict[str, str]:
    return _cached(
        "phenoconversion_text",
        lambda: {
            r["role"]: r["effect_text"]
            for r in _require_non_empty(
                _fetch_all(
                    "SELECT lookup_key AS role, lookup_value AS effect_text "
                    "FROM public.pgx_reference_lookups "
                    "WHERE lookup_domain = 'phenoconversion_text'"
                ),
                "pgx_reference_lookups (phenoconversion_text)",
            )
        },
    )


def load_non_snv_hla_targets() -> tuple[dict[str, Any], ...]:
    def _load() -> tuple[dict[str, Any], ...]:
        rows = _require_non_empty(
            _fetch_all("SELECT payload FROM public.pgx_non_snv_hla_targets ORDER BY gene"),
            "pgx_non_snv_hla_targets",
        )
        out = []
        for r in rows:
            item = dict(r["payload"])
            if "drugs" in item and isinstance(item["drugs"], list):
                item["drugs"] = tuple(item["drugs"])
            out.append(item)
        return tuple(out)

    return _cached("non_snv_hla_targets", _load)


def load_hla_dependent_drugs() -> dict[str, tuple[str, ...]]:
    return _cached(
        "hla_dependent_drugs",
        lambda: {
            r["drug"]: tuple(r["hla_targets"] or [])
            for r in _require_non_empty(
                _fetch_all(
                    "SELECT drug_name AS drug, hla_targets "
                    "FROM public.pgx_drug_catalog "
                    "WHERE jsonb_array_length(hla_targets) > 0"
                ),
                "pgx_drug_catalog (hla_targets)",
            )
        },
    )


def load_drug_class_map() -> dict[str, str]:
    return _cached(
        "drug_class_map",
        lambda: {
            r["raw_label"]: r["canonical_label"]
            for r in _require_non_empty(
                _fetch_all(
                    "SELECT lookup_key AS raw_label, lookup_value AS canonical_label "
                    "FROM public.pgx_reference_lookups "
                    "WHERE lookup_domain = 'drug_class_map'"
                ),
                "pgx_reference_lookups (drug_class_map)",
            )
        },
    )


def load_panel_medicines() -> list[tuple[str, str, str, str]]:
    return _cached(
        "panel_medicines",
        lambda: [
            (r["drug_name"], r["specialty"], r["drug_class"], r["genes"])
            for r in _require_non_empty(
                _fetch_all(
                    "SELECT drug_name, panel_specialty AS specialty, "
                    "panel_drug_class AS drug_class, panel_genes AS genes "
                    "FROM public.pgx_drug_catalog "
                    "WHERE in_panel = true "
                    "ORDER BY panel_sort_order"
                ),
                "pgx_drug_catalog (panel)",
            )
        ],
    )


def load_specialties_order() -> list[str]:
    return _cached(
        "specialties_order",
        lambda: [
            r["specialty"]
            for r in _require_non_empty(
                _fetch_all("SELECT specialty FROM public.pgx_specialties_order ORDER BY sort_order"),
                "pgx_specialties_order",
            )
        ],
    )


def load_dosage_convention_config() -> dict[str, Any]:
    def _load() -> dict[str, Any]:
        rows = _require_non_empty(
            _fetch_all(
                "SELECT rsid, dosage_version AS version, dosage_genome_build AS genome_build, "
                "gene, chrom, dosage_position AS position, "
                "dosage_reference_allele AS reference_allele, "
                "dosage_alternate_allele AS alternate_allele, "
                "dosage_strand AS strand, dosage_counted_allele_label AS counted_allele, "
                "numeric_supported, source_convention_verified, dosage_meta AS meta "
                "FROM public.pgx_panel_snp_definitions "
                "WHERE dosage_version IS NOT NULL "
                "ORDER BY rsid"
            ),
            "pgx_panel_snp_definitions (dosage conventions)",
        )
        plaus_rows = _fetch_all(
            "SELECT rsid, gene, numeric_codes, severity, message FROM public.pgx_dosage_plausibility_checks ORDER BY id"
        )
        first = rows[0]
        cfg = dict(first.get("meta") or {})
        cfg["version"] = first["version"]
        cfg["genome_build"] = first["genome_build"]
        cfg["rsid_mappings"] = {
            r["rsid"]: {
                "gene": r["gene"],
                "genome_build": r["genome_build"],
                "chrom": r["chrom"],
                "position": r["position"],
                "reference_allele": r["reference_allele"],
                "alternate_allele": r["alternate_allele"],
                "strand": r["strand"],
                "counted_allele": r["counted_allele"],
                "numeric_supported": bool(r["numeric_supported"]),
                "source_convention_verified": bool(r["source_convention_verified"]),
            }
            for r in rows
        }
        cfg["plausibility_checks"] = [
            {
                "rsid": p["rsid"],
                "gene": p["gene"],
                "numeric_codes": list(p["numeric_codes"] or []),
                "severity": p["severity"],
                "message": p["message"],
            }
            for p in plaus_rows
        ]
        return cfg

    return _cached("dosage_convention_config", _load)


def load_cpic_snapshot_meta() -> dict[str, Any]:
    def _load() -> dict[str, Any]:
        rows = _require_non_empty(
            _fetch_all(
                "SELECT source, retrieved_at_utc, manifest_json, known_function_alleles_json, "
                "gene_phenotype_tables_json, license_attribution_json "
                "FROM public.pgx_cpic_snapshot_meta WHERE id = 1"
            ),
            "pgx_cpic_snapshot_meta",
        )
        return rows[0]

    return _cached("cpic_snapshot_meta", _load)


def load_cpic_alleles_by_gene() -> dict[str, set[str]]:
    def _load() -> dict[str, set[str]]:
        rows = _fetch_all("SELECT genesymbol, name FROM public.cpic_allele WHERE genesymbol IS NOT NULL AND name IS NOT NULL")
        out: dict[str, set[str]] = {}
        for r in rows:
            out.setdefault(str(r["genesymbol"]), set()).add(str(r["name"]).strip())
        return out

    return _cached("cpic_alleles_by_gene", _load)


def load_golden_reference_cases() -> list[dict[str, Any]]:
    return _cached(
        "golden_reference_cases",
        lambda: _require_non_empty(
            _fetch_all(
                "SELECT case_id, tsv_lines, medications, expected_genes, expected_drugs "
                "FROM public.pgx_golden_reference_cases ORDER BY case_id"
            ),
            "pgx_golden_reference_cases",
        ),
    )


def load_catalog_metadata(key: str) -> Any:
    def _load() -> Any:
        rows = _fetch_all("SELECT payload FROM public.pgx_catalog_metadata WHERE key = %s", (key,))
        if not rows:
            raise RuntimeError(
                f"Required PGx catalog metadata key '{key}' is missing from PostgreSQL. "
                "Run `PGX_DATA_DIR=... python backend/scripts/import_pgx_data.py`."
            )
        return rows[0]["payload"]

    return _cached(f"catalog_metadata:{key}", _load)


def load_reference_asset(asset_key: str) -> Optional[tuple[str, bytes]]:
    rows = _fetch_all(
        "SELECT content_type, content FROM public.pgx_reference_assets WHERE asset_key = %s",
        (asset_key,),
    )
    if not rows:
        return None
    raw = bytes(rows[0]["content"])
    return (str(rows[0]["content_type"]), raw)
