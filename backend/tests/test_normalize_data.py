from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from scripts import normalize_data  # noqa: E402


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("Level A", "A"),
        ("Level B", "B"),
        ("Level C", "C"),
        ("Level A/B (DPWG)", "A/B"),
        ("Level A (Class A)", "A"),
        ("A", "A"),
        ("B/C", "B/C"),
        ("Retired", "Retired"),
        (" A ", "A"),
        (None, None),
    ],
)
def test_canonical_cpic_level(raw, expected):
    assert normalize_data.canonical_cpic_level(raw) == expected


@pytest.mark.parametrize(
    "chromosome,chrom,cytoband",
    [
        ("4q22.1", "4", "q22.1"),
        ("chr4", "4", None),
        ("chr10", "10", None),
        ("10q23.33", "10", "q23.33"),
        ("chrX", "X", None),
        ("chrM", "MT", None),
        ("19q13.2", "19", "q13.2"),
        (None, None, None),
        ("", None, None),
        ("unknown-band", None, None),
    ],
)
def test_extract_chrom_and_cytoband(chromosome, chrom, cytoband):
    assert normalize_data.extract_chrom(chromosome) == chrom
    assert normalize_data.extract_cytoband(chromosome) == cytoband


@pytest.mark.parametrize(
    "symbol,expected",
    [
        ("CYP2C9", True),
        ("HLA-B", True),
        ("DPYD", True),
        ("HLA-B*57:01", False),
        ("HLA-B*57:01 proxy", False),
        ("HLA-B*15:02", False),
        ("", False),
        (None, False),
    ],
)
def test_symbol_is_gene(symbol, expected):
    assert normalize_data.symbol_is_gene(symbol) is expected


def test_placeholder_columns_excludes_legitimate_none_category():
    # fda_label_flag='none' (1,950 rows) is a real category, not a placeholder.
    rules = normalize_data.PLACEHOLDER_NULL_COLUMNS["public.master_pgx_rules"]
    assert "fda_label_flag" not in rules
    assert "none" not in normalize_data.PLACEHOLDER_TOKENS


def test_list_steps_cli(capsys):
    assert normalize_data.main(["--list-steps"]) == 0
    output = capsys.readouterr().out
    assert "sample_genotype_records" in output
    assert "QUARANTINE" not in output  # steps text avoids shouting; quarantine mentioned lower-case
    assert "quarantine" in output


def test_sample_model_requires_declared_genome_build():
    from sqlalchemy import CheckConstraint

    from app.models import Sample

    checks = {
        constraint.name: str(constraint.sqltext)
        for constraint in Sample.__table__.constraints
        if isinstance(constraint, CheckConstraint)
    }
    build_check = checks["ck_samples_genome_build"]
    assert "GRCh37" in build_check and "GRCh38" in build_check
    assert "unspecified" not in build_check


def test_persist_sample_rejects_undeclared_genome_build():
    from types import SimpleNamespace

    from app.services.pgx_coverage_service import persist_converted_sample_sync

    conversion = SimpleNamespace(genome_build="unspecified")
    with pytest.raises(ValueError, match="genome_build must be declared"):
        persist_converted_sample_sync(
            object(),
            organization_id="org-test",
            uploaded_by_user_id=None,
            patient_id=None,
            filename="sample.csv",
            conversion=conversion,
        )


def test_master_pgx_rule_classification_is_nullable():
    from app.models import MasterPGXRule

    column = MasterPGXRule.__table__.columns["classification"]
    assert column.nullable is True


def test_fk_index_name_is_deterministic_and_safe():
    name = normalize_data.fk_index_name("public.sample_genotype_records", ["sample_id"])
    assert name == "idx_fk_public_sample_genotype_records_sample_id"
    long_name = normalize_data.fk_index_name("public.clinpgx_summary_ann_evidence", ["evidence_id", "guideline_id"])
    assert len(long_name) <= 60
    assert long_name.startswith("idx_fk_")


def test_resolve_dsn_prefers_env(monkeypatch):
    monkeypatch.setenv("PGX_DQ_DSN", "postgresql+psycopg2://u:p@host:5432/db")
    assert normalize_data.resolve_dsn(None) == "postgresql://u:p@host:5432/db"
    assert normalize_data.resolve_dsn("postgresql://cli@host/db") == "postgresql://cli@host/db"
