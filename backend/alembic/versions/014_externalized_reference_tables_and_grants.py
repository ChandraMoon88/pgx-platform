"""Create externalized reference tables, tenant RLS enforcement, and pgx_app_user grants.

Revision ID: 014
Revises: 013

Moves all remaining reference datasets (SNP panel, gene metadata, engine guideline
rules, dosage conventions, CPIC snapshot metadata, panel medicines, golden cases,
frontend catalog metadata, and binary report reference assets) into PostgreSQL.

Role/password handling:
- Ensures pgx_app_user exists with NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS.
- Password is read ONLY from PGX_APP_USER_PASSWORD env var when creating the role;
  never hardcoded in migrations.
- Grants SELECT on cpic.* and all public reference tables to pgx_app_user.
"""

import os
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "014"
down_revision = "013"
branch_labels = None
depends_on = None

_REF_TABLES = (
    "pgx_gene_metadata",
    "pgx_panel_snp_definitions",
    "pgx_engine_guideline_rules",
    "pgx_phenotype_labels",
    "pgx_drug_taxonomy",
    "pgx_phenoconversion_table",
    "pgx_phenoconversion_text",
    "pgx_non_snv_hla_targets",
    "pgx_hla_dependent_drugs",
    "pgx_drug_class_map",
    "pgx_panel_medicines",
    "pgx_specialties_order",
    "pgx_dosage_conventions",
    "pgx_dosage_plausibility_checks",
    "pgx_cpic_snapshot_meta",
    "pgx_golden_reference_cases",
    "pgx_catalog_metadata",
    "pgx_reference_assets",
    "gene_min_callable_set",
)


def upgrade() -> None:
    op.create_table(
        "pgx_gene_metadata",
        sa.Column("gene", sa.Text(), primary_key=True),
        sa.Column("display_name", sa.Text(), nullable=False),
        sa.Column("phenotype_system", sa.Text(), nullable=False),
        sa.Column("default_star", sa.Text(), nullable=False),
        sa.Column("chrom", sa.Text(), nullable=False),
        sa.Column("drugs", postgresql.JSONB(), nullable=False, server_default="[]"),
    )

    op.create_table(
        "pgx_panel_snp_definitions",
        sa.Column("rsid", sa.Text(), primary_key=True),
        sa.Column("gene", sa.Text(), nullable=False),
        sa.Column("star_allele", sa.Text(), nullable=False),
        sa.Column("hgvs", sa.Text(), nullable=False),
        sa.Column("chrom", sa.Text(), nullable=False),
        sa.Column("ref_allele", sa.Text(), nullable=False),
        sa.Column("alt_allele", sa.Text(), nullable=False),
        sa.Column("alt_function", sa.Text(), nullable=False),
        sa.Column("ref_function", sa.Text(), nullable=False, server_default="normal_function"),
        sa.Column("ref_star", sa.Text(), nullable=False, server_default="*1"),
        sa.Column("grch37_pos", sa.BigInteger(), nullable=True),
        sa.Column("grch38_pos", sa.BigInteger(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("strand", sa.Text(), nullable=False, server_default="coding"),
        sa.Column("genome_builds", postgresql.JSONB(), nullable=False, server_default='["GRCh37","GRCh38"]'),
        sa.Column("effect_allele", sa.Text(), nullable=False, server_default=""),
        sa.Column("reference_is_effect_allele", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("dosage_counted_allele", sa.Text(), nullable=False, server_default="alt"),
        sa.Column("activity_value", sa.Float(), nullable=True),
    )
    op.create_index("ix_pgx_panel_snp_definitions_gene", "pgx_panel_snp_definitions", ["gene"])

    op.create_table(
        "pgx_engine_guideline_rules",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("gene", sa.Text(), nullable=False),
        sa.Column("drug", sa.Text(), nullable=False),
        sa.Column("tiers", postgresql.JSONB(), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
    )
    op.create_index("ix_pgx_engine_guideline_rules_gene_drug", "pgx_engine_guideline_rules", ["gene", "drug"])

    op.create_table(
        "pgx_phenotype_labels",
        sa.Column("label_group", sa.Text(), primary_key=True),
        sa.Column("label_key", sa.Text(), primary_key=True),
        sa.Column("label_text", sa.Text(), nullable=False),
    )

    op.create_table(
        "pgx_drug_taxonomy",
        sa.Column("drug", sa.Text(), primary_key=True),
        sa.Column("specialty", sa.Text(), nullable=False),
        sa.Column("drug_class", sa.Text(), nullable=False),
    )

    op.create_table(
        "pgx_phenoconversion_table",
        sa.Column("gene", sa.Text(), primary_key=True),
        sa.Column("strong_inhibitors", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("moderate_inhibitors", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("inducers", postgresql.JSONB(), nullable=False, server_default="[]"),
    )

    op.create_table(
        "pgx_phenoconversion_text",
        sa.Column("role", sa.Text(), primary_key=True),
        sa.Column("effect_text", sa.Text(), nullable=False),
    )

    op.create_table(
        "pgx_non_snv_hla_targets",
        sa.Column("gene", sa.Text(), primary_key=True),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
    )

    op.create_table(
        "pgx_hla_dependent_drugs",
        sa.Column("drug", sa.Text(), primary_key=True),
        sa.Column("hla_targets", postgresql.JSONB(), nullable=False),
    )

    op.create_table(
        "pgx_drug_class_map",
        sa.Column("raw_label", sa.Text(), primary_key=True),
        sa.Column("canonical_label", sa.Text(), nullable=False),
    )

    op.create_table(
        "pgx_panel_medicines",
        sa.Column("sort_order", sa.Integer(), primary_key=True),
        sa.Column("drug_name", sa.Text(), nullable=False),
        sa.Column("specialty", sa.Text(), nullable=False),
        sa.Column("drug_class", sa.Text(), nullable=False),
        sa.Column("genes", sa.Text(), nullable=False),
        sa.UniqueConstraint("drug_name", name="uq_pgx_panel_medicines_drug_name"),
    )

    op.create_table(
        "pgx_specialties_order",
        sa.Column("sort_order", sa.Integer(), primary_key=True),
        sa.Column("specialty", sa.Text(), nullable=False),
        sa.UniqueConstraint("specialty", name="uq_pgx_specialties_order_specialty"),
    )

    op.create_table(
        "pgx_dosage_conventions",
        sa.Column("rsid", sa.Text(), primary_key=True),
        sa.Column("version", sa.Text(), nullable=False),
        sa.Column("genome_build", sa.Text(), nullable=False),
        sa.Column("gene", sa.Text(), nullable=False),
        sa.Column("chrom", sa.Text(), nullable=False),
        sa.Column("position", sa.BigInteger(), nullable=True),
        sa.Column("reference_allele", sa.Text(), nullable=False),
        sa.Column("alternate_allele", sa.Text(), nullable=False),
        sa.Column("strand", sa.Text(), nullable=False),
        sa.Column("counted_allele", sa.Text(), nullable=False),
        sa.Column("numeric_supported", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("source_convention_verified", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("meta", postgresql.JSONB(), nullable=False, server_default="{}"),
    )

    op.create_table(
        "pgx_dosage_plausibility_checks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("rsid", sa.Text(), nullable=False),
        sa.Column("gene", sa.Text(), nullable=False),
        sa.Column("numeric_codes", postgresql.JSONB(), nullable=False),
        sa.Column("severity", sa.Text(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
    )

    op.create_table(
        "pgx_cpic_snapshot_meta",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("source", sa.Text(), nullable=True),
        sa.Column("retrieved_at_utc", sa.Text(), nullable=True),
        sa.Column("manifest_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("known_function_alleles_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("gene_phenotype_tables_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("license_attribution_json", postgresql.JSONB(), nullable=False, server_default="{}"),
    )

    op.create_table(
        "pgx_golden_reference_cases",
        sa.Column("case_id", sa.Text(), primary_key=True),
        sa.Column("tsv_lines", postgresql.JSONB(), nullable=False),
        sa.Column("medications", postgresql.JSONB(), nullable=False),
        sa.Column("expected_genes", postgresql.JSONB(), nullable=False),
        sa.Column("expected_drugs", postgresql.JSONB(), nullable=False),
    )

    op.create_table(
        "pgx_catalog_metadata",
        sa.Column("key", sa.Text(), primary_key=True),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
    )

    op.create_table(
        "pgx_reference_assets",
        sa.Column("asset_key", sa.Text(), primary_key=True),
        sa.Column("content_type", sa.Text(), nullable=False),
        sa.Column("sha256", sa.Text(), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
    )

    # Ensure pgx_app_user exists (NOSUPERUSER, NOBYPASSRLS) with password from env secret only.
    app_pwd = (os.environ.get("PGX_APP_USER_PASSWORD") or "").strip()
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                CREATE ROLE pgx_app_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
            END IF;
        END
        $$;
        """
    )
    if app_pwd:
        # Parameterized-safe single-quote escaping without ever logging the password
        escaped = app_pwd.replace("'", "''")
        op.execute(f"ALTER ROLE pgx_app_user WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '{escaped}'")

    # Least-privilege SELECT grants on cpic schema and new public reference tables.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'cpic') THEN
                GRANT USAGE ON SCHEMA cpic TO pgx_app_user;
                GRANT SELECT ON ALL TABLES IN SCHEMA cpic TO pgx_app_user;
                ALTER DEFAULT PRIVILEGES IN SCHEMA cpic GRANT SELECT ON TABLES TO pgx_app_user;
            END IF;
            GRANT USAGE ON SCHEMA public TO pgx_app_user;
        END
        $$;
        """
    )
    for tbl in _REF_TABLES:
        op.execute(f"GRANT SELECT ON TABLE public.{tbl} TO pgx_app_user")

    # Ensure tenant RLS is enabled and FORCED on every public table carrying organization_id.
    op.execute(
        """
        DO $$
        DECLARE r record;
        BEGIN
            FOR r IN
                SELECT c.table_name
                FROM information_schema.columns c
                JOIN information_schema.tables t
                  ON t.table_schema = c.table_schema AND t.table_name = c.table_name
                WHERE c.table_schema = 'public'
                  AND c.column_name = 'organization_id'
                  AND t.table_type = 'BASE TABLE'
            LOOP
                EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.table_name);
                EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', r.table_name);
                IF NOT EXISTS (
                    SELECT 1 FROM pg_policies
                    WHERE schemaname = 'public' AND tablename = r.table_name
                ) THEN
                    EXECUTE format(
                        'CREATE POLICY %I ON public.%I USING (organization_id = current_setting(''app.current_org_id'', true)) '
                        'WITH CHECK (organization_id = current_setting(''app.current_org_id'', true))',
                        'p_tenant_isolation_' || r.table_name,
                        r.table_name
                    );
                END IF;
            END LOOP;
        END
        $$;
        """
    )


def downgrade() -> None:
    for tbl in (
        "pgx_reference_assets",
        "pgx_catalog_metadata",
        "pgx_golden_reference_cases",
        "pgx_cpic_snapshot_meta",
        "pgx_dosage_plausibility_checks",
        "pgx_dosage_conventions",
        "pgx_specialties_order",
        "pgx_panel_medicines",
        "pgx_drug_class_map",
        "pgx_hla_dependent_drugs",
        "pgx_non_snv_hla_targets",
        "pgx_phenoconversion_text",
        "pgx_phenoconversion_table",
        "pgx_drug_taxonomy",
        "pgx_phenotype_labels",
        "pgx_engine_guideline_rules",
        "pgx_panel_snp_definitions",
        "pgx_gene_metadata",
    ):
        op.drop_table(tbl)
