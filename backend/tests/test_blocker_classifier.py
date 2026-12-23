"""Phase 1: blocker classifier assigns exactly one root cause (synthetic facts)."""

import pytest

from app.services.pgx_blocker_classifier import (
    ALL_ROOT_CAUSES,
    DATA_MISSING_IN_FILE,
    ENCODING_UNVERIFIED,
    ENGINE_GUARD,
    GENE_DEFINITION_MISSING,
    ID_MISMATCH,
    PHENOTYPE_MAP_MISSING,
    POPULATION_MISMATCH,
    RULE_KEY_INCOMPLETE,
    RULE_MISSING_IN_KB,
    RULE_NOT_APPROVED,
    STRICT_REQUIRED_SET,
    classify_drug_blocker,
    classify_gene_blocker,
    summarize_blockers,
)

BASE_GENE = {
    "gene_symbol": "CYP2D6",
    "has_allele_definitions": True,
    "has_phenotype_map": True,
    "present_rsids": ["rs1065852"],
    "missing_rsids": [],
    "no_call_rsids": [],
}


def test_all_eleven_categories_reachable_from_gene_facts():
    cases = [
        ({"id_mismatch_details": ["file id rsX retired alias of defining rs1"]}, ID_MISMATCH),
        ({"encoding_unverified_rsids": ["rs1"]}, ENCODING_UNVERIFIED),
        ({"strand_ambiguous_rsids": ["rs1"]}, ENCODING_UNVERIFIED),
        ({"has_allele_definitions": False}, GENE_DEFINITION_MISSING),
        ({"has_phenotype_map": False}, PHENOTYPE_MAP_MISSING),
        ({"guard": "sex_required"}, ENGINE_GUARD),
        ({"guard": "direct_hla_typing_required"}, ENGINE_GUARD),
        (
            {"missing_rsids": ["rs5030867"], "rare_missing_rsids": ["rs5030867"]},
            STRICT_REQUIRED_SET,
        ),
        ({"missing_rsids": ["rs1065852"]}, DATA_MISSING_IN_FILE),
        ({"present_rsids": []}, DATA_MISSING_IN_FILE),
        (
            {"ambiguous_phenotypes": ["Poor Metabolizer", "Normal Metabolizer"]},
            DATA_MISSING_IN_FILE,
        ),
    ]
    for override, expected in cases:
        cause, details = classify_gene_blocker({**BASE_GENE, **override})
        assert cause == expected, override
        assert details.strip()


def test_drug_causes_when_genes_called():
    no_genes_blocked: dict[str, str] = {}
    base = {"drug_name": "Exampledrug", "related_genes": ["CYP2D6"], "gene_phenotype": "Poor Metabolizer"}

    cause, _ = classify_drug_blocker(
        {**base, "rule_facts": {"key_incomplete": True}}, no_genes_blocked
    )
    assert cause == RULE_KEY_INCOMPLETE

    cause, _ = classify_drug_blocker(
        {**base, "rule_facts": {"draft_with_key": True, "any_rule": True}}, no_genes_blocked
    )
    assert cause == RULE_NOT_APPROVED

    cause, _ = classify_drug_blocker(
        {**base, "rule_facts": {"approved_with_key": True, "population_mismatch": True}},
        no_genes_blocked,
    )
    assert cause == POPULATION_MISMATCH

    cause, _ = classify_drug_blocker(
        {**base, "rule_facts": {"any_rule": False}}, no_genes_blocked
    )
    assert cause == RULE_MISSING_IN_KB

    cause, _ = classify_drug_blocker(
        {**base, "reason_code": "DIRECT_HLA_TYPING_REQUIRED", "rule_facts": {}},
        no_genes_blocked,
    )
    assert cause == ENGINE_GUARD


def test_drug_propagates_blocked_gene_cause_first():
    cause, details = classify_drug_blocker(
        {"drug_name": "Codeine", "related_genes": ["CYP2D6"], "rule_facts": {"draft_with_key": True}},
        {"CYP2D6": STRICT_REQUIRED_SET},
    )
    assert cause == STRICT_REQUIRED_SET
    assert "CYP2D6" in details


def test_every_category_constant_is_valid_and_summarised():
    assert len(ALL_ROOT_CAUSES) == 11
    rows = [
        {"gene": "CYP2D6", "drug": "", "root_cause": STRICT_REQUIRED_SET},
        {"gene": "CYP2D6", "drug": "Codeine", "root_cause": STRICT_REQUIRED_SET},
        {"gene": "VKORC1", "drug": "Warfarin", "root_cause": RULE_MISSING_IN_KB},
    ]
    summary = summarize_blockers(rows)
    assert summary[STRICT_REQUIRED_SET]["distinct_drugs_blocked"] == 1
    assert summary[RULE_MISSING_IN_KB]["drug_rows"] == 1
    assert all(c in ALL_ROOT_CAUSES for c in summary)


@pytest.mark.parametrize("cause", ALL_ROOT_CAUSES)
def test_cause_names_are_uppercase_tokens(cause):
    assert cause == cause.upper() and " " not in cause
