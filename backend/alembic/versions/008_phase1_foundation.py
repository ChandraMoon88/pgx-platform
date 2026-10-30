"""Add Phase 1 identity, tenancy, and audit-integrity foundations."""

from alembic import op


revision = "008"
down_revision = "007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS organizations (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            organization_type TEXT NOT NULL DEFAULT 'clinic',
            default_locale TEXT NOT NULL DEFAULT 'en',
            default_timezone TEXT NOT NULL DEFAULT 'UTC',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        INSERT INTO organizations (id, name)
        VALUES ('default', 'Default organization')
        ON CONFLICT (id) DO NOTHING;
        CREATE EXTENSION IF NOT EXISTS pgcrypto;

        ALTER TABLE users
            ADD COLUMN IF NOT EXISTS organization_id TEXT NOT NULL DEFAULT 'default',
            ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
            ADD COLUMN IF NOT EXISTS mfa_secret TEXT,
            ADD COLUMN IF NOT EXISTS mfa_enrolled_at TIMESTAMPTZ,
            ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
        ALTER TABLE patient_registrations
            ADD COLUMN IF NOT EXISTS organization_id TEXT NOT NULL DEFAULT 'default';
        ALTER TABLE clinical_patients
            ADD COLUMN IF NOT EXISTS organization_id TEXT NOT NULL DEFAULT 'default';

        CREATE INDEX IF NOT EXISTS idx_users_organization ON users (organization_id);
        CREATE INDEX IF NOT EXISTS idx_patient_registrations_organization
            ON patient_registrations (organization_id);
        CREATE INDEX IF NOT EXISTS idx_clinical_patients_organization
            ON clinical_patients (organization_id);

        ALTER TABLE clinical_audit_logs
            ADD COLUMN IF NOT EXISTS organization_id TEXT NOT NULL DEFAULT 'default',
            ADD COLUMN IF NOT EXISTS result TEXT NOT NULL DEFAULT 'success',
            ADD COLUMN IF NOT EXISTS record_id TEXT,
            ADD COLUMN IF NOT EXISTS previous_hash TEXT,
            ADD COLUMN IF NOT EXISTS entry_hash TEXT;
        CREATE INDEX IF NOT EXISTS idx_audit_logs_organization
            ON clinical_audit_logs (organization_id);

        CREATE OR REPLACE FUNCTION set_audit_entry_hash()
        RETURNS TRIGGER AS $$
        DECLARE
            prior_hash TEXT;
        BEGIN
            SELECT entry_hash INTO prior_hash
            FROM clinical_audit_logs
            WHERE organization_id = NEW.organization_id
            ORDER BY id DESC
            LIMIT 1;
            NEW.previous_hash := COALESCE(prior_hash, '');
            NEW.entry_hash := encode(digest(
                COALESCE(NEW.organization_id, '') || '|' ||
                COALESCE(NEW.patient_id, '') || '|' ||
                COALESCE(NEW.action, '') || '|' ||
                COALESCE(NEW.details, '') || '|' ||
                COALESCE(NEW.user_identity, '') || '|' ||
                COALESCE(NEW.ip_address, '') || '|' ||
                COALESCE(NEW.result, '') || '|' ||
                COALESCE(NEW.record_id, '') || '|' ||
                COALESCE(NEW.timestamp::TEXT, '') || '|' ||
                NEW.previous_hash,
                'sha256'
            ), 'hex');
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS clinical_audit_hash_trigger ON clinical_audit_logs;
        CREATE TRIGGER clinical_audit_hash_trigger
        BEFORE INSERT ON clinical_audit_logs
        FOR EACH ROW EXECUTE FUNCTION set_audit_entry_hash();
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DROP TRIGGER IF EXISTS clinical_audit_hash_trigger ON clinical_audit_logs;
        DROP FUNCTION IF EXISTS set_audit_entry_hash();
        ALTER TABLE clinical_audit_logs
            DROP COLUMN IF EXISTS entry_hash,
            DROP COLUMN IF EXISTS previous_hash,
            DROP COLUMN IF EXISTS record_id,
            DROP COLUMN IF EXISTS result,
            DROP COLUMN IF EXISTS organization_id;
        ALTER TABLE clinical_patients DROP COLUMN IF EXISTS organization_id;
        ALTER TABLE patient_registrations DROP COLUMN IF EXISTS organization_id;
        ALTER TABLE users
            DROP COLUMN IF EXISTS last_login_at,
            DROP COLUMN IF EXISTS mfa_enrolled_at,
            DROP COLUMN IF EXISTS mfa_secret,
            DROP COLUMN IF EXISTS mfa_enabled,
            DROP COLUMN IF EXISTS organization_id;
        DROP TABLE IF EXISTS organizations;
        """
    )
