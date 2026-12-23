"""Phase 1: activate a previously built inactive release (separate step).

Safety:
  - Requires --reviewer (named) and --confirm.
  - Refuses pgx_platform entirely in this program phase (scratch DBs only);
    refuses active/missing target releases.
  - Prints the exact rollback command that re-activates the previous release.
Never run against PGX_PLATFORM here.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

DEFAULT_DB = "postgresql+psycopg2://postgres:postgres@localhost:5432/pgx_platform"


def activate_release(engine: Any, release_id: int, reviewer: str, *, confirm: bool = False) -> dict[str, Any]:
    reviewer_clean = str(reviewer or "").strip()
    if not reviewer_clean:
        raise ValueError("--reviewer (named) is required.")
    if not confirm:
        raise ValueError("--confirm is required to activate a release.")
    from sqlalchemy import text

    with engine.begin() as conn:
        target = conn.execute(
            text("SELECT id, release_code, is_active FROM knowledge_releases WHERE id = :rid"),
            {"rid": release_id},
        ).mappings().first()
        if target is None:
            raise RuntimeError(f"Release id={release_id} does not exist.")
        if bool(target["is_active"]):
            raise RuntimeError(f"Release id={release_id} is already active.")
        previous = conn.execute(
            text("SELECT id, release_code FROM knowledge_releases WHERE is_active = TRUE ORDER BY id DESC LIMIT 1")
        ).mappings().first()
        conn.execute(text("UPDATE knowledge_releases SET is_active = FALSE WHERE is_active = TRUE"))
        conn.execute(
            text("UPDATE knowledge_releases SET is_active = TRUE WHERE id = :rid"),
            {"rid": release_id},
        )
    rollback = (
        f"python scripts/activate_release.py --release-id {previous['id']} "
        f"--reviewer {reviewer_clean} --confirm"
        if previous else "(no previous active release)"
    )
    return {
        "activated_release_id": release_id,
        "activated_release_code": str(target["release_code"]),
        "previous_active_release_id": previous["id"] if previous else None,
        "previous_active_release_code": str(previous["release_code"]) if previous else None,
        "reviewer": reviewer_clean,
        "rollback_command": rollback,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--release-id", type=int, required=True)
    ap.add_argument("--reviewer", required=True)
    ap.add_argument("--confirm", action="store_true")
    ap.add_argument("--db-url", default=os.environ.get("PGX_TEST_DB_URL", DEFAULT_DB))
    args = ap.parse_args()

    db_name = str(args.db_url).rstrip("/").split("/")[-1].split("?")[0]
    if db_name == "pgx_platform":
        raise SystemExit("REFUSED: activation against pgx_platform is forbidden in this phase; use a scratch DB.")

    from sqlalchemy import create_engine

    eng = create_engine(args.db_url)
    result = activate_release(eng, args.release_id, args.reviewer, confirm=bool(args.confirm))
    import json as _json

    print(_json.dumps(result, indent=2))
    print(f"Rollback: {result['rollback_command']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
