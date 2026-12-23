"""Task B: accurate reason codes; non-assayable alleles never block; mandated genes."""

import os
from pathlib import Path

import pytest

from app.services.pgx_allele_caller import (
    AlleleDefinition,
    CanonicalVariantCall,
    MinCallableSet,
    PhenotypeRule,
    call_gene,
)

ALLELES = [
    AlleleDefinition(1, "TEST1", "*1", "normal", 1.0, True, False),
    AlleleDefinition(2, "TEST1", "*2", "no function", 0.0, False, False, (("rs1", "A"),)),
    AlleleDefinition(3, "TEST1", "*3", "decreased", 0.5, False, False, (("rs2", "G"),)),
    AlleleDefinition(4, "TEST1", "*del", "no function", 0.0, False, True),  # CNV: not SNV-assayable
]
RULES = [
    PhenotypeRule("TEST1", "activity_score", "Normal Metabolizer", min_score=1.0),
    PhenotypeRule("TEST1", "activity_score", "Poor Metabolizer", min_score=0.0, max_score=0.9999),
]
MINSET = MinCallableSet("TEST1", ("rs1",), ("rs2",), approved=False)


def _calls(**kw):
    calls = {}
    if "rs1" in kw:
        calls["rs1"] = CanonicalVariantCall("rs1", kw["rs1"][0], kw["rs1"][1], "called")
    if "rs2" in kw:
        calls["rs2"] = CanonicalVariantCall("rs2", kw["rs2"][0], kw["rs2"][1], "called")
    return calls


def test_complete_required_set_file_assessed_in_preview_carrier_only_default():
    calls = _calls(rs1=("C", "A"))  # rs2 (optional) absent; CNV allele present in definitions
    default = call_gene("TEST1", ALLELES, calls, RULES, min_callable_set=MINSET)
    assert default.call_tier == "CARRIER_ONLY"
    assert default.missing_required_rsids == ["rs2"]

    preview = call_gene(
        "TEST1", ALLELES, calls, RULES,
        min_callable_set=MINSET, allow_unapproved_assessed=True,
    )
    assert preview.call_tier == "ASSESSED"
    assert preview.status == "called"
    assert "*del" in preview.unassessed_alleles


def test_incomplete_file_carrier_only_with_exact_missing_list():
    res = call_gene("TEST1", ALLELES, _calls(rs1=("C", "C")), RULES, min_callable_set=MINSET)
    assert res.call_tier == "CARRIER_ONLY"
    assert res.missing_required_rsids == ["rs2"]
    assert res.phenotype == "Indeterminate"


def test_non_assayable_allele_caps_tier_but_not_call_with_approved_set():
    # Task A tier semantics: a CNV allele in definitions caps FULL at
    # ASSESSED (approved set) / CARRIER_ONLY (no approved set); it never
    # blocks the underlying SNV call when ASSESSED is eligible.
    calls = _calls(rs1=("C", "C"), rs2=("C", "C"))  # *1/*1 complete SNV pattern
    bare = call_gene("TEST1", ALLELES, calls, RULES)
    assert bare.call_tier == "CARRIER_ONLY"
    assert bare.status == "indeterminate"
    approved = MinCallableSet("TEST1", ("rs1", "rs2"), (), approved=True)
    res = call_gene("TEST1", ALLELES, calls, RULES, min_callable_set=approved)
    assert res.status == "called"
    assert res.call_tier == "ASSESSED"
    assert res.phenotype == "Normal Metabolizer"
    assert any("not assayable by SNV" in c for c in res.caveats)


def test_mandated_full_gene_required_positions_are_mandatory():
    alleles = [
        AlleleDefinition(1, "DPYD", "*1", "normal", 1.0, True, False),
        AlleleDefinition(2, "DPYD", "*2A", "no function", 0.0, False, False, (("rsA", "A"),)),
        AlleleDefinition(3, "DPYD", "*13", "no function", 0.0, False, False, (("rsB", "G"),)),
    ]
    rules = [PhenotypeRule("DPYD", "activity_score", "Normal", min_score=1.0)]
    calls = {"rsa": CanonicalVariantCall("rsa", "C", "A", "called")}
    full_required = MinCallableSet("DPYD", ("rsA", "rsB"), (), approved=True)
    res = call_gene("DPYD", alleles, calls, rules, min_callable_set=full_required)
    # rsB is a mandatory required position and is absent -> no ASSESSED.
    assert res.call_tier == "CARRIER_ONLY"
    assert res.missing_required_rsids == ["rsb"]


