"""
Creates the Postgres schema (extensions, tables, indexes) from init_db.sql.
Safe to run multiple times -- everything in init_db.sql is IF NOT EXISTS.

Usage:
    python -m etl.init_db
"""
import sys
from pathlib import Path

import psycopg2

sys.path.append(str(Path(__file__).resolve().parent.parent))
from app.config import get_settings  # noqa: E402


def main() -> None:
    settings = get_settings()
    sql_path = Path(__file__).parent / "init_db.sql"
    ddl = sql_path.read_text()

    print(f"Connecting to {settings.DATABASE_URL_SYNC.split('@')[-1]}...")
    conn = psycopg2.connect(settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://"))
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute(ddl)
        print("Schema created/verified: products, pgx_annotations (+ pg_trgm extension, indexes).")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
