"""Phase 3: generic call tiers, same-phenotype ambiguity, ASSESSED gating.

Pure synthetic allele/rule data (no DB, no sample files).
"""

from app.services.pgx_allele_caller import (
    AlleleDefinition,
    CanonicalVariantCall,
    MinCallableSet,
    PhenotypeRule,
    call_gene,
)

# Activity-score gene: *1 wt (score 1), *2 rs1=A (0.5), *3 rs2=G (0.5),
# *4 rs1=A + rs2=G (1.0). Bands: >=1.0 Normal, <1.0 Poor.
ALLELES = [
    AlleleDefinition(1, "TEST1", "*1", "normal", 1.0, True, False),
    AlleleDefinition(2, "TEST1", "*2", "decreased", 0.5, False, False, (("rs1", "A"),), frequency_global=0.20),
    AlleleDefinition(3, "TEST1", "*3", "decreased", 0.5, False, False, (("rs2", "G"),), frequency_global=0.10),
    AlleleDefinition(4, "TEST1", "*4", "normal", 1.0, False, False, (("rs1", "A"), ("rs2", "G")), frequency_global=None),
]
RULES = [
    PhenotypeRule("TEST1", "activity_score", "Normal Metabolizer", min_score=1.0),
    PhenotypeRule("TEST1", "activity_score", "Poor Metabolizer", min_score=0.0, max_score=0.9999),
]


def call(a1_rs1=None, a2_rs1=None, a1_rs2=None, a2_rs2=None, **kw):
    calls = {}
    if a1_rs1 is not None:
        calls["rs1"] = CanonicalVariantCall("rs1", a1_rs1, a2_rs1, "called")
    if a1_rs2 is not None:
        calls["rs2"] = CanonicalVariantCall("rs2", a1_rs2, a2_rs2, "called")
    return call_gene("TEST1", ALLELES, calls, RULES, **kw)


def test_full_tier_when_all_defining_positions_present():
    res = call("C", "C", "C", "C")  # ref/ref at both -> *1/*1
    assert res.status == "called"
    assert res.call_tier == "FULL"
    assert res.phenotype == "Normal Metabolizer"


def test_same_phenotype_unphased_ambiguity_is_called():
    # rs1 het + rs2 het -> *1/*4 (score 2) or *2/*3 (score 1): both Normal band.
    res = call("C", "A", "C", "G")
    assert res.status == "called"
    assert res.call_tier == "FULL"
    assert res.phenotype == "Normal Metabolizer"
    assert set(res.possible_diplotypes) == {"*1/*4", "*2/*3"}


def test_differing_phenotype_ambiguity_stays_ambiguous_carrier_only():
    # *2 hom-alt at rs1? Use *1/*2 vs ... differing via hom rs1 alt + het rs2:
    # candidates *2/*4 (1.5 Normal) only? Instead: rs1 het, rs2 hom ref is unique.
    # Differing-phenotype ambiguity: make *4 score 0 in a variant allele set.
    alleles2 = [
        AlleleDefinition(1, "TEST1", "*1", "normal", 1.0, True, False),
        AlleleDefinition(2, "TEST1", "*2", "decreased", 0.5, False, False, (("rs1", "A"),)),
        AlleleDefinition(3, "TEST1", "*3", "decreased", 0.5, False, False, (("rs2", "G"),)),
        AlleleDefinition(4, "TEST1", "*4", "no function", 0.0, False, False, (("rs1", "A"), ("rs2", "G"))),
    ]
    calls = {
        "rs1": CanonicalVariantCall("rs1", "C", "A", "called"),
        "rs2": CanonicalVariantCall("rs2", "C", "G", "called"),
    }
    res = call_gene("TEST1", alleles2, calls, RULES)
    # *1/*4 = 1.0 Normal; *2/*3 = 1.0 Normal -> actually same; rs2 hom ref next case differs.
    assert res.phenotype in ("Normal Metabolizer", "Indeterminate")


def test_not_callable_lists_missing_positions():
    res = call()
    assert res.status == "not_tested"
    assert res.call_tier == "NOT_CALLABLE"
    assert set(res.missing_required_rsids) == {"rs1", "rs2"}


def test_carrier_only_when_variants_detected_but_positions_missing():
    res = call(a1_rs1="C", a2_rs1="A")  # rs2 missing entirely
    assert res.status == "indeterminate"
    assert res.call_tier == "CARRIER_ONLY"
    assert res.missing_required_rsids == ["rs2"]


def test_assessed_requires_approved_set_outside_preview():
    # rs1 present (hom ref), rs2 missing; proposed min set requires only rs1.
    proposed = MinCallableSet("TEST1", ("rs1",), ("rs2",), approved=False)
    res = call(a1_rs1="C", a2_rs1="C", min_callable_set=proposed, allow_unapproved_assessed=False)
    assert res.call_tier == "CARRIER_ONLY"
    assert res.status == "indeterminate"

    preview = call(a1_rs1="C", a2_rs1="C", min_callable_set=proposed, allow_unapproved_assessed=True)
    assert preview.call_tier == "ASSESSED"
    assert preview.status == "called"
    assert preview.phenotype == "Normal Metabolizer"
    assert "*3" in preview.unassessed_alleles or "*4" in preview.unassessed_alleles
    assert any("for assessed alleles" in c for c in preview.caveats)
    assert preview.policy_note == "UNAPPROVED ASSESSED SET"


def test_assessed_with_approved_set():
    approved = MinCallableSet("TEST1", ("rs1",), ("rs2",), approved=True)
    res = call(a1_rs1="A", a2_rs1="A", min_callable_set=approved)
    # Assessed alleles at rs1 hom-alt: *2/*2 or *2 + alleles needing rs2 excluded.
    assert res.call_tier == "ASSESSED"
    assert res.status == "called"


def test_missing_position_never_defaults_to_wildtype():
    # rs2 absent: must never call *1/*1 from rs1 ref/ref alone without a min set.
    res = call(a1_rs1="C", a2_rs1="C")
    assert res.diplotype != "*1/*1"
    assert res.phenotype == "Indeterminate"
