"""Initial schema: products and pgx_annotations tables

Revision ID: 001
Revises:
Create Date: 2026-07-01

This migration creates the baseline schema that etl/init_db.sql also creates.
If you already ran etl/init_db.py, mark this migration
as already applied WITHOUT running it:

    alembic stamp 001

Then run only future migrations normally:

    alembic upgrade head
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # pg_trgm powers fuzzy search (% operator, similarity())
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")

    op.create_table(
        "products",
        sa.Column("id",                   sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("product_type",         sa.Text(), nullable=False),
        sa.Column("original_id",          sa.Text(), nullable=True),
        sa.Column("name",                 sa.Text(), nullable=True),
        sa.Column("brand",                sa.Text(), nullable=True),
        sa.Column("generic_name",         sa.Text(), nullable=True),
        sa.Column("mrp",                  sa.Text(), nullable=True),
        sa.Column("mrp_value",            sa.Numeric(), nullable=True),
        sa.Column("primary_use",          sa.Text(), nullable=True),
        sa.Column("side_effects",         sa.Text(), nullable=True),
        sa.Column("directions_for_use",   sa.Text(), nullable=True),
        sa.Column("prescription_required",sa.Text(), nullable=True),
        sa.Column("image_url",            sa.Text(), nullable=True),
        sa.Column("alpha_section",        sa.Text(), nullable=True),
        sa.Column("category",             sa.Text(), nullable=True),
        sa.Column("created_at",           sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at",           sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_products_type",        "products", ["product_type"])
    op.create_index("idx_products_alpha",       "products", ["alpha_section"])
    op.create_index("idx_products_category",    "products", ["category"])
    op.create_index("idx_products_original_id", "products", ["original_id"])
    op.execute("CREATE INDEX IF NOT EXISTS idx_products_name_trgm ON products USING GIN (name gin_trgm_ops)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_products_brand_trgm ON products USING GIN (brand gin_trgm_ops)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_products_generic_trgm ON products USING GIN (generic_name gin_trgm_ops)")

    op.create_table(
        "pgx_annotations",
        sa.Column("id",               sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("chemical_name",    sa.Text(), nullable=True),
        sa.Column("gene_symbols",     sa.Text(), nullable=True),
        sa.Column("pmid",             sa.Text(), nullable=True),
        sa.Column("variation_name",   sa.Text(), nullable=True),
        sa.Column("annotation_text",  sa.Text(), nullable=True),
        sa.Column("raw_data",         JSONB(), nullable=True),
        sa.Column("created_at",       sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("idx_pgx_chemical_name",      "pgx_annotations", ["chemical_name"])
    op.execute("CREATE INDEX IF NOT EXISTS idx_pgx_chemical_name_trgm ON pgx_annotations USING GIN (chemical_name gin_trgm_ops)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_pgx_raw_data ON pgx_annotations USING GIN (raw_data)")


def downgrade() -> None:
    op.drop_table("pgx_annotations")
    op.drop_table("products")
