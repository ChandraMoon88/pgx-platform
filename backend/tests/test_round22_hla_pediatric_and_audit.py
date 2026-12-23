"""Round 22 tests: generic HLA direct-typing guard, adolescent caution band, & PDF verification.

Strictly generic synthetic inputs (never depends on sample genotype CSVs).
Zero PostgreSQL writes.
"""

from __future__ import annotations

import io
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.pgx_report_engine import (  # noqa: E402
    _rule_requires_hla_genes,
    apply_direct_hla_guard,
    apply_pediatric_drug_guard,
    build_shared_report_model,
)


# ---------------- TASK B: Generic rule-driven HLA direct-typing guard ----------------

def test_phenytoin_hla_missing_proxy_negative_and_positive():
    req = _rule_requires_hla_genes(["CYP2C9", "HLA-B*15:02"])
    assert req == ["HLA-B*15:02"]

    # Missing HLA -> blocked ('More data needed' / 'Not assessed')
    entry_miss = {"canonical_drug_id": 1, "drug_name": "Phenytoin", "tier": "Standard", "related_genes": ["CYP2C9", "HLA-B*15:02"], "matched_rules": []}
    genes_miss = {
        "cyp2c9": {"gene_symbol": "CYP2C9", "state": "called", "display_phenotype": "Normal Metabolizer"},
    }
    assert apply_direct_hla_guard(entry_miss, genes_miss, req) is True
    assert entry_miss["reason_code"] == "DIRECT_HLA_TYPING_REQUIRED"
    assert entry_miss["tier"] is None
    row_miss = build_shared_report_model(
        {"gene_results": list(genes_miss.values()), "drug_results": [entry_miss], "specialty_directory": [{"specialty_id": "n", "specialty_name": "N", "sort_order": 1, "drugs": [{"canonical_drug_id": 1}]}]}
    )["specialty_tables"][0]["rows"][0]
    assert row_miss["three_state"] == "Not assessed"
    assert row_miss["status_label"] == "More data needed"

    # Proxy-only HLA -> blocked (tag SNPs never valid)
    entry_proxy = {"canonical_drug_id": 2, "drug_name": "Phenytoin", "tier": "Standard", "related_genes": ["CYP2C9", "HLA-B*15:02"], "matched_rules": []}
    genes_proxy = {
        "cyp2c9": {"gene_symbol": "CYP2C9", "state": "called", "display_phenotype": "Normal Metabolizer"},
        "hla-b*15:02": {"gene_symbol": "HLA-B*15:02", "state": "called", "is_proxy_gene": True, "display_phenotype": "Proxy negative"},
    }
    assert apply_direct_hla_guard(entry_proxy, genes_proxy, req) is True
    assert entry_proxy["tier"] is None

    # Directly typed HLA negative -> NOT blocked
    entry_neg = {"canonical_drug_id": 3, "drug_name": "Phenytoin", "tier": "Standard", "related_genes": ["CYP2C9", "HLA-B*15:02"], "matched_rules": []}
    genes_neg = {
        "cyp2c9": {"gene_symbol": "CYP2C9", "state": "called", "display_phenotype": "Normal Metabolizer"},
        "hla-b*15:02": {"gene_symbol": "HLA-B*15:02", "state": "called", "is_proxy_gene": False, "display_phenotype": "*15:02 negative"},
    }
    assert apply_direct_hla_guard(entry_neg, genes_neg, req) is False
    assert entry_neg["tier"] == "Standard"

    # Directly typed HLA positive -> NOT blocked (actionable Toxicity preserved)
    entry_pos = {"canonical_drug_id": 4, "drug_name": "Phenytoin", "tier": "Toxicity", "related_genes": ["CYP2C9", "HLA-B*15:02"], "matched_rules": []}
    genes_pos = {
        "cyp2c9": {"gene_symbol": "CYP2C9", "state": "called", "display_phenotype": "Normal Metabolizer"},
        "hla-b*15:02": {"gene_symbol": "HLA-B*15:02", "state": "called", "is_proxy_gene": False, "display_phenotype": "*15:02 positive"},
    }
    assert apply_direct_hla_guard(entry_pos, genes_pos, req) is False
    assert entry_pos["tier"] == "Toxicity"


def test_generic_synthetic_hla_drug_and_non_hla_control():
    # Made-up drug with an HLA-* gene is blocked automatically (no hardcoded drug name list)
    hla_req = _rule_requires_hla_genes(["HLA-C*06:02"])
    synth = {"drug_name": "SynthDrugZ", "tier": "Standard", "related_genes": ["HLA-C*06:02"]}
    assert apply_direct_hla_guard(synth, {}, hla_req) is True
    assert synth["reason_code"] == "DIRECT_HLA_TYPING_REQUIRED"

    # Non-HLA drug is completely unaffected
    non_hla_req = _rule_requires_hla_genes(["CYP2C19"])
    assert non_hla_req == []
    ctrl = {"drug_name": "NonHlaDrugX", "tier": "Standard", "related_genes": ["CYP2C19"]}
    assert apply_direct_hla_guard(ctrl, {}, non_hla_req) is False
    assert ctrl["tier"] == "Standard"


# ---------------- TASK C: Adolescent caution band (12-17) + Backend PDF verification ----------------

@pytest.mark.parametrize("drug_name", ["Codeine", "Tramadol"])
@pytest.mark.parametrize("age", [12, 14, 17])
def test_adolescent_caution_band_non_blocking(drug_name: str, age: float):
    entry = {"drug_name": drug_name, "tier": "Standard", "state": "Standard", "dose_directive": "Use label recommended dosage"}
    apply_pediatric_drug_guard(entry, age)
    assert entry["tier"] == "Standard"
    assert not entry.get("pediatric_contraindication")
    assert entry.get("pediatric_caution") is True
    expected = "Prescribing information advises caution in adolescents with added respiratory risk factors; verify current labeling."
    assert entry["pediatric_caution_note"] == expected
    assert expected in entry["dose_directive"]


@pytest.mark.parametrize("drug_name", ["Codeine", "Tramadol"])
@pytest.mark.parametrize("age", [18, 40])
def test_adult_ages_no_adolescent_caution(drug_name: str, age: float):
    entry = {"drug_name": drug_name, "tier": "Standard", "state": "Standard", "dose_directive": "Use label recommended dosage"}
    apply_pediatric_drug_guard(entry, age)
    assert entry["tier"] == "Standard"
    assert not entry.get("pediatric_caution")
    assert not entry.get("pediatric_contraindication")


def test_backend_pdf_renders_under12_and_adolescent_codeine_messages():
    from pypdf import PdfReader
    from app.services.pgx_pdf_report import render_pgx_clinical_pdf

    for age, expected_substr in [
        (8, "label contraindication in children under 12"),
        (15, "caution in adolescents with added respiratory risk factors"),
    ]:
        drug_entry = {
            "canonical_drug_id": 1,
            "drug_name": "Codeine",
            "drug_class": "Opioid",
            "tier": "Standard",
            "state": "Standard (assessed alleles)",
            "reason_code": "RULE_MATCHED",
            "dose_directive": "Use label recommended dosage",
            "related_genes": ["CYP2D6"],
            "specialties": [{"specialty_id": "pain", "specialty_name": "Pain management", "sort_order": 6}],
            "matched_rules": [{"gene_symbol": "CYP2D6", "source_authority": "CPIC", "evidence_level": "Level A", "dose_directive": "Use label recommended dosage", "tier": "Standard"}],
        }
        apply_pediatric_drug_guard(drug_entry, age)
        # Keep validator tier/state counts synced with guard output
        is_u12 = age < 12
        tier_counts = {"Toxicity": 1 if is_u12 else 0, "Inefficacy": 0, "Reduced Dose": 0, "Increased Dose": 0, "Standard": 0 if is_u12 else 1}
        state_key = drug_entry["state"]
        state_counts = {state_key: 1}
        gene_row = {
            "gene_symbol": "CYP2D6",
            "state": "called",
            "diplotype": "*1/*1",
            "display_phenotype": "Normal Metabolizer",
            "reason_code": "RULE_MATCHED",
        }
        spec_drug = {
            "canonical_drug_id": 1,
            "drug_name": "Codeine",
            "tier": drug_entry["tier"],
            "state": drug_entry["state"],
        }
        payload = {
            "report_id": f"PGX-SYNTH-{age}",
            "genome_build": "GRCh38",
            "executive_metrics": {
                "drugs_evaluated": 1,
                "state_counts": state_counts,
                "gene_counts": {"called": 1, "called_limited": 0, "indeterminate": 0, "not tested": 0},
                "tier_counts": tier_counts,
            },
            "gene_results": [gene_row],
            "consolidated_gene_results": [gene_row],
            "drug_results": [drug_entry],
            "actionable_drugs": [drug_entry] if is_u12 else [],
            "specialty_directory": [{"specialty_id": "pain", "specialty_name": "Pain management", "sort_order": 6, "drugs": [spec_drug]}],
            "coverage_summary": {"genes_called": 1, "genes_total": 1},
            "tier_counts": tier_counts,
            "patient": {"name": "Synthetic Test", "age_years": age},
        }
        payload["shared_report_model"] = build_shared_report_model(payload)
        pdf_bytes = render_pgx_clinical_pdf({"report_id": f"PGX-SYNTH-{age}", "payload": payload})
        reader = PdfReader(io.BytesIO(pdf_bytes))
        full_text = " ".join((p.extract_text() or "") for p in reader.pages)
        assert expected_substr.lower() in " ".join(full_text.lower().split()), f"Missing text for age {age}"
