"""Idempotent synthetic seed script for CI smoke tests and fresh empty databases.

Creates ONLY clearly labeled synthetic placeholder records (no real patient data,
no real clinical drug/gene guidance, no PGX_DATA_DIR required). Refuses to run
against a database named `pgx_platform`.

Usage:
    DATABASE_URL_SYNC=postgresql://... SYNTH_CI_PASSWORD=... \\
        python backend/scripts/seed_synthetic_ci.py
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

import psycopg2

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.security import hash_password  # noqa: E402


def _normalize_dsn(raw: str) -> str:
    return (
        raw.replace("postgresql+asyncpg://", "postgresql://")
        .replace("postgresql+psycopg2://", "postgresql://")
        .replace("postgresql+psycopg://", "postgresql://")
    )


def _db_name_from_dsn(dsn: str) -> str:
    return (urlparse(dsn).path or "").lstrip("/").split("?")[0]


def seed(dsn: str, *, ci_email: str, ci_password: str, ci_org_id: str) -> None:
    db_name = _db_name_from_dsn(dsn)
    if db_name == "pgx_platform":
        raise RuntimeError(
            "REFUSED: seed_synthetic_ci.py must never run against 'pgx_platform'. "
            "Target a fresh empty CI/test database."
        )

    pwd_hash = hash_password(ci_password)
    conn = psycopg2.connect(dsn, connect_timeout=10)
    try:
        with conn:
            with conn.cursor() as cur:
                # 1. Synthetic organization, specialty, and CI login user
                cur.execute(
                    "INSERT INTO public.organizations (id, name, organization_type) "
                    "VALUES (%s, %s, 'clinic') ON CONFLICT (id) DO NOTHING",
                    (ci_org_id, "Synthetic CI Clinic"),
                )
                cur.execute(
                    "INSERT INTO public.master_specialties (id, name, sort_order) "
                    "VALUES ('cardiovascular', 'Synthetic Specialty (CI)', 1) "
                    "ON CONFLICT (id) DO NOTHING"
                )
                cur.execute(
                    """
                    INSERT INTO public.users (
                        user_type, email, password_hash, name, role, organization_id,
                        is_active, token_version, allowed_modules, analysis_limit, license_verified
                    ) VALUES (
                        'clinician', %s, %s, 'Synthetic CI User', 'admin', %s,
                        TRUE, 1, '["clinical_cds","gene_to_drug","drug_to_gene"]', 1000, TRUE
                    )
                    ON CONFLICT (email) DO NOTHING
                    """,
                    (ci_email.strip().lower(), pwd_hash, ci_org_id),
                )

                # 2. Minimal synthetic reference rows (strictly placeholder, non-clinical)
                cur.execute(
                    """
                    INSERT INTO public.pgx_gene_metadata
                        (gene, display_name, phenotype_system, default_star, chrom, drugs, sort_order)
                    VALUES
                        ('SYNTH_GENE', 'SYNTH_GENE (Synthetic CI Only)', 'metabolizer', '*1', '1', %s::jsonb, 1)
                    ON CONFLICT (gene) DO UPDATE SET
                        display_name = EXCLUDED.display_name,
                        sort_order = EXCLUDED.sort_order
                    """,
                    (json.dumps(["SYNTH_DRUG"]),),
                )
                cur.execute(
                    """
                    INSERT INTO public.pgx_panel_snp_definitions (
                        rsid, gene, star_allele, hgvs, chrom, ref_allele, alt_allele,
                        alt_function, ref_function, ref_star, grch37_pos, grch38_pos,
                        notes, strand, genome_builds, effect_allele, reference_is_effect_allele,
                        dosage_counted_allele, activity_value, sort_order
                    ) VALUES (
                        'rs9999001', 'SYNTH_GENE', '*2', 'c.100A>G (synthetic)', '1', 'A', 'G',
                        'no_function', 'normal_function', '*1', 100001, 100001,
                        'Synthetic CI marker only - NOT clinical data', 'coding',
                        '["GRCh37","GRCh38"]'::jsonb, 'G', '[]'::jsonb, 'alt', 0.0, 1
                    )
                    ON CONFLICT (rsid) DO NOTHING
                    """
                )
                synth_rule_payload = {
                    "gene": "SYNTH_GENE",
                    "tiers": [0, 1, 2],
                    "drug": "SYNTH_DRUG",
                    "evidence_level": "Informative",
                    "recommendation_type": "Informative",
                    "summary": "SYNTHETIC CI PLACEHOLDER — NOT FOR CLINICAL USE.",
                    "source": "SYNTHETIC-CI",
                    "recommendation_key": "INFORMATIONAL",
                    "approval_status": "approved",
                    "severity": "normal",
                }
                cur.execute(
                    """
                    INSERT INTO public.pgx_engine_guideline_rules (id, gene, drug, tiers, payload)
                    VALUES (1, 'SYNTH_GENE', 'SYNTH_DRUG', '[0,1,2]'::jsonb, %s::jsonb)
                    ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload
                    """,
                    (json.dumps(synth_rule_payload),),
                )

                for grp, k, txt in (
                    ("metabolizer", "0", "Poor Metabolizer"),
                    ("metabolizer", "1", "Intermediate Metabolizer"),
                    ("metabolizer", "2", "Normal Metabolizer"),
                    ("metabolizer", "3", "Rapid Metabolizer"),
                    ("metabolizer", "4", "Ultrarapid Metabolizer"),
                    ("function", "0", "Poor Function"),
                    ("function", "1", "Decreased Function"),
                    ("function", "2", "Normal Function"),
                    ("function", "3", "Increased Function"),
                ):
                    cur.execute(
                        "INSERT INTO public.pgx_phenotype_labels (label_group, label_key, label_text) "
                        "VALUES (%s, %s, %s) ON CONFLICT (label_group, label_key) DO NOTHING",
                        (grp, k, txt),
                    )

                cur.execute(
                    "INSERT INTO public.pgx_drug_taxonomy (drug, specialty, drug_class) "
                    "VALUES ('SYNTH_DRUG', 'Synthetic Specialty', 'Synthetic Class') "
                    "ON CONFLICT (drug) DO NOTHING"
                )
                cur.execute(
                    "INSERT INTO public.pgx_phenoconversion_table (gene, strong_inhibitors, moderate_inhibitors, inducers) "
                    "VALUES ('SYNTH_GENE', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb) "
                    "ON CONFLICT (gene) DO NOTHING"
                )
                for role, effect_text in (
                    ("strong_inhibitor", "Synthetic strong inhibitor placeholder"),
                    ("moderate_inhibitor", "Synthetic moderate inhibitor placeholder"),
                    ("inducer", "Synthetic inducer placeholder"),
                ):
                    cur.execute(
                        "INSERT INTO public.pgx_phenoconversion_text (role, effect_text) "
                        "VALUES (%s, %s) ON CONFLICT (role) DO NOTHING",
                        (role, effect_text),
                    )
                cur.execute(
                    "INSERT INTO public.pgx_non_snv_hla_targets (gene, payload) "
                    "VALUES ('SYNTH_HLA', %s::jsonb) ON CONFLICT (gene) DO NOTHING",
                    (json.dumps({"gene": "SYNTH_HLA", "drugs": ["SYNTH_DRUG"], "note": "Synthetic CI placeholder"}),),
                )
                cur.execute(
                    "INSERT INTO public.pgx_hla_dependent_drugs (drug, hla_targets) "
                    "VALUES ('SYNTH_DRUG', '[]'::jsonb) ON CONFLICT (drug) DO NOTHING"
                )
                cur.execute(
                    "INSERT INTO public.pgx_drug_class_map (raw_label, canonical_label) "
                    "VALUES ('Synthetic Class', 'Synthetic Class') ON CONFLICT (raw_label) DO NOTHING"
                )
                cur.execute(
                    "INSERT INTO public.pgx_panel_medicines (sort_order, drug_name, specialty, drug_class, genes) "
                    "VALUES (1, 'SYNTH_DRUG', 'Synthetic Specialty', 'Synthetic Class', 'SYNTH_GENE') "
                    "ON CONFLICT (sort_order) DO NOTHING"
                )
                cur.execute(
                    "INSERT INTO public.pgx_specialties_order (sort_order, specialty) "
                    "VALUES (1, 'Synthetic Specialty') ON CONFLICT (sort_order) DO NOTHING"
                )
                cur.execute(
                    """
                    INSERT INTO public.pgx_dosage_conventions (
                        rsid, version, genome_build, gene, chrom, position,
                        reference_allele, alternate_allele, strand, counted_allele,
                        numeric_supported, source_convention_verified, meta
                    ) VALUES (
                        'rs9999001', 'synthetic-ci-1', 'GRCh38', 'SYNTH_GENE', '1', 100001,
                        'A', 'G', 'forward', 'alt', TRUE, TRUE, %s::jsonb
                    ) ON CONFLICT (rsid) DO NOTHING
                    """,
                    (json.dumps({"synthetic": True}),),
                )
                cur.execute(
                    """
                    INSERT INTO public.pgx_cpic_snapshot_meta (
                        id, source, retrieved_at_utc, manifest_json,
                        known_function_alleles_json, gene_phenotype_tables_json, license_attribution_json
                    ) VALUES (
                        1, 'SYNTHETIC-CI-ONLY', '2026-01-01T00:00:00Z',
                        %s::jsonb, '{}'::jsonb, %s::jsonb, %s::jsonb
                    ) ON CONFLICT (id) DO NOTHING
                    """,
                    (
                        json.dumps({"snapshot_sha256": "0" * 64, "retrieved_at_utc": "2026-01-01T00:00:00Z", "review_status": "synthetic_ci"}),
                        json.dumps({
                            "SYNTH_GENE": {
                                "gene": "SYNTH_GENE",
                                "lookup_method": "ACTIVITY_SCORE",
                                "version": 0,
                                "rows": [],
                            }
                        }),
                        json.dumps({
                            "license": "Synthetic CI placeholder",
                            "attribution_footer_text": "Synthetic CI placeholder (not clinical data).",
                        }),
                    ),
                )
                cur.execute(
                    """
                    INSERT INTO public.pgx_golden_reference_cases
                        (case_id, tsv_lines, medications, expected_genes, expected_drugs)
                    VALUES (
                        'synth-ci-case-1',
                        '["ID,Genotype","rs9999001,AA"]'::jsonb,
                        '[]'::jsonb,
                        '{}'::jsonb,
                        '{}'::jsonb
                    ) ON CONFLICT (case_id) DO NOTHING
                    """
                )
                cur.execute(
                    "INSERT INTO public.gene_min_callable_set (gene, required_rsids, optional_rsids, approved, assessed_allowed) "
                    "VALUES ('SYNTH_GENE', ARRAY['rs9999001'], ARRAY[]::text[], TRUE, TRUE) "
                    "ON CONFLICT (gene) DO NOTHING"
                )
                for key, payload in (
                    ("medication_catalog", []),
                    ("clinical_indications", []),
                    ("translational_directory", []),
                    ("default_compound", {"name": "Synthetic Compound"}),
                ):
                    cur.execute(
                        "INSERT INTO public.pgx_catalog_metadata (key, payload) "
                        "VALUES (%s, %s::jsonb) ON CONFLICT (key) DO NOTHING",
                        (key, json.dumps(payload)),
                    )
        print(f"Seeded synthetic CI data into '{db_name}' (user={ci_email}, org={ci_org_id}).")
    finally:
        conn.close()


def main() -> int:
    raw = (
        os.environ.get("DATABASE_URL_SYNC")
        or os.environ.get("PGX_TEST_DB_URL")
        or ""
    ).strip()
    if not raw:
        raise RuntimeError("DATABASE_URL_SYNC is required to run seed_synthetic_ci.py.")
    ci_email = os.environ.get("SYNTH_CI_EMAIL", "synth-ci@example.invalid")
    ci_password = os.environ.get("SYNTH_CI_PASSWORD", "SynthCiOnlyPass!2026")
    ci_org_id = os.environ.get("SYNTH_CI_ORG_ID", "synth-ci-org")
    seed(_normalize_dsn(raw), ci_email=ci_email, ci_password=ci_password, ci_org_id=ci_org_id)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
