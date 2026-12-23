"""Add explicit sort_order column to pgx_panel_snp_definitions to preserve panel rsID order.

Revision ID: 015
Revises: 014
"""

from alembic import op
import sqlalchemy as sa

revision = "015"
down_revision = "014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "pgx_panel_snp_definitions",
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index(
        "ix_pgx_panel_snp_definitions_sort_order",
        "pgx_panel_snp_definitions",
        ["sort_order"],
    )


def downgrade() -> None:
    op.drop_index("ix_pgx_panel_snp_definitions_sort_order", table_name="pgx_panel_snp_definitions")
    op.drop_column("pgx_panel_snp_definitions", "sort_order")
