"""
Production workflow orchestrator.

Automates the full deployment sequence so no manual steps are needed:

    python -m scripts.orchestrate [--mode full|migrate|validate|start]

Modes:
  full       (default) -- init schema + migrate data + validate + start API
  migrate    -- run DB migrations only (schema + data)
  validate   -- run data quality checks only
  start      -- start the API server only (assumes DB is already set up)
  setup      -- first-time setup: check prerequisites + create .env from template

Why this exists:
  The old codebase required running 5+ manual commands in the right order.
  This script encodes the correct order, adds dependency checks, and gives
  clear error messages when something isn't ready.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


# ── ANSI colours ──────────────────────────────────────────────────────────────

def green(s): return f"\033[92m{s}\033[0m"
def red(s):   return f"\033[91m{s}\033[0m"
def yellow(s):return f"\033[93m{s}\033[0m"
def bold(s):  return f"\033[1m{s}\033[0m"

def step(msg): print(f"\n{bold('→')} {msg}")
def ok(msg):   print(green(f"  ✓ {msg}"))
def fail(msg): print(red(f"  ✗ {msg}")); sys.exit(1)
def warn(msg): print(yellow(f"  ⚠ {msg}"))


# ── Prerequisite checks ───────────────────────────────────────────────────────

def check_env() -> None:
    step("Checking environment variables")
    from app.config import get_settings
    settings = get_settings()

    required = {
        "DATABASE_URL": settings.DATABASE_URL,
        "DATABASE_URL_SYNC": settings.DATABASE_URL_SYNC,
    }
    for name, val in required.items():
        if not val or "password" in val.lower() and "yourpassword" in val:
            fail(f"{name} is not configured. Edit .env and set a real value.")
        ok(f"{name} set")

    if not settings.gemini_key:
        warn("GEMINI_API_KEY not set — AI endpoints will not work.")
    else:
        ok("GEMINI_API_KEY set")

    if not settings.redis_enabled:
        warn("REDIS_URL not set — running without cache/rate limiting.")


def check_db_connection() -> None:
    step("Testing database connection")
    try:
        import psycopg2
        from app.config import get_settings
        settings = get_settings()
        url = settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://")
        conn = psycopg2.connect(url, connect_timeout=5)
        conn.close()
        ok("Database reachable")
    except Exception as e:
        fail(f"Cannot connect to database: {e}\n  Check DATABASE_URL_SYNC in .env")


def check_redis_connection() -> None:
    step("Testing Redis connection (optional)")
    try:
        from app.config import get_settings
        settings = get_settings()
        if not settings.redis_enabled:
            warn("Redis disabled — skipping check")
            return
        import redis
        r = redis.from_url(settings.REDIS_URL, socket_connect_timeout=3)
        r.ping()
        ok("Redis reachable")
    except Exception as e:
        warn(f"Redis not reachable ({e}) — app will run without cache")


# ── Workflow steps ────────────────────────────────────────────────────────────

def run_schema_migrations() -> None:
    step("Applying database schema migrations (Alembic)")
    result = subprocess.run(
        ["alembic", "upgrade", "head"],
        cwd=str(ROOT),
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        print(result.stdout)
        print(result.stderr)
        fail("Alembic migration failed. See error above.")
    ok("Schema up to date")


def run_data_migration() -> None:
    step("Seeding master reference tables and clinical guidelines (PostgreSQL)")
    result = subprocess.run(
        [sys.executable, "-m", "scripts.seed_postgres_clinical"],
        cwd=str(ROOT),
        text=True,
    )
    if result.returncode != 0:
        fail("Clinical reference seeding failed. See output above.")
    ok("Clinical reference seeding complete")


def run_validation() -> None:
    step("Validating data quality")
    result = subprocess.run(
        [sys.executable, "-m", "scripts.validate"],
        cwd=str(ROOT),
        capture_output=True, text=True,
    )
    print(result.stdout)
    if result.returncode != 0:
        warn("Validation found issues — check output above before serving traffic.")
    else:
        ok("All validation checks passed")


def run_server(workers: int = 0) -> None:
    step("Starting API server")
    from app.config import get_settings
    settings = get_settings()
    port = str(settings.PORT)

    if settings.ENVIRONMENT == "production":
        ok(f"Production mode: starting Gunicorn on port {port}")
        cmd = ["gunicorn", "app.main:app", "-c", "gunicorn.conf.py"]
    else:
        ok(f"Development mode: starting Uvicorn with app-only auto-reload on port {port}")
        cmd = [
            sys.executable, "-m", "uvicorn",
            "app.main:app",
            "--host", "0.0.0.0",
            "--port", port,
            "--reload",
            "--reload-dir", str(ROOT / "app"),
            "--reload-exclude", "*.pyc",
            "--reload-exclude", "__pycache__",
            "--log-level", "info",
        ]

    os.execvp(cmd[0], cmd)   # replace current process (clean signal handling)


def run_setup() -> None:
    """First-time setup: create .env from template, check prerequisites."""
    step("First-time setup")

    env_file = ROOT / ".env"
    env_example = ROOT / ".env.example"

    if env_file.exists():
        warn(".env already exists — skipping creation")
    elif env_example.exists():
        import shutil
        shutil.copy(str(env_example), str(env_file))
        ok(".env created from .env.example")
        print(f"  {yellow('Edit .env and fill in POSTGRES_PASSWORD and GEMINI_API_KEY before proceeding.')}")
    else:
        fail(".env.example not found. Is this the right directory?")

    step("Checking Python dependencies")
    result = subprocess.run(
        [sys.executable, "-m", "pip", "install", "-r", "requirements.txt", "-q"],
        cwd=str(ROOT),
    )
    if result.returncode != 0:
        fail("pip install failed")
    ok("Dependencies installed")

    print(f"\n{green('Setup complete!')} Next steps:")
    print("  1. Edit .env with your database credentials and Gemini API key")
    print("  2. Start Postgres (or use Docker: docker compose up -d db)")
    print("  3. Run: python -m scripts.orchestrate --mode full")


# ── Entry point ───────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument(
        "--mode",
        choices=["full", "migrate", "validate", "start", "setup"],
        default="full",
        help="Which steps to run (default: full)",
    )
    parser.add_argument(
        "--skip-data-migration",
        action="store_true",
        help="Skip clinical reference data seeding (schema migrations still run)",
    )
    parser.add_argument(
        "--skip-validation",
        action="store_true",
        help="Skip data quality validation checks",
    )
    args = parser.parse_args()

    print(bold("\n=== Pharma Intelligence API — Workflow Orchestrator ==="))
    print(f"Mode: {args.mode} | CWD: {ROOT}\n")

    start = time.time()

    if args.mode == "setup":
        run_setup()
        return

    if args.mode in ("full", "migrate", "start"):
        check_env()
        check_db_connection()
        check_redis_connection()

    if args.mode in ("full", "migrate"):
        run_schema_migrations()
        if not args.skip_data_migration:
            run_data_migration()

    if args.mode in ("full", "validate") and not args.skip_validation:
        run_validation()

    if args.mode in ("full", "start"):
        elapsed = time.time() - start
        print(f"\n{green(f'Setup completed in {elapsed:.1f}s')}")
        run_server()   # os.execvp — this call does not return


if __name__ == "__main__":
    main()
