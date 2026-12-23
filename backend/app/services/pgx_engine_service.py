import logging
import re
from dataclasses import dataclass, field, replace
from typing import Optional

from app.services.pgx_parser_service import ParseResult
from app.services.pgx_severity_config import (
    CPIC_ACTIVITY_SCORE_GENES,
    KEY_PRIORITY_ORDER,
    NON_CLINICAL_STATUSES,
    NON_CLINICAL_STATUS_CODES,
    RECOMMENDATION_KEYS,
    SEVERITY_LEVELS,
    SEVERITY_RANK,
    derive_rule_severity,
    map_legacy_recommendation_type_to_key,
    parse_source_authority_and_version,
)
from app.services.pgx_cpic_snapshot import get_snapshot_provenance
from app.services.pgx_reference_data import (
    CORE_PANEL_RSIDS,
    CYP3A5_LABELS,
    DRUG_TAXONOMY,
    EVIDENCE_LEVELS,
    FUNCTION_SCORE,
    GENE_META,
    GUIDELINE_RULES,
    HLA_DEPENDENT_DRUGS,
    NAT2_LABELS,
    NON_SNV_HLA_TARGETS,
    PHENOCONVERSION_EFFECT_TEXT,
    PHENOCONVERSION_TABLE,
    RECOMMENDATION_TYPES,
    SNP_PANEL,
    VKORC1_LABELS,
    normalize_drug_class_label,
    phenotype_label,
    phenotype_tier_from_snapshot,
    snps_for_gene,
)

logger = logging.getLogger(__name__)

_KNOWLEDGE_PROVENANCE = {
    "catalog_source": "Internal provisional pgx_reference_data.py and pgx_189_panel.py",
    "guideline_sources": ["CPIC", "DPWG", "PharmGKB", "FDA Label"],
    "guideline_version": "CPIC Tacrolimus 2015; CYP2B6/Efavirenz 2019; Thiopurine/TPMT+NUDT15 2018; Statins 2022; Warfarin 2017",
    "guideline_effective_date": "2026-12-04 retrieval date; see report provenance table",
    "guideline_provenance": [
        {
            "authority": "CPIC",
            "topic": "CYP3A5 and tacrolimus",
            "version": "2015 guideline",
            "citation": "Birdwell et al., Clin Pharmacol Ther. PMID: 25801146",
            "url": "https://pubmed.ncbi.nlm.nih.gov/25801146/",
            "retrieved_on": "2026-12-04",
        },
        {
            "authority": "CPIC",
            "topic": "CYP2B6 and efavirenz",
            "version": "2019 guideline",
            "citation": "Desta et al., Clin Pharmacol Ther. PMID: 31006110",
            "url": "https://pubmed.ncbi.nlm.nih.gov/31006110/",
            "retrieved_on": "2026-12-04",
        },
        {
            "authority": "CPIC",
            "topic": "SLCO1B1, ABCG2, CYP2C9 and statin-associated musculoskeletal symptoms",
            "version": "2022 guideline",
            "citation": "Cooper-DeHoff et al., Clin Pharmacol Ther. PMID: 35152405",
            "url": "https://pubmed.ncbi.nlm.nih.gov/35152405/",
            "retrieved_on": "2026-12-04",
        },
        {
            "authority": "CPIC",
            "topic": "TPMT, NUDT15 and thiopurine dosing",
            "version": "2018 update (published 2019)",
            "citation": "Relling et al., Clin Pharmacol Ther. PMID: 30447069",
            "url": "https://pubmed.ncbi.nlm.nih.gov/30447069/",
            "retrieved_on": "2026-12-04",
        },
        {
            "authority": "CPIC",
            "topic": "CYP2C9, VKORC1 and warfarin dosing",
            "version": "2017 update",
            "citation": "Johnson et al., Clin Pharmacol Ther. PMID: 28198005",
            "url": "https://pubmed.ncbi.nlm.nih.gov/28198005/",
            "retrieved_on": "2026-12-04",
        },
        {
            "authority": "FDA",
            "topic": "Table of Pharmacogenetic Associations",
            "version": "Live table; product-label revisions are product-specific and were not pinned",
            "citation": "FDA Table of Pharmacogenetic Associations",
            "url": "https://www.fda.gov/medical-devices/precision-medicine/table-pharmacogenetic-associations",
            "retrieved_on": "2026-12-04",
        },
        {
            "authority": "DPWG",
            "topic": "Rules changed in this audit",
            "version": "No DPWG rule invoked for these corrections",
            "citation": "No DPWG recommendation encoded for the corrected rule paths",
            "url": "https://www.knmp.nl/patientenzorg/medicatiebewaking/farmacogenetica",
            "retrieved_on": "2026-12-04",
        },
    ],
    "clinical_validation_status": "UNVALIDATED_PROVISIONAL_RULESET",
    "engine_version": "2.1.0",
    "provisional": True,
    "provisional_banner": "PROVISIONAL - NOT FOR CLINICAL USE",
    "requires_authoritative_release_metadata": True,
    "notice": (
        "Authoritative external CPIC/DPWG release version and effective date are not pinned "
        "in runtime rules; treat outputs as provisional decision support requiring clinician verification."
    ),
}

_GENE_ASSAY_LIMITATIONS = {
    "CYP2D6": (
        "SNV-only analysis cannot detect CYP2D6 structural variants, whole-gene deletions (*5), "
        "gene duplications/multiplications (*1xN, *2xN), or CYP2D7-2D6 hybrid alleles without "
        "orthogonal copy-number (ddPCR/MLPA) assay data."
    ),
    "CYP2B6": (
        "CYP2B6*6 requires both rs3745274 and rs2279343. A lone rs3745274 marker supports *9, "
        "not *6; missing CYP2B6 alleles remain unresolved."
    ),
    "CYP3A4": (
        "Only CYP3A4*22 (rs35599367) is represented in this panel; a single marker cannot establish "
        "a comprehensive CYP3A4 diplotype or normal function."
    ),
    "UGT1A1": (
        "UGT1A1*28 (rs8175347 TA-repeat) requires dedicated fragment-length or sequencing repeat sizing; "
        "standard SNV array/VCF files alone cannot rule out reduced-function *28 alleles."
    ),
}


_CNV_OR_REPEAT_GAP_GENES = {"CYP2D6", "UGT1A1"}

ALLOWED_GENE_STATE_PAIRS = {
    ("Tested", "complete"): {
        "tier_none": False,
        "tier_required": True,
        "missing_allowed": False,
        "indet_allowed": False,
    },
    ("Tested - Actionable Variant", "complete"): {
        "tier_none": False,
        "tier_required": True,
        "missing_allowed": False,
        "indet_allowed": False,
    },
    ("Tested - No Actionable Variant", "complete"): {
        "tier_none": False,
        "tier_required": True,
        "missing_allowed": False,
        "indet_allowed": False,
    },
    ("Tested (Marker Only)", "complete"): {
        "tier_none": True,
        "tier_required": False,
        "missing_allowed": False,
        "indet_allowed": False,
    },
    ("Tested (Modifier Only)", "complete"): {
        "tier_none": True,
        "tier_required": False,
        "missing_allowed": False,
        "indet_allowed": False,
    },
    ("Actionable Variant (Partial Coverage)", "partial"): {
        "tier_none": False,
        "tier_required": False,
        "missing_allowed": True,
        "indet_allowed": True,
    },
    ("Partial Coverage (Single-Marker Screen)", "partial"): {
        "tier_none": True,
        "tier_required": False,
        "missing_allowed": True,
        "indet_allowed": True,
    },
    ("Tested (Proxy Only)", "partial"): {
        "tier_none": True,
        "tier_required": False,
        "missing_allowed": True,
        "indet_allowed": True,
    },
    ("Incomplete Coverage", "partial"): {
        "tier_none": True,
        "tier_required": False,
        "missing_allowed": True,
        "indet_allowed": True,
    },
    ("Indeterminate", "indeterminate"): {
        "tier_none": True,
        "tier_required": False,
        "missing_allowed": True,
        "indet_allowed": True,
    },
    ("Orientation Unverified", "indeterminate"): {
        "tier_none": True,
        "tier_required": False,
        "missing_allowed": True,
        "indet_allowed": True,
    },
    ("Not Tested", "not_tested"): {
        "tier_none": True,
        "tier_required": False,
        "missing_allowed": True,
        "indet_allowed": False,
    },
}


@dataclass
class DetectedVariant:
    rsid: str
    star_allele: str
    hgvs: str
    zygosity: str
    function: str
    genotype_observed: str
    phased: Optional[bool] = None
    call_status: str = "called"


@dataclass
class GeneResult:
    gene: str
    display_name: str
    phenotype_system: str
    diplotype: str
    phenotype: str
    activity_score: Optional[float]
    tier: Optional[int]
    detected_variants: list = field(default_factory=list)
    extra_findings: list = field(default_factory=list)
    drugs: tuple = ()
    note: Optional[str] = None
    data_available: bool = True
    tested_alleles: tuple = ()
    status: str = "Not Tested"
    coverage_status: str = "not_tested"
    called_snps: int = 0
    total_panel_snps: int = 0
    phasing_uncertain: bool = False
    assay_limitations: list = field(default_factory=list)
    missing_loci: list = field(default_factory=list)
    indeterminate_loci: list = field(default_factory=list)
    locus_reasons: dict = field(default_factory=dict)
    locus_statuses: dict = field(default_factory=dict)
    coverage_text: str = ""
    candidate_diplotypes: list = field(default_factory=list)
    candidate_phenotypes: list = field(default_factory=list)
    phase_status: Optional[str] = None
    most_cautious_phenotype: Optional[str] = None
    review_required: bool = False


@dataclass
class PhenoconversionAlert:
    gene: str
    medication: str
    effect: str
    genetic_phenotype: str
    note: str
    gene_status: str = "Not Tested"
    requires_pharmacist_review: bool = False
    pharmacist_review_note: Optional[str] = None
    selected_rule_id: Optional[int] = None


@dataclass
class RecommendationRow:
    specialty: str
    drug_class: str
    medicine: str
    recommendation: str
    evidence: str
    severity: str = "n/a"
    tier: str = "Not Assessed"
    primary_gene: Optional[str] = None
    genes_involved: list = field(default_factory=list)
    recommendation_key: str = "NOT ASSESSED"
    status_code: str = "not_assessed"
    assessment_status: str = "Not Tested"
    actionability_basis: Optional[str] = None
    source_authority: Optional[str] = None
    source_version: Optional[str] = None
    why_withheld: Optional[str] = None
    fda_label_flag: str = "none"
    valid_from_partial: bool = False
    approval_status: str = "draft"
    dosage_convention_assumed: bool = False
    provisional: bool = False


@dataclass
class LiteratureHit:
    rsid: str
    gene: Optional[str]
    drug: Optional[str]
    annotation: Optional[str]
    pmid: Optional[str]


@dataclass
class AnalysisResult:
    format_id: int
    format_label: str
    panel_size: int
    variants_detected: int
    gene_results: list
    summary_grid: dict
    literature_hits: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    phenoconversion_alerts: list = field(default_factory=list)
    pediatric_notice: Optional[str] = None
    full_recommendation_table: list = field(default_factory=list)
    genome_build: Optional[str] = None
    total_file_rows: int = 0
    non_panel_variants_count: int = 0
    no_call_count: int = 0
    indeterminate_count: int = 0
    uploaded_variants: list = field(default_factory=list)
    file_metadata_lines: list = field(default_factory=list)
    knowledge_provenance: dict = field(default_factory=dict)
    validation_errors: list = field(default_factory=list)
    all_called_rsids: dict = field(default_factory=dict)
    supplemental_variants_detected: int = 0
    dosage_convention: dict = field(default_factory=dict)
    rows_parsed: int = 0
    rows_rejected: int = 0
    duplicate_rows: int = 0
    discordant_duplicate_groups: int = 0
    rejected_row_reasons: list = field(default_factory=list)
    uploaded_variants_truncated: bool = False
    reason_counts: dict = field(default_factory=dict)
    confirmed_mapping: Optional[dict] = None
    unassayed_clinical_targets: list = field(default_factory=list)
    dosage_convention_assumed: bool = False
    dosage_counted_allele: str = "alt"
    dosage_build: str = "unspecified"
    enforce_approved_rules_only: bool = False
    parse_report: dict = field(default_factory=dict)
    patient_input_warnings: list = field(default_factory=list)
    patient_age_years: Optional[float] = None
    cpic_activity_score_genes: tuple = ("CYP2C9", "CYP2D6", "DPYD")
    gene_panel_metadata: list = field(default_factory=list)
    palindromic_withheld_loci: list = field(default_factory=list)


def _classify_zygosity(snp, genotype: str) -> Optional[str]:
    if not genotype:
        return None
    ref, alt = snp.ref_allele, snp.alt_allele
    if len(genotype) == 1:
        if str(getattr(snp, "chrom", "") or "").upper() not in ("X", "Y", "MT", "M"):
            return None
        if genotype == alt:
            return "alt_hom"
        if genotype == ref:
            return "ref_hom"
        return None
    if len(genotype) != 2:
        return None
    if alt == "-":
        if genotype == ref + ref:
            return "ref_hom"
        return None
    if ref not in "ACGT" or alt not in "ACGT":
        return None
    g1, g2 = genotype[0], genotype[1]
    alleles = {g1, g2}
    if alleles == {ref}:
        return "ref_hom"
    if alleles == {alt}:
        return "alt_hom"
    if alleles == {ref, alt}:
        return "het"
    return None


def _detected_variant(snp, zygosity: str, genotype: str, phased: Optional[bool] = None) -> DetectedVariant:
    function_key = snp.alt_function if zygosity in ("het", "alt_hom") else snp.ref_function
    return DetectedVariant(
        rsid=snp.rsid,
        star_allele=snp.star_allele,
        hgvs=snp.hgvs,
        zygosity="homozygous" if zygosity == "alt_hom" else "heterozygous",
        function=function_key.replace("_", " ").title(),
        genotype_observed=genotype,
        phased=phased,
        call_status="called",
    )


def _format_locus_reason_pairs(loci: list[str], locus_reasons: dict[str, str]) -> str:
    return ", ".join(f"{rsid} ({locus_reasons.get(rsid, 'UNKNOWN')})" for rsid in loci)


def _has_actionable_variant(gr: Optional[GeneResult]) -> bool:
    if not gr or not gr.detected_variants:
        return False
    return any(str(getattr(dv, "function", "") or "").strip().lower() != "normal function" for dv in gr.detected_variants)


def _format_coverage_text(
    called_snps: int,
    total_snps: int,
    missing_loci: list[str],
    indeterminate_loci: list[str],
    locus_reasons: dict[str, str],
    locus_statuses: dict[str, str],
) -> str:
    if total_snps == 0:
        return "Not assayed by SNP panel"
    if called_snps == total_snps and not missing_loci and not indeterminate_loci:
        return f"{called_snps}/{total_snps}"
    details = []
    for rsid in indeterminate_loci:
        rc = locus_reasons.get(rsid, "INVALID")
        details.append(f"{rsid} ({rc})")
    for rsid in missing_loci:
        st = locus_statuses.get(rsid, "ABSENT")
        rc = locus_reasons.get(rsid, "MISSING_FROM_FILE")
        if st == "ABSENT" or rc == "MISSING_FROM_FILE":
            details.append(f"{rsid} not in input")
        else:
            details.append(f"{rsid} ({rc})")
    if not details:
        return f"{called_snps}/{total_snps}"
    shown = ", ".join(details[:6])
    if len(details) > 6:
        shown += f" (+{len(details) - 6} more)"
    return f"{called_snps}/{total_snps} - {shown}"


def _gene_locus_inventory(gene: str, matched: dict) -> dict:
    snps = snps_for_gene(gene)
    missing_loci = []
    indeterminate_loci = []
    locus_reasons: dict[str, str] = {}
    locus_statuses: dict[str, str] = {}
    called_snps = 0
    for snp in snps:
        mv = matched.get(snp.rsid.lower())
        if not mv:
            missing_loci.append(snp.rsid)
            locus_reasons[snp.rsid] = "MISSING_FROM_FILE"
            locus_statuses[snp.rsid] = "ABSENT"
            continue
        rc = getattr(mv, "reason_code", None)
        if mv.call_status == "orientation_unverified":
            indeterminate_loci.append(snp.rsid)
            locus_reasons[snp.rsid] = rc or "ORIENTATION_UNVERIFIED"
            locus_statuses[snp.rsid] = "ORIENTATION_UNVERIFIED"
        elif mv.call_status in ("not_assayable", "unsupported_indel_or_cnv"):
            indeterminate_loci.append(snp.rsid)
            locus_reasons[snp.rsid] = rc or "NOT_ASSAYABLE_FROM_SNP_DOSAGE"
            locus_statuses[snp.rsid] = "NOT_ASSAYABLE"
        elif mv.call_status in (
            "failed_filter",
            "discordant_duplicate",
            "invalid_allele",
            "ambiguous_build",
            "unverified_convention",
            "strand_ambiguous_palindromic",
            "multiallelic_unresolved",
            "build_mismatch",
            "build_undetermined",
        ):
            indeterminate_loci.append(snp.rsid)
            locus_reasons[snp.rsid] = rc or mv.call_status.upper()
            locus_statuses[snp.rsid] = "INVALID"
        elif mv.call_status == "no_call" or not mv.genotype:
            missing_loci.append(snp.rsid)
            locus_reasons[snp.rsid] = rc or "NO_CALL"
            locus_statuses[snp.rsid] = "MISSING"
        else:
            called_snps += 1
            locus_reasons[snp.rsid] = rc or "CALLED"
            locus_statuses[snp.rsid] = "CALLED"
    return {
        "snps": snps,
        "total_panel_snps": len(snps),
        "called_snps": called_snps,
        "missing_loci": missing_loci,
        "indeterminate_loci": indeterminate_loci,
        "locus_reasons": locus_reasons,
        "locus_statuses": locus_statuses,
    }


def _limitations_for_gene(gene: str, coverage_status: str, missing_loci: list, phasing_uncertain: bool) -> list[str]:
    notes = []
    if gene in _GENE_ASSAY_LIMITATIONS:
        notes.append(_GENE_ASSAY_LIMITATIONS[gene])
    if coverage_status == "partial" and missing_loci:
        notes.append(f"Missing or no-call panel loci for {gene}: {', '.join(missing_loci)}.")
    if phasing_uncertain:
        notes.append(
            "Multiple heterozygous variants detected without phasing information; cis vs trans haplotype cannot be confirmed."
        )
    return notes


def _not_tested_result(gene: str, meta, inv: dict) -> GeneResult:
    lims = _limitations_for_gene(gene, "not_tested", inv["missing_loci"], False)
    reason_pairs = _format_locus_reason_pairs(inv["missing_loci"], inv.get("locus_reasons", {}))
    return GeneResult(
        gene=gene,
        display_name=meta.display_name,
        phenotype_system=meta.phenotype_system,
        diplotype="Not Tested",
        phenotype="Not Tested (Data Unavailable)",
        activity_score=None,
        tier=None,
        drugs=meta.drugs,
        data_available=False,
        status="Not Tested",
        coverage_status="not_tested",
        called_snps=0,
        total_panel_snps=inv["total_panel_snps"],
        assay_limitations=lims,
        missing_loci=inv["missing_loci"],
        indeterminate_loci=inv["indeterminate_loci"],
        locus_reasons=inv.get("locus_reasons", {}),
        note=(
            f"No valid panel genotype calls present for {gene} "
            f"(0/{inv['total_panel_snps']} loci called; loci reasons: {reason_pairs}). "
            f"Not tested; absence of data does NOT imply Normal (*1/*1) function."
        ),
    )


def _build_unresolved_gene_result(
    gene: str,
    meta,
    phenotype_system: str,
    inv: dict,
    indeterminate_loci: list[str],
    locus_reasons: dict[str, str],
    locus_statuses: dict[str, str],
    called_snps: int,
    missing_loci: list[str],
    note_override: Optional[str] = None,
    assay_limitations: Optional[list[str]] = None,
) -> GeneResult:
    reasons_vals = {locus_reasons.get(rs) for rs in indeterminate_loci}
    lims = (
        assay_limitations
        if assay_limitations is not None
        else _limitations_for_gene(gene, "indeterminate", missing_loci, False)
    )
    if "ORIENTATION_UNVERIFIED" in reasons_vals:
        orient_msg = "Orientation unverified - provide build / counted allele or nucleotide genotypes"
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system=phenotype_system,
            diplotype="Indeterminate",
            phenotype=orient_msg,
            activity_score=None,
            tier=None,
            drugs=meta.drugs,
            data_available=False,
            status="Orientation Unverified",
            coverage_status="indeterminate",
            called_snps=called_snps,
            total_panel_snps=inv["total_panel_snps"],
            assay_limitations=lims,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            locus_reasons=locus_reasons,
            locus_statuses=locus_statuses,
            note=orient_msg,
        )
    reason_detail = _format_locus_reason_pairs(indeterminate_loci, locus_reasons)
    if reasons_vals == {"NOT_ASSAYABLE_FROM_SNP_DOSAGE"} and called_snps == 0:
        msg = "Not assayable from SNP dosage; needs CNV / repeat assay"
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system=phenotype_system,
            diplotype="Indeterminate (Not Assayable From SNP Dosage)",
            phenotype=f"Incomplete Coverage — {msg}",
            activity_score=None,
            tier=None,
            drugs=meta.drugs,
            data_available=False,
            status="Incomplete Coverage",
            coverage_status="partial",
            called_snps=called_snps,
            total_panel_snps=inv["total_panel_snps"],
            assay_limitations=lims,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            locus_reasons=locus_reasons,
            locus_statuses=locus_statuses,
            note=msg,
        )
    return GeneResult(
        gene=gene,
        display_name=meta.display_name,
        phenotype_system=phenotype_system,
        diplotype="Indeterminate",
        phenotype=f"Indeterminate ({reason_detail})",
        activity_score=None,
        tier=None,
        drugs=meta.drugs,
        data_available=False,
        status="Indeterminate",
        coverage_status="indeterminate",
        called_snps=called_snps,
        total_panel_snps=inv["total_panel_snps"],
        assay_limitations=lims,
        missing_loci=missing_loci,
        indeterminate_loci=indeterminate_loci,
        locus_reasons=locus_reasons,
        locus_statuses=locus_statuses,
        note=note_override or f"{gene} contains unresolved locus call(s): {reason_detail}.",
    )


def _phenotype_label_for_tier(gene: str, tier: int, meta) -> str:
    if gene == "NAT2":
        return NAT2_LABELS.get(tier, f"Tier {tier}")
    return phenotype_label(gene, tier)


def _compute_phase_candidates(gene: str, findings: list, meta) -> dict:
    alleles: list[tuple[str, float, str]] = []
    for snp, zyg, _gt, _ph in findings:
        val = snp.effective_activity_value
        fn = snp.alt_function
        alleles.append((snp.star_allele, val, fn))
        if zyg == "alt_hom":
            alleles.append((snp.star_allele, val, fn))

    if len(alleles) < 2:
        return {
            "candidate_diplotypes": [],
            "candidate_phenotypes": [],
            "most_cautious_phenotype": None,
        }

    s0, v0, fn0 = alleles[0]
    s1, v1, fn1 = alleles[1]
    def_star = meta.default_star

    if gene == "TPMT" and {s0, s1} == {"*3B", "*3C"}:
        cis_dip = "*1/*3A"
    elif gene == "CYP2B6" and {s0, s1} == {"*9", "*4"}:
        cis_dip = "*1/*6"
    else:
        cis_dip = f"{def_star}/({s0}+{s1})"
    trans_dip = f"{s0}/{s1}"
    candidate_diplotypes = list(dict.fromkeys([cis_dip, trans_dip]))

    cis_score = round(1.0 + min(v0, v1), 4)
    trans_score = round(v0 + v1, 4)

    cis_fn = fn0 if v0 <= v1 else fn1
    pair_cis_0 = "normal_function"
    pair_cis_1 = "no_function" if (gene == "SLCO1B1" and cis_fn == "decreased_function") else cis_fn
    pair_tr_0 = "no_function" if (gene == "SLCO1B1" and fn0 == "decreased_function") else fn0
    pair_tr_1 = "no_function" if (gene == "SLCO1B1" and fn1 == "decreased_function") else fn1

    def _tier_or_none(**kw):
        try:
            return phenotype_tier_from_snapshot(gene, **kw)
        except FileNotFoundError:
            return None  # Round 13: missing snapshot -> existing heuristic fallback below

    t_cis = _tier_or_none(activity_score=cis_score, fn_pair=(pair_cis_0, pair_cis_1))
    if t_cis is None:
        t_cis = 0 if cis_score <= 0 else (1 if cis_score < 2.0 else (2 if cis_score == 2.0 else 3))

    t_trans = _tier_or_none(activity_score=trans_score, fn_pair=(pair_tr_0, pair_tr_1))
    if t_trans is None:
        t_trans = 0 if trans_score <= 0 else (1 if trans_score < 2.0 else (2 if trans_score == 2.0 else 3))

    cand_tiers = [t_cis, t_trans]
    candidate_phenotypes = list(dict.fromkeys([
        _phenotype_label_for_tier(gene, t_cis, meta),
        _phenotype_label_for_tier(gene, t_trans, meta),
    ]))
    cautious_tier = min(cand_tiers)
    most_cautious = _phenotype_label_for_tier(gene, cautious_tier, meta)
    return {
        "candidate_diplotypes": candidate_diplotypes,
        "candidate_phenotypes": candidate_phenotypes,
        "most_cautious_phenotype": most_cautious,
    }


def _call_generic(gene: str, matched: dict) -> GeneResult:
    meta = GENE_META[gene]
    inv = _gene_locus_inventory(gene, matched)
    snps = inv["snps"]
    total_snps = inv["total_panel_snps"]
    called_snps = inv["called_snps"]
    missing_loci = list(inv["missing_loci"])
    indeterminate_loci = list(inv["indeterminate_loci"])
    locus_reasons = dict(inv.get("locus_reasons", {}))
    locus_statuses = dict(inv.get("locus_statuses", {}))

    if called_snps == 0 and not indeterminate_loci:
        return _not_tested_result(gene, meta, inv)

    findings = []
    info_normal = []
    for snp in snps:
        mv = matched.get(snp.rsid.lower())
        if not mv or mv.call_status != "called" or not mv.genotype:
            continue
        zyg = _classify_zygosity(snp, mv.genotype)
        if zyg is None:
            called_snps = max(0, called_snps - 1)
            if snp.rsid not in indeterminate_loci:
                indeterminate_loci.append(snp.rsid)
            locus_reasons[snp.rsid] = "ALLELE_NOT_IN_PANEL"
            locus_statuses[snp.rsid] = "INVALID"
            continue
        if zyg == "ref_hom":
            continue
        if snp.alt_function == "normal_function" and snp.ref_function == "normal_function":
            info_normal.append((snp, zyg, mv.genotype, mv.phased))
            continue
        findings.append((snp, zyg, mv.genotype, mv.phased))

    has_indeterminate = len(indeterminate_loci) > 0
    discordant_loci = [
        r for r in indeterminate_loci
        if matched.get(r.lower()) and matched[r.lower()].call_status == "discordant_duplicate"
    ]
    if discordant_loci:
        conflict_msgs = [
            matched[r.lower()].warning
            or f"Conflicting duplicate calls for {r}; all copies are indeterminate."
            for r in discordant_loci
        ]
        detected_pre = [
            _detected_variant(snp, zyg, genotype, phased=phased)
            for snp, zyg, genotype, phased in findings + info_normal
        ]
        res_indet = _build_unresolved_gene_result(
            gene,
            meta,
            meta.phenotype_system,
            inv,
            indeterminate_loci,
            locus_reasons,
            locus_statuses,
            called_snps,
            missing_loci,
            note_override=" ".join(dict.fromkeys(conflict_msgs)),
        )
        res_indet.detected_variants = detected_pre
        return res_indet
    if has_indeterminate and not findings:
        return _build_unresolved_gene_result(
            gene,
            meta,
            meta.phenotype_system,
            inv,
            indeterminate_loci,
            locus_reasons,
            locus_statuses,
            called_snps,
            missing_loci,
        )

    assay_scope_complete = gene not in _CNV_OR_REPEAT_GAP_GENES
    coverage_status = (
        "complete"
        if called_snps == total_snps and not missing_loci and not indeterminate_loci and assay_scope_complete
        else "partial"
    )

    if not findings and coverage_status != "complete":
        lims = _limitations_for_gene(gene, "partial", missing_loci, False)
        if missing_loci:
            partial_note = (
                f"Only {called_snps}/{total_snps} panel loci called reference/wild-type for {gene}; "
                f"cannot confirm normal *1/*1 diplotype with missing loci: {', '.join(missing_loci)}."
            )
            if gene == "CYP2C9":
                checked_common = []
                for rsid, allele_label in (("rs1799853", "*2"), ("rs1057910", "*3")):
                    mv = matched.get(rsid)
                    snp = SNP_PANEL[rsid]
                    if mv and mv.call_status == "called" and mv.genotype and _classify_zygosity(snp, mv.genotype) == "ref_hom":
                        checked_common.append(allele_label)
                if checked_common:
                    partial_note = (
                        f"No CYP2C9 {'/'.join(checked_common)} detected among assayed loci. "
                        f"Untested alleles remain missing: {', '.join(missing_loci)}; CYP2C9 normal function is not confirmed."
                    )
        else:
            partial_note = _GENE_ASSAY_LIMITATIONS.get(
                gene,
                f"Only {called_snps}/{total_snps} panel loci called reference/wild-type for {gene}; CNV/repeat alleles cannot be ruled out.",
            )
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system=meta.phenotype_system,
            diplotype="Indeterminate (Partial Assay)",
            phenotype="Incomplete Coverage — Normal Not Confirmed",
            activity_score=None,
            tier=None,
            drugs=meta.drugs,
            data_available=False,
            status="Incomplete Coverage",
            coverage_status="partial",
            called_snps=called_snps,
            total_panel_snps=total_snps,
            assay_limitations=lims,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            note=partial_note,
        )

    if coverage_status != "complete":
        lims = _limitations_for_gene(gene, "partial", missing_loci, False)
        detected = [
            _detected_variant(snp, zyg, genotype, phased=phased)
            for snp, zyg, genotype, phased in findings + info_normal
        ]
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system=meta.phenotype_system,
            diplotype="Indeterminate (Partial Assay)",
            phenotype="Incomplete Coverage — Phenotype Not Confirmed",
            activity_score=None,
            tier=None,
            detected_variants=detected,
            drugs=meta.drugs,
            data_available=bool(called_snps),
            status="Incomplete Coverage",
            coverage_status="partial",
            called_snps=called_snps,
            total_panel_snps=total_snps,
            assay_limitations=lims,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            note=(
                f"Only {called_snps}/{total_snps} configured panel loci were called for {gene}; "
                "the result cannot establish a complete phenotype."
            ),
        )

    if len(findings) > 1:
        # Round 13 (e): phased TPMT *3A cis/trans resolution (mirrors DB caller).
        if gene == "TPMT" and coverage_status == "complete":
            _by_rsid = {snp.rsid: (snp, zyg, gt, ph) for snp, zyg, gt, ph in findings}
            if set(_by_rsid) == {"rs1800460", "rs1142345"} and all(v[1] == "het" and v[3] for v in _by_rsid.values()):
                _i460 = str(_by_rsid["rs1800460"][2] or "").upper().find("A")
                _i345 = str(_by_rsid["rs1142345"][2] or "").upper().find("G")
                if _i460 >= 0 and _i345 >= 0:
                    _cis = _i460 == _i345
                    _detected_tpmt = [
                        _detected_variant(snp, zyg, gt, phased=ph) for snp, zyg, gt, ph in findings + info_normal
                    ]
                    return GeneResult(
                        gene=gene,
                        display_name=meta.display_name,
                        phenotype_system=meta.phenotype_system,
                        diplotype="*1/*3A" if _cis else "*3B/*3C",
                        phenotype="Intermediate Metabolizer" if _cis else "Poor Metabolizer",
                        activity_score=None,
                        tier=1 if _cis else 0,
                        detected_variants=_detected_tpmt,
                        drugs=meta.drugs,
                        data_available=True,
                        status="Tested",
                        coverage_status="complete",
                        called_snps=called_snps,
                        total_panel_snps=total_snps,
                        phasing_uncertain=False,
                        assay_limitations=_limitations_for_gene(gene, "complete", missing_loci, False),
                        missing_loci=missing_loci,
                        indeterminate_loci=indeterminate_loci,
                        note=(
                            "Phased TPMT rs1800460/rs1142345 in cis (*3A haplotype) confirmed with complete panel coverage."
                            if _cis else
                            "Phased TPMT rs1800460/rs1142345 in trans (*3B/*3C) confirmed with complete panel coverage."
                        ),
                    )
        lims = _limitations_for_gene(gene, coverage_status, missing_loci, True)
        detected = [
            _detected_variant(snp, zyg, genotype, phased=phased)
            for snp, zyg, genotype, phased in findings + info_normal
        ]
        cand = _compute_phase_candidates(gene, findings, meta)
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system=meta.phenotype_system,
            diplotype=f"Indeterminate ({' or '.join(cand['candidate_diplotypes'])})" if cand["candidate_diplotypes"] else "Indeterminate (Haplotype Phase Required)",
            phenotype="Indeterminate (Phase required)",
            activity_score=None,
            tier=None,
            detected_variants=detected,
            drugs=meta.drugs,
            data_available=True,
            status="Indeterminate",
            coverage_status="indeterminate",
            called_snps=called_snps,
            total_panel_snps=total_snps,
            phasing_uncertain=True,
            assay_limitations=lims,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            candidate_diplotypes=cand["candidate_diplotypes"],
            candidate_phenotypes=cand["candidate_phenotypes"],
            phase_status="Phase required",
            most_cautious_phenotype=cand["most_cautious_phenotype"],
            note=(
                f"Phase required: multiple heterozygous/variant loci cannot distinguish cis vs trans without haplotype phasing. "
                f"Candidate diplotypes: {', '.join(cand['candidate_diplotypes'])}; "
                f"candidate phenotypes: {', '.join(cand['candidate_phenotypes'])}; "
                f"most cautious candidate: {cand['most_cautious_phenotype'] or 'Indeterminate'}."
            ),
        )

    findings.sort(key=lambda item: item[0].effective_activity_value)

    het_unphased = [item for item in findings if item[1] == "het" and not item[3]]
    phasing_uncertain = len(het_unphased) >= 2

    slots = [None, None]
    extra = []
    for snp, zyg, genotype, phased in findings:
        if zyg == "alt_hom":
            if slots[0] is None and slots[1] is None:
                slots[0] = (snp, zyg, genotype, phased)
                slots[1] = (snp, zyg, genotype, phased)
            else:
                extra.append((snp, zyg, genotype, phased))
            continue
        if slots[0] is None:
            slots[0] = (snp, zyg, genotype, phased)
        elif slots[1] is None:
            slots[1] = (snp, zyg, genotype, phased)
        else:
            extra.append((snp, zyg, genotype, phased))

    ref_score = FUNCTION_SCORE["normal_function"]
    star0 = slots[0][0].star_allele if slots[0] else meta.default_star
    star1 = slots[1][0].star_allele if slots[1] else meta.default_star
    score0 = slots[0][0].effective_activity_value if slots[0] else ref_score
    score1 = slots[1][0].effective_activity_value if slots[1] else ref_score
    fn0 = slots[0][0].alt_function if slots[0] else "normal_function"
    fn1 = slots[1][0].alt_function if slots[1] else "normal_function"

    total = round(score0 + score1, 4)
    _HIGH_RISK_GUARD_VERIFIED_SNPS = {
        "DPYD": frozenset({"rs3918290", "rs55886062", "rs67376798", "rs75017182"}),
        "CYP2C9": frozenset({"rs1799853", "rs1057910", "rs28371686", "rs9332131"}),
        "NUDT15": frozenset({"rs116855232"}),
        "TPMT": frozenset({"rs1800462", "rs1800460", "rs1142345"}),
    }
    if gene in _HIGH_RISK_GUARD_VERIFIED_SNPS and findings:
        unverified_rsids = [snp.rsid for snp, _z, _g, _ph in findings if snp.rsid not in _HIGH_RISK_GUARD_VERIFIED_SNPS[gene]]
        if unverified_rsids:
            detected_guard = [_detected_variant(s, z, g, phased=ph) for s, z, g, ph in findings + info_normal]
            return GeneResult(
                gene=gene,
                display_name=meta.display_name,
                phenotype_system=meta.phenotype_system,
                diplotype="Indeterminate",
                phenotype=f"Indeterminate (Unverified variant allele: {', '.join(unverified_rsids)})",
                activity_score=None,
                tier=None,
                detected_variants=detected_guard,
                drugs=meta.drugs,
                data_available=False,
                status="Indeterminate",
                coverage_status="indeterminate",
                called_snps=called_snps,
                total_panel_snps=total_snps,
                missing_loci=missing_loci,
                indeterminate_loci=indeterminate_loci,
                review_required=True,
                note=(
                    f"Detected variant allele(s) {', '.join(unverified_rsids)} in {gene} lack a verified CPIC "
                    "phenotype table assignment; clinical guidance is withheld (never defaulted to Standard)."
                ),
            )

    pair_fn0 = "no_function" if gene == "SLCO1B1" and fn0 == "decreased_function" else fn0
    pair_fn1 = "no_function" if gene == "SLCO1B1" and fn1 == "decreased_function" else fn1
    tier = phenotype_tier_from_snapshot(gene, activity_score=total, fn_pair=(pair_fn0, pair_fn1))
    if tier is None:
        if total <= 0:
            tier = 0
        elif total < 2.0:
            tier = 1
        elif total == 2.0:
            tier = 2
        elif total < 3.0:
            tier = 3
        else:
            tier = 4

    detected = []
    seen_slot_ids = set()
    for slot in (slots[0], slots[1]):
        if slot:
            s, z, g, ph = slot
            slot_id = (s.rsid, z, g)
            if slot_id in seen_slot_ids:
                continue
            seen_slot_ids.add(slot_id)
            detected.append(_detected_variant(s, z, g, phased=ph))
    for s, z, g, ph in info_normal:
        slot_id = (s.rsid, z, g)
        if slot_id not in seen_slot_ids:
            seen_slot_ids.add(slot_id)
            detected.append(_detected_variant(s, z, g, phased=ph))
    extra_dv = [_detected_variant(s, z, g, phased=ph) for s, z, g, ph in extra]

    lims = _limitations_for_gene(gene, coverage_status, missing_loci, phasing_uncertain)

    if has_indeterminate:
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system=meta.phenotype_system,
            diplotype="Indeterminate",
            phenotype="Indeterminate (Partial Variant + QC Conflict)",
            activity_score=None,
            tier=None,
            detected_variants=detected,
            extra_findings=extra_dv,
            drugs=meta.drugs,
            data_available=True,
            status="Indeterminate",
            coverage_status="indeterminate",
            called_snps=called_snps,
            total_panel_snps=total_snps,
            phasing_uncertain=phasing_uncertain,
            assay_limitations=lims,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            note=f"Actionable variant(s) detected, but QC/indeterminate call(s) at {', '.join(indeterminate_loci)} prevent complete phenotype assignment.",
        )

    if extra:
        cand = _compute_phase_candidates(gene, findings, meta)
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system=meta.phenotype_system,
            diplotype=f"Indeterminate ({' or '.join(cand['candidate_diplotypes'])})" if cand["candidate_diplotypes"] else "Indeterminate",
            phenotype="Indeterminate (Phase required)",
            activity_score=None,
            tier=None,
            detected_variants=detected,
            extra_findings=extra_dv,
            drugs=meta.drugs,
            data_available=True,
            status="Indeterminate",
            coverage_status="indeterminate",
            called_snps=called_snps,
            total_panel_snps=total_snps,
            phasing_uncertain=True,
            assay_limitations=lims,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            candidate_diplotypes=cand["candidate_diplotypes"],
            candidate_phenotypes=cand["candidate_phenotypes"],
            phase_status="Phase required",
            most_cautious_phenotype=cand["most_cautious_phenotype"],
            note=f"{len(extra)} additional variant(s) detected beyond two diploid haplotype slots; phase required.",
        )

    if coverage_status == "complete":
        if findings:
            status = "Tested"
            if phasing_uncertain:
                note = "Unphased multiple heterozygous alleles assumed trans; cis configuration would change activity score."
            elif gene in _GENE_ASSAY_LIMITATIONS:
                note = _GENE_ASSAY_LIMITATIONS[gene]
            else:
                note = None
        else:
            status = "Tested - No Actionable Variant"
            note = _GENE_ASSAY_LIMITATIONS.get(gene)
    else:
        status = "Actionable Variant (Partial Coverage)"
        gap_detail = f"missing: {', '.join(missing_loci)}" if missing_loci else "unassayed structural/repeat alleles"
        note = (
            f"Detected variant allele(s) with {called_snps}/{total_snps} panel loci called "
            f"({gap_detail}); untested alleles could further alter diplotype."
        )

    return GeneResult(
        gene=gene,
        display_name=meta.display_name,
        phenotype_system=meta.phenotype_system,
        diplotype=f"{star0}/{star1}",
        phenotype=phenotype_label(gene, tier),
        activity_score=total if gene in CPIC_ACTIVITY_SCORE_GENES else None,
        tier=tier,
        detected_variants=detected,
        extra_findings=extra_dv,
        drugs=meta.drugs,
        data_available=True,
        status=status,
        coverage_status=coverage_status,
        called_snps=called_snps,
        total_panel_snps=total_snps,
        phasing_uncertain=phasing_uncertain,
        assay_limitations=lims,
        missing_loci=missing_loci,
        indeterminate_loci=indeterminate_loci,
        note=note,
    )


def _call_vkorc1(matched: dict) -> GeneResult:
    meta = GENE_META["VKORC1"]
    inv = _gene_locus_inventory("VKORC1", matched)
    snp = SNP_PANEL["rs9923231"]
    mv = matched.get("rs9923231")

    if inv["indeterminate_loci"] or (mv and mv.call_status not in ("called", "no_call")):
        indet = inv["indeterminate_loci"] or ["rs9923231"]
        l_reasons = dict(inv.get("locus_reasons", {}))
        l_statuses = dict(inv.get("locus_statuses", {}))
        if not l_reasons.get("rs9923231") and mv:
            l_reasons["rs9923231"] = getattr(mv, "reason_code", None) or mv.call_status.upper()
        if "rs9923231" not in l_statuses:
            l_statuses["rs9923231"] = "ORIENTATION_UNVERIFIED" if l_reasons.get("rs9923231") == "ORIENTATION_UNVERIFIED" else "INVALID"
        return _build_unresolved_gene_result(
            "VKORC1",
            meta,
            "sensitivity",
            inv,
            indet,
            l_reasons,
            l_statuses,
            inv["called_snps"],
            inv["missing_loci"],
            note_override=mv.warning if mv and mv.warning else None,
        )

    if not mv or mv.call_status != "called" or not mv.genotype:
        return _not_tested_result("VKORC1", meta, inv)

    g = "".join(sorted(mv.genotype))
    label = VKORC1_LABELS.get(g)
    if not label:
        return GeneResult(
            gene="VKORC1",
            display_name=meta.display_name,
            phenotype_system="sensitivity",
            diplotype="Indeterminate",
            phenotype="Indeterminate",
            activity_score=None,
            tier=None,
            drugs=meta.drugs,
            data_available=False,
            status="Indeterminate",
            coverage_status="indeterminate",
            called_snps=0,
            total_panel_snps=1,
            indeterminate_loci=["rs9923231"],
            note=f"Unexpected genotype '{g}' for rs9923231 (expected GG/AG/AA).",
        )
    tier = {"GG": 2, "AG": 1, "AA": 0}[g]
    zyg = "homozygous" if g in ("GG", "AA") else "heterozygous"
    detected = []
    if g != "GG":
        detected.append(
            DetectedVariant(
                rsid="rs9923231",
                star_allele="A",
                hgvs=snp.hgvs,
                zygosity=zyg,
                function="Increased Sensitivity",
                genotype_observed=mv.genotype,
                phased=mv.phased,
            )
        )
    return GeneResult(
        gene="VKORC1",
        display_name=meta.display_name,
        phenotype_system="sensitivity",
        diplotype=g,
        phenotype=label,
        activity_score=None,
        tier=tier,
        detected_variants=detected,
        drugs=meta.drugs,
        data_available=True,
        status="Tested" if detected else "Tested - No Actionable Variant",
        coverage_status="complete",
        called_snps=1,
        total_panel_snps=1,
    )


def _call_cyp4f2(matched: dict) -> GeneResult:
    gene = "CYP4F2"
    meta = GENE_META[gene]
    inv = _gene_locus_inventory(gene, matched)
    rsid = "rs2108622"
    snp = SNP_PANEL[rsid]
    mv = matched.get(rsid)

    if inv["indeterminate_loci"] or (mv and mv.call_status not in ("called", "no_call")):
        indet = inv["indeterminate_loci"] or [rsid]
        l_reasons = dict(inv.get("locus_reasons", {}))
        l_statuses = dict(inv.get("locus_statuses", {}))
        if not l_reasons.get(rsid) and mv:
            l_reasons[rsid] = getattr(mv, "reason_code", None) or mv.call_status.upper()
        if rsid not in l_statuses:
            l_statuses[rsid] = "ORIENTATION_UNVERIFIED" if l_reasons.get(rsid) == "ORIENTATION_UNVERIFIED" else "INVALID"
        return _build_unresolved_gene_result(
            gene, meta, "modifier", inv, indet, l_reasons, l_statuses,
            inv["called_snps"], inv["missing_loci"],
            note_override=mv.warning if mv and mv.warning else None,
        )

    if not mv or mv.call_status != "called" or not mv.genotype:
        return _not_tested_result(gene, meta, inv)

    zyg = _classify_zygosity(snp, mv.genotype)
    if zyg is None:
        return _build_unresolved_gene_result(
            gene, meta, "modifier", inv, [rsid], {rsid: "ALLELE_NOT_IN_PANEL"}, {rsid: "INVALID"},
            inv["called_snps"], inv["missing_loci"],
            note_override=f"Unexpected genotype '{mv.genotype}' for {rsid}.",
        )

    if zyg == "alt_hom":
        diplotype = "*3/*3"
        pheno = "rs2108622 (CYP4F2*3): variant carrier (two copies). Warfarin dose-requirement modifier. No CPIC phenotype or activity score."
        detected = [_detected_variant(snp, zyg, mv.genotype, mv.phased)]
    elif zyg == "het":
        diplotype = "*1/*3"
        pheno = "rs2108622 (CYP4F2*3): variant carrier (one copy). Warfarin dose-requirement modifier. No CPIC phenotype or activity score."
        detected = [_detected_variant(snp, zyg, mv.genotype, mv.phased)]
    else:
        diplotype = "*1/*1"
        pheno = "rs2108622 (CYP4F2*3): non-carrier. Warfarin dose-requirement modifier. No CPIC phenotype or activity score."
        detected = []

    return GeneResult(
        gene=gene,
        display_name=meta.display_name,
        phenotype_system="modifier",
        diplotype=diplotype,
        phenotype=pheno,
        activity_score=None,
        tier=None,
        detected_variants=detected,
        drugs=meta.drugs,
        data_available=True,
        status="Tested (Modifier Only)",
        coverage_status="complete",
        called_snps=inv["called_snps"],
        total_panel_snps=inv["total_panel_snps"],
        missing_loci=inv["missing_loci"],
        locus_reasons=inv.get("locus_reasons", {}),
        locus_statuses=inv.get("locus_statuses", {}),
    )


def _call_cyp3a5(matched: dict) -> GeneResult:
    meta = GENE_META["CYP3A5"]
    inv = _gene_locus_inventory("CYP3A5", matched)
    snp = SNP_PANEL["rs776746"]
    mv = matched.get("rs776746")

    if inv["indeterminate_loci"] or (mv and mv.call_status not in ("called", "no_call")):
        indet = inv["indeterminate_loci"] or ["rs776746"]
        l_reasons = dict(inv.get("locus_reasons", {}))
        l_statuses = dict(inv.get("locus_statuses", {}))
        if not l_reasons.get("rs776746") and mv:
            l_reasons["rs776746"] = getattr(mv, "reason_code", None) or mv.call_status.upper()
        if "rs776746" not in l_statuses:
            l_statuses["rs776746"] = "ORIENTATION_UNVERIFIED" if l_reasons.get("rs776746") == "ORIENTATION_UNVERIFIED" else "INVALID"
        return _build_unresolved_gene_result(
            "CYP3A5",
            meta,
            "expresser",
            inv,
            indet,
            l_reasons,
            l_statuses,
            inv["called_snps"],
            inv["missing_loci"],
            note_override=mv.warning if mv and mv.warning else None,
        )

    if not mv or mv.call_status != "called" or not mv.genotype:
        return _not_tested_result("CYP3A5", meta, inv)

    g = "".join(sorted(mv.genotype))
    functional_count = g.count("T")
    nonfunctional_count = g.count("C")
    if functional_count + nonfunctional_count != 2:
        return GeneResult(
            gene="CYP3A5",
            display_name=meta.display_name,
            phenotype_system="expresser",
            diplotype="Indeterminate",
            phenotype="Indeterminate",
            activity_score=None,
            tier=None,
            drugs=meta.drugs,
            data_available=False,
            status="Indeterminate",
            coverage_status="indeterminate",
            called_snps=0,
            total_panel_snps=1,
            indeterminate_loci=["rs776746"],
            note=f"Unexpected genotype '{g}' for rs776746 (expected combination of T/C).",
        )
    star0, star1 = ("*1", "*1") if g == "TT" else ("*3", "*3") if g == "CC" else ("*1", "*3")
    tier = 2 if g == "TT" else 0 if g == "CC" else 1
    detected = []
    if g != "TT":
        detected.append(
            DetectedVariant(
                rsid="rs776746",
                star_allele="*3",
                hgvs=snp.hgvs,
                zygosity="homozygous" if g == "CC" else "heterozygous",
                function="No Function",
                genotype_observed=mv.genotype,
                phased=mv.phased,
            )
        )
    return GeneResult(
        gene="CYP3A5",
        display_name=meta.display_name,
        phenotype_system="expresser",
        diplotype=f"{star0}/{star1}",
        phenotype=CYP3A5_LABELS[tier],
        activity_score=None,
        tier=tier,
        detected_variants=detected,
        drugs=meta.drugs,
        data_available=True,
        status="Tested" if detected else "Tested - No Actionable Variant",
        coverage_status="complete",
        called_snps=1,
        total_panel_snps=1,
    )


def _call_nat2(matched: dict) -> GeneResult:
    meta = GENE_META["NAT2"]
    inv = _gene_locus_inventory("NAT2", matched)
    slow_snps = [s for s in snps_for_gene("NAT2") if s.alt_function == "decreased_function"]
    total_snps = inv["total_panel_snps"]
    called_snps = inv["called_snps"]
    missing_loci = list(inv["missing_loci"])
    indeterminate_loci = list(inv["indeterminate_loci"])
    locus_reasons = dict(inv.get("locus_reasons", {}))
    locus_statuses = dict(inv.get("locus_statuses", {}))

    if called_snps == 0 and not indeterminate_loci:
        return _not_tested_result("NAT2", meta, inv)

    slots = []
    detected = []
    phasing_uncertain = False
    het_count = 0

    for snp in slow_snps:
        mv = matched.get(snp.rsid.lower())
        if not mv or mv.call_status != "called" or not mv.genotype:
            continue
        zyg = _classify_zygosity(snp, mv.genotype)
        if zyg is None:
            called_snps = max(0, called_snps - 1)
            if snp.rsid not in indeterminate_loci:
                indeterminate_loci.append(snp.rsid)
            locus_reasons[snp.rsid] = "ALLELE_NOT_IN_PANEL"
            locus_statuses[snp.rsid] = "INVALID"
            continue
        if zyg == "het":
            het_count += 1
            slots.append(snp.star_allele)
            detected.append(_detected_variant(snp, zyg, mv.genotype, phased=mv.phased))
        elif zyg == "alt_hom":
            slots.append(snp.star_allele)
            slots.append(snp.star_allele)
            detected.append(_detected_variant(snp, zyg, mv.genotype, phased=mv.phased))

    phasing_uncertain = het_count >= 2
    has_indeterminate = len(indeterminate_loci) > 0
    discordant_loci = [
        r for r in indeterminate_loci
        if matched.get(r.lower()) and matched[r.lower()].call_status == "discordant_duplicate"
    ]
    if discordant_loci:
        conflict_msgs = [
            matched[r.lower()].warning
            or f"Conflicting duplicate calls for {r}; all copies are indeterminate."
            for r in discordant_loci
        ]
        res_nat = _build_unresolved_gene_result(
            "NAT2",
            meta,
            "acetylator",
            inv,
            indeterminate_loci,
            locus_reasons,
            locus_statuses,
            called_snps,
            missing_loci,
            note_override=" ".join(dict.fromkeys(conflict_msgs)),
        )
        res_nat.detected_variants = detected
        return res_nat
    coverage_status = "complete" if called_snps == total_snps and not missing_loci and not has_indeterminate else "partial"

    if has_indeterminate and not detected:
        return _build_unresolved_gene_result(
            "NAT2",
            meta,
            "acetylator",
            inv,
            indeterminate_loci,
            locus_reasons,
            locus_statuses,
            called_snps,
            missing_loci,
        )

    if not detected and coverage_status != "complete":
        return GeneResult(
            gene="NAT2",
            display_name=meta.display_name,
            phenotype_system="acetylator",
            diplotype="Indeterminate (Partial Assay)",
            phenotype="Incomplete Coverage — Acetylator Status Not Confirmed",
            activity_score=None,
            tier=None,
            drugs=meta.drugs,
            data_available=False,
            status="Incomplete Coverage",
            coverage_status="partial",
            called_snps=called_snps,
            total_panel_snps=total_snps,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            locus_reasons=locus_reasons,
            note=(
                f"Only {called_snps}/{total_snps} NAT2 panel loci were called reference; "
                f"cannot confirm Rapid Acetylator status with missing loci: {_format_locus_reason_pairs(missing_loci, locus_reasons)}."
            ),
        )

    extra = slots[2:]
    if extra or phasing_uncertain or has_indeterminate:
        slow_findings = [
            (
                snp,
                _classify_zygosity(snp, matched[snp.rsid.lower()].genotype),
                matched[snp.rsid.lower()].genotype,
                matched[snp.rsid.lower()].phased,
            )
            for snp in slow_snps
            if matched.get(snp.rsid.lower())
            and matched[snp.rsid.lower()].call_status == "called"
            and matched[snp.rsid.lower()].genotype
            and _classify_zygosity(snp, matched[snp.rsid.lower()].genotype) in ("het", "alt_hom")
        ]
        cand = _compute_phase_candidates("NAT2", slow_findings, meta) if not has_indeterminate else {
            "candidate_diplotypes": [],
            "candidate_phenotypes": [],
            "most_cautious_phenotype": None,
        }
        return GeneResult(
            gene="NAT2",
            display_name=meta.display_name,
            phenotype_system="acetylator",
            diplotype=(
                f"Indeterminate ({' or '.join(cand['candidate_diplotypes'])})"
                if cand["candidate_diplotypes"]
                else "Indeterminate"
            ),
            phenotype="Indeterminate (Phase required)" if cand["candidate_diplotypes"] else "Indeterminate (QC Review Required)",
            activity_score=None,
            tier=None,
            detected_variants=detected,
            drugs=meta.drugs,
            data_available=True,
            status="Indeterminate",
            coverage_status="indeterminate",
            called_snps=called_snps,
            total_panel_snps=total_snps,
            phasing_uncertain=bool(phasing_uncertain or extra),
            assay_limitations=_limitations_for_gene("NAT2", "indeterminate", missing_loci, True),
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            candidate_diplotypes=cand["candidate_diplotypes"],
            candidate_phenotypes=cand["candidate_phenotypes"],
            phase_status="Phase required" if cand["candidate_diplotypes"] else None,
            most_cautious_phenotype=cand["most_cautious_phenotype"],
            note=(
                "NAT2 carries >=2 heterozygous or extra slow-allele SNPs without phase confirmation "
                f"(Candidate diplotypes: {', '.join(cand['candidate_diplotypes'])}; "
                f"most cautious: {cand['most_cautious_phenotype'] or 'Slow Acetylator'})."
                if cand["candidate_diplotypes"]
                else "NAT2 contains unresolved locus QC preventing complete acetylator assignment."
            ),
        )

    while len(slots) < 2:
        slots.append(meta.default_star)
    slow_count = sum(1 for s in slots if s != meta.default_star)
    if coverage_status != "complete":
        return GeneResult(
            gene="NAT2",
            display_name=meta.display_name,
            phenotype_system="acetylator",
            diplotype="Indeterminate (Partial Assay)",
            phenotype="Incomplete Coverage — Phenotype Not Confirmed",
            activity_score=None,
            tier=None,
            detected_variants=detected,
            drugs=meta.drugs,
            data_available=bool(called_snps),
            status="Incomplete Coverage",
            coverage_status="partial",
            called_snps=called_snps,
            total_panel_snps=total_snps,
            missing_loci=missing_loci,
            indeterminate_loci=indeterminate_loci,
            note=f"Only {called_snps}/{total_snps} NAT2 panel loci were called; missing loci could alter acetylator status.",
        )
    tier = {0: 2, 1: 1, 2: 0}[slow_count]
    return GeneResult(
        gene="NAT2",
        display_name=meta.display_name,
        phenotype_system="acetylator",
        diplotype="/".join(slots),
        phenotype=NAT2_LABELS[tier],
        activity_score=None,
        tier=tier,
        detected_variants=detected,
        drugs=meta.drugs,
        data_available=True,
        status="Tested" if detected else "Tested - No Actionable Variant",
        coverage_status="complete",
        called_snps=called_snps,
        total_panel_snps=total_snps,
        missing_loci=missing_loci,
        indeterminate_loci=indeterminate_loci,
    )


def _call_cyp2b6(matched: dict) -> GeneResult:
    result = _call_generic("CYP2B6", matched)
    if any(
        matched.get(r.lower()) and matched[r.lower()].call_status == "discordant_duplicate"
        for r in (result.indeterminate_loci or [])
    ):
        return result
    rs3745274 = matched.get("rs3745274")
    rs2279343 = matched.get("rs2279343")
    if not rs3745274 or rs3745274.call_status != "called" or not rs3745274.genotype:
        return result
    z374 = _classify_zygosity(SNP_PANEL["rs3745274"], rs3745274.genotype)
    if z374 is None:
        return result
    if not rs2279343 or rs2279343.call_status != "called" or not rs2279343.genotype:
        if z374 != "ref_hom":
            result.diplotype = "CYP2B6*9 marker detected; other alleles unresolved"
            result.phenotype = "Incomplete Coverage — Phenotype Not Confirmed"
            result.activity_score = None
            result.tier = None
            result.status = "Incomplete Coverage"
            result.coverage_status = "partial"
            result.detected_variants = [
                _detected_variant(SNP_PANEL["rs3745274"], z374, rs3745274.genotype, rs3745274.phased),
            ]
        result.note = (
            f"{result.note or ''} rs3745274 assessed; CYP2B6*6 cannot be assigned without rs2279343."
        ).strip()
        return result
    z227 = _classify_zygosity(SNP_PANEL["rs2279343"], rs2279343.genotype)
    if z374 is None or z227 is None:
        return result
    if z374 == "alt_hom" and z227 == "alt_hom":
        rs3211371 = matched.get("rs3211371")
        z321 = (
            _classify_zygosity(SNP_PANEL["rs3211371"], rs3211371.genotype)
            if (rs3211371 and rs3211371.call_status == "called" and rs3211371.genotype)
            else None
        )
        if z321 == "ref_hom" and result.called_snps == result.total_panel_snps and not result.missing_loci and not result.indeterminate_loci:
            result.diplotype = "*6/*6"
            result.phenotype = "Poor Metabolizer"
            result.activity_score = None
            result.tier = 0
            result.status = "Tested"
            result.coverage_status = "complete"
            result.phasing_uncertain = False
            result.phase_status = None
            result.candidate_diplotypes = []
            result.candidate_phenotypes = []
            result.most_cautious_phenotype = None
            result.detected_variants = [
                _detected_variant(SNP_PANEL["rs3745274"], "alt_hom", rs3745274.genotype, rs3745274.phased),
                _detected_variant(SNP_PANEL["rs2279343"], "alt_hom", rs2279343.genotype, rs2279343.phased),
            ]
            result.note = "Homozygous CYP2B6*6 (rs3745274 + rs2279343) confirmed with complete panel coverage."
            return result
    if z374 == "het" and z227 == "het":
        is_phased = bool(rs3745274.phased) and bool(rs2279343.phased)
        detected_pair = [
            _detected_variant(SNP_PANEL["rs3745274"], "het", rs3745274.genotype, rs3745274.phased),
            _detected_variant(SNP_PANEL["rs2279343"], "het", rs2279343.genotype, rs2279343.phased),
        ]
        rs3211371 = matched.get("rs3211371")
        if rs3211371 and rs3211371.call_status == "called" and rs3211371.genotype:
            z321 = _classify_zygosity(SNP_PANEL["rs3211371"], rs3211371.genotype)
            if z321 in ("het", "alt_hom"):
                detected_pair.append(
                    _detected_variant(SNP_PANEL["rs3211371"], z321, rs3211371.genotype, rs3211371.phased)
                )
        if not is_phased:
            result.diplotype = "Indeterminate (*1/*6 or *4/*9)"
            result.phenotype = "Indeterminate (Phase required)"
            result.activity_score = None
            result.tier = None
            result.status = "Indeterminate"
            result.coverage_status = "indeterminate"
            result.phasing_uncertain = True
            result.phase_status = "Phase required"
            result.candidate_diplotypes = ["*1/*6", "*4/*9"]
            result.candidate_phenotypes = ["Intermediate Metabolizer"]
            result.most_cautious_phenotype = "Intermediate Metabolizer"
            result.detected_variants = detected_pair
            result.note = (
                "Unphased CYP2B6 rs3745274 and rs2279343 heterozygotes cannot distinguish cis *1/*6 from "
                "trans *4/*9; Phase required before releasing clinical recommendations."
            )
            return result

        # Round 13 (e): cis vs trans from alt-allele position in the phased strings.
        _g374 = str(rs3745274.genotype or "").upper()
        _g227 = str(rs2279343.genotype or "").upper()
        _cis = (
            _g374.find(SNP_PANEL["rs3745274"].alt_allele) >= 0
            and _g374.find(SNP_PANEL["rs3745274"].alt_allele) == _g227.find(SNP_PANEL["rs2279343"].alt_allele)
        )
        rs3211371_ok = bool(rs3211371 and rs3211371.call_status == "called" and rs3211371.genotype)
        if not _cis:
            if rs3211371_ok and result.called_snps == result.total_panel_snps and not result.missing_loci and not result.indeterminate_loci:
                result.diplotype = "*4/*9"
                result.phenotype = "Intermediate Metabolizer"
                result.activity_score = None
                result.tier = 1
                result.status = "Tested"
                result.coverage_status = "complete"
                result.phasing_uncertain = False
                result.phase_status = None
                result.candidate_diplotypes = []
                result.candidate_phenotypes = []
                result.most_cautious_phenotype = None
                result.detected_variants = detected_pair
                result.note = (
                    "Phased CYP2B6 rs3745274/rs2279343 heterozygotes in trans (*4/*9) confirmed with complete panel coverage."
                )
            else:
                result.diplotype = "Indeterminate (Partial Assay)"
                result.phenotype = "Incomplete Coverage — Phenotype Not Confirmed"
                result.activity_score = None
                result.tier = None
                result.status = "Incomplete Coverage"
                result.coverage_status = "partial"
                result.detected_variants = detected_pair
                result.note = "Phased trans CYP2B6 variants detected, but panel coverage is incomplete."
            return result
        if rs3211371_ok and result.called_snps == result.total_panel_snps and not result.missing_loci and not result.indeterminate_loci:
            result.diplotype = "*1/*6"
            result.phenotype = "Intermediate Metabolizer"
            result.activity_score = None
            result.tier = 1
            result.status = "Tested"
            result.coverage_status = "complete"
            result.phasing_uncertain = False
            result.phase_status = None
            result.candidate_diplotypes = []
            result.candidate_phenotypes = []
            result.most_cautious_phenotype = None
            result.detected_variants = detected_pair
            result.note = (
                "Phased CYP2B6*6 haplotype (rs3745274 + rs2279343 in cis) confirmed with complete panel coverage."
            )
        else:
            result.diplotype = "Indeterminate (Partial Assay)"
            result.phenotype = "Incomplete Coverage — Phenotype Not Confirmed"
            result.activity_score = None
            result.tier = None
            result.status = "Incomplete Coverage"
            result.coverage_status = "partial"
            result.detected_variants = detected_pair
            result.note = "Phased CYP2B6*6 defining variants detected, but rs3211371 coverage is incomplete."
    return result


def _call_hla_b57_proxy(matched: dict) -> GeneResult:
    gene = "HLA-B*57:01 proxy"
    meta = GENE_META[gene]
    inv = _gene_locus_inventory(gene, matched)
    mv = matched.get("rs2395029")
    if not mv or mv.call_status != "called" or not mv.genotype:
        if inv["indeterminate_loci"]:
            result = _build_unresolved_gene_result(
                gene,
                meta,
                "proxy",
                inv,
                inv["indeterminate_loci"],
                inv["locus_reasons"],
                inv["locus_statuses"],
                inv["called_snps"],
                inv["missing_loci"],
                note_override=mv.warning if mv and mv.warning else None,
            )
        else:
            result = _not_tested_result(gene, meta, inv)
        result.note = (
            f"{result.note} The rs2395029 proxy is not a diagnostic HLA-B*57:01 result; "
            "order validated HLA typing when the clinical decision requires it."
        )
        return result
    zyg = _classify_zygosity(SNP_PANEL["rs2395029"], mv.genotype)
    if zyg is None:
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system="proxy",
            diplotype="Indeterminate",
            phenotype="Indeterminate (proxy assay review required)",
            activity_score=None,
            tier=None,
            drugs=meta.drugs,
            data_available=False,
            status="Indeterminate",
            coverage_status="indeterminate",
            called_snps=0,
            total_panel_snps=inv["total_panel_snps"],
            missing_loci=[],
            indeterminate_loci=["rs2395029"],
            locus_reasons={"rs2395029": "ALLELE_NOT_IN_PANEL"},
            note="The proxy genotype is not valid for rs2395029.",
        )
    carrier = zyg in ("het", "alt_hom")
    return GeneResult(
        gene=gene,
        display_name=meta.display_name,
        phenotype_system="proxy",
        diplotype="Proxy marker present" if carrier else "Proxy marker not detected",
        phenotype=(
            "HLA-B*57:01 proxy detected (not diagnostic)"
            if carrier else "HLA-B*57:01 proxy not detected (does not rule out HLA type)"
        ),
        activity_score=None,
        tier=None,
        detected_variants=[_detected_variant(SNP_PANEL["rs2395029"], zyg, mv.genotype, mv.phased)] if carrier else [],
        drugs=meta.drugs,
        data_available=True,
        status="Tested (Proxy Only)",
        coverage_status="partial",
        called_snps=inv["called_snps"],
        total_panel_snps=inv["total_panel_snps"],
        missing_loci=inv["missing_loci"],
        note="rs2395029 is an HLA-B*57:01 proxy, not a diagnostic HLA type. Confirm using validated HLA typing.",
    )


def _call_ifnl3_marker(matched: dict) -> GeneResult:
    gene = "IFNL3"
    meta = GENE_META[gene]
    inv = _gene_locus_inventory(gene, matched)
    mv = matched.get("rs12979860")
    if not mv or mv.call_status != "called" or not mv.genotype:
        if inv["indeterminate_loci"]:
            return _build_unresolved_gene_result(
                gene,
                meta,
                "marker",
                inv,
                inv["indeterminate_loci"],
                inv["locus_reasons"],
                inv["locus_statuses"],
                inv["called_snps"],
                inv["missing_loci"],
                note_override=mv.warning if mv and mv.warning else None,
            )
        return _not_tested_result(gene, meta, inv)
    zyg = _classify_zygosity(SNP_PANEL["rs12979860"], mv.genotype)
    if zyg is None:
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system="marker",
            diplotype="Indeterminate",
            phenotype="Indeterminate (marker assay review required)",
            activity_score=None,
            tier=None,
            drugs=meta.drugs,
            data_available=False,
            status="Indeterminate",
            coverage_status="indeterminate",
            called_snps=0,
            total_panel_snps=inv["total_panel_snps"],
            missing_loci=[],
            indeterminate_loci=["rs12979860"],
            locus_reasons={"rs12979860": "ALLELE_NOT_IN_PANEL"},
            note="The marker genotype is not valid for rs12979860.",
        )
    return GeneResult(
        gene=gene,
        display_name=meta.display_name,
        phenotype_system="marker",
        diplotype=f"rs12979860 {mv.genotype}",
        phenotype="IFNL3 marker result; not a metabolizer phenotype",
        activity_score=None,
        tier=None,
        detected_variants=[_detected_variant(SNP_PANEL["rs12979860"], zyg, mv.genotype, mv.phased)] if zyg != "ref_hom" else [],
        drugs=meta.drugs,
        data_available=True,
        status="Tested (Marker Only)",
        coverage_status="complete",
        called_snps=inv["called_snps"],
        total_panel_snps=inv["total_panel_snps"],
        note="rs12979860 is reported as an IFNL3 marker only; no standard-dose inference is made.",
    )


def _call_abcg2(matched: dict) -> GeneResult:
    gene = "ABCG2"
    meta = GENE_META[gene]
    inv = _gene_locus_inventory(gene, matched)
    rsid = "rs2231142"
    snp = SNP_PANEL[rsid]
    mv = matched.get(rsid)

    if inv["indeterminate_loci"] or (mv and mv.call_status not in ("called", "no_call")):
        indet = inv["indeterminate_loci"] or [rsid]
        l_reasons = dict(inv.get("locus_reasons", {}))
        l_statuses = dict(inv.get("locus_statuses", {}))
        if not l_reasons.get(rsid) and mv:
            l_reasons[rsid] = getattr(mv, "reason_code", None) or mv.call_status.upper()
        if rsid not in l_statuses:
            l_statuses[rsid] = "ORIENTATION_UNVERIFIED" if l_reasons.get(rsid) == "ORIENTATION_UNVERIFIED" else "INVALID"
        return _build_unresolved_gene_result(
            gene, meta, "function", inv, indet, l_reasons, l_statuses,
            inv["called_snps"], inv["missing_loci"],
            note_override=mv.warning if mv and mv.warning else None,
        )

    if not mv or mv.call_status != "called" or not mv.genotype:
        return _not_tested_result(gene, meta, inv)

    zyg = _classify_zygosity(snp, mv.genotype)
    if zyg is None:
        return _build_unresolved_gene_result(
            gene, meta, "function", inv, [rsid], {rsid: "ALLELE_NOT_IN_PANEL"}, {rsid: "INVALID"},
            inv["called_snps"], inv["missing_loci"],
            note_override=f"Unexpected genotype '{mv.genotype}' for {rsid}.",
        )

    if zyg == "alt_hom":
        diplotype, phenotype, tier = "*2/*2", "Poor Function", 0
        detected = [_detected_variant(snp, zyg, mv.genotype, mv.phased)]
        status = "Tested - Actionable Variant"
    elif zyg == "het":
        diplotype, phenotype, tier = "*1/*2", "Decreased Function", 1
        detected = [_detected_variant(snp, zyg, mv.genotype, mv.phased)]
        status = "Tested - Actionable Variant"
    else:
        diplotype, phenotype, tier = "*1/*1", "Normal Function", 2
        detected = []
        status = "Tested - No Actionable Variant"

    return GeneResult(
        gene=gene,
        display_name=meta.display_name,
        phenotype_system="function",
        diplotype=diplotype,
        phenotype=phenotype,
        activity_score=None,
        tier=tier,
        detected_variants=detected,
        drugs=meta.drugs,
        data_available=True,
        status=status,
        coverage_status="complete",
        called_snps=inv["called_snps"],
        total_panel_snps=inv["total_panel_snps"],
        missing_loci=inv["missing_loci"],
        locus_reasons=inv.get("locus_reasons", {}),
        locus_statuses=inv.get("locus_statuses", {}),
    )


def _call_cyp3a4(matched: dict) -> GeneResult:
    gene = "CYP3A4"
    meta = GENE_META[gene]
    inv = _gene_locus_inventory(gene, matched)
    rsid = "rs35599367"
    snp = SNP_PANEL[rsid]
    mv = matched.get(rsid)

    if inv["indeterminate_loci"] or (mv and mv.call_status not in ("called", "no_call")):
        indet = inv["indeterminate_loci"] or [rsid]
        l_reasons = dict(inv.get("locus_reasons", {}))
        l_statuses = dict(inv.get("locus_statuses", {}))
        if not l_reasons.get(rsid) and mv:
            l_reasons[rsid] = getattr(mv, "reason_code", None) or mv.call_status.upper()
        if rsid not in l_statuses:
            l_statuses[rsid] = "ORIENTATION_UNVERIFIED" if l_reasons.get(rsid) == "ORIENTATION_UNVERIFIED" else "INVALID"
        return _build_unresolved_gene_result(
            gene, meta, "metabolizer", inv, indet, l_reasons, l_statuses,
            inv["called_snps"], inv["missing_loci"],
            note_override=mv.warning if mv and mv.warning else None,
            assay_limitations=[_GENE_ASSAY_LIMITATIONS["CYP3A4"]],
        )

    if not mv or mv.call_status != "called" or not mv.genotype:
        return _not_tested_result(gene, meta, inv)

    zyg = _classify_zygosity(snp, mv.genotype)
    if zyg is None:
        return _build_unresolved_gene_result(
            gene, meta, "metabolizer", inv, [rsid], {rsid: "ALLELE_NOT_IN_PANEL"}, {rsid: "INVALID"},
            inv["called_snps"], inv["missing_loci"],
            assay_limitations=[_GENE_ASSAY_LIMITATIONS["CYP3A4"]],
        )

    if zyg == "ref_hom":
        return GeneResult(
            gene=gene,
            display_name=meta.display_name,
            phenotype_system="metabolizer",
            diplotype="No CYP3A4*22 detected (single-marker panel)",
            phenotype="Not determined",
            activity_score=None,
            tier=None,
            detected_variants=[],
            drugs=meta.drugs,
            data_available=False,
            status="Partial Coverage (Single-Marker Screen)",
            coverage_status="partial",
            called_snps=inv["called_snps"],
            total_panel_snps=inv["total_panel_snps"],
            missing_loci=inv["missing_loci"],
            locus_reasons=inv.get("locus_reasons", {}),
            locus_statuses=inv.get("locus_statuses", {}),
            assay_limitations=[_GENE_ASSAY_LIMITATIONS["CYP3A4"]],
            note=(
                "Only CYP3A4*22 (rs35599367) is assayed on this panel; absence of *22 does not confirm "
                "normal CYP3A4 metabolizer status."
            ),
        )

    diplotype = "*22/*22" if zyg == "alt_hom" else "*1/*22"
    phenotype = "Poor Metabolizer (*22/*22; partial panel)" if zyg == "alt_hom" else "Intermediate Metabolizer (*1/*22; partial panel)"
    return GeneResult(
        gene=gene,
        display_name=meta.display_name,
        phenotype_system="metabolizer",
        diplotype=diplotype,
        phenotype=phenotype,
        activity_score=None,
        tier=0 if zyg == "alt_hom" else 1,
        detected_variants=[_detected_variant(snp, zyg, mv.genotype, mv.phased)],
        drugs=meta.drugs,
        data_available=True,
        status="Actionable Variant (Partial Coverage)",
        coverage_status="partial",
        called_snps=inv["called_snps"],
        total_panel_snps=inv["total_panel_snps"],
        missing_loci=inv["missing_loci"],
        locus_reasons=inv.get("locus_reasons", {}),
        locus_statuses=inv.get("locus_statuses", {}),
        assay_limitations=[_GENE_ASSAY_LIMITATIONS["CYP3A4"]],
        note="Single-marker CYP3A4*22 screen detected a decreased-function variant; comprehensive CYP3A4 testing may identify additional alleles.",
    )


_SPECIAL_CALLERS = {
    "VKORC1": _call_vkorc1,
    "CYP4F2": _call_cyp4f2,
    "CYP3A5": _call_cyp3a5,
    "NAT2": _call_nat2,
    "CYP2B6": _call_cyp2b6,
    "ABCG2": _call_abcg2,
    "CYP3A4": _call_cyp3a4,
    "HLA-B*57:01 proxy": _call_hla_b57_proxy,
    "IFNL3": _call_ifnl3_marker,
}


def call_gene(gene: str, matched: dict) -> GeneResult:
    caller = _SPECIAL_CALLERS.get(gene, None)
    result = caller(matched) if caller else _call_generic(gene, matched)
    seen = []
    for snp in snps_for_gene(gene):
        if snp.star_allele not in seen:
            seen.append(snp.star_allele)
    result.tested_alleles = tuple(seen)
    inv = _gene_locus_inventory(gene, matched)
    if not result.locus_reasons:
        result.locus_reasons = inv.get("locus_reasons", {})
    if not result.locus_statuses:
        result.locus_statuses = inv.get("locus_statuses", {})
    if result.gene not in CPIC_ACTIVITY_SCORE_GENES:
        result.activity_score = None
    if result.detected_variants and (
        result.coverage_status != "complete"
        or result.status in ("Indeterminate", "Incomplete Coverage", "Orientation Unverified", "Actionable Variant (Partial Coverage)")
    ):
        result.review_required = True
    result.coverage_text = _format_coverage_text(
        result.called_snps,
        result.total_panel_snps,
        result.missing_loci,
        result.indeterminate_loci,
        result.locus_reasons,
        result.locus_statuses,
    )
    return result


def _warfarin_rules(gene_results: dict):
    cyp2c9 = gene_results.get("CYP2C9")
    vkorc1 = gene_results.get("VKORC1")
    cyp4f2 = gene_results.get("CYP4F2")
    if not (
        cyp2c9 and cyp2c9.data_available and cyp2c9.coverage_status == "complete" and cyp2c9.tier is not None
        and vkorc1 and vkorc1.data_available and vkorc1.coverage_status == "complete" and vkorc1.tier is not None
        and cyp4f2 and cyp4f2.data_available and cyp4f2.coverage_status == "complete"
        and cyp4f2.status not in ("Indeterminate", "Orientation Unverified", "Not Tested")
    ):
        return []
    high_sensitivity = vkorc1.tier == 0 or cyp2c9.tier == 0
    moderate_sensitivity = (vkorc1.tier == 1 or cyp2c9.tier == 1) and not high_sensitivity
    low_sensitivity = vkorc1.tier == 2 and cyp2c9.tier == 2 and not cyp4f2.detected_variants
    out = []
    for drug in ("Warfarin", "Acenocoumarol"):
        if high_sensitivity:
            out.append((
                drug,
                "Actionable",
                "Reduced Dose",
                "Complete CYP2C9, VKORC1, and CYP4F2 panel indicates high sensitivity; CPIC recommends a lower starting dose with INR-guided titration.",
            ))
        elif moderate_sensitivity:
            out.append((
                drug,
                "Actionable",
                "Reduced Dose",
                "Complete CYP2C9, VKORC1, and CYP4F2 panel indicates increased sensitivity; consider lower initial dosing with INR-guided titration.",
            ))
        elif low_sensitivity:
            out.append((
                drug,
                "Actionable",
                "Increased Dose",
                "Complete CYP2C9 (*1/*1), VKORC1 (GG), and CYP4F2 panel is associated with standard/higher initial dose requirement to reach therapeutic INR per CPIC warfarin dosing.",
            ))
    return out


def _rosuvastatin_combination_rule(gene_results: dict, rules_for_drug: list, approved_only: bool = False) -> Optional[dict]:
    abcg2 = gene_results.get("ABCG2")
    slco = gene_results.get("SLCO1B1")
    if not abcg2 or not slco:
        return None
    if not (
        abcg2.data_available and slco.data_available
        and abcg2.coverage_status == "complete" and slco.coverage_status == "complete"
        and abcg2.tier is not None and slco.tier is not None
    ):
        return None
    if approved_only:
        has_approved = any(str(getattr(r, "approval_status", "draft")).lower() == "approved" for r in (rules_for_drug or ()))
        if not has_approved:
            return None

    abcg2_tier = int(abcg2.tier)
    slco_tier = int(slco.tier)
    if abcg2_tier == 0 and slco_tier in (0, 1):
        return {
            "recommendation_key": "REDUCE",
            "severity": "Major",
            "tier": "Dose Reduction",
            "basis": (
                f"ABCG2 {abcg2.phenotype} ({abcg2.diplotype}) and SLCO1B1 {slco.phenotype} ({slco.diplotype}): "
                "CPIC 2022 recommends initiating rosuvastatin at <=20 mg/day or selecting an alternative non-ABCG2/SLCO1B1 statin (e.g., pravastatin or fluvastatin)."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    if abcg2_tier == 0:
        return {
            "recommendation_key": "REDUCE",
            "severity": "Major",
            "tier": "Dose Reduction",
            "basis": (
                f"ABCG2 {abcg2.phenotype} ({abcg2.diplotype}) with SLCO1B1 {slco.phenotype} ({slco.diplotype}): "
                "CPIC 2022 recommends initiating rosuvastatin at <=20 mg/day and considering an alternative statin or add-on therapy (e.g., ezetimibe) if higher efficacy is required."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    if abcg2_tier == 1 and slco_tier in (1, 2):
        caution_note = (
            " Prescriber should be aware of possible increased risk for myopathy especially for high doses (40mg)."
            if slco_tier == 1
            else ""
        )
        return {
            "recommendation_key": "STANDARD",
            "severity": "Minimal",
            "tier": "Standard Precautions",
            "basis": (
                f"ABCG2 {abcg2.phenotype} ({abcg2.diplotype}) with SLCO1B1 {slco.phenotype} ({slco.diplotype}): "
                "Prescribe desired starting dose and adjust doses of rosuvastatin based on disease-specific and "
                f"specific population guidelines.{caution_note} (CPIC 2022, PMID:35152405)."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    if abcg2_tier in (1, 2) and slco_tier == 0:
        return {
            "recommendation_key": "REDUCE",
            "severity": "Major",
            "tier": "Dose Reduction",
            "basis": (
                f"SLCO1B1 {slco.phenotype} ({slco.diplotype}) with ABCG2 {abcg2.phenotype} ({abcg2.diplotype}): "
                "Prescribe <=20mg as a starting dose and adjust doses of rosuvastatin based on disease-specific "
                "and specific population guidelines (CPIC 2022, PMID:35152405)."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    if abcg2_tier == 2 and slco_tier == 1:
        return {
            "recommendation_key": "STANDARD",
            "severity": "Minimal",
            "tier": "Standard Precautions",
            "basis": (
                f"SLCO1B1 {slco.phenotype} ({slco.diplotype}) with ABCG2 {abcg2.phenotype} ({abcg2.diplotype}): "
                "Prescribe desired starting dose and adjust doses of rosuvastatin based on disease-specific and "
                "specific population guidelines. Prescriber should be aware of possible increased risk for "
                "myopathy especially for high doses (40mg) (CPIC 2022, PMID:35152405)."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    return {
        "recommendation_key": "STANDARD",
        "severity": "Minimal",
        "tier": "Standard Precautions",
        "basis": (
            f"ABCG2 {abcg2.phenotype} ({abcg2.diplotype}) and SLCO1B1 {slco.phenotype} ({slco.diplotype}): "
            "Prescribe desired starting dose and adjust doses of rosuvastatin based on disease-specific and "
            "specific population guidelines (CPIC 2022, PMID:35152405)."
        ),
        "source_authority": "CPIC",
        "source_version": "2022",
        "evidence": "Actionable",
    }


def _fluvastatin_combination_rule(gene_results: dict, rules_for_drug: list, approved_only: bool = False) -> Optional[dict]:
    cyp2c9 = gene_results.get("CYP2C9")
    slco = gene_results.get("SLCO1B1")
    if not cyp2c9 or not slco:
        return None
    if not (
        cyp2c9.data_available and slco.data_available
        and cyp2c9.coverage_status == "complete" and slco.coverage_status == "complete"
        and cyp2c9.tier is not None and slco.tier is not None
    ):
        return None
    if approved_only:
        has_approved = any(str(getattr(r, "approval_status", "draft")).lower() == "approved" for r in (rules_for_drug or ()))
        if not has_approved:
            return None

    cyp_tier = int(cyp2c9.tier)
    slco_tier = int(slco.tier)
    if (cyp_tier == 0 and slco_tier in (0, 1)) or (cyp_tier == 1 and slco_tier == 0):
        return {
            "recommendation_key": "REDUCE",
            "severity": "Moderate",
            "tier": "Dose Reduction",
            "basis": (
                f"CYP2C9 {cyp2c9.phenotype} ({cyp2c9.diplotype}) and SLCO1B1 {slco.phenotype} ({slco.diplotype}): "
                "Prescribe an alternative statin depending on desired potency (or avoid >20mg fluvastatin) (CPIC 2022, PMID:35152405)."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    if (cyp_tier == 1 and slco_tier == 1) or (cyp_tier == 0 and slco_tier >= 2):
        return {
            "recommendation_key": "REDUCE",
            "severity": "Moderate",
            "tier": "Dose Reduction",
            "basis": (
                f"CYP2C9 {cyp2c9.phenotype} ({cyp2c9.diplotype}) with SLCO1B1 {slco.phenotype} ({slco.diplotype}): "
                "Prescribe <=20mg per day as a starting dose and adjust doses of fluvastatin based on disease-specific "
                "guidelines (CPIC 2022, PMID:35152405)."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    if (cyp_tier == 1 and slco_tier >= 2) or (cyp_tier == 2 and slco_tier == 0):
        return {
            "recommendation_key": "REDUCE",
            "severity": "Moderate",
            "tier": "Dose Reduction",
            "basis": (
                f"CYP2C9 {cyp2c9.phenotype} ({cyp2c9.diplotype}) with SLCO1B1 {slco.phenotype} ({slco.diplotype}): "
                "Prescribe <=40mg per day as a starting dose and adjust doses of fluvastatin based on disease-specific "
                "guidelines (CPIC 2022, PMID:35152405)."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    if cyp_tier == 2 and slco_tier == 1:
        return {
            "recommendation_key": "STANDARD",
            "severity": "Minimal",
            "tier": "Standard Precautions",
            "basis": (
                f"SLCO1B1 {slco.phenotype} ({slco.diplotype}) with CYP2C9 {cyp2c9.phenotype} ({cyp2c9.diplotype}): "
                "Prescribe desired starting dose and adjust doses of fluvastatin based on disease-specific guidelines. "
                "Prescriber should be aware of possible increased risk for myopathy especially for doses >40mg per day (CPIC 2022, PMID:35152405)."
            ),
            "source_authority": "CPIC",
            "source_version": "2022",
            "evidence": "Actionable",
        }
    return {
        "recommendation_key": "STANDARD",
        "severity": "Minimal",
        "tier": "Standard Precautions",
        "basis": (
            f"CYP2C9 {cyp2c9.phenotype} ({cyp2c9.diplotype}) and SLCO1B1 {slco.phenotype} ({slco.diplotype}): "
            "Prescribe desired starting dose and adjust doses of fluvastatin based on disease-specific guidelines (CPIC 2022, PMID:35152405)."
        ),
        "source_authority": "CPIC",
        "source_version": "2022",
        "evidence": "Actionable",
    }


def build_summary_grid(gene_results: dict, rules: Optional[list] = None) -> dict:
    grid = {lvl: {rt: [] for rt in RECOMMENDATION_TYPES} for lvl in EVIDENCE_LEVELS}
    seen = set()
    active_rules = rules if rules else GUIDELINE_RULES

    def add(drug, level, rec_type):
        if level not in grid or rec_type not in grid[level]:
            return
        key = (level, rec_type, drug)
        if key in seen:
            return
        seen.add(key)
        grid[level][rec_type].append(drug)

    for rule in active_rules:
        gr = gene_results.get(rule.gene)
        if not gr or not gr.data_available or gr.tier is None or gr.tier not in rule.tiers:
            continue
        if rule.requires_variant and not _has_actionable_variant(gr):
            continue
        add(rule.drug, rule.evidence_level, rule.recommendation_type)

    for drug, level, rec_type, _summary in _warfarin_rules(gene_results):
        add(drug, level, rec_type)

    for lvl in grid:
        for rt in grid[lvl]:
            grid[lvl][rt].sort()
    return grid


_RECOMMENDATION_PRIORITY = ["Lack of Safety", "Reduced Dose", "Increased Dose", "Lack of Efficacy", "Informative"]
_RECOMMENDATION_TO_THERAPEUTIC = {
    "Lack of Safety": "Toxicity",
    "Reduced Dose": "Reduced",
    "Increased Dose": "Increased",
    "Lack of Efficacy": "Lack of efficacy",
}


def _format_medicine_display_name(raw_name: str) -> str:
    s = " ".join(str(raw_name or "").strip().split())
    if not s:
        return ""
    if s.lower() == "hmg coa reductase inhibitors":
        return "HMG CoA Reductase Inhibitors"
    return " ".join(w if (w.isupper() and len(w) <= 4) else w.capitalize() for w in s.split(" "))


def _has_validated_guideline(m_lower: str, rules_for_drug: list, approved_only: bool = False) -> bool:
    if m_lower in ("repaglinide", "methotrexate"):
        return any(
            str(getattr(r, "approval_status", "draft") or "draft").lower() == "approved"
            and str(getattr(r, "source_authority", getattr(r, "source", "")) or "").upper() in ("CPIC", "DPWG")
            for r in (rules_for_drug or ())
        )
    if m_lower in ("warfarin", "acenocoumarol", "tacrolimus", "rosuvastatin"):
        if not approved_only:
            return True
    for r in rules_for_drug or ():
        if approved_only and str(getattr(r, "approval_status", "draft") or "draft").lower() != "approved":
            continue
        src = str(getattr(r, "source_authority", getattr(r, "source", "CPIC")) or "CPIC").upper()
        lvl = str(getattr(r, "evidence_level", "") or "")
        if any(auth in src for auth in ("CPIC", "DPWG", "FDA")) and lvl in ("Actionable", "Level 1A", "Level 2A", "Informative"):
            return True
    return False


def _govern_genes_for_drug(m_lower: str, rules_for_drug: list) -> list[str]:
    if m_lower in ("warfarin", "acenocoumarol"):
        return ["CYP2C9", "VKORC1", "CYP4F2"]
    if m_lower == "tacrolimus":
        return ["CYP3A5"]
    if m_lower in ("azathioprine", "mercaptopurine", "thioguanine"):
        return ["NUDT15", "TPMT"]
    if m_lower == "rosuvastatin":
        return ["ABCG2", "SLCO1B1"]
    if m_lower == "fluvastatin":
        return ["CYP2C9", "SLCO1B1"]
    if rules_for_drug:
        return sorted({r.gene for r in rules_for_drug})
    return []


def _status_code_for_key(rec_key: str) -> str:
    if rec_key in NON_CLINICAL_STATUS_CODES:
        return NON_CLINICAL_STATUS_CODES[rec_key]
    return rec_key.lower().replace(" ", "_")


def _tier_display_for_key(rec_key: str) -> str:
    return {
        "TOXICITY": "Avoid / Toxicity Risk",
        "LACK OF EFFICACY": "Alternative / Reduced Efficacy",
        "INCREASE": "Dose Increase",
        "REDUCE": "Dose Reduction",
        "STANDARD": "Standard Precautions",
        "NOT ASSESSED": "Not Assessed",
        "INCOMPLETE": "Incomplete Coverage",
        "ORIENTATION UNVERIFIED": "Orientation Unverified",
        "NOT ASSAYABLE FROM SNP DOSAGE": "Not Assayable",
        "TARGETED TESTING NEEDED": "Targeted Testing Needed",
        "PHASE REQUIRED": "Phase Required",
        "INFORMATIONAL": "Informational Only",
    }.get(rec_key, "Not Assessed")


def _select_highest_priority_rule_outcome(
    matched_rules: list,
    m_lower: str,
    gene_results: dict,
    govern_genes: list[str],
    dosage_convention_assumed: bool,
) -> dict:
    best = None
    best_rank = (-1, -1)
    all_summaries = []
    fda_flag = "none"
    valid_partial = False
    approval_status = "draft"

    for rule in matched_rules:
        rec_key = str(
            getattr(rule, "recommendation_key", "")
            or map_legacy_recommendation_type_to_key(getattr(rule, "recommendation_type", ""))
        ).upper()
        if rec_key == "INFORMATIONAL":
            src_u = str(getattr(rule, "source_authority", getattr(rule, "source", "")) or "").upper()
            flag_u = str(getattr(rule, "fda_label_flag", "none") or "none").lower()
            if "CPIC" in src_u and "standard" in str(getattr(rule, "summary", "") or "").lower():
                rec_key = "STANDARD"
            elif flag_u == "none":
                continue
        if rec_key not in RECOMMENDATION_KEYS:
            continue
        sev = str(
            getattr(rule, "severity", "")
            or derive_rule_severity(
                recommendation_key=rec_key,
                classification=getattr(rule, "classification", None),
                fda_label_flag=getattr(rule, "fda_label_flag", "none"),
                drug_name=m_lower,
            )
        )
        if sev not in SEVERITY_LEVELS:
            sev = "Moderate"
        rank = (KEY_PRIORITY_ORDER.get(rec_key, 0), SEVERITY_RANK.get(sev, 0))
        all_summaries.append(str(getattr(rule, "summary", "") or ""))
        if str(getattr(rule, "fda_label_flag", "none") or "none") != "none":
            fda_flag = str(rule.fda_label_flag)
        if bool(getattr(rule, "valid_from_partial", False)):
            valid_partial = True
        if str(getattr(rule, "approval_status", "draft")).lower() == "approved":
            approval_status = "approved"
        if rank > best_rank:
            best_rank = rank
            best = (rule, rec_key, sev)

    if best is None:
        return {}

    top_rule, rec_key, sev = best
    if len({id(r) for r in matched_rules}) > 1 and sev in SEVERITY_RANK:
        for r in matched_rules:
            r_sev = str(getattr(r, "severity", "") or "")
            if SEVERITY_RANK.get(r_sev, 0) > SEVERITY_RANK.get(sev, 0):
                sev = r_sev

    if rec_key == "STANDARD":
        sev = "Minimal"

    basis_text = " ".join(dict.fromkeys(s for s in all_summaries if s))
    if dosage_convention_assumed and rec_key != "STANDARD":
        basis_text = f"{basis_text} [Provisional: assumed numeric dosage convention]".strip()

    auth = str(getattr(top_rule, "source_authority", "") or "")
    ver = str(getattr(top_rule, "source_version", "") or "")
    if not auth or not ver:
        p_auth, p_ver = parse_source_authority_and_version(getattr(top_rule, "source", "CPIC"))
        auth = auth or p_auth
        ver = ver or p_ver

    return {
        "recommendation_key": rec_key,
        "severity": sev,
        "tier": _tier_display_for_key(rec_key),
        "evidence": str(getattr(top_rule, "evidence_level", "Actionable") or "Actionable"),
        "basis": basis_text or f"Matched {auth} guidance for {', '.join(govern_genes)}.",
        "source_authority": auth,
        "source_version": ver,
        "fda_label_flag": fda_flag,
        "valid_from_partial": valid_partial,
        "approval_status": approval_status,
        "genes_involved": list(govern_genes),
    }


def _format_gene_gap_detail(gr, fallback_gene: str) -> str:
    if gr is None:
        return f"{fallback_gene} not tested"
    missing = list(getattr(gr, "missing_loci", []) or [])
    indet = list(getattr(gr, "indeterminate_loci", []) or [])
    if missing:
        head = ", ".join(missing[:2])
        tail = f" +{len(missing) - 2}" if len(missing) > 2 else ""
        return f"{gr.gene} missing {head}{tail}"
    if indet:
        head = ", ".join(indet[:2])
        tail = f" +{len(indet) - 2}" if len(indet) > 2 else ""
        return f"{gr.gene} unresolved {head}{tail}"
    return gr.gene


def _resolve_governed_drug_state(
    m_lower: str,
    govern_genes: list[str],
    gene_results: dict,
    min_evidence: str,
    rules_for_drug: Optional[list] = None,
    approved_only: bool = False,
) -> dict:
    gov_results = [gene_results.get(g) for g in govern_genes]
    rules_list = list(rules_for_drug or ())
    auth = "CPIC"
    ver = "2024"
    if rules_list:
        first_r = rules_list[0]
        auth = str(getattr(first_r, "source_authority", "") or "")
        ver = str(getattr(first_r, "source_version", "") or "")
        if not auth or not ver:
            auth, ver = parse_source_authority_and_version(getattr(first_r, "source", "CPIC"))

    if m_lower in ("repaglinide", "methotrexate") and not _has_validated_guideline(m_lower, rules_list, approved_only=approved_only):
        return {
            "recommendation": "NOT ASSESSED",
            "assessment_status": "Not Assessed — No Approved Guideline",
            "actionability_basis": f"No approved CPIC or DPWG pharmacogenomic prescribing rule exists for {m_lower}.",
            "why_withheld": f"No approved CPIC or DPWG rule exists for {m_lower} (pending clinical guideline curation).",
            "severity": "n/a",
            "tier": "Not Assessed",
            "evidence": "No Guideline",
            "source_authority": "None",
            "source_version": "n/a",
        }

    unverified = [gr.gene for gr in gov_results if gr is not None and gr.status == "Orientation Unverified"]
    if unverified:
        gap_details = "; ".join(
            _format_gene_gap_detail(gene_results.get(g), g) for g in unverified
        )
        return {
            "recommendation": "ORIENTATION UNVERIFIED",
            "assessment_status": "Orientation Unverified",
            "actionability_basis": f"Orientation unverified: {gap_details} — provide genome build / counted allele or nucleotide genotypes.",
            "why_withheld": (
                f"Orientation unverified: {gap_details}; provide genome build (GRCh37/GRCh38) "
                "or nucleotide genotypes before releasing clinical guidance."
            ),
            "severity": "n/a",
            "tier": "Orientation Unverified",
            "evidence": min_evidence,
            "source_authority": auth,
            "source_version": ver,
        }

    indet = [gr.gene for gr in gov_results if gr is None or gr.status == "Indeterminate"]
    if indet:
        if any(g == "UGT1A1" for g in indet):
            return {
                "recommendation": "TARGETED TESTING NEEDED",
                "assessment_status": "Targeted Testing Needed",
                "actionability_basis": "UGT1A1*28 (rs8175347 TA-repeat) could not be resolved from SNV panel.",
                "why_withheld": "Targeted testing needed: UGT1A1*28 (rs8175347 TA-repeat) requires fragment-length or sequencing assay.",
                "severity": "n/a",
                "tier": "Targeted Testing Needed",
                "evidence": min_evidence,
                "source_authority": auth,
                "source_version": ver,
            }
        phase_genes = [
            gr for gr in gov_results
            if gr is not None and gr.status == "Indeterminate" and getattr(gr, "phase_status", None) == "Phase required"
        ]
        if phase_genes:
            cand_details = "; ".join(
                f"{gr.gene} (candidates: {', '.join(gr.candidate_diplotypes)}; "
                f"phenotypes: {', '.join(gr.candidate_phenotypes)}; "
                f"most cautious: {gr.most_cautious_phenotype})"
                for gr in phase_genes
            )
            return {
                "recommendation": "PHASE REQUIRED",
                "assessment_status": "Phase Required",
                "actionability_basis": f"Phase required for {', '.join(g.gene for g in phase_genes)}: {cand_details}.",
                "why_withheld": f"Phase required for {', '.join(g.gene for g in phase_genes)} ({cand_details}); clinical keys withheld.",
                "severity": "n/a",
                "tier": "Phase Required",
                "evidence": min_evidence,
                "source_authority": auth,
                "source_version": ver,
            }
        indet_details = "; ".join(_format_gene_gap_detail(gene_results.get(g), g) for g in indet)
        return {
            "recommendation": "INCOMPLETE",
            "assessment_status": "Incomplete — Indeterminate Locus QC",
            "actionability_basis": f"Incomplete: {indet_details}.",
            "why_withheld": f"Incomplete: {indet_details} (uncallable or not assayable from SNP dosage).",
            "severity": "n/a",
            "tier": "Incomplete Coverage",
            "evidence": min_evidence,
            "source_authority": auth,
            "source_version": ver,
        }

    not_tested = [gr.gene for gr in gov_results if gr.status == "Not Tested"]
    if not_tested:
        if m_lower in ("irinotecan", "atazanavir") and "UGT1A1" in not_tested:
            return {
                "recommendation": "TARGETED TESTING NEEDED",
                "assessment_status": "Targeted Testing Needed",
                "actionability_basis": "UGT1A1*28 repeat assay not present in SNV panel.",
                "why_withheld": "Targeted testing needed: UGT1A1*28 (rs8175347) was not assayed.",
                "severity": "n/a",
                "tier": "Targeted Testing Needed",
                "evidence": min_evidence,
                "source_authority": auth,
                "source_version": ver,
            }
        gap_details = "; ".join(_format_gene_gap_detail(gene_results.get(g), g) for g in not_tested)
        return {
            "recommendation": "INCOMPLETE",
            "assessment_status": "Incomplete — Required Gene Not Tested",
            "actionability_basis": f"Incomplete: {gap_details}.",
            "why_withheld": f"Incomplete: {gap_details}.",
            "severity": "n/a",
            "tier": "Incomplete Coverage",
            "evidence": min_evidence,
            "source_authority": auth,
            "source_version": ver,
        }

    cyp2d6 = gene_results.get("CYP2D6")
    cyp2d6_cnv_blocked = bool(
        "CYP2D6" in govern_genes
        and cyp2d6 is not None
        and (cyp2d6.phasing_uncertain or "Provisional" in (cyp2d6.note or "") or cyp2d6.coverage_status != "complete")
    )
    incomplete_genes = [
        gr.gene for gr in gov_results
        if gr.coverage_status != "complete" or (gr.tier is None and gr.phenotype_system != "modifier")
    ]
    if cyp2d6_cnv_blocked and "CYP2D6" not in incomplete_genes:
        incomplete_genes.append("CYP2D6")
    if incomplete_genes:
        if m_lower in ("irinotecan", "atazanavir") and "UGT1A1" in incomplete_genes:
            return {
                "recommendation": "TARGETED TESTING NEEDED",
                "assessment_status": "Targeted Testing Needed",
                "actionability_basis": "UGT1A1*28 repeat sizing is required to assign UGT1A1 metabolizer phenotype.",
                "why_withheld": "Targeted testing needed: UGT1A1*28 (rs8175347) TA-repeat sizing is unavailable from SNP dosage.",
                "severity": "n/a",
                "tier": "Targeted Testing Needed",
                "evidence": min_evidence,
                "source_authority": auth,
                "source_version": ver,
            }
        gap_details = "; ".join(
            _format_gene_gap_detail(gene_results.get(g), g) for g in incomplete_genes
        )
        reason = f"Incomplete: {gap_details}"
        if cyp2d6_cnv_blocked:
            reason = (
                f"Incomplete: {gap_details} — heterozygous/unphased CYP2D6 panel calls lack CNV "
                "(*5 deletion / *1xN duplication) data."
            )
        elif m_lower in ("warfarin", "acenocoumarol"):
            reason = (
                f"Incomplete: {gap_details} — warfarin/acenocoumarol dosing requires complete CYP2C9, VKORC1, and CYP4F2 coverage."
            )
        return {
            "recommendation": "INCOMPLETE",
            "assessment_status": "Incomplete Coverage — Normal Not Confirmed",
            "actionability_basis": reason,
            "why_withheld": reason,
            "severity": "n/a",
            "tier": "Incomplete Coverage",
            "evidence": min_evidence,
            "source_authority": auth,
            "source_version": ver,
        }

    if not _has_validated_guideline(m_lower, rules_list, approved_only=approved_only):
        why = (
            "Pending clinical-pharmacist approval in active release (no approved rule)."
            if approved_only
            else f"No approved CPIC or DPWG prescribing guideline is available for {m_lower}."
        )
        return {
            "recommendation": "NOT ASSESSED",
            "assessment_status": "Not Assessed — No Approved Rule",
            "actionability_basis": why,
            "why_withheld": why,
            "severity": "n/a",
            "tier": "Not Assessed",
            "evidence": "No Guideline",
            "source_authority": "None",
            "source_version": "n/a",
        }

    standard_rule = next(
        (
            r for r in rules_list
            if str(getattr(r, "recommendation_key", "")).upper() == "STANDARD"
            and (not approved_only or str(getattr(r, "approval_status", "draft")).lower() == "approved")
        ),
        None,
    )
    standard_basis = (
        str(getattr(standard_rule, "summary", "") or "")
        or f"Panel SNVs tested completely for {', '.join(govern_genes)} with no actionable variant rule triggered."
    )
    if m_lower == "tacrolimus" and gene_results.get("CYP3A5") and gene_results["CYP3A5"].tier == 0:
        standard_basis = (
            "CYP3A5 non-expresser (*3/*3): CPIC recommends the standard starting dose with therapeutic drug monitoring."
        )
    return {
        "recommendation": "STANDARD",
        "assessment_status": "Tested — Standard Dosing",
        "actionability_basis": standard_basis,
        "why_withheld": None,
        "severity": "Minimal",
        "tier": "Standard Precautions",
        "evidence": str(getattr(standard_rule, "evidence_level", min_evidence) or min_evidence),
        "source_authority": str(getattr(standard_rule, "source_authority", auth) or auth),
        "source_version": str(getattr(standard_rule, "source_version", ver) or ver),
        "approval_status": str(getattr(standard_rule, "approval_status", "draft") or "draft"),
    }


def _build_rec_row(
    *,
    specialty: str,
    drug_class: str,
    medicine: str,
    genes_involved: list[str],
    recommendation_key: str,
    assessment_status: str,
    evidence: str,
    severity: str,
    tier: str,
    actionability_basis: str,
    source_authority: str,
    source_version: str,
    why_withheld: Optional[str] = None,
    fda_label_flag: str = "none",
    valid_from_partial: bool = False,
    approval_status: str = "draft",
    dosage_convention_assumed: bool = False,
    provisional: bool = False,
) -> RecommendationRow:
    norm_key = recommendation_key if recommendation_key in RECOMMENDATION_KEYS or recommendation_key in NON_CLINICAL_STATUSES else "NOT ASSESSED"
    is_clinical = norm_key in RECOMMENDATION_KEYS
    final_sev = severity if (is_clinical and severity in SEVERITY_LEVELS) else ("Minimal" if norm_key == "STANDARD" else "n/a")
    final_why = None if is_clinical else (why_withheld or actionability_basis or f"Withheld under status {norm_key}.")
    return RecommendationRow(
        specialty=specialty,
        drug_class=drug_class,
        medicine=medicine,
        primary_gene=", ".join(genes_involved) if genes_involved else "No validated gene link",
        genes_involved=list(genes_involved),
        recommendation=norm_key,
        recommendation_key=norm_key,
        status_code=_status_code_for_key(norm_key),
        assessment_status=assessment_status,
        actionability_basis=actionability_basis,
        evidence=evidence,
        severity=final_sev,
        tier=tier,
        source_authority=source_authority or "None",
        source_version=source_version or "n/a",
        why_withheld=final_why,
        fda_label_flag=fda_label_flag or "none",
        valid_from_partial=bool(valid_from_partial),
        approval_status=approval_status or "draft",
        dosage_convention_assumed=bool(dosage_convention_assumed),
        provisional=bool(provisional),
    )


def build_full_recommendation_table(
    gene_results: dict,
    rules: Optional[list] = None,
    dosage_convention_assumed: bool = False,
    approved_only: bool = False,
    patient_age: Optional[float] = None,
) -> list:
    from app.services.pgx_189_panel import PANEL_189_MEDICINES

    def evidence_rank(level):
        return EVIDENCE_LEVELS.index(level) if level in EVIDENCE_LEVELS else len(EVIDENCE_LEVELS)

    canonical_names = {d.lower(): d for g in GENE_META.values() for d in g.drugs}
    active_rules = list(rules) if rules is not None else ([] if approved_only else list(GUIDELINE_RULES))

    rules_by_drug: dict = {}
    for r in active_rules:
        rules_by_drug.setdefault(r.drug.lower(), []).append(r)

    rows = []

    def _evaluate_drug(med_display: str, specialty: str, norm_class: str, fallback_gene: str) -> RecommendationRow:
        m_lower = med_display.lower()
        rules_for_drug = rules_by_drug.get(m_lower, [])
        if rules_for_drug:
            min_evidence = min((r.evidence_level for r in rules_for_drug), key=evidence_rank)
        elif m_lower in ("warfarin", "acenocoumarol", "tacrolimus", "rosuvastatin", "azathioprine", "mercaptopurine", "thioguanine"):
            min_evidence = "Actionable"
        else:
            min_evidence = "No Guideline"

        if m_lower in ("ethambutol", "rifampin"):
            return _build_rec_row(
                specialty=specialty,
                drug_class=norm_class,
                medicine=med_display,
                genes_involved=[],
                recommendation_key="NOT ASSESSED",
                assessment_status="Not Assessed — No PGx Guideline",
                actionability_basis="No curated CPIC or DPWG pharmacogenomic prescribing guideline was identified for this drug.",
                why_withheld="No approved CPIC or DPWG pharmacogenomic guideline exists for ethambutol/rifampin.",
                evidence="No Guideline",
                severity="n/a",
                tier="Not Assessed",
                source_authority="None",
                source_version="n/a",
            )
        if m_lower == "abacavir":
            return _build_rec_row(
                specialty=specialty,
                drug_class=norm_class,
                medicine=med_display,
                genes_involved=["HLA-B*57:01"],
                recommendation_key="NOT ASSAYABLE FROM SNP DOSAGE",
                assessment_status="Not Assayable From SNP Dosage",
                actionability_basis="rs2395029 is only a proxy and cannot replace validated HLA-B*57:01 typing.",
                why_withheld="HLA-B*57:01 class I typing is not assayable from standard SNP dosage; diagnostic HLA typing is required.",
                evidence="CPIC",
                severity="n/a",
                tier="Not Assayable",
                source_authority="CPIC",
                source_version="2014",
            )
        if m_lower in HLA_DEPENDENT_DRUGS:
            hla_str = ", ".join(HLA_DEPENDENT_DRUGS[m_lower])
            return _build_rec_row(
                specialty=specialty,
                drug_class=norm_class,
                medicine=med_display,
                genes_involved=list(HLA_DEPENDENT_DRUGS[m_lower]),
                recommendation_key="TARGETED TESTING NEEDED",
                assessment_status="Targeted Testing Needed — HLA Required",
                actionability_basis=f"SNV panel does not assay diagnostic HLA alleles ({hla_str}); dedicated HLA genotyping is required.",
                why_withheld=f"Diagnostic HLA typing ({hla_str}) is required and is not assayed on this SNP panel.",
                evidence="CPIC",
                severity="n/a",
                tier="Targeted Testing Needed",
                source_authority="CPIC",
                source_version="2017",
            )
        if m_lower == "ribavirin":
            return _build_rec_row(
                specialty=specialty,
                drug_class=norm_class,
                medicine=med_display,
                genes_involved=["IFNL3"],
                recommendation_key="NOT ASSESSED",
                assessment_status="Not Assessed — Marker Only",
                actionability_basis="IFNL3 rs12979860 is reported as a marker only; no active CPIC/DPWG dosing recommendation applies to modern regimens.",
                why_withheld="IFNL3 rs12979860 is marker-only with no active CPIC/DPWG actionable prescribing recommendation for current regimens.",
                evidence="No Guideline",
                severity="n/a",
                tier="Not Assessed",
                source_authority="None",
                source_version="n/a",
            )

        govern_genes = _govern_genes_for_drug(m_lower, rules_for_drug)
        if not govern_genes:
            return _build_rec_row(
                specialty=specialty,
                drug_class=norm_class,
                medicine=med_display,
                genes_involved=[],
                recommendation_key="NOT ASSESSED",
                assessment_status="Not Assessed — No Validated PGx Rule",
                actionability_basis="No approved CPIC or DPWG pharmacogenomic prescribing recommendation is available for this medication.",
                why_withheld="No validated gene-drug guideline rule is encoded for this medication.",
                evidence="No Guideline",
                severity="n/a",
                tier="Not Assessed",
                source_authority="None",
                source_version="n/a",
            )

        if m_lower in ("repaglinide", "methotrexate") and not _has_validated_guideline(m_lower, rules_for_drug, approved_only=approved_only):
            return _build_rec_row(
                specialty=specialty,
                drug_class=norm_class,
                medicine=med_display,
                genes_involved=govern_genes,
                recommendation_key="NOT ASSESSED",
                assessment_status="Not Assessed — No Approved Guideline",
                actionability_basis=f"No approved CPIC or DPWG pharmacogenomic prescribing rule exists for {med_display}.",
                why_withheld=f"No approved CPIC or DPWG rule exists for {med_display} (pending clinical guideline curation).",
                evidence="No Guideline",
                severity="n/a",
                tier="Not Assessed",
                source_authority="None",
                source_version="n/a",
            )

        gov_results = [gene_results.get(g) for g in govern_genes]
        if any(
            gr is None
            or gr.coverage_status != "complete"
            or (gr.tier is None and gr.phenotype_system != "modifier")
            or gr.status in ("Orientation Unverified", "Indeterminate", "Not Tested")
            for gr in gov_results
        ) or (
            "CYP2D6" in govern_genes
            and gene_results.get("CYP2D6") is not None
            and (gene_results["CYP2D6"].phasing_uncertain or "Provisional" in (gene_results["CYP2D6"].note or ""))
        ):
            state = _resolve_governed_drug_state(
                m_lower, govern_genes, gene_results, min_evidence,
                rules_for_drug=rules_for_drug, approved_only=approved_only,
            )
            return _build_rec_row(
                specialty=specialty,
                drug_class=norm_class,
                medicine=med_display,
                genes_involved=govern_genes,
                recommendation_key=state["recommendation"],
                assessment_status=state["assessment_status"],
                actionability_basis=state["actionability_basis"],
                why_withheld=state.get("why_withheld"),
                evidence=state["evidence"],
                severity=state["severity"],
                tier=state["tier"],
                source_authority=state["source_authority"],
                source_version=state["source_version"],
                dosage_convention_assumed=bool(dosage_convention_assumed),
                provisional=False,
            )

        if m_lower == "rosuvastatin":
            combo = _rosuvastatin_combination_rule(gene_results, rules_for_drug, approved_only=approved_only)
            if combo:
                is_prov = bool(dosage_convention_assumed)
                basis = _sanitize_pediatric_recommendation_text(combo["basis"], patient_age)
                if is_prov and combo["recommendation_key"] != "STANDARD" and "[Provisional:" not in basis:
                    basis = f"{basis} [Provisional: assumed numeric dosage convention]"
                return _build_rec_row(
                    specialty=specialty,
                    drug_class=norm_class,
                    medicine=med_display,
                    genes_involved=["ABCG2", "SLCO1B1"],
                    recommendation_key=combo["recommendation_key"],
                    assessment_status=(
                        "Tested — Standard Dosing"
                        if combo["recommendation_key"] == "STANDARD"
                        else "Actionable Variant Finding"
                    ),
                    actionability_basis=basis,
                    why_withheld=None,
                    evidence=combo["evidence"],
                    severity=combo["severity"],
                    tier=combo["tier"],
                    source_authority=combo["source_authority"],
                    source_version=combo["source_version"],
                    dosage_convention_assumed=bool(dosage_convention_assumed),
                    provisional=is_prov,
                )

        if m_lower == "fluvastatin":
            combo_f = _fluvastatin_combination_rule(gene_results, rules_for_drug, approved_only=approved_only)
            if combo_f:
                is_prov = bool(dosage_convention_assumed)
                basis = _sanitize_pediatric_recommendation_text(combo_f["basis"], patient_age)
                if is_prov and combo_f["recommendation_key"] != "STANDARD" and "[Provisional:" not in basis:
                    basis = f"{basis} [Provisional: assumed numeric dosage convention]"
                return _build_rec_row(
                    specialty=specialty,
                    drug_class=norm_class,
                    medicine=med_display,
                    genes_involved=["CYP2C9", "SLCO1B1"],
                    recommendation_key=combo_f["recommendation_key"],
                    assessment_status=(
                        "Tested — Standard Dosing"
                        if combo_f["recommendation_key"] == "STANDARD"
                        else "Actionable Variant Finding"
                    ),
                    actionability_basis=basis,
                    why_withheld=None,
                    evidence=combo_f["evidence"],
                    severity=combo_f["severity"],
                    tier=combo_f["tier"],
                    source_authority=combo_f["source_authority"],
                    source_version=combo_f["source_version"],
                    dosage_convention_assumed=bool(dosage_convention_assumed),
                    provisional=is_prov,
                )

        if m_lower in ("warfarin", "acenocoumarol"):
            wf_matches = [item for item in _warfarin_rules(gene_results) if item[0].lower() == m_lower]
            if approved_only and not any(str(getattr(r, "approval_status", "draft")).lower() == "approved" for r in rules_for_drug):
                wf_matches = []
            if wf_matches:
                _d, level, rec_type, summary = wf_matches[0]
                rec_key = map_legacy_recommendation_type_to_key(rec_type)
                sev = "Major" if rec_key in ("REDUCE", "INCREASE", "TOXICITY") else "Minimal"
                is_prov = bool(dosage_convention_assumed)
                summary = _sanitize_pediatric_recommendation_text(summary, patient_age)
                if is_prov and rec_key != "STANDARD" and "[Provisional:" not in summary:
                    summary = f"{summary} [Provisional: assumed numeric dosage convention]"
                return _build_rec_row(
                    specialty=specialty,
                    drug_class=norm_class,
                    medicine=med_display,
                    genes_involved=["CYP2C9", "VKORC1", "CYP4F2"],
                    recommendation_key=rec_key,
                    assessment_status="Actionable Variant Finding",
                    actionability_basis=summary,
                    why_withheld=None,
                    evidence=level,
                    severity=sev,
                    tier=_tier_display_for_key(rec_key),
                    source_authority="CPIC",
                    source_version="2017",
                    dosage_convention_assumed=bool(dosage_convention_assumed),
                    provisional=is_prov,
                )

        matched_rules = []
        for rule in rules_for_drug:
            if approved_only and str(getattr(rule, "approval_status", "draft")).lower() != "approved":
                continue
            gr = gene_results.get(rule.gene)
            if not gr or not gr.data_available or (gr.tier is None and gr.phenotype_system != "modifier"):
                continue
            allowed_scores = getattr(rule, "activity_scores", ()) or ()
            if allowed_scores:
                if gr.activity_score is None or all(abs(float(gr.activity_score) - float(s)) > 1e-6 for s in allowed_scores):
                    continue
            if gr.tier is not None and gr.tier in rule.tiers:
                if not (rule.requires_variant and not _has_actionable_variant(gr)):
                    matched_rules.append(rule)

        if matched_rules:
            selected = _select_highest_priority_rule_outcome(
                matched_rules, m_lower, gene_results, govern_genes, dosage_convention_assumed
            )
            if selected:
                rec_key = selected["recommendation_key"]
                is_prov = bool(dosage_convention_assumed)
                basis_clean = _sanitize_pediatric_recommendation_text(selected["basis"], patient_age)
                return _build_rec_row(
                    specialty=specialty,
                    drug_class=norm_class,
                    medicine=med_display,
                    genes_involved=selected["genes_involved"],
                    recommendation_key=rec_key,
                    assessment_status=(
                        "Tested — Standard Dosing" if rec_key == "STANDARD" else "Actionable Variant Finding"
                    ),
                    actionability_basis=basis_clean,
                    why_withheld=None,
                    evidence=selected["evidence"],
                    severity=selected["severity"],
                    tier=selected["tier"],
                    source_authority=selected["source_authority"],
                    source_version=selected["source_version"],
                    fda_label_flag=selected["fda_label_flag"],
                    valid_from_partial=selected["valid_from_partial"],
                    approval_status=selected["approval_status"],
                    dosage_convention_assumed=bool(dosage_convention_assumed),
                    provisional=is_prov,
                )

        state = _resolve_governed_drug_state(
            m_lower, govern_genes, gene_results, min_evidence,
            rules_for_drug=rules_for_drug, approved_only=approved_only,
        )
        return _build_rec_row(
            specialty=specialty,
            drug_class=norm_class,
            medicine=med_display,
            genes_involved=govern_genes,
            recommendation_key=state["recommendation"],
            assessment_status=state["assessment_status"],
            actionability_basis=state["actionability_basis"],
            why_withheld=state.get("why_withheld"),
            evidence=state["evidence"],
            severity=state["severity"],
            tier=state["tier"],
            source_authority=state["source_authority"],
            source_version=state["source_version"],
            approval_status=state.get("approval_status", "draft"),
            dosage_convention_assumed=bool(dosage_convention_assumed),
            provisional=False,
        )

    for med_name, specialty, drug_class, primary_gene in PANEL_189_MEDICINES:
        m_lower = med_name.lower()
        canonical_med = canonical_names.get(m_lower) or _format_medicine_display_name(med_name)
        norm_class = normalize_drug_class_label(drug_class)
        rows.append(_evaluate_drug(canonical_med, specialty, norm_class, primary_gene))

    present_drugs = {row.medicine.strip().lower() for row in rows if row.medicine}
    for gene, meta in GENE_META.items():
        for drug in meta.drugs:
            key = drug.strip().lower()
            if key in present_drugs:
                continue
            spec, dcls = DRUG_TAXONOMY.get(drug, ("Other", "Other"))
            norm_cls = normalize_drug_class_label(dcls)
            rows.append(_evaluate_drug(drug, spec, norm_cls, gene))
            present_drugs.add(key)

    if dosage_convention_assumed:
        for row in rows:
            row.dosage_convention_assumed = True
    rows.sort(key=lambda r: (r.specialty, r.drug_class, r.medicine))
    return rows


def gene_recommendation_notes(
    gene_results: dict,
    rules: Optional[list] = None,
    source_version: Optional[str] = None,
) -> list:
    notes = []
    active_rules = rules if rules else GUIDELINE_RULES
    for rule in active_rules:
        gr = gene_results.get(rule.gene)
        if not gr or not gr.data_available or gr.tier is None or gr.tier not in rule.tiers:
            continue
        if rule.requires_variant and not _has_actionable_variant(gr):
            continue
        notes.append({
            "gene": rule.gene,
            "drug": rule.drug,
            "evidence_level": rule.evidence_level,
            "recommendation_type": rule.recommendation_type,
            "summary": rule.summary,
            "source": rule.source,
            "source_version": source_version,
            "requires_clinical_verification": True,
        })
    for drug, level, rec_type, summary in _warfarin_rules(gene_results):
        notes.append({
            "gene": "CYP2C9 + VKORC1",
            "drug": drug,
            "evidence_level": level,
            "recommendation_type": rec_type,
            "summary": summary,
            "source": "CPIC",
            "source_version": source_version,
            "requires_clinical_verification": True,
        })
    return notes


def detect_phenoconversion(
    current_medications,
    gene_results: dict,
    phenoconversion_rules: Optional[list] = None,
) -> list:
    if not current_medications:
        return []
    meds = [m.strip() for m in current_medications if m and m.strip()]
    if not meds:
        return []

    alerts = []
    if phenoconversion_rules:
        for rule in phenoconversion_rules:
            gene = str(rule.get("target_enzyme") or "").strip()
            perp = str(rule.get("perpetrator_drug") or "").strip()
            effect = str(rule.get("effect") or "").strip()
            gr = gene_results.get(gene)
            if not gr or not perp:
                continue
            perp_low = perp.lower()
            for med in meds:
                if perp_low not in med.lower():
                    continue
                if gr.tier is not None:
                    if effect in ("strong_inhibitor", "moderate_inhibitor") and gr.tier == 0:
                        continue
                    if effect == "inducer" and gr.tier == 4:
                        continue
                status_text = gr.status
                effect_desc = PHENOCONVERSION_EFFECT_TEXT.get(effect, effect.replace("_", " "))
                needs_review = bool(rule.get("requires_pharmacist_review"))
                rev_note = rule.get("pharmacist_review_note") or None
                review_suffix = f" [PHARMACIST REVIEW REQUIRED: {rev_note}]" if (needs_review and rev_note) else ""
                alerts.append(
                    PhenoconversionAlert(
                        gene=gene,
                        medication=med,
                        effect=effect,
                        genetic_phenotype=gr.phenotype,
                        gene_status=status_text,
                        note=(
                            f"{med} is {effect_desc}. "
                            f"Genetic baseline: {gr.phenotype} ({status_text}).{review_suffix}"
                        ),
                        requires_pharmacist_review=needs_review,
                        pharmacist_review_note=rev_note,
                        selected_rule_id=rule.get("id"),
                    )
                )
        return alerts

    for gene, table in PHENOCONVERSION_TABLE.items():
        gr = gene_results.get(gene)
        if not gr:
            continue
        for med in meds:
            med_lower = med.lower()
            for strength_key, effect in (
                ("strong_inhibitors", "strong_inhibitor"),
                ("moderate_inhibitors", "moderate_inhibitor"),
                ("inducers", "inducer"),
            ):
                if not any(known in med_lower for known in table.get(strength_key, [])):
                    continue
                if gr.tier is not None:
                    if effect in ("strong_inhibitor", "moderate_inhibitor") and gr.tier == 0:
                        continue
                    if effect == "inducer" and gr.tier == 4:
                        continue
                status_text = gr.status
                alerts.append(
                    PhenoconversionAlert(
                        gene=gene,
                        medication=med,
                        effect=effect,
                        genetic_phenotype=gr.phenotype,
                        gene_status=status_text,
                        note=(
                            f"{med} is {PHENOCONVERSION_EFFECT_TEXT[effect]}. "
                            f"Genetic baseline: {gr.phenotype} ({status_text})."
                        ),
                    )
                )
    return alerts


_ADULT_DOSE_UNIT_RE = re.compile(
    r"(?:<=|>=|<|>)?\s*\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*(?:mg/day|mg\s+per\s+day|mg/kg/day|mg/kg|mg|mcg|ug)\b(?:/day|/kg)?",
    re.IGNORECASE,
)


def _pediatric_notice(patient_age) -> Optional[str]:
    if patient_age in (None, ""):
        return None
    try:
        age_val = float(patient_age)
    except (TypeError, ValueError):
        return None
    if age_val < 0 or age_val >= 18:
        return None
    return (
        f"Pediatric patient notice (age {age_val:g} years, under 18): adult fixed-dose regimens have been omitted. "
        "CPIC and DPWG guidance is primarily adult-derived, and pediatric enzyme ontogeny (CYP/UGT/NAT expression) "
        "alters clearance. Verify weight-based or age-conditioned pediatric guidance before prescribing."
    )


def validate_patient_anthropometrics(patient_age=None, patient_height=None, patient_weight=None) -> list[str]:
    warnings: list[str] = []
    age_val: Optional[float] = None
    height_val: Optional[float] = None
    weight_val: Optional[float] = None

    if patient_age not in (None, ""):
        try:
            age_val = float(str(patient_age).strip())
            if age_val < 0 or age_val > 120:
                warnings.append(f"Implausible patient age ({age_val:g} years); expected 0 to 120 years.")
        except (TypeError, ValueError):
            warnings.append(f"Unparseable patient age '{patient_age}'.")

    if patient_height not in (None, ""):
        try:
            height_val = float(str(patient_height).strip())
            if height_val <= 30 or height_val > 250:
                warnings.append(f"Implausible patient height ({height_val:g} cm); verify measurement units (cm).")
        except (TypeError, ValueError):
            warnings.append(f"Unparseable patient height '{patient_height}'.")

    if patient_weight not in (None, ""):
        try:
            weight_val = float(str(patient_weight).strip())
            if weight_val <= 0.4 or weight_val > 400:
                warnings.append(f"Implausible patient weight ({weight_val:g} kg); verify measurement units (kg).")
        except (TypeError, ValueError):
            warnings.append(f"Unparseable patient weight '{patient_weight}'.")

    if age_val is not None and weight_val is not None and 0 <= age_val <= 120 and 0.4 <= weight_val <= 400:
        if 2 <= age_val < 18 and weight_val < max(5.0, age_val * 1.5):
            warnings.append(
                f"Implausible weight for age ({weight_val:g} kg at age {age_val:g} years); verify measurements and units before dosing."
            )
        elif age_val >= 18 and weight_val < 25:
            warnings.append(
                f"Implausible adult weight ({weight_val:g} kg at age {age_val:g} years); verify measurements and units."
            )

    if height_val is not None and weight_val is not None and height_val > 30 and weight_val > 0.4:
        bmi = weight_val / ((height_val / 100.0) ** 2)
        if bmi < 8.0 or bmi > 70.0:
            warnings.append(
                f"Implausible height/weight combination ({height_val:g} cm, {weight_val:g} kg; BMI {bmi:.1f}); verify measurements."
            )
    return warnings


def _sanitize_pediatric_recommendation_text(text: Optional[str], patient_age=None) -> str:
    raw = str(text or "").strip()
    if not raw or patient_age in (None, ""):
        return raw
    try:
        age_val = float(patient_age)
    except (TypeError, ValueError):
        return raw
    if age_val < 0 or age_val >= 18:
        return raw
    if not _ADULT_DOSE_UNIT_RE.search(raw):
        return raw
    cleaned = _ADULT_DOSE_UNIT_RE.sub("weight-based/age-specific pediatric dosing", raw)
    return (
        f"{cleaned} [Pediatric patient <18y: adult fixed-dose values suppressed; consult pediatric CPIC/DPWG guidance.]"
    )


def _build_gene_panel_metadata(rules: Optional[list] = None) -> list[dict]:
    active_rules = list(rules) if rules else list(GUIDELINE_RULES)
    snap_prov = get_snapshot_provenance()
    snap_sha = str(snap_prov.get("snapshot_sha256") or "")[:16]
    snap_date = str(snap_prov.get("retrieved_at_utc") or "")[:10]
    from app.services.pgx_cpic_snapshot import load_pinned_cpic_snapshot
    snap = load_pinned_cpic_snapshot()
    guidelines_by_gene: dict[str, list[dict]] = {}
    for gl in snap.get("guidelines", ()):
        for gsym in (gl.get("genes") or ()):
            guidelines_by_gene.setdefault(str(gsym).upper(), []).append(
                {
                    "authority": "CPIC",
                    "name": gl.get("name"),
                    "version": gl.get("version"),
                    "url": gl.get("url"),
                }
            )
    rules_by_gene: dict[str, list] = {}
    for r in active_rules:
        rules_by_gene.setdefault(str(getattr(r, "gene", "") or "").upper(), []).append(r)

    metadata = []
    for gene_sym, meta in GENE_META.items():
        g_rules = rules_by_gene.get(gene_sym.upper(), [])
        snap_gls = guidelines_by_gene.get(gene_sym.upper(), [])
        sources = []
        seen_src = set()
        for gl in snap_gls:
            lbl = f"CPIC ({gl['name']}, v{gl['version']})"
            if lbl not in seen_src:
                seen_src.add(lbl)
                sources.append(lbl)
        for r in g_rules:
            auth = str(getattr(r, "source_authority", "") or "")
            ver = str(getattr(r, "source_version", "") or "")
            flag = str(getattr(r, "fda_label_flag", "none") or "none")
            if auth and auth != "None":
                lbl = f"{auth} ({ver or 'curated'})"
                if lbl not in seen_src:
                    seen_src.add(lbl)
                    sources.append(lbl)
            if flag in ("boxed_warning", "contraindication", "dose_cap"):
                lbl = f"FDA Label ({flag})"
                if lbl not in seen_src:
                    seen_src.add(lbl)
                    sources.append(lbl)
        snps_list = snps_for_gene(gene_sym)
        metadata.append(
            {
                "gene": gene_sym,
                "phenotype_system": meta.phenotype_system,
                "activity_score_defined_by_cpic": gene_sym in CPIC_ACTIVITY_SCORE_GENES,
                "assayed_rsids": [s.rsid for s in snps_list],
                "star_alleles_assayed": list(dict.fromkeys(s.star_allele for s in snps_list)),
                "drugs": sorted({r.drug for r in g_rules}) or list(meta.drugs),
                "sources": sources,
                "snapshot_sha256_prefix": snap_sha,
                "snapshot_retrieved_on": snap_date,
            }
        )
    return metadata


def validate_analysis_consistency(result: AnalysisResult, rules: Optional[list] = None) -> list[str]:
    errors = []
    genes_by_name = {g.gene: g for g in result.gene_results}
    active_rules = rules if rules else GUIDELINE_RULES

    for gr in result.gene_results:
        state_spec = ALLOWED_GENE_STATE_PAIRS.get((gr.status, gr.coverage_status))
        if state_spec is None:
            errors.append(
                f"Invariant violation: {gr.gene} has invalid (status, coverage_status) pair ({gr.status!r}, {gr.coverage_status!r})."
            )
        else:
            if state_spec["tier_required"] and gr.tier is None and gr.phenotype_system != "modifier":
                errors.append(f"Invariant violation: {gr.gene} ({gr.status}, {gr.coverage_status}) requires non-null tier.")
            if state_spec["tier_none"] and gr.tier is not None:
                errors.append(f"Invariant violation: {gr.gene} ({gr.status}, {gr.coverage_status}) must have tier=None.")
            if not state_spec["missing_allowed"] and gr.missing_loci:
                errors.append(f"Invariant violation: {gr.gene} ({gr.status}, {gr.coverage_status}) cannot have missing loci.")
            if not state_spec["indet_allowed"] and gr.indeterminate_loci:
                errors.append(f"Invariant violation: {gr.gene} ({gr.status}, {gr.coverage_status}) cannot have indeterminate loci.")
        if getattr(gr, "phase_status", None) == "Phase required":
            if gr.status != "Indeterminate" or gr.tier is not None or not gr.candidate_diplotypes:
                errors.append(f"Invariant violation: {gr.gene} 'Phase required' state must be Indeterminate with tier=None and candidate_diplotypes.")
        if (gr.called_snps + len(gr.indeterminate_loci) + len(gr.missing_loci)) != gr.total_panel_snps:
            errors.append(
                f"Invariant violation: {gr.gene} locus count mismatch "
                f"({gr.called_snps}+{len(gr.indeterminate_loci)}+{len(gr.missing_loci)} != {gr.total_panel_snps})."
            )
        for rs in gr.indeterminate_loci:
            if gr.locus_reasons.get(rs) in (None, "", "CALLED", "MISSING_FROM_FILE"):
                errors.append(f"Invariant violation: {gr.gene} indeterminate locus {rs} has inconsistent reason '{gr.locus_reasons.get(rs)}'.")
        if not gr.data_available and (gr.phenotype.startswith("Normal") or gr.tier is not None):
            errors.append(f"Invariant violation: {gr.gene} lacks usable data but holds non-null tier/normal phenotype.")
        if gr.status == "Tested - No Actionable Variant" and gr.coverage_status != "complete":
            errors.append(f"Invariant violation: {gr.gene} marked 'No Actionable Variant' without complete coverage.")
        if gr.status == "Incomplete Coverage" and not gr.missing_loci and not gr.indeterminate_loci and gr.gene not in _CNV_OR_REPEAT_GAP_GENES:
            errors.append(f"Invariant violation: {gr.gene} marked 'Incomplete Coverage' with no missing or indeterminate loci.")

    table_drugs = {row.medicine.strip().lower() for row in result.full_recommendation_table if row.medicine}
    for gr in result.gene_results:
        for drug in gr.drugs:
            if drug.strip().lower() not in table_drugs:
                errors.append(
                    f"Invariant violation: {gr.gene} lists {drug} as evaluated, but no drug-table status exists."
                )

    rules_by_drug = {}
    for r in active_rules:
        rules_by_drug.setdefault(r.drug.lower(), []).append(r)

    for row in result.full_recommendation_table:
        m_l = row.medicine.lower()
        rules_for_m = rules_by_drug.get(m_l, [])
        if row.recommendation not in RECOMMENDATION_KEYS and row.recommendation not in NON_CLINICAL_STATUSES:
            errors.append(
                f"Invariant violation: '{row.medicine}' has invalid recommendation key/status '{row.recommendation}'."
            )
        if row.recommendation in RECOMMENDATION_KEYS:
            if row.severity not in SEVERITY_LEVELS:
                errors.append(f"Invariant violation: '{row.medicine}' has invalid severity '{row.severity}'.")
        elif row.recommendation in NON_CLINICAL_STATUSES:
            if row.severity != "n/a" or not (row.why_withheld or "").strip():
                errors.append(
                    f"Invariant violation: non-clinical '{row.medicine}' ({row.recommendation}) must have severity='n/a' and non-empty why_withheld."
                )

        if row.recommendation == "STANDARD":
            gov = _govern_genes_for_drug(m_l, rules_for_m)
            if not gov:
                errors.append(f"Invariant violation: uncurated drug '{row.medicine}' labeled STANDARD.")
            elif not _has_validated_guideline(m_l, rules_for_m, approved_only=result.enforce_approved_rules_only):
                errors.append(f"Invariant violation: drug '{row.medicine}' lacks validated guideline for STANDARD.")
            else:
                for gname in gov:
                    gr = genes_by_name.get(gname)
                    if not gr or gr.coverage_status != "complete" or (gr.tier is None and gr.phenotype_system != "modifier"):
                        errors.append(
                            f"Invariant violation: '{row.medicine}' labeled STANDARD despite {gname} status '{getattr(gr, 'status', 'missing')}'."
                        )
        elif row.recommendation in ("TOXICITY", "LACK OF EFFICACY", "INCREASE", "REDUCE"):
            if m_l in ("warfarin", "acenocoumarol"):
                cyp2c9 = genes_by_name.get("CYP2C9")
                vkorc1 = genes_by_name.get("VKORC1")
                cyp4f2 = genes_by_name.get("CYP4F2")
                valid_wf = bool(
                    cyp2c9 and cyp2c9.data_available and cyp2c9.coverage_status == "complete" and cyp2c9.tier is not None
                    and vkorc1 and vkorc1.data_available and vkorc1.coverage_status == "complete" and vkorc1.tier is not None
                    and cyp4f2 and cyp4f2.data_available and cyp4f2.coverage_status == "complete"
                    and cyp4f2.status not in ("Indeterminate", "Orientation Unverified", "Not Tested")
                )
                if not valid_wf:
                    errors.append(f"Invariant violation: '{row.medicine}' actionable finding without complete CYP2C9/VKORC1/CYP4F2.")
            elif m_l == "rosuvastatin":
                abcg2 = genes_by_name.get("ABCG2")
                slco = genes_by_name.get("SLCO1B1")
                if not (abcg2 and slco and abcg2.coverage_status == "complete" and slco.coverage_status == "complete"):
                    errors.append("Invariant violation: Rosuvastatin actionable finding without complete ABCG2 and SLCO1B1.")
            else:
                matching = [
                    r for r in rules_for_m
                    if (g := genes_by_name.get(r.gene))
                    and g.data_available
                    and g.coverage_status == "complete"
                    and g.tier is not None
                    and g.tier in r.tiers
                    and not (r.requires_variant and not _has_actionable_variant(g))
                    and (not result.enforce_approved_rules_only or str(getattr(r, "approval_status", "draft")).lower() == "approved")
                ]
                if not matching:
                    errors.append(
                        f"Invariant violation: '{row.medicine}' actionable recommendation contradicts governing gene state."
                    )

    result.validation_errors = errors
    return errors


def analyze(
    parse_result: ParseResult,
    current_medications=None,
    patient_age=None,
    db_catalog: Optional[dict] = None,
    patient_height=None,
    patient_weight=None,
) -> AnalysisResult:
    matched = {mv.rsid: mv for mv in parse_result.matched_variants}
    detected_build = str(getattr(parse_result, "genome_build", "") or "").upper()
    conv_build = str(parse_result.dosage_convention.get("genome_build") or "").upper() if parse_result.dosage_convention else ""
    build_mismatch = bool(
        detected_build
        and conv_build
        and detected_build != "UNKNOWN"
        and "GRCH37/GRCH38" not in detected_build
        and (("38" in detected_build and "37" in conv_build) or ("37" in detected_build and "38" in conv_build))
        and any(mv.dosage_convention_assumed for mv in matched.values())
    )
    if build_mismatch:
        matched = {
            rsid: replace(mv, genotype=None, call_status="build_mismatch", reason_code="BUILD_MISMATCH", alt_allele_count=None)
            if mv.call_status == "called"
            else mv
            for rsid, mv in matched.items()
        }

    gene_results = {}
    for gene in GENE_META:
        gene_results[gene] = call_gene(gene, matched)

    db_rules = (db_catalog or {}).get("pgx_rules")
    db_pheno = (db_catalog or {}).get("phenoconversion_rules") or None
    if db_catalog and "approved_only" in db_catalog:
        approved_only = bool(db_catalog.get("approved_only"))
    else:
        from app.config import get_settings
        approved_only = bool(get_settings().PGX_ENFORCE_APPROVED_ONLY)

    dosage_assumed = bool(getattr(parse_result, "dosage_convention_assumed", False))
    dosage_counted = str(getattr(parse_result, "dosage_counted_allele", "alt") or "alt")
    dosage_build = str(getattr(parse_result, "dosage_build", "unspecified") or "unspecified")
    parse_rep = dict(getattr(parse_result, "parse_report", {}) or {})

    summary_grid = build_summary_grid(gene_results, rules=db_rules)
    full_table = build_full_recommendation_table(
        gene_results,
        rules=db_rules,
        dosage_convention_assumed=dosage_assumed,
        approved_only=approved_only,
        patient_age=patient_age,
    )

    all_uploaded = list(getattr(parse_result, "uploaded_variants", None) or parse_result.matched_variants)
    if build_mismatch:
        reason_msg = f"Genome build mismatch detected ({detected_build} vs expected {conv_build})."
        all_uploaded = [
            replace(
                variant,
                normalized_genotype=None,
                call_status="build_mismatch",
                reason_code="BUILD_MISMATCH",
                locus_status="INVALID",
                alt_allele_count=None,
                row_reason=reason_msg,
            )
            if getattr(variant, "call_status", None) == "called"
            else variant
            for variant in all_uploaded
        ]
    called_count = sum(
        1 for rsid, mv in matched.items()
        if rsid in CORE_PANEL_RSIDS and mv.call_status == "called" and mv.genotype
    )
    supplemental_count = sum(
        1 for rsid, mv in matched.items()
        if rsid in SNP_PANEL and rsid not in CORE_PANEL_RSIDS and mv.call_status == "called" and mv.genotype
    )
    no_call_count = sum(1 for mv in all_uploaded if getattr(mv, "call_status", None) == "no_call")
    indeterminate_count = sum(
        1 for mv in all_uploaded if getattr(mv, "call_status", "called") not in ("called", "no_call")
    )
    non_panel_count = sum(1 for mv in all_uploaded if not getattr(mv, "matched_panel", True))

    warnings = list(parse_result.warnings)
    if build_mismatch:
        warnings.insert(
            0,
            f"Genome build mismatch ({detected_build} vs expected {conv_build}): variant calls suppressed as indeterminate.",
        )
    absent_core_loci = sorted(CORE_PANEL_RSIDS - set(matched))
    warnings.insert(
        0,
        f"Core-panel loci absent from upload: {len(absent_core_loci)}/{len(CORE_PANEL_RSIDS)} "
        f"({', '.join(absent_core_loci) if absent_core_loci else 'none'}).",
    )
    from app.services.pgx_189_panel import PANEL_189_MEDICINES
    referenced_genes = {
        token.strip()
        for _, _, _, genes in PANEL_189_MEDICINES
        for token in genes.replace("&", ",").replace("/", ",").split(",")
        if token.strip() and token.strip() not in GENE_META
    }
    explicitly_not_covered = {
        "G6PD", "HLA-B*58:01", "HLA-B*15:02", "HLA-A*31:01",
        "HLA-B*57:01 (diagnostic HLA type; rs2395029 is proxy only)",
        "APOE (rs429358 absent)",
    }
    warnings.insert(
        1,
        "Not covered by this panel: "
        + ", ".join(sorted(explicitly_not_covered | referenced_genes))
        + ".",
    )
    if parse_result.cnv_rows_skipped:
        warnings.append(
            f"{parse_result.cnv_rows_skipped} copy-number-variation (CNV) probe row(s) were present in the "
            f"file and skipped; SNV calling alone cannot detect CYP2D6 deletions (*5) or duplications (*1xN)."
        )
    not_tested = [g.gene for g in gene_results.values() if g.status == "Not Tested"]
    if not_tested:
        warnings.append(
            f"Not Tested (no valid genotypes found): {', '.join(not_tested)}. Untested genes are reported as "
            f"Not Tested and never assumed Normal (*1/*1)."
        )
    incomplete = [g.gene for g in gene_results.values() if g.status in ("Incomplete Coverage", "Actionable Variant (Partial Coverage)")]
    if incomplete:
        warnings.append(
            f"Incomplete panel coverage for: {', '.join(incomplete)}. Absence of a variant at a subset of loci "
            f"does not rule out unassayed actionable alleles."
        )
    indeterminate_genes = [g.gene for g in gene_results.values() if g.status == "Indeterminate"]
    if indeterminate_genes:
        warnings.append(
            f"Indeterminate call status for: {', '.join(indeterminate_genes)} — laboratory/clinician review required."
        )

    reason_counts = dict(getattr(parse_result, "reason_counts", {}) or {})
    if build_mismatch:
        suppressed_cnt = sum(1 for mv in matched.values() if getattr(mv, "reason_code", None) == "BUILD_MISMATCH" or mv.call_status == "build_mismatch")
        if suppressed_cnt:
            reason_counts["BUILD_MISMATCH"] = suppressed_cnt
    unassayed_targets = [
        {**t, "drugs": list(t.get("drugs", ())), "coverage_text": "Not assayed by SNP panel"}
        for t in NON_SNV_HLA_TARGETS
    ]

    provenance_meta = dict(_KNOWLEDGE_PROVENANCE)
    snap_prov = get_snapshot_provenance()
    provenance_meta["cpic_snapshot"] = {
        "snapshot_file": snap_prov["snapshot_file"],
        "snapshot_sha256": snap_prov["snapshot_sha256"],
        "reviewed_snapshot_sha256": snap_prov["reviewed_snapshot_sha256"],
        "reviewed_by": snap_prov["reviewed_by"],
        "review_status": snap_prov["review_status"],
        "retrieved_at_utc": snap_prov["retrieved_at_utc"],
        "api_versions": snap_prov["api_versions"],
    }
    provenance_meta["license_and_attribution"] = snap_prov["license_and_attribution"]
    provenance_meta["attribution_footer_text"] = snap_prov["attribution_footer_text"]
    provenance_meta["genome_build"] = parse_result.genome_build or "unknown"
    provenance_meta["genotype_format"] = parse_result.format_label
    provenance_meta["dosage_convention_verified"] = bool(
        (parse_result.dosage_convention or {}).get("source_file_verified", False)
    )
    provenance_meta["dosage_convention_assumed"] = dosage_assumed
    provenance_meta["dosage_counted_allele"] = dosage_counted
    provenance_meta["dosage_build"] = dosage_build
    provenance_meta["parse_report"] = parse_rep
    if parse_rep.get("applied_column_mapping"):
        provenance_meta["applied_column_mapping"] = parse_rep["applied_column_mapping"]
    provenance_meta["loci_read"] = parse_result.total_data_rows
    provenance_meta["loci_valid"] = called_count + supplemental_count
    provenance_meta["counts_by_reason"] = reason_counts
    if getattr(parse_result, "confirmed_mapping", None):
        provenance_meta["confirmed_mapping"] = parse_result.confirmed_mapping

    parsed_age_num: Optional[float] = None
    if patient_age not in (None, ""):
        try:
            parsed_age_num = float(patient_age)
        except (TypeError, ValueError):
            parsed_age_num = None
    anthro_warnings = validate_patient_anthropometrics(patient_age, patient_height, patient_weight)
    for aw in anthro_warnings:
        if aw not in warnings:
            warnings.append(aw)
    palindromic_withheld = list(parse_rep.get("palindromic_withheld_loci") or [])

    res = AnalysisResult(
        format_id=parse_result.format_id,
        format_label=parse_result.format_label,
        panel_size=len(CORE_PANEL_RSIDS),
        variants_detected=called_count,
        supplemental_variants_detected=supplemental_count,
        total_file_rows=parse_result.total_data_rows,
        non_panel_variants_count=non_panel_count,
        gene_results=list(gene_results.values()),
        summary_grid=summary_grid,
        literature_hits=[],
        warnings=warnings,
        phenoconversion_alerts=detect_phenoconversion(
            current_medications, gene_results, phenoconversion_rules=db_pheno
        ),
        pediatric_notice=_pediatric_notice(patient_age),
        full_recommendation_table=full_table,
        genome_build=parse_result.genome_build,
        no_call_count=no_call_count,
        indeterminate_count=indeterminate_count,
        uploaded_variants=all_uploaded,
        file_metadata_lines=list(getattr(parse_result, "file_metadata_lines", []) or []),
        knowledge_provenance=provenance_meta,
        all_called_rsids=dict(getattr(parse_result, "all_called_rsids", {}) or {}),
        dosage_convention=dict(getattr(parse_result, "dosage_convention", {}) or {}),
        rows_parsed=getattr(parse_result, "rows_parsed", 0),
        rows_rejected=getattr(parse_result, "rows_rejected", 0),
        duplicate_rows=getattr(parse_result, "duplicate_rows", 0),
        discordant_duplicate_groups=getattr(parse_result, "discordant_duplicate_groups", 0),
        rejected_row_reasons=list(getattr(parse_result, "rejected_row_reasons", []) or []),
        uploaded_variants_truncated=bool(getattr(parse_result, "uploaded_variants_truncated", False)),
        reason_counts=reason_counts,
        confirmed_mapping=getattr(parse_result, "confirmed_mapping", None),
        unassayed_clinical_targets=unassayed_targets,
        dosage_convention_assumed=dosage_assumed,
        dosage_counted_allele=dosage_counted,
        dosage_build=dosage_build,
        enforce_approved_rules_only=approved_only,
        parse_report=parse_rep,
        patient_input_warnings=anthro_warnings,
        patient_age_years=parsed_age_num,
        cpic_activity_score_genes=tuple(sorted(CPIC_ACTIVITY_SCORE_GENES)),
        gene_panel_metadata=_build_gene_panel_metadata(rules=db_rules),
        palindromic_withheld_loci=palindromic_withheld,
    )
    if db_catalog and db_catalog.get("pgx_rules"):
        res.knowledge_provenance["catalog_source"] = "PostgreSQL master_pgx_rules + master_phenoconversion_rules (active release)"
    validate_analysis_consistency(res, rules=db_rules)
    return res


async def fetch_literature_hits(session, rsids) -> list:
    if not rsids:
        return []
    try:
        from sqlalchemy import or_, select
        from app.models import PgxAnnotation
    except ImportError:
        return []

    conditions = [PgxAnnotation.variation_name.ilike(f"%{rsid}%") for rsid in rsids]
    stmt = select(PgxAnnotation).where(or_(*conditions)).limit(100)
    try:
        result = await session.execute(stmt)
        rows = result.scalars().all()
    except Exception as exc:
        logger.warning("PGx literature cross-reference query failed: %s", exc)
        return []

    hits = []
    lower_rsids = {r.lower() for r in rsids}
    for row in rows:
        vname = (row.variation_name or "").lower()
        matched_rsid = next((r for r in lower_rsids if r in vname), None)
        hits.append(
            LiteratureHit(
                rsid=matched_rsid or "",
                gene=row.gene_symbols,
                drug=row.chemical_name,
                annotation=row.annotation_text,
                pmid=row.pmid,
            )
        )
    return hits


def _safe_called_rsid_map(analysis: AnalysisResult) -> dict[str, str]:
    called: dict[str, str] = {}
    for rs, gt in (getattr(analysis, "all_called_rsids", None) or {}).items():
        if rs and gt and str(rs).lower().startswith("rs"):
            called[str(rs).lower()] = str(gt).upper()
    for uv in (getattr(analysis, "uploaded_variants", None) or []):
        rs = getattr(uv, "rsid", None)
        gt = getattr(uv, "normalized_genotype", None)
        st = getattr(uv, "call_status", None)
        if rs and gt and st == "called" and str(rs).lower().startswith("rs"):
            called[str(rs).lower()] = str(gt).upper()
    return called


async def enrich_with_database_evidence(
    session,
    analysis: AnalysisResult,
    notes: Optional[list] = None,
) -> list[dict]:
    """Attach literature references and release provenance without changing clinical calls."""
    notes = list(notes or [])
    if session is None:
        return notes

    called_map = _safe_called_rsid_map(analysis)

    from app.services.canonical_pgx_loader import load_runtime_pgx_catalog
    from app.services.release_gate import PROVISIONAL_BANNER_TEXT, assert_release_usable

    runtime_catalog = await load_runtime_pgx_catalog(session)

    rel_meta = runtime_catalog.get("release")
    if rel_meta:
        gate_meta = assert_release_usable("pgx_analyze", rel_meta, require_validated=False)
        is_rel_validated = gate_meta["is_validated"]
        analysis.knowledge_provenance.update(
            {
                "release_id": rel_meta.get("id"),
                "release_code": rel_meta.get("release_code"),
                "source_authority": rel_meta.get("source_authority"),
                "guideline_version": rel_meta.get("cpic_version") or rel_meta.get("dpwg_version"),
                "guideline_effective_date": rel_meta.get("effective_date"),
                "pharmvar_version": rel_meta.get("pharmvar_version"),
                "clinical_validation_status": (
                    "VALIDATED" if is_rel_validated else "UNVALIDATED_PROVISIONAL_RULESET"
                ),
                "provisional": not is_rel_validated,
                "provisional_banner": None if is_rel_validated else PROVISIONAL_BANNER_TEXT,
                "requires_authoritative_release_metadata": not is_rel_validated,
                "canonical_drugs_loaded": runtime_catalog.get("canonical_drugs_count", 0),
                "assay_panel_variants_loaded": runtime_catalog.get("panel_variants_count", 0),
                "validated_db_rules_loaded": runtime_catalog.get("validated_rules_count", 0),
                "provisional_db_rules_loaded": runtime_catalog.get("provisional_rules_count", 0),
            }
        )

    try:
        from sqlalchemy import bindparam, text
    except ImportError:
        return notes

    if called_map:
        try:
            res_ann_rs = await session.execute(
                text(
                    "SELECT DISTINCT LOWER(TRIM(variation_name)) AS r FROM pgx_annotations "
                    "WHERE variation_name IS NOT NULL AND LOWER(TRIM(variation_name)) LIKE 'rs%'"
                )
            )
            db_ann_rs_rows = res_ann_rs.mappings().all()
            if isinstance(db_ann_rs_rows, list):
                db_ann_rs = {str(r.get("r") or "").lower() for r in db_ann_rs_rows}
                matched_ann_rs = sorted(db_ann_rs & set(called_map.keys()))
                existing_lit_keys = {
                    (h.rsid, (h.drug or "").lower(), h.pmid)
                    for h in (analysis.literature_hits or [])
                }
                for idx in range(0, len(matched_ann_rs), 500):
                    batch = matched_ann_rs[idx : idx + 500]
                    stmt_ann = text(
                        "SELECT LOWER(TRIM(variation_name)) AS rs, chemical_name, gene_symbols, "
                        "annotation_text, pmid FROM pgx_annotations "
                        "WHERE LOWER(TRIM(variation_name)) IN :rsids LIMIT 1500"
                    ).bindparams(bindparam("rsids", expanding=True))
                    ann_rows = (await session.execute(stmt_ann, {"rsids": batch})).mappings().all()
                    if not isinstance(ann_rows, list):
                        continue
                    for r in ann_rows:
                        rs = str(r.get("rs") or "").lower()
                        chem = str(r.get("chemical_name") or "").strip()
                        chem_k = chem.lower()
                        lit_k = (rs, chem_k, r.get("pmid"))
                        if lit_k not in existing_lit_keys and len(analysis.literature_hits) < 350:
                            existing_lit_keys.add(lit_k)
                            analysis.literature_hits.append(
                                LiteratureHit(
                                    rsid=rs,
                                    gene=r.get("gene_symbols"),
                                    drug=chem,
                                    annotation=r.get("annotation_text"),
                                    pmid=r.get("pmid"),
                                )
                            )
        except Exception as exc:
            logger.debug("pgx_annotations rsID intersection skipped: %s", exc)

    validate_analysis_consistency(analysis)
    return notes
