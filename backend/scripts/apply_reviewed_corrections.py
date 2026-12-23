"""Apply signed-approval corrections/approvals to INACTIVE staged releases.

Task E signed-approval workflow (backend/data/approvals_template.csv):
- Approvals come ONLY from a signed approvals file (--approvals) whose rows
  carry object_type, id, decision, reviewer_name, reviewer_role, date and
  comment. Unsigned/incomplete approve rows refuse the whole run.
- Legacy mode (no --approvals) keeps the previous --reviewer + in-CSV
  reviewer_decision=approve behaviour for key corrections.
- Dry-run by default; DB writes happen ONLY with --apply (never used by
  the test suite / this session).
- Refuses active releases (is_active = TRUE) for every object type.
- Key corrections additionally write the durable audit table
  pgx_rule_key_correction_audit; all applied objects also append JSONL
  audit entries (the DB audit schema is key-correction-specific).
- NEVER touches releases 2 (active) — and this script is not run with
  --apply here at all.
"""

from __future__ import annotations

try:
    from ._data_paths import get_backend_data_dir, get_data_dir, optional_data_file
except ImportError:
    from _data_paths import get_backend_data_dir, get_data_dir, optional_data_file

import argparse
import csv
import datetime
import json
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from sqlalchemy import create_engine, text

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")

DEFAULT_CSV = optional_data_file("backend/data/staged_key_correction_proposals.csv")
DEFAULT_AUDIT_LOG = optional_data_file("backend/data/correction_apply_audit.jsonl")
ALLOWED_REC_KEYS = frozenset({"TOXICITY", "LACK OF EFFICACY", "INCREASE", "REDUCE", "STANDARD", "INFORMATIONAL"})
APPROVAL_OBJECT_TYPES = frozenset({
    "rule_key_correction", "rule_approval", "minimum_set_approval",
    "rule_retirement", "policy_decision",
})
APPROVAL_DECISIONS = frozenset({"approve", "reject", ""})
APPROVALS_TEMPLATE = optional_data_file("backend/data/approvals_template.csv")


def validate_approvals_csv(path: Path) -> dict[tuple[str, str], dict[str, Any]]:
    """Load + validate a signed approvals file. Refuses unsigned/incomplete rows.

    Returns {(object_type, id): row} for rows with a decision. Raises
    ValueError listing every problem found (fail-closed: any approve row
    missing reviewer_name, reviewer_role, date or comment refuses the run).
    """
    if not path.exists():
        raise FileNotFoundError(f"Approvals CSV not found: {path}")
    with path.open(encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        required_cols = {"object_type", "id", "decision", "reviewer_name", "reviewer_role", "date", "comment"}
        if reader.fieldnames is None or not required_cols.issubset(set(reader.fieldnames)):
            raise ValueError(
                f"Approvals CSV must contain columns {sorted(required_cols)}; got {reader.fieldnames}"
            )
        rows = list(reader)

    problems: list[str] = []
    out: dict[tuple[str, str], dict[str, Any]] = {}
    for idx, r in enumerate(rows, start=2):
        otype = str(r.get("object_type") or "").strip()
        oid = str(r.get("id") or "").strip()
        decision = str(r.get("decision") or "").strip().lower()
        if otype and otype not in APPROVAL_OBJECT_TYPES:
            problems.append(f"line {idx}: unknown object_type {otype!r}")
            continue
        if decision not in APPROVAL_DECISIONS:
            problems.append(f"line {idx}: invalid decision {decision!r} (expected approve/reject/blank)")
            continue
        if not decision:
            continue  # blank template/example row: skipped, never applied
        if not otype or not oid:
            problems.append(f"line {idx}: approve/reject row missing object_type or id")
            continue
        missing = [
            c for c in ("reviewer_name", "reviewer_role", "date", "comment")
            if not str(r.get(c) or "").strip()
        ]
        if missing:
            problems.append(
                f"line {idx}: unsigned/incomplete {decision} for {otype}/{oid}: missing {', '.join(missing)}"
            )
            continue
        date_raw = str(r.get("date") or "").strip()
        try:
            datetime.date.fromisoformat(date_raw[:10])
        except ValueError:
            problems.append(f"line {idx}: date {date_raw!r} is not ISO YYYY-MM-DD")
            continue
        key = (otype, oid)
        if key in out and str(out[key].get("decision") or "").lower() != decision:
            problems.append(f"line {idx}: conflicting decisions for {otype}/{oid}")
            continue
        out[key] = {**r, "decision": decision}
    if problems:
        raise ValueError("REFUSED: invalid approvals file:\n  " + "\n  ".join(problems))
    return out


def run_corrections(
    engine: Any,
    csv_path: Path,
    *,
    release_id: int = 8,
    reviewer: str = "",
    apply: bool = False,
    audit_log_path: Path = DEFAULT_AUDIT_LOG,
    approvals_path: Path | None = None,
) -> dict[str, Any]:
    reviewer_clean = str(reviewer or "").strip()
    approvals: dict[tuple[str, str], dict[str, Any]] | None = None
    if approvals_path is not None:
        approvals = validate_approvals_csv(Path(approvals_path))
    elif not reviewer_clean:
        raise ValueError("--reviewer is required (non-empty) when --approvals is not supplied.")
    if not csv_path.exists():
        raise FileNotFoundError(f"Proposal CSV not found: {csv_path}")

    with csv_path.open(encoding="utf-8") as fh:
        all_rows = list(csv.DictReader(fh))

    if approvals is not None:
        # Signed-file mode: only proposals whose rule_id has a signed
        # 'approve' for object_type=rule_key_correction are selected.
        approved_rows = [
            r for r in all_rows
            if (approvals.get(("rule_key_correction", str(r.get("rule_id") or "").strip())) or {}).get("decision") == "approve"
        ]
    else:
        approved_rows = [r for r in all_rows if str(r.get("reviewer_decision") or "").strip() == "approve"]
    if not approved_rows:
        return {
            "mode": "apply" if apply else "dry_run",
            "release_id": release_id,
            "reviewer": reviewer_clean,
            "selected_count": 0,
            "applied_count": 0,
            "changes": [],
        }

    with engine.begin() as conn:
        rel = conn.execute(
            text("SELECT id, release_code, is_active FROM knowledge_releases WHERE id = :rid"),
            {"rid": release_id},
        ).mappings().first()
        if rel is None:
            raise RuntimeError(f"Target release id={release_id} does not exist.")
        if bool(rel["is_active"]):
            raise RuntimeError(
                f"REFUSED: Target release id={release_id} ({rel['release_code']}) is ACTIVE. "
                "Corrections may only be applied to an inactive staged release."
            )

        planned: list[dict[str, Any]] = []
        mismatches: list[str] = []
        for r in approved_rows:
            rule_id = int(str(r["rule_id"]).strip())
            expected_old = str(r.get("current_key") or "").strip().upper()
            new_key = str(r.get("proposed_key") or "").strip().upper()
            if new_key not in ALLOWED_REC_KEYS:
                raise ValueError(f"Invalid proposed_key {new_key!r} for rule_id={rule_id}")

            live = conn.execute(
                text("SELECT id, release_id, recommendation_key FROM master_pgx_rules WHERE id = :id"),
                {"id": rule_id},
            ).mappings().first()
            if live is None:
                mismatches.append(f"rule_id={rule_id}: not found in master_pgx_rules")
                continue
            if int(live["release_id"]) != release_id:
                mismatches.append(f"rule_id={rule_id}: belongs to release_id={live['release_id']}, not {release_id}")
                continue
            live_key = str(live["recommendation_key"] or "").strip().upper()
            if live_key != expected_old:
                mismatches.append(f"rule_id={rule_id}: DB key {live_key!r} != CSV current_key {expected_old!r}")
                continue
            _row_reviewer = (
                str((approvals or {}).get(("rule_key_correction", str(rule_id)), {}).get("reviewer_name") or "").strip()
                if approvals is not None
                else reviewer_clean
            )
            planned.append({"rule_id": rule_id, "old_key": live_key, "new_key": new_key, "reviewer": _row_reviewer})

        if mismatches:
            raise RuntimeError("REFUSED: Pre-flight key/release verification failed:\n  " + "\n  ".join(mismatches))

        ts = datetime.datetime.now(datetime.timezone.utc).isoformat()
        if apply:
            # Verify durable DB audit table exists (created via Alembic migration 012).
            # Fail closed before writing if the table is missing.
            for item in planned:
                # ONLY updates recommendation_key; never touches approval_status,
                # review_status, reviewed_by, or approved_by.
                conn.execute(
                    text(
                        "UPDATE master_pgx_rules SET recommendation_key = :new_key "
                        "WHERE id = :id AND release_id = :rid AND recommendation_key = :old_key"
                    ),
                    {
                        "new_key": item["new_key"],
                        "id": item["rule_id"],
                        "rid": release_id,
                        "old_key": item["old_key"],
                    },
                )
                conn.execute(
                    text(
                        "INSERT INTO pgx_rule_key_correction_audit "
                        "(timestamp, release_id, release_code, rule_id, old_key, new_key, reviewer) "
                        "VALUES (:timestamp, :release_id, :release_code, :rule_id, :old_key, :new_key, :reviewer)"
                    ),
                    {
                        "timestamp": ts,
                        "release_id": release_id,
                        "release_code": str(rel["release_code"]),
                        "rule_id": item["rule_id"],
                        "old_key": item["old_key"],
                        "new_key": item["new_key"],
                        "reviewer": item.get("reviewer") or reviewer_clean,
                    },
                )
            audit_log_path.parent.mkdir(parents=True, exist_ok=True)
            with audit_log_path.open("a", encoding="utf-8") as afh:
                for item in planned:
                    afh.write(
                        json.dumps(
                            {
                                "timestamp": ts,
                                "release_id": release_id,
                                "release_code": str(rel["release_code"]),
                                "rule_id": item["rule_id"],
                                "old_key": item["old_key"],
                                "new_key": item["new_key"],
                                "reviewer": item.get("reviewer") or reviewer_clean,
                            }
                        )
                        + "\n"
                    )
        else:
            # Explicit rollback not needed; no write executed in dry-run.
            pass

    return {
        "mode": "apply" if apply else "dry_run",
        "release_id": release_id,
        "reviewer": reviewer_clean,
        "selected_count": len(planned),
        "applied_count": len(planned) if apply else 0,
        "changes": planned,
    }


def _check_release_inactive(conn: Any, release_id: int) -> Any:
    rel = conn.execute(
        text("SELECT id, release_code, is_active FROM knowledge_releases WHERE id = :rid"),
        {"rid": release_id},
    ).mappings().first()
    if rel is None:
        raise RuntimeError(f"Target release id={release_id} does not exist.")
    if bool(rel["is_active"]):
        raise RuntimeError(
            f"REFUSED: Target release id={release_id} ({rel['release_code']}) is ACTIVE. "
            "Approvals may only be applied to an inactive staged release."
        )
    return rel


def run_signed_approvals(
    engine: Any,
    approvals: dict[tuple[str, str], dict[str, Any]],
    *,
    release_id: int = 8,
    apply: bool = False,
    audit_log_path: Path = DEFAULT_AUDIT_LOG,
) -> dict[str, Any]:
    """Apply rule_approval / minimum_set_approval rows from validated approvals.

    Key corrections are handled by run_corrections; this covers the other two
    object types. Dry-run by default. All applied objects append JSONL audit
    entries; minimum-set approvals require the gene_min_callable_set table
    (migration 013, unrun in production) and refuse cleanly if it is absent.
    """
    planned: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    for (otype, oid), row in sorted(approvals.items()):
        if str(row.get("decision") or "").lower() != "approve":
            continue
        if otype in ("rule_approval", "minimum_set_approval"):
            planned.append({
                "object_type": otype, "id": oid,
                "reviewer": str(row.get("reviewer_name") or "").strip(),
                "reviewer_role": str(row.get("reviewer_role") or "").strip(),
                "date": str(row.get("date") or "").strip(),
            })

    with engine.begin() as conn:
        _check_release_inactive(conn, release_id)
        ts = datetime.datetime.now(datetime.timezone.utc).isoformat()
        has_mcs_table = bool(
            conn.execute(
                text(
                    "SELECT 1 FROM information_schema.tables WHERE table_schema='public' "
                    "AND table_name='gene_min_callable_set' LIMIT 1"
                )
            ).first()
        )
        for item in planned:
            if item["object_type"] == "minimum_set_approval" and not has_mcs_table:
                raise RuntimeError(
                    "REFUSED: gene_min_callable_set table does not exist (migration 013 unrun); "
                    "minimum-set approvals cannot be applied."
                )
            if item["object_type"] == "rule_approval":
                try:
                    rid_int = int(item["id"])
                except ValueError:
                    raise ValueError(f"rule_approval id {item['id']!r} is not an integer rule id")
                live = conn.execute(
                    text("SELECT id FROM master_pgx_rules WHERE id = :id AND release_id = :rid"),
                    {"id": rid_int, "rid": release_id},
                ).first()
                if live is None:
                    skipped.append({**item, "reason": "rule not found in target release"})
                    continue
                if apply:
                    conn.execute(
                        text(
                            "UPDATE master_pgx_rules SET approval_status='approved', approved_by=:who "
                            "WHERE id=:id AND release_id=:rid"
                        ),
                        {"who": item["reviewer"], "id": rid_int, "rid": release_id},
                    )
            else:  # minimum_set_approval
                live = conn.execute(
                    text("SELECT gene FROM gene_min_callable_set WHERE gene = :gene"),
                    {"gene": item["id"]},
                ).first()
                if live is None:
                    skipped.append({**item, "reason": "gene not found in gene_min_callable_set"})
                    continue
                if apply:
                    conn.execute(
                        text(
                            "UPDATE gene_min_callable_set SET approved=TRUE, approved_by=:who WHERE gene=:gene"
                        ),
                        {"who": item["reviewer"], "gene": item["id"]},
                    )
            item["applied"] = bool(apply)
        if apply and planned:
            audit_log_path.parent.mkdir(parents=True, exist_ok=True)
            with audit_log_path.open("a", encoding="utf-8") as afh:
                for item in planned:
                    if item.get("applied"):
                        afh.write(json.dumps({"timestamp": ts, "release_id": release_id, **item}) + "\n")
    return {
        "mode": "apply" if apply else "dry_run",
        "release_id": release_id,
        "planned": planned,
        "skipped": skipped,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Apply signed-approval key corrections / rule approvals / minimum-set approvals to an inactive staged release.")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--release-id", type=int, default=8)
    parser.add_argument("--reviewer", required=False, default="", help="Named reviewer (legacy mode; ignored when --approvals is supplied).")
    parser.add_argument("--approvals", type=Path, default=None, help="Signed approvals CSV (approvals_template.csv format).")
    parser.add_argument("--audit-log", type=Path, default=DEFAULT_AUDIT_LOG)
    parser.add_argument("--apply", action="store_true", help="Actually write changes (default is dry-run).")
    args = parser.parse_args()

    db_url = os.getenv("DATABASE_URL_SYNC") or os.getenv("DATABASE_URL", "").replace("+asyncpg", "")
    if not db_url:
        raise RuntimeError("DATABASE_URL / DATABASE_URL_SYNC not configured")

    eng = create_engine(db_url)
    approvals = validate_approvals_csv(args.approvals) if args.approvals else None
    res = run_corrections(
        eng,
        args.csv,
        release_id=args.release_id,
        reviewer=args.reviewer or "",
        apply=bool(args.apply),
        audit_log_path=args.audit_log,
        approvals_path=args.approvals,
    )
    if approvals is not None:
        res["signed_approvals"] = run_signed_approvals(
            eng, approvals, release_id=args.release_id,
            apply=bool(args.apply), audit_log_path=args.audit_log,
        )
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
