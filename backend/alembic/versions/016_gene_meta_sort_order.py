"""Add explicit sort_order column to pgx_gene_metadata to preserve GENE_META order.

Revision ID: 016
Revises: 015
"""

from alembic import op
import sqlalchemy as sa

revision = "016"
down_revision = "015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "pgx_gene_metadata",
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index(
        "ix_pgx_gene_metadata_sort_order",
        "pgx_gene_metadata",
        ["sort_order"],
    )


def downgrade() -> None:
    op.drop_index("ix_pgx_gene_metadata_sort_order", table_name="pgx_gene_metadata")
    op.drop_column("pgx_gene_metadata", "sort_order")
