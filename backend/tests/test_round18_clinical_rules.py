"""Round 18 regression tests verifying all 5 clinical PGx policy fixes."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

load_dotenv(BACKEND_DIR / ".env")

from app.services.pgx_allele_caller import AlleleDefinition, CanonicalVariantCall, call_gene, PhenotypeRule  # noqa: E402
from app.services.pgx_report_engine import (  # noqa: E402
    PgxRuleEntry,
    _select_matched_rules,
    build_shared_report_model,
)


def _mk_rule(rule_id: int, gene: str, tier: str, rec_key: str, action: str, *, cond=None):
    return PgxRuleEntry(
        rule_id=rule_id,
        gene_symbol=gene,
        drug_name="Rosuvastatin",
        canonical_drug_id=426,
        allele_or_phenotype="",
        normalized_phenotypes=(),
        condition_spec=cond,
        recommendation_key=rec_key,
        tier=tier,
        severity="Moderate" if rec_key != "STANDARD" else "Minimal",
        classification="Moderate",
        evidence_level="Level A",
        fda_label_flag="none",
        cpic_level="A",
        dpwg_level=None,
        source_authority="CPIC",
        source_version="2022",
        source_passage=None,
        action=action,
        rationale=None,
        approval_status="approved",
    )


def test_vkorc1_normalization_no_gg_diplotype():
    alleles = [
        AlleleDefinition(1, "VKORC1", "G", "Normal", 1.0, True, False, ()),
        AlleleDefinition(2, "VKORC1", "A", "Increased", 1.0, False, False, (("rs9923231", "A"),)),
    ]
    pheno_rules = [
        PhenotypeRule("VKORC1", "genotype", "VKORC1 -1639G>A G/A (Moderate Sensitivity)", genotype_key="G/A"),
    ]
    obs = {"rs9923231": CanonicalVariantCall("rs9923231", "G", "A", "called")}
    res = call_gene("VKORC1", alleles, obs, pheno_rules)
    assert res.status == "called"
    assert res.diplotype == "G/A"
    assert "GG" not in res.diplotype


def test_multigene_override_same_gene_conflict_and_combined_precedence():
    # 1. Different genes: actionable overrides Standard
    r_abcg2_red = _mk_rule(1, "ABCG2", "Reduced Dose", "REDUCE", "<=20mg")
    r_slco_std = _mk_rule(2, "SLCO1B1", "Standard", "STANDARD", "desired starting dose")
    kept, conflicts = _select_matched_rules([(r_abcg2_red, "a", ""), (r_slco_std, "b", "")], None, None)
    assert conflicts == []
    assert len(kept) == 1 and kept[0][0].rule_id == 1

    # 2. Same gene set disagreeing on (tier, dose): MUST stay withheld as conflict
    r_same_1 = _mk_rule(10, "CYP2C19", "Reduced Dose", "REDUCE", "50% dose")
    r_same_2 = _mk_rule(11, "CYP2C19", "Standard", "STANDARD", "standard dose")
    kept2, conflicts2 = _select_matched_rules([(r_same_1, "a", ""), (r_same_2, "b", "")], None, None)
    assert kept2 == []
    assert len(conflicts2) == 2

    # 3. Explicit two-gene combined rule beats single-gene rules (CPIC Table 5!)
    r_comb = _mk_rule(
        99, "SLCO1B1", "Standard", "STANDARD", "desired starting dose (Table 5)",
        cond={"type": "all", "genes": ["SLCO1B1", "ABCG2"], "phenotypes": {"SLCO1B1": "Normal Function", "ABCG2": "Decreased Function"}},
    )
    kept3, conflicts3 = _select_matched_rules([(r_abcg2_red, "a", ""), (r_slco_std, "b", ""), (r_comb, "c", "")], None, None)
    assert conflicts3 == []
    assert len(kept3) == 1 and kept3[0][0].rule_id == 99


def test_shared_report_model_contract():
    payload = {
        "gene_results": [
            {"gene_symbol": "ABCG2", "state": "called", "display_diplotype": "*2/*2", "display_phenotype": "Poor Function"},
            {"gene_symbol": "CYP2C19", "state": "indeterminate", "total_panel_snps": 8, "missing_loci": ["rs4244285"], "detected_variant_summary": "Carrier of a no-function variant"},
        ],
        "drug_results": [
            {"canonical_drug_id": 426, "drug_name": "Rosuvastatin", "drug_class": "Statin", "tier": "Reduced Dose", "related_genes": ["ABCG2"], "matched_rules": [{"gene_symbol": "ABCG2", "dose_directive": "<=20mg", "source_authority": "CPIC", "evidence_level": "Level A"}]},
            {"canonical_drug_id": 100, "drug_name": "Clopidogrel", "drug_class": "Antiplatelet", "tier": None, "related_genes": ["CYP2C19"], "matched_rules": []},
        ],
        "specialty_directory": [
            {"specialty_id": "cardiovascular", "specialty_name": "Cardiovascular", "sort_order": 2, "drugs": [{"canonical_drug_id": 426}, {"canonical_drug_id": 100}]},
        ],
    }
    model = build_shared_report_model(payload)
    assert len(model["section4_actionable_summary"]) == 1
    assert model["section4_actionable_summary"][0]["drug_name"] == "Rosuvastatin"
    assert model["section4_actionable_summary"][0]["decision_label"] == "Decreased Dose"
    spec = model["specialty_tables"][0]
    assert spec["screened_count"] == 2
    assert spec["with_decision_count"] == 1
    clop = next(r for r in spec["rows"] if r["drug_name"] == "Clopidogrel")
    assert "rs4244285" in clop["directive_text"]
    assert "no-function" in clop["gene_summary"]


def test_verify_counted_alleles_exposes_unique_ref_alt_pair():
    from app.services.universal_parser import (
        CanonicalRecord,
        MasterVariantSpec,
        VariantReferenceIndex,
        verify_counted_alleles,
    )

    spec = MasterVariantSpec(
        variant_id=74,
        gene_symbol="CYP3A5",
        rsid="rs776746",
        chrom="7",
        pos_grch37=99270539,
        pos_grch38=99672916,
        ref_allele="C",
        alt_allele="T",
        variant_type="snv",
        is_structural_or_cnv=False,
        allele_equivalence_verified=True,
        defining_alleles=("C",),
        forward_ref_grch37="C",
        forward_ref_grch38="T",
        forward_alts_grch37=("T",),
        forward_alts_grch38=("C",),
        forward_strand_verified=True,
    )
    index = VariantReferenceIndex(variants=[spec], retired_map={})
    rec = CanonicalRecord(
        sample_id="s1",
        rsid="rs776746",
        chrom="7",
        pos=99672916,
        genome_build="GRCh38",
        allele1="C",
        allele2="C",
        phased=False,
        source_format="csv",
        source_encoding="dosage_012",
        qc_flags=(),
        call_status="called",
        alt_allele_count=0,
    )
    ver = verify_counted_alleles(
        {"rs776746": rec},
        index,
        counted_allele="alt",
        source_encoding="dosage_012",
        convention_verified=False,
    )
    entry = ver["by_rsid"]["rs776746"]
    assert entry["verified"] is False
    assert entry["ref_allele"] == "C"
    assert entry["alt_allele"] == "T"
    assert entry["ref_allele"] != entry["alt_allele"]


def test_shared_report_model_honest_status_labels():
    payload = {
        "gene_results": [
            {"gene_symbol": "CYP2C19", "state": "indeterminate", "total_panel_snps": 8, "missing_loci": ["rs4244285"]},
            {"gene_symbol": "HLA-B", "state": "not covered", "total_panel_snps": 0},
            {"gene_symbol": "SLCO1B1", "state": "called", "display_diplotype": "*1/*1", "display_phenotype": "Normal Function"},
        ],
        "drug_results": [
            {"canonical_drug_id": 1, "drug_name": "Rosuvastatin", "tier": "Standard", "related_genes": ["SLCO1B1"], "matched_rules": []},
            {"canonical_drug_id": 2, "drug_name": "Clopidogrel", "tier": None, "reason_code": "REQUIRED_VARIANT_MISSING", "related_genes": ["CYP2C19"], "matched_rules": []},
            {"canonical_drug_id": 3, "drug_name": "Abacavir", "tier": None, "reason_code": "GENE_NOT_ON_PANEL", "related_genes": ["HLA-B"], "matched_rules": []},
            {"canonical_drug_id": 4, "drug_name": "Allopurinol", "tier": None, "reason_code": "DIRECT_HLA_TYPING_REQUIRED", "related_genes": ["HLA-B"], "matched_rules": []},
            {"canonical_drug_id": 5, "drug_name": "Methotrexate", "tier": None, "state": "Evidence only (no dosing rule)", "related_genes": ["SLCO1B1"], "matched_rules": []},
            {"canonical_drug_id": 6, "drug_name": "Acarbose", "tier": None, "reason_code": "NO_RULE_IN_KNOWLEDGE_BASE", "related_genes": [], "matched_rules": []},
            {"canonical_drug_id": 7, "drug_name": "Tacrolimus", "tier": None, "withheld_pending_verification": True, "unverified_rsids": ["rs776746"], "related_genes": ["CYP3A5"], "matched_rules": []},
            {"canonical_drug_id": 8, "drug_name": "Primaquine", "tier": None, "reason_code": "SEX_REQUIRED_X_LINKED", "related_genes": ["G6PD"], "matched_rules": []},
        ],
        "specialty_directory": [
            {
                "specialty_id": "all",
                "specialty_name": "All",
                "sort_order": 1,
                "drugs": [{"canonical_drug_id": i} for i in range(1, 9)],
            }
        ],
    }
    rows = {r["drug_name"]: r for r in build_shared_report_model(payload)["specialty_tables"][0]["rows"]}
    assert rows["Rosuvastatin"]["three_state"] == "Standard"
    assert rows["Methotrexate"]["three_state"] == "No guideline action on file"
    assert rows["Acarbose"]["three_state"] == "No guideline action on file"
    assert rows["Clopidogrel"]["three_state"] == "Not assessed"
    assert rows["Allopurinol"]["three_state"] == "Not assessed"
    assert rows["Primaquine"]["three_state"] == "Not assessed"
    assert rows["Tacrolimus"]["three_state"] == "Not assessed"
    assert rows["Rosuvastatin"]["status_label"] == "Standard"
    assert rows["Clopidogrel"]["status_label"] == "More data needed"
    assert rows["Abacavir"]["status_label"] == "Not on panel"
    assert rows["Allopurinol"]["status_label"] == "More data needed"
    assert "direct HLA typing" in rows["Allopurinol"]["directive_text"]
    assert rows["Primaquine"]["status_label"] == "More data needed"
    assert "biological sex" in rows["Primaquine"]["directive_text"]
    assert rows["Methotrexate"]["status_label"] == "No guideline action on file"
    assert rows["Acarbose"]["status_label"] == "No guideline action on file"
    assert rows["Tacrolimus"]["status_label"] == "Encoding unverified"


