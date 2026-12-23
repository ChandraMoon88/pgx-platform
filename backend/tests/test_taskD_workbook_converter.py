"""Task D: workbook_to_approvals validation (synthetic workbooks only)."""

import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND / "scripts"))

from workbook_to_approvals import ConversionError, convert_workbook  # noqa: E402

SIG = ["Dr X", "Pharmacologist", "2026-12-22", "reviewed"]


def _wb(tmp_path, sheets: dict[str, list[list[str]]]) -> Path:
    from openpyxl import Workbook

    wb = Workbook()
    for i, (title, rows) in enumerate(sheets.items()):
        ws = wb.active if i == 0 else wb.create_sheet()
        ws.title = title
        for row in rows:
            ws.append(row)
    p = tmp_path / "wb.xlsx"
    wb.save(p)
    return p


BASE = {
    "tiered_minimum_sets": [["gene", "required_rsids", "disclosed_optional_rsids", "decision", "reviewer_name", "reviewer_role", "date", "comment"]],
    "residual_release2_conflicts": [["rule_ids", "decision", "reviewer_name", "reviewer_role", "date", "comment"]],
    "release9_dual_groups": [["drug", "phenotype_pattern", "group_count", "rule_ids_sample", "decision", "reviewer_name", "reviewer_role", "date", "comment"]],
    "explicit_dose_confirmations": [["rule_id", "dose_phrase_key", "decision", "reviewer_name", "reviewer_role", "date", "comment"]],
    "skipped_row_categories": [["category", "count", "decision", "reviewer_name", "reviewer_role", "date", "comment"]],
    "policy_decisions": [["item", "current_default", "details", "decision", "reviewer_name", "reviewer_role", "date", "comment"]],
}


def _with(sheet, rows):
    import copy

    sheets = copy.deepcopy(BASE)
    sheets[sheet].extend(rows)
    return sheets


def test_blank_workbook_emits_nothing(tmp_path):
    sheets = {k: list(v) for k, v in BASE.items()}
    summary = convert_workbook(_wb(tmp_path, sheets))
    assert summary["emitted_rows"] == 0
    assert summary["mode"] == "dry_run"


def test_dual_bare_approve_refused(tmp_path):
    sheets = _with("release9_dual_groups", [["Abacavir", "neg", "1", "101;102", "approve", *SIG]])
    with pytest.raises(ConversionError, match="bare 'approve' refused"):
        convert_workbook(_wb(tmp_path, sheets))


def test_dual_approve_all_refused(tmp_path):
    sheets = _with("release9_dual_groups", [["Abacavir", "neg", "1", "101", "approve all", *SIG]])
    with pytest.raises(ConversionError, match="bare 'approve all' refused"):
        convert_workbook(_wb(tmp_path, sheets))


def test_dual_specific_key_and_split_emit_rows(tmp_path):
    sheets = _with("release9_dual_groups", [
        ["DrugA", "pat1", "2", "101;102", "TOXICITY", *SIG],
        ["DrugB", "pat2", "1", "103", "split", *SIG],
    ])
    out = tmp_path / "approvals.csv"
    summary = convert_workbook(_wb(tmp_path, sheets), write=True, output_path=out)
    assert summary["emitted_rows"] == 3
    text = out.read_text(encoding="utf-8")
    assert "key=TOXICITY" in text
    assert "split dual row" in text


def test_unsigned_decision_refused(tmp_path):
    sheets = _with("tiered_minimum_sets", [["DPYD", "rs1", "", "approve", "", "", "", ""]])
    with pytest.raises(ConversionError, match="without signature"):
        convert_workbook(_wb(tmp_path, sheets))


def test_conflicting_rows_refused(tmp_path):
    sheets = _with("explicit_dose_confirmations", [
        ["55", "REDUCE", "approve", *SIG],
        ["55", "REDUCE", "reject", *SIG],
    ])
    with pytest.raises(ConversionError, match="conflicting decisions"):
        convert_workbook(_wb(tmp_path, sheets))


def test_policy_row_requires_enable_or_keep_off(tmp_path):
    sheets = _with("policy_decisions", [
        ["complementary_keys_policy", "OFF", "details", "approve", *SIG],
    ])
    with pytest.raises(ConversionError, match="must be 'enable' or 'keep off'"):
        convert_workbook(_wb(tmp_path, sheets))


def test_policy_enable_emits_policy_decision_row(tmp_path):
    sheets = _with("policy_decisions", [
        ["complementary_keys_policy", "OFF", "details", "enable", *SIG],
        ["specificity_precedence_policy", "OFF", "details", "keep off", *SIG],
        ["rule_284_scope", "284 scope", "details", "approve", *SIG],
    ])
    out = tmp_path / "approvals.csv"
    summary = convert_workbook(_wb(tmp_path, sheets), write=True, output_path=out)
    assert summary["emitted_rows"] == 3
    text = out.read_text(encoding="utf-8")
    assert "policy_decision,complementary_keys_policy,approve" in text
    assert "policy_decision,specificity_precedence_policy,reject" in text
    assert "rule_approval,284,approve" in text


def test_signed_tiered_row_emitted(tmp_path):
    sheets = _with("tiered_minimum_sets", [["DPYD", "rs1;rs2", "", "approve", *SIG]])
    out = tmp_path / "approvals.csv"
    summary = convert_workbook(_wb(tmp_path, sheets), write=True, output_path=out)
    assert summary["emitted_rows"] == 1
    assert "minimum_set_approval,DPYD,approve" in out.read_text(encoding="utf-8")
