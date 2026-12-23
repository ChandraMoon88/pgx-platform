"""Phase 1: build a NEW inactive release from a signed approvals CSV.

Composition:
  - release 2 approved rules (minus signed retirements)
  - plus release 8/9 rules only where a signed approve exists for that rule id
  - plus signed key corrections (approvals joined to a proposals CSV)
  - plus signed "split" decisions as two single-key rows (TOXICITY + LACK OF EFFICACY)
  - minimum sets + policy flags stored as release metadata (report JSON +
    license_notes) from signed decisions only

Safety:
  - Dry-run by default; --apply refuses any DB whose name is pgx_platform.
  - Every emitted row carries provenance (signer/role/date or carry-over)
    in its comments and in the build report.
  - Refuses rows with NULL recommendation_key / evidence_level / rule_class,
    composite ('+') keys, or untested-gene phenotype markers.
  - Never modifies releases 2, 7, 8 or 9; activation is a separate script.

Usage (dry-run on the real DB is read-only):
  python scripts/build_release.py --approvals data/approvals_from_workbook.csv
  python scripts/build_release.py --approvals <signed.csv> --apply   # scratch DBs only
"""

from __future__ import annotations

try:
    from ._data_paths import get_backend_data_dir, get_data_dir
except ImportError:
    from _data_paths import get_backend_data_dir, get_data_dir

import argparse
import csv
import datetime
import json
import os
import sys
from collections import Counter
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(BACKEND_DIR / "scripts"))

from apply_reviewed_corrections import validate_approvals_csv  # noqa: E402

DEFAULT_DB = "postgresql+psycopg2://postgres:postgres@localhost:5432/pgx_platform"
UNTESTED_MARKERS = ("no result", "not tested", "untested", "no call", "indeterminate")
SPLIT_KEYS = ("TOXICITY", "LACK OF EFFICACY")

RULE_COLUMNS = [
    "rule_class", "gene_symbol", "allele_or_phenotype", "drug_name", "drug_aliases",
    "severity", "recommendation_key", "action", "rationale", "cpic_level", "dpwg_level",
    "source", "canonical_drug_id", "normalized_phenotypes", "condition_spec",
    "source_authority", "source_version", "classification", "evidence_level",
    "fda_label_flag", "valid_from_partial", "approval_status", "needs_tier_review",
    "cpic_recommendation_id", "cpic_guideline_id", "cpic_guideline_version",
    "cpic_guideline_url", "population", "cpic_classification", "implications",
    "comments", "tier_reviewed_by", "tier_reviewed_at", "monitoring",
    "alternatives_json", "patient_message_template", "dose_directive", "evidence_url",
    "review_status", "review_notes", "reviewed_by", "reviewed_at", "indication",
]


def refusal_reasons(row: dict[str, Any]) -> list[str]:
    reasons: list[str] = []
    key = str(row.get("recommendation_key") or "").strip()
    if not key:
        reasons.append("null_recommendation_key")
    if "+" in key:
        reasons.append("composite_key")
    if not str(row.get("evidence_level") or "").strip():
        reasons.append("null_evidence_level")
    if not str(row.get("rule_class") or "").strip():
        reasons.append("null_rule_class")
    blob = " ".join(
        str(row.get(c) or "")
        for c in ("allele_or_phenotype", "normalized_phenotypes", "condition_spec")
    ).lower()
    if any(m in blob for m in UNTESTED_MARKERS):
        reasons.append("untested_gene_phenotype_marker")
    return reasons


def _prov(signer: dict[str, Any], action: str) -> str:
    return (
        f"[provenance: {action}; signed {signer.get('reviewer_name', '')} "
        f"({signer.get('reviewer_role', '')}) {signer.get('date', '')}]"
    )


def compose_release(
    base_rows: list[dict[str, Any]],
    additions: list[dict[str, Any]],
    approvals: dict[tuple[str, str], dict[str, Any]],
    proposals_by_rule: dict[str, dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Pure composition logic (unit-testable without a DB)."""
    report: dict[str, Any] = {
        "carried_over": 0, "retired": [], "added": [], "key_corrections": [],
        "splits": [], "refused": [], "skipped_duplicate": [],
        "minimum_sets": [], "policies": {},
    }
    by_id = {str(r["id"]): r for r in base_rows}
    additions_by_id = {str(r["id"]): r for r in additions}
    out: list[dict[str, Any]] = []

    retired_ids = {
        oid for (otype, oid), row in approvals.items()
        if otype == "rule_retirement" and row.get("decision") == "approve"
    }
    base_cpic_ids = {
        r.get("cpic_recommendation_id") for r in base_rows if r.get("cpic_recommendation_id") is not None
    }

    for r in base_rows:
        rid = str(r["id"])
        if rid in retired_ids:
            report["retired"].append(rid)
            continue
        new = dict(r)
        comment = str(new.get("comments") or "").strip()
        corr_approval = approvals.get(("rule_key_correction", rid))
        proposal = proposals_by_rule.get(rid) or {}
        if corr_approval and corr_approval.get("decision") == "approve" and proposal.get("proposed_key"):
            old_key = str(new.get("recommendation_key") or "")
            new_key = str(proposal["proposed_key"]).strip().upper()
            new["recommendation_key"] = new_key
            comment = (comment + " " + _prov(corr_approval, f"key correction {old_key}->{new_key}")).strip()
            report["key_corrections"].append({"rule_id": rid, "old_key": old_key, "new_key": new_key})
        # Signed split on a base row: emit two single-key rows instead of one.
        split_approval = corr_approval if corr_approval and "split" in str(corr_approval.get("comment") or "").lower() else None
        if split_approval:
            for k in SPLIT_KEYS:
                split_row = dict(new)
                split_row["recommendation_key"] = k
                split_row["comments"] = (
                    str(split_row.get("comments") or "").strip()
                    + " " + _prov(split_approval, f"split of rule {rid} -> {k}")
                ).strip()
                reasons = refusal_reasons(split_row)
                if reasons:
                    report["refused"].append({"rule_id": rid, "key": k, "reasons": reasons})
                else:
                    out.append(split_row)
                    report["splits"].append({"source_rule_id": rid, "new_key": k})
            continue
        comment = (comment + " " + _prov(corr_approval, "key correction") if corr_approval else comment)
        if not corr_approval:
            comment = (comment + " [provenance: release 2 approved rule carried over]").strip()
        new["comments"] = comment
        reasons = refusal_reasons(new)
        if reasons:
            report["refused"].append({"rule_id": rid, "reasons": reasons})
            continue
        out.append(new)
        report["carried_over"] += 1

    for (otype, oid), appr in sorted(approvals.items()):
        if appr.get("decision") != "approve":
            continue
        if otype == "rule_approval" and oid in additions_by_id:
            src = additions_by_id[oid]
            if src.get("cpic_recommendation_id") is not None and src["cpic_recommendation_id"] in base_cpic_ids:
                report["skipped_duplicate"].append({"rule_id": oid, "reason": "cpic_recommendation_id already in release 2 base"})
                continue
            new = dict(src)
            split = "split" in str(appr.get("comment") or "").lower()
            if split:
                for k in SPLIT_KEYS:
                    split_row = dict(new)
                    split_row["recommendation_key"] = k
                    split_row["comments"] = (
                        str(split_row.get("comments") or "").strip()
                        + " " + _prov(appr, f"split of release-{src.get('release_id')} rule {oid} -> {k}")
                    ).strip()
                    reasons = refusal_reasons(split_row)
                    if reasons:
                        report["refused"].append({"rule_id": oid, "key": k, "reasons": reasons})
                    else:
                        out.append(split_row)
                        report["splits"].append({"source_rule_id": oid, "new_key": k})
                continue
            new["comments"] = (
                str(new.get("comments") or "").strip()
                + " " + _prov(appr, f"added from release {src.get('release_id')}")
            ).strip()
            reasons = refusal_reasons(new)
            if reasons:
                report["refused"].append({"rule_id": oid, "reasons": reasons})
                continue
            out.append(new)
            report["added"].append(oid)
        elif otype == "minimum_set_approval":
            report["minimum_sets"].append({
                "gene": oid, "reviewer": appr.get("reviewer_name"),
                "role": appr.get("reviewer_role"), "date": appr.get("date"),
            })
        elif otype == "policy_decision":
            report["policies"][oid] = {
                "decision": appr.get("decision"),
                "reviewer": appr.get("reviewer_name"),
                "role": appr.get("reviewer_role"),
                "date": appr.get("date"),
            }

    report["output_rows"] = len(out)
    report["key_distribution"] = dict(Counter(str(r.get("recommendation_key") or "") for r in out))
    # Naive conflict count: same drug+gene+phenotype with >1 distinct key.
    groups: dict[tuple, set] = {}
    for r in out:
        gkey = (
            str(r.get("canonical_drug_id") or r.get("drug_name") or "").lower(),
            str(r.get("gene_symbol") or "").lower(),
            str(r.get("normalized_phenotypes") or r.get("allele_or_phenotype") or "").lower(),
        )
        groups.setdefault(gkey, set()).add(str(r.get("recommendation_key") or ""))
    report["conflict_groups_multi_key"] = sum(1 for v in groups.values() if len(v) > 1)
    return out, report


def _load_rows(conn, release_id: int, approved_only: bool = False) -> list[dict[str, Any]]:
    from sqlalchemy import text

    where = "WHERE release_id = :rid" + (" AND approval_status = 'approved'" if approved_only else "")
    cols = ", ".join(RULE_COLUMNS)
    return [dict(r) for r in conn.execute(
        text(f"SELECT id, release_id, {cols} FROM master_pgx_rules {where} ORDER BY id"),
        {"rid": release_id},
    ).mappings().all()]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--approvals", type=Path, required=True)
    ap.add_argument("--proposals", type=Path, default=None)
    ap.add_argument("--release-code", default=None)
    ap.add_argument("--db-url", default=os.environ.get("PGX_TEST_DB_URL", DEFAULT_DB))
    ap.add_argument("--apply", action="store_true", help="write the new release (scratch DBs only; refused on pgx_platform)")
    ap.add_argument("--report", type=Path, default=None)
    args = ap.parse_args()
    if args.proposals is None:
        args.proposals = get_backend_data_dir() / "staged_key_correction_proposals.csv"
    if args.report is None:
        args.report = get_backend_data_dir(must_exist=False) / "build_release_report.json"

    db_name = str(args.db_url).rstrip("/").split("/")[-1].split("?")[0]
    if args.apply and db_name == "pgx_platform":
        raise SystemExit("REFUSED: --apply against pgx_platform is forbidden; use a scratch DB.")

    from sqlalchemy import create_engine, text

    approvals = validate_approvals_csv(args.approvals)
    proposals_by_rule: dict[str, dict[str, Any]] = {}
    if args.proposals and Path(args.proposals).exists():
        for r in csv.DictReader(Path(args.proposals).open(newline="", encoding="utf-8")):
            if r.get("rule_id"):
                proposals_by_rule[str(r["rule_id"]).strip()] = r

    release_code = args.release_code or (
        f"STAGED-APPROVED-{datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d%H%M%S')}"
    )

    eng = create_engine(args.db_url)
    with eng.begin() as conn:
        if not args.apply:
            conn.exec_driver_sql("SET TRANSACTION READ ONLY")
        base_rows = _load_rows(conn, 2, approved_only=True)
        additions: list[dict[str, Any]] = []
        for rel in (8, 9):
            additions.extend(_load_rows(conn, rel))
        composed, report = compose_release(base_rows, additions, approvals, proposals_by_rule)
        report["mode"] = "apply" if args.apply else "dry_run"
        report["release_code"] = release_code
        report["base_release_2_rows"] = len(base_rows)
        report["diff_vs_release_2"] = {
            "added_rule_ids": report["added"],
            "retired_rule_ids": report["retired"],
            "key_corrections": report["key_corrections"],
            "splits": report["splits"],
        }

        new_release_id = None
        if args.apply:
            existing = conn.execute(
                text("SELECT id FROM knowledge_releases WHERE release_code = :code"),
                {"code": release_code},
            ).first()
            if existing:
                raise RuntimeError(f"Release code {release_code} already exists (id={existing[0]}); refusing to reuse.")
            metadata_blob = json.dumps({
                "policies": report["policies"],
                "minimum_sets": report["minimum_sets"],
            })[:4000]
            new_release_id = int(conn.execute(
                text(
                    "INSERT INTO knowledge_releases (release_code, source_authority, cpic_version, "
                    "effective_date, license_notes, clinical_validation_status, is_active, normal_phenotype_policy) "
                    "VALUES (:code, 'Signed approvals composition (build_release.py)', '1.62.0', CURRENT_DATE, "
                    ":notes, 'unvalidated_provisional', FALSE, 'explicit') RETURNING id"
                ),
                {"code": release_code, "notes": f"Built by build_release.py from signed approvals. Metadata: {metadata_blob}"},
            ).scalar_one())
            report["new_release_id"] = new_release_id
            cols = ["release_id"] + RULE_COLUMNS
            placeholders = ", ".join(f":{c}" for c in cols)
            colnames = ", ".join(cols)
            for r in composed:
                params = {c: r.get(c) for c in RULE_COLUMNS}
                params["release_id"] = new_release_id
                # JSONB columns must be serialized for psycopg2 (including
                # plain-string JSON values such as some implications texts).
                for c in ("normalized_phenotypes", "condition_spec", "implications", "alternatives_json"):
                    if params.get(c) is not None and not isinstance(params[c], str):
                        params[c] = json.dumps(params[c])
                    elif isinstance(params.get(c), str):
                        params[c] = json.dumps(params[c])
                conn.execute(text(f"INSERT INTO master_pgx_rules ({colnames}) VALUES ({placeholders})"), params)
            report["inserted_rows"] = len(composed)

    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    print(json.dumps({
        "mode": report["mode"], "release_code": release_code,
        "new_release_id": report.get("new_release_id"),
        "output_rows": report["output_rows"],
        "carried_over": report["carried_over"], "added": len(report["added"]),
        "retired": len(report["retired"]), "key_corrections": len(report["key_corrections"]),
        "splits": len(report["splits"]), "refused": len(report["refused"]),
        "conflict_groups_multi_key": report["conflict_groups_multi_key"],
        "report": str(args.report),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
