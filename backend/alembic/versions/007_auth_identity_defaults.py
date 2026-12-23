from alembic import op


revision = "007"
down_revision = "006"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.users') IS NOT NULL
               AND (SELECT column_default FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'users'
                      AND column_name = 'id') IS NULL THEN
                CREATE SEQUENCE IF NOT EXISTS users_id_seq;
                PERFORM setval(
                    'users_id_seq',
                    GREATEST(COALESCE((SELECT MAX(id) FROM users), 0) + 1, 1),
                    false
                );
                ALTER SEQUENCE users_id_seq OWNED BY users.id;
                ALTER TABLE users ALTER COLUMN id SET DEFAULT nextval('users_id_seq');
            END IF;

            IF to_regclass('public.patient_registrations') IS NOT NULL
               AND (SELECT column_default FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'patient_registrations'
                      AND column_name = 'id') IS NULL THEN
                CREATE SEQUENCE IF NOT EXISTS patient_registrations_id_seq;
                PERFORM setval(
                    'patient_registrations_id_seq',
                    GREATEST(COALESCE((SELECT MAX(id) FROM patient_registrations), 0) + 1, 1),
                    false
                );
                ALTER SEQUENCE patient_registrations_id_seq OWNED BY patient_registrations.id;
                ALTER TABLE patient_registrations
                    ALTER COLUMN id SET DEFAULT nextval('patient_registrations_id_seq');
            END IF;
        END $$;
        """
    )


def downgrade():
    op.execute("ALTER TABLE users ALTER COLUMN id DROP DEFAULT")
    op.execute("ALTER TABLE patient_registrations ALTER COLUMN id DROP DEFAULT")
