"""Task C: generic rule precedence (synthetic rules only, no DB)."""

from app.services.pgx_report_engine import (
    PgxRuleEntry,
    _filter_explicit_over_allele,
    _filter_superset_rules,
    _rule_is_explicit_phenotype,
    _select_matched_rules,
)


def _rule(rid, gene, key, tier, cond=None, phenos=(), dose="dose"):
    return PgxRuleEntry(
        rule_id=rid, gene_symbol=gene, drug_name="SynthDrug", canonical_drug_id=999,
        allele_or_phenotype=",".join(phenos), normalized_phenotypes=tuple(phenos),
        condition_spec=cond, recommendation_key=key, tier=tier, severity="Major",
        classification="strong", evidence_level="Level 1A", fda_label_flag="none",
        cpic_level="A", dpwg_level=None, source_authority="CPIC", source_version="synth",
        source_passage="", action=dose, rationale="", approval_status="approved",
        dose_directive=dose,
    )


def _hits(*rules):
    return [(r, "matched", "general") for r in rules]


def test_superset_multi_gene_overrides_subset_rules():
    subset = _rule(1, "GENEA", "REDUCE", "Reduced Dose",
                   {"type": "all", "genes": ["GENEA", "GENEB"], "phenotypes": {"GENEA": "Poor", "GENEB": "Normal"}},
                   ("Poor",), "subset dose")
    superset = _rule(2, "GENEA", "TOXICITY", "Toxicity",
                     {"type": "all", "genes": ["GENEA", "GENEB", "GENEC"],
                      "phenotypes": {"GENEA": "Poor", "GENEB": "Normal", "GENEC": "Normal"}},
                     ("Poor",), "superset dose")
    selected, conflicts = _select_matched_rules(_hits(subset, superset), None, None)
    assert [r.rule_id for r, _s, _p in selected] == [2]
    assert conflicts == []


def test_explicit_phenotype_overrides_allele_level_rule():
    allele_rule = _rule(3, "GENEA", "TOXICITY", "Toxicity", None, ("*2",), "allele dose")
    pheno_rule = _rule(4, "GENEA", "REDUCE", "Reduced Dose",
                       {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]},
                       ("Poor",), "pheno dose")
    assert not _rule_is_explicit_phenotype(allele_rule)
    assert _rule_is_explicit_phenotype(pheno_rule)
    selected, conflicts = _select_matched_rules(_hits(allele_rule, pheno_rule), None, None)
    assert [r.rule_id for r, _s, _p in selected] == [4]
    assert conflicts == []


def test_remaining_conflicts_still_withheld_and_listed():
    r1 = _rule(5, "GENEA", "TOXICITY", "Toxicity",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "dose A")
    r2 = _rule(6, "GENEA", "REDUCE", "Reduced Dose",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "dose B")
    selected, conflicts = _select_matched_rules(_hits(r1, r2), None, None)
    assert selected == []
    assert {r.rule_id for r, _s, _p in conflicts} == {5, 6}


def test_filters_are_noops_for_single_rule():
    r = _rule(7, "GENEA", "REDUCE", "Reduced Dose", None, ("*2",), "dose")
    assert _filter_superset_rules(_hits(r)) == _hits(r)
    assert _filter_explicit_over_allele(_hits(r)) == _hits(r)


def _composite_rule(rid, gene, key, tier, composite, dose):
    r = _rule(rid, gene, key, tier, None, (), dose)
    object.__setattr__(r, "allele_or_phenotype", composite)
    return r


def test_composite_string_superset_recognized():
    from app.services.pgx_report_engine import _rule_condition_genes, _rule_gene_constraints

    subset = _rule(10, "GENEA", "REDUCE", "Reduced Dose",
                   {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "subset dose")
    combined = _composite_rule(
        11, "GENEA", "TOXICITY", "Toxicity",
        "GENEA:Poor; GENEB:Normal; GENEC:Normal", "combined dose",
    )
    assert _rule_gene_constraints(combined) == {"GENEA": "Poor", "GENEB": "Normal", "GENEC": "Normal"}
    assert set(_rule_condition_genes(combined)) == {"GENEA", "GENEB", "GENEC"}
    selected, conflicts = _select_matched_rules(_hits(subset, combined), None, None)
    assert [r.rule_id for r, _s, _p in selected] == [11]
    assert conflicts == []


def test_agreement_same_key_stands_despite_dose_text_difference():
    r1 = _rule(12, "GENEA", "REDUCE", "Reduced Dose",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "reduce per A")
    r2 = _rule(13, "GENEA", "REDUCE", "Reduced Dose",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "reduce per B")
    selected, conflicts = _select_matched_rules(_hits(r1, r2), None, None)
    assert {r.rule_id for r, _s, _p in selected} == {12, 13}
    assert conflicts == []


def test_cross_gene_actionable_overrides_standard():
    std = _rule(14, "GENEB", "STANDARD", "Standard",
                {"type": "phenotype_in", "gene": "GENEB", "phenotypes": ["Normal"]}, ("Normal",), "standard dose")
    act = _rule(15, "GENEA", "TOXICITY", "Toxicity",
                {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "avoid dose")
    selected, conflicts = _select_matched_rules(_hits(std, act), None, None)
    assert [r.rule_id for r, _s, _p in selected] == [15]
    assert conflicts == []


def test_specificity_narrower_phenotype_overrides_broader_when_on():
    broad = _rule(30, "GENEA", "STANDARD", "Standard",
                  {"type": "all", "conditions": [
                      {"gene": "GENEA", "phenotypes": ["Normal", "Poor"]},
                      {"gene": "GENEB", "phenotypes": ["Normal"]},
                  ]}, ("Normal",), "broad dose")
    narrow = _rule(31, "GENEA", "REDUCE", "Reduced Dose",
                   {"type": "all", "conditions": [
                       {"gene": "GENEA", "phenotypes": ["Poor"]},
                       {"gene": "GENEB", "phenotypes": ["Normal"]},
                   ]}, ("Poor",), "narrow dose")
    selected, conflicts = _select_matched_rules(_hits(broad, narrow), None, None)
    assert selected == []  # OFF: same-gene conflict withheld
    selected, conflicts = _select_matched_rules(
        _hits(broad, narrow), None, None, specificity_precedence_policy=True
    )
    assert [r.rule_id for r, _s, _p in selected] == [31]
    assert conflicts == []


def test_complementary_toxicity_reduce_resolves_only_when_policy_on():
    r1 = _rule(20, "GENEA", "TOXICITY", "Toxicity",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "avoid A")
    r2 = _rule(21, "GENEA", "REDUCE", "Reduced Dose",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "reduce B")
    selected, conflicts = _select_matched_rules(_hits(r1, r2), None, None)
    assert selected == [] and {r.rule_id for r, _s, _p in conflicts} == {20, 21}
    selected, conflicts = _select_matched_rules(
        _hits(r1, r2), None, None, complementary_keys_policy=True
    )
    assert {r.rule_id for r, _s, _p in selected} == {20, 21}
    assert conflicts == []


def test_complementary_lack_of_efficacy_increase_resolves_only_when_policy_on():
    r1 = _rule(22, "GENEA", "LACK OF EFFICACY", "Inefficacy",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "ineffective A")
    r2 = _rule(23, "GENEA", "INCREASE", "Increased Dose",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "increase B")
    selected, conflicts = _select_matched_rules(
        _hits(r1, r2), None, None, complementary_keys_policy=True
    )
    assert {r.rule_id for r, _s, _p in selected} == {22, 23}
    assert conflicts == []


def test_complementary_requires_same_population_context():
    r1 = _rule(24, "GENEA", "TOXICITY", "Toxicity",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "avoid A")
    object.__setattr__(r1, "population", "adult")
    r2 = _rule(25, "GENEA", "REDUCE", "Reduced Dose",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "reduce B")
    object.__setattr__(r2, "population", "pediatric")
    selected, conflicts = _select_matched_rules(
        _hits(r1, r2), None, None, complementary_keys_policy=True
    )
    assert selected == []
    assert {r.rule_id for r, _s, _p in conflicts} == {24, 25}


def test_cross_gene_actionable_vs_actionable_withheld():
    r1 = _rule(16, "GENEA", "TOXICITY", "Toxicity",
               {"type": "phenotype_in", "gene": "GENEA", "phenotypes": ["Poor"]}, ("Poor",), "avoid A")
    r2 = _rule(17, "GENEB", "REDUCE", "Reduced Dose",
               {"type": "phenotype_in", "gene": "GENEB", "phenotypes": ["Poor"]}, ("Poor",), "reduce B")
    selected, conflicts = _select_matched_rules(_hits(r1, r2), None, None)
    assert selected == []
    assert {r.rule_id for r, _s, _p in conflicts} == {16, 17}
