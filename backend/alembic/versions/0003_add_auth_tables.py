from alembic import op
import sqlalchemy as sa

revision = "003"
down_revision = "002"
branch_labels = None
depends_on = None


def upgrade():

    op.create_table(
        "users",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("user_type", sa.String(50), nullable=False),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        ),
    )

    op.create_index("idx_users_email", "users", ["email"], unique=True)

    op.create_table(
        "patient_registrations",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "registration_type",
            sa.String(20),
            nullable=False,
            server_default="patient",
        ),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("dob", sa.String(50)),
        sa.Column("age", sa.Integer()),
        sa.Column("gender", sa.String(50)),
        sa.Column("height", sa.Numeric()),
        sa.Column("weight", sa.Numeric()),
        sa.Column("address", sa.Text()),
        sa.Column("blood_pressure", sa.String(100)),
        sa.Column("lipid_profile", sa.String(100)),
        sa.Column("sugar_levels", sa.String(100)),
        sa.Column("temperature", sa.String(100)),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        ),
    )

    op.create_index(
        "idx_patient_reg_user_id",
        "patient_registrations",
        ["user_id"],
    )


def downgrade():
    op.drop_table("patient_registrations")
    op.drop_table("users")
