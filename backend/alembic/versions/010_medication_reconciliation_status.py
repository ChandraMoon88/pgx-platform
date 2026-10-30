"""Persist explicit medication reconciliation state on clinical cases."""

from alembic import op


revision = "010"
down_revision = "009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE clinical_patients
            ADD COLUMN IF NOT EXISTS medication_reconciliation_status TEXT NOT NULL DEFAULT 'not_recorded',
            ADD COLUMN IF NOT EXISTS medication_reconciled_at TIMESTAMPTZ,
            ADD COLUMN IF NOT EXISTS medication_reconciled_by TEXT;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE clinical_patients
            DROP COLUMN IF EXISTS medication_reconciled_by,
            DROP COLUMN IF EXISTS medication_reconciled_at,
            DROP COLUMN IF EXISTS medication_reconciliation_status;
        """
    )
