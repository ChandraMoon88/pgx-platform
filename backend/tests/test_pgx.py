"""
Unit tests for the PGx star-allele engine (reference data, file parser,
and diplotype/phenotype/summary-grid engine). Pure in-Python, no DB/HTTP.
"""
import io

import pytest
from httpx import AsyncClient

from app.services import pgx_reference_data as ref
from app.services.pgx_engine_service import analyze, build_summary_grid, call_gene
from app.services.pgx_parser_service import (
    GenomeFileParseError, detect_format, parse_genome_file,
)
from app.security import create_access_token


def _auth_headers() -> dict[str, str]:
    return {
        "Authorization": f"Bearer {create_access_token(user_id=999999, role='user')}",
    }


# ── Reference data sanity ──────────────────────────────────────────────────

@pytest.mark.unit
def test_every_gene_has_at_least_one_snp():
    for gene in ref.GENE_META:
        assert len(ref.snps_for_gene(gene)) > 0, f"{gene} has no SNPs in panel"


@pytest.mark.unit
def test_every_guideline_rule_references_a_known_gene():
    for rule in ref.GUIDELINE_RULES:
        assert rule.gene in ref.GENE_META
        assert rule.evidence_level in ref.EVIDENCE_LEVELS
        assert rule.recommendation_type in ref.RECOMMENDATION_TYPES
        assert all(0 <= t <= 4 for t in rule.tiers)


@pytest.mark.unit
def test_tier_boundaries_match_spec_exactly():
    assert ref.tier_from_score(0) == 0
    assert ref.tier_from_score(0.5) == 1
    assert ref.tier_from_score(1.0) == 1
    assert ref.tier_from_score(1.5) == 2
    assert ref.tier_from_score(2.0) == 2
    assert ref.tier_from_score(2.5) == 3
    assert ref.tier_from_score(3.0) == 4


@pytest.mark.unit
def test_position_index_has_no_duplicate_rsid_collisions():
    # Two different SNPs should never share the same (build, chrom, pos) key
    seen = {}
    for rsid, snp in ref.SNP_PANEL.items():
        for build, pos in (("37", snp.grch37_pos), ("38", snp.grch38_pos)):
            if not pos:
                continue
            key = (build, snp.chrom, pos)
            assert key not in seen or seen[key] == rsid, f"position collision at {key}"
            seen[key] = rsid


# ── Format detection & parsing ─────────────────────────────────────────────

@pytest.mark.unit
def test_detects_format_1():
    text = "rsid\tchromosome\tposition\tgenotype\nrs12248560\t10\t94761900\tCT\n"
    assert detect_format(text) == 1


@pytest.mark.unit
def test_detects_format_1_with_comment_header():
    text = "#rsid\tchromosome\tposition\tgenotype\nrs12248560\t10\t94761900\tCT\n"
    assert detect_format(text) == 1


@pytest.mark.unit
def test_detects_format_2():
    text = "ID,Genotype\nchr10-96521657:rs12248560-TC,1\n"
    assert detect_format(text) == 2


@pytest.mark.unit
def test_detects_format_3():
    text = "Name,SAMPLE1.Plus.Minus.Alleles\n10:94761900,CT\n"
    assert detect_format(text) == 3


@pytest.mark.unit
def test_rejects_plain_english_text():
    with pytest.raises(GenomeFileParseError):
        detect_format("this is not a genome file at all\njust some prose here")


@pytest.mark.unit
def test_rejects_empty_file():
    with pytest.raises(GenomeFileParseError):
        parse_genome_file(b"", "empty.txt")


@pytest.mark.unit
def test_rejects_unrecognized_csv():
    with pytest.raises(GenomeFileParseError):
        parse_genome_file(b"col1,col2,col3\nfoo,bar,baz\n", "bad.csv")


@pytest.mark.unit
def test_format1_matches_only_panel_snps():
    text = (
        "rsid\tchromosome\tposition\tgenotype\n"
        "rs12248560\t10\t94761900\tCT\n"
        "rs00000000\t5\t123456\tAA\n"  # not in panel
    )
    res = parse_genome_file(text.encode(), "x.txt")
    rsids = {v.rsid for v in res.matched_variants}
    assert rsids == {"rs12248560"}


@pytest.mark.unit
def test_format1_nocall_yields_none_genotype():
    text = "rsid\tchromosome\tposition\tgenotype\nrs12248560\t10\t94761900\t--\n"
    res = parse_genome_file(text.encode(), "x.txt")
    assert res.matched_variants[0].genotype is None


@pytest.mark.unit
def test_format2_explicit_alleles_override_panel_default():
    # rs12248560 panel default is ref=C/alt=T; explicit "-TC" in the ID means
    # first letter (T) is the "reference" slot and second (C) is "alternate"
    # for THIS row's 0/1/2 coding, per the spec's own worked example.
    text = "ID,Genotype\nchr10-96521657:rs12248560-TC,0\n"
    res = parse_genome_file(text.encode(), "x.csv")
    assert res.matched_variants[0].genotype == "TT"


@pytest.mark.unit
def test_format2_numeric_2_is_double_alt():
    text = "ID,Genotype\nchr10-96521657:rs12248560-TC,2\n"
    res = parse_genome_file(text.encode(), "x.csv")
    assert res.matched_variants[0].genotype == "CC"


@pytest.mark.unit
def test_format3_skips_cnv_rows():
    text = (
        "Name,SAMPLE1.Plus.Minus.Alleles\n"
        "10:94781859_CYP2C19,AG\n"
        "10:94781859_CNV_CYP2C19,2\n"
    )
    res = parse_genome_file(text.encode(), "x.csv")
    assert res.cnv_rows_skipped == 1
    assert len(res.matched_variants) == 1


@pytest.mark.unit
def test_format3_matches_by_position_only():
    text = "Name,S.Plus.Minus.Alleles\n10:94781859,AG\n"
    res = parse_genome_file(text.encode(), "x.csv")
    assert res.matched_variants[0].rsid == "rs4244285"
    assert res.matched_variants[0].matched_by == "position"


# ── Engine: generic diplotype calling ──────────────────────────────────────

@pytest.mark.unit
def test_no_data_defaults_to_reference_homozygous():
    gr = call_gene("CYP2C19", {})
    assert gr.diplotype == "*1/*1"
    assert gr.phenotype == "Normal Metabolizer"
    assert gr.activity_score == 2.0
    assert gr.data_available is False


@pytest.mark.unit
def test_heterozygous_no_function_is_intermediate():
    from app.services.pgx_parser_service import MatchedVariant
    matched = {"rs4244285": MatchedVariant(rsid="rs4244285", genotype="AG")}
    gr = call_gene("CYP2C19", matched)
    assert gr.tier == 1
    assert gr.phenotype == "Intermediate Metabolizer"
    assert gr.data_available is True


@pytest.mark.unit
def test_homozygous_no_function_is_poor():
    from app.services.pgx_parser_service import MatchedVariant
    matched = {"rs4244285": MatchedVariant(rsid="rs4244285", genotype="AA")}
    gr = call_gene("CYP2C19", matched)
    assert gr.tier == 0
    assert gr.phenotype == "Poor Metabolizer"
    assert gr.diplotype == "*2/*2"


@pytest.mark.unit
def test_compound_heterozygous_two_different_variants():
    from app.services.pgx_parser_service import MatchedVariant
    matched = {
        "rs1057910": MatchedVariant(rsid="rs1057910", genotype="AC"),  # CYP2C9*3, no function
        "rs1799853": MatchedVariant(rsid="rs1799853", genotype="CT"),  # CYP2C9*2, decreased
    }
    gr = call_gene("CYP2C9", matched)
    assert gr.tier == 1
    assert gr.activity_score == 0.5
    assert set(gr.diplotype.split("/")) == {"*3", "*2"}


@pytest.mark.unit
def test_increased_function_heterozygous_is_rapid():
    from app.services.pgx_parser_service import MatchedVariant
    matched = {"rs12248560": MatchedVariant(rsid="rs12248560", genotype="CT")}
    gr = call_gene("CYP2C19", matched)
    assert gr.tier == 3
    assert gr.phenotype == "Rapid Metabolizer"


@pytest.mark.unit
def test_homozygous_increased_function_is_ultrarapid():
    from app.services.pgx_parser_service import MatchedVariant
    matched = {"rs12248560": MatchedVariant(rsid="rs12248560", genotype="TT")}
    gr = call_gene("CYP2C19", matched)
    assert gr.tier == 4
    assert gr.phenotype == "Ultrarapid Metabolizer"


@pytest.mark.unit
def test_homozygous_variant_not_double_counted_in_detected_variants():
    from app.services.pgx_parser_service import MatchedVariant
    matched = {"rs1800462": MatchedVariant(rsid="rs1800462", genotype="CC")}
    gr = call_gene("TPMT", matched)
    assert len(gr.detected_variants) == 1


# ── Engine: special-cased genes ────────────────────────────────────────────

@pytest.mark.unit
def test_vkorc1_genotype_order_independent():
    from app.services.pgx_parser_service import MatchedVariant
    gr1 = call_gene("VKORC1", {"rs9923231": MatchedVariant(rsid="rs9923231", genotype="AG")})
    gr2 = call_gene("VKORC1", {"rs9923231": MatchedVariant(rsid="rs9923231", genotype="GA")})
    assert gr1.diplotype == gr2.diplotype == "AG"
    assert gr1.phenotype == "Intermediate Sensitivity"


@pytest.mark.unit
def test_vkorc1_aa_is_high_sensitivity():
    from app.services.pgx_parser_service import MatchedVariant
    gr = call_gene("VKORC1", {"rs9923231": MatchedVariant(rsid="rs9923231", genotype="AA")})
    assert gr.phenotype == "High Sensitivity"
    assert gr.tier == 0


@pytest.mark.unit
def test_cyp3a5_tt_is_expresser():
    from app.services.pgx_parser_service import MatchedVariant
    gr = call_gene("CYP3A5", {"rs776746": MatchedVariant(rsid="rs776746", genotype="TT")})
    assert gr.diplotype == "*1/*1"
    assert "Expresser" in gr.phenotype
    assert gr.tier == 2


@pytest.mark.unit
def test_cyp3a5_cc_is_non_expresser():
    from app.services.pgx_parser_service import MatchedVariant
    gr = call_gene("CYP3A5", {"rs776746": MatchedVariant(rsid="rs776746", genotype="CC")})
    assert gr.diplotype == "*3/*3"
    assert "Non-Expresser" in gr.phenotype
    assert gr.tier == 0


@pytest.mark.unit
def test_nat2_two_different_slow_alleles_compound_het():
    from app.services.pgx_parser_service import MatchedVariant
    matched = {
        "rs1801280": MatchedVariant(rsid="rs1801280", genotype="TC"),
        "rs1799930": MatchedVariant(rsid="rs1799930", genotype="GA"),
    }
    gr = call_gene("NAT2", matched)
    assert gr.phenotype == "Slow Acetylator"
    assert set(gr.diplotype.split("/")) == {"*5", "*6"}


@pytest.mark.unit
def test_nat2_no_data_defaults_to_rapid():
    gr = call_gene("NAT2", {})
    assert gr.phenotype == "Rapid Acetylator"
    assert gr.diplotype == "*4/*4"
    assert gr.data_available is False


# ── Engine: summary grid & data_available gating ───────────────────────────

@pytest.mark.unit
def test_no_variants_at_all_produces_empty_grid():
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt"
    )
    a = analyze(res)
    total = sum(len(v) for lvl in a.summary_grid.values() for v in lvl.values())
    assert total == 0


@pytest.mark.unit
def test_cyp3a5_default_does_not_leak_into_grid():
    # CYP3A5 tier-2 (normal/expresser) triggers a real Tacrolimus recommendation,
    # but ONLY when actually observed - not merely defaulted with no data at all.
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tAG\n", "a.txt"
    )
    a = analyze(res)
    assert "Tacrolimus" not in a.summary_grid["Actionable"]["Increased Dose"]


@pytest.mark.unit
def test_cyp3a5_confirmed_tt_does_trigger_grid():
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs776746\t7\t99270539\tTT\n", "a.txt"
    )
    a = analyze(res)
    assert "Tacrolimus" in a.summary_grid["Actionable"]["Increased Dose"]


@pytest.mark.unit
def test_clopidogrel_poor_metabolizer_flags_lack_of_efficacy():
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tAA\n", "a.txt"
    )
    a = analyze(res)
    assert "Clopidogrel" in a.summary_grid["Actionable"]["Lack of Efficacy"]


@pytest.mark.unit
def test_slco1b1_heterozygous_triggers_despite_normal_tier_label():
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs4149056\t12\t21331549\tTC\n", "a.txt"
    )
    a = analyze(res)
    gr = [g for g in a.gene_results if g.gene == "SLCO1B1"][0]
    assert gr.phenotype == "Normal Function"  # per spec's literal boundary table
    assert "Simvastatin" in a.summary_grid["Actionable"]["Reduced Dose"]  # but still flagged


@pytest.mark.unit
def test_warfarin_high_sensitivity_triggers_reduced_dose():
    text = (
        "rsid\tchromosome\tposition\tgenotype\n"
        "rs9923231\t16\t31009727\tAA\n"
        "rs1799853\t10\t96702047\tGG\n"  # confirmed CYP2C9 normal (ref/ref)
    )
    res = parse_genome_file(text.encode(), "a.txt")
    a = analyze(res)
    assert "Warfarin" in a.summary_grid["Actionable"]["Reduced Dose"]
    assert "Acenocoumarol" in a.summary_grid["Actionable"]["Reduced Dose"]


@pytest.mark.unit
def test_warfarin_low_sensitivity_triggers_increased_dose():
    text = (
        "rsid\tchromosome\tposition\tgenotype\n"
        "rs9923231\t16\t31009727\tGG\n"
        "rs1799853\t10\t96702047\tGG\n"  # confirmed CYP2C9 normal (ref/ref)
    )
    res = parse_genome_file(text.encode(), "a.txt")
    a = analyze(res)
    assert "Warfarin" in a.summary_grid["Actionable"]["Increased Dose"]


@pytest.mark.unit
def test_warfarin_rule_requires_both_genes_present():
    # VKORC1-only data (no CYP2C9 at all) must NOT produce a combined
    # recommendation - incomplete data should never be silently guessed.
    text = "rsid\tchromosome\tposition\tgenotype\nrs9923231\t16\t31009727\tAA\n"
    res = parse_genome_file(text.encode(), "a.txt")
    a = analyze(res)
    assert "Warfarin" not in a.summary_grid["Actionable"]["Reduced Dose"]


@pytest.mark.unit
def test_build_summary_grid_has_all_five_evidence_levels():
    grid = build_summary_grid({})
    assert set(grid.keys()) == set(ref.EVIDENCE_LEVELS)
    for level in grid:
        assert set(grid[level].keys()) == set(ref.RECOMMENDATION_TYPES)


# ── Tested-allele transparency, source attribution, phenoconversion ───────

@pytest.mark.unit
def test_tested_alleles_populated_even_with_no_data():
    gr = call_gene("CYP2C19", {})
    assert set(gr.tested_alleles) == {"*2", "*3", "*4", "*5", "*6", "*7", "*8", "*17"}


@pytest.mark.unit
def test_nat2_recommendation_source_is_dpwg_not_cpic():
    from app.services.pgx_engine_service import gene_recommendation_notes
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs1801280\t8\t1\tCC\n", "a.txt"
    )
    a = analyze(res)
    gr_dict = {g.gene: g for g in a.gene_results}
    notes = gene_recommendation_notes(gr_dict)
    isoniazid_note = next(n for n in notes if n["gene"] == "NAT2" and n["drug"] == "Isoniazid")
    assert isoniazid_note["source"] == "DPWG"


@pytest.mark.unit
def test_phenoconversion_flags_strong_inhibitor_on_normal_genotype():
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt"
    )
    a = analyze(res, current_medications=["fluoxetine"])
    assert any(al.gene == "CYP2D6" and al.effect == "strong_inhibitor" for al in a.phenoconversion_alerts)


@pytest.mark.unit
def test_phenoconversion_suppressed_when_already_at_floor():
    # Genuine CYP2D6 *4/*4 (poor metabolizer) - an inhibitor adds no new information
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs3892097\t22\t42128945\tAA\n", "a.txt"
    )
    a = analyze(res, current_medications=["fluoxetine"])
    assert not any(al.gene == "CYP2D6" for al in a.phenoconversion_alerts)


@pytest.mark.unit
def test_phenoconversion_ignores_unrelated_medications():
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt"
    )
    a = analyze(res, current_medications=["acetaminophen", "vitamin d"])
    assert a.phenoconversion_alerts == []


@pytest.mark.unit
def test_no_medications_produces_no_alerts():
    res = parse_genome_file(
        b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt"
    )
    a = analyze(res, current_medications=None)
    assert a.phenoconversion_alerts == []


@pytest.mark.unit
def test_pediatric_notice_triggers_under_18():
    res = parse_genome_file(b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt")
    a = analyze(res, patient_age="12")
    assert a.pediatric_notice is not None
    assert "under 18" in a.pediatric_notice


@pytest.mark.unit
def test_pediatric_notice_absent_for_adult():
    res = parse_genome_file(b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt")
    a = analyze(res, patient_age="45")
    assert a.pediatric_notice is None


@pytest.mark.unit
def test_pediatric_notice_gracefully_ignores_malformed_age():
    res = parse_genome_file(b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt")
    a = analyze(res, patient_age="not-a-number")
    assert a.pediatric_notice is None


# ── Comprehensive recommendation table ─────────────────────────────────────

@pytest.mark.unit
def test_full_recommendation_table_covers_every_panel_drug():
    from app.services.pgx_189_panel import PANEL_189_MEDICINES
    res = parse_genome_file(b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt")
    a = analyze(res)
    panel_drugs = {m[0].lower() for m in PANEL_189_MEDICINES}
    table_drugs = {r.medicine.lower() for r in a.full_recommendation_table}
    assert panel_drugs == table_drugs
    assert len(a.full_recommendation_table) == 189


@pytest.mark.unit
def test_full_recommendation_table_defaults_to_standard_with_no_findings():
    res = parse_genome_file(b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt")
    a = analyze(res)
    non_standard = [r for r in a.full_recommendation_table if r.recommendation != "Standard"]
    assert non_standard == []


@pytest.mark.unit
def test_full_recommendation_table_reflects_actual_finding():
    res = parse_genome_file(b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tAA\n", "a.txt")
    a = analyze(res)
    row = next(r for r in a.full_recommendation_table if r.medicine == "Clopidogrel")
    assert row.recommendation == "Lack of efficacy"
    assert row.evidence == "Actionable"


@pytest.mark.unit
def test_full_recommendation_table_warfarin_does_not_fire_from_defaulted_genes():
    # Regression test: CYP2C9 and VKORC1 both defaulting (no data at all) must
    # NOT be mistaken for a genuine "low sensitivity" combined finding just
    # because their default tiers happen to both be 2.
    res = parse_genome_file(b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt")
    a = analyze(res)
    row = next(r for r in a.full_recommendation_table if r.medicine == "Warfarin")
    assert row.recommendation == "Standard"
    assert row.evidence == "Actionable"  # baseline evidence, not fabricated from missing data


@pytest.mark.unit
def test_full_recommendation_table_warfarin_fires_from_confirmed_genes():
    text = (
        b"rsid\tchromosome\tposition\tgenotype\n"
        b"rs9923231\t16\t31009727\tAA\n"
        b"rs1799853\t10\t96702047\tGG\n"
    )
    res = parse_genome_file(text, "a.txt")
    a = analyze(res)
    row = next(r for r in a.full_recommendation_table if r.medicine == "Warfarin")
    assert row.recommendation == "Reduced"


@pytest.mark.unit
def test_full_recommendation_table_sorted_by_specialty_then_class_then_medicine():
    res = parse_genome_file(b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n", "a.txt")
    a = analyze(res)
    keys = [(r.specialty, r.drug_class, r.medicine) for r in a.full_recommendation_table]
    assert keys == sorted(keys)


# ── Integration: real HTTP round-trip through the FastAPI app ─────────────

@pytest.mark.integration
async def test_analyze_endpoint_returns_full_report(async_client: AsyncClient):
    content = (
        b"rsid\tchromosome\tposition\tgenotype\n"
        b"rs4244285\t10\t94781859\tAA\n"  # CYP2C19 *2/*2, poor metabolizer
    )
    files = {"file": ("patient.txt", io.BytesIO(content), "text/plain")}
    resp = await async_client.post("/api/pgx/analyze", files=files, headers=_auth_headers())
    assert resp.status_code == 200
    data = resp.json()
    assert data["format_id"] == 1
    cyp2c19 = next(g for g in data["gene_results"] if g["gene"] == "CYP2C19")
    assert cyp2c19["phenotype"] == "Poor Metabolizer"
    assert "Clopidogrel" in data["summary_grid"]["Actionable"]["Lack of Efficacy"]
    assert data["disclaimer"]


@pytest.mark.integration
async def test_analyze_endpoint_rejects_bad_extension(async_client: AsyncClient):
    files = {"file": ("patient.exe", io.BytesIO(b"whatever"), "application/octet-stream")}
    resp = await async_client.post("/api/pgx/analyze", files=files, headers=_auth_headers())
    assert resp.status_code == 415


@pytest.mark.integration
async def test_analyze_endpoint_rejects_empty_file(async_client: AsyncClient):
    files = {"file": ("patient.txt", io.BytesIO(b""), "text/plain")}
    resp = await async_client.post("/api/pgx/analyze", files=files, headers=_auth_headers())
    assert resp.status_code == 400


@pytest.mark.integration
async def test_reference_endpoint_lists_all_genes(async_client: AsyncClient):
    resp = await async_client.get("/api/pgx/reference")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["genes"]) == 11
    assert data["total_snps"] == len(ref.SNP_PANEL)


@pytest.mark.integration
async def test_analyze_endpoint_accepts_medications_and_age(async_client: AsyncClient):
    content = b"rsid\tchromosome\tposition\tgenotype\nrs4244285\t10\t94781859\tGG\n"
    files = {"file": ("patient.txt", io.BytesIO(content), "text/plain")}
    data = {"current_medications": "Fluoxetine\nOmeprazole", "patient_age": "10"}
    resp = await async_client.post("/api/pgx/analyze", files=files, data=data, headers=_auth_headers())
    assert resp.status_code == 200
    body = resp.json()
    assert body["current_medications"] == ["Fluoxetine", "Omeprazole"]
    assert body["pediatric_notice"] is not None
    assert len(body["phenoconversion_alerts"]) == 2
