"""Database-backed golden PGx reference verification runner (no hardcoded cases)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.services import pgx_engine_service
from app.services.pgx_db_reference import load_golden_reference_cases
from app.services.pgx_parser_service import parse_genome_file


@dataclass(frozen=True)
class GoldenCase:
    case_id: str
    tsv_lines: tuple[str, ...]
    medications: tuple[str, ...]
    expected_genes: dict[str, tuple[str, str]]
    expected_drugs: dict[str, str]


def get_golden_cpic_cases() -> tuple[GoldenCase, ...]:
    rows = load_golden_reference_cases()
    return tuple(
        GoldenCase(
            case_id=r["case_id"],
            tsv_lines=tuple(r["tsv_lines"] or []),
            medications=tuple(r["medications"] or []),
            expected_genes={g: (v[0], v[1]) for g, v in (r["expected_genes"] or {}).items()},
            expected_drugs=dict(r["expected_drugs"] or {}),
        )
        for r in rows
    )


def run_golden_pgx_suite() -> dict[str, Any]:
    cases = get_golden_cpic_cases()
    passed = 0
    details: list[dict[str, Any]] = []
    for case in cases:
        content = ("\n".join(case.tsv_lines) + "\n").encode("utf-8")
        parsed = parse_genome_file(content, f"{case.case_id}.tsv", dosage_build="GRCh37")
        res = pgx_engine_service.analyze(parsed, current_medications=list(case.medications))
        gene_by_sym = {gr.gene: gr for gr in res.gene_results}
        rec_by_drug = {}
        for row in (res.full_recommendation_table or []):
            dname = str(row.get("drug") or "").strip().lower()
            if dname:
                rec_by_drug.setdefault(dname, []).append(row)
        gene_ok = True
        for gsym, (exp_dip, exp_pheno) in case.expected_genes.items():
            gr = gene_by_sym.get(gsym)
            if not gr or gr.diplotype != exp_dip or gr.phenotype != exp_pheno:
                gene_ok = False
        drug_ok = True
        for dname, exp_rec in case.expected_drugs.items():
            rows = rec_by_drug.get(dname.lower(), [])
            if not any(str(exp_rec).lower() in str(r.get("recommendation_type") or "").lower() for r in rows):
                drug_ok = False
        ok = gene_ok and drug_ok
        if ok:
            passed += 1
        details.append({"case_id": case.case_id, "passed": ok, "gene_ok": gene_ok, "drug_ok": drug_ok})
    return {
        "total": len(cases),
        "passed": passed,
        "failed": len(cases) - passed,
        "all_passed": passed == len(cases),
        "cases": details,
    }


def __getattr__(name: str):
    if name == "GOLDEN_CPIC_CASES":
        return get_golden_cpic_cases()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
