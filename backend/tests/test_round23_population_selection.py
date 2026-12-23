"""Round 23 Task B tests: population-selection safety with synthetic drugs & patients."""

from __future__ import annotations

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.pgx_report_engine import (  # noqa: E402
    PgxRuleEntry,
    _rule_matches_patient_population,
    _select_matched_rules,
)


def _mk_pop_rule(
    rule_id: int,
    gene: str,
    drug: str,
    tier: str,
    rec_key: str,
    action: str,
    *,
    population: str = "general",
    population_group: str = "general",
    indication: str | None = None,
):
    return PgxRuleEntry(
        rule_id=rule_id,
        gene_symbol=gene,
        drug_name=drug,
        canonical_drug_id=999,
        allele_or_phenotype="Poor Metabolizer",
        normalized_phenotypes=("Poor Metabolizer",),
        condition_spec=None,
        recommendation_key=rec_key,
        tier=tier,
        severity="Major" if rec_key != "STANDARD" else "Minimal",
        classification="Strong",
        evidence_level="Level A",
        fda_label_flag="none",
        cpic_level="A",
        dpwg_level=None,
        source_authority="CPIC",
        source_version="synth",
        source_passage=None,
        action=action,
        rationale=None,
        approval_status="approved",
        population=population,
        population_group=population_group,
        indication=indication,
    )


def test_child_never_receives_adult_only_rule():
    adult_rule = _mk_pop_rule(1, "CYPX", "SynthDrug", "Reduced Dose", "REDUCE", "Adult 50% reduction", population="adults", population_group="adult")
    ok_child, _ = _rule_matches_patient_population(adult_rule, patient_age=10.0)
    ok_adult, lbl_adult = _rule_matches_patient_population(adult_rule, patient_age=35.0)
    assert ok_child is False
    assert ok_adult is True
    assert lbl_adult == "adult"


def test_unknown_age_returns_both_adult_and_pediatric_and_withholds_disagreement():
    r_adult = _mk_pop_rule(1, "CYPX", "SynthDrug", "Toxicity", "TOXICITY", "Avoid in adults", population="adults", population_group="adult")
    r_ped = _mk_pop_rule(2, "CYPX", "SynthDrug", "Reduced Dose", "REDUCE", "Reduce in children", population="pediatrics", population_group="pediatric")

    ok1, lbl1 = _rule_matches_patient_population(r_adult, patient_age=None)
    ok2, lbl2 = _rule_matches_patient_population(r_ped, patient_age=None)
    assert ok1 is True and "population not specified" in lbl1
    assert ok2 is True and "population not specified" in lbl2

    kept, conflicts = _select_matched_rules([(r_adult, "a", lbl1), (r_ped, "b", lbl2)], patient_indication=None, patient_ancestry=None)
    assert kept == [], "Must not silently pick first or most severe when populations disagree"
    assert len(conflicts) == 2


def test_unknown_context_does_not_let_indication_specific_outrank_general():
    r_gen = _mk_pop_rule(10, "CYPX", "SynthPlatelet", "Standard", "STANDARD", "Standard dose", population="general")
    r_pci = _mk_pop_rule(11, "CYPX", "SynthPlatelet", "Lack of Efficacy", "LACK OF EFFICACY", "Alternative for ACS/PCI", population="CVI ACS PCI")
    r_nvi = _mk_pop_rule(12, "CYPX", "SynthPlatelet", "Reduced Dose", "REDUCE", "Alternative for NVI", population="NVI")

    # Unknown context: all stay at specificity 0 -> must NOT silently pick ACS/PCI over general!
    kept, conflicts = _select_matched_rules(
        [(r_gen, "a", "general"), (r_pci, "b", "CVI ACS PCI (population not specified)"), (r_nvi, "c", "NVI (population not specified)")],
        patient_indication=None,
        patient_ancestry=None,
    )
    assert kept == []
    assert {c[0].population for c in conflicts} == {"general", "CVI ACS PCI", "NVI"}

    # Explicit matching context raises specificity -> selects the matching rule cleanly
    kept_match, conflicts_match = _select_matched_rules(
        [(r_gen, "a", "general"), (r_pci, "b", "CVI ACS PCI"), (r_nvi, "c", "NVI")],
        patient_indication=None,
        patient_ancestry="CVI ACS PCI",
    )
    assert conflicts_match == []
    assert len(kept_match) == 1
    assert kept_match[0][0].population == "CVI ACS PCI"


def test_multi_population_standard_phrasing_never_silently_picks_first():
    r1 = _mk_pop_rule(21, "CYPA", "SynthMulti", "Standard", "STANDARD", "Standard adult text", population="adults", population_group="adult")
    r2 = _mk_pop_rule(22, "CYPB", "SynthMulti", "Standard", "STANDARD", "Standard pediatric text", population="pediatrics", population_group="pediatric")
    kept, conflicts = _select_matched_rules(
        [(r1, "a", "adult (population not specified)"), (r2, "b", "pediatric (population not specified)")],
        patient_indication=None,
        patient_ancestry=None,
    )
    assert kept == []
    assert len(conflicts) == 2
