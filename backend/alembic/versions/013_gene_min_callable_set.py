"""Create gene_min_callable_set table (Phase 3 minimum-callable sets).

Revision ID: 013
Revises: 012

NOTE: Created unrun by design. Do NOT run against PGX_PLATFORM without
explicit operator authorization. Rows are seeded only from the reviewed
proposal CSV (backend/data/gene_min_callable_set_proposed.csv) after
pharmacologist approval; approved_by stays NULL until then.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "013"
down_revision = "012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "gene_min_callable_set",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("gene", sa.Text(), nullable=False),
        sa.Column(
            "required_rsids",
            postgresql.ARRAY(sa.Text()),
            nullable=False,
            server_default="{}",
        ),
        sa.Column(
            "optional_rsids",
            postgresql.ARRAY(sa.Text()),
            nullable=False,
            server_default="{}",
        ),
        sa.Column("approved", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("approved_by", sa.Text(), nullable=True),
        sa.Column("assessed_allowed", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("gene", name="uq_gene_min_callable_set_gene"),
        # Empty required sets are rejected at the database level.
        # (cardinality, not array_length: array_length('{}') is NULL in PG
        # and a NULL CHECK result would pass.)
        sa.CheckConstraint(
            "cardinality(required_rsids) > 0",
            name="ck_gene_min_callable_set_required_nonempty",
        ),
    )


def downgrade() -> None:
    op.drop_table("gene_min_callable_set")
