"""PGx reference data schema and database-backed lazy accessors.

All clinical reference tables (genes, SNPs, guideline rules, phenotype labels,
drug taxonomy, phenoconversion tables, HLA targets, class maps) are stored in
PostgreSQL and loaded on demand via pgx_db_reference — zero hardcoded clinical
tables live in this module.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from app.services.pgx_db_reference import (
    load_drug_class_map,
    load_drug_taxonomy,
    load_engine_guideline_rules,
    load_gene_metadata,
    load_hla_dependent_drugs,
    load_non_snv_hla_targets,
    load_phenoconversion_table,
    load_phenoconversion_text,
    load_phenotype_labels,
    load_snp_definitions,
)

RECOMMENDATION_TYPES = [
    "Lack of Efficacy",
    "Lack of Safety",
    "Increased Dose",
    "Reduced Dose",
    "Informative",
]

EVIDENCE_LEVELS = [
    "Actionable",
    "Level 1A",
    "Level 2A",
    "Level 3",
    "Informative",
]

FUNCTION_SCORE = {
    "no_function": 0.0,
    "decreased_function": 0.5,
    "normal_function": 1.0,
    "increased_function": 1.5,
}

FUNCTION_LABEL = {
    "no_function": "No Function",
    "decreased_function": "Decreased Function",
    "normal_function": "Normal Function",
    "increased_function": "Increased Function",
}

_METABOLIZER_LABELS = {
    0: "Poor Metabolizer",
    1: "Intermediate Metabolizer",
    2: "Normal Metabolizer",
    3: "Rapid Metabolizer",
    4: "Ultrarapid Metabolizer",
}

_FUNCTION_LABELS = {
    0: "Poor Function",
    1: "Decreased Function",
    2: "Normal Function",
    3: "Increased Function",
    4: "Increased Function",
}


@dataclass(frozen=True)
class SnpDefinition:
    rsid: str
    gene: str
    star_allele: str
    hgvs: str
    chrom: str
    ref_allele: str
    alt_allele: str
    alt_function: str
    ref_function: str = "normal_function"
    ref_star: str = "*1"
    grch37_pos: Optional[int] = None
    grch38_pos: Optional[int] = None
    notes: str = ""
    strand: str = "coding"
    genome_builds: tuple = ("GRCh37", "GRCh38")
    effect_allele: str = ""
    reference_is_effect_allele: tuple = (("GRCh37", False), ("GRCh38", False))
    dosage_counted_allele: str = "alt"
    activity_value: Optional[float] = None

    def __post_init__(self):
        if not self.effect_allele:
            eff = self.ref_allele if self.ref_function != "normal_function" else self.alt_allele
            object.__setattr__(self, "effect_allele", eff)

    @property
    def effective_activity_value(self) -> float:
        if self.activity_value is not None:
            return float(self.activity_value)
        return float(FUNCTION_SCORE.get(self.alt_function, 1.0))

    @property
    def reference_is_effect_by_build(self) -> dict[str, bool]:
        return dict(self.reference_is_effect_allele)

    @property
    def orientation_sensitive(self) -> bool:
        vals = set(self.reference_is_effect_by_build.values())
        return True in vals

    def alleles_for_build(self, build: Optional[str]) -> tuple[str, str]:
        b = str(build or "").strip().upper()
        if "38" in b and self.reference_is_effect_by_build.get("GRCh37") and not self.reference_is_effect_by_build.get("GRCh38"):
            return self.alt_allele, self.ref_allele
        return self.ref_allele, self.alt_allele


@dataclass(frozen=True)
class GeneMeta:
    gene: str
    display_name: str
    phenotype_system: str
    default_star: str
    chrom: str
    drugs: tuple


try:
    from app.services.pgx_severity_config import (
        derive_rule_severity,
        infer_classification_for_migration,
        map_legacy_recommendation_type_to_key,
        normalize_fda_label_flag,
        parse_source_authority_and_version,
        tier_list_to_normalized_phenotypes,
    )
except ModuleNotFoundError:
    from backend.app.services.pgx_severity_config import (
        derive_rule_severity,
        infer_classification_for_migration,
        map_legacy_recommendation_type_to_key,
        normalize_fda_label_flag,
        parse_source_authority_and_version,
        tier_list_to_normalized_phenotypes,
    )


@dataclass(frozen=True)
class DrugRecommendation:
    gene: str
    tiers: tuple
    drug: str
    evidence_level: str
    recommendation_type: str
    summary: str
    source: str = "CPIC"
    requires_variant: Optional[bool] = None
    normalized_phenotypes: tuple = ()
    recommendation_key: str = ""
    classification: str = ""
    source_authority: str = ""
    source_version: str = ""
    fda_label_flag: str = ""
    valid_from_partial: bool = False
    approval_status: str = "draft"
    severity: str = ""
    source_passage: str = ""
    activity_scores: tuple = ()

    def __post_init__(self):
        rec_key = self.recommendation_key or map_legacy_recommendation_type_to_key(self.recommendation_type)
        object.__setattr__(self, "recommendation_key", rec_key)
        if not self.normalized_phenotypes:
            object.__setattr__(self, "normalized_phenotypes", tuple(tier_list_to_normalized_phenotypes(self.gene, self.tiers)))
        auth, ver = parse_source_authority_and_version(self.source)
        if not self.source_authority:
            object.__setattr__(self, "source_authority", auth)
        if not self.source_version:
            object.__setattr__(self, "source_version", ver)
        flag = self.fda_label_flag or normalize_fda_label_flag(
            fda_label=("fda" in str(self.source or "").lower()),
            source=self.source,
            drug_name=self.drug,
            action_text=self.summary,
        )
        object.__setattr__(self, "fda_label_flag", flag)
        cls = self.classification or infer_classification_for_migration(
            recommendation_key=rec_key,
            fda_label_flag=flag,
            drug_name=self.drug,
            action_text=self.summary,
        )
        object.__setattr__(self, "classification", cls)
        if not self.severity:
            object.__setattr__(
                self,
                "severity",
                derive_rule_severity(
                    recommendation_key=rec_key,
                    classification=cls,
                    fda_label_flag=flag,
                    drug_name=self.drug,
                ),
            )
        if self.requires_variant is None:
            default_req = False if (rec_key == "STANDARD" or self.gene == "CYP3A5") else True
            object.__setattr__(self, "requires_variant", default_req)
        if not self.source_passage:
            object.__setattr__(self, "source_passage", self.summary)


def _build_gene_meta() -> dict[str, GeneMeta]:
    return {
        r["gene"]: GeneMeta(
            gene=r["gene"],
            display_name=r["display_name"],
            phenotype_system=r["phenotype_system"],
            default_star=r["default_star"],
            chrom=r["chrom"],
            drugs=tuple(r["drugs"] or []),
        )
        for r in load_gene_metadata()
    }


def _build_snps() -> list[SnpDefinition]:
    out = []
    for r in load_snp_definitions():
        ref_eff = tuple((str(b), bool(v)) for b, v in (r["reference_is_effect_allele"] or []))
        out.append(
            SnpDefinition(
                rsid=str(r["rsid"]).lower(),
                gene=r["gene"],
                star_allele=r["star_allele"],
                hgvs=r["hgvs"],
                chrom=r["chrom"],
                ref_allele=r["ref_allele"],
                alt_allele=r["alt_allele"],
                alt_function=r["alt_function"],
                ref_function=r.get("ref_function") or "normal_function",
                ref_star=r.get("ref_star") or "*1",
                grch37_pos=r.get("grch37_pos"),
                grch38_pos=r.get("grch38_pos"),
                notes=r.get("notes") or "",
                strand=r.get("strand") or "coding",
                genome_builds=tuple(r.get("genome_builds") or ("GRCh37", "GRCh38")),
                effect_allele=r.get("effect_allele") or "",
                reference_is_effect_allele=ref_eff or (("GRCh37", False), ("GRCh38", False)),
                dosage_counted_allele=r.get("dosage_counted_allele") or "alt",
                activity_value=r.get("activity_value"),
            )
        )
    return out


def _build_snp_panel() -> dict[str, SnpDefinition]:
    return {s.rsid.lower(): s for s in _build_snps()}


def _build_position_index() -> dict[tuple[str, str, int], str]:
    idx: dict[tuple[str, str, int], str] = {}
    for s in _build_snps():
        if s.grch37_pos is not None:
            idx[("37", str(s.chrom).upper(), int(s.grch37_pos))] = s.rsid.lower()
        if s.grch38_pos is not None:
            idx[("38", str(s.chrom).upper(), int(s.grch38_pos))] = s.rsid.lower()
    return idx


def _build_guideline_rules() -> list[DrugRecommendation]:
    out = []
    for r in load_engine_guideline_rules():
        out.append(
            DrugRecommendation(
                gene=r["gene"],
                tiers=tuple(int(t) for t in (r.get("tiers") or [])),
                drug=r["drug"],
                evidence_level=r["evidence_level"],
                recommendation_type=r["recommendation_type"],
                summary=r["summary"],
                source=r.get("source") or "CPIC",
                requires_variant=r.get("requires_variant"),
                normalized_phenotypes=tuple(r.get("normalized_phenotypes") or ()),
                recommendation_key=r.get("recommendation_key") or "",
                classification=r.get("classification") or "",
                source_authority=r.get("source_authority") or "",
                source_version=r.get("source_version") or "",
                fda_label_flag=r.get("fda_label_flag") or "",
                valid_from_partial=bool(r.get("valid_from_partial", False)),
                approval_status=r.get("approval_status") or "draft",
                severity=r.get("severity") or "",
                source_passage=r.get("source_passage") or "",
                activity_scores=tuple(r.get("activity_scores") or ()),
            )
        )
    return out


def snps_for_gene(gene: str) -> list[SnpDefinition]:
    return [s for s in _build_snps() if s.gene == gene]


def phenotype_label(gene: str, tier: int) -> str:
    system = _build_gene_meta()[gene].phenotype_system
    if system == "function":
        return _FUNCTION_LABELS[tier]
    return _METABOLIZER_LABELS[tier]


def phenotype_tier_from_snapshot(
    gene: str,
    *,
    activity_score: Optional[float] = None,
    fn_pair: Optional[tuple[str, str]] = None,
) -> Optional[int]:
    try:
        from app.services.pgx_cpic_snapshot import lookup_gene_tier_from_snapshot
    except ModuleNotFoundError:
        from backend.app.services.pgx_cpic_snapshot import lookup_gene_tier_from_snapshot

    hit = lookup_gene_tier_from_snapshot(gene, activity_score=activity_score, fn_pair=fn_pair)
    return hit[0] if hit is not None else None


def normalize_drug_class_label(raw_class: Optional[str]) -> str:
    cleaned = " ".join(str(raw_class or "").strip().split())
    if not cleaned:
        return "Other"
    mapped = load_drug_class_map().get(cleaned.lower())
    return mapped or cleaned


def __getattr__(name: str):
    if name == "GENE_META":
        return _build_gene_meta()
    if name == "_SNPS":
        return _build_snps()
    if name == "SNP_PANEL":
        return _build_snp_panel()
    if name == "CORE_PANEL_RSIDS":
        return frozenset(_build_snp_panel().keys())
    if name == "POSITION_INDEX":
        return _build_position_index()
    if name == "GUIDELINE_RULES":
        return _build_guideline_rules()
    if name == "NAT2_LABELS":
        return load_phenotype_labels().get("NAT2", {})
    if name == "VKORC1_LABELS":
        return load_phenotype_labels().get("VKORC1", {})
    if name == "CYP3A5_LABELS":
        return load_phenotype_labels().get("CYP3A5", {})
    if name == "DRUG_TAXONOMY":
        return load_drug_taxonomy()
    if name == "PHENOCONVERSION_TABLE":
        return load_phenoconversion_table()
    if name == "PHENOCONVERSION_EFFECT_TEXT":
        return load_phenoconversion_text()
    if name == "NON_SNV_HLA_TARGETS":
        return load_non_snv_hla_targets()
    if name == "HLA_DEPENDENT_DRUGS":
        return load_hla_dependent_drugs()
    if name == "DRUG_CLASS_CONTROLLED_MAP":
        return load_drug_class_map()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
