"""Add row_hash deduplication + file_uploads tracking table

Revision ID: 002
Revises: 001
Create Date: 2026-07-01

Changes:
  1. products.row_hash          TEXT -- SHA256 fingerprint of all field values
  2. pgx_annotations.row_hash  TEXT -- same
  3. file_uploads               TABLE -- tracks every file upload through its lifecycle

Why row_hash:
  Full-record deduplication: a new uploaded record is only skipped if EVERY
  field value matches an existing record, not just the ID. If any value
  differs (updated price, corrected spelling, new side effect) the record
  is inserted as a new row. This is intentional -- the catalog grows to
  include all variants, and the most recent upload wins for display.

  The hash is computed over all non-null, lowercased, trimmed field values
  so that whitespace differences and case differences don't create false
  "new records".
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision: str = "002"
down_revision: Union[str, None] = "001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ── 1. Add row_hash to products ───────────────────────────────────────
    op.add_column("products", sa.Column("row_hash", sa.Text(), nullable=True))
    op.create_index("idx_products_row_hash", "products", ["row_hash"], unique=True)

    # ── 2. Add row_hash to pgx_annotations ───────────────────────────────
    op.add_column("pgx_annotations", sa.Column("row_hash", sa.Text(), nullable=True))
    op.create_index("idx_pgx_row_hash", "pgx_annotations", ["row_hash"], unique=True)

    # ── 3. Create file_uploads tracking table ─────────────────────────────
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto")   # for gen_random_uuid()

    op.create_table(
        "file_uploads",
        # UUID primary key -- safe to expose in API responses (no sequential enumeration)
        sa.Column(
            "id",
            UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("filename",         sa.Text(), nullable=False),
        sa.Column("file_type",        sa.Text(), nullable=False),    # CSV|XLSX|JSON|TXT|PDF|DOCX
        sa.Column("detected_target",  sa.Text(), nullable=True),     # products|pgx_annotations|prescription
        sa.Column("detection_confidence", sa.Numeric(), nullable=True), # 0.0 – 1.0

        # Lifecycle: pending → previewed → committed | failed
        sa.Column("status", sa.Text(), nullable=False, server_default="pending"),

        sa.Column("total_rows",    sa.Integer(), nullable=True),
        sa.Column("inserted_rows", sa.Integer(), nullable=True),
        sa.Column("skipped_rows",  sa.Integer(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),

        # Stores the auto-detected column mapping: {source_col: target_col}
        sa.Column("column_mapping", JSONB(), nullable=True),

        # First 10 rows after mapping applied (shown in preview UI)
        sa.Column("preview_data", JSONB(), nullable=True),

        # Temp file path -- cleaned up after commit
        sa.Column("temp_file_path", sa.Text(), nullable=True),

        sa.Column("created_at",    sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("committed_at",  sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("idx_file_uploads_status",     "file_uploads", ["status"])
    op.create_index("idx_file_uploads_created_at", "file_uploads", ["created_at"])


def downgrade() -> None:
    op.drop_table("file_uploads")
    op.drop_index("idx_pgx_row_hash",      "pgx_annotations")
    op.drop_column("pgx_annotations", "row_hash")
    op.drop_index("idx_products_row_hash", "products")
    op.drop_column("products", "row_hash")
