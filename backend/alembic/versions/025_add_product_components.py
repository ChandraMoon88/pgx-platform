"""Add product_components table for multi-ingredient PGx product linking.

Revision ID: 025
Revises: 024
Create Date: 2026-12-25
"""

from alembic import op

revision = "025"
down_revision = "024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS product_components (
            product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            canonical_drug_id BIGINT NOT NULL REFERENCES canonical_drugs(id) ON DELETE CASCADE,
            matched_term TEXT NOT NULL,
            match_method TEXT NOT NULL DEFAULT 'generic_name_token',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (product_id, canonical_drug_id)
        );
        CREATE INDEX IF NOT EXISTS idx_product_components_canonical_drug
            ON product_components(canonical_drug_id);

        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                GRANT SELECT ON TABLE product_components TO pgx_app_user;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_worker') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE product_components TO pgx_worker;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_admin') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE product_components TO pgx_admin;
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS product_components;")
