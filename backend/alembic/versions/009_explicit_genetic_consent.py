"""Add explicit genetic-data consent fields for Phase 2."""

from alembic import op


revision = "009"
down_revision = "008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE clinical_patients
            ADD COLUMN IF NOT EXISTS consent_status TEXT NOT NULL DEFAULT 'Not recorded',
            ADD COLUMN IF NOT EXISTS consent_version TEXT,
            ADD COLUMN IF NOT EXISTS consent_obtained_at TIMESTAMPTZ,
            ADD COLUMN IF NOT EXISTS consent_obtained_by TEXT;
        """
    )
    op.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS uq_clinical_patients_org_mrn
        ON clinical_patients (organization_id, mrn)
        WHERE mrn IS NOT NULL AND mrn <> '';
        """
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_clinical_patients_org_mrn;")
    op.execute(
        """
        ALTER TABLE clinical_patients
            DROP COLUMN IF EXISTS consent_obtained_by,
            DROP COLUMN IF EXISTS consent_obtained_at,
            DROP COLUMN IF EXISTS consent_version,
            DROP COLUMN IF EXISTS consent_status;
        """
    )
