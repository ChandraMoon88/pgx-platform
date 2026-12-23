"""Round 19 audit & safety contract tests (Tasks 3 & 4).

Strictly generic synthetic inputs (never depends on sample genotype CSVs).
Zero database writes.
"""

from __future__ import annotations

import ast
import re
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.pgx_allele_caller import (  # noqa: E402
    AlleleDefinition,
    CanonicalVariantCall,
    PhenotypeRule,
    call_gene,
)
from app.services.pgx_report_engine import (  # noqa: E402
    _shared_status_label,
    build_shared_report_model,
)

EXPECTED_NOT_ASSESSED_LABELS: frozenset[str] = frozenset(
    {
        "More data needed",
        "Not on panel",
        "Encoding unverified",
        "Awaiting review",
        "Not covered by this knowledge base",
    }
)
EXPECTED_ALL_NON_DECISION_LABELS: frozenset[str] = EXPECTED_NOT_ASSESSED_LABELS | {
    "No guideline action on file"
}


def _extract_python_status_labels() -> set[str]:
    """AST-extract every literal status label returned by _shared_status_label."""
    src = (BACKEND_DIR / "app" / "services" / "pgx_report_engine.py").read_text(encoding="utf-8")
    tree = ast.parse(src)
    labels: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef) and node.name == "_shared_status_label":
            for inner in ast.walk(node):
                if isinstance(inner, ast.Return) and isinstance(inner.value, ast.Tuple) and inner.value.elts:
                    first = inner.value.elts[0]
                    if isinstance(first, ast.Constant) and isinstance(first.value, str):
                        labels.add(first.value)
            break
    return labels


def _extract_js_status_labels() -> set[str]:
    """Extract every literal label returned by nonDecisionStatus in decisionDisplay.js."""
    src = (REPO_ROOT / "frontend" / "src" / "Pharmaco" / "presentation" / "decisionDisplay.js").read_text(
        encoding="utf-8"
    )
    m = re.search(r"export function nonDecisionStatus\(drug\)\s*\{(.*?)\n\}", src, re.S)
    assert m, "nonDecisionStatus function not found in decisionDisplay.js"
    body = m.group(1)
    return set(re.findall(r'label:\s*"([^"]+)"', body))


def test_task3_all_four_ui_pdf_labels_map_to_not_assessed_exhaustively():
    # 1. Exhaustive guard: neither backend nor frontend may add a new non-decision label
    #    without updating this test.
    py_labels = _extract_python_status_labels()
    js_labels = _extract_js_status_labels()
    assert py_labels == EXPECTED_ALL_NON_DECISION_LABELS, (
        f"Unexpected Python _shared_status_label set: {sorted(py_labels)} vs {sorted(EXPECTED_ALL_NON_DECISION_LABELS)}"
    )
    assert js_labels == EXPECTED_ALL_NON_DECISION_LABELS, (
        f"Unexpected JS nonDecisionStatus label set: {sorted(js_labels)} vs {sorted(EXPECTED_ALL_NON_DECISION_LABELS)}"
    )

    # 2. Runtime verification: every one of the 4 UI/PDF labels maps strictly to three_state='Not assessed'
    payload = {
        "gene_results": [
            {"gene_symbol": "GENE_MISS", "state": "indeterminate", "total_panel_snps": 4, "missing_loci": ["rs1"]},
            {"gene_symbol": "GENE_UNCOV", "state": "not covered", "total_panel_snps": 0},
            {"gene_symbol": "GENE_CALLED", "state": "called", "display_diplotype": "*1/*1", "display_phenotype": "Normal"},
        ],
        "drug_results": [
            {"canonical_drug_id": 1, "drug_name": "DrugMoreMissing", "tier": None, "reason_code": "REQUIRED_VARIANT_MISSING", "related_genes": ["GENE_MISS"]},
            {"canonical_drug_id": 2, "drug_name": "DrugMoreAmbig", "tier": None, "reason_code": "AMBIGUOUS_DIPLOTYPE", "related_genes": ["GENE_MISS"]},
            {"canonical_drug_id": 3, "drug_name": "DrugMoreSex", "tier": None, "reason_code": "SEX_REQUIRED_X_LINKED", "related_genes": ["G6PD"]},
            {"canonical_drug_id": 4, "drug_name": "DrugMoreHla", "tier": None, "reason_code": "DIRECT_HLA_TYPING_REQUIRED", "related_genes": ["HLA-B"]},
            {"canonical_drug_id": 5, "drug_name": "DrugNotPanel", "tier": None, "reason_code": "GENE_NOT_ON_PANEL", "related_genes": ["GENE_UNCOV"]},
            {"canonical_drug_id": 6, "drug_name": "DrugNotAssay", "tier": None, "reason_code": "NOT_ASSAYABLE_VARIANT", "related_genes": ["GENE_UNCOV"]},
            {"canonical_drug_id": 7, "drug_name": "DrugEncUnver", "tier": None, "withheld_pending_verification": True, "unverified_rsids": ["rs2"], "related_genes": ["GENE_MISS"]},
            {"canonical_drug_id": 8, "drug_name": "DrugAwaitDraft", "tier": None, "reason_code": "RULES_WITHHELD_DRAFT", "related_genes": []},
            {"canonical_drug_id": 9, "drug_name": "DrugAwaitNoTier", "tier": None, "reason_code": "RULES_WITHHELD_NO_TIER", "related_genes": []},
            {"canonical_drug_id": 10, "drug_name": "DrugNoAction", "tier": None, "state": "Evidence only (no dosing rule)", "related_genes": ["GENE_CALLED"], "has_cpic_ab_pair": False},
            {"canonical_drug_id": 11, "drug_name": "DrugStandard", "tier": "Standard", "related_genes": ["GENE_CALLED"]},
            {"canonical_drug_id": 12, "drug_name": "DrugCpicABNoRule", "tier": None, "state": "Evidence only (no dosing rule)", "related_genes": ["GENE_CALLED"], "has_cpic_ab_pair": True},
        ],
        "specialty_directory": [
            {"specialty_id": "test", "specialty_name": "Test", "sort_order": 1, "drugs": [{"canonical_drug_id": i} for i in range(1, 13)]}
        ],
    }
    rows = {r["drug_name"]: r for r in build_shared_report_model(payload)["specialty_tables"][0]["rows"]}

    seen_not_assessed_labels: set[str] = set()
    for name, row in rows.items():
        if name == "DrugStandard":
            assert row["three_state"] == "Standard"
            assert row["status_label"] == "Standard"
        elif name == "DrugNoAction":
            assert row["three_state"] == "No guideline action on file"
            assert row["status_label"] == "No guideline action on file"
        else:
            assert row["three_state"] == "Not assessed", f"{name} expected 'Not assessed', got {row['three_state']!r}"
            assert row["status_label"] in EXPECTED_NOT_ASSESSED_LABELS
            seen_not_assessed_labels.add(row["status_label"])

    assert seen_not_assessed_labels == EXPECTED_NOT_ASSESSED_LABELS

    # 3. Guardrail: check-banned-strings.mjs remains intact and still bans "Not assessed"
    guard_src = (REPO_ROOT / "frontend" / "scripts" / "check-banned-strings.mjs").read_text(encoding="utf-8")
    assert '"Not assessed"' in guard_src


def _generic_g6pd_fixture():
    """Generic synthetic G6PD definitions matching CPIC function-pair classes."""
    alleles = [
        AlleleDefinition(1, "G6PD", "B", "IV/Normal", 1.0, True, False, ()),
        AlleleDefinition(2, "G6PD", "A-", "III/Deficient", 0.1, False, False, (("rs_g6pd_def_iii", "T"),)),
        AlleleDefinition(3, "G6PD", "Med", "II/Deficient", 0.0, False, False, (("rs_g6pd_def_ii", "A"),)),
        AlleleDefinition(4, "G6PD", "Unc", "Uncertain Function", None, False, False, (("rs_g6pd_unc", "G"),)),
    ]
    pheno_rules = [
        PhenotypeRule("G6PD", "function_pair", "Normal", function_pair="IV/Normal+IV/Normal"),
        PhenotypeRule("G6PD", "function_pair", "Deficient", function_pair="III/Deficient+III/Deficient"),
        PhenotypeRule("G6PD", "function_pair", "Deficient", function_pair="II/Deficient+II/Deficient"),
        PhenotypeRule("G6PD", "function_pair", "Variable", function_pair="III/Deficient+IV/Normal"),
        PhenotypeRule("G6PD", "function_pair", "Variable", function_pair="II/Deficient+IV/Normal"),
        PhenotypeRule("G6PD", "function_pair", "Indeterminate", function_pair="IV/Normal+Uncertain Function"),
        PhenotypeRule("G6PD", "function_pair", "Indeterminate", function_pair="III/Deficient+Uncertain Function"),
    ]
    return alleles, pheno_rules


def test_task4_g6pd_het_female_and_uncertain_never_resolve_to_normal_or_deficient():
    alleles, pheno_rules = _generic_g6pd_fixture()

    # Heterozygous female: one Normal allele (B) + one Deficient allele (A-)
    obs_het_iii = {
        "rs_g6pd_def_iii": CanonicalVariantCall("rs_g6pd_def_iii", "C", "T", "called"),
        "rs_g6pd_def_ii": CanonicalVariantCall("rs_g6pd_def_ii", "G", "G", "called"),
        "rs_g6pd_unc": CanonicalVariantCall("rs_g6pd_unc", "A", "A", "called"),
    }
    res_het = call_gene("G6PD", alleles, obs_het_iii, pheno_rules)
    assert res_het.phenotype == "Variable"
    assert res_het.phenotype not in ("Normal", "Deficient", "Deficient with CNSHA")

    # Heterozygous female with Class II Deficient allele + Normal allele
    obs_het_ii = {
        "rs_g6pd_def_iii": CanonicalVariantCall("rs_g6pd_def_iii", "C", "C", "called"),
        "rs_g6pd_def_ii": CanonicalVariantCall("rs_g6pd_def_ii", "G", "A", "called"),
        "rs_g6pd_unc": CanonicalVariantCall("rs_g6pd_unc", "A", "A", "called"),
    }
    res_het_ii = call_gene("G6PD", alleles, obs_het_ii, pheno_rules)
    assert res_het_ii.phenotype == "Variable"
    assert res_het_ii.phenotype not in ("Normal", "Deficient", "Deficient with CNSHA")

    # Uncertain / non-callable allele
    obs_unc = {
        "rs_g6pd_def_iii": CanonicalVariantCall("rs_g6pd_def_iii", "C", "C", "called"),
        "rs_g6pd_def_ii": CanonicalVariantCall("rs_g6pd_def_ii", "G", "G", "called"),
        "rs_g6pd_unc": CanonicalVariantCall("rs_g6pd_unc", "A", "G", "called"),
    }
    res_unc = call_gene("G6PD", alleles, obs_unc, pheno_rules)
    assert res_unc.phenotype == "Indeterminate"
    assert res_unc.phenotype not in ("Normal", "Deficient", "Deficient with CNSHA")

    # Missing defining locus -> non-callable (Indeterminate)
    obs_missing = {
        "rs_g6pd_def_iii": CanonicalVariantCall("rs_g6pd_def_iii", "C", "C", "called"),
    }
    res_missing = call_gene("G6PD", alleles, obs_missing, pheno_rules)
    assert res_missing.status != "called"
    assert res_missing.phenotype not in ("Normal", "Deficient", "Deficient with CNSHA")


def test_task4_g6pd_variable_phenotype_must_produce_more_data_needed():
    payload = {
        "gene_results": [
            {"gene_symbol": "G6PD", "state": "called", "diplotype": "B/A-", "display_phenotype": "Variable"},
        ],
        "drug_results": [
            {"canonical_drug_id": 406, "drug_name": "Primaquine", "tier": None, "related_genes": ["G6PD"], "matched_rules": []},
        ],
        "specialty_directory": [
            {"specialty_id": "infections", "specialty_name": "Anti-microbials", "sort_order": 10, "drugs": [{"canonical_drug_id": 406}]},
        ],
    }
    row = build_shared_report_model(payload)["specialty_tables"][0]["rows"][0]
    assert row["three_state"] == "Not assessed"
    assert row["status_label"] == "More data needed"


def test_task_a_generic_non_callable_gene_phenotypes_never_fall_through():
    """Generic (non-G6PD) genes with Variable, Indeterminate, or requires_enzyme_assay
    must always resolve to three_state='Not assessed' and label='More data needed'."""
    payload = {
        "gene_results": [
            {"gene_symbol": "GENE_VAR", "state": "called", "diplotype": "*1/*x", "display_phenotype": "Variable"},
            {"gene_symbol": "GENE_IND", "state": "called", "diplotype": "*1/*u", "display_phenotype": "Indeterminate"},
            {"gene_symbol": "GENE_ENZ", "state": "called", "diplotype": "*1/*a", "display_phenotype": "Possible Activity", "requires_enzyme_assay": True},
            {"gene_symbol": "GENE_OK", "state": "called", "diplotype": "*1/*1", "display_phenotype": "Normal Metabolizer"},
        ],
        "drug_results": [
            {"canonical_drug_id": 101, "drug_name": "DrugAlpha", "tier": None, "related_genes": ["GENE_VAR"], "matched_rules": []},
            {"canonical_drug_id": 102, "drug_name": "DrugBeta", "tier": None, "related_genes": ["GENE_IND"], "matched_rules": []},
            {"canonical_drug_id": 103, "drug_name": "DrugGamma", "tier": None, "related_genes": ["GENE_ENZ"], "matched_rules": []},
            {"canonical_drug_id": 104, "drug_name": "DrugDelta", "tier": None, "related_genes": ["GENE_OK"], "matched_rules": [], "requires_enzyme_assay": True},
            {"canonical_drug_id": 105, "drug_name": "DrugNoAction", "tier": None, "related_genes": ["GENE_OK"], "matched_rules": []},
            {"canonical_drug_id": 106, "drug_name": "DrugMixed", "tier": None, "related_genes": ["GENE_OK", "GENE_VAR"], "matched_rules": []},
        ],
        "specialty_directory": [
            {
                "specialty_id": "generic",
                "specialty_name": "Generic",
                "sort_order": 1,
                "drugs": [{"canonical_drug_id": i} for i in range(101, 107)],
            }
        ],
    }
    rows = {r["drug_name"]: r for r in build_shared_report_model(payload)["specialty_tables"][0]["rows"]}
    for must_block in ("DrugAlpha", "DrugBeta", "DrugGamma", "DrugDelta", "DrugMixed"):
        assert rows[must_block]["three_state"] == "Not assessed", must_block
        assert rows[must_block]["status_label"] == "More data needed", must_block
    assert "enzyme activity assay" in rows["DrugGamma"]["directive_text"].lower()
    assert "enzyme activity assay" in rows["DrugDelta"]["directive_text"].lower()
    assert rows["DrugNoAction"]["three_state"] == "No guideline action on file"
    assert rows["DrugNoAction"]["status_label"] == "No guideline action on file"
