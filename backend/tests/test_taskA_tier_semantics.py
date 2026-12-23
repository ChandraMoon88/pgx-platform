"""Task A: tier caps for incomplete definitions / non-assayable alleles."""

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

# Complete-definitions synthetic gene: every allele SNV-assayable, complete=True.
COMPLETE_ALLELES = [
    AlleleDefinition(1, "TESTC", "*1", "normal", 1.0, True, False),
    AlleleDefinition(2, "TESTC", "*2", "no function", 0.0, False, False, (("rs1", "A"),)),
]
COMPLETE_RULES = [PhenotypeRule("TESTC", "activity_score", "Normal", min_score=1.0)]


def test_complete_definitions_gene_can_be_full():
    calls = {"rs1": CanonicalVariantCall("rs1", "C", "C", "called")}
    res = call_gene("TESTC", COMPLETE_ALLELES, calls, COMPLETE_RULES, definitions_complete=True)
    assert res.status == "called"
    assert res.call_tier == "FULL"


def test_incomplete_definitions_caps_to_carrier_only_without_set():
    calls = {"rs1": CanonicalVariantCall("rs1", "C", "C", "called")}
    res = call_gene("TESTC", COMPLETE_ALLELES, calls, COMPLETE_RULES, definitions_complete=False)
    assert res.call_tier == "CARRIER_ONLY"
    assert res.status == "indeterminate"
    assert res.possible_diplotypes == ["*1/*1"]


