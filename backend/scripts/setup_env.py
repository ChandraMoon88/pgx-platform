"""
First-time environment setup script.

Automates what the README asks you to do manually:
  1. Creates .env from .env.example
  2. Checks Python version and installs dependencies
  3. Verifies Docker is available (for production deployments)
  4. Tests database connectivity
  5. Tests Redis connectivity
  6. Validates the Gemini API key
  7. Applies DB schema via Alembic
  8. Prints a ready-to-go summary

Usage:
    python -m scripts.setup_env
    python -m scripts.setup_env --skip-db-check      # if DB isn't ready yet
    python -m scripts.setup_env --skip-gemini-check  # if key isn't set yet
"""
from __future__ import annotations

import argparse
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# ── Colours ───────────────────────────────────────────────────────────────────

def green(s):  return f"\033[92m{s}\033[0m"
def red(s):    return f"\033[91m{s}\033[0m"
def yellow(s): return f"\033[93m{s}\033[0m"
def bold(s):   return f"\033[1m{s}\033[0m"
def step(n, msg): print(f"\n{bold(f'[{n}]')} {msg}")
def ok(msg):   print(green(f"    ✓ {msg}"))
def fail(msg): print(red(f"    ✗ {msg}")); return False
def warn(msg): print(yellow(f"    ⚠ {msg}"))
def info(msg): print(f"    → {msg}")


# ── Checks ────────────────────────────────────────────────────────────────────

def check_python_version() -> bool:
    step(1, "Python version")
    major, minor = sys.version_info[:2]
    version_str = f"{major}.{minor}"
    if major < 3 or (major == 3 and minor < 11):
        return fail(f"Python {version_str} found. Python 3.11+ required.")
    ok(f"Python {version_str}")
    return True


def create_env_file() -> bool:
    step(2, "Environment file (.env)")
    env_file = ROOT / ".env"
    env_example = ROOT / ".env.example"

    if env_file.exists():
        ok(".env already exists")
        return True

    if not env_example.exists():
        return fail(".env.example not found — are you in the right directory?")

    shutil.copy(str(env_example), str(env_file))
    ok(".env created from .env.example")
    warn("IMPORTANT: Edit .env and fill in:")
    warn("  - POSTGRES_PASSWORD (pick a strong password)")
    warn("  - GEMINI_API_KEY (from https://aistudio.google.com/app/apikey)")
    warn("  - ALLOWED_ORIGINS (your frontend URL in production)")
    return True


def install_dependencies() -> bool:
    step(3, "Python dependencies")
    req_file = ROOT / "requirements.txt"
    if not req_file.exists():
        return fail("requirements.txt not found")

    info("Running: pip install -r requirements.txt")
    result = subprocess.run(
        [sys.executable, "-m", "pip", "install", "-r", str(req_file), "-q"],
        cwd=str(ROOT),
    )
    if result.returncode != 0:
        return fail("pip install failed — check your network and try again")
    ok("All dependencies installed")
    return True


def check_docker() -> bool:
    step(4, "Docker (needed for production deployments)")
    if shutil.which("docker") is None:
        warn("Docker not found — not required for development, but needed for production")
        return True  # Non-fatal

    result = subprocess.run(["docker", "info"], capture_output=True)
    if result.returncode != 0:
        warn("Docker is installed but not running — start Docker Desktop or the Docker daemon")
        return True  # Non-fatal
    ok("Docker is running")
    return True


def load_settings():
    """Load settings after .env has been created."""
    # Reset lru_cache so settings are re-read from the new .env
    from app.config import get_settings
    get_settings.cache_clear()
    return get_settings()


def check_database(skip: bool) -> bool:
    step(5, "Database connectivity")
    if skip:
        warn("Skipped (--skip-db-check)")
        return True

    try:
        settings = load_settings()
        import psycopg2
        url = settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://")
        conn = psycopg2.connect(url, connect_timeout=5)
        version = conn.execute("SELECT version()").fetchone()[0].split()[1]
        conn.close()
        ok(f"PostgreSQL {version} connected")
        return True
    except ImportError:
        return fail("psycopg2 not installed — run step 3 first")
    except Exception as e:
        return fail(
            f"Cannot connect to database: {e}\n"
            "    Check DATABASE_URL_SYNC in .env and make sure Postgres is running.\n"
            "    Quick start with Docker: docker compose up -d db"
        )


def check_redis(skip: bool) -> bool:
    step(6, "Redis connectivity (optional)")
    if skip:
        warn("Skipped")
        return True

    try:
        settings = load_settings()
        if not settings.redis_enabled:
            warn("REDIS_URL not set — app will run without cache (slower AI responses)")
            return True

        import redis
        r = redis.from_url(settings.REDIS_URL, socket_connect_timeout=3)
        r.ping()
        ok("Redis connected")
        return True
    except ImportError:
        warn("redis package not installed")
        return True
    except Exception as e:
        warn(f"Redis not reachable ({e}) — app will run without cache")
        return True   # Non-fatal


def check_gemini(skip: bool) -> bool:
    step(7, "Gemini API key")
    if skip:
        warn("Skipped (--skip-gemini-check)")
        return True

    settings = load_settings()
    if not settings.gemini_key:
        warn("GEMINI_API_KEY not set — AI endpoints won't work until you add it to .env")
        return True   # Non-fatal

    # Test the key with a minimal API call
    try:
        from google import genai
        client = genai.Client(api_key=settings.gemini_key)
        # List available models — fast, doesn't generate content
        models = list(client.models.list())
        ok(f"Gemini API key valid ({len(models)} models available)")
        return True
    except Exception as e:
        warn(f"Gemini key check failed: {e}")
        warn("AI endpoints may not work — verify your GEMINI_API_KEY in .env")
        return True   # Non-fatal


def apply_migrations(skip: bool) -> bool:
    step(8, "Database schema (Alembic migrations)")
    if skip:
        warn("Skipped (--skip-db-check)")
        return True

    try:
        result = subprocess.run(
            ["alembic", "upgrade", "head"],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            print(result.stderr[:500])
            return fail("Alembic migration failed. Check the error above.")
        output = result.stdout.strip().splitlines()
        if output:
            for line in output[-3:]:
                info(line)
        ok("Schema is up to date")
        return True
    except FileNotFoundError:
        return fail("alembic not found — run step 3 (install dependencies) first")


def print_summary(results: dict[str, bool]) -> None:
    print(f"\n{'='*50}")
    print(bold("  Setup Summary"))
    print('='*50)

    all_ok = all(results.values())
    for name, passed in results.items():
        symbol = green("✓") if passed else red("✗")
        print(f"  {symbol}  {name}")

    print()
    if all_ok:
        print(green("  Everything is ready!"))
        print(f"\n  {bold('Start the server:')}  python -m scripts.orchestrate --mode start")
        print(f"  {bold('Full workflow:')}      python -m scripts.orchestrate --mode full")
        print(f"  {bold('Run tests:')}          pytest")
        print(f"  {bold('API docs:')}           http://localhost:8000/docs\n")
    else:
        failed = [k for k, v in results.items() if not v]
        print(red(f"  {len(failed)} check(s) failed. Fix them before starting the server."))
        print()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--skip-db-check", action="store_true", help="Skip DB connectivity and migration checks")
    parser.add_argument("--skip-gemini-check", action="store_true", help="Skip Gemini API key validation")
    parser.add_argument("--skip-deps", action="store_true", help="Skip pip install step")
    args = parser.parse_args()

    print(bold("\n=== Pharma Intelligence API — Environment Setup ==="))
    print(f"  OS: {platform.system()} {platform.machine()}")
    print(f"  Python: {sys.version.split()[0]}")
    print(f"  Project root: {ROOT}\n")

    results = {}
    results["Python 3.11+"]         = check_python_version()
    results[".env file"]             = create_env_file()
    results["Dependencies"]          = True if args.skip_deps else install_dependencies()
    results["Docker"]                = check_docker()
    results["PostgreSQL"]            = check_database(args.skip_db_check)
    results["Redis (optional)"]      = check_redis(args.skip_db_check)
    results["Gemini API key"]        = check_gemini(args.skip_gemini_check)
    results["Schema migrations"]     = apply_migrations(args.skip_db_check)

    print_summary(results)

    fatal_failures = [
        k for k, v in results.items()
        if not v and k not in ("Redis (optional)", "Gemini API key", "Docker")
    ]
    if fatal_failures:
        sys.exit(1)


if __name__ == "__main__":
    main()
