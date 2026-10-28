"""
Orchestrates the PGx star-allele engine:
  parsed genome file -> per-gene diplotype/phenotype/activity score
                      -> CPIC/DPWG-style summary recommendation grid
                      -> (optional) supplementary literature cross-reference

See app.services.pgx_reference_data for the underlying lookup data and a
full explanation of the scoring/phenotype methodology and its limitations.
"""

import logging
from dataclasses import dataclass, field
from typing import Optional

from app.services.pgx_parser_service import ParseResult
from app.services.pgx_reference_data import (
    EVIDENCE_LEVELS,
    RECOMMENDATION_TYPES,
    GENE_META,
    GUIDELINE_RULES,
    FUNCTION_SCORE,
    SNP_PANEL,
    NAT2_LABELS,
    VKORC1_LABELS,
    CYP3A5_LABELS,
    PHENOCONVERSION_TABLE,
    PHENOCONVERSION_EFFECT_TEXT,
    DRUG_TAXONOMY,
    snps_for_gene,
    tier_from_score,
    phenotype_label,
)

logger = logging.getLogger(__name__)


@dataclass
class DetectedVariant:
    rsid: str
    star_allele: str
    hgvs: str
    zygosity: str            # "heterozygous" | "homozygous"
    function: str            # e.g. "No Function"
    genotype_observed: str


@dataclass
class GeneResult:
    gene: str
    display_name: str
    phenotype_system: str
    diplotype: str
    phenotype: str
    activity_score: Optional[float]
    tier: int
    detected_variants: list = field(default_factory=list)   # list[DetectedVariant]
    extra_findings: list = field(default_factory=list)      # list[DetectedVariant], not used in primary call
    drugs: tuple = ()
    note: Optional[str] = None
    data_available: bool = True   # False = none of this gene's panel SNPs were present in the file at all
                                   # (as opposed to being present and confirmed reference/normal)
    tested_alleles: tuple = ()    # every star allele this tool's panel screens for on this gene, so a
                                   # "*1/*1" result can be shown as "tested for *2,*3,...,none found" rather
                                   # than implying exhaustive/guaranteed-normal certainty


@dataclass
class PhenoconversionAlert:
    gene: str
    medication: str
    effect: str          # "strong_inhibitor" | "moderate_inhibitor" | "inducer"
    genetic_phenotype: str
    note: str


@dataclass
class RecommendationRow:
    specialty: str
    drug_class: str
    medicine: str
    recommendation: str   # "[ STANDARD ]" | "[ LACK OF EFFICACY ]" | "[ TOXICITY ]" | "[ REDUCED ]" | "[ INCREASED ]"
    evidence: str          # one of EVIDENCE_LEVELS
    severity: str = "Minimal"
    tier: str = "Preferred"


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
    gene_results: list          # list[GeneResult]
    summary_grid: dict          # {evidence_level: {recommendation_type: [drug, ...]}}
    literature_hits: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    phenoconversion_alerts: list = field(default_factory=list)   # list[PhenoconversionAlert]
    pediatric_notice: Optional[str] = None
    full_recommendation_table: list = field(default_factory=list)   # list[RecommendationRow]


# ---------------------------------------------------------------------------
# Zygosity classification
# ---------------------------------------------------------------------------

def _classify_zygosity(snp, genotype: str) -> Optional[str]:
    """Returns 'ref_hom' | 'het' | 'alt_hom' | None (indeterminate/indel/no-call)."""
    if not genotype or len(genotype) != 2:
        return None
    ref, alt = snp.ref_allele, snp.alt_allele
    if ref in ("-", "I", "D") or alt in ("-", "I", "D"):
        # Indel-style markers (e.g. rs5030655, rs9332131) aren't reliably
        # represented as simple 2-letter genotypes across raw file exports;
        # we don't guess here to avoid a false call.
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


def _detected_variant(snp, zygosity: str, genotype: str) -> DetectedVariant:
    function_key = snp.alt_function if zygosity in ("het", "alt_hom") else snp.ref_function
    return DetectedVariant(
        rsid=snp.rsid, star_allele=snp.star_allele, hgvs=snp.hgvs,
        zygosity="homozygous" if zygosity == "alt_hom" else "heterozygous",
        function=function_key.replace("_", " ").title(),
        genotype_observed=genotype,
    )


# ---------------------------------------------------------------------------
# Generic diplotype caller (used by 8 of the 11 genes)
# ---------------------------------------------------------------------------

def _call_generic(gene: str, matched: dict) -> GeneResult:
    meta = GENE_META[gene]
    findings = []  # list[(snp, zygosity)]
    any_call = False
    for snp in snps_for_gene(gene):
        mv = matched.get(snp.rsid.lower())
        if not mv or not mv.genotype:
            continue
        any_call = True
        zyg = _classify_zygosity(snp, mv.genotype)
        if zyg in (None, "ref_hom"):
            continue
        findings.append((snp, zyg, mv.genotype))

    # Most clinically severe (lowest function score) first, so the two
    # diplotype "slots" are filled with the most significant findings when
    # more than two variants are present (unphased-data limitation).
    findings.sort(key=lambda item: FUNCTION_SCORE[item[0].alt_function])

    slots = [None, None]
    extra = []
    for snp, zyg, genotype in findings:
        if zyg == "alt_hom":
            if slots[0] is None and slots[1] is None:
                slots[0] = (snp, zyg, genotype)
                slots[1] = (snp, zyg, genotype)
            else:
                extra.append((snp, zyg, genotype))
            continue
        if slots[0] is None:
            slots[0] = (snp, zyg, genotype)
        elif slots[1] is None:
            slots[1] = (snp, zyg, genotype)
        else:
            extra.append((snp, zyg, genotype))

    ref_score = FUNCTION_SCORE["normal_function"]
    star0 = slots[0][0].star_allele if slots[0] else meta.default_star
    star1 = slots[1][0].star_allele if slots[1] else meta.default_star
    score0 = FUNCTION_SCORE[slots[0][0].alt_function] if slots[0] else ref_score
    score1 = FUNCTION_SCORE[slots[1][0].alt_function] if slots[1] else ref_score

    total = score0 + score1
    tier = tier_from_score(total)

    detected = []
    seen_slot_ids = set()
    for slot in (slots[0], slots[1]):
        if slot:
            s, z, g = slot
            slot_id = (s.rsid, z, g)
            if slot_id in seen_slot_ids:
                continue
            seen_slot_ids.add(slot_id)
            detected.append(_detected_variant(s, z, g))
    extra_dv = [_detected_variant(s, z, g) for s, z, g in extra]

    return GeneResult(
        gene=gene, display_name=meta.display_name, phenotype_system=meta.phenotype_system,
        diplotype=f"{star0}/{star1}", phenotype=phenotype_label(gene, tier),
        activity_score=total, tier=tier, detected_variants=detected,
        extra_findings=extra_dv, drugs=meta.drugs, data_available=any_call,
    )


# ---------------------------------------------------------------------------
# Special-cased genes
# ---------------------------------------------------------------------------

def _call_vkorc1(matched: dict) -> GeneResult:
    meta = GENE_META["VKORC1"]
    snp = SNP_PANEL["rs9923231"]
    mv = matched.get("rs9923231")
    if not mv or not mv.genotype:
        return GeneResult(
            gene="VKORC1", display_name=meta.display_name, phenotype_system="sensitivity",
            diplotype="GG", phenotype=VKORC1_LABELS["GG"], activity_score=2.0, tier=2,
            drugs=meta.drugs, data_available=False,
            note="No call for rs9923231; reference genotype (GG) assumed per spec's "
                 "'missing SNP = reference' rule.",
        )
    g = "".join(sorted(mv.genotype))
    label = VKORC1_LABELS.get(g)
    if not label:
        return GeneResult(
            gene="VKORC1", display_name=meta.display_name, phenotype_system="sensitivity",
            diplotype=g, phenotype="Indeterminate", activity_score=None, tier=2, drugs=meta.drugs,
            note=f"Unexpected genotype '{g}' for rs9923231 (expected GG/AG/AA).",
        )
    tier = {"GG": 2, "AG": 1, "AA": 0}[g]
    score = {"GG": 2.0, "AG": 1.5, "AA": 1.0}[g]
    zyg = "homozygous" if g in ("GG", "AA") else "heterozygous"
    detected = []
    if g != "GG":
        detected.append(DetectedVariant(
            rsid="rs9923231", star_allele="A", hgvs=snp.hgvs, zygosity=zyg,
            function="Increased Sensitivity", genotype_observed=mv.genotype,
        ))
    return GeneResult(
        gene="VKORC1", display_name=meta.display_name, phenotype_system="sensitivity",
        diplotype=g, phenotype=label, activity_score=score, tier=tier,
        detected_variants=detected, drugs=meta.drugs,
    )


def _call_cyp3a5(matched: dict) -> GeneResult:
    """T=*1 (functional), C=*3 (non-functional) - true independent of genome
    build once we're working with literal genotype letters. See the
    reference-allele-reversal note in pgx_reference_data.py."""
    meta = GENE_META["CYP3A5"]
    snp = SNP_PANEL["rs776746"]
    mv = matched.get("rs776746")
    if not mv or not mv.genotype:
        return GeneResult(
            gene="CYP3A5", display_name=meta.display_name, phenotype_system="expresser",
            diplotype="*1/*1", phenotype=CYP3A5_LABELS[2], activity_score=2.0, tier=2,
            drugs=meta.drugs, data_available=False,
            note="No call for rs776746; reference/normal-function assumed per spec's "
                 "'missing SNP = reference' rule.",
        )
    g = "".join(sorted(mv.genotype))
    functional_count = g.count("T")
    nonfunctional_count = g.count("C")
    if functional_count + nonfunctional_count != 2:
        return GeneResult(
            gene="CYP3A5", display_name=meta.display_name, phenotype_system="expresser",
            diplotype=g, phenotype="Indeterminate", activity_score=None, tier=2, drugs=meta.drugs,
            note=f"Unexpected genotype '{g}' for rs776746 (expected combination of T/C).",
        )
    star0, star1 = ("*1", "*1") if g == "TT" else ("*3", "*3") if g == "CC" else ("*1", "*3")
    tier = 2 if g == "TT" else 0 if g == "CC" else 1
    detected = []
    if g != "TT":
        detected.append(DetectedVariant(
            rsid="rs776746", star_allele="*3", hgvs=snp.hgvs,
            zygosity="homozygous" if g == "CC" else "heterozygous",
            function="No Function", genotype_observed=mv.genotype,
        ))
    return GeneResult(
        gene="CYP3A5", display_name=meta.display_name, phenotype_system="expresser",
        diplotype=f"{star0}/{star1}", phenotype=CYP3A5_LABELS[tier], activity_score=float(tier),
        tier=tier, detected_variants=detected, drugs=meta.drugs,
    )


def _call_nat2(matched: dict) -> GeneResult:
    meta = GENE_META["NAT2"]
    slow_snps = [s for s in snps_for_gene("NAT2") if s.alt_function == "decreased_function"]
    slots = []
    detected = []
    any_call = False
    for snp in slow_snps:
        mv = matched.get(snp.rsid.lower())
        if not mv or not mv.genotype:
            continue
        any_call = True
        zyg = _classify_zygosity(snp, mv.genotype)
        if zyg == "het":
            slots.append(snp.star_allele)
            detected.append(_detected_variant(snp, zyg, mv.genotype))
        elif zyg == "alt_hom":
            slots.append(snp.star_allele)
            slots.append(snp.star_allele)
            detected.append(_detected_variant(snp, zyg, mv.genotype))
    extra = slots[2:]
    slots = slots[:2]
    while len(slots) < 2:
        slots.append(meta.default_star)
    slow_count = sum(1 for s in slots if s != meta.default_star)
    tier = {0: 2, 1: 1, 2: 0}[slow_count]
    return GeneResult(
        gene="NAT2", display_name=meta.display_name, phenotype_system="acetylator",
        diplotype="/".join(slots), phenotype=NAT2_LABELS[tier], activity_score=float(2 - slow_count),
        tier=tier, detected_variants=detected, drugs=meta.drugs, data_available=any_call,
        note=(f"{len(extra)} additional slow-allele marker(s) detected beyond the two reported "
              f"(NAT2 has 2 gene copies; raw genotyping cannot phase more than two)." if extra else None),
    )


_SPECIAL_CALLERS = {
    "VKORC1": _call_vkorc1,
    "CYP3A5": _call_cyp3a5,
    "NAT2": _call_nat2,
}


def call_gene(gene: str, matched: dict) -> GeneResult:
    caller = _SPECIAL_CALLERS.get(gene, None)
    result = caller(matched) if caller else _call_generic(gene, matched)
    # Distinct, ordered list of every star allele this tool's panel screens for on this
    # gene (e.g. "*2, *3, *4, ..."), independent of which caller produced the result -
    # computed once here so a "*1/*1" (or NAT2's "*4/*4") result can be shown alongside
    # exactly what was checked, not just the outcome.
    seen = []
    for snp in snps_for_gene(gene):
        if snp.star_allele not in seen:
            seen.append(snp.star_allele)
    result.tested_alleles = tuple(seen)
    return result


# ---------------------------------------------------------------------------
# Warfarin / acenocoumarol: combined CYP2C9 + VKORC1 rule (per spec's own
# note: "Drugs: Warfarin, Acenocoumarol (combined with CYP2C9)")
# ---------------------------------------------------------------------------

def _warfarin_rules(gene_results: dict):
    cyp2c9 = gene_results.get("CYP2C9")
    vkorc1 = gene_results.get("VKORC1")
    if not cyp2c9 or not vkorc1:
        return []
    # Both genes must have been genuinely observed in the file - not merely
    # defaulted - before combining them into a joint recommendation. Without
    # this, two independently-defaulted genes can coincidentally land on
    # tiers that look like a real "low sensitivity" finding.
    if not cyp2c9.data_available or not vkorc1.data_available:
        return []
    high_sensitivity = vkorc1.tier == 0 or cyp2c9.tier == 0
    low_sensitivity = vkorc1.tier == 2 and cyp2c9.tier == 2
    out = []
    for drug in ("Warfarin", "Acenocoumarol"):
        if high_sensitivity:
            out.append((drug, "Actionable", "Reduced Dose",
                        "Combined CYP2C9 and VKORC1 status indicates increased sensitivity; a lower starting "
                        "dose with INR-guided titration is recommended (CPIC warfarin dosing guideline)."))
        elif low_sensitivity:
            out.append((drug, "Actionable", "Increased Dose",
                        "Combined CYP2C9 (normal) and VKORC1 (GG) status is associated with needing a "
                        "higher-than-average starting dose to reach therapeutic INR (CPIC warfarin dosing guideline)."))
    return out


# ---------------------------------------------------------------------------
# Summary grid assembly
# ---------------------------------------------------------------------------

def build_summary_grid(gene_results: dict) -> dict:
    grid = {lvl: {rt: [] for rt in RECOMMENDATION_TYPES} for lvl in EVIDENCE_LEVELS}
    seen = set()

    def add(drug, level, rec_type):
        key = (level, rec_type, drug)
        if key in seen:
            return
        seen.add(key)
        grid[level][rec_type].append(drug)

    for rule in GUIDELINE_RULES:
        gr = gene_results.get(rule.gene)
        if not gr or not gr.data_available or gr.tier is None or gr.tier not in rule.tiers:
            continue
        if rule.requires_variant and not gr.detected_variants:
            continue
        add(rule.drug, rule.evidence_level, rule.recommendation_type)

    for drug, level, rec_type, _summary in _warfarin_rules(gene_results):
        add(drug, level, rec_type)

    for lvl in grid:
        for rt in grid[lvl]:
            grid[lvl][rt].sort()
    return grid


# Priority order used when more than one recommendation_type fires for the
# same drug at the same tier (e.g. a rule for "Lack of Safety" and another
# for "Reduced Dose" both matching) -- picks the single most clinically
# decision-critical one to show in the one-word "Therapeutic Recommendation"
# column, matching how a comprehensive PGx panel report typically renders
# a single dominant classification per drug.
_RECOMMENDATION_PRIORITY = ["Lack of Safety", "Reduced Dose", "Increased Dose", "Lack of Efficacy"]
_RECOMMENDATION_TO_THERAPEUTIC = {
    "Lack of Safety": "Toxicity",
    "Reduced Dose": "Reduced",
    "Increased Dose": "Increased",
    "Lack of Efficacy": "Lack of efficacy",
}


def build_full_recommendation_table(gene_results: dict) -> list:
    """Every drug in the comprehensive 189-medicine PGx panel (plus all GENE_META drugs),
    organized by Specialty > Class > Medicine > Therapeutic Recommendation > Evidence.
    """
    from app.services.pgx_189_panel import PANEL_189_MEDICINES

    def evidence_rank(level):
        return EVIDENCE_LEVELS.index(level) if level in EVIDENCE_LEVELS else len(EVIDENCE_LEVELS)

    # Canonical drug casing from GENE_META
    canonical_names = {d.lower(): d for g in GENE_META.values() for d in g.drugs}

    # Normalize guideline rules for fast case-insensitive lookup
    rules_by_drug: dict = {}
    for r in GUIDELINE_RULES:
        rules_by_drug.setdefault(r.drug.lower(), []).append(r)

    rows = []
    seen_meds = set()

    # 1. Process 189 panel medicines
    for med_name, specialty, drug_class, primary_gene in PANEL_189_MEDICINES:
        m_lower = med_name.lower()
        seen_meds.add(m_lower)
        canonical_med = canonical_names.get(m_lower, med_name)
        rules_for_drug = rules_by_drug.get(m_lower, [])

        matched_types = set()
        matched_evidence = []

        # Check guideline rules
        for rule in rules_for_drug:
            gr = gene_results.get(rule.gene)
            if not gr or not gr.data_available or gr.tier is None:
                continue
            if gr.tier in rule.tiers:
                if not (rule.requires_variant and not gr.detected_variants):
                    matched_types.add(rule.recommendation_type)
                    matched_evidence.append(rule.evidence_level)

        # Warfarin / Acenocoumarol special handling
        if m_lower in ("warfarin", "acenocoumarol"):
            for d, level, rec_type, _summary in _warfarin_rules(gene_results):
                if d.lower() == m_lower:
                    matched_types.add(rec_type)
                    matched_evidence.append(level)

        if matched_types:
            chosen_type = next((t for t in _RECOMMENDATION_PRIORITY if t in matched_types), None)
            rec_text = _RECOMMENDATION_TO_THERAPEUTIC.get(chosen_type, "Standard")
            evidence = min(matched_evidence, key=evidence_rank) if matched_evidence else "Actionable"
        else:
            rec_text = "Standard"
            if m_lower in ("warfarin", "acenocoumarol"):
                evidence = "Actionable"
            else:
                evidence = min((r.evidence_level for r in rules_for_drug), key=evidence_rank) if rules_for_drug else "Informative"

        if rec_text in ("Toxicity", "Lack of efficacy"):
            severity = "Major"
            tier = "Excluded"
        elif rec_text in ("Reduced", "Increased"):
            severity = "Moderate"
            tier = "Other (dose adjustment)"
        else:
            severity = "Minimal"
            tier = "Preferred"

        rows.append(RecommendationRow(
            specialty=specialty,
            drug_class=drug_class,
            medicine=canonical_med,
            recommendation=rec_text,
            evidence=evidence,
            severity=severity,
            tier=tier,
        ))

    rows.sort(key=lambda r: (r.specialty, r.drug_class, r.medicine))
    return rows


def gene_recommendation_notes(gene_results: dict) -> list:
    """Flat list of the clinical rationale sentences behind the grid, for
    display under the gene-by-gene section."""
    notes = []
    for rule in GUIDELINE_RULES:
        gr = gene_results.get(rule.gene)
        if not gr or not gr.data_available or gr.tier is None or gr.tier not in rule.tiers:
            continue
        if rule.requires_variant and not gr.detected_variants:
            continue
        notes.append({
            "gene": rule.gene, "drug": rule.drug, "evidence_level": rule.evidence_level,
            "recommendation_type": rule.recommendation_type, "summary": rule.summary,
            "source": rule.source,
        })
    for drug, level, rec_type, summary in _warfarin_rules(gene_results):
        notes.append({
            "gene": "CYP2C9 + VKORC1", "drug": drug, "evidence_level": level,
            "recommendation_type": rec_type, "summary": summary, "source": "CPIC",
        })
    return notes


# ---------------------------------------------------------------------------
# Phenoconversion detection
#
# Cross-references the patient's self-reported current medications against
# PHENOCONVERSION_TABLE (see pgx_reference_data.py). Matching is a simple
# case-insensitive substring match on generic drug name - it will not catch
# brand names (e.g. "Prozac" won't match "fluoxetine"), which is a known,
# deliberate limitation kept simple and transparent rather than attempting
# an incomplete brand/generic mapping.
#
# Alerts are suppressed where they wouldn't add information: an inhibitor
# alert when the genetic result is already Poor Metabolizer (already at the
# floor), or an inducer alert when it's already Ultrarapid (already at the
# ceiling).
# ---------------------------------------------------------------------------

def detect_phenoconversion(current_medications, gene_results: dict) -> list:
    if not current_medications:
        return []
    meds = [m.strip() for m in current_medications if m and m.strip()]
    if not meds:
        return []

    alerts = []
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
                if effect in ("strong_inhibitor", "moderate_inhibitor") and gr.tier == 0:
                    continue  # already Poor Metabolizer - an inhibitor adds no new information
                if effect == "inducer" and gr.tier == 4:
                    continue  # already Ultrarapid - an inducer adds no new information
                alerts.append(PhenoconversionAlert(
                    gene=gene, medication=med, effect=effect, genetic_phenotype=gr.phenotype,
                    note=f"{med} is {PHENOCONVERSION_EFFECT_TEXT[effect]}. Genetic result: {gr.phenotype}.",
                ))
    return alerts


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
        "This patient is documented as under 18. CPIC and DPWG dosing guidance is derived primarily from "
        "adult pharmacokinetic studies; pediatric enzyme ontogeny (age-related changes in CYP/UGT/NAT "
        "expression, especially in neonates and infants) can meaningfully alter drug clearance. Verify any "
        "dosing recommendation above against a pediatric-specific reference before acting on it."
    )


# ---------------------------------------------------------------------------
# Top-level entry point (pure function, no DB access)
# ---------------------------------------------------------------------------

def analyze(parse_result: ParseResult, current_medications=None, patient_age=None) -> AnalysisResult:
    matched = {mv.rsid: mv for mv in parse_result.matched_variants}

    gene_results = {}
    for gene in GENE_META:
        gene_results[gene] = call_gene(gene, matched)

    summary_grid = build_summary_grid(gene_results)

    warnings = list(parse_result.warnings)
    if parse_result.cnv_rows_skipped:
        warnings.append(
            f"{parse_result.cnv_rows_skipped} copy-number-variation (CNV) probe row(s) were present in the "
            f"file and skipped; this tool calls star alleles from single-nucleotide genotypes only."
        )
    genes_without_data = [g.gene for g in gene_results.values() if not g.data_available]
    if genes_without_data:
        warnings.append(
            f"No panel variants were found in the file for: {', '.join(genes_without_data)}. These genes are "
            f"shown with an assumed reference (*1/*1-equivalent) diplotype per the spec's default rule, and "
            f"are excluded from the summary recommendation table since that would be a guess, not a finding."
        )

    return AnalysisResult(
        format_id=parse_result.format_id,
        format_label=parse_result.format_label,
        panel_size=len(SNP_PANEL),
        variants_detected=len(matched),
        gene_results=list(gene_results.values()),
        summary_grid=summary_grid,
        warnings=warnings,
        phenoconversion_alerts=detect_phenoconversion(current_medications, gene_results),
        pediatric_notice=_pediatric_notice(patient_age),
        full_recommendation_table=build_full_recommendation_table(gene_results),
    )



# ---------------------------------------------------------------------------
# Optional supplementary literature cross-reference against the existing
# pgx_annotations table (see app/models.py). This is intentionally kept
# separate from the curated summary grid above: raw literature-mined
# sentences don't reliably carry a clean "increased/reduced dose" direction,
# so misfiling them into the grid could misrepresent the evidence. They are
# shown instead as a distinct supplementary section in the report.
# ---------------------------------------------------------------------------

async def fetch_literature_hits(session, rsids) -> list:
    if not rsids:
        return []
    try:
        from sqlalchemy import select, or_
        from app.models import PgxAnnotation
    except ImportError:
        return []

    conditions = [PgxAnnotation.variation_name.ilike(f"%{rsid}%") for rsid in rsids]
    stmt = select(PgxAnnotation).where(or_(*conditions)).limit(100)
    try:
        result = await session.execute(stmt)
        rows = result.scalars().all()
    except Exception as exc:  # pragma: no cover - defensive; table may not exist / be empty in dev
        logger.warning("PGx literature cross-reference query failed: %s", exc)
        return []

    hits = []
    lower_rsids = {r.lower() for r in rsids}
    for row in rows:
        vname = (row.variation_name or "").lower()
        matched_rsid = next((r for r in lower_rsids if r in vname), None)
        hits.append(LiteratureHit(
            rsid=matched_rsid or "", gene=row.gene_symbols, drug=row.chemical_name,
            annotation=row.annotation_text, pmid=row.pmid,
        ))
    return hits
