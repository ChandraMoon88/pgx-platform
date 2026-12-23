"""Round 21 tests for Task C (pediatric codeine/tramadol guard) & Task D (corrections apply script).

Uses strictly generic synthetic patients and an isolated in-memory/temp SQLite DB.
Zero writes to PostgreSQL.
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.pgx_report_engine import (  # noqa: E402
    PEDIATRIC_AGE_CONTRAINDICATIONS,
    apply_pediatric_drug_guard,
    build_shared_report_model,
)
from scripts.apply_reviewed_corrections import run_corrections  # noqa: E402


# ---------------- TASK C: Pediatric guard (ages 5, 11, 12, 40, missing, invalid) ----------------

@pytest.mark.parametrize("drug_name", ["Codeine", "Tramadol"])
@pytest.mark.parametrize("age", [5, 11, 11.9])
def test_pediatric_guard_blocks_standard_under_12(drug_name: str, age: float):
    entry = {
        "canonical_drug_id": 1,
        "drug_name": drug_name,
        "tier": "Standard",
        "state": "Standard",
        "dose_directive": "Use label recommended dosage",
        "related_genes": ["CYP2D6"],
        "matched_rules": [],
    }
    apply_pediatric_drug_guard(entry, age)
    assert entry["tier"] != "Standard"
    assert entry["tier"] == "Toxicity"
    assert entry["pediatric_contraindication"] is True
    assert "label contraindication in children under 12" in entry["dose_directive"]
    assert "verify current prescribing information" in entry["dose_directive"]


@pytest.mark.parametrize("drug_name", ["Codeine", "Tramadol"])
@pytest.mark.parametrize("age", [12, 40])
def test_pediatric_guard_allows_standard_at_or_above_12(drug_name: str, age: float):
    entry = {
        "canonical_drug_id": 1,
        "drug_name": drug_name,
        "tier": "Standard",
        "state": "Standard",
        "dose_directive": "Use label recommended dosage",
        "related_genes": ["CYP2D6"],
        "matched_rules": [],
    }
    apply_pediatric_drug_guard(entry, age)
    assert entry["tier"] == "Standard"
    assert not entry.get("pediatric_contraindication")


@pytest.mark.parametrize("drug_name", ["Codeine", "Tramadol"])
@pytest.mark.parametrize("bad_age", [None, -1, 200, float("nan"), float("inf")])
def test_pediatric_guard_missing_or_invalid_age_fails_closed_to_more_data_needed(drug_name: str, bad_age):
    entry = {
        "canonical_drug_id": 1,
        "drug_name": drug_name,
        "tier": "Standard",
        "state": "Standard",
        "dose_directive": "Use label recommended dosage",
        "related_genes": ["CYP2D6"],
        "matched_rules": [],
    }
    apply_pediatric_drug_guard(entry, bad_age)
    assert entry["tier"] is None
    assert entry["reason_code"] == "AGE_REQUIRED_PEDIATRIC_GUARD"

    payload = {
        "gene_results": [{"gene_symbol": "CYP2D6", "state": "called", "diplotype": "*1/*1", "display_phenotype": "Normal Metabolizer"}],
        "drug_results": [entry],
        "specialty_directory": [{"specialty_id": "pain", "specialty_name": "Pain", "sort_order": 1, "drugs": [{"canonical_drug_id": 1}]}],
    }
    row = build_shared_report_model(payload)["specialty_tables"][0]["rows"][0]
    assert row["three_state"] == "Not assessed"
    assert row["status_label"] == "More data needed"


def test_pediatric_guard_is_data_driven_not_hardcoded():
    assert "codeine" in PEDIATRIC_AGE_CONTRAINDICATIONS
    assert "tramadol" in PEDIATRIC_AGE_CONTRAINDICATIONS
    custom = {"synthetic_opioid": {"min_age_years": 18.0, "message": "custom under-18 contraindication"}}
    entry = {"drug_name": "Synthetic_Opioid", "tier": "Standard", "dose_directive": ""}
    apply_pediatric_drug_guard(entry, 15, config=custom)
    assert entry["tier"] == "Toxicity"
    assert "custom under-18 contraindication" in entry["dose_directive"]


# ---------------- TASK D: Reviewed-corrections apply script (isolated SQLite DB) ----------------

def _make_sqlite_db(tmp_path: Path, *, is_active: int = 0):
    db_file = tmp_path / "test_corr.db"
    eng = create_engine(f"sqlite:///{db_file}")
    with eng.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE knowledge_releases (id INTEGER PRIMARY KEY, release_code TEXT, is_active INTEGER)"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE master_pgx_rules ("
                "id INTEGER PRIMARY KEY, release_id INTEGER, recommendation_key TEXT, "
                "approval_status TEXT, review_status TEXT, reviewed_by TEXT, approved_by TEXT)"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE pgx_rule_key_correction_audit ("
                "id INTEGER PRIMARY KEY AUTOINCREMENT, timestamp TEXT NOT NULL, "
                "release_id INTEGER NOT NULL, release_code TEXT NOT NULL, "
                "rule_id INTEGER NOT NULL, old_key TEXT NOT NULL, "
                "new_key TEXT NOT NULL, reviewer TEXT NOT NULL)"
            )
        )
        conn.execute(
            text("INSERT INTO knowledge_releases (id, release_code, is_active) VALUES (8, 'STAGED-TEST', :act)"),
            {"act": is_active},
        )
        conn.execute(
            text(
                "INSERT INTO master_pgx_rules VALUES "
                "(101, 8, 'TOXICITY', 'draft', 'pending', NULL, NULL),"
                "(102, 8, 'INCREASE', 'draft', 'pending', NULL, NULL),"
                "(103, 8, 'TOXICITY', 'draft', 'pending', NULL, NULL)"
            )
        )
    return eng


def _write_csv(path: Path, rows: list[dict[str, str]]) -> Path:
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["rule_id", "current_key", "proposed_key", "reviewer_decision"])
        w.writeheader()
        w.writerows(rows)
    return path


def test_apply_script_dry_run_does_not_modify_db_or_audit(tmp_path: Path):
    eng = _make_sqlite_db(tmp_path, is_active=0)
    csv_p = _write_csv(
        tmp_path / "props.csv",
        [
            {"rule_id": "101", "current_key": "TOXICITY", "proposed_key": "LACK OF EFFICACY", "reviewer_decision": "approve"},
            {"rule_id": "102", "current_key": "INCREASE", "proposed_key": "LACK OF EFFICACY", "reviewer_decision": "reject"},
            {"rule_id": "103", "current_key": "TOXICITY", "proposed_key": "LACK OF EFFICACY", "reviewer_decision": ""},
        ],
    )
    audit_p = tmp_path / "audit.jsonl"
    res = run_corrections(eng, csv_p, release_id=8, reviewer="Dr. Test", apply=False, audit_log_path=audit_p)
    assert res["mode"] == "dry_run"
    assert res["selected_count"] == 1
    assert res["applied_count"] == 0
    assert not audit_p.exists()
    with eng.connect() as conn:
        key = conn.execute(text("SELECT recommendation_key FROM master_pgx_rules WHERE id = 101")).scalar()
        assert key == "TOXICITY"


def test_apply_script_refuses_active_release(tmp_path: Path):
    eng = _make_sqlite_db(tmp_path, is_active=1)
    csv_p = _write_csv(
        tmp_path / "props.csv",
        [{"rule_id": "101", "current_key": "TOXICITY", "proposed_key": "LACK OF EFFICACY", "reviewer_decision": "approve"}],
    )
    with pytest.raises(RuntimeError, match="ACTIVE"):
        run_corrections(eng, csv_p, release_id=8, reviewer="Dr. Test", apply=True, audit_log_path=tmp_path / "a.jsonl")


def test_apply_script_refuses_key_mismatch(tmp_path: Path):
    eng = _make_sqlite_db(tmp_path, is_active=0)
    csv_p = _write_csv(
        tmp_path / "props.csv",
        [{"rule_id": "101", "current_key": "STANDARD", "proposed_key": "LACK OF EFFICACY", "reviewer_decision": "approve"}],
    )
    with pytest.raises(RuntimeError, match="mismatch|!= CSV"):
        run_corrections(eng, csv_p, release_id=8, reviewer="Dr. Test", apply=True, audit_log_path=tmp_path / "a.jsonl")


def test_apply_script_apply_mode_updates_only_key_and_writes_audit_log(tmp_path: Path):
    eng = _make_sqlite_db(tmp_path, is_active=0)
    csv_p = _write_csv(
        tmp_path / "props.csv",
        [
            {"rule_id": "101", "current_key": "TOXICITY", "proposed_key": "LACK OF EFFICACY", "reviewer_decision": "approve"},
            {"rule_id": "102", "current_key": "INCREASE", "proposed_key": "LACK OF EFFICACY", "reviewer_decision": ""},
        ],
    )
    audit_p = tmp_path / "audit.jsonl"
    res = run_corrections(eng, csv_p, release_id=8, reviewer="Dr. Reviewer", apply=True, audit_log_path=audit_p)
    assert res["mode"] == "apply"
    assert res["applied_count"] == 1

    with eng.connect() as conn:
        row101 = conn.execute(text("SELECT * FROM master_pgx_rules WHERE id = 101")).mappings().one()
        row102 = conn.execute(text("SELECT * FROM master_pgx_rules WHERE id = 102")).mappings().one()
    assert row101["recommendation_key"] == "LACK OF EFFICACY"
    assert row101["approval_status"] == "draft"
    assert row101["review_status"] == "pending"
    assert row101["reviewed_by"] is None
    assert row101["approved_by"] is None
    assert row102["recommendation_key"] == "INCREASE"

    lines = [json.loads(ln) for ln in audit_p.read_text(encoding="utf-8").splitlines() if ln.strip()]
    assert len(lines) == 1
    assert lines[0]["rule_id"] == 101
    assert lines[0]["old_key"] == "TOXICITY"
    assert lines[0]["new_key"] == "LACK OF EFFICACY"
    assert lines[0]["reviewer"] == "Dr. Reviewer"
    assert lines[0]["timestamp"]

    # Durable DB audit table row must match JSONL entry
    with eng.connect() as conn:
        db_audit = conn.execute(text("SELECT * FROM pgx_rule_key_correction_audit")).mappings().all()
    assert len(db_audit) == 1
    assert db_audit[0]["rule_id"] == 101
    assert db_audit[0]["release_id"] == 8
    assert db_audit[0]["old_key"] == "TOXICITY"
    assert db_audit[0]["new_key"] == "LACK OF EFFICACY"
    assert db_audit[0]["reviewer"] == "Dr. Reviewer"
    assert db_audit[0]["timestamp"] == lines[0]["timestamp"]
