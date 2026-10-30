"""Safely establish an Alembic baseline for databases created before Alembic."""
from __future__ import annotations

import os
import sys
from pathlib import Path

# Add backend directory to sys.path so app can be imported
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import get_settings
import psycopg2


def main() -> None:
    settings = get_settings()
    dsn = os.environ.get("DATABASE_URL_SYNC") or settings.DATABASE_URL_SYNC
    if not dsn:
        dsn = (os.environ.get("DATABASE_URL") or settings.DATABASE_URL).replace("+asyncpg", "")

    if not dsn:
        print("DATABASE_URL_SYNC not configured; skipping migration baseline preparation.")
        return

    try:
        conn = psycopg2.connect(dsn)
    except Exception as exc:
        print(f"Database connection note during migration preparation: {exc}")
        return

    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT EXISTS (
                    SELECT 1 FROM information_schema.tables
                    WHERE table_schema = 'public' AND table_name = 'alembic_version'
                )
                """
            )
            if cur.fetchone()[0]:
                print("Alembic version table already exists; keeping recorded history.")
                return

            cur.execute(
                """
                SELECT
                    to_regclass('public.products') IS NOT NULL,
                    to_regclass('public.file_uploads') IS NOT NULL,
                    to_regclass('public.users') IS NOT NULL,
                    to_regclass('public.clinical_patients') IS NOT NULL
                """
            )
            products, uploads, users, clinical = cur.fetchone()
            if clinical:
                baseline = "004"
            elif users:
                baseline = "003"
            elif uploads or products:
                baseline = "002"
            else:
                print("No legacy application tables found; Alembic will create the schema.")
                return

            cur.execute("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)")
            cur.execute(
                "INSERT INTO alembic_version (version_num) VALUES (%s)",
                (baseline,),
            )
            print(f"Stamped legacy schema at Alembic revision {baseline}.")
    finally:
        conn.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Unable to prepare database migrations: {exc}", file=sys.stderr)
        raise
