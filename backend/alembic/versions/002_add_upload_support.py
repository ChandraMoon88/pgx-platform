from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision: str = "002"
down_revision: Union[str, None] = "001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("products", sa.Column("row_hash", sa.Text(), nullable=True))
    op.create_index("idx_products_row_hash", "products", ["row_hash"], unique=True)

    op.add_column("pgx_annotations", sa.Column("row_hash", sa.Text(), nullable=True))
    op.create_index("idx_pgx_row_hash", "pgx_annotations", ["row_hash"], unique=True)

    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto")

    op.create_table(
        "file_uploads",
        sa.Column(
            "id",
            UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("filename",         sa.Text(), nullable=False),
        sa.Column("file_type",        sa.Text(), nullable=False),
        sa.Column("detected_target",  sa.Text(), nullable=True),
        sa.Column("detection_confidence", sa.Numeric(), nullable=True),

        sa.Column("status", sa.Text(), nullable=False, server_default="pending"),

        sa.Column("total_rows",    sa.Integer(), nullable=True),
        sa.Column("inserted_rows", sa.Integer(), nullable=True),
        sa.Column("skipped_rows",  sa.Integer(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),

        sa.Column("column_mapping", JSONB(), nullable=True),

        sa.Column("preview_data", JSONB(), nullable=True),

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
