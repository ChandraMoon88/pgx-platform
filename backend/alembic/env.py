"""
Alembic environment configuration.

Uses DATABASE_URL_SYNC from .env (psycopg2/plain postgresql://).
The running FastAPI app uses asyncpg; Alembic uses sync psycopg2 --
this is the standard pattern since Alembic's migration runner is sync.

Run migrations:
    alembic upgrade head          # apply all pending migrations
    alembic downgrade -1          # roll back one migration
    alembic revision --autogenerate -m "add my_column"  # create new migration
    alembic history               # show all migrations + status
    alembic current               # show current DB revision
"""
import os
import sys
from logging.config import fileConfig
from pathlib import Path

from alembic import context
from sqlalchemy import engine_from_config, pool

# Make sure the app package is importable from here
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import get_settings
from app.models import Base  # imports ALL ORM models so autogenerate can see them

# Alembic Config object (gives access to values in alembic.ini)
config = context.config

# Load Python logging config from alembic.ini
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Set the SQLAlchemy URL programmatically from the environment
# so credentials are NEVER stored in alembic.ini or committed to git
settings = get_settings()
db_url = settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://")
config.set_main_option("sqlalchemy.url", db_url)

# MetaData from our ORM models -- enables --autogenerate
target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """
    Offline mode: generates a SQL script without connecting to the DB.
    Useful for reviewing migrations before applying them, or for
    environments where you can't connect directly (e.g., managed cloud DB
    that only accepts connections from inside a VPC).

    Run with: alembic upgrade head --sql > migration.sql
    """
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,          # detect column type changes
        compare_server_default=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """
    Online mode: connects to the DB and applies migrations directly.
    This is the default mode (alembic upgrade head).
    """
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,    # no connection pooling during migrations
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
            compare_server_default=True,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
