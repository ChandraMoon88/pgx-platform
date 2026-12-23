from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from scripts import check_data_quality as dq  # noqa: E402


def _col(data_type: str = "text", nulls: int = 0, pct: float = 0.0) -> dict:
    return {"data_type": data_type, "null_count": nulls, "null_pct": pct}


def _table(rows: int, columns: dict | None = None) -> dict:
    return {"row_count": rows, "columns": columns or {}}


# ---------------------------------------------------------------------------
# Registry / shipped assets / CLI
# ---------------------------------------------------------------------------


def test_registry_ids_are_unique_and_well_formed():
    ids = [spec.id for spec in dq.CHECKS]
    assert len(ids) == len(set(ids))
    assert len(ids) >= 30
    allowed_categories = {"structure", "integrity", "genotype", "categories", "reference", "contract", "monitoring"}
    for spec in dq.CHECKS:
        assert spec.category in allowed_categories
        assert spec.id.split(".", 1)[0] == spec.category
        assert spec.owner
        assert spec.title


def test_expected_key_checks_are_registered():
    ids = {spec.id for spec in dq.CHECKS}
    expected = {
        "integrity.genotype_calls_orphan_samples",
        "integrity.genotype_plus_minus_orphan_samples",
        "genotype.sample_genome_build",
        "genotype.calls_encoding_mix",
        "genotype.plus_minus_allele_encoding",
        "genotype.allele_frequency_range",
        "categories.master_genes_cpic_level_taxonomy",
        "reference.active_release_exists",
        "contract.allowed_values",
        "monitoring.row_count_anomalies",
        "monitoring.null_jumps",
    }
    assert expected <= ids


def test_list_checks_cli(capsys):
    assert dq.main(["--list-checks"]) == 0
    output = capsys.readouterr().out
    assert "integrity.genotype_calls_orphan_samples" in output
    assert "monitoring.null_jumps" in output


def test_unknown_check_filter_exits_without_connecting(capsys):
    assert dq.main(["--only", "does-not-exist"]) == 2
    assert "no checks match" in capsys.readouterr().err


def test_resolve_dsn_prefers_cli_then_env(monkeypatch):
    monkeypatch.setenv("PGX_DQ_DSN", "postgresql+psycopg2://env_user:pw@host:5432/db")
    assert dq._resolve_dsn(None) == "postgresql://env_user:pw@host:5432/db"
    assert (
        dq._resolve_dsn("postgresql+asyncpg://cli_user:pw@host:5432/db")
        == "postgresql://cli_user:pw@host:5432/db"
    )


def test_normalise_dsn_strips_sqlalchemy_drivers():
    for prefix in ("postgresql+psycopg2://", "postgresql+psycopg://", "postgresql+asyncpg://"):
        assert dq._normalise_dsn(prefix + "u:p@host:5432/db") == "postgresql://u:p@host:5432/db"
    assert dq._normalise_dsn("postgresql://u:p@host/db") == "postgresql://u:p@host/db"


# ---------------------------------------------------------------------------
# Pure comparison helpers
# ---------------------------------------------------------------------------


def test_compare_schemas_pass_and_drift():
    baseline = {"public.t": _table(10, {"id": _col("bigint"), "name": _col("text")})}
    live = {"public.t": _table(10, {"id": _col("bigint"), "name": _col("text")})}
    assert dq.compare_schemas(baseline, live).status == "pass"

    missing = dq.compare_schemas(baseline, {})
    assert missing.status == "fail"
    assert missing.details[0]["kind"] == "missing_table"

    missing_col = dq.compare_schemas(baseline, {"public.t": _table(10, {"id": _col("bigint")})})
    assert missing_col.status == "fail"
    assert missing_col.details[0]["kind"] == "missing_column"

    new_col = dq.compare_schemas(
        baseline, {"public.t": _table(10, {"id": _col("bigint"), "name": _col("text"), "extra": _col("text")})}
    )
    assert new_col.status == "warn"
    assert new_col.details[0]["kind"] == "new_column"

    new_table = dq.compare_schemas(baseline, {**live, "public.new": _table(1, {"id": _col("bigint")})})
    assert new_table.status == "warn"

    type_change = dq.compare_schemas(
        baseline, {"public.t": _table(10, {"id": _col("text"), "name": _col("text")})}
    )
    assert type_change.status == "warn"
    assert type_change.details[0]["kind"] == "type_change"


def test_compare_row_counts_empty_warn_pass_and_empty_baseline():
    baseline = {
        "public.emptied": _table(100),
        "public.grown": _table(100),
        "public.stable": _table(100),
        "public.small": _table(4),
        "public.new": _table(0),
    }
    live = {
        "public.emptied": _table(0),
        "public.grown": _table(130),
        "public.stable": _table(110),
        "public.small": _table(8),
        "public.new": _table(5),
    }
    outcome = dq.compare_row_counts(baseline, live, tolerance_pct=25.0, min_delta=5)
    assert outcome.status == "fail"
    assert outcome.observed["failures"] == 1
    assert outcome.observed["warnings"] == 2
    by_table = {item["table"]: item for item in outcome.details}
    assert by_table["public.emptied"]["reason"] == "table emptied"
    assert by_table["public.grown"]["reason"] == "row count change exceeds threshold"
    assert by_table["public.new"]["reason"] == "baseline-empty table now populated"
    assert "public.stable" not in by_table
    assert "public.small" not in by_table  # 4-row delta is below min_delta=5

    only_warning = dq.compare_row_counts(
        {"public.grown": _table(100)},
        {"public.grown": _table(130)},
        tolerance_pct=25.0,
        min_delta=5,
    )
    assert only_warning.status == "warn"

    clean = dq.compare_row_counts(
        {"public.stable": _table(100)},
        {"public.stable": _table(120)},
        tolerance_pct=25.0,
        min_delta=5,
    )
    assert clean.status == "pass"


def test_compare_null_fractions_detects_jumps_only_on_increase():
    baseline = {
        "public.t": _table(
            100,
            {
                "jumped": _col(nulls=2, pct=2.0),
                "mild": _col(nulls=0, pct=0.0),
                "improved": _col(nulls=30, pct=30.0),
                "zero": _col(nulls=0, pct=0.0),
            },
        )
    }
    live = {
        "public.t": _table(
            100,
            {
                "jumped": _col(nulls=20, pct=20.0),
                "mild": _col(nulls=5, pct=5.0),
                "improved": _col(nulls=10, pct=10.0),
                "zero": _col(nulls=0, pct=0.0),
            },
        )
    }
    outcome = dq.compare_null_fractions(baseline, live, threshold_pp=10.0)
    assert outcome.status == "warn"
    assert outcome.observed["columns_compared"] == 4
    assert [item["column"] for item in outcome.details] == ["jumped"]
    assert outcome.details[0]["delta_pp"] == 18.0

    clean = dq.compare_null_fractions(baseline, baseline, threshold_pp=10.0)
    assert clean.status == "pass"


# ---------------------------------------------------------------------------
# Genotype summary helpers
# ---------------------------------------------------------------------------


def test_call_encoding_summary_mixed_single_and_unrecognized():
    mixed = dq.summarize_call_encodings({"dosage_012": 570764, "allele_letters": 608, "no_call": 69})
    assert mixed.status == "fail"
    assert "Mixed genotype encodings" in mixed.summary
    assert mixed.observed["breakdown"]["dosage_012"] == 570764

    single = dq.summarize_call_encodings({"dosage_012": 100, "no_call": 2})
    assert single.status == "pass"
    assert "single genotype encoding" in single.summary

    unknown = dq.summarize_call_encodings(
        {"dosage_012": 10, "unrecognized": 2},
        [{"value": "HET", "rows": 2}],
    )
    assert unknown.status == "fail"
    assert "unrecognized" in unknown.summary
    assert unknown.details == [{"value": "HET", "rows": 2}]

    empty = dq.summarize_call_encodings({})
    assert empty.status == "pass"


def test_plus_minus_encoding_summary():
    mixed = dq.summarize_plus_minus_encodings({"base_pair": 639166, "indel": 10113, "no_call": 4748})
    assert mixed.status == "warn"
    assert "base-pair" in mixed.summary and "indel" in mixed.summary
    assert "no-call" in mixed.summary

    nocall_only = dq.summarize_plus_minus_encodings({"base_pair": 10, "no_call": 1})
    assert nocall_only.status == "warn"

    clean = dq.summarize_plus_minus_encodings({"base_pair": 100})
    assert clean.status == "pass"

    indel_only = dq.summarize_plus_minus_encodings({"indel": 100})
    assert indel_only.status == "pass"

    unknown = dq.summarize_plus_minus_encodings(
        {"base_pair": 10, "unrecognized": 1}, [{"value": "XY", "rows": 1}]
    )
    assert unknown.status == "fail"


def test_genome_build_summary():
    good = dq.summarize_genome_builds({"GRCh37": 5, "GRCh38": 18})
    assert good.status == "pass"
    assert good.observed["total_samples"] == 23

    bad = dq.summarize_genome_builds({"unspecified": 23})
    assert bad.status == "fail"
    assert "unspecified=23" in bad.summary

    mixed = dq.summarize_genome_builds({"GRCh38": 20, "unspecified": 3})
    assert mixed.status == "fail"

    empty = dq.summarize_genome_builds({})
    assert empty.status == "pass"
