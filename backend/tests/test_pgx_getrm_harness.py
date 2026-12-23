from __future__ import annotations

import csv
import json
import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.pgx_engine_service import analyze, validate_analysis_consistency
from app.services.pgx_parser_service import parse_genome_file

SCHEMA_DOC = Path(__file__).with_name("GETRM_SCHEMA.md")
DEFAULT_GETRM_CSV = BACKEND_DIR / "data" / "getrm_reference_samples.csv"


def _load_getrm_rows(csv_path: Path) -> list[dict]:
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def test_getrm_schema_documentation_present():
    assert SCHEMA_DOC.exists()
    content = SCHEMA_DOC.read_text(encoding="utf-8")
    for required_col in (
        "sample_id",
        "gene",
        "expected_diplotype",
        "expected_phenotype",
        "genome_build",
        "source_citation",
        "genotypes_json",
    ):
        assert required_col in content


def test_getrm_reference_csv_harness():
    target = Path(os.getenv("PGX_GETRM_CSV", str(DEFAULT_GETRM_CSV)))
    if not target.exists():
        pytest.skip(f"External CDC GeT-RM CSV not supplied at {target}; see GETRM_SCHEMA.md")

    rows = _load_getrm_rows(target)
    assert len(rows) > 0, f"GeT-RM CSV {target} has 0 rows"

    mismatches: list[str] = []
    for row in rows:
        sample_id = row["sample_id"]
        gene = row["gene"]
        exp_phen = row["expected_phenotype"].strip()
        build = row.get("genome_build") or "unspecified"
        gt_map = json.loads(row["genotypes_json"])
        csv_lines = ["rsid,genotype"] + [f"{k},{v}" for k, v in gt_map.items()]
        payload = ("\n".join(csv_lines) + "\n").encode("utf-8")
        pr = parse_genome_file(payload, f"{sample_id}_{gene}.csv", dosage_build=build)
        res = analyze(pr)
        errs = validate_analysis_consistency(res)
        if errs:
            mismatches.append(f"{sample_id} {gene}: validation_errors={errs}")
        gr = next((g for g in res.gene_results if g.gene == gene), None)
        if gr is None:
            mismatches.append(f"{sample_id} {gene}: gene missing")
            continue
        if exp_phen and gr.phenotype != exp_phen:
            mismatches.append(f"{sample_id} {gene}: expected={exp_phen!r} got={gr.phenotype!r} (dip={gr.diplotype!r})")

    assert mismatches == [], "GeT-RM reference mismatches:\n" + "\n".join(mismatches)
