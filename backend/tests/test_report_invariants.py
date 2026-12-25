"""Permanent 5-fixture clinical report invariant test suite.

Tests `app.services.report_validator.validate_report_invariants` across 5 reusable
synthetic patient scenarios covering every real-world upload shape:
  1. Low-coverage numeric CSV (~8% SNVs, unverified encoding)
  2. Full-panel nucleotide file (all panel SNVs, all-Normal phenotypes, no external assays)
  3. Full-panel + Complete External Assays (HLA + G6PD + UGT1A1 -> 100% actionable resolution)
  4. High-risk Multi-Gene Abnormal Patient (CYP2C19 PM, CYP2D6 PM, CYP2C9 PM, SLCO1B1 Poor, DPYD Decreased, HLA-B*15:02 positive)
  5. Mixed/Partial Phased Edge Case (CYP2C19 PM + CYP2D6 Indeterminate -> TCA alert w/ caveat + SSRIs CYP2C19 Level A)
"""

from __future__ import annotations

import dataclasses
import sys
from pathlib import Path
from typing import Any

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.services.pgx_allele_caller import CanonicalVariantCall  # noqa: E402
from app.services.pgx_pdf_report import render_pgx_clinical_pdf  # noqa: E402
from app.services.pgx_report_engine import (  # noqa: E402
    evaluate_sample_pgx,
    load_phase2_reference_catalog_sync,
)
from app.services.report_validator import (  # noqa: E402
    DECISION_KEY_BADGES,
    ReportInvariantError,
    validate_report_invariants,
)
from app.services.universal_parser import (  # noqa: E402
    CanonicalRecord,
    SampleConversionResult,
    load_variant_catalog_sync,
)
from tests.pgx_synth_helpers import calls_for_pair, conversion_for_calls, find_pair_for_phenotype  # noqa: E402


_PAIR_CACHE: dict[tuple[str, str], Any] = {}


def _calls_for_pair_clean(catalog, index, gene: str, pair) -> dict[str, CanonicalVariantCall]:
    """Generate phased full-panel calls for `gene`, choosing non-defining bases at
    minus-strand/flipped loci so zero unintended alleles match."""
    from app.services.pgx_allele_caller import is_assayable_allele
    ref_by_rsid = {
        v.rsid.lower(): v.ref_allele.upper()
        for v in index.variants
        if v.gene_symbol.upper() == gene.upper() and v.ref_allele
    }
    assayable_defining: dict[str, set[str]] = {}
    for a in catalog.alleles_by_gene.get(gene, []):
        if not is_assayable_allele(a):
            continue
        for rsid, base in a.required_variants:
            assayable_defining.setdefault(str(rsid).lower(), set()).add(str(base).upper())
    defining_pair = {
        str(rsid).lower()
        for a in pair
        for rsid, _ in a.required_variants
    }

    def default_base(rsid: str) -> str:
        spec = index.by_rsid.get(rsid) if index is not None else None
        defined = assayable_defining.get(rsid, set())
        if spec is not None and spec.ref_allele and spec.alt_allele:
            ru, au = spec.ref_allele.upper(), spec.alt_allele.upper()
            if ru in defined and au not in defined:
                return au
            return ru
        return ref_by_rsid.get(rsid, "")

    rsids = sorted(set(ref_by_rsid) | defining_pair)
    calls: dict[str, CanonicalVariantCall] = {}
    pair_maps = [{str(r).lower(): str(b).upper() for r, b in a.required_variants} for a in pair]
    for rsid in rsids:
        bases = [pm.get(rsid, default_base(rsid)) for pm in pair_maps]
        if not all(bases) or any(b not in "ACGT" for b in bases):
            continue
        calls[rsid] = CanonicalVariantCall(
            rsid=rsid, allele1=bases[0], allele2=bases[1], call_status="called", phased=True
        )
    return calls


def _fast_calls_for_phenotype(catalog, index, gene: str, target_pheno: str):
    key = (gene.upper(), target_pheno.lower())
    if key not in _PAIR_CACHE:
        _PAIR_CACHE[key] = find_pair_for_phenotype(catalog, gene, target_pheno, index=None)
    pair = _PAIR_CACHE[key]
    if pair is None:
        return None
    return _calls_for_pair_clean(catalog, index, gene, pair)


def _build_full_panel_calls(catalog, index, overrides: dict[str, str]):
    calls: dict[str, CanonicalVariantCall] = {}
    _skip_genes = {"G6PD", "CFTR", "RYR1", "CACNA1S", "NAT2", "UGT1A1", "IFNL3", "IFNL4"}
    for gsym in sorted(catalog.alleles_by_gene.keys()):
        gu = gsym.upper()
        if gu.startswith("HLA-") or gu in _skip_genes:
            continue
        target_pheno = overrides.get(gsym)
        gcalls = None
        if target_pheno:
            gcalls = _fast_calls_for_phenotype(catalog, index, gsym, target_pheno)
        if gcalls is None:
            for fallback in ("Normal Metabolizer", "Normal Function", "Normal", "Normal Sensitivity"):
                gcalls = _fast_calls_for_phenotype(catalog, index, gsym, fallback)
                if gcalls is not None:
                    break
        if gcalls:
            calls.update(gcalls)
    return calls


def _eval_and_assert_invariants(
    conv: SampleConversionResult,
    catalog,
    *,
    patient_fields: dict[str, Any],
    external_assays: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload = evaluate_sample_pgx(
        conv,
        catalog,
        patient_fields=patient_fields,
        include_unreviewed_drafts=True,
        unverified_encoding_policy="declared_with_warning",
        external_assays=external_assays,
    )
    # Run permanent invariant validator strictly (raises ReportInvariantError on any violation)
    violations = validate_report_invariants(payload, strict=True)
    assert violations == []
    # Also ensure PDF renders cleanly with zero exceptions
    pdf_bytes = render_pgx_clinical_pdf({
        "id": "PGX-INV-TEST",
        "status": "Draft",
        "payload": payload,
        "patient_name": patient_fields.get("name", "Synthetic Test"),
        "patient_mrn": patient_fields.get("mrn", "SYNTH-1"),
    })
    assert pdf_bytes.startswith(b"%PDF")
    assert len(pdf_bytes) > 5000
    return payload


def _make_unphased_gene_calls(catalog, index, gene: str, rsids_needed: list[tuple[str, str, str]]) -> dict[str, CanonicalVariantCall]:
    out: dict[str, CanonicalVariantCall] = {}
    for rsid, a1, a2 in rsids_needed:
        out[rsid] = CanonicalVariantCall(rsid=rsid, allele1=a1, allele2=a2, call_status="called", phased=False)
    return out


# ---------------- Pure unit invariant checks (always run, no DB needed) ----------------

def test_validator_catches_indeterminate_labeled_standard():
    bad_payload = {
        "gene_results": [
            {"gene_symbol": "CYP2D6", "state": "called", "diplotype": "Indeterminate (unphased)", "display_phenotype": "Indeterminate (unphased)"},
        ],
        "consolidated_gene_results": [
            {"gene_symbol": "CYP2D6", "state": "called", "diplotype": "Indeterminate (unphased)", "display_phenotype": "Indeterminate (unphased)"},
        ],
        "drug_results": [
            {"canonical_drug_id": 1, "drug_name": "Codeine", "state": "Standard (assessed alleles)", "tier": "Standard", "primary_gene": "CYP2D6", "related_genes": ["CYP2D6"], "matched_rules": [{"gene_symbol": "CYP2D6", "required_genes": ["CYP2D6"]}]},
        ],
        "actionable_drugs": [],
        "actionable_inferred_absence_drugs": [],
        "specialty_directory": [],
        "immediate_action_plan": {"cards": []},
        "plain_language_summary": {"categories": {}},
        "executive_metrics": {
            "drugs_evaluated": 1,
            "state_counts": {"Standard (assessed alleles)": 1},
            "tier_counts": {"Standard": 1},
            "inferred_absence_tier_counts": {},
            "reconciled_counts": {"total_screened": 1, "decided": 1, "indeterminate": 0, "requires_testing": 0, "no_guideline": 0},
        },
    }
    with pytest.raises(ReportInvariantError) as exc_info:
        validate_report_invariants(bad_payload, strict=True)
    assert any("Invariant 1" in v for v in exc_info.value.violations)


def test_validator_catches_truncated_dup_reference_and_missing_sec6():
    bad_payload = {
        "gene_results": [
            {"gene_symbol": "DPYD", "state": "called", "diplotype": "*1/*1", "display_phenotype": "Indeterminate (unphased) (Indeterminate (unphased))", "unassessed_alleles": ["Reference"]},
        ],
        "consolidated_gene_results": [
            {"gene_symbol": "DPYD", "state": "called", "diplotype": "*1/*1", "display_phenotype": "Indeterminate (unphased) (Indeterminate (unphased))", "unassessed_alleles": ["Reference"]},
        ],
        "drug_results": [
            {"canonical_drug_id": 1, "drug_name": "DrugA", "state": "Actionable", "tier": "Toxicity", "dose_directive": "Cut dose by 50%...", "reason": "Add CYP2C19 rs4244285 awaiting pharmacologist approval", "matched_rules": [{"rule_id": 1, "source_authority": "CPIC"}]},
        ],
        "actionable_drugs": [{"canonical_drug_id": 1}],
        "actionable_inferred_absence_drugs": [],
        "specialty_directory": [],
        "immediate_action_plan": {"cards": []},
        "plain_language_summary": {"categories": {}},
        "executive_metrics": {
            "drugs_evaluated": 1,
            "state_counts": {"Actionable": 1},
            "tier_counts": {"Toxicity": 1},
            "inferred_absence_tier_counts": {},
            "reconciled_counts": {"total_screened": 1, "decided": 1, "indeterminate": 0, "requires_testing": 0, "no_guideline": 0},
        },
    }
    rendered_meta = {
        "sec5_rows": [{"drug_name": "Abacavir", "status": "Requires Separate Testing", "directive": "Test HLA..."}],
        "sec6_drugs": [],
        "sec8_citations": [],
        "sec9_badges": sorted(DECISION_KEY_BADGES),
        "appendix_drugs": ["DrugA"],
    }
    with pytest.raises(ReportInvariantError) as exc_info:
        validate_report_invariants(bad_payload, rendered_meta=rendered_meta, strict=True)
    msgs = "\n".join(exc_info.value.violations)
    assert "Invariant 2" in msgs
    assert "Invariant 3" in msgs
    assert "Invariant 4" in msgs
    assert "Invariant 5" in msgs
    assert "Invariant 7" in msgs


# ---------------- 5 Reusable Live-DB Synthetic Patient Fixtures ----------------

@pytest.fixture(scope="module")
def live_ctx():
    import asyncio
    from app.database import get_session_factory, org_context

    async def _load():
        sf = get_session_factory()
        with org_context("default"):
            async with sf() as db:
                def _run(sc):
                    vidx = load_variant_catalog_sync(sc)
                    catalog = load_phase2_reference_catalog_sync(
                        sc,
                        rule_mode="provisional",
                        clinpgx_content_enabled=False,
                        organization_id="default",
                        use_cache=False,
                        include_unreviewed_drafts=True,
                    )
                    return vidx, catalog
                return await db.run_sync(_run)

    try:
        vidx, catalog = asyncio.run(_load())
    except Exception as exc:
        pytest.skip(f"Live PostgreSQL unavailable: {exc}")
    yield vidx, catalog


def test_fixture_1_low_coverage_numeric_csv(live_ctx):
    vidx, catalog = live_ctx
    all_calls = _build_full_panel_calls(catalog, vidx, {"CYP2C19": "Poor Metabolizer"})
    # Keep ~8% of panel SNVs to simulate a low-coverage numeric dosage upload
    keys = sorted(all_calls.keys())
    sparse = {k: all_calls[k] for i, k in enumerate(keys) if i % 12 == 0}
    conv = conversion_for_calls(sparse, vidx)
    conv = dataclasses.replace(conv, source_encoding="numeric_dosage_012", convention_verified=False, low_coverage_banner=True)
    payload = _eval_and_assert_invariants(conv, catalog, patient_fields={"name": "Synth LowCov", "mrn": "FIX-1", "age": 42, "sex": "Male"})
    rec = payload["executive_metrics"]["reconciled_counts"]
    assert rec["total_screened"] == rec["decided"] + rec["indeterminate"] + rec["requires_testing"] + rec["no_guideline"]


def test_fixture_2_full_panel_nucleotide_all_normal(live_ctx):
    vidx, catalog = live_ctx
    calls = _build_full_panel_calls(catalog, vidx, {})
    conv = conversion_for_calls(calls, vidx)
    payload = _eval_and_assert_invariants(conv, catalog, patient_fields={"name": "Synth FullNormal", "mrn": "FIX-2", "age": 36, "sex": "Female"})
    rec = payload["executive_metrics"]["reconciled_counts"]
    assert rec["decided"] > 0
    assert rec["total_screened"] == rec["decided"] + rec["indeterminate"] + rec["requires_testing"] + rec["no_guideline"]


def test_fixture_3_full_panel_plus_complete_external_assays(live_ctx):
    vidx, catalog = live_ctx
    calls = _build_full_panel_calls(catalog, vidx, {})
    conv = conversion_for_calls(calls, vidx)
    ext = {
        "hla": {"HLA-B*57:01": "negative", "HLA-B*58:01": "negative", "HLA-B*15:02": "negative", "HLA-A*31:01": "negative"},
        "g6pd": {"activity": "normal", "biological_sex": "Male"},
        "ugt1a1": {"diplotype": "*1/*1", "phenotype": "Normal Metabolizer"},
    }
    payload = _eval_and_assert_invariants(
        conv, catalog,
        patient_fields={"name": "Synth FullExt", "mrn": "FIX-3", "age": 40, "sex": "Male"},
        external_assays=ext,
    )
    # Every injected external gene must resolve as 'called' and non-proxy
    gene_by_low = {g["gene_symbol"].lower(): g for g in payload["gene_results"]}
    for gsym in ("hla-b*57:01", "hla-b*58:01", "hla-b*15:02", "hla-a*31:01", "g6pd", "ugt1a1"):
        assert gene_by_low[gsym]["state"] == "called"
        assert gene_by_low[gsym]["is_proxy_gene"] is False
    # Abacavir, Allopurinol, Carbamazepine, Oxcarbazepine, Primaquine, Rasburicase, Tafenoquine, Atazanavir, Irinotecan must NOT stay blocked on those external assays
    drug_by_low = {d["drug_name"].lower(): d for d in payload["drug_results"]}
    for nm in ("abacavir", "allopurinol", "carbamazepine", "oxcarbazepine", "primaquine", "rasburicase", "tafenoquine", "atazanavir", "irinotecan"):
        if nm in drug_by_low:
            assert drug_by_low[nm].get("reason_code") != "DIRECT_HLA_TYPING_REQUIRED", f"{nm} stayed HLA-blocked"
            assert drug_by_low[nm].get("proposed_action") != "NOT_TESTED_REQUIRES_ASSAY", f"{nm} stayed assay-blocked"


def test_fixture_4_high_risk_multi_gene_abnormal(live_ctx):
    vidx, catalog = live_ctx
    calls = _build_full_panel_calls(catalog, vidx, {
        "CYP2C19": "Poor Metabolizer",
        "CYP2D6": "Poor Metabolizer",
        "CYP2C9": "Poor Metabolizer",
        "SLCO1B1": "Poor Function",
        "DPYD": "Intermediate Metabolizer",
    })
    conv = conversion_for_calls(calls, vidx)
    ext = {
        "hla": {"HLA-B*15:02": "positive", "HLA-B*57:01": "negative", "HLA-B*58:01": "negative", "HLA-A*31:01": "negative"},
        "g6pd": {"activity": "deficient", "biological_sex": "Male"},
        "ugt1a1": {"diplotype": "*28/*28", "phenotype": "Poor Metabolizer"},
    }
    payload = _eval_and_assert_invariants(
        conv, catalog,
        patient_fields={"name": "Synth HighRisk", "mrn": "FIX-4", "age": 55, "sex": "Male"},
        external_assays=ext,
    )
    drug_by_low = {d["drug_name"].lower(): d for d in payload["drug_results"]}
    assert drug_by_low["clopidogrel"]["state"] == "Actionable"
    assert drug_by_low["clopidogrel"]["tier"] == "Inefficacy"
    assert drug_by_low["voriconazole"]["state"] == "Actionable"
    assert payload["executive_metrics"]["tier_counts"]["Toxicity"] + payload["executive_metrics"]["tier_counts"]["Inefficacy"] > 0


def test_fixture_5_mixed_partial_phased_cyp2c19_pm_cyp2d6_indet(live_ctx):
    vidx, catalog = live_ctx
    calls = _build_full_panel_calls(catalog, vidx, {"CYP2C19": "Poor Metabolizer"})
    # Force CYP2D6 indeterminate by unphasing its full panel calls
    calls = {
        k: (CanonicalVariantCall(k, v.allele1, v.allele2, "called", phased=False)
            if (vidx.by_rsid.get(k) and vidx.by_rsid[k].gene_symbol.upper() == "CYP2D6")
            else v)
        for k, v in calls.items()
    }
    conv = conversion_for_calls(calls, vidx)
    payload = _eval_and_assert_invariants(conv, catalog, patient_fields={"name": "Synth Partial", "mrn": "FIX-5", "age": 42, "sex": "Male"})
    g2d6 = next(g for g in payload["gene_results"] if g["gene_symbol"] == "CYP2D6")
    assert g2d6["state"] == "indeterminate", f"Expected CYP2D6 indeterminate, got {g2d6['state']} / {g2d6['diplotype']}"
    drug_by_low = {d["drug_name"].lower(): d for d in payload["drug_results"]}
    # SSRIs must bind to CYP2C19 Level A
    for ssri in ("citalopram", "escitalopram", "sertraline"):
        assert drug_by_low[ssri]["primary_gene"] == "CYP2C19"
        assert drug_by_low[ssri]["cpic_level"] == "A"
    # CYP2D6 single-gene drugs must NEVER be labeled Standard
    for cyp2d6_drug in ("codeine", "tramadol", "tamoxifen", "atomoxetine"):
        if cyp2d6_drug in drug_by_low:
            assert not str(drug_by_low[cyp2d6_drug]["state"]).startswith("Standard")
    # Tertiary-amine TCA (amitriptyline) fires partial actionable warning with CYP2D6 indeterminate caveat
    if "amitriptyline" in drug_by_low:
        ami = drug_by_low["amitriptyline"]
        assert ami["state"] == "Actionable"
        assert "CYP2D6" in str(ami.get("dose_directive") or "") or "CYP2D6" in str(ami.get("reason") or "")
