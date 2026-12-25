"""Add dev-governance, locked badge tier, and sign-off tracking columns to master_pgx_rules.

Also creates pgx_assay_requirements for explicit deterministic NOT_TESTED_REQUIRES_ASSAY rows
so untested HLA, high-risk G6PD, and UGT1A1 repeat drugs are never passed as NULL/empty.

Revision ID: 026
Revises: 025
Create Date: 2026-12-25
"""

from alembic import op

revision = "026"
down_revision = "025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE master_pgx_rules
            ADD COLUMN IF NOT EXISTS dev_release_status TEXT,
            ADD COLUMN IF NOT EXISTS proposed_action TEXT,
            ADD COLUMN IF NOT EXISTS ai_report_display_mode TEXT,
            ADD COLUMN IF NOT EXISTS ai_recommended_decision TEXT,
            ADD COLUMN IF NOT EXISTS clinician_text TEXT,
            ADD COLUMN IF NOT EXISTS reviewer_decision TEXT,
            ADD COLUMN IF NOT EXISTS reviewer_signoff TEXT;

        DROP INDEX IF EXISTS uq_master_pgx_rules_scope;
        CREATE UNIQUE INDEX uq_master_pgx_rules_scope
            ON master_pgx_rules (
                COALESCE(release_id, (0)::bigint),
                lower(gene_symbol),
                lower(allele_or_phenotype),
                lower(drug_name),
                lower(COALESCE(recommendation_key, ''::text)),
                lower(COALESCE(population, ''::text)),
                COALESCE(cpic_recommendation_id, (0)::bigint)
            )
            WHERE (approval_status <> 'superseded'::text);

        CREATE INDEX IF NOT EXISTS idx_master_pgx_rules_dev_status
            ON master_pgx_rules(dev_release_status)
            WHERE dev_release_status IS NOT NULL;

        CREATE INDEX IF NOT EXISTS idx_master_pgx_rules_display_mode
            ON master_pgx_rules(ai_report_display_mode)
            WHERE ai_report_display_mode IS NOT NULL;

        CREATE TABLE IF NOT EXISTS pgx_assay_requirements (
            id BIGSERIAL PRIMARY KEY,
            drug_name TEXT NOT NULL,
            canonical_drug_id BIGINT REFERENCES canonical_drugs(id) ON DELETE SET NULL,
            required_genes TEXT NOT NULL,
            assay_category TEXT NOT NULL,
            status_badge TEXT NOT NULL DEFAULT 'NOT_TESTED_REQUIRES_ASSAY',
            clinician_text TEXT NOT NULL,
            guideline_source TEXT NOT NULL DEFAULT 'CPIC',
            is_high_risk BOOLEAN NOT NULL DEFAULT TRUE,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            release_id BIGINT REFERENCES knowledge_releases(id) ON DELETE RESTRICT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (drug_name, assay_category)
        );

        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                GRANT SELECT ON TABLE pgx_assay_requirements TO pgx_app_user;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_worker') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE pgx_assay_requirements TO pgx_worker;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_admin') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE pgx_assay_requirements TO pgx_admin;
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DROP TABLE IF EXISTS pgx_assay_requirements;
        DROP INDEX IF EXISTS idx_master_pgx_rules_display_mode;
        DROP INDEX IF EXISTS idx_master_pgx_rules_dev_status;
        ALTER TABLE master_pgx_rules
            DROP COLUMN IF EXISTS reviewer_signoff,
            DROP COLUMN IF EXISTS reviewer_decision,
            DROP COLUMN IF EXISTS clinician_text,
            DROP COLUMN IF EXISTS ai_recommended_decision,
            DROP COLUMN IF EXISTS ai_report_display_mode,
            DROP COLUMN IF EXISTS proposed_action,
            DROP COLUMN IF EXISTS dev_release_status;
        """
    )
