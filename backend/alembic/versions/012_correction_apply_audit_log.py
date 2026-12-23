"""Create pgx_rule_key_correction_audit table for durable key-correction auditing.

Revision ID: 012
Revises: 011

NOTE: Created for Task D durability. Do NOT run automatically against production
without explicit operator authorization.
"""

from alembic import op
import sqlalchemy as sa

revision = "012"
down_revision = "011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "pgx_rule_key_correction_audit",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("timestamp", sa.Text(), nullable=False),
        sa.Column("release_id", sa.Integer(), nullable=False),
        sa.Column("release_code", sa.Text(), nullable=False),
        sa.Column("rule_id", sa.Integer(), nullable=False),
        sa.Column("old_key", sa.Text(), nullable=False),
        sa.Column("new_key", sa.Text(), nullable=False),
        sa.Column("reviewer", sa.Text(), nullable=False),
    )
    op.create_index(
        "ix_pgx_rule_key_correction_audit_rule_id",
        "pgx_rule_key_correction_audit",
        ["rule_id"],
    )
    op.create_index(
        "ix_pgx_rule_key_correction_audit_release_id",
        "pgx_rule_key_correction_audit",
        ["release_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_pgx_rule_key_correction_audit_release_id", table_name="pgx_rule_key_correction_audit")
    op.drop_index("ix_pgx_rule_key_correction_audit_rule_id", table_name="pgx_rule_key_correction_audit")
    op.drop_table("pgx_rule_key_correction_audit")
