"""Legacy wrapper — schema creation is now managed exclusively by `alembic upgrade head`."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def main() -> None:
    backend_dir = Path(__file__).resolve().parent.parent
    print("Delegating schema bootstrap to `alembic upgrade head`...")
    rc = subprocess.call([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=str(backend_dir))
    if rc != 0:
        raise SystemExit(rc)
    print("Database schema verified at Alembic head.")


if __name__ == "__main__":
    main()
