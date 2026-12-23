"""Reconcile legacy 001-010 column constraints and types with normalized live schema.

Revision ID: 018
Revises: 017

When `alembic upgrade head` runs on an empty database, migrations 001-010
create pre-normalization tables before 011 applies `011_base_schema.sql`.
This idempotent migration aligns remaining legacy constraint/type differences
without dropping any columns or rows, making it a safe no-op on already-
normalized live databases while ensuring empty-DB bootstraps behave identically.
"""

from alembic import op

revision = "018"
down_revision = "017"
branch_labels = None
depends_on = None


def _drop_not_null_if_exists(table: str, column: str) -> None:
    op.execute(
        f"""
        DO $$ BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = '{table}'
                  AND column_name = '{column}'
                  AND is_nullable = 'NO'
            ) THEN
                ALTER TABLE public.{table} ALTER COLUMN {column} DROP NOT NULL;
            END IF;
        END $$
        """
    )


def upgrade() -> None:
    # Legacy pre-normalization columns kept nullable so normalized inserts succeed
    for table, column in (
        ("clinical_patients", "age"),
        ("clinical_cds_evaluations", "patient_id"),
        ("master_pgx_rules", "rule_class"),
        ("master_pgx_rules", "severity"),
    ):
        _drop_not_null_if_exists(table, column)

    # Align selected_test_ids type from legacy TEXT to JSONB
    op.execute(
        """
        DO $$ BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = 'clinical_protocol_selections'
                  AND column_name = 'selected_test_ids'
                  AND data_type = 'text'
            ) THEN
                ALTER TABLE public.clinical_protocol_selections
                    ALTER COLUMN selected_test_ids TYPE jsonb
                    USING CASE
                        WHEN selected_test_ids IS NULL OR btrim(selected_test_ids) = '' THEN '[]'::jsonb
                        ELSE selected_test_ids::jsonb
                    END;
                ALTER TABLE public.clinical_protocol_selections
                    ALTER COLUMN selected_test_ids SET DEFAULT '[]'::jsonb;
            END IF;
        END $$
        """
    )

    # Align organization_id / created_at / updated_at / key NOT NULLs where live schema enforces them
    # (only applied when table has no NULL values in the column so existing data is never broken)
    not_null_targets = (
        ("cds_hooks_log", "created_at"),
        ("cds_hooks_log", "organization_id"),
        ("clinical_audit_logs", "timestamp"),
        ("clinical_cds_evaluations", "created_at"),
        ("clinical_cds_evaluations", "organization_id"),
        ("clinical_consult_reports", "created_at"),
        ("clinical_consult_reports", "organization_id"),
        ("clinical_lab_results", "created_at"),
        ("clinical_lab_results", "organization_id"),
        ("clinical_lab_results", "updated_at"),
        ("clinical_medication_list", "created_at"),
        ("clinical_medication_list", "organization_id"),
        ("clinical_patients", "created_at"),
        ("clinical_patients", "updated_at"),
        ("clinical_protocol_selections", "created_at"),
        ("clinical_protocol_selections", "organization_id"),
        ("clinical_protocol_selections", "selected_test_ids"),
        ("clinical_protocol_selections", "updated_at"),
        ("dataset_manifest", "loaded_at"),
        ("file_uploads", "created_at"),
        ("file_uploads", "organization_id"),
        ("master_alleles", "created_at"),
        ("master_alleles", "release_id"),
        ("master_diagnostic_tests", "created_at"),
        ("master_diagnostic_tests", "release_id"),
        ("master_diagnostic_tests", "sort_order"),
        ("master_drug_interactions", "created_at"),
        ("master_genes", "created_at"),
        ("master_pgx_rules", "canonical_drug_id"),
        ("master_pgx_rules", "created_at"),
        ("master_pgx_rules", "release_id"),
        ("master_pgx_rules", "source_authority"),
        ("master_phenoconversion_rules", "created_at"),
        ("master_specialties", "created_at"),
        ("master_specialties", "sort_order"),
        ("patient_registrations", "created_at"),
        ("pgx_annotations", "chemical_name"),
        ("pgx_annotations", "created_at"),
        ("pgx_annotations", "release_id"),
        ("pgx_annotations", "row_hash"),
        ("products", "created_at"),
        ("products", "name"),
        ("products", "row_hash"),
        ("products", "updated_at"),
        ("users", "created_at"),
    )
    for table, column in not_null_targets:
        op.execute(
            f"""
            DO $$ DECLARE has_null boolean; BEGIN
                IF EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public'
                      AND table_name = '{table}'
                      AND column_name = '{column}'
                      AND is_nullable = 'YES'
                ) THEN
                    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.{table} WHERE {column} IS NULL)' INTO has_null;
                    IF NOT has_null THEN
                        ALTER TABLE public.{table} ALTER COLUMN {column} SET NOT NULL;
                    END IF;
                END IF;
            END $$
            """
        )


def downgrade() -> None:
    # Safe no-op: dropping NOT NULL / changing jsonb back would lose parity with the normalized schema.
    pass
