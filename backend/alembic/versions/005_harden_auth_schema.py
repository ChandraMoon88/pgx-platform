"""Complete the user columns used by the authenticated API."""
from alembic import op


revision = "005"
down_revision = "004"
branch_labels = None
depends_on = None


def upgrade():
    # IF NOT EXISTS keeps this safe for databases where these columns were
    # added by the original application before Alembic was introduced.
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS name VARCHAR(255) NOT NULL DEFAULT ''")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile VARCHAR(50)")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(50) NOT NULL DEFAULT 'user'")
    op.execute(
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS allowed_modules TEXT "
        "NOT NULL DEFAULT '[\"gene_to_drug\"]'"
    )
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS analysis_count INTEGER NOT NULL DEFAULT 0")


def downgrade():
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS analysis_count")
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS allowed_modules")
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS role")
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS address")
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS mobile")
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS name")
