"""Task D: convert pharmacologist_review_workbook.xlsx to approvals CSV.

Mapping (decision columns stay blank unless a reviewer fills them):
  tiered_minimum_sets        -> minimum_set_approval, id=gene
  residual_release2_conflicts -> rule_approval, id=rule_ids (pair)
  release9_dual_groups       -> rule_key_correction per rule in group;
                                decision must be a specific key from the
                                allowed vocabulary or the word "split";
                                bare "approve"/"approve all" refused.
  explicit_dose_confirmations -> rule_key_correction, id=rule_id
  skipped_row_categories     -> informational only (no approvals emitted)

Validation (fail-closed, whole run refused on any problem):
  - every non-blank decision needs reviewer_name, reviewer_role, date, comment
  - dual-group decisions: specific key or "split" only
  - conflicting decisions for the same (object_type, id) refused
Dry-run by default (--write to emit the CSV). No apply step exists here.
"""

from __future__ import annotations

try:
    from ._data_paths import get_backend_data_dir, get_data_dir
except ImportError:
    from _data_paths import get_backend_data_dir, get_data_dir

import argparse
import csv
import sys
from collections import Counter, defaultdict
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

ALLOWED_KEYS = {"TOXICITY", "LACK OF EFFICACY", "INCREASE", "REDUCE", "STANDARD", "INFORMATIONAL"}
TEMPLATE_HEADER = ["object_type", "id", "decision", "reviewer_name", "reviewer_role", "date", "comment"]


class ConversionError(ValueError):
    pass


def _check_signature(row: dict, where: str, problems: list[str]) -> None:
    missing = [c for c in ("reviewer_name", "reviewer_role", "date", "comment")
               if not str(row.get(c) or "").strip()]
    if missing:
        problems.append(f"{where}: decision without signature (missing {', '.join(missing)})")


def convert_workbook(workbook_path: Path, *, write: bool = False, output_path: Path | None = None) -> dict:
    from openpyxl import load_workbook

    wb = load_workbook(workbook_path, data_only=True)
    problems: list[str] = []
    out_rows: list[dict[str, str]] = []
    per_sheet: dict[str, Counter] = defaultdict(Counter)

    def rows_of(sheet: str) -> list[dict[str, str]]:
        if sheet not in wb.sheetnames:
            problems.append(f"missing sheet {sheet!r}")
            return []
        ws = wb[sheet]
        headers = [str(c.value or "") for c in ws[1]]
        out = []
        for row in ws.iter_rows(min_row=2, values_only=True):
            if all(v in (None, "") for v in row):
                continue
            out.append({h: ("" if v is None else str(v)) for h, v in zip(headers, row)})
        return out

    def emit(sheet: str, object_type: str, oid: str, decision: str, row: dict, comment_suffix: str = "") -> None:
        out_rows.append({
            "object_type": object_type,
            "id": oid,
            "decision": decision,
            "reviewer_name": str(row.get("reviewer_name") or "").strip(),
            "reviewer_role": str(row.get("reviewer_role") or "").strip(),
            "date": str(row.get("date") or "").strip(),
            "comment": (str(row.get("comment") or "").strip() + comment_suffix).strip(),
        })
        per_sheet[sheet]["emitted"] += 1

    # 1. Tiered minimum sets
    for i, r in enumerate(rows_of("tiered_minimum_sets"), start=2):
        decision = str(r.get("decision") or "").strip().lower()
        if not decision:
            per_sheet["tiered_minimum_sets"]["blank"] += 1
            continue
        _check_signature(r, f"tiered_minimum_sets line {i}", problems)
        if decision not in ("approve", "reject"):
            problems.append(f"tiered_minimum_sets line {i}: invalid decision {decision!r}")
            continue
        emit("tiered_minimum_sets", "minimum_set_approval", str(r.get("gene") or ""), decision, r)

    # 2. Residual conflicts
    for i, r in enumerate(rows_of("residual_release2_conflicts"), start=2):
        decision = str(r.get("decision") or "").strip().lower()
        if not decision:
            per_sheet["residual_release2_conflicts"]["blank"] += 1
            continue
        _check_signature(r, f"residual_release2_conflicts line {i}", problems)
        if decision not in ("approve", "reject"):
            problems.append(f"residual_release2_conflicts line {i}: invalid decision {decision!r}")
            continue
        emit("residual_release2_conflicts", "rule_approval", str(r.get("rule_ids") or ""), decision, r)

    # 3. Dual groups: specific key or "split" only
    for i, r in enumerate(rows_of("release9_dual_groups"), start=2):
        decision_raw = str(r.get("decision") or "").strip()
        decision = decision_raw.lower()
        if not decision:
            per_sheet["release9_dual_groups"]["blank"] += 1
            continue
        _check_signature(r, f"release9_dual_groups line {i}", problems)
        if decision in ("approve", "approve all", "approved", "all"):
            problems.append(
                f"release9_dual_groups line {i}: bare {decision_raw!r} refused — "
                "choose a specific key (TOXICITY/LACK OF EFFICACY/REDUCE/INCREASE/STANDARD/INFORMATIONAL) or 'split'"
            )
            continue
        rule_ids = [x.strip() for x in str(r.get("rule_ids_sample") or "").split(";") if x.strip()]
        if decision == "split":
            for rid in rule_ids:
                emit("release9_dual_groups", "rule_key_correction", rid, "approve", r,
                     comment_suffix=" [workbook: split dual row into separate TOXICITY and LACK OF EFFICACY rows]")
            if not rule_ids:
                per_sheet["release9_dual_groups"]["blank"] += 1
        elif decision_raw.upper() in ALLOWED_KEYS:
            for rid in rule_ids:
                emit("release9_dual_groups", "rule_key_correction", rid, "approve", r,
                     comment_suffix=f" [workbook: dual group key={decision_raw.upper()}]")
            if not rule_ids:
                per_sheet["release9_dual_groups"]["blank"] += 1
        else:
            problems.append(
                f"release9_dual_groups line {i}: decision {decision_raw!r} not in allowed vocabulary {sorted(ALLOWED_KEYS)} or 'split'"
            )

    # 4. Explicit dose confirmations
    for i, r in enumerate(rows_of("explicit_dose_confirmations"), start=2):
        decision = str(r.get("decision") or "").strip().lower()
        if not decision:
            per_sheet["explicit_dose_confirmations"]["blank"] += 1
            continue
        _check_signature(r, f"explicit_dose_confirmations line {i}", problems)
        if decision not in ("approve", "reject"):
            problems.append(f"explicit_dose_confirmations line {i}: invalid decision {decision!r}")
            continue
        emit("explicit_dose_confirmations", "rule_key_correction", str(r.get("rule_id") or ""), decision, r,
             comment_suffix=f" [dose phrase key={r.get('dose_phrase_key') or ''}]")

    # 5. Skipped categories: informational only
    for r in rows_of("skipped_row_categories"):
        per_sheet["skipped_row_categories"]["informational_no_approval_emitted"] += 1

    # 5b. Fluvastatin/phenytoin legacy rules: approve/reject per rule id.
    if "fluvastatin_legacy_rules" in wb.sheetnames:
        for i, r in enumerate(rows_of("fluvastatin_legacy_rules"), start=2):
            decision = str(r.get("decision") or "").strip().lower()
            if not decision:
                per_sheet["fluvastatin_legacy_rules"]["blank"] += 1
                continue
            _check_signature(r, f"fluvastatin_legacy_rules line {i}", problems)
            if decision not in ("approve", "reject"):
                problems.append(f"fluvastatin_legacy_rules line {i}: invalid decision {decision!r}")
                continue
            emit("fluvastatin_legacy_rules", "rule_approval", str(r.get("rule_id") or ""), decision, r)

    # 6. Policy decisions (Task E): *_policy rows accept only enable/keep off;
    # tiered sets + rule 284 scope accept approve/reject.
    if "policy_decisions" in wb.sheetnames:
        for i, r in enumerate(rows_of("policy_decisions"), start=2):
            item = str(r.get("item") or "").strip()
            decision_raw = str(r.get("decision") or "").strip()
            decision = decision_raw.lower()
            if not decision:
                per_sheet["policy_decisions"]["blank"] += 1
                continue
            _check_signature(r, f"policy_decisions line {i}", problems)
            if item.endswith("_policy"):
                if decision not in ("enable", "keep off", "keep_off"):
                    problems.append(
                        f"policy_decisions line {i}: decision {decision_raw!r} invalid for policy row "
                        f"{item} (must be 'enable' or 'keep off')"
                    )
                    continue
                emit("policy_decisions", "policy_decision", item,
                     "approve" if decision == "enable" else "reject", r)
            elif item == "tiered_minimum_sets_approval":
                if decision not in ("approve", "reject"):
                    problems.append(f"policy_decisions line {i}: invalid decision {decision_raw!r} for tiered sets")
                    continue
                emit("policy_decisions", "minimum_set_approval", "gene_min_callable_set_tiered", decision, r)
            elif item == "rule_284_scope":
                if decision not in ("approve", "reject"):
                    problems.append(f"policy_decisions line {i}: invalid decision {decision_raw!r} for rule 284 scope")
                    continue
                emit("policy_decisions", "rule_approval", "284", decision, r)
            else:
                per_sheet["policy_decisions"]["unknown_item_no_approval_emitted"] += 1

    # Conflicting emitted rows for same (object_type, id)
    seen: dict[tuple[str, str], str] = {}
    for r in out_rows:
        k = (r["object_type"], r["id"])
        if k in seen and seen[k] != r["decision"]:
            problems.append(f"conflicting decisions for {k}: {seen[k]!r} vs {r['decision']!r}")
        seen[k] = r["decision"]

    if problems:
        raise ConversionError("REFUSED:\n  " + "\n  ".join(problems))

    if write:
        out = output_path or (get_backend_data_dir() / "approvals_from_workbook.csv")
        out.parent.mkdir(parents=True, exist_ok=True)
        with out.open("w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=TEMPLATE_HEADER)
            w.writeheader()
            w.writerows(out_rows)

    return {
        "mode": "write" if write else "dry_run",
        "emitted_rows": len(out_rows),
        "per_sheet": {k: dict(v) for k, v in per_sheet.items()},
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--workbook", type=Path, default=get_backend_data_dir() / "pharmacologist_review_workbook.xlsx")
    ap.add_argument("--output", type=Path, default=get_backend_data_dir() / "approvals_from_workbook.csv")
    ap.add_argument("--write", action="store_true", help="write the approvals CSV (default: dry-run summary only)")
    args = ap.parse_args()
    summary = convert_workbook(args.workbook, write=bool(args.write), output_path=args.output)
    import json as _json

    print(_json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
