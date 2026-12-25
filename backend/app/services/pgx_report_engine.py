"""Phase 2 deterministic, database-driven PGx report engine (pre-AI, pre-PDF).

Evaluates canonical variant calls against:
- Gene coverage & DB-driven allele enumeration (pgx_allele_caller)
- DB-driven gene_assay_limitations & HLA proxy consolidation policy
- Active-release master_pgx_rules under REPORT_RULE_MODE (approved_only | provisional)
- Phenoconversion & DDI rules when active medications are supplied
- Canonical drug & specialty mappings + annotation-level CPIC/ClinPGx evidence
- Deterministic payload hashing (content_sha256) and DB persistence
"""

from __future__ import annotations

import dataclasses
import datetime
import hashlib
import itertools
import json
import logging
import math
import os
import re
import threading
import uuid
from dataclasses import dataclass, field
from typing import Any, Iterable, Optional, Sequence

from sqlalchemy import text

from app.services.pgx_allele_caller import (
    AlleleDefinition,
    CanonicalVariantCall,
    GeneCallResult,
    MinCallableSet,
    PhenotypeRule,
    call_gene,
    is_assayable_allele,
    load_reference_catalog_sync,
    resolve_phenotype,
)
from app.services.pgx_coverage_service import (
    CoverageCatalog,
    compute_sample_coverage,
    load_coverage_catalog_sync,
)
from app.services.pgx_reason_codes import VALID_REASON_CODES, get_reason_text
from app.services.pgx_report_validator import validate_report_consistency
from app.services.universal_parser import SampleConversionResult

logger = logging.getLogger(__name__)

ENGINE_VERSION = "pgx-phase2-engine-v2.0"

RECOMMENDATION_KEY_TO_TIER: dict[str, str] = {
    "TOXICITY": "Toxicity",
    "LACK OF EFFICACY": "Inefficacy",
    "REDUCE": "Reduced Dose",
    "INCREASE": "Increased Dose",
    "STANDARD": "Standard",
    "INFORMATIONAL": "Standard",
}

ACTIONABLE_RECOMMENDATION_KEYS: frozenset[str] = frozenset(
    {"TOXICITY", "LACK OF EFFICACY", "REDUCE", "INCREASE"}
)

# Required medication-directory taxonomy: exactly 12 specialties, in display order.
# IDs are the canonical DB specialty ids after migration 050 (legacy ids retained
# where they already existed); names/sort order here are the display contract.
REQUIRED_SPECIALTIES: tuple[dict[str, Any], ...] = (
    {"specialty_id": "diabetes", "specialty_name": "Diabetes", "sort_order": 1},
    {"specialty_id": "cardiovascular", "specialty_name": "Cardiovascular", "sort_order": 2},
    {"specialty_id": "gastrointestinal", "specialty_name": "Gastroenterology", "sort_order": 3},
    {"specialty_id": "neurological", "specialty_name": "Neurology", "sort_order": 4},
    {"specialty_id": "psychiatry", "specialty_name": "Psychiatry", "sort_order": 5},
    {"specialty_id": "pain", "specialty_name": "Pain management", "sort_order": 6},
    {"specialty_id": "rheumatology", "specialty_name": "Rheumatology", "sort_order": 7},
    {"specialty_id": "immunosuppressant", "specialty_name": "Immunosuppressants", "sort_order": 8},
    {"specialty_id": "anti-cancer", "specialty_name": "Anti-cancer", "sort_order": 9},
    {"specialty_id": "infections", "specialty_name": "Anti-microbials", "sort_order": 10},
    {"specialty_id": "hematology", "specialty_name": "Hematological", "sort_order": 11},
    {"specialty_id": "respiratory", "specialty_name": "Respiratory", "sort_order": 12},
)
_REQUIRED_SPECIALTY_IDS: frozenset[str] = frozenset(s["specialty_id"] for s in REQUIRED_SPECIALTIES)
# Legacy DB specialty ids (pre-migration-050 seeds) mapped onto the required 12.
_LEGACY_SPECIALTY_ID_ALIASES: dict[str, str] = {
    "psychiatric": "psychiatry",
    "cardiology": "cardiovascular",
    "oncology": "anti-cancer",
    "infectious_disease": "infections",
    "nephrology": "cardiovascular",
}
# Fallback primary-specialty assignment (by drug class) for drugs whose only DB
# link is a non-required bucket (other/urology) — used only until/where the DB
# has not yet been migrated by 050. Migration 050 persists the curated links.
_DRUG_CLASS_SPECIALTY_FALLBACK: tuple[tuple[str, str], ...] = (
    ("anti-hiv", "infections"), ("anti-tuberculosis", "infections"),
    ("antimalarial", "infections"), ("anti-bacterial", "infections"),
    ("anti-fungal", "infections"), ("antiviral", "infections"),
    ("statin", "cardiovascular"), ("ace inhibitor", "cardiovascular"),
    ("beta blocker", "cardiovascular"), ("calcium channel", "cardiovascular"),
    ("anticoagulant", "cardiovascular"), ("antiplatelet", "cardiovascular"),
    ("antiarrhythmic", "cardiovascular"), ("angiotensin", "cardiovascular"),
    ("sulfonylurea", "diabetes"), ("meglitinide", "diabetes"), ("thiazolidine", "diabetes"),
    ("antidepressant", "psychiatry"), ("antipsychotic", "psychiatry"),
    ("anti-adhd", "psychiatry"), ("benzodiazepine", "psychiatry"), ("anti-addictive", "psychiatry"),
    ("opioid", "pain"), ("nsaid", "pain"),
    ("anticonvulsant", "neurological"), ("neurological", "neurological"),
    ("proton pump", "gastrointestinal"), ("prokinetic", "gastrointestinal"),
    ("dmard", "rheumatology"), ("anti-hyperuricemic", "rheumatology"), ("anti-gout", "rheumatology"),
    ("immunosuppressant", "immunosuppressant"),
    ("anti-cancer", "anti-cancer"),
)


def _primary_specialty_id(drug_name: str, drug_class: Optional[str], specialty_links: Sequence[dict[str, Any]]) -> Optional[str]:
    """Resolve exactly one primary required-specialty id for a drug (DB links first)."""
    mapped: list[str] = []
    for link in specialty_links or ():
        sid = str(link.get("specialty_id") or "")
        sid = _LEGACY_SPECIALTY_ID_ALIASES.get(sid, sid)
        if sid in _REQUIRED_SPECIALTY_IDS:
            mapped.append(sid)
    if mapped:
        order = {s["specialty_id"]: s["sort_order"] for s in REQUIRED_SPECIALTIES}
        return min(mapped, key=lambda s: order[s])
    dc = str(drug_class or "").lower()
    for token, sid in _DRUG_CLASS_SPECIALTY_FALLBACK:
        if token in dc:
            return sid
    # Last resort so every canonical drug lands in exactly one bucket
    # (directory total reconciles to drug_results; see validator Item 6).
    return "gastrointestinal"

_SEVERITY_ORDER: dict[str, int] = {
    "critical": 0,
    "major": 1,
    "moderate": 2,
    "minor": 3,
    "minimal": 4,
}

_CLASSIFICATION_ORDER: dict[str, int] = {
    "contraindicated": 0,
    "avoid": 1,
    "strong_dose_change": 2,
    "strong": 2,
    "moderate_dose_change": 3,
    "moderate": 3,
    "consider": 4,
    "optional": 5,
    "standard": 6,
    "no recommendation": 7,
}

VALID_RULE_MODES: frozenset[str] = frozenset({"approved_only", "provisional"})

# In-memory cache of READ-ONLY reference catalogs keyed strictly by (release_id, rule_mode).
# Sample or report outputs are NEVER cached across runs.
_REF_CATALOG_LOCK = threading.Lock()
_REF_CATALOG_CACHE: dict[tuple[int, str], "Phase2ReferenceCatalog"] = {}


def clear_reference_catalog_cache() -> None:
    with _REF_CATALOG_LOCK:
        _REF_CATALOG_CACHE.clear()


@dataclass(frozen=True)
class AssayLimitationSpec:
    gene_symbol: str
    unassessed_alleles: tuple[str, ...]
    downgrade_normal: bool
    note: str
    source: str
    needs_pharmacologist_review: bool


@dataclass(frozen=True)
class PgxRuleEntry:
    rule_id: int
    gene_symbol: str
    drug_name: str
    canonical_drug_id: int
    allele_or_phenotype: str
    normalized_phenotypes: tuple[str, ...]
    condition_spec: Optional[dict[str, Any]]
    recommendation_key: str
    tier: str
    severity: Optional[str]
    classification: Optional[str]
    evidence_level: Optional[str]
    fda_label_flag: Optional[str]
    cpic_level: Optional[str]
    dpwg_level: Optional[str]
    source_authority: Optional[str]
    source_version: Optional[str]
    source_passage: Optional[str]
    action: Optional[str]
    rationale: Optional[str]
    approval_status: str
    population: Optional[str] = None
    population_group: str = "general"
    cpic_recommendation_id: Optional[int] = None
    cpic_guideline_id: Optional[int] = None
    cpic_guideline_version: Optional[int] = None
    cpic_guideline_url: Optional[str] = None
    cpic_classification: Optional[str] = None
    implications: dict[str, str] = field(default_factory=dict)
    needs_tier_review: bool = False
    monitoring: Optional[str] = None
    alternatives_json: tuple[dict[str, Any], ...] = ()
    patient_message_template: Optional[str] = None
    dose_directive: Optional[str] = None
    evidence_url: Optional[str] = None
    indication: Optional[str] = None
    reviewed_by: Optional[str] = None
    decision_ready: bool = True
    source_release_id: Optional[int] = None
    dev_release_status: Optional[str] = None
    proposed_action: Optional[str] = None
    ai_report_display_mode: Optional[str] = None
    clinician_text: Optional[str] = None
    reviewer_signoff: Optional[str] = None


@dataclass(frozen=True)
class CanonicalDrugEntry:
    drug_id: int
    canonical_name: str
    rxnorm_cui: Optional[str]
    atc_code: Optional[str]
    drug_class: Optional[str]
    is_combination: bool
    clinical_status: Optional[str]
    specialties: tuple[dict[str, Any], ...] = ()
    brand_names: Optional[str] = None
    indication: Optional[str] = None


@dataclass
class Phase2ReferenceCatalog:
    release_id: int
    release_code: str
    source_authority: Optional[str]
    cpic_version: Optional[str]
    dpwg_version: Optional[str]
    pharmvar_version: Optional[str]
    clinical_validation_status: str
    rule_mode: str
    clinpgx_content_enabled: bool
    licenses_by_source_key: dict[str, dict[str, Any]]
    coverage_catalog: CoverageCatalog
    alleles_by_gene: dict[str, list[AlleleDefinition]]
    phenotype_rules: list[PhenotypeRule]
    phenotype_aliases: dict[tuple[str, str], list[str]]  # (gene_lower, canonical_lower) -> [rule_pheno]
    assay_limitations: dict[str, AssayLimitationSpec]  # gene_lower -> spec
    active_rules: list[PgxRuleEntry]
    approved_rules_count: int
    withheld_rules: list[dict[str, Any]]  # (a) local rules with NULL classification or evidence_level
    cpic_draft_reachable: list[PgxRuleEntry]
    cpic_draft_awaiting_tier_total: int
    cpic_draft_awaiting_tier_reachable_count: int
    cpic_draft_awaiting_tier_unreachable_count: int
    canonical_drugs: list[CanonicalDrugEntry]
    excluded_canonical_drugs: list[dict[str, Any]]
    drug_alias_map: dict[str, int]  # normalized_name -> canonical_drug_id
    specialties_meta: list[dict[str, Any]]
    cpic_annotations_by_drug: dict[str, list[dict[str, Any]]]
    clinpgx_guidelines_by_drug: dict[str, list[dict[str, Any]]]
    clinpgx_labels_by_drug: dict[str, list[dict[str, Any]]]
    clinpgx_summaries_by_drug: dict[str, list[dict[str, Any]]]
    phenoconversion_rules: list[dict[str, Any]]
    phenoconversion_conflicts_null_release: list[dict[str, Any]]
    drug_interactions: list[dict[str, Any]]
    publications_pmids: list[str]
    references_structured: list[dict[str, Any]]
    unreachable_phenotypes_by_gene: dict[tuple[str, str], dict[str, Any]]
    reachable_phenotypes_by_gene: dict[str, set[str]]
    reachable_scores_by_gene: dict[str, set[float]]
    cpic_unassessed_counts_by_gene: dict[str, dict[str, Any]]
    gene_meta_by_symbol: dict[str, dict[str, Any]] = field(default_factory=dict)
    reference_citations_by_pmid: dict[str, dict[str, Any]] = field(default_factory=dict)
    normal_phenotype_policy: str = "explicit"
    normal_policy_from_column: bool = False
    lab_signature_config: Optional[dict[str, Any]] = None
    draft_awaiting_review_count: int = 0
    draft_awaiting_review_drug_ids: frozenset[int] = frozenset()
    draft_no_tier_drug_ids: frozenset[int] = frozenset()
    local_incomplete_drug_ids: frozenset[int] = frozenset()
    min_callable_sets: dict[str, MinCallableSet] = field(default_factory=dict)
    complementary_keys_policy: bool = False
    specificity_precedence_policy: bool = False
    definitions_complete_by_gene: dict[str, bool] = field(default_factory=dict)
    validated_by_name: Optional[str] = None
    validated_by_user_id: Optional[int] = None
    assay_requirements_by_drug: dict[str, dict[str, Any]] = field(default_factory=dict)
    kb_release_status: Optional[str] = None
    badge_taxonomy: list[dict[str, Any]] = field(default_factory=list)
    system_disclaimers_by_key: dict[str, str] = field(default_factory=dict)
    assay_panel_limitations: list[dict[str, Any]] = field(default_factory=list)


def _norm_token(value: Optional[str]) -> str:
    return " ".join(str(value or "").strip().casefold().split())


def _is_rule_priority_key(rule: PgxRuleEntry) -> tuple[int, int, int, int]:
    tier_rank = {"Toxicity": 0, "Inefficacy": 1, "Reduced Dose": 2, "Increased Dose": 3, "Standard": 4}.get(
        rule.tier, 5
    )
    sev_rank = _SEVERITY_ORDER.get((rule.severity or "").strip().lower(), 99)
    cls_rank = _CLASSIFICATION_ORDER.get((rule.classification or "").strip().lower(), 99)
    return (tier_rank, sev_rank, cls_rank, rule.rule_id)


def _resolve_source_key(source_authority: Optional[str], source_hint: Optional[str] = None) -> str:
    auth = str(source_authority or "").strip().lower()
    hint = str(source_hint or "").strip().lower()
    if auth:
        if "dpwg" in auth:
            return "dpwg_clinpgx"
        if "clinpgx" in auth:
            return "clinpgx"
        if "pharmgkb" in auth:
            return "pharmgkb"
        if "cpic" in auth:
            return "cpic"
        if "fda" in auth:
            return "fda_label"
        if "pharmvar" in auth:
            return "pharmvar"
        if "automated" in auth or "pgxmine" in auth:
            return "automated_annotations"
    if "dpwg" in hint:
        return "dpwg_clinpgx"
    if "clinpgx" in hint:
        return "clinpgx"
    if "pharmgkb" in hint:
        return "pharmgkb"
    if "cpic" in hint:
        return "cpic"
    return "local_internal"


def _is_clinpgx_derived_source(source_authority: Optional[str], source_url: Optional[str] = None, table_name: Optional[str] = None) -> bool:
    if table_name and str(table_name).startswith("clinpgx_"):
        return True
    skey = _resolve_source_key(source_authority, source_url)
    return skey in ("clinpgx", "dpwg_clinpgx", "pharmgkb")


def _license_meta(
    source_authority: Optional[str],
    licenses_by_key: dict[str, dict[str, Any]],
    *,
    source_hint: Optional[str] = None,
) -> dict[str, Any]:
    skey = _resolve_source_key(source_authority, source_hint)
    lic = licenses_by_key.get(skey) or licenses_by_key.get("local_internal") or {}
    return {
        "source_authority": str(source_authority or lic.get("source_authority") or "Local"),
        "license_id": int(lic["id"]) if lic.get("id") is not None else None,
        "source_key": skey,
        "license_name": lic.get("license_name", "License not stated"),
        "license_url": lic.get("license_url"),
    }


def _compute_phenotype_reachability(
    coverage_cat: CoverageCatalog,
    alleles_by_gene: dict[str, list[AlleleDefinition]],
    phenotype_rules: list[PhenotypeRule],
    assay_limitations: dict[str, AssayLimitationSpec],
    phenotype_aliases: dict[tuple[str, str], list[str]],
) -> tuple[dict[str, set[str]], dict[tuple[str, str], list[str]], dict[str, set[float]]]:
    """Enumerate all reachable phenotypes & activity scores per gene from assayable vs unassessed alleles."""
    reachable: dict[str, set[str]] = {}
    reachable_scores: dict[str, set[float]] = {}
    lim_reasons: dict[tuple[str, str], list[str]] = {}

    for gsym in coverage_cat.genes:
        g_low = gsym.lower()
        alleles = alleles_by_gene.get(gsym, [])
        lim = assay_limitations.get(g_low)
        unassessed_set = set(lim.unassessed_alleles) if lim else set()

        assayable_only = [
            a for a in alleles
            if is_assayable_allele(a) and a.allele_name not in unassessed_set
        ]
        all_alleles = [a for a in alleles if (a.is_reference_wildtype or a.required_variants or a.not_assayable_variants or a.requires_cnv_or_structural_assay)]

        scores_set: set[float] = set()

        def _enum_phenos(pool: Sequence[AlleleDefinition], record_scores: bool = False) -> set[str]:
            out: set[str] = set()
            if any(pr.gene_symbol == gsym and pr.lookup_method == "genotype" for pr in phenotype_rules):
                for pr in phenotype_rules:
                    if pr.gene_symbol == gsym:
                        out.add(pr.phenotype)
                return out
            for a, b in itertools.combinations_with_replacement(pool, 2):
                ph, sc, _lm = resolve_phenotype(gsym, (a, b), phenotype_rules, {})
                if ph and not ph.startswith("Indeterminate"):
                    out.add(ph)
                if record_scores and sc is not None:
                    scores_set.add(round(float(sc), 4))
            return out

        assayed_phenos = _enum_phenos(assayable_only, record_scores=True)
        full_phenos = _enum_phenos(all_alleles, record_scores=False)
        reachable_scores[g_low] = scores_set

        # Expand phenotype_aliases
        expanded = set(assayed_phenos)
        for cp in assayed_phenos:
            for rp in phenotype_aliases.get((g_low, cp.lower()), []):
                expanded.add(rp)
        reachable[g_low] = expanded

        # Phenotypes reachable ONLY when unassessed alleles are included
        missing_due_to_lim = full_phenos - assayed_phenos
        for mp in missing_due_to_lim:
            reasons = list(lim.unassessed_alleles) if lim else []
            lim_reasons[(g_low, mp.lower())] = reasons
            for rp in phenotype_aliases.get((g_low, mp.lower()), []):
                lim_reasons[(g_low, rp.lower())] = reasons

    return reachable, lim_reasons, reachable_scores


def _compute_cpic_unassessed_counts(
    coverage_cat: CoverageCatalog,
    alleles_by_gene: dict[str, list[AlleleDefinition]],
) -> dict[str, dict[str, Any]]:
    """Compare panel-assessed alleles against PostgreSQL public.cpic_allele for pharmacologist review (A3)."""
    from app.services.pgx_db_reference import load_cpic_alleles_by_gene

    cpic_by_gene = load_cpic_alleles_by_gene()

    out: dict[str, dict[str, Any]] = {}
    for gsym in coverage_cat.genes:
        pvars = coverage_cat.variants_by_gene.get(gsym, [])
        panel_rsids = {
            pv.rsid.lower()
            for pv in pvars
            if not pv.is_structural_or_cnv and pv.variant_type == "snv" and pv.allele_equivalence_verified
        }
        alleles = alleles_by_gene.get(gsym, [])
        req_alleles = [
            a.allele_name
            for a in alleles
            if is_assayable_allele(a) and (a.required_variants or a.is_reference_wildtype)
        ]
        # Reference wildtype is only assessed when the gene has >=1 assayable SNV on the panel
        has_req_snv = any(
            a.required_variants and is_assayable_allele(a) for a in alleles
        )
        assessed_names = sorted(req_alleles) if has_req_snv else []

        cpic_set = cpic_by_gene.get(gsym, set())
        assessed_set = set(assessed_names)
        unassessed = []
        for cn in sorted(cpic_set):
            if cn in assessed_set:
                continue
            # Match rsID-named CPIC alleles (e.g. 'rs2231142 reference (G)') or '*1b' / DPYD notation if present
            if any(rs in cn.lower() for rs in panel_rsids):
                continue
            if any(len(an) >= 3 and an.lower() in cn.lower() for an in assessed_set):
                continue
            unassessed.append(cn)

        has_cpic_table = len(cpic_set) > 0
        out[gsym] = {
            "assessed_alleles": assessed_names,
            "cpic_known_alleles_count": len(cpic_set) if has_cpic_table else None,
            "cpic_unassessed_alleles_count": len(unassessed) if has_cpic_table else None,
            "cpic_unassessed_alleles_display": (
                str(len(unassessed)) if has_cpic_table else "unknown (no allele table in snapshot)"
            ),
        }
    return out


def load_phase2_reference_catalog_sync(
    conn,
    *,
    release_id: Optional[int] = None,
    rule_mode: str = "approved_only",
    clinpgx_content_enabled: Optional[bool] = None,
    organization_id: Optional[str] = None,
    use_cache: bool = True,
    include_unreviewed_drafts: bool = False,
    complementary_keys_policy: bool = False,
    specificity_precedence_policy: bool = False,
) -> Phase2ReferenceCatalog:
    """Load and cache read-only reference knowledge keyed strictly by (release_id, rule_mode, clinpgx_content_enabled)."""
    if rule_mode not in VALID_RULE_MODES:
        raise ValueError(f"Invalid REPORT_RULE_MODE '{rule_mode}'; allowed: {sorted(VALID_RULE_MODES)}")

    if clinpgx_content_enabled is None:
        if organization_id:
            org_cg = conn.execute(
                text("SELECT COALESCE(clinpgx_content_enabled, TRUE) FROM organizations WHERE id = :oid LIMIT 1"),
                {"oid": organization_id},
            ).scalar()
            clinpgx_flag = True if org_cg is None else bool(org_cg)
        else:
            clinpgx_flag = True
    else:
        clinpgx_flag = bool(clinpgx_content_enabled)

    if release_id is None:
        rel = conn.execute(
            text(
                "SELECT r.id, r.release_code, r.source_authority, r.cpic_version, r.dpwg_version, r.pharmvar_version, "
                "COALESCE(r.clinical_validation_status, 'unvalidated_provisional') AS clinical_validation_status, "
                "r.validated_by_user_id, r.validated_at, u.name AS validated_by_name "
                "FROM knowledge_releases r LEFT JOIN users u ON u.id = r.validated_by_user_id "
                "WHERE r.is_active = TRUE ORDER BY r.id DESC LIMIT 1"
            )
        ).mappings().first()
    else:
        rel = conn.execute(
            text(
                "SELECT r.id, r.release_code, r.source_authority, r.cpic_version, r.dpwg_version, r.pharmvar_version, "
                "COALESCE(r.clinical_validation_status, 'unvalidated_provisional') AS clinical_validation_status, "
                "r.validated_by_user_id, r.validated_at, u.name AS validated_by_name "
                "FROM knowledge_releases r LEFT JOIN users u ON u.id = r.validated_by_user_id "
                "WHERE r.id = :rid LIMIT 1"
            ),
            {"rid": release_id},
        ).mappings().first()

    if not rel:
        raise ValueError("No matching active knowledge release found in database.")
    rid = int(rel["id"])

    def _load_org_lab_config() -> Optional[dict[str, Any]]:
        if not organization_id:
            return None
        has_lc = bool(
            conn.execute(
                text("SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='clinical_lab_config' LIMIT 1")
            ).first()
        )
        if not has_lc:
            return None
        lc_row = conn.execute(
            text(
                "SELECT organization_id, laboratory_name, accreditation_line, "
                "medical_director_name, medical_director_credentials, signature_label "
                "FROM clinical_lab_config WHERE organization_id = :oid LIMIT 1"
            ),
            {"oid": organization_id},
        ).mappings().first()
        return dict(lc_row) if lc_row else None

    cache_key = (rid, rule_mode, clinpgx_flag, bool(include_unreviewed_drafts), bool(complementary_keys_policy), bool(specificity_precedence_policy))
    if use_cache:
        with _REF_CATALOG_LOCK:
            cached = _REF_CATALOG_CACHE.get(cache_key)
            if cached is not None:
                return dataclasses.replace(cached, lab_signature_config=_load_org_lab_config())

    # Load data_source_licenses (042)
    has_lic_tbl = bool(
        conn.execute(
            text("SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='data_source_licenses' LIMIT 1")
        ).first()
    )
    licenses_by_key: dict[str, dict[str, Any]] = {}
    if has_lic_tbl:
        for lr in conn.execute(
            text(
                "SELECT id, source_key, source_authority, license_name, license_url, attribution_text, "
                "commercial_use_allowed, share_alike, status, quoted_from, is_adaptation "
                "FROM data_source_licenses ORDER BY id"
            )
        ).mappings().all():
            licenses_by_key[str(lr["source_key"])] = dict(lr)

    cov_cat = load_coverage_catalog_sync(conn, rid)

    ref_cat = load_reference_catalog_sync(
        conn,
        rid,
        include_staged_verified_alleles=(rule_mode == "provisional"),
    )
    alleles_by_gene: dict[str, list[AlleleDefinition]] = ref_cat["alleles_by_gene"]
    phenotype_rules: list[PhenotypeRule] = ref_cat["phenotype_rules"]

    aliases_map: dict[tuple[str, str], list[str]] = {}
    for al in ref_cat["phenotype_aliases"]:
        aliases_map.setdefault((al["gene_symbol"].lower(), al["canonical_phenotype"].lower()), []).append(
            al["rule_phenotype"]
        )

    lim_rows = conn.execute(
        text(
            "SELECT gene_symbol, unassessed_alleles, downgrade_normal, note, source, needs_pharmacologist_review "
            "FROM gene_assay_limitations WHERE release_id = :rid ORDER BY gene_symbol"
        ),
        {"rid": rid},
    ).mappings().all()
    assay_limitations = {
        str(r["gene_symbol"]).lower(): AssayLimitationSpec(
            gene_symbol=str(r["gene_symbol"]),
            unassessed_alleles=tuple(r["unassessed_alleles"] or ()),
            downgrade_normal=bool(r["downgrade_normal"]),
            note=str(r["note"]),
            source=str(r["source"]),
            needs_pharmacologist_review=bool(r["needs_pharmacologist_review"]),
        )
        for r in lim_rows
    }

    # Rules under release_id + REPORT_RULE_MODE
    has_040_cols = bool(
        conn.execute(
            text(
                "SELECT 1 FROM information_schema.columns "
                "WHERE table_name = 'master_pgx_rules' AND column_name = 'needs_tier_review' LIMIT 1"
            )
        ).first()
    )
    has_044_rule_cols = bool(
        conn.execute(
            text(
                "SELECT 1 FROM information_schema.columns "
                "WHERE table_name = 'master_pgx_rules' AND column_name = 'patient_message_template' LIMIT 1"
            )
        ).first()
    )
    extra_cols = (
        "COALESCE(r.needs_tier_review, FALSE) AS needs_tier_review, r.population, "
        "r.cpic_recommendation_id, r.cpic_guideline_id, r.cpic_guideline_version, "
        "r.cpic_guideline_url, r.cpic_classification, r.implications, "
        if has_040_cols
        else "FALSE AS needs_tier_review, NULL::text AS population, NULL::bigint AS cpic_recommendation_id, "
        "NULL::bigint AS cpic_guideline_id, NULL::integer AS cpic_guideline_version, "
        "NULL::text AS cpic_guideline_url, NULL::text AS cpic_classification, NULL::jsonb AS implications, "
    )
    extra_044_cols = (
        "r.monitoring, r.alternatives_json, r.patient_message_template, r.dose_directive, r.evidence_url, "
        if has_044_rule_cols
        else "NULL::text AS monitoring, NULL::jsonb AS alternatives_json, NULL::text AS patient_message_template, "
        "NULL::text AS dose_directive, NULL::text AS evidence_url, "
    )
    _has_indication_col = bool(conn.execute(text(
        "SELECT 1 FROM information_schema.columns WHERE table_name='master_pgx_rules' AND column_name='indication' LIMIT 1"
    )).first())
    _ind_expr = "r.indication AS indication" if _has_indication_col else "NULL::text AS indication"
    _has_026_cols = bool(conn.execute(text(
        "SELECT 1 FROM information_schema.columns WHERE table_name='master_pgx_rules' AND column_name='dev_release_status' LIMIT 1"
    )).first())
    _dev_cols = (
        "r.dev_release_status, r.proposed_action, r.ai_report_display_mode, r.clinician_text, r.reviewer_signoff, "
        if _has_026_cols
        else "NULL::text AS dev_release_status, NULL::text AS proposed_action, NULL::text AS ai_report_display_mode, NULL::text AS clinician_text, NULL::text AS reviewer_signoff, "
    )
    _mode_filter = (
        "AND COALESCE(r.ai_report_display_mode, '') NOT IN ('PENDING_RETIREMENT', 'DO_NOT_DISPLAY_AS_STANDARD')"
        if _has_026_cols
        else ""
    )
    rule_rows = conn.execute(
        text(
            f"""
            SELECT r.id, r.gene_symbol, r.drug_name, r.canonical_drug_id, r.allele_or_phenotype,
                   r.normalized_phenotypes, r.condition_spec, r.recommendation_key,
                   r.severity, r.classification, r.evidence_level, r.fda_label_flag,
                   COALESCE(r.cpic_level, cgd.cpic_level) AS cpic_level,
                   r.dpwg_level, r.source_authority, r.source_version, r.source_passage, r.reviewed_by, {_ind_expr},
                   r.action, r.rationale, r.approval_status, r.source, r.release_id AS source_release_id,
                   {extra_cols}
                   {extra_044_cols}
                   {_dev_cols}
                   NULL::text AS _pad
            FROM master_pgx_rules r
            LEFT JOIN LATERAL (
                SELECT cgd_inner.cpic_level
                FROM cpic_genes_drugs cgd_inner
                WHERE LOWER(cgd_inner.gene) = LOWER(r.gene_symbol)
                  AND LOWER(cgd_inner.drug) = LOWER(r.drug_name)
                LIMIT 1
            ) cgd ON TRUE
            WHERE (
                    r.release_id = :rid
                    OR (:preview AND r.approval_status = 'draft')
                  )
              AND COALESCE(r.approval_status, 'draft') <> 'superseded'
              {_mode_filter}
            ORDER BY r.id
            """
        ),
        {"rid": rid, "preview": bool(include_unreviewed_drafts) or (rule_mode == "provisional")},
    ).mappings().all()

    active_rules: list[PgxRuleEntry] = []
    _approved_pheno_sig: dict[tuple[int, str, str], set[str]] = {}
    _seen_draft_sigs: set[tuple] = set()
    withheld_rules: list[dict[str, Any]] = []
    raw_cpic_drafts: list[PgxRuleEntry] = []
    approved_count = 0
    draft_awaiting_review_count = 0
    draft_awaiting_review_drug_ids: set[int] = set()
    draft_no_tier_drug_ids: set[int] = set()
    local_incomplete_drug_ids: set[int] = set()

    for rr in rule_rows:
        app_status = str(rr["approval_status"] or "draft").lower()
        if (not clinpgx_flag) and _is_clinpgx_derived_source(rr["source_authority"], rr.get("source")):
            continue

        # Round 14 (3): NULL classification withholds outright; NULL evidence_level
        # loads as not decision-ready (draft evidence only, reason in audit).
        decision_ready = rr["evidence_level"] is not None and str(rr["evidence_level"]).strip() != ""
        needs_tier = bool(rr["needs_tier_review"]) or not str(rr["recommendation_key"] or "").strip() or not decision_ready
        if app_status == "approved":
            approved_count += 1

        if rr["classification"] is None:
            local_incomplete_drug_ids.add(int(rr["canonical_drug_id"]))
            withheld_rules.append(
                {
                    "rule_id": int(rr["id"]),
                    "gene_symbol": str(rr["gene_symbol"]),
                    "drug_name": str(rr["drug_name"]),
                    "reason": "NULL classification",
                }
            )
            continue
        if not decision_ready:
            local_incomplete_drug_ids.add(int(rr["canonical_drug_id"]))
            withheld_rules.append(
                {
                    "rule_id": int(rr["id"]),
                    "gene_symbol": str(rr["gene_symbol"]),
                    "drug_name": str(rr["drug_name"]),
                    "reason": "evidence_level NULL - not decision-ready",
                }
            )

        rec_key = str(rr["recommendation_key"] or "").strip().upper()
        if rec_key and rec_key not in RECOMMENDATION_KEY_TO_TIER:
            raise ValueError(
                f"Unmapped recommendation_key {rec_key!r} on master_pgx_rules id={rr['id']}; "
                f"allowed: {sorted(RECOMMENDATION_KEY_TO_TIER)}"
            )
        tier = RECOMMENDATION_KEY_TO_TIER.get(rec_key, "") if rec_key else ""
        norm_p = rr["normalized_phenotypes"]
        if isinstance(norm_p, list):
            norm_tuple = tuple(str(x).strip() for x in norm_p if str(x).strip())
        elif rr["allele_or_phenotype"]:
            norm_tuple = tuple(p.strip() for p in str(rr["allele_or_phenotype"]).split(",") if p.strip())
        else:
            norm_tuple = ()

        cond = rr["condition_spec"] if isinstance(rr["condition_spec"], dict) else None
        raw_pop = rr["population"] or (cond.get("population") if cond else None)
        pop_low = str(raw_pop or "general").strip().lower()
        if pop_low in ("pediatric", "pediatrics"):
            pop_group = "pediatric"
        elif pop_low in ("adult", "adults"):
            pop_group = "adult"
        else:
            pop_group = "general"

        imp_raw = rr.get("implications")
        imp_dict = imp_raw if isinstance(imp_raw, dict) else {}

        alts_raw = rr.get("alternatives_json")
        alts_tuple = tuple(a for a in alts_raw if isinstance(a, dict)) if isinstance(alts_raw, list) else ()
        entry = PgxRuleEntry(
            rule_id=int(rr["id"]),
            gene_symbol=str(rr["gene_symbol"]),
            drug_name=str(rr["drug_name"]),
            canonical_drug_id=int(rr["canonical_drug_id"]),
            allele_or_phenotype=str(rr["allele_or_phenotype"] or ""),
            normalized_phenotypes=norm_tuple,
            condition_spec=cond,
            recommendation_key=rec_key,
            tier=tier,
            severity=rr["severity"],
            classification=rr["classification"],
            evidence_level=rr["evidence_level"],
            fda_label_flag=rr["fda_label_flag"],
            cpic_level=rr["cpic_level"],
            dpwg_level=None if (not clinpgx_flag) else rr["dpwg_level"],
            source_authority=rr["source_authority"],
            source_version=rr["source_version"],
            source_passage=rr["source_passage"],
            action=rr["action"],
            rationale=rr["rationale"],
            approval_status=app_status,
            population=str(raw_pop) if raw_pop else None,
            population_group=pop_group,
            cpic_recommendation_id=int(rr["cpic_recommendation_id"]) if rr.get("cpic_recommendation_id") is not None else None,
            cpic_guideline_id=int(rr["cpic_guideline_id"]) if rr.get("cpic_guideline_id") is not None else None,
            cpic_guideline_version=int(rr["cpic_guideline_version"]) if rr.get("cpic_guideline_version") is not None else None,
            cpic_guideline_url=rr.get("cpic_guideline_url") or rr.get("source"),
            cpic_classification=rr.get("cpic_classification") or rr["classification"],
            implications=imp_dict,
            needs_tier_review=needs_tier,
            monitoring=rr.get("monitoring"),
            alternatives_json=alts_tuple,
            patient_message_template=rr.get("patient_message_template"),
            dose_directive=rr.get("dose_directive"),
            evidence_url=rr.get("evidence_url"),
            indication=(str(rr["indication"]).strip() or None) if rr.get("indication") else None,
            reviewed_by=(str(rr["reviewed_by"]).strip() or None) if rr.get("reviewed_by") else None,
            decision_ready=decision_ready,
            source_release_id=int(rr["source_release_id"]) if rr.get("source_release_id") is not None else None,
            dev_release_status=(str(rr["dev_release_status"]).strip() or None) if rr.get("dev_release_status") else None,
            proposed_action=(str(rr["proposed_action"]).strip() or None) if rr.get("proposed_action") else None,
            ai_report_display_mode=(str(rr["ai_report_display_mode"]).strip() or None) if rr.get("ai_report_display_mode") else None,
            clinician_text=(str(rr["clinician_text"]).strip() or None) if rr.get("clinician_text") else None,
            reviewer_signoff=(str(rr["reviewer_signoff"]).strip() or None) if rr.get("reviewer_signoff") else None,
        )

        if needs_tier:
            if app_status in ("approved", "draft"):
                raw_cpic_drafts.append(entry)
                draft_no_tier_drug_ids.add(entry.canonical_drug_id)
            continue

        _is_preview_draft = (
            (bool(include_unreviewed_drafts) or rule_mode == "provisional")
            and app_status == "draft"
            and entry.source_release_id != rid
        )
        # Phase 5 / Task A: a preview draft already covered by an approved rule
        # with the same drug/gene/key and a superset of phenotypes adds nothing
        # (and would otherwise manufacture a same-key conflict). Draft-vs-draft
        # duplicates keep only the earliest release's row.
        _sig = (entry.canonical_drug_id, entry.gene_symbol.strip().lower(), entry.recommendation_key)
        _pheno_set = {str(p).strip().lower() for p in entry.normalized_phenotypes if str(p).strip()}
        if app_status == "approved" and entry.recommendation_key:
            _approved_pheno_sig.setdefault(_sig, set()).update(_pheno_set)
        elif _is_preview_draft and _pheno_set and _pheno_set <= _approved_pheno_sig.get(_sig, set()):
            continue
        if _is_preview_draft:
            _dsig = (
                entry.canonical_drug_id,
                entry.gene_symbol.strip().lower(),
                entry.recommendation_key,
                entry.cpic_recommendation_id,
                frozenset(_pheno_set),
            )
            if _dsig in _seen_draft_sigs:
                continue
            _seen_draft_sigs.add(_dsig)
        if rule_mode == "approved_only" and app_status != "approved" and not _is_preview_draft:
            if app_status == "draft":
                draft_awaiting_review_count += 1
                draft_awaiting_review_drug_ids.add(entry.canonical_drug_id)
            continue
        if rule_mode == "provisional" and app_status not in ("approved", "draft"):
            continue
        active_rules.append(entry)

    # Specialties & canonical drugs
    specs_rows = conn.execute(
        text("SELECT id, name, sort_order FROM master_specialties ORDER BY COALESCE(sort_order, 999), name")
    ).mappings().all()
    specialties_meta = [dict(r) for r in specs_rows]

    cds_rows = conn.execute(
        text(
            """
            SELECT cds.canonical_drug_id, ms.id AS specialty_id, ms.name AS specialty_name,
                   COALESCE(ms.sort_order, 999) AS sort_order
            FROM canonical_drug_specialties cds
            JOIN master_specialties ms ON ms.id = cds.specialty_id
            WHERE cds.release_id = :rid OR cds.release_id IS NULL
               OR cds.canonical_drug_id IN (SELECT id FROM canonical_drugs WHERE release_id IS NULL)
            ORDER BY COALESCE(ms.sort_order, 999), ms.name
            """
        ),
        {"rid": rid},
    ).mappings().all()
    specs_by_drug_id: dict[int, list[dict[str, Any]]] = {}
    for sr in cds_rows:
        specs_by_drug_id.setdefault(int(sr["canonical_drug_id"]), []).append(
            {
                "specialty_id": str(sr["specialty_id"]),
                "specialty_name": str(sr["specialty_name"]),
                "sort_order": int(sr["sort_order"]),
            }
        )

    has_044_drug_cols = bool(
        conn.execute(
            text(
                "SELECT 1 FROM information_schema.columns "
                "WHERE table_name = 'canonical_drugs' AND column_name = 'brand_names' LIMIT 1"
            )
        ).first()
    )
    drug_rows = conn.execute(
        text(
            "SELECT id, canonical_name, rxnorm_cui, atc_code, drug_class, "
            "COALESCE(is_combination, FALSE) AS is_combination, clinical_status, "
            + ("brand_names, indication " if has_044_drug_cols else "NULL::text AS brand_names, NULL::text AS indication ")
            + "FROM canonical_drugs WHERE release_id = :rid OR release_id IS NULL ORDER BY canonical_name, id"
        ),
        {"rid": rid},
    ).mappings().all()
    canonical_drugs = [
        CanonicalDrugEntry(
            drug_id=int(dr["id"]),
            canonical_name=str(dr["canonical_name"]),
            rxnorm_cui=dr["rxnorm_cui"],
            atc_code=dr["atc_code"],
            drug_class=dr["drug_class"],
            is_combination=bool(dr["is_combination"]),
            clinical_status=dr["clinical_status"],
            specialties=tuple(specs_by_drug_id.get(int(dr["id"]), [])),
            brand_names=dr.get("brand_names"),
            indication=dr.get("indication"),
        )
        for dr in drug_rows
    ]

    excluded_rows = conn.execute(
        text(
            "SELECT id, canonical_name, drug_class, clinical_status, release_id "
            "FROM canonical_drugs "
            "WHERE COALESCE(clinical_status, 'active') = 'active' AND release_id IS NOT NULL AND release_id IS DISTINCT FROM :rid "
            "ORDER BY id"
        ),
        {"rid": rid},
    ).mappings().all()
    excluded_canonical_drugs = [
        {
            "canonical_drug_id": int(er["id"]),
            "canonical_name": str(er["canonical_name"]),
            "drug_class": er["drug_class"],
            "clinical_status": er["clinical_status"],
            "release_id": er["release_id"],
            "reason": f"release_id={er['release_id'] if er['release_id'] is not None else 'NULL'} (not assigned to active release {rid})",
        }
        for er in excluded_rows
    ]

    drug_alias_map: dict[str, int] = {}
    for d in canonical_drugs:
        drug_alias_map[_norm_token(d.canonical_name)] = d.drug_id

    da_rows = conn.execute(
        text(
            "SELECT da.alias_text, da.canonical_drug_id FROM drug_aliases da "
            "JOIN canonical_drugs cd ON cd.id = da.canonical_drug_id "
            "WHERE cd.release_id = :rid AND COALESCE(da.is_ambiguous, FALSE) = FALSE"
        ),
        {"rid": rid},
    ).mappings().all()
    for da in da_rows:
        tok = _norm_token(da["alias_text"])
        if tok and tok not in drug_alias_map:
            drug_alias_map[tok] = int(da["canonical_drug_id"])

    # Annotation-level evidence tables (2.5 + A1 clinpgx_content_enabled gate)
    cpic_ann: dict[str, list[dict[str, Any]]] = {}
    for r in conn.execute(
        text(
            "SELECT id, drug, gene, guideline, cpic_level, clinpgx_level_of_evidence, "
            "pgx_on_fda_label, cpic_publications_pmid FROM cpic_genes_drugs"
        )
    ).mappings().all():
        rec_c = dict(r)
        if not clinpgx_flag:
            rec_c["clinpgx_level_of_evidence"] = None
        cpic_ann.setdefault(_norm_token(r["drug"]), []).append(rec_c)

    guideline_ann: dict[str, list[dict[str, Any]]] = {}
    labels_ann: dict[str, list[dict[str, Any]]] = {}
    summaries_ann: dict[str, list[dict[str, Any]]] = {}
    if clinpgx_flag:
        for r in conn.execute(
            text(
                "SELECT guideline_id, name, source, dosing_information, related_genes, related_chemicals "
                "FROM clinpgx_guideline_annotations"
            )
        ).mappings().all():
            chems = r["related_chemicals"] or []
            if isinstance(chems, list):
                for citem in chems:
                    cname = _norm_token(citem.get("name") if isinstance(citem, dict) else citem)
                    if cname:
                        guideline_ann.setdefault(cname, []).append(
                            {
                                "guideline_id": r["guideline_id"],
                                "name": r["name"],
                                "source": r["source"],
                                "dosing_information": bool(r["dosing_information"]),
                                "related_genes": [
                                    g.get("symbol") for g in (r["related_genes"] or []) if isinstance(g, dict) and g.get("symbol")
                                ],
                            }
                        )

        for r in conn.execute(
            text(
                "SELECT pharmgkb_id, name, source, biomarker_flag, testing_level, prescribing, chemicals, genes "
                "FROM clinpgx_drug_labels"
            )
        ).mappings().all():
            for tok in re.split(r"[;|,]", str(r["chemicals"] or "")):
                ntok = _norm_token(tok)
                if ntok:
                    labels_ann.setdefault(ntok, []).append(dict(r))

        for r in conn.execute(
            text(
                "SELECT summary_annotation_id, gene, level_of_evidence, phenotype_category, drugs, phenotypes, url "
                "FROM clinpgx_summary_annotations"
            )
        ).mappings().all():
            for tok in re.split(r"[;|,]", str(r["drugs"] or "")):
                ntok = _norm_token(tok)
                if ntok:
                    summaries_ann.setdefault(ntok, []).append(dict(r))

    # Phenoconversion rules (active release ONLY + record NULL conflicts separately)
    phenoconv_active = [
        dict(r)
        for r in conn.execute(
            text(
                "SELECT id, perpetrator_drug, target_enzyme, effect, phenotype_shift, "
                "activity_score_adjustment, clinical_note, source, perpetrator_canonical_id "
                "FROM master_phenoconversion_rules WHERE release_id = :rid ORDER BY id"
            ),
            {"rid": rid},
        ).mappings().all()
    ]
    phenoconv_null_conflicts = [
        {
            "rule_id": int(r["id"]),
            "perpetrator_drug": r["perpetrator_drug"],
            "target_enzyme": r["target_enzyme"],
            "effect": r["effect"],
            "phenotype_shift": r["phenotype_shift"],
            "activity_score_adjustment": r["activity_score_adjustment"],
            "status": "needs pharmacologist review (NULL release_id conflict with active release)",
        }
        for r in conn.execute(
            text(
                "SELECT id, perpetrator_drug, target_enzyme, effect, phenotype_shift, activity_score_adjustment "
                "FROM master_phenoconversion_rules WHERE release_id IS NULL ORDER BY id"
            )
        ).mappings().all()
    ]

    ddi_rules = [
        dict(r)
        for r in conn.execute(
            text(
                "SELECT id, drug_a, drug_b, severity, mechanism, clinical_effect, recommendation, "
                "evidence_level, source, drug_a_canonical_id, drug_b_canonical_id "
                "FROM master_drug_interactions WHERE release_id = :rid ORDER BY id"
            ),
            {"rid": rid},
        ).mappings().all()
    ]

    # Collect PMIDs and structured references from DB reference tables (respecting clinpgx_content_enabled)
    pmids_set: set[str] = set()
    references_structured: list[dict[str, Any]] = []
    seen_ref_keys: set[tuple[str, str]] = set()
    for r in conn.execute(
        text("SELECT DISTINCT cpic_publications_pmid, guideline FROM cpic_genes_drugs WHERE cpic_publications_pmid IS NOT NULL LIMIT 250")
    ).all():
        for p in re.findall(r"\b\d{6,9}\b", str(r[0])):
            pmids_set.add(p)
            rk = ("cpic_genes_drugs", p)
            if rk not in seen_ref_keys:
                seen_ref_keys.add(rk)
                references_structured.append(
                    {
                        "pmid": p,
                        "source_table": "cpic_genes_drugs",
                        "url": f"https://pubmed.ncbi.nlm.nih.gov/{p}/",
                        "guideline_url": r[1],
                        **_license_meta("CPIC", licenses_by_key),
                    }
                )
    if clinpgx_flag:
        for r in conn.execute(
            text("SELECT DISTINCT pmid, evidence_url FROM clinpgx_summary_ann_evidence WHERE pmid IS NOT NULL LIMIT 250")
        ).all():
            for p in re.findall(r"\b\d{6,9}\b", str(r[0])):
                pmids_set.add(p)
                rk = ("clinpgx_summary_ann_evidence", p)
                if rk not in seen_ref_keys:
                    seen_ref_keys.add(rk)
                    references_structured.append(
                        {
                            "pmid": p,
                            "source_table": "clinpgx_summary_ann_evidence",
                            "url": r[1] or f"https://pubmed.ncbi.nlm.nih.gov/{p}/",
                            **_license_meta("ClinPGx", licenses_by_key),
                        }
                    )

    reachable, lim_reasons, reachable_scores = _compute_phenotype_reachability(
        cov_cat, alleles_by_gene, phenotype_rules, assay_limitations, aliases_map
    )

    unreachable_info: dict[tuple[str, str], dict[str, Any]] = {}
    for k, unass in lim_reasons.items():
        unreachable_info[k] = {"reason": "requires_unassessed_allele", "unassessed_alleles": unass}

    # Split CPIC draft recommendations awaiting tier review into panel-reachable vs panel-unreachable (A2/A3)
    assayable_var_counts: dict[str, int] = {
        gsym.lower(): sum(
            1
            for v in cov_cat.variants_by_gene.get(gsym, [])
            if (not v.is_structural_or_cnv) and v.allele_equivalence_verified and v.variant_type == "snv"
        )
        for gsym in cov_cat.genes
    }
    cpic_draft_reachable: list[PgxRuleEntry] = []
    cpic_draft_unreachable_count = 0
    for dr in raw_cpic_drafts:
        req_genes = _rule_condition_genes(dr)
        is_reach = True
        for gs in req_genes:
            gl = gs.lower()
            if assayable_var_counts.get(gl, 0) == 0:
                is_reach = False
                break
        if is_reach and dr.condition_spec and isinstance(dr.condition_spec.get("conditions"), list):
            for sub in dr.condition_spec["conditions"]:
                if not isinstance(sub, dict) or not sub.get("gene"):
                    is_reach = False
                    break
                gl = str(sub["gene"]).lower()
                sub_phenos = [str(p).strip().lower() for p in (sub.get("phenotypes") or []) if str(p).strip()]
                reach_p = {x.lower() for x in reachable.get(gl, set())}
                if sub_phenos and not any(sp in reach_p for sp in sub_phenos):
                    is_reach = False
                    break
                as_req = sub.get("activityscore")
                if as_req is not None and str(as_req).strip().lower() not in ("", "n/a"):
                    sc_set = reachable_scores.get(gl, set())
                    as_str = str(as_req).strip()
                    if as_str.startswith(("≥", ">=")):
                        th = float(as_str.lstrip("≥>=").strip())
                        if not any(s >= th for s in sc_set):
                            is_reach = False
                            break
                    elif as_str.startswith(("≤", "<=")):
                        th = float(as_str.lstrip("≤<=").strip())
                        if not any(s <= th for s in sc_set):
                            is_reach = False
                            break
                    else:
                        try:
                            target_sc = round(float(as_str), 4)
                            if not any(abs(s - target_sc) < 1e-6 for s in sc_set):
                                is_reach = False
                                break
                        except ValueError:
                            pass
        if is_reach:
            cpic_draft_reachable.append(dr)
        else:
            cpic_draft_unreachable_count += 1

    # Gene metadata is pinned per release; master_genes stores shared identities.
    gene_meta_rows = conn.execute(
        text(
            "SELECT rg.gene_symbol AS symbol, rg.full_name, rg.pharmacogene_class, rg.cpic_level, "
            "rg.mechanism, rg.high_impact_drug_consequence "
            "FROM knowledge_release_genes rg WHERE rg.release_id = :rid"
        ),
        {"rid": rid},
    ).mappings().all()
    gene_meta_by_symbol = {str(gr["symbol"]): dict(gr) for gr in gene_meta_rows}

    has_ref_cit_tbl = bool(
        conn.execute(
            text("SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='reference_citations' LIMIT 1")
        ).first()
    )
    reference_citations_by_pmid: dict[str, dict[str, Any]] = {}
    if has_ref_cit_tbl:
        for cr in conn.execute(
            text(
                "SELECT pmid, authors, title, journal, year, volume, pages, doi, url, source, "
                "source_authority, license_id FROM reference_citations WHERE pmid IS NOT NULL"
            )
        ).mappings().all():
            reference_citations_by_pmid[str(cr["pmid"]).strip()] = dict(cr)

    cpic_unassessed_counts = _compute_cpic_unassessed_counts(cov_cat, alleles_by_gene)

    _normal_policy = "explicit"
    _normal_policy_from_column = False
    try:
        _has_np_col = conn.execute(text(
            "SELECT 1 FROM information_schema.columns WHERE table_name='knowledge_releases' AND column_name='normal_phenotype_policy' LIMIT 1"
        )).first()
        if _has_np_col:
            # Round 15 (1): release column wins over environment variable.
            _normal_policy_from_column = True
            _np_val = conn.execute(text("SELECT normal_phenotype_policy FROM knowledge_releases WHERE id=:rid"), {"rid": rid}).scalar()
            if _np_val and str(_np_val).strip():
                _normal_policy = str(_np_val).strip().lower()
        else:
            _normal_policy = (os.environ.get("PGX_NORMAL_PHENOTYPE_POLICY") or "explicit").strip().lower() or "explicit"
    except Exception:
        _normal_policy = "explicit"

    # Phase 3: minimum-callable sets (table created by unrun migration 013;
    # absent until then, in which case no ASSESSED tier is produced outside
    # preview mode, which falls back to the proposed CSV).
    _min_callable_sets: dict[str, MinCallableSet] = {}
    try:
        _has_mcs = bool(
            conn.execute(
                text(
                    "SELECT 1 FROM information_schema.tables WHERE table_schema='public' "
                    "AND table_name='gene_min_callable_set' LIMIT 1"
                )
            ).first()
        )
        if _has_mcs:
            for _mr in conn.execute(
                text(
                    "SELECT gene, required_rsids, optional_rsids, approved, approved_by, notes, "
                    "COALESCE(assessed_allowed, TRUE) AS assessed_allowed "
                    "FROM gene_min_callable_set"
                )
            ).mappings().all():
                _g = str(_mr["gene"])
                _min_callable_sets[_g] = MinCallableSet(
                    gene_symbol=_g,
                    required_rsids=tuple(str(x).strip().lower() for x in (_mr["required_rsids"] or ()) if str(x).strip()),
                    optional_rsids=tuple(str(x).strip().lower() for x in (_mr["optional_rsids"] or ()) if str(x).strip()),
                    approved=bool(_mr["approved"]),
                    approved_by=_mr["approved_by"],
                    notes=str(_mr["notes"] or ""),
                    assessed_allowed=bool(_mr["assessed_allowed"]),
                )
    except Exception:
        _min_callable_sets = {}

    # Task A: per-gene definitions completeness vs pinned CPIC snapshot.
    _definitions_complete: dict[str, bool] = {}
    try:
        from app.services.pgx_cpic_snapshot import (
            get_cpic_known_function_allele_keys,
            normalize_cpic_allele_key,
        )

        _known_by_gene = get_cpic_known_function_allele_keys()
        _known_upper = {str(g).upper(): v for g, v in _known_by_gene.items()}
        for _gsym, _alleles in alleles_by_gene.items():
            _rel_keys = {normalize_cpic_allele_key(a.allele_name) for a in _alleles}
            _rsid_keys = {
                f"{str(rs).lower()}:{str(base).upper()}"
                for a in _alleles
                for rs, base in a.required_variants
            }
            _defining_rsids = {str(rs).lower() for a in _alleles for rs, _b in a.required_variants}
            _missing = {
                k for k in _known_upper.get(str(_gsym).upper(), frozenset())
                if k not in _rel_keys
                and k not in _rsid_keys
                # 'rs…:BASE' reference keys are defined implicitly when the
                # rsID is a defining locus (wildtype/reference allele).
                and not (k.startswith("rs") and k.split(":")[0] in _defining_rsids)
            }
            _nonassay = any(
                a.requires_cnv_or_structural_assay
                or bool(a.not_assayable_variants)
                or any(len(str(b)) != 1 for _r, b in a.required_variants)
                for a in _alleles
            )
            _definitions_complete[str(_gsym)] = (not _missing) and (not _nonassay)
    except Exception:
        _definitions_complete = {}

    _assay_reqs_by_drug: dict[str, dict[str, Any]] = {}
    if bool(conn.execute(text(
        "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='pgx_assay_requirements' LIMIT 1"
    )).first()):
        for ar in conn.execute(text(
            "SELECT drug_name, required_genes, assay_category, status_badge, clinician_text, "
            "guideline_source, is_high_risk, high_risk_flag, exclude_from_actionable "
            "FROM pgx_assay_requirements WHERE is_active = TRUE ORDER BY id"
        )).mappings().all():
            _assay_reqs_by_drug[str(ar["drug_name"]).strip().lower()] = dict(ar)

    _has_table = lambda tname: bool(conn.execute(text(
        "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=:tn LIMIT 1"
    ), {"tn": tname}).first())

    _kb_release_status: Optional[str] = None
    if _has_table("kb_releases"):
        _kb_release_status = conn.execute(text(
            "SELECT status FROM kb_releases WHERE knowledge_release_id = :rid OR active_flag = TRUE "
            "ORDER BY CASE WHEN knowledge_release_id = :rid THEN 0 ELSE 1 END, release_id DESC LIMIT 1"
        ), {"rid": rid}).scalar()

    _badge_taxonomy: list[dict[str, Any]] = []
    if _has_table("report_badge_taxonomy"):
        _badge_taxonomy = [
            dict(r) for r in conn.execute(text(
                "SELECT badge_code, display_label, severity_rank, semantic_token, description, "
                "display_mode, include_in_actionable, include_in_standard "
                "FROM report_badge_taxonomy WHERE is_active = TRUE ORDER BY severity_rank ASC"
            )).mappings().all()
        ]

    _disclaimers_by_key: dict[str, str] = {}
    if _has_table("system_disclaimers"):
        for _dr in conn.execute(text(
            "SELECT disclaimer_key, text FROM system_disclaimers "
            "WHERE is_active = TRUE AND locale = 'en' ORDER BY disclaimer_key"
        )).mappings().all():
            _disclaimers_by_key[str(_dr["disclaimer_key"])] = str(_dr["text"])

    _panel_limitations: list[dict[str, Any]] = []
    if _has_table("assay_panel_limitations"):
        _panel_limitations = [
            dict(r) for r in conn.execute(text(
                "SELECT limitation_key, panel_code, tested_genes, untested_markers, limitation_text, "
                "affected_drugs_mapping, trigger_gene, trigger_missing_gene "
                "FROM assay_panel_limitations WHERE is_active = TRUE ORDER BY id ASC"
            )).mappings().all()
        ]

    cat = Phase2ReferenceCatalog(
        release_id=rid,
        release_code=str(rel["release_code"]),
        source_authority=rel["source_authority"],
        cpic_version=rel["cpic_version"],
        dpwg_version=None if (not clinpgx_flag) else rel["dpwg_version"],
        pharmvar_version=rel["pharmvar_version"],
        clinical_validation_status=str(rel["clinical_validation_status"]),
        normal_phenotype_policy=_normal_policy,
        normal_policy_from_column=_normal_policy_from_column,
        rule_mode=rule_mode,
        clinpgx_content_enabled=clinpgx_flag,
        licenses_by_source_key=licenses_by_key,
        coverage_catalog=cov_cat,
        alleles_by_gene=alleles_by_gene,
        phenotype_rules=phenotype_rules,
        phenotype_aliases=aliases_map,
        assay_limitations=assay_limitations,
        active_rules=active_rules,
        approved_rules_count=approved_count,
        withheld_rules=withheld_rules,
        cpic_draft_reachable=cpic_draft_reachable,
        cpic_draft_awaiting_tier_total=len(raw_cpic_drafts),
        cpic_draft_awaiting_tier_reachable_count=len(cpic_draft_reachable),
        cpic_draft_awaiting_tier_unreachable_count=cpic_draft_unreachable_count,
        canonical_drugs=canonical_drugs,
        excluded_canonical_drugs=excluded_canonical_drugs,
        drug_alias_map=drug_alias_map,
        specialties_meta=specialties_meta,
        cpic_annotations_by_drug=cpic_ann,
        clinpgx_guidelines_by_drug=guideline_ann,
        clinpgx_labels_by_drug=labels_ann,
        clinpgx_summaries_by_drug=summaries_ann,
        phenoconversion_rules=phenoconv_active,
        phenoconversion_conflicts_null_release=phenoconv_null_conflicts,
        drug_interactions=ddi_rules,
        publications_pmids=sorted(
            pmids_set,
            key=lambda p: (0 if p in reference_citations_by_pmid else 1, p),
        )[:100],
        references_structured=references_structured,
        unreachable_phenotypes_by_gene=unreachable_info,
        reachable_phenotypes_by_gene=reachable,
        reachable_scores_by_gene=reachable_scores,
        cpic_unassessed_counts_by_gene=cpic_unassessed_counts,
        gene_meta_by_symbol=gene_meta_by_symbol,
        reference_citations_by_pmid=reference_citations_by_pmid,
        lab_signature_config=None,
        draft_awaiting_review_count=draft_awaiting_review_count,
        draft_awaiting_review_drug_ids=frozenset(draft_awaiting_review_drug_ids),
        draft_no_tier_drug_ids=frozenset(draft_no_tier_drug_ids),
        local_incomplete_drug_ids=frozenset(local_incomplete_drug_ids),
        min_callable_sets=_min_callable_sets,
        complementary_keys_policy=bool(complementary_keys_policy),
        specificity_precedence_policy=bool(specificity_precedence_policy),
        definitions_complete_by_gene=_definitions_complete,
        validated_by_name=(str(rel["validated_by_name"]) if rel.get("validated_by_name") else None),
        validated_by_user_id=(int(rel["validated_by_user_id"]) if rel.get("validated_by_user_id") is not None else None),
        assay_requirements_by_drug=_assay_reqs_by_drug,
        kb_release_status=(str(_kb_release_status) if _kb_release_status else None),
        badge_taxonomy=_badge_taxonomy,
        system_disclaimers_by_key=_disclaimers_by_key,
        assay_panel_limitations=_panel_limitations,
    )

    if use_cache:
        with _REF_CATALOG_LOCK:
            _REF_CATALOG_CACHE[cache_key] = cat
    return dataclasses.replace(cat, lab_signature_config=_load_org_lab_config())


def _normalize_medications_input(
    medications: Sequence[Any],
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for raw in medications:
        if isinstance(raw, dict):
            name = str(raw.get("drug_name") or raw.get("name") or "").strip()
            if not name:
                continue
            out.append(
                {
                    "drug_name": name,
                    "dose": str(raw["dose"]).strip() if raw.get("dose") else None,
                    "route": str(raw["route"]).strip() if raw.get("route") else None,
                    "frequency": str(raw["frequency"]).strip() if raw.get("frequency") else None,
                    "indication": str(raw["indication"]).strip() if raw.get("indication") else None,
                    "is_prn": bool(raw.get("is_prn", False)),
                }
            )
        else:
            cleaned = str(raw or "").strip()
            if cleaned:
                out.append(
                    {
                        "drug_name": cleaned,
                        "dose": None,
                        "route": None,
                        "frequency": None,
                        "indication": None,
                        "is_prn": False,
                    }
                )
    return out


def _resolve_medications_to_canonical(
    medications: Sequence[Any],
    catalog: Phase2ReferenceCatalog,
) -> list[dict[str, Any]]:
    by_id = {d.drug_id: d for d in catalog.canonical_drugs}
    out = []
    for item in _normalize_medications_input(medications):
        cleaned = item["drug_name"]
        cid = catalog.drug_alias_map.get(_norm_token(cleaned))
        canon = by_id[cid].canonical_name if (cid is not None and cid in by_id) else cleaned
        out.append(
            {
                "input": cleaned,
                "canonical_drug_id": cid,
                "canonical_name": canon,
                "dose": item["dose"],
                "route": item["route"],
                "frequency": item["frequency"],
                "indication": item["indication"],
                "is_prn": item["is_prn"],
            }
        )
    return out


def _egfr_category(egfr_val: Optional[Any]) -> Optional[str]:
    if egfr_val is None or str(egfr_val).strip() == "":
        return None
    try:
        val = float(egfr_val)
    except (TypeError, ValueError):
        return None
    if val >= 90:
        return "G1 Normal (>=90 mL/min/1.73m2)"
    if val >= 60:
        return "G2 Mildly Decreased (60-89 mL/min/1.73m2)"
    if val >= 45:
        return "G3a Mild-Moderately Decreased (45-59 mL/min/1.73m2)"
    if val >= 30:
        return "G3b Moderately-Severely Decreased (30-44 mL/min/1.73m2)"
    if val >= 15:
        return "G4 Severely Decreased (15-29 mL/min/1.73m2)"
    return "G5 Kidney Failure (<15 mL/min/1.73m2)"


def _build_patient_context_display(
    patient_clean: dict[str, Any],
    resolved_meds: list[dict[str, Any]],
    has_meds: bool,
) -> dict[str, Any]:
    def _or_np(val: Any) -> str:
        s = str(val).strip() if val is not None else ""
        return s if s else "Not provided"

    egfr_raw = patient_clean.get("egfr")
    egfr_cat = _egfr_category(egfr_raw)
    if egfr_raw is not None and str(egfr_raw).strip() != "":
        egfr_disp = f"{egfr_raw} ({egfr_cat})" if egfr_cat else str(egfr_raw)
    else:
        egfr_disp = "Not provided"

    if not has_meds:
        meds_disp = "No medication list supplied - active prescription collisions not evaluated"
    else:
        formatted_m: list[str] = []
        for m in resolved_meds:
            bits = [m["canonical_name"]]
            if m.get("dose"):
                bits.append(m["dose"])
            if m.get("route"):
                bits.append(m["route"])
            if m.get("frequency"):
                bits.append(m["frequency"])
            if m.get("is_prn"):
                bits.append("PRN")
            formatted_m.append(" ".join(bits))
        meds_disp = "; ".join(formatted_m)

    age_value = patient_clean.get("age_value")
    age_unit = str(patient_clean.get("age_unit") or "years").strip().lower()
    _derived_age = _extract_patient_age(patient_clean)

    def _fmt_age_num(val: Any) -> str:
        try:
            f = float(val)
            return str(int(f)) if f.is_integer() else f"{f:g}"
        except (TypeError, ValueError):
            return str(val).strip()

    age_display = (
        f"{_fmt_age_num(age_value)} {age_unit}"
        if age_value is not None and str(age_value).strip() != ""
        else f"{_fmt_age_num(patient_clean.get('age_years'))} years"
        if patient_clean.get("age_years") is not None
        else f"{int(_derived_age)} years" if _derived_age is not None else "Not provided"
    )

    return {
        "name": _or_np(patient_clean.get("name")),
        "mrn": _or_np(patient_clean.get("mrn")),
        "age_years": age_display,
        "sex": _or_np(patient_clean.get("sex")),
        "physician": _or_np(patient_clean.get("physician")),
        "specimen_type": _or_np(patient_clean.get("specimen_type")),
        "ancestry": _or_np(patient_clean.get("ancestry")),
        "indication": _or_np(patient_clean.get("indication")),
        "egfr": egfr_disp,
        "egfr_category": egfr_cat or "Not provided",
        "hepatic_status": _or_np(patient_clean.get("hepatic_status")),
        "smoking_status": _or_np(patient_clean.get("smoking_status")),
        "active_medications": meds_disp,
        "report_date": _or_np(patient_clean.get("report_date")),
    }


def _matches_allele_or_genotype_string(
    expr: str,
    gene_state: dict[str, Any],
    conversion: SampleConversionResult,
) -> Optional[bool]:
    """Explicit matcher for allele lists ('*2, *3') or rsID genotype strings ('rs622342 CC / *2 / *3').

    Returns True/False if expression looks like an allele/genotype matcher; None otherwise.
    """
    tokens = [t.strip() for t in re.split(r"[,/|]", expr) if t.strip()]
    looks_like_allele = any(
        tok.startswith("*") or tok.startswith("c.") or re.match(r"^rs\d+", tok, re.IGNORECASE) or tok == "Positive"
        for tok in tokens
    )
    if not looks_like_allele:
        return None
    if gene_state["state"] != "called":
        return False

    called_alleles = set(gene_state.get("called_allele_names", []))
    non_wt = {a for a in called_alleles if not a.startswith("*1") or a == "*1xN"}
    for tok in tokens:
        if tok in non_wt:
            return True
        m_rs = re.match(r"^(rs\d+)\s+([ACGT]{2}|[ACGT]/[ACGT])$", tok, re.IGNORECASE)
        if m_rs:
            rec = conversion.matched_by_rsid.get(m_rs.group(1).lower())
            target_gt = m_rs.group(2).replace("/", "").upper()
            if rec and rec.call_status == "called" and "".join(sorted((rec.allele1 or "", rec.allele2 or ""))) == "".join(sorted(target_gt)):
                return True
    return False


def _extract_patient_age(patient_clean: dict[str, Any]) -> Optional[float]:
    age_value = patient_clean.get("age_value")
    if age_value is not None and str(age_value).strip() != "":
        try:
            value = float(age_value)
            unit = str(patient_clean.get("age_unit") or "years").strip().lower()
            year_divisors = {
                "days": 365.25,
                "weeks": 365.25 / 7.0,
                "months": 12.0,
                "years": 1.0,
            }
            if unit in year_divisors:
                return value / year_divisors[unit]
        except (TypeError, ValueError):
            pass
    for key in ("age", "age_years"):
        val = patient_clean.get(key)
        if val is not None and str(val).strip() != "":
            try:
                return float(val)
            except (TypeError, ValueError):
                pass
    for dob_key in ("date_of_birth", "dob", "date_of_birth_date"):
        dob = patient_clean.get(dob_key)
        if dob:
            try:
                if isinstance(dob, datetime.date):
                    bdate = dob
                else:
                    bdate = datetime.date.fromisoformat(str(dob).strip()[:10])
                today = datetime.datetime.now(datetime.timezone.utc).date()
                years = today.year - bdate.year - ((today.month, today.day) < (bdate.month, bdate.day))
                return float(max(0, years))
            except ValueError:
                pass
    return None


def _rule_matches_patient_population(
    rule: PgxRuleEntry, patient_age: Optional[float], patient_ancestry: Optional[str] = None
) -> tuple[bool, str]:
    """Filter by age group (pediatric/adult) and by specific population text vs patient ancestry.

    Round 14 (1): non-age population text (e.g. ancestry) matches only when the
    patient's ancestry equals it; unknown ancestry retains the rule labelled
    '(population not specified)' at lower specificity (see _select_matched_rules).
    """
    pop_group = rule.population_group
    raw_pop = rule.population or "general"
    if pop_group == "pediatric":
        if patient_age is not None:
            if patient_age < 18:
                return True, "pediatric"
            return False, ""
        return True, "pediatric (population not specified)"
    if pop_group == "adult":
        if patient_age is not None:
            if patient_age >= 18:
                return True, "adult"
            return False, ""
        return True, "adult (population not specified)"
    if raw_pop and raw_pop.lower() != "general":
        # Round 15 (3): fixed vocabulary is {adult, pediatric, general}; other CPIC
        # population codes (e.g. 'PHT naive', 'CVI ACS PCI') are treatment-context
        # labels, not ancestry. They never exclude by ancestry; an exact ancestry
        # match only raises specificity at selection time.
        if patient_ancestry and str(patient_ancestry).strip().lower() == raw_pop.strip().lower():
            return True, raw_pop
        return True, f"{raw_pop} (population not specified)"
    return True, raw_pop


def _rule_specificity(rule: PgxRuleEntry, patient_indication: Optional[str], patient_ancestry: Optional[str]) -> tuple[int, int]:
    """Return (indication_specificity, population_specificity).

    - Exact match to patient indication/ancestry raises specificity (2).
    - When patient indication/ancestry is unknown, context-specific labels (e.g.
      'CVI ACS PCI', 'NVI') must NOT silently outrank 'general' (both stay at 0
      so conflicting populations remain visible and fail closed instead of guessing).
    """
    ind_spec = 0
    if rule.indication and patient_indication:
        if rule.indication.strip().lower() == str(patient_indication).strip().lower():
            ind_spec = 2
    pop_spec = 0
    if rule.population and rule.population.strip().lower() not in ("general", "pediatric", "pediatrics", "adult", "adults"):
        if patient_ancestry and rule.population.strip().lower() == str(patient_ancestry).strip().lower():
            pop_spec = 2
    return (ind_spec, pop_spec)


def _rule_is_explicit_phenotype(rule: PgxRuleEntry) -> bool:
    """True when the rule carries an explicit phenotype condition (Task C).

    Explicit = condition_spec with type phenotype_in, a conditions list
    whose items carry phenotypes, or a phenotypes mapping. Allele-level
    rules have no such condition and match via the allele/genotype-string
    fallback.
    """
    cond = rule.condition_spec if isinstance(rule.condition_spec, dict) else None
    if not cond:
        return False
    if cond.get("type") == "phenotype_in":
        return True
    conditions = cond.get("conditions")
    if isinstance(conditions, list) and any(
        isinstance(c, dict) and c.get("phenotypes") for c in conditions
    ):
        return True
    phenos = cond.get("phenotypes")
    if isinstance(phenos, dict) and any(str(v).strip() for v in phenos.values()):
        return True
    if isinstance(phenos, list) and phenos:
        return True
    return False


def _filter_superset_rules(hits):
    """Task C(1): drop any hit whose gene set is a strict subset of another hit's.

    All hits already matched every required gene, so a strict-superset
    multi-gene rule (all phenotypes matched) overrides subset rules.
    Incomparable (disjoint/overlapping) maximal sets are all kept.
    """
    if len(hits) <= 1:
        return hits
    gene_sets = {
        id(h[0]): {str(g).lower() for g in _rule_condition_genes(h[0])}
        for h in hits
    }
    kept = []
    for h in hits:
        gs = gene_sets[id(h[0])]
        dominated = any(
            other is not h and gs < gene_sets[id(other[0])]
            for other in hits
        )
        if not dominated:
            kept.append(h)
    return kept or hits


def _filter_explicit_over_allele(hits):
    """Task C(2): within each gene set, explicit phenotype rules override
    allele-level (fallback-matcher) rules for the same gene/drug."""
    if len(hits) <= 1:
        return hits
    by_geneset: dict[frozenset, list] = {}
    for h in hits:
        by_geneset.setdefault(
            frozenset(str(g).lower() for g in _rule_condition_genes(h[0])), []
        ).append(h)
    kept: list = []
    for group in by_geneset.values():
        explicit = [h for h in group if _rule_is_explicit_phenotype(h[0])]
        kept.extend(explicit if explicit else group)
    return kept or hits


COMPLEMENTARY_KEY_PAIRS = (
    frozenset({"TOXICITY", "REDUCE"}),
    frozenset({"LACK OF EFFICACY", "INCREASE"}),
)


def _complementary_applies(filtered, complementary_keys_policy: bool) -> bool:
    """Task C2: TOXICITY+REDUCE / LACK OF EFFICACY+INCREASE from the same
    population/indication context are complementary (decision stands with
    the more severe key as headline, both directives listed)."""
    if not complementary_keys_policy or not filtered:
        return False
    keys = {r.recommendation_key for r, _rs, _pl in filtered}
    if keys not in COMPLEMENTARY_KEY_PAIRS:
        return False
    if len({str(r.population or "").strip().lower() for r, _rs, _pl in filtered}) != 1:
        return False
    if len({str(r.indication or "").strip().lower() for r, _rs, _pl in filtered}) != 1:
        return False
    return True


def _phenotype_constraint_sets(rule: PgxRuleEntry) -> dict[str, frozenset[str]]:
    """Per-gene allowed phenotype sets for specificity comparison (Task C).

    Sources: condition_spec phenotypes mapping / conditions lists, composite
    'GENE:phenotype' strings, else normalized_phenotypes on the rule gene.
    Values are lowercased phenotype tokens (split on ';' inside a value).
    """
    out: dict[str, set[str]] = {}

    def _add(gene: str, values) -> None:
        gs = str(gene or "").strip().lower()
        if not gs:
            return
        for v in values or ():
            for tok in str(v).split(";"):
                tok = tok.strip().lower()
                if tok:
                    out.setdefault(gs, set()).add(tok)

    cond = rule.condition_spec if isinstance(rule.condition_spec, dict) else {}
    phenos = cond.get("phenotypes")
    if isinstance(phenos, dict):
        for g, p in phenos.items():
            _add(str(g), [p] if not isinstance(p, (list, tuple)) else list(p))
    for sub in (cond.get("conditions") or []):
        if isinstance(sub, dict) and sub.get("gene"):
            vals = sub.get("phenotypes") or ([sub.get("phenotype")] if sub.get("phenotype") else [])
            _add(str(sub["gene"]), vals)
    if cond.get("type") == "phenotype_in" and cond.get("gene"):
        _add(str(cond["gene"]), cond.get("phenotypes") or [])
    if not out:
        for g, p in _rule_gene_constraints(rule).items():
            _add(g, [p])
    if not out and rule.normalized_phenotypes:
        _add(rule.gene_symbol, list(rule.normalized_phenotypes))
    return {g: frozenset(v) for g, v in out.items()}


def _filter_narrower_over_broader(hits):
    """Task C: within the same gene set, a rule whose per-gene phenotype
    constraints are strict subsets of another rule's overrides the broader
    rule (e.g. CYP2C9 Poor only beats CYP2C9 any-phenotype)."""
    if len(hits) <= 1:
        return hits
    by_geneset: dict[frozenset, list] = {}
    for h in hits:
        by_geneset.setdefault(
            frozenset(str(g).lower() for g in _rule_condition_genes(h[0])), []
        ).append(h)
    kept: list = []
    for group in by_geneset.values():
        if len(group) == 1:
            kept.extend(group)
            continue
        constraints = {id(h[0]): _phenotype_constraint_sets(h[0]) for h in group}
        for h in group:
            mine = constraints[id(h[0])]
            # h is broader (dominated) when another rule's constraints are
            # subsets of h's for every gene and strictly narrower somewhere.
            dominated = False
            for other in group:
                if other is h:
                    continue
                theirs = constraints[id(other[0])]
                if set(mine.keys()) != set(theirs.keys()):
                    continue
                if all(theirs[g] <= mine[g] for g in mine) and any(
                    theirs[g] < mine[g] for g in mine
                ):
                    dominated = True
                    break
            if not dominated:
                kept.append(h)
    return kept or hits


def _select_matched_rules(
    hits, patient_indication, patient_ancestry,
    complementary_keys_policy: bool = False,
    specificity_precedence_policy: bool = False,
):
    """Select matched rules by specificity, combined multi-gene precedence, and cross-gene override.

    Precedence order:
    1. Highest (indication, population) specificity (Round 14).
    2. Explicit multi-gene combined rules (len(genes) >= 2, e.g. CPIC 2022 Statin Tables 5 & 6)
       take precedence over single-gene rules when matched.
    3. Task C: strict-superset gene-set rules override subset rules; explicit
       phenotype rules override allele-level fallback rules (same gene set).
    4. Task B agreement: all remaining rules sharing one recommendation key
       stand together (every rule id/source listed on the row).
    5. Task B cross-gene: actionable keys override STANDARD from another gene;
       differing actionable keys across genes with no combined rule are
       withheld and listed. Same-gene conflicts remain withheld.
    6. All remaining conflicts are withheld with NO decision and listed.
    """
    if not hits:
        return hits, []
    best = max(_rule_specificity(r, patient_indication, patient_ancestry) for r, _rs, _pl in hits)
    filtered = [h for h in hits if _rule_specificity(h[0], patient_indication, patient_ancestry) == best]

    # Prefer explicit multi-gene combined rules over single-gene rules (e.g. Table 5 / Table 6)
    multi_gene = [h for h in filtered if len(_rule_condition_genes(h[0])) >= 2]
    if multi_gene:
        filtered = multi_gene

    # Task C precedence (generic, synthetic-tested):
    # (1) strict-superset multi-gene rules override subset rules;
    # (2) explicit phenotype rules override allele-level rules (same gene set);
    # (3) anything still disagreeing is withheld as a conflict below.
    filtered = _filter_superset_rules(filtered)
    filtered = _filter_explicit_over_allele(filtered)
    if specificity_precedence_policy:
        filtered = _filter_narrower_over_broader(filtered)

    # Prefer DEV_AI_PREAUDITED_PENDING_CLINICAL_SIGNOFF rules over duplicate legacy rows
    # when both exist for the same (gene_set, population/indication) so pre-audited dev
    # rules activate cleanly instead of deadlocking as AMBIGUOUS_DIPLOTYPE.
    dev_preaudited = [
        h for h in filtered
        if getattr(h[0], "dev_release_status", None) == "DEV_AI_PREAUDITED_PENDING_CLINICAL_SIGNOFF"
    ]
    if dev_preaudited:
        filtered = dev_preaudited

    # Task B2 agreement rule: every remaining matched rule carries the same
    # recommendation key in the same population/indication context -> the
    # decision stands (dose-text differences do not manufacture a conflict).
    # Differing population/indication contexts remain withheld (Round 14/23
    # semantics preserved). All rule ids/sources stay listed on the row via
    # matched_rules serialization downstream.
    if (
        len({r.recommendation_key for r, _rs, _pl in filtered}) == 1
        and len({str(r.population or "").strip().lower() for r, _rs, _pl in filtered}) == 1
        and len({str(r.indication or "").strip().lower() for r, _rs, _pl in filtered}) == 1
    ):
        return filtered, []

    # When multiple indications/populations share the exact same actionable recommendation
    # key (e.g. Clopidogrel CYP2C19 PM -> LACK OF EFFICACY across CVI ACS PCI / non-ACS / NVI,
    # or Voriconazole adults vs pediatrics), pick the highest-acuity / adult-default entry
    # rather than returning Indeterminate with zero guidance.
    _uniq_keys = {r.recommendation_key for r, _rs, _pl in filtered}
    if len(_uniq_keys) == 1 and next(iter(_uniq_keys)) in ACTIONABLE_RECOMMENDATION_KEYS:
        _acuity_order = {"cvi acs pci": 0, "adults": 1, "general": 2, "cvi non-acs non-pci": 3, "nvi": 4, "pediatrics": 5}
        filtered_sorted = sorted(
            filtered,
            key=lambda h: (
                0 if getattr(h[0], "dev_release_status", None) == "DEV_AI_PREAUDITED_PENDING_CLINICAL_SIGNOFF" else 1,
                _acuity_order.get(str(h[0].population or "general").strip().lower(), 3),
                _is_rule_priority_key(h[0]),
            ),
        )
        return filtered_sorted[:1], []

    sigs = {(r.tier, (r.dose_directive or r.action or "")) for r, _rs, _pl in filtered}
    if len(sigs) <= 1:
        return filtered, []

    gene_sets = {tuple(sorted(g.lower() for g in _rule_condition_genes(r))) for r, _rs, _pl in filtered}
    # Same gene set disagreeing on (tier, dose text): true conflict -> withhold!
    # (Task C2 complementary pairs stand instead when the policy is ON.)
    if len(gene_sets) == 1:
        if _complementary_applies(filtered, complementary_keys_policy):
            return filtered, []
        return [], filtered

    # Different genes (Task B3): an actionable key overrides STANDARD from
    # another gene; any other cross-gene conflict (differing actionable keys
    # with no combined rule) is withheld and listed with both rule texts.
    actionable = [h for h in filtered if h[0].recommendation_key in ACTIONABLE_RECOMMENDATION_KEYS]
    if actionable:
        act_gene_sets = {tuple(sorted(g.lower() for g in _rule_condition_genes(r))) for r, _rs, _pl in actionable}
        act_sigs = {(r.tier, (r.dose_directive or r.action or "")) for r, _rs, _pl in actionable}
        act_keys = {r.recommendation_key for r, _rs, _pl in actionable}
        if len(act_sigs) == 1:
            return actionable, []
        if len(act_keys) > 1 and len(act_gene_sets) > 1:
            if _complementary_applies(filtered, complementary_keys_policy):
                return filtered, []
            return [], filtered
        if len(act_gene_sets) == 1:
            return [], actionable
        # Same actionable key from different genes (agreement handled above
        # when no STANDARD row is present): most conservative rule leads,
        # every contributing hit stays visible in matched_rules.
        actionable.sort(key=lambda h: _is_rule_priority_key(h[0]))
        return actionable, []

    # Multiple different genes all Standard/Informational with slightly different phrasing:
    # if they span distinct populations, never silently pick the first row — keep all
    # applicable rows withheld in conflicts so their population labels stay visible.
    non_standard = [h for h in filtered if h[0].recommendation_key != "STANDARD"]
    if not non_standard:
        pops = {str(h[0].population or "general").strip().lower() for h in filtered}
        if len(pops) > 1:
            return [], filtered
        filtered.sort(key=lambda h: _is_rule_priority_key(h[0]))
        return [filtered[0]], []

    return [], filtered


def _evaluate_single_condition(
    gene_symbol: str,
    allowed_phenotypes: Iterable[str],
    gene_eval_by_lower: dict[str, dict[str, Any]],
    catalog: Phase2ReferenceCatalog,
    *,
    required_activity_score: Optional[str] = None,
) -> tuple[bool, Optional[str]]:
    ge = gene_eval_by_lower.get(gene_symbol.lower())
    if not ge or ge["state"] != "called":
        return False, None
    if required_activity_score is not None and str(required_activity_score).strip().lower() not in ("", "n/a"):
        as_req = str(required_activity_score).strip()
        if ge.get("lookup_method") == "activity_score" and ge.get("activity_score") is not None:
            actual_as = float(ge["activity_score"])
            if as_req.startswith(("≥", ">=")):
                thresh = float(as_req.lstrip("≥>=").strip())
                if actual_as < thresh:
                    return False, None
            elif as_req.startswith(("≤", "<=")):
                thresh = float(as_req.lstrip("≤<=").strip())
                if actual_as > thresh:
                    return False, None
            else:
                try:
                    if abs(actual_as - float(as_req)) > 1e-6:
                        return False, None
                except ValueError:
                    pass
    canon_pheno = ge["effective_phenotype"]
    candidates: set[str] = set()
    if canon_pheno and not canon_pheno.startswith("Indeterminate"):
        candidates.add(canon_pheno.lower())
    # Round 17 (1): HLA-B*57:01 proxy - caller phenotype is Indeterminate (genotype-key
    # labels do not match), but the called proxy allele synthesises *57:01 pos/neg status.
    if "proxy" in gene_symbol.lower():
        _names = [str(n).lower() for n in (ge.get("called_allele_names") or [])]
        if any(n == "proxy" for n in _names):
            candidates.add("*57:01 positive")
        elif _names:
            candidates.add("*57:01 negative")
    if not candidates:
        return False, None
    for rp in catalog.phenotype_aliases.get((gene_symbol.lower(), canon_pheno.lower()), []):
        candidates.add(rp.lower())
    allowed = {str(p).strip().lower() for p in allowed_phenotypes if str(p).strip()}
    overlap = candidates & allowed
    if overlap:
        return True, f"{gene_symbol}:{sorted(overlap)[0]}"
    return False, None


def _rule_matches_gene_result(
    rule: PgxRuleEntry,
    gene_eval_by_lower: dict[str, dict[str, Any]],
    catalog: Phase2ReferenceCatalog,
    conversion: SampleConversionResult,
    *,
    patient_age: Optional[float] = None,
    patient_ancestry: Optional[str] = None,
    patient_indication: Optional[str] = None,
) -> tuple[bool, Optional[str], str]:
    """Evaluate a single rule across its gene(s) and patient population, checking aliases and multi-gene condition_spec."""
    pop_ok, pop_label = _rule_matches_patient_population(rule, patient_age, patient_ancestry)
    if not pop_ok:
        return False, None, ""
    # Round 14 (1): a rule carrying an indication matches only that indication
    # when the patient's indication is known; unknown indication is handled at
    # selection time via specificity/conflict (never severity).
    if patient_indication and rule.indication and rule.indication.strip().lower() != str(patient_indication).strip().lower():
        return False, None, ""

    gene_eval = gene_eval_by_lower.get(rule.gene_symbol.lower())
    if not gene_eval or gene_eval["state"] != "called":
        return False, None, ""

    # 1. Explicit condition_spec (single-gene or multi-gene AND)
    if rule.condition_spec:
        ctype = str(rule.condition_spec.get("type") or "").lower()
        if ctype == "phenotype_in":
            target_gene = str(rule.condition_spec.get("gene") or rule.gene_symbol)
            hit, desc = _evaluate_single_condition(
                target_gene, rule.condition_spec.get("phenotypes") or [], gene_eval_by_lower, catalog
            )
            if hit:
                return True, f"condition_spec.phenotype_in ({desc})", pop_label
            _ph_list = rule.condition_spec.get("phenotypes") or []
            if any(str(p).strip() for p in _ph_list):
                return False, None, ""
            # Round 17 (1): blank phenotype_in list (draft data gap, e.g. abacavir
            # proxy rules) falls through to normalized_phenotypes matching below.
        if ctype in ("all", "and"):
            # Round 14 (2): accept both the engine conditions-list format and the
            # draft format {genes:[...], lookupkey:{gene:pheno}, phenotypes:{...},
            # activityscore:{gene:as}}; every listed gene must match.
            _conds = rule.condition_spec.get("conditions")
            if not isinstance(_conds, list):
                _lk = rule.condition_spec.get("lookupkey") if isinstance(rule.condition_spec.get("lookupkey"), dict) else {}
                _ph = rule.condition_spec.get("phenotypes") if isinstance(rule.condition_spec.get("phenotypes"), dict) else {}
                _asc = rule.condition_spec.get("activityscore") if isinstance(rule.condition_spec.get("activityscore"), dict) else {}
                _conds = []
                for _g in (rule.condition_spec.get("genes") or []):
                    _v = _ph.get(_g, _lk.get(_g))
                    if _v is None:
                        continue
                    _conds.append({"gene": _g, "phenotypes": [_v], "activityscore": _asc.get(_g)})
            if not _conds:
                return False, None, ""
            parts_desc = []
            for sub in _conds:
                if not isinstance(sub, dict) or not sub.get("gene"):
                    return False, None, ""
                hit, desc = _evaluate_single_condition(
                    str(sub["gene"]),
                    sub.get("phenotypes") or [],
                    gene_eval_by_lower,
                    catalog,
                    required_activity_score=sub.get("activityscore"),
                )
                if not hit or not desc:
                    return False, None, ""
                parts_desc.append(desc)
            # Modifiers never block: include only when the modifier gene is called.
            for sub in (rule.condition_spec.get("modifiers") or []):
                if not isinstance(sub, dict) or not sub.get("gene"):
                    continue
                mgene = str(sub["gene"])
                m_phenos = sub.get("phenotypes") or []
                if m_phenos:
                    m_hit, m_desc = _evaluate_single_condition(mgene, m_phenos, gene_eval_by_lower, catalog)
                    if m_hit and m_desc:
                        parts_desc.append(f"{m_desc} (modifier)")
                else:
                    mge = gene_eval_by_lower.get(mgene.lower())
                    if mge and mge["state"] == "called":
                        parts_desc.append(f"{mgene}:called (modifier)")
            return True, f"condition_spec.all ({' & '.join(parts_desc)})", pop_label

    # 2. normalized_phenotypes JSON list / split + phenotype_aliases
    hit_np, desc_np = _evaluate_single_condition(
        rule.gene_symbol, rule.normalized_phenotypes, gene_eval_by_lower, catalog
    )
    if hit_np and desc_np:
        return True, f"normalized_phenotypes ({desc_np})", pop_label

    # 3. Explicit allele/genotype string matcher
    allele_match = _matches_allele_or_genotype_string(rule.allele_or_phenotype, gene_eval, conversion)
    if allele_match is True:
        return True, f"allele_or_genotype_matcher ({rule.allele_or_phenotype})", pop_label

    return False, None, ""


def _canonical_decision_label(tier: Optional[str]) -> Optional[str]:
    if not tier:
        return None
    low = str(tier).strip().lower()
    if low == "toxicity":
        return "Toxicity"
    if low in ("inefficacy", "lack of efficacy", "lack of efficiency"):
        return "Lack of Efficacy"
    if low in ("increased dose", "increase", "increase dose"):
        return "Increased Dose"
    if low in ("reduced dose", "decreased dose", "decrease dose", "reduce"):
        return "Decreased Dose"
    if low.startswith("standard"):
        return "Standard"
    return None


def _evidence_level_label(mr: dict[str, Any]) -> str:
    """Phase 2 item 7: evidence column shows CPIC level A/B/C/D, never 'Actionable'."""
    lvl = str(mr.get("cpic_level") or "").strip().upper()
    if lvl in ("A", "B", "C", "D", "A/B", "B/C", "C/D"):
        return f"CPIC {lvl}"
    ev = str(mr.get("evidence_level") or "").strip()
    m = re.search(r"Level\s*([A-D])\b", ev, re.IGNORECASE)
    if m:
        return f"CPIC {m.group(1).upper()}"
    if ev and ev.lower() != "actionable":
        return ev
    return ""


def _shared_gene_summary(related_genes: Sequence[str], gene_by_lower: dict[str, dict[str, Any]]) -> str:
    parts: list[str] = []
    for gs in related_genes or ():
        gr = gene_by_lower.get(str(gs).lower())
        if not gr:
            parts.append(str(gs))
            continue
        if gr.get("state") in ("called", "called_limited"):
            dip = gr.get("display_diplotype") or gr.get("diplotype") or ""
            ph = gr.get("display_phenotype") or gr.get("phenotype") or ""
            parts.append(f"{gs}: {dip} ({ph})".strip())
        elif gr.get("encoding_unverified") and gr.get("provisional_diplotype"):
            parts.append(
                f"{gs}: {gr['provisional_diplotype']} ({gr.get('provisional_phenotype') or ''} — provisional, encoding not verified)"
            )
        elif gr.get("detected_variant_summary"):
            # Compaction (Phase 2 item 10): keep the carrier finding clause,
            # reference Section 4 for the full incomplete-call detail.
            _first = str(gr["detected_variant_summary"]).split(";")[0].strip()
            parts.append(f"{gs}: {_first} (see Section 4)")
        else:
            parts.append(str(gs))
    return " · ".join(parts)


def _rule_requires_hla_genes(
    rule_genes: Sequence[str],
    condition_spec: Optional[dict[str, Any]] = None,
) -> list[str]:
    """Return all required HLA-* gene symbols for a rule (generic, never drug-hardcoded)."""
    found: list[str] = []
    seen: set[str] = set()
    for g in rule_genes or ():
        gs = str(g or "").strip()
        if gs.upper().startswith("HLA-") and gs.lower() not in seen:
            found.append(gs)
            seen.add(gs.lower())
    if isinstance(condition_spec, dict):
        for g in (condition_spec.get("hla_alleles_required") or ()):
            gs = str(g or "").strip()
            if gs.upper().startswith("HLA-") and gs.lower() not in seen:
                found.append(gs)
                seen.add(gs.lower())
    return found


def apply_direct_hla_guard(
    drug_entry: dict[str, Any],
    gene_eval_by_lower: dict[str, dict[str, Any]],
    required_hla_genes: Sequence[str],
    *,
    force_required: bool = False,
) -> bool:
    """Fail closed to DIRECT_HLA_TYPING_REQUIRED if any required HLA-* gene lacks direct typing.

    Returns True when the drug was blocked (caller should skip rule matching).
    """
    hla_list = [str(g).strip() for g in required_hla_genes if str(g or "").strip().upper().startswith("HLA-")]
    if not hla_list and not force_required:
        return False

    def _is_direct_called(gene_sym: str) -> bool:
        gl = gene_sym.lower().strip()
        if gl.endswith(" proxy"):
            base_gl = gl[:-6].strip()
            base_ge = gene_eval_by_lower.get(base_gl)
            return bool(base_ge and base_ge.get("state") == "called" and not base_ge.get("is_proxy_gene"))
        ge = gene_eval_by_lower.get(gl)
        # Also match allele-specific HLA-B*15:02 against locus HLA-B if directly typed
        if ge is None and "*" in gl:
            ge = gene_eval_by_lower.get(gl.split("*", 1)[0])
        return bool(ge and ge.get("state") == "called" and not ge.get("is_proxy_gene"))

    missing_or_proxy = [hg for hg in hla_list if not _is_direct_called(hg)]
    if not missing_or_proxy and not (force_required and not hla_list):
        return False

    label = ", ".join(missing_or_proxy or ["HLA alleles"])
    drug_entry["state"] = "Indeterminate"
    drug_entry["audit_state"] = "Indeterminate"
    drug_entry["tier"] = None
    drug_entry["reason"] = (
        f"Direct HLA typing required ({label}); "
        "tag SNPs in a generic genotype file are ancestry-dependent and cannot be used to infer HLA alleles."
    )
    drug_entry["reason_code"] = "DIRECT_HLA_TYPING_REQUIRED"
    drug_entry["reason_text"] = get_reason_text("DIRECT_HLA_TYPING_REQUIRED")
    drug_entry["required_hla_genes"] = hla_list
    return True


# Data-driven pediatric age-contraindication and adolescent caution rules
# (not hardcoded in UI/PDF renderers).
PEDIATRIC_AGE_CONTRAINDICATIONS: dict[str, dict[str, Any]] = {
    "codeine": {
        "min_age_years": 12.0,
        "message": "label contraindication in children under 12; verify current prescribing information",
        "caution_min_age_years": 12.0,
        "caution_max_age_years": 18.0,
        "caution_message": "Prescribing information advises caution in adolescents with added respiratory risk factors; verify current labeling.",
    },
    "tramadol": {
        "min_age_years": 12.0,
        "message": "label contraindication in children under 12; verify current prescribing information",
        "caution_min_age_years": 12.0,
        "caution_max_age_years": 18.0,
        "caution_message": "Prescribing information advises caution in adolescents with added respiratory risk factors; verify current labeling.",
    },
}


def apply_pediatric_drug_guard(
    drug_entry: dict[str, Any],
    patient_age: Optional[float],
    *,
    config: Optional[dict[str, dict[str, Any]]] = None,
) -> dict[str, Any]:
    """Enforce data-driven pediatric age contraindications on a drug evaluation dict.

    - Missing or invalid age (< 0, > 150, NaN/Inf) fails closed to 'More data needed'
      (three_state='Not assessed', reason_code='AGE_REQUIRED_PEDIATRIC_GUARD').
    - Age strictly below min_age_years never returns Standard; sets tier='Toxicity',
      pediatric_contraindication=True, and the configured prescribing warning.
    - Age >= min_age_years leaves the drug evaluation unchanged.
    """
    rules = config if config is not None else PEDIATRIC_AGE_CONTRAINDICATIONS
    dname = str(drug_entry.get("drug_name") or drug_entry.get("canonical_name") or "").strip().lower()
    spec = rules.get(dname)
    if not spec:
        return drug_entry

    min_age = float(spec["min_age_years"])
    msg = str(spec["message"])

    valid_age = (
        patient_age is not None
        and not isinstance(patient_age, bool)
        and isinstance(patient_age, (int, float))
        and math.isfinite(float(patient_age))
        and 0.0 <= float(patient_age) <= 150.0
    )
    if not valid_age:
        drug_entry["tier"] = None
        drug_entry["state"] = "Indeterminate"
        drug_entry["audit_state"] = "Indeterminate (age required for pediatric guard)"
        drug_entry["reason_code"] = "AGE_REQUIRED_PEDIATRIC_GUARD"
        drug_entry["reason_text"] = get_reason_text("AGE_REQUIRED_PEDIATRIC_GUARD")
        drug_entry["reason"] = "Valid patient age is required before evaluating this medication; verify current prescribing information."
        drug_entry["dose_directive"] = None
        drug_entry["pediatric_contraindication"] = False
        return drug_entry

    if float(patient_age) < min_age:
        cur_tier = _canonical_decision_label(drug_entry.get("tier"))
        if cur_tier is None or cur_tier == "Standard":
            drug_entry["tier"] = "Toxicity"
        drug_entry["state"] = "Actionable"
        drug_entry["audit_state"] = f"Pediatric contraindication (<{int(min_age)}y)"
        drug_entry["pediatric_contraindication"] = True
        drug_entry["reason_code"] = "PEDIATRIC_CONTRAINDICATION"
        drug_entry["reason_text"] = msg
        drug_entry["reason"] = msg
        existing_dir = str(drug_entry.get("dose_directive") or "").strip()
        if msg.lower() not in existing_dir.lower():
            drug_entry["dose_directive"] = f"{msg}" + (f" | {existing_dir}" if existing_dir else "")
        return drug_entry

    # Non-blocking adolescent caution band (e.g. ages 12 to 17 inclusive).
    c_min = spec.get("caution_min_age_years")
    c_max = spec.get("caution_max_age_years")
    c_msg = spec.get("caution_message")
    if c_min is not None and c_max is not None and c_msg:
        if float(c_min) <= float(patient_age) < float(c_max):
            drug_entry["pediatric_caution"] = True
            drug_entry["pediatric_caution_note"] = str(c_msg)
            existing_dir = str(drug_entry.get("dose_directive") or "").strip()
            if str(c_msg).lower() not in existing_dir.lower():
                drug_entry["dose_directive"] = (f"{existing_dir} | {c_msg}" if existing_dir else str(c_msg))

    return drug_entry


def _normalize_biological_sex(patient_fields: dict[str, Any]) -> Optional[str]:
    """Return validated biological sex ('male' | 'female') or None if absent/invalid."""
    raw = (
        patient_fields.get("biological_sex")
        or patient_fields.get("sex")
        or patient_fields.get("gender")
        or ""
    )
    val = str(raw).strip().lower()
    if val in ("male", "m", "xy"):
        return "male"
    if val in ("female", "f", "xx"):
        return "female"
    return None


_NON_CALLABLE_PHENOTYPE_TOKENS: tuple[str, ...] = ("variable", "indeterminate")


def _gene_is_non_callable(gr: Optional[dict[str, Any]]) -> bool:
    """True for any gene whose phenotype is Variable/Indeterminate or needs enzyme assay."""
    if not gr:
        return False
    if gr.get("requires_enzyme_assay"):
        return True
    ph = str(gr.get("display_phenotype") or gr.get("phenotype") or "").strip().lower()
    if ph in _NON_CALLABLE_PHENOTYPE_TOKENS:
        return True
    if any(tok == ph or ph.startswith(f"{tok} ") or ph.startswith(f"{tok}(") or f"({tok})" in ph for tok in _NON_CALLABLE_PHENOTYPE_TOKENS):
        return True
    return False


def _shared_three_state(
    drug: dict[str, Any],
    decision_label: Optional[str],
    gene_by_lower: dict[str, dict[str, Any]],
) -> str:
    """Three-state drug classification keeping normal_phenotype_policy=explicit.

    Returns:
    - decision_label when an explicit approved rule fired ('Standard' or actionable tier)
    - 'No guideline action on file' when required gene(s) are fully called with a callable
      phenotype and no approved dosing entry exists
    - 'Not assessed' when data is missing, blocked, unverified, awaiting review,
      requires enzyme assay, or any related gene has Variable/Indeterminate phenotype
    """
    if decision_label:
        return decision_label
    if drug.get("withheld_pending_verification") or drug.get("requires_enzyme_assay"):
        return "Not assessed"
    rc = str(drug.get("reason_code") or "").upper()
    if rc in (
        "REQUIRED_VARIANT_MISSING",
        "AMBIGUOUS_DIPLOTYPE",
        "GENE_NOT_ON_PANEL",
        "NOT_ASSAYABLE_VARIANT",
        "SEX_REQUIRED_X_LINKED",
        "DIRECT_HLA_TYPING_REQUIRED",
        "AGE_REQUIRED_PEDIATRIC_GUARD",
        "RULES_WITHHELD_DRAFT",
        "RULES_WITHHELD_NO_TIER",
    ):
        return "Not assessed"
    rel_genes = [str(g) for g in (drug.get("related_genes") or []) if g]
    if rel_genes:
        if any(_gene_is_non_callable(gene_by_lower.get(g.lower())) for g in rel_genes):
            return "Not assessed"
        if all(
            (gene_by_lower.get(g.lower()) or {}).get("state") in ("called", "called_limited")
            for g in rel_genes
        ):
            if drug.get("has_cpic_ab_pair"):
                return "Not assessed"
            return "No guideline action on file"
        return "Not assessed"
    if drug.get("has_cpic_ab_pair"):
        return "Not assessed"
    st = str(drug.get("state") or "").lower()
    if st.startswith("evidence only"):
        return "No guideline action on file"
    if rc == "NO_RULE_IN_KNOWLEDGE_BASE":
        return "No guideline action on file"
    return "Not assessed"


def _shared_status_label(drug: dict[str, Any], decision_label: Optional[str], three_state: Optional[str] = None) -> tuple[str, str]:
    """Clinician-facing status label and tone for Section 5 (shared UI & PDF)."""
    if decision_label:
        return decision_label, "decision"
    if drug.get("withheld_pending_verification"):
        return "Encoding unverified", "warning"
    if drug.get("requires_enzyme_assay"):
        return "More data needed", "warning"
    rc = str(drug.get("reason_code") or "").upper()
    if rc in ("SEX_REQUIRED_X_LINKED", "DIRECT_HLA_TYPING_REQUIRED", "AGE_REQUIRED_PEDIATRIC_GUARD", "REQUIRED_VARIANT_MISSING", "AMBIGUOUS_DIPLOTYPE"):
        return "More data needed", "warning"
    if rc in ("GENE_NOT_ON_PANEL", "NOT_ASSAYABLE_VARIANT"):
        return "Not on panel", "muted"
    if rc in ("RULES_WITHHELD_DRAFT", "RULES_WITHHELD_NO_TIER"):
        return "Awaiting review", "info"
    if drug.get("has_cpic_ab_pair"):
        return "Not covered by this knowledge base", "muted"
    if three_state == "Not assessed":
        return "More data needed", "warning"
    if three_state == "No guideline action on file":
        return "No guideline action on file", "info"
    st = str(drug.get("state") or "").lower()
    if st.startswith("evidence only"):
        return "No guideline action on file", "info"
    return "No guideline action on file", "neutral"


def _shared_blocker_text(drug: dict[str, Any], gene_by_lower: dict[str, dict[str, Any]]) -> str:
    if drug.get("withheld_pending_verification") and drug.get("unverified_rsids"):
        rel = [str(g) for g in (drug.get("related_genes") or [])]
        gname = rel[0] if rel else "required gene"
        return f"Verify how {gname} {', '.join(str(r) for r in drug['unverified_rsids'])} was encoded"
    if drug.get("requires_enzyme_assay"):
        return "Enzyme activity assay required to determine phenotype"
    rc = str(drug.get("reason_code") or "").upper()
    if rc == "SEX_REQUIRED_X_LINKED":
        return "Provide validated biological sex (male/female) for X-linked G6PD phenotype assignment"
    if rc == "AGE_REQUIRED_PEDIATRIC_GUARD":
        return "Valid patient age is required before evaluating this medication; verify current prescribing information"
    if rc == "DIRECT_HLA_TYPING_REQUIRED":
        req = drug.get("required_hla_genes") or [g for g in (drug.get("related_genes") or []) if str(g).upper().startswith("HLA-")]
        req_txt = ", ".join(str(x) for x in req) if req else "HLA alleles"
        return f"Provide direct HLA typing ({req_txt}); tag SNPs cannot be used to infer HLA alleles"
    for gs in (drug.get("related_genes") or []):
        gr = gene_by_lower.get(str(gs).lower())
        if not gr:
            continue
        if _gene_is_non_callable(gr):
            ph = gr.get("display_phenotype") or gr.get("phenotype") or "incomplete"
            if gr.get("requires_enzyme_assay"):
                return f"{gs} ({ph}): enzyme activity assay required to determine phenotype"
            return f"More data needed for {gs} ({ph} phenotype — cannot resolve to a callable class)"
        if gr.get("state") in ("called", "called_limited"):
            continue
        if int(gr.get("total_panel_snps") or 0) == 0:
            return "Gene not on this panel"
        missing = list(gr.get("missing_loci") or [])
        indet = list(gr.get("indeterminate_loci") or [])
        if indet and not missing:
            return f"Verify how {gs} {', '.join(indet)} was encoded"
        needed = missing + indet
        return f"Add {gs} {', '.join(needed)}" if needed else f"More data needed for {gs}"
    if rc == "RULES_WITHHELD_DRAFT":
        return "Draft clinical guidance in database; awaiting pharmacologist approval"
    if rc == "RULES_WITHHELD_NO_TIER":
        return "Draft guidance present; dosing classification pending clinical review"
    if drug.get("has_cpic_ab_pair"):
        return "CPIC Level A/B gene-drug pair exists, but no approved guideline entry is active in this knowledge base release"
    st = str(drug.get("state") or "").lower()
    if st.startswith("evidence only"):
        return "Phenotype called; no approved guideline action on file for this phenotype"
    if rc == "NO_RULE_IN_KNOWLEDGE_BASE":
        return "No approved guideline action on file in active knowledge base release"
    return "—"


def build_shared_report_model(payload: dict[str, Any]) -> dict[str, Any]:
    """Build the single shared Section 4 + 12-Specialty Table model for UI & PDF."""
    gene_by_lower = {
        str(g.get("gene_symbol") or "").lower(): g
        for g in (payload.get("gene_results") or payload.get("consolidated_gene_results") or [])
        if g.get("gene_symbol")
    }
    drug_by_id = {}
    for d in (payload.get("drug_results") or []):
        if d.get("canonical_drug_id") is not None:
            drug_by_id[str(d["canonical_drug_id"])] = d
        if d.get("drug_name"):
            drug_by_id[str(d["drug_name"]).lower()] = d

    decision_rank = {"Toxicity": 0, "Lack of Efficacy": 1, "Increased Dose": 2, "Decreased Dose": 3, "Standard": 4}

    def _row_for(drug: dict[str, Any]) -> dict[str, Any]:
        dec = _canonical_decision_label(drug.get("tier"))
        three_state = _shared_three_state(drug, dec, gene_by_lower)
        status_label, status_tone = _shared_status_label(drug, dec, three_state)
        rel_genes = list(dict.fromkeys(
            [str(g) for g in (drug.get("related_genes") or []) if g]
            + [str(g) for mr in (drug.get("matched_rules") or []) for g in (mr.get("required_genes") or [mr.get("gene_symbol")]) if g]
        ))
        first_mr = (drug.get("matched_rules") or [None])[0]
        directive = ""
        if dec:
            raw_dir = drug.get("dose_directive") or (first_mr.get("dose_directive") if first_mr else None) or (first_mr.get("action") if first_mr else None) or ""
            directive = re.sub(r"^\[[^\]]+\]\s*", "", str(raw_dir)).strip()
        blocker = "" if dec else _shared_blocker_text(drug, gene_by_lower)
        _preview_tag = str(drug.get("preview_tag") or "")
        _enc_notice = str(drug.get("encoding_notice") or "")
        if dec and _preview_tag and _preview_tag not in directive:
            directive = (directive + f" [{_preview_tag}]").strip()
        if dec and _enc_notice and _enc_notice.lower() not in directive.lower():
            directive = (directive + f" ({_enc_notice})").strip()
        src_parts = []
        if first_mr:
            if first_mr.get("source_authority"):
                src_parts.append(str(first_mr["source_authority"]))
            _ev_label = _evidence_level_label(first_mr)
            if _ev_label:
                src_parts.append(_ev_label)
        _fg_disp = [str(drug.get("firing_gene"))] if drug.get("firing_gene") else rel_genes
        return {
            "canonical_drug_id": drug.get("canonical_drug_id"),
            "drug_name": drug.get("drug_name") or drug.get("canonical_name") or "",
            "drug_class": drug.get("drug_class") or "",
            "related_genes": rel_genes,
            "firing_gene": drug.get("firing_gene") or drug.get("primary_gene"),
            "gene_summary": _shared_gene_summary(_fg_disp, gene_by_lower),
            "decision_label": dec,
            "three_state": three_state,
            "status_label": (
                "Indeterminate — Cannot Determine Dosing"
                if str(drug.get("state") or "") == "Indeterminate"
                else status_label
            ),
            "status_tone": status_tone,
            "tier": drug.get("tier"),
            "directive_text": directive if dec else blocker,
            "source_label": (
                (
                    f"{first_mr.get('source_authority') or 'CPIC'} · CPIC Level {str(drug.get('cpic_level')).replace('Level', '').strip()}"
                    if drug.get("cpic_level") and first_mr
                    else (" · ".join(src_parts) if src_parts else ("CPIC / DPWG / FDA" if dec else "—"))
                )
            ),
            "source_version": (first_mr.get("source_version") if first_mr else None) or "",
            "preview_tag": _preview_tag,
            "is_preview_result": bool(drug.get("is_preview_result")),
            "encoding_notice": _enc_notice,
        }

    section4_rows = [
        _row_for(d)
        for d in (payload.get("drug_results") or [])
        if _canonical_decision_label(d.get("tier"))
    ]
    section4_rows.sort(key=lambda r: (decision_rank.get(r["decision_label"], 9), r["drug_name"].lower()))

    specialty_tables: list[dict[str, Any]] = []
    for sp in sorted(payload.get("specialty_directory") or [], key=lambda x: (x.get("sort_order", 999), str(x.get("specialty_name") or ""))):
        raw_items = sp.get("drugs") or sp.get("items") or []
        rows = []
        for it in raw_items:
            full = (
                drug_by_id.get(str(it.get("canonical_drug_id") or ""))
                or drug_by_id.get(str(it.get("drug_name") or it.get("canonical_name") or "").lower())
                or it
            )
            rows.append(_row_for(full))
        rows.sort(key=lambda r: (0 if r["decision_label"] else 1, decision_rank.get(r["decision_label"] or "", 9), r["drug_name"].lower()))
        dec_cnt = sum(1 for r in rows if r["decision_label"] and not r.get("is_preview_result"))
        specialty_tables.append({
            "specialty_id": sp.get("specialty_id") or sp.get("specialty_name"),
            "specialty_name": sp.get("specialty_name") or sp.get("specialty_id") or "General",
            "sort_order": sp.get("sort_order", 999),
            "screened_count": len(rows),
            "with_decision_count": dec_cnt,
            "rows": rows,
        })

    return {
        "section4_actionable_summary": section4_rows,
        "specialty_tables": specialty_tables,
    }


def _display_diplotype(gene_symbol: str, diplotype: Optional[str]) -> Optional[str]:
    """Item 7 display-only diplotype formats (canonical diplotype unchanged).

    VKORC1 allele names are genotype fragments (GG/A) -> "-1639 G/A (rs9923231)".
    ABCG2 star diplotypes get their c./rs. annotation appended.
    """
    if not diplotype:
        return diplotype
    gene = str(gene_symbol or "").upper()
    if gene == "VKORC1":
        parts = []
        for part in str(diplotype).split("/"):
            p = part.strip().upper()
            if p == "GG":
                p = "G"
            parts.append(p)
        # Reference allele (G) first, matching CPIC -1639 notation order.
        parts_sorted = sorted(parts, key=lambda x: (0 if x == "G" else 1, x))
        return f"-1639 {'/'.join(parts_sorted)} (rs9923231)"
    if gene == "ABCG2" and "*" in str(diplotype):
        # Phase 2 item 6: ABCG2 displays as c.421 notation, no star alleles.
        # *1 = reference C, *2 = variant A at c.421 (rs2231142).
        _parts = [p.strip() for p in str(diplotype).split("/")]
        _base = {"*1": "C", "*2": "A"}
        if len(_parts) == 2 and all(p in _base for p in _parts):
            b1, b2 = _base[_parts[0]], _base[_parts[1]]
            if b1 == b2:
                return f"c.421{b1}/{b2}"
            return "c.421C>A"
        return f"{diplotype} (c.421C>A, rs2231142)"
    return diplotype


def _rule_modifier_genes(rule: PgxRuleEntry) -> list[str]:
    """Genes that modify a decision when called but never block it (condition_spec.modifiers)."""
    genes: list[str] = []
    if rule.condition_spec:
        for sub in (rule.condition_spec.get("modifiers") or []):
            if isinstance(sub, dict) and sub.get("gene"):
                sg = str(sub["gene"]).strip()
                if sg.lower() not in {g.lower() for g in genes}:
                    genes.append(sg)
    return genes


_COMPOSITE_SEGMENT_RE = re.compile(r"^\s*([A-Z][A-Z0-9\-\*]{1,})\s*:\s*(\S.*)$")


def _parse_composite_constraints(text: str) -> dict[str, str]:
    """Parse 'GENE:phenotype; GENE:phenotype' composite strings (Task B1).

    Returns {GENE: phenotype} for segments that look like gene constraints;
    empty dict when the string is not composite.
    """
    out: dict[str, str] = {}
    for seg in str(text or "").split(";"):
        m = _COMPOSITE_SEGMENT_RE.match(seg.strip())
        if m and " " not in m.group(1):
            out[m.group(1).strip()] = m.group(2).strip()
    return out


def _rule_gene_constraints(rule: PgxRuleEntry) -> dict[str, str]:
    """Per-gene phenotype constraints implied by a rule (Task B1).

    Sources, in order: condition_spec phenotypes mapping / conditions list,
    then composite 'GENE:phenotype; ...' strings in allele_or_phenotype or
    normalized_phenotypes. Used so strict-superset precedence recognizes
    combined multi-gene rules encoded as composite strings.
    """
    out: dict[str, str] = {}
    cond = rule.condition_spec if isinstance(rule.condition_spec, dict) else {}
    phenos = cond.get("phenotypes")
    if isinstance(phenos, dict):
        for g, p in phenos.items():
            if str(g).strip() and str(p).strip():
                out[str(g).strip()] = str(p).strip()
    for sub in (cond.get("conditions") or []):
        if isinstance(sub, dict) and sub.get("gene"):
            vals = sub.get("phenotypes") or ([sub.get("phenotype")] if sub.get("phenotype") else [])
            joined = ";".join(str(v) for v in vals if str(v).strip())
            if joined:
                out[str(sub["gene"]).strip()] = joined
    if not out:
        for source in [rule.allele_or_phenotype or "", *list(rule.normalized_phenotypes or ())]:
            parsed = _parse_composite_constraints(str(source))
            if len(parsed) > 1 or (parsed and rule.gene_symbol.strip().lower() not in {g.lower() for g in parsed}):
                out.update(parsed)
                if out:
                    break
    return out


def _rule_condition_genes(rule: PgxRuleEntry) -> list[str]:
    genes = [rule.gene_symbol]
    if rule.condition_spec:
        for _g in (rule.condition_spec.get("genes") or []):
            if str(_g).strip() and str(_g).strip() not in genes:
                genes.append(str(_g).strip())
        cg = rule.condition_spec.get("gene")
        if isinstance(cg, str) and cg.strip() and cg.lower() not in {g.lower() for g in genes}:
            genes.append(cg.strip())
        for sub in (rule.condition_spec.get("conditions") or []):
            if isinstance(sub, dict) and sub.get("gene"):
                sg = str(sub["gene"]).strip()
                if sg.lower() not in {g.lower() for g in genes}:
                    genes.append(sg)
    # Task B1: composite 'GENE:phenotype; ...' strings contribute their genes.
    for _g in _rule_gene_constraints(rule):
        if _g.lower() not in {g.lower() for g in genes}:
            genes.append(_g)
    return genes


def _collect_annotation_evidence(
    drug_name: str,
    catalog: Phase2ReferenceCatalog,
    gene_eval_by_lower: dict[str, dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[str]]:
    key = _norm_token(drug_name)
    evidences: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    annotated_genes: set[str] = set()
    master_gene_map = {g.lower(): g for g in catalog.coverage_catalog.genes}

    def _register_gene_tokens(raw_val: Any) -> None:
        if isinstance(raw_val, list):
            toks = raw_val
        else:
            toks = re.split(r"[;|,\s]+", str(raw_val or ""))
        for t in toks:
            tl = str(t or "").strip().lower()
            if tl in master_gene_map:
                annotated_genes.add(master_gene_map[tl])

    for item in catalog.cpic_annotations_by_drug.get(key, []):
        gid = f"cpic:{item['id']}"
        if gid not in seen_ids:
            seen_ids.add(gid)
            g = str(item.get("gene") or "")
            _register_gene_tokens(g)
            evidences.append(
                {
                    "provenance": "DATABASE",
                    "evidence_type": "annotation-level evidence, not a dosing rule",
                    "source_table": "cpic_genes_drugs",
                    "source_id": str(item["id"]),
                    "gene": g,
                    "cpic_level": item.get("cpic_level"),
                    "clinpgx_level": item.get("clinpgx_level_of_evidence"),
                    "fda_label": item.get("pgx_on_fda_label"),
                    "guideline_url": item.get("guideline"),
                    "pmids": item.get("cpic_publications_pmid"),
                    **_license_meta("CPIC", catalog.licenses_by_source_key),
                }
            )
    # Also recognize algorithm-dosed multi-gene drugs via CPIC gene-drug pairs when ClinPGx tables disabled
    is_algorithm_guideline = len(annotated_genes) >= 3
    for g_ann in catalog.clinpgx_guidelines_by_drug.get(key, []):
        gid = f"clinpgx_guideline:{g_ann['guideline_id']}"
        if len(g_ann.get("related_genes") or []) >= 2 and g_ann.get("dosing_information"):
            is_algorithm_guideline = True
        _register_gene_tokens(g_ann.get("related_genes") or [])
        if gid not in seen_ids:
            seen_ids.add(gid)
            evidences.append(
                {
                    "provenance": "DATABASE",
                    "evidence_type": "annotation-level evidence, not a dosing rule",
                    "source_table": "clinpgx_guideline_annotations",
                    "source_id": str(g_ann["guideline_id"]),
                    "name": g_ann["name"],
                    "source": g_ann["source"],
                    "related_genes": g_ann["related_genes"],
                    **_license_meta(g_ann.get("source") or "ClinPGx", catalog.licenses_by_source_key, source_hint="clinpgx"),
                }
            )

    for lbl in catalog.clinpgx_labels_by_drug.get(key, []):
        gid = f"clinpgx_label:{lbl['pharmgkb_id']}"
        _register_gene_tokens(lbl.get("genes"))
        if gid not in seen_ids:
            seen_ids.add(gid)
            evidences.append(
                {
                    "provenance": "DATABASE",
                    "evidence_type": "annotation-level evidence, not a dosing rule",
                    "source_table": "clinpgx_drug_labels",
                    "source_id": str(lbl["pharmgkb_id"]),
                    "name": lbl["name"],
                    "source": lbl["source"],
                    "genes": lbl.get("genes"),
                    "testing_level": lbl.get("testing_level"),
                    **_license_meta("ClinPGx", catalog.licenses_by_source_key, source_hint=lbl.get("source")),
                }
            )

    for sum_a in catalog.clinpgx_summaries_by_drug.get(key, []):
        gid = f"clinpgx_summary:{sum_a['summary_annotation_id']}"
        _register_gene_tokens(sum_a.get("gene"))
        if gid not in seen_ids:
            seen_ids.add(gid)
            evidences.append(
                {
                    "provenance": "DATABASE",
                    "evidence_type": "annotation-level evidence, not a dosing rule",
                    "source_table": "clinpgx_summary_annotations",
                    "source_id": str(sum_a["summary_annotation_id"]),
                    "gene": sum_a.get("gene"),
                    "level_of_evidence": sum_a.get("level_of_evidence"),
                    "url": sum_a.get("url"),
                    **_license_meta("ClinPGx", catalog.licenses_by_source_key),
                }
            )

    # Multi-gene dosing algorithm annotation note (2.1: never print fabricated mg/day ranges)
    if (is_algorithm_guideline or len(annotated_genes) >= 3) and annotated_genes:
        gene_summaries = []
        all_called = True
        for ag in sorted(annotated_genes):
            ge = gene_eval_by_lower.get(ag.lower())
            if ge and ge["state"] == "called":
                gene_summaries.append(f"{ag}: {ge['diplotype']} ({ge['display_phenotype']})")
            else:
                all_called = False
                gene_summaries.append(f"{ag}: {ge['state'] if ge else 'not tested'}")
        evidences.append(
            {
                "provenance": "DATABASE",
                "evidence_type": "annotation-level evidence, not a dosing rule",
                "source_table": "cpic_genes_drugs",
                "source_id": "algorithm-guidance",
                "algorithm_genes_all_called": all_called,
                "gene_genotypes": gene_summaries,
                "guidance_note": "CPIC recommends a validated dosing algorithm (genotype plus clinical factors)",
                **_license_meta("CPIC", catalog.licenses_by_source_key),
            }
        )

    return evidences, sorted(annotated_genes)


def _compute_content_sha256(deterministic_core: dict[str, Any]) -> str:
    canonical = json.dumps(deterministic_core, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def evaluate_sample_pgx(
    conversion: SampleConversionResult,
    catalog: Phase2ReferenceCatalog,
    *,
    medications: Sequence[str] = (),
    patient_fields: Optional[dict[str, Any]] = None,
    include_unreviewed_drafts: bool = False,
    unverified_encoding_policy: str = "declared_with_warning",
    min_callable_sets: Optional[dict[str, MinCallableSet]] = None,
    complementary_keys_policy: Optional[bool] = None,
    specificity_precedence_policy: Optional[bool] = None,
    external_assays: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Run full Phase 2 PGx evaluation (deterministic, DB-first, no PDF, no network)."""
    unverified_encoding_policy = str(unverified_encoding_policy or "declared_with_warning").strip().lower()
    if unverified_encoding_policy not in ("declared_with_warning", "provisional_only"):
        raise ValueError(
            f"Invalid unverified_encoding_policy {unverified_encoding_policy!r}; "
            "allowed: declared_with_warning, provisional_only"
        )
    _encoding_notice = (
        "encoding declared by user, not verified"
        if unverified_encoding_policy == "declared_with_warning"
        else ""
    )
    patient_clean = {k: v for k, v in (patient_fields or {}).items() if v not in (None, "", [])}
    patient_age = _extract_patient_age(patient_clean)
    patient_sex = _normalize_biological_sex(patient_clean)
    patient_indication = str(patient_clean.get("indication") or "").strip() or None
    patient_ancestry = str(patient_clean.get("ancestry") or "").strip() or None
    # Round 15 (1): release column wins; env only when column absent at load time.
    normal_policy_r14 = (
        (getattr(catalog, "normal_phenotype_policy", "explicit") or "explicit").strip().lower()
        if getattr(catalog, "normal_policy_from_column", False)
        else ((os.environ.get("PGX_NORMAL_PHENOTYPE_POLICY") or "").strip().lower()
              or (getattr(catalog, "normal_phenotype_policy", "explicit") or "explicit").strip().lower())
    )
    med_items_supplied = _normalize_medications_input(medications)
    has_meds = bool(med_items_supplied)

    # 1. Coverage per gene
    coverage_report = compute_sample_coverage(conversion, catalog.coverage_catalog)
    cov_by_gene = {g["gene_symbol"]: g for g in coverage_report["genes"]}

    observed_calls: dict[str, CanonicalVariantCall] = {
        rsid: CanonicalVariantCall(
            rsid=rec.rsid or rsid,
            allele1=rec.allele1,
            allele2=rec.allele2,
            call_status=rec.call_status,
            qc_flags=rec.qc_flags,
            phased=bool(rec.phased),
        )
        for rsid, rec in conversion.matched_by_rsid.items()
    }

    # 2. Gene Calling + Assay Limitation Policy (2.1)
    gene_evaluations: list[dict[str, Any]] = []
    gene_eval_by_lower: dict[str, dict[str, Any]] = {}

    _pheno_map_genes_r14 = {r.gene_symbol for r in catalog.phenotype_rules}
    for gsym in catalog.coverage_catalog.genes:
        cov_entry = cov_by_gene[gsym]
        lim = catalog.assay_limitations.get(gsym.lower())
        alleles = catalog.alleles_by_gene.get(gsym, [])
        _mcs_map = min_callable_sets if min_callable_sets is not None else (catalog.min_callable_sets or {})
        _mcs = _mcs_map.get(gsym) if _mcs_map else None
        raw_res: GeneCallResult = call_gene(
            gsym,
            alleles,
            observed_calls,
            catalog.phenotype_rules,
            required_panel_rsids=cov_entry["called_required_variants"],
            panel_covers_cnv=catalog.coverage_catalog.panel_covers_cnv,
            min_callable_set=_mcs,
            allow_unapproved_assessed=bool(include_unreviewed_drafts),
            definitions_complete=bool(
                (getattr(catalog, "definitions_complete_by_gene", {}) or {}).get(gsym, True)
            ),
        )

        # Normalize external state naming to exact 2.1 contract: called | indeterminate | not tested
        if cov_entry["coverage_status"] == "not_tested" or raw_res.status == "not_tested":
            state = "not tested"
        elif raw_res.status == "called":
            state = "called"
        else:
            state = "indeterminate"

        # Round 13 (d) + user policy #2: unverified dosage counted allele withholds
        # actionable output (tier / dosing text). When the DB has a unique ref/alt pair
        # on the declared build, expose a clearly labeled provisional genotype/phenotype.
        _ver_by_rsid_r13 = (getattr(conversion, "counted_allele_verification", None) or {}).get("by_rsid") or {}
        _unverified_r13 = [
            rs for rs in (cov_entry.get("called_required_variants") or [])
            if rs in _ver_by_rsid_r13 and not _ver_by_rsid_r13[rs].get("verified")
        ]
        _encoding_unverified_r13 = bool(state == "called" and _unverified_r13)
        _has_unique_ref_alt_r13 = False
        _provisional_diplotype_r13: Optional[str] = None
        _provisional_phenotype_r13: Optional[str] = None
        if _encoding_unverified_r13:
            _declared_build = str(getattr(conversion, "genome_build", "") or "")
            _all_unique = _declared_build in ("GRCh37", "GRCh38")
            for _rs in _unverified_r13:
                _vinfo = _ver_by_rsid_r13.get(_rs) or {}
                _rec_r13 = conversion.matched_by_rsid.get(_rs)
                _ref = str(_vinfo.get("ref_allele") or getattr(_rec_r13, "ref_allele", "") or "").strip().upper()
                _alt = str(_vinfo.get("alt_allele") or getattr(_rec_r13, "alt_allele", "") or "").strip().upper()
                if not (_ref and _alt and _ref != _alt and "," not in _alt):
                    _all_unique = False
                    break
            _has_unique_ref_alt_r13 = _all_unique
            if _has_unique_ref_alt_r13 and raw_res.diplotype:
                _provisional_diplotype_r13 = _display_diplotype(gsym, raw_res.diplotype)
                _provisional_phenotype_r13 = raw_res.phenotype
            # Phase 5 encoding policy: "declared_with_warning" (default) keeps
            # the call and labels it; "provisional_only" withholds as before.
            if unverified_encoding_policy == "provisional_only":
                state = "indeterminate"

        # Round 14 (5): genes with no panel variants or no phenotype map are
        # "not covered" (never implied tested; excluded from coverage counts).
        _not_covered_r14 = (
            cov_entry.get("coverage_status") == "not_covered"
            or gsym not in _pheno_map_genes_r14
            or (getattr(catalog.coverage_catalog, "callable_by_gene", {}) or {}).get(gsym) is False
        )
        if _not_covered_r14:
            state = "not covered"

        called_allele_names: list[str] = []
        is_wildtype_normal = False
        is_all_reference_wildtype = False
        if state == "called" and "/" in raw_res.diplotype:
            parts = raw_res.diplotype.split("/", 1)
            called_allele_names = [parts[0], parts[1]]
            wt_names = {a.allele_name for a in alleles if a.is_reference_wildtype}
            is_all_reference_wildtype = all(p in wt_names for p in parts)
            is_wildtype_normal = is_all_reference_wildtype or "normal" in raw_res.phenotype.lower()

        is_proxy_gene = "proxy" in gsym.lower() or (
            bool(alleles) and all(a.allele_name in ("proxy", "Not Applicable") for a in alleles)
        )
        is_limited_normal = False
        provisional = raw_res.provisional
        limitations: list[str] = [c for c in raw_res.caveats if c != "Panel-restricted result"]
        # Task B: exact required-SNV missing list alongside the reason code.
        if raw_res.missing_required_rsids:
            limitations.append(
                "Required SNV missing: " + ", ".join(raw_res.missing_required_rsids)
            )
        if raw_res.no_call_required_rsids and not raw_res.missing_required_rsids:
            limitations.append(
                "Required SNV no-call: " + ", ".join(raw_res.no_call_required_rsids)
            )
        unassessed_list = [
            a for a in (list(lim.unassessed_alleles) if lim else list(raw_res.unassayable_alleles))
            if str(a or "").strip().lower() not in ("reference", "wt", "wildtype", "wild-type", "ref")
        ]
        cpic_cov_meta = catalog.cpic_unassessed_counts_by_gene.get(
            gsym,
            {"assessed_alleles": [], "cpic_known_alleles_count": 0, "cpic_unassessed_alleles_count": 0},
        )

        def _fmt_unassessed(items: Sequence[str]) -> str:
            cleaned = [
                str(x) for x in items
                if str(x or "").strip().lower() not in ("reference", "wt", "wildtype", "wild-type", "ref")
            ]
            if len(cleaned) <= 10:
                return ", ".join(cleaned)
            return f"{', '.join(cleaned[:5])}... (+{len(cleaned) - 5} more; {len(cleaned)} total unassessed)"

        _dip_is_indet_disp = (
            "indeterminate" in str(raw_res.diplotype or "").lower()
            or "unphased" in str(raw_res.diplotype or "").lower()
        )
        _base_pheno_for_disp = raw_res.phenotype or _provisional_phenotype_r13 or "Indeterminate"
        if _dip_is_indet_disp:
            _base_pheno_for_disp = "Indeterminate (unphased)"
        _as_tag_disp = (
            f" (AS {raw_res.activity_score:g})"
            if raw_res.activity_score is not None and not _dip_is_indet_disp
            else ""
        )
        display_phenotype = (
            f"{_base_pheno_for_disp}{_as_tag_disp} (provisional — encoding unverified)"
            if _encoding_unverified_r13
            else ("Indeterminate (unphased)" if _dip_is_indet_disp else raw_res.phenotype)
        )
        if state == "called" and raw_res.call_tier == "ASSESSED" and display_phenotype and not _encoding_unverified_r13 and not _dip_is_indet_disp:
            display_phenotype = f"{display_phenotype} (for assessed alleles)"
        if state == "not covered":
            display_phenotype = "not covered"
        if _encoding_unverified_r13:
            provisional = True
            if unverified_encoding_policy == "declared_with_warning":
                limitations.append(
                    f"Dosage encoding declared by user for {', '.join(_unverified_r13)}, not verified "
                    f"({_encoding_notice}); result shown under the declared encoding."
                )
            elif _has_unique_ref_alt_r13 and _provisional_phenotype_r13:
                limitations.append(
                    f"Dosage encoding declared by user for {', '.join(_unverified_r13)}, not verified; "
                    f"provisional result ({_provisional_diplotype_r13} / {_provisional_phenotype_r13}) shown with dosing text suppressed until a companion nucleotide file verifies encoding."
                )
            else:
                limitations.append(
                    f"Dosage counted allele unverified for {', '.join(_unverified_r13)}; phenotype and dosing withheld (no unique ref/alt pair on declared build)."
                )
        if state == "called":
            if is_proxy_gene:
                provisional = True
                rs_used = ", ".join(cov_entry["called_required_variants"]) or "proxy SNP"
                has_risk_allele = not is_wildtype_normal
                proxy_status = "Proxy marker positive" if has_risk_allele else "Proxy marker negative"
                display_phenotype = (
                    f"{proxy_status} (proxy marker {rs_used}, not HLA typing); "
                    "confirmatory HLA typing required — proxy performance varies by ancestry"
                )
                limitations.append("Proxy marker result only; direct HLA typing was not performed by this panel; accuracy varies by ancestry.")
            elif lim is not None:
                provisional = True
                if lim.downgrade_normal and is_wildtype_normal:
                    if "normal" in raw_res.phenotype.lower():
                        is_limited_normal = True
                        display_phenotype = (
                            f"result limited — Normal for assessed alleles only; not assessed: {_fmt_unassessed(lim.unassessed_alleles)}"
                        )
                    else:
                        # Reference diplotype whose phenotype is non-Normal (e.g. Increased / Rapid) still carries limitation
                        display_phenotype = (
                            f"result limited — {raw_res.phenotype} (for assessed alleles only; {_fmt_unassessed(lim.unassessed_alleles)} not assessed)"
                        )
                    # Defined template (Round 6 Part C): structured sentence from
                    # the assay-limitation fields instead of the stored fragment.
                    if lim.unassessed_alleles:
                        limitations.append(
                            f"Alleles {_fmt_unassessed(lim.unassessed_alleles)} were not assessed by SNV data."
                        )
                    else:
                        _note = str(lim.note or "").strip()
                        limitations.append(_note[:1].upper() + _note[1:] if _note else _note)
                else:
                    limitations.append(
                        f"Detected variant allele reported; unassessed alleles ({_fmt_unassessed(lim.unassessed_alleles)}) "
                        "may change the phenotype; phenotype provisional."
                    )
            elif "normal" in display_phenotype.lower() and "for assessed alleles" not in display_phenotype.lower():
                # Never emit plain Normal without 'for assessed alleles' (A3)
                display_phenotype = f"{display_phenotype} (for assessed alleles)"

        # Generic non-callable phenotype safety check: any gene returning Variable
        # or Indeterminate phenotype cannot fall through as a callable result.
        _raw_pheno_norm = str(raw_res.phenotype or "").strip().lower()
        _non_callable_pheno = bool(
            state == "called"
            and (
                _raw_pheno_norm in _NON_CALLABLE_PHENOTYPE_TOKENS
                or any(
                    _raw_pheno_norm.startswith(f"{tok} ") or _raw_pheno_norm.startswith(f"{tok}(")
                    for tok in _NON_CALLABLE_PHENOTYPE_TOKENS
                )
            )
        )
        if _non_callable_pheno:
            state = "indeterminate"
            provisional = True
            limitations.append(
                f"{gsym} returned a non-callable phenotype ({raw_res.phenotype}); additional testing or assay confirmation is required."
            )

        # X-linked G6PD safety check: require validated biological sex before calling
        _g6pd_sex_missing = bool(gsym.upper() == "G6PD" and state == "called" and patient_sex is None)
        if _g6pd_sex_missing:
            state = "indeterminate"
            provisional = True
            display_phenotype = "biological sex required (X-linked gene)"
            limitations.append(
                "G6PD is X-linked; validated biological sex (male/female) is required before phenotype assignment (hemizygous males)."
            )

        # Item 7 (display only): CPIC terms for CYP3A5 expresser status.
        if gsym == "CYP3A5" and state == "called":
            if "Poor Metabolizer" in display_phenotype:
                display_phenotype = display_phenotype.replace("Poor Metabolizer", "Non-expresser")
            elif "Normal Metabolizer" in display_phenotype:
                display_phenotype = display_phenotype.replace("Normal Metabolizer", "Expresser")

        if not catalog.coverage_catalog.panel_covers_cnv and cov_entry["structural_cnv_alleles"]:
            cnv_note = "Copy number was not assessed by this SNV panel."
            if cnv_note not in limitations:
                limitations.append(cnv_note)
            provisional = True

        # Traceable evidence rows from this upload
        rsid_trace = []
        for pv in cov_entry["variants"]:
            rec = conversion.matched_by_rsid.get(pv["rsid"])
            rsid_trace.append(
                {
                    "rsid": pv["rsid"],
                    "classification": pv["classification"],
                    "alleles": pv["alleles"],
                    "matched_by": rec.matched_by if rec else None,
                    "qc_flags": pv["qc_flags"],
                }
            )

        gmeta = catalog.gene_meta_by_symbol.get(gsym, {})
        interrogated_alleles = [
            {
                "allele_name": a.allele_name,
                "rsids": [rv[0] for rv in a.required_variants],
                "is_reference": a.is_reference_wildtype,
            }
            for a in alleles
            if is_assayable_allele(a) and (a.required_variants or a.is_reference_wildtype)
        ]

        gene_reason_code: Optional[str] = None
        if state == "not covered":
            gene_reason_code = "GENE_NOT_ON_PANEL"
        elif state == "not tested":
            saw_file_variant = any(
                v.get("classification") != "not_present_in_file" for v in (cov_entry.get("variants") or [])
            )
            gene_reason_code = (
                "REQUIRED_VARIANT_MISSING"
                if saw_file_variant and (cov_entry.get("nocall_required_variants") or cov_entry.get("missing_required_variants"))
                else "GENE_NOT_ON_PANEL"
            )
        elif state == "indeterminate":
            # Task B accurate reasons: REQUIRED_VARIANT_MISSING only when the
            # caller/coverage actually lists missing or no-call required SNVs
            # (never with an empty missing list); non-assayable-only blocks get
            # NOT_ASSAYABLE_VARIANT; zero-match patterns get their own code.
            if _g6pd_sex_missing:
                gene_reason_code = "SEX_REQUIRED_X_LINKED"
            elif (
                len(raw_res.possible_diplotypes) > 1
                or "ambiguous" in str(raw_res.phenotype or "").lower()
                or any("unphased" in str(c).lower() for c in raw_res.caveats)
            ):
                gene_reason_code = "AMBIGUOUS_DIPLOTYPE"
            elif raw_res.missing_required_rsids or raw_res.no_call_required_rsids:
                gene_reason_code = "REQUIRED_VARIANT_MISSING"
            elif raw_res.unassayable_alleles or (
                cov_entry.get("not_assayable_variants") and not cov_entry.get("called_required_variants")
            ):
                gene_reason_code = "NOT_ASSAYABLE_VARIANT"
            elif raw_res.diplotype == "Indeterminate (definitions incomplete)" and raw_res.possible_diplotypes:
                gene_reason_code = "DEFINITIONS_INCOMPLETE"
            elif cov_entry.get("missing_required_variants") or cov_entry.get("nocall_required_variants"):
                gene_reason_code = "REQUIRED_VARIANT_MISSING"
            else:
                gene_reason_code = "UNREPRESENTED_GENOTYPE_PATTERN"
        elif state == "called" and (is_limited_normal or provisional or limitations):
            gene_reason_code = "LIMITED_ASSAY"
        gene_reason_text = get_reason_text(gene_reason_code) if gene_reason_code else None

        # Canonical coverage contract on every gene row (frontend + PDF consume
        # these fields directly; audit.per_gene_coverage keeps the raw detail).
        if state == "not tested":
            coverage_status = "not_tested"
        elif cov_entry["coverage_status"] == "called_ready":
            coverage_status = "complete"
        else:
            # called_with_snv_caveats and indeterminate both mean partial coverage.
            coverage_status = "partial"

        # User policy #3: for genes missing defining SNPs, keep diplotype/phenotype
        # fail-closed while surfacing any variant alleles actually detected in the file.
        _detected_variants_partial: list[dict[str, Any]] = []
        _detected_variant_summary: Optional[str] = None
        if state == "indeterminate" and not _encoding_unverified_r13:
            _def_map: dict[tuple[str, str], list[tuple[str, str]]] = {}
            for _al in alleles:
                if _al.is_reference_wildtype:
                    continue
                _fn = str(_al.function_status or "variant").strip().lower().replace("_", " ")
                for _rr, _bb in _al.required_variants:
                    _def_map.setdefault((_rr.lower(), _bb.upper()), []).append((_al.allele_name, _fn))
            for _pv in cov_entry["variants"]:
                if _pv.get("classification") != "called":
                    continue
                _rs_low = str(_pv.get("rsid") or "").lower()
                _obs_str = str(_pv.get("alleles") or "").upper()
                _obs_bases = [b.strip() for b in _obs_str.split("/") if b.strip()]
                _matched_hits = []
                for _b in set(_obs_bases):
                    for _aname, _afn in _def_map.get((_rs_low, _b), []):
                        _matched_hits.append((_aname, _afn, _b))
                if _matched_hits:
                    _aname0, _afn0, _b0 = _matched_hits[0]
                    _detected_variants_partial.append({
                        "rsid": _pv.get("rsid"),
                        "alleles": _obs_str,
                        "allele_name": _aname0,
                        "function_status": _afn0,
                        "matching_base": _b0,
                    })
            if _detected_variants_partial:
                _parts_txt = [
                    f"{dv['allele_name']} ({dv['rsid']} {dv['alleles']}, {dv['function_status']})"
                    for dv in _detected_variants_partial
                ]
                _first_fn = _detected_variants_partial[0]["function_status"]
                _fn_phrase = (
                    "no-function variant" if "no function" in _first_fn
                    else "decreased-function variant" if "decreased" in _first_fn
                    else "increased-function variant" if "increased" in _first_fn
                    else "variant allele"
                )
                _detected_variant_summary = (
                    f"Carrier of a {_fn_phrase} — detected: {', '.join(_parts_txt)}; "
                    "phenotype incomplete (no dosing advice until missing panel loci are supplied)."
                )
            elif len(cov_entry.get("called_required_variants") or []) > 0:
                _detected_variant_summary = (
                    f"Only reference alleles observed at {len(cov_entry.get('called_required_variants') or [])} "
                    f"of {int(cov_entry.get('required_snv_total') or 0)} panel loci; "
                    "phenotype incomplete (missing loci cannot be assumed normal)."
                )

        gene_obj = {
            "gene_symbol": gsym,
            "state": state,
            "reason_code": gene_reason_code,
            "reason_text": gene_reason_text,
            "diplotype": raw_res.diplotype if state == "called" else None,
            "display_diplotype": _display_diplotype(gsym, raw_res.diplotype) if state == "called" else None,
            "encoding_unverified": _encoding_unverified_r13,
            "provisional_diplotype": _provisional_diplotype_r13,
            "provisional_phenotype": _provisional_phenotype_r13,
            "detected_variants": _detected_variants_partial,
            "detected_variant_summary": _detected_variant_summary,
            "possible_diplotypes": list(raw_res.possible_diplotypes),
            "called_allele_names": called_allele_names,
            "is_all_reference_wildtype": is_all_reference_wildtype,
            "mechanism": gmeta.get("mechanism") or gmeta.get("pharmacogene_class") or "PK",
            "cpic_level": gmeta.get("cpic_level") or "Level A",
            "high_impact_drug_consequence": gmeta.get("high_impact_drug_consequence"),
            "clinical_action_level": "Not Confirmed (Reflex Advised)" if state != "called" else "No dosing rule",
            "matched_rules_count": 0,
            "approved_rules_affecting_count": 0,
            "interrogated_alleles": interrogated_alleles,
            "assessed_alleles": cpic_cov_meta["assessed_alleles"],
            "cpic_known_alleles_count": cpic_cov_meta["cpic_known_alleles_count"],
            "cpic_unassessed_alleles_count": cpic_cov_meta["cpic_unassessed_alleles_count"],
            "cpic_unassessed_alleles_display": cpic_cov_meta["cpic_unassessed_alleles_display"],
            "panel_scope_note": "result limited to alleles assessed on this panel",
            "canonical_phenotype": raw_res.phenotype,
            "effective_phenotype": raw_res.phenotype,
            "display_phenotype": display_phenotype if (state == "called" or _encoding_unverified_r13 or state == "not covered") else raw_res.phenotype,
            "phenotype_basis": "genotype-predicted",
            "activity_score": raw_res.activity_score,
            "lookup_method": raw_res.lookup_method,
            "provisional": provisional,
            "is_limited_normal": is_limited_normal,
            "is_proxy_gene": is_proxy_gene,
            "panel_restricted": True,
            "called_snps": len(cov_entry.get("called_required_variants") or []),
            "total_panel_snps": int(cov_entry.get("required_snv_total") or 0),
            "coverage_status": coverage_status,
            "missing_loci": sorted(
                set(cov_entry.get("missing_required_variants") or [])
                | set(raw_res.missing_required_rsids or [])
            ),
            "indeterminate_loci": sorted(
                set(cov_entry.get("nocall_required_variants") or [])
                | set(raw_res.no_call_required_rsids or [])
            ),
            "limitations": limitations,
            "unassessed_alleles": [
                a for a in unassessed_list
                if str(a or "").strip().lower() not in ("reference", "wt", "wildtype", "wild-type", "ref")
            ],
            "policy_pending_review": bool(lim and lim.needs_pharmacologist_review),
            "call_tier": raw_res.call_tier or "",
            "tier_assessed_alleles": list(raw_res.assessed_alleles),
            "tier_unassessed_alleles": [
                a for a in raw_res.unassessed_alleles
                if str(a or "").strip().lower() not in ("reference", "wt", "wildtype", "wild-type", "ref")
            ],
            "tier_unassessed_frequency_notes": [
                n for n in raw_res.unassessed_frequency_notes
                if str(n or "").strip().lower() not in ("reference", "wt", "wildtype", "wild-type", "ref")
                and not str(n or "").strip().lower().startswith("reference ")
            ],
            "preview_tag": (
                "UNAPPROVED ASSESSED SET"
                if raw_res.call_tier == "ASSESSED" and _mcs is not None and not _mcs.approved
                else ""
            ),
            "rsids": rsid_trace,
            **_license_meta("CPIC", catalog.licenses_by_source_key),
        }
        gene_evaluations.append(gene_obj)
        gene_eval_by_lower[gsym.lower()] = gene_obj

    # 2b. Optional companion external clinical lab assays (Direct HLA typing, G6PD enzyme + sex, UGT1A1*28/*37).
    # Strictly data-driven injection so full-panel + external labs achieve complete actionable PGx resolution.
    if isinstance(external_assays, dict) and external_assays:
        def _inject_external_gene(sym: str, dip: str, pheno: str, source_note: str) -> None:
            existing = gene_eval_by_lower.get(sym.lower())
            # Preserve coverage audit SNV counts so gene totals ALWAYS reconcile with coverage audit.
            _keep_called = int(existing.get("called_snps") or 0) if existing is not None else 0
            _keep_total = int(existing.get("total_panel_snps") or 0) if existing is not None else 0
            obj = {
                "gene_symbol": sym,
                "state": "called",
                "reason_code": "EXTERNAL_ASSAY_VERIFIED",
                "reason_text": source_note,
                "diplotype": dip,
                "display_diplotype": dip,
                "possible_diplotypes": [dip],
                "phenotype": pheno,
                "effective_phenotype": pheno,
                "display_phenotype": pheno,
                "phenotype_basis": "external_clinical_assay",
                "activity_score": None,
                "lookup_method": "external_clinical_assay",
                "provisional": False,
                "encoding_unverified": False,
                "is_limited_normal": False,
                "is_proxy_gene": False,
                "panel_restricted": False,
                "called_snps": _keep_called,
                "total_panel_snps": _keep_total,
                "coverage_status": "external_assay",
                "missing_loci": [],
                "indeterminate_loci": [],
                "limitations": [source_note],
                "unassessed_alleles": [],
                "policy_pending_review": False,
                "call_tier": "EXTERNAL",
                "tier_assessed_alleles": [dip],
                "tier_unassessed_alleles": [],
                "tier_unassessed_frequency_notes": [],
                "preview_tag": "",
                "rsids": list(existing.get("rsids") or []) if existing is not None else [],
            }
            if existing is not None:
                existing.update(obj)
            else:
                gene_evaluations.append(obj)
                gene_eval_by_lower[sym.lower()] = obj

        hla_map = external_assays.get("hla") or {}
        if isinstance(hla_map, dict):
            _hla_any_pos = False
            for _allele, _res in hla_map.items():
                _al = str(_allele or "").strip()
                _rv = str(_res or "").strip().lower()
                if not _al or _rv not in ("negative", "positive", "absent", "present"):
                    continue
                _pol = "positive" if _rv in ("positive", "present") else "negative"
                if _pol == "positive":
                    _hla_any_pos = True
                _inject_external_gene(
                    _al,
                    f"{_al} {_pol}",
                    f"{_al} {_pol}",
                    f"Direct high-resolution HLA typing supplied ({_al}: {_pol}).",
                )
            if hla_map:
                _b_vals = [f"{k} {v}" for k, v in hla_map.items() if str(k).upper().startswith("HLA-B")]
                if _b_vals:
                    _inject_external_gene(
                        "HLA-B",
                        "; ".join(_b_vals),
                        "HLA-B positive" if any("pos" in v.lower() or "pres" in v.lower() for v in _b_vals) else "HLA-B negative",
                        "Direct high-resolution HLA-B typing supplied.",
                    )
                _a_vals = [f"{k} {v}" for k, v in hla_map.items() if str(k).upper().startswith("HLA-A")]
                if _a_vals:
                    _inject_external_gene(
                        "HLA-A",
                        "; ".join(_a_vals),
                        "HLA-A positive" if any("pos" in v.lower() or "pres" in v.lower() for v in _a_vals) else "HLA-A negative",
                        "Direct high-resolution HLA-A typing supplied.",
                    )

        g6pd_ext = external_assays.get("g6pd") or {}
        if isinstance(g6pd_ext, dict) and g6pd_ext.get("activity"):
            _act = str(g6pd_ext["activity"]).strip().lower()
            _sex = str(g6pd_ext.get("biological_sex") or patient_sex or "unspecified").strip()
            _g_pheno = (
                "Deficient" if "defic" in _act
                else "Variable" if "interm" in _act or "var" in _act
                else "Normal"
            )
            _inject_external_gene(
                "G6PD",
                f"Enzyme activity: {_act} (sex: {_sex})",
                _g_pheno,
                f"Quantitative G6PD enzyme activity assay supplied ({_act}, biological sex: {_sex}).",
            )

        ugt_ext = external_assays.get("ugt1a1") or {}
        if isinstance(ugt_ext, dict) and (ugt_ext.get("diplotype") or ugt_ext.get("phenotype")):
            _udip = str(ugt_ext.get("diplotype") or "*1/*1").strip()
            _upheno = str(ugt_ext.get("phenotype") or "Normal Metabolizer").strip()
            _inject_external_gene(
                "UGT1A1",
                _udip,
                _upheno,
                f"Targeted UGT1A1*28/*37 repeat assay supplied ({_udip} / {_upheno}).",
            )

    # 3. Phenoconversion & Drug-Drug Interactions (ONLY when active medications supplied)
    resolved_meds = _resolve_medications_to_canonical(med_items_supplied, catalog) if has_meds else []
    phenoconversion_alerts: list[dict[str, Any]] = []
    ddi_alerts: list[dict[str, Any]] = []
    if has_meds:
        med_names_norm = {_norm_token(m["canonical_name"]) for m in resolved_meds} | {
            _norm_token(m["input"]) for m in resolved_meds
        }
        med_cids = {m["canonical_drug_id"] for m in resolved_meds if m["canonical_drug_id"] is not None}

        for p_rule in catalog.phenoconversion_rules:
            p_name = _norm_token(p_rule["perpetrator_drug"])
            p_cid = p_rule.get("perpetrator_canonical_id")
            if p_name not in med_names_norm and (p_cid is None or p_cid not in med_cids):
                continue
            target = str(p_rule["target_enzyme"])
            ge = gene_eval_by_lower.get(target.lower())
            adj = p_rule.get("activity_score_adjustment")
            note = None
            new_pheno = None
            if adj is None:
                note = "phenotype may shift toward Poor Metabolizer; magnitude not quantified"
                if ge and ge["state"] == "called":
                    ge["phenotype_basis"] = "phenoconverted (magnitude not quantified)"
                    ge["limitations"].append(f"{p_rule['perpetrator_drug']}: {note}")
            else:
                if ge and ge["state"] == "called" and ge.get("lookup_method") == "activity_score" and ge["activity_score"] is not None:
                    shifted_score = max(0.0, float(ge["activity_score"]) + float(adj))
                    # Re-map via gene_phenotype_map cleanly
                    for pr in catalog.phenotype_rules:
                        if pr.gene_symbol == ge["gene_symbol"] and pr.lookup_method == "activity_score":
                            lo = pr.min_score if pr.min_score is not None else float("-inf")
                            hi = pr.max_score if pr.max_score is not None else float("inf")
                            if lo <= shifted_score <= hi:
                                new_pheno = pr.phenotype
                                break
                    ge["phenotype_basis"] = "phenoconverted"
                    if new_pheno:
                        ge["effective_phenotype"] = new_pheno
                        ge["display_phenotype"] = f"{new_pheno} (phenoconverted from {ge['canonical_phenotype']} via {p_rule['perpetrator_drug']})"
                elif ge and ge["state"] == "called":
                    ge["phenotype_basis"] = "phenoconverted (magnitude not quantified)"

            phenoconversion_alerts.append(
                {
                    "rule_id": int(p_rule["id"]),
                    "perpetrator_drug": p_rule["perpetrator_drug"],
                    "target_enzyme": target,
                    "effect": p_rule["effect"],
                    "phenotype_shift": p_rule["phenotype_shift"],
                    "activity_score_adjustment": adj,
                    "unquantified_shift_note": note,
                    "shifted_phenotype": new_pheno,
                    "source": p_rule.get("source"),
                    **_license_meta(p_rule.get("source") or "Local", catalog.licenses_by_source_key),
                }
            )

        for ddi in catalog.drug_interactions:
            a_hit = _norm_token(ddi["drug_a"]) in med_names_norm or (
                ddi.get("drug_a_canonical_id") is not None and ddi["drug_a_canonical_id"] in med_cids
            )
            b_hit = _norm_token(ddi["drug_b"]) in med_names_norm or (
                ddi.get("drug_b_canonical_id") is not None and ddi["drug_b_canonical_id"] in med_cids
            )
            if a_hit and b_hit:
                ddi_alerts.append(
                    {
                        "interaction_id": int(ddi["id"]),
                        "drug_a": ddi["drug_a"],
                        "drug_b": ddi["drug_b"],
                        "severity": ddi["severity"],
                        "mechanism": ddi["mechanism"],
                        "clinical_effect": ddi["clinical_effect"],
                        "recommendation": ddi["recommendation"],
                        "evidence_level": ddi["evidence_level"],
                        **_license_meta(ddi.get("source") or "Local", catalog.licenses_by_source_key),
                    }
                )

    # 4. Evaluate EVERY drug in canonical_drugs (2.3, 2.4, 2.5, Limitation Policy c & d, A3 Draft CPIC)
    rules_by_drug_id: dict[int, list[PgxRuleEntry]] = {}
    for r in catalog.active_rules:
        rules_by_drug_id.setdefault(r.canonical_drug_id, []).append(r)

    draft_cpic_by_drug_id: dict[int, list[PgxRuleEntry]] = {}
    if catalog.rule_mode == "provisional":
        for dr in catalog.cpic_draft_reachable:
            draft_cpic_by_drug_id.setdefault(dr.canonical_drug_id, []).append(dr)

    drug_evaluations: list[dict[str, Any]] = []
    matched_rule_ids: list[int] = []
    matched_draft_cpic_count = 0
    unmatched_rule_ids: set[int] = {r.rule_id for r in catalog.active_rules}

    for drug in catalog.canonical_drugs:
        cand_rules = rules_by_drug_id.get(drug.drug_id, [])
        cand_drafts = draft_cpic_by_drug_id.get(drug.drug_id, [])
        ann_ev, annotated_master_genes = _collect_annotation_evidence(drug.canonical_name, catalog, gene_eval_by_lower)
        # Item 5: displayed drug-gene links come ONLY from dosing-rule condition
        # genes (required + modifiers). Annotation genes are evidence text only.
        _rule_gene_links = sorted({
            g
            for _r in (list(cand_rules) + list(cand_drafts))
            for g in (_rule_condition_genes(_r) + _rule_modifier_genes(_r))
        })

        base_entry: dict[str, Any] = {
            "canonical_drug_id": drug.drug_id,
            "drug_name": drug.canonical_name,
            "brand_names": drug.brand_names,
            "indication": drug.indication,
            "rxnorm_cui": drug.rxnorm_cui,
            "atc_code": drug.atc_code,
            "drug_class": drug.drug_class,
            "specialties": list(drug.specialties),
            "annotation_evidence": ann_ev,
            "annotated_master_genes": annotated_master_genes,
            "related_genes": list(_rule_gene_links),
            "matched_rules": [],
            "draft_cpic_recommendations": [],
            "tier": None,
            "badge": None,
            "provisional": False,
            "audit_state": None,
            "dose_directive": None,
            "alternatives": [],
            "strength_rating": None,
            "evidence_source": None,
            "provenance": "DATABASE" if (cand_rules or cand_drafts or ann_ev) else "NOT_AVAILABLE",
            "reason": "",
            "reason_code": None,
            "reason_text": None,
            "population_reason_code": None,
            "population_reason_text": None,
            "has_cpic_ab_pair": any(
                str(c_row.get("cpic_level") or "").strip().upper() in ("A", "B", "A/B", "LEVEL A", "LEVEL B")
                for c_row in catalog.cpic_annotations_by_drug.get(_norm_token(drug.canonical_name), [])
            ),
        }

        def _set_drug_reason(code: str) -> None:
            if code in VALID_REASON_CODES:
                base_entry["reason_code"] = code
                base_entry["reason_text"] = get_reason_text(code)

        def _assign_unmatched_or_evidence_state(extra_related_genes: Sequence[str] = ()) -> None:
            # Item 5: state driven ONLY by dosing-rule genes. Annotations
            # (annotated_master_genes / ann_ev) never influence state or links.
            related_set = sorted(set(extra_related_genes))
            base_entry["related_genes"] = related_set
            if not related_set:
                base_entry["state"] = "No dosing rule in this knowledge base"
                base_entry["audit_state"] = "No dosing rule in this knowledge base"
                base_entry["reason"] = "absence of a relationship in this knowledge base is not evidence that a drug has no pharmacogenomic relevance"
                if drug.drug_id in catalog.draft_no_tier_drug_ids:
                    _set_drug_reason("RULES_WITHHELD_NO_TIER")
                elif drug.drug_id in catalog.draft_awaiting_review_drug_ids:
                    _set_drug_reason("RULES_WITHHELD_DRAFT")
                else:
                    _set_drug_reason("NO_RULE_IN_KNOWLEDGE_BASE")
                return
            any_called = any(
                (gene_eval_by_lower.get(g.lower()) or {}).get("state") == "called"
                for g in related_set
            )
            any_indet = any(
                (gene_eval_by_lower.get(g.lower()) or {}).get("state") == "indeterminate"
                for g in related_set
            )
            # Round 14 (7): Normal-phenotype policy from release setting.
            # explicit (default): only an explicit STANDARD rule may yield Standard.
            # infer_standard: called Normal phenotype(s) with no matching rule -> Standard.
            if any_called and normal_policy_r14 == "infer_standard":
                _all_normal = bool(related_set) and all(
                    (gene_eval_by_lower.get(g.lower()) or {}).get("state") == "called"
                    and (
                        (gene_eval_by_lower.get(g.lower()) or {}).get("is_all_reference_wildtype")
                        or "normal" in str((gene_eval_by_lower.get(g.lower()) or {}).get("effective_phenotype") or "").lower()
                    )
                    for g in related_set
                )
                if _all_normal:
                    base_entry["state"] = "Standard (assessed alleles)"
                    base_entry["audit_state"] = "Standard (assessed alleles)"
                    base_entry["tier"] = "Standard"
                    base_entry["reason"] = "inferred Standard: called Normal phenotype, no explicit Normal rule matched (normal_phenotype_policy=infer_standard)"
                    base_entry["annotated_master_genes"] = list(related_set)
                    _set_drug_reason("RULE_MATCHED")
                    return
            if any_called and ann_ev:
                base_entry["state"] = "Evidence only (no dosing rule)"
                base_entry["audit_state"] = "Evidence only (no dosing rule)"
                base_entry["provenance"] = "DATABASE"
                if drug.drug_id in catalog.draft_no_tier_drug_ids:
                    _set_drug_reason("RULES_WITHHELD_NO_TIER")
                elif drug.drug_id in catalog.draft_awaiting_review_drug_ids:
                    _set_drug_reason("RULES_WITHHELD_DRAFT")
                elif drug.drug_id in catalog.local_incomplete_drug_ids:
                    _set_drug_reason("RULES_WITHHELD_NO_TIER")
                else:
                    _set_drug_reason("NO_RULE_IN_KNOWLEDGE_BASE")
                base_entry["reason"] = (
                    "no approved rules in the active release; annotation-level evidence attached"
                    if catalog.rule_mode == "approved_only" and catalog.approved_rules_count == 0
                    else "annotation-level relationship with assessed gene(s); no matching dosing rule"
                )
            elif any_called:
                # Rules exist in master_pgx_rules for this drug on an assessed gene, even if no annotation row
                base_entry["state"] = "Evidence only (no dosing rule)"
                base_entry["audit_state"] = "Evidence only (no dosing rule)"
                if drug.drug_id in catalog.draft_no_tier_drug_ids:
                    _set_drug_reason("RULES_WITHHELD_NO_TIER")
                elif drug.drug_id in catalog.draft_awaiting_review_drug_ids:
                    _set_drug_reason("RULES_WITHHELD_DRAFT")
                elif drug.drug_id in catalog.local_incomplete_drug_ids:
                    _set_drug_reason("RULES_WITHHELD_NO_TIER")
                else:
                    _set_drug_reason("NO_RULE_IN_KNOWLEDGE_BASE")
                base_entry["reason"] = "gene(s) assessed; called phenotype matches no dosing rule in active mode"
            elif any_indet:
                base_entry["state"] = "Indeterminate"
                base_entry["audit_state"] = "Indeterminate"
                base_entry["reason"] = "related gene(s) indeterminate in this file"
                indet_codes = {
                    (gene_eval_by_lower.get(g.lower()) or {}).get("reason_code")
                    for g in related_set
                }
                if "AMBIGUOUS_DIPLOTYPE" in indet_codes:
                    _set_drug_reason("AMBIGUOUS_DIPLOTYPE")
                elif "DEFINITIONS_INCOMPLETE" in indet_codes and "REQUIRED_VARIANT_MISSING" not in indet_codes:
                    _set_drug_reason("DEFINITIONS_INCOMPLETE")
                else:
                    _set_drug_reason("REQUIRED_VARIANT_MISSING")
            else:
                _rm_g6 = catalog.assay_requirements_by_drug.get(str(drug.canonical_name or "").strip().lower())
                if (
                    _rm_g6
                    and not bool(_rm_g6.get("high_risk_flag", True))
                    and "G6PD" in str(_rm_g6.get("assay_category") or "").upper()
                ):
                    base_entry["state"] = "No dosing rule in this knowledge base"
                    base_entry["audit_state"] = "No dosing rule (low-risk G6PD)"
                    base_entry["reason"] = "Low-risk G6PD drug; not flagged as requiring pre-emptive G6PD testing."
                    base_entry["high_risk_g6pd_flag"] = False
                    _set_drug_reason("NO_RULE_IN_KNOWLEDGE_BASE")
                    return
                base_entry["state"] = "Not tested/Reflex"
                base_entry["audit_state"] = "Not tested/Reflex"
                base_entry["reason"] = f"related gene(s) not assessed in this file: {', '.join(related_set)}"
                rel_codes = {
                    (gene_eval_by_lower.get(g.lower()) or {}).get("reason_code")
                    for g in related_set
                }
                if "REQUIRED_VARIANT_MISSING" in rel_codes:
                    _set_drug_reason("REQUIRED_VARIANT_MISSING")
                elif "NOT_ASSAYABLE_VARIANT" in rel_codes:
                    _set_drug_reason("NOT_ASSAYABLE_VARIANT")
                else:
                    _set_drug_reason("GENE_NOT_ON_PANEL")

        # Generic rule-driven direct HLA typing guard: any rule whose required genes
        # include any gene starting with 'HLA-' (or sets requires_direct_hla_typing)
        # must fail closed unless direct HLA alleles are supplied (never tag SNPs).
        _hla_required_for_drug: list[str] = []
        _rule_forces_hla = False
        for _hr in (list(cand_rules) + list(cand_drafts)):
            _hr_genes = _rule_condition_genes(_hr)
            _hla_required_for_drug.extend(_rule_requires_hla_genes(_hr_genes, _hr.condition_spec))
            if isinstance(_hr.condition_spec, dict) and _hr.condition_spec.get("requires_direct_hla_typing"):
                _rule_forces_hla = True
        _hla_required_for_drug.extend(_rule_requires_hla_genes(_rule_gene_links))
        _hla_required_unique = list(dict.fromkeys(_hla_required_for_drug))
        if apply_direct_hla_guard(
            base_entry,
            gene_eval_by_lower,
            _hla_required_unique,
            force_required=_rule_forces_hla,
        ):
            drug_evaluations.append(base_entry)
            continue

        if (not cand_rules) and (not cand_drafts):
            _assign_unmatched_or_evidence_state()
            drug_evaluations.append(base_entry)
            continue

        # Check matched rules (and fallback draft CPIC recommendations if active rules did not fire)
        matched: list[tuple[PgxRuleEntry, str, str]] = []
        matched_drafts: list[tuple[PgxRuleEntry, str, str]] = []
        any_gene_not_tested = False
        any_gene_indeterminate = False
        blocked_unassessed_alleles: list[str] = []
        untested_genes: list[str] = []
        indeterminate_genes: list[str] = []
        rule_related_genes: list[str] = []

        def _is_gene_indet(ge_obj: Optional[dict[str, Any]]) -> bool:
            if not ge_obj:
                return False
            if ge_obj.get("state") == "indeterminate":
                return True
            _dip_l = str(ge_obj.get("diplotype") or "").lower()
            _pdip_l = str(ge_obj.get("provisional_diplotype") or "").lower()
            return ("indeterminate" in _dip_l) or ("unphased" in _dip_l) or ("indeterminate" in _pdip_l)

        for r in cand_rules:
            req_genes = _rule_condition_genes(r)
            rule_related_genes.extend(req_genes)
            all_called = True
            for gs in req_genes:
                ge = gene_eval_by_lower.get(gs.lower())
                if ge is None or ge["state"] == "not tested":
                    all_called = False
                    any_gene_not_tested = True
                    untested_genes.append(gs)
                elif _is_gene_indet(ge):
                    all_called = False
                    any_gene_indeterminate = True
                    indeterminate_genes.append(gs)

            # Check Limitation Policy (d): does this rule require an unassessed allele / phenotype unreachable due to limitation?
            for target_p in r.normalized_phenotypes:
                unreach = catalog.unreachable_phenotypes_by_gene.get((r.gene_symbol.lower(), target_p.lower()))
                if unreach and unreach.get("unassessed_alleles"):
                    blocked_unassessed_alleles.extend(unreach["unassessed_alleles"])

            if not all_called:
                continue

            is_hit, reason, pop_label = _rule_matches_gene_result(
                r, gene_eval_by_lower, catalog, conversion, patient_age=patient_age,
                patient_ancestry=patient_ancestry, patient_indication=patient_indication,
            )
            if is_hit and reason:
                matched.append((r, reason, pop_label))

        for dr in cand_drafts:
            req_genes = _rule_condition_genes(dr)
            rule_related_genes.extend(req_genes)
            all_called = True
            for gs in req_genes:
                ge = gene_eval_by_lower.get(gs.lower())
                if ge is None or ge["state"] == "not tested":
                    all_called = False
                    any_gene_not_tested = True
                    untested_genes.append(gs)
                elif _is_gene_indet(ge):
                    all_called = False
                    any_gene_indeterminate = True
                    indeterminate_genes.append(gs)
            if not all_called:
                continue
            is_hit, reason, pop_label = _rule_matches_gene_result(
                dr, gene_eval_by_lower, catalog, conversion, patient_age=patient_age,
                patient_ancestry=patient_ancestry, patient_indication=patient_indication,
            )
            if is_hit and reason:
                matched_drafts.append((dr, reason, pop_label))

        # Round 14 (1): indication/population specificity selection; disagreement
        # at equal specificity is a conflict with NO decision (never most-severe-wins).
        matched, _conflict_hits = _select_matched_rules(
            matched, patient_indication, patient_ancestry,
            complementary_keys_policy=(
                bool(complementary_keys_policy)
                if complementary_keys_policy is not None
                else bool(getattr(catalog, "complementary_keys_policy", False))
            ),
            specificity_precedence_policy=(
                bool(specificity_precedence_policy)
                if specificity_precedence_policy is not None
                else bool(getattr(catalog, "specificity_precedence_policy", False))
            ),
        )

        # Prioritize actionable matches first, then STANDARD/INFORMATIONAL
        actionable_hits = [(r, rsn, pl) for r, rsn, pl in matched if r.recommendation_key in ACTIONABLE_RECOMMENDATION_KEYS]
        standard_hits = [(r, rsn, pl) for r, rsn, pl in matched if r.recommendation_key == "STANDARD"]
        info_hits = [(r, rsn, pl) for r, rsn, pl in matched if r.recommendation_key == "INFORMATIONAL"]

        if _conflict_hits:
            base_entry["state"] = "Indeterminate"
            base_entry["audit_state"] = "Indeterminate (conflicting rules)"
            base_entry["tier"] = None
            base_entry["dose_directive"] = None
            base_entry["conflicting_rules"] = [
                _serialize_matched_rule(_cr, _crs, catalog, drug, pop_label=_cpl) for _cr, _crs, _cpl in _conflict_hits
            ]
            base_entry["reason"] = (
                "Conflicting rules match this drug/phenotype and cannot be separated by the "
                "patient indication/population supplied; no decision returned. "
                f"Conflicting rule ids: {[c[0].rule_id for c in _conflict_hits]}"
            )
            _set_drug_reason("AMBIGUOUS_DIPLOTYPE")
            drug_evaluations.append(base_entry)
            continue
        if actionable_hits:
            actionable_hits.sort(key=lambda pair: _is_rule_priority_key(pair[0]))
            top_rule, top_reason, _ = actionable_hits[0]
            for mr, _rs, _pl in actionable_hits:
                matched_rule_ids.append(mr.rule_id)
                unmatched_rule_ids.discard(mr.rule_id)
            contributing_genes = {g.lower() for mr, _rs, _pl in actionable_hits for g in _rule_condition_genes(mr)}
            inferred_from_absence_only = bool(contributing_genes) and all(
                bool((gene_eval_by_lower.get(gl) or {}).get("is_all_reference_wildtype"))
                for gl in contributing_genes
            )
            ge_top = gene_eval_by_lower.get(top_rule.gene_symbol.lower(), {})
            if inferred_from_absence_only:
                base_entry["state"] = "Actionable (inferred from absence of assessed variants)"
                base_entry["audit_state"] = f"Actionable (inferred from absence: {top_rule.tier})"
                base_entry["tier"] = top_rule.tier
                base_entry["provisional"] = True
                base_entry["reason"] = f"{top_reason}; confirm by full-gene genotyping"
                _set_drug_reason("LIMITED_ASSAY")
            else:
                base_entry["state"] = "Actionable"
                base_entry["audit_state"] = f"Actionable ({top_rule.tier})"
                base_entry["tier"] = top_rule.tier
                base_entry["provisional"] = bool(ge_top.get("provisional"))
                base_entry["reason"] = top_reason
                _set_drug_reason("RULE_MATCHED")
            if any("population not specified" in str(pl or "").lower() for _mr, _rs, pl in actionable_hits):
                base_entry["population_reason_code"] = "POPULATION_NOT_SPECIFIED"
                base_entry["population_reason_text"] = get_reason_text("POPULATION_NOT_SPECIFIED")
            base_entry["matched_rules"] = [_serialize_matched_rule(mr, rs, catalog, drug, pop_label=pl) for mr, rs, pl in actionable_hits]
            base_entry["recommendation_key"] = top_rule.recommendation_key
            base_entry["severity"] = top_rule.severity
            # Bind primary_gene and CPIC evidence level to the actual firing gene (e.g., CYP2C19 for SSRIs)
            _firing_gene = top_rule.gene_symbol
            _cond_genes = _rule_condition_genes(top_rule)
            if _cond_genes:
                _non_normal_hits: list[str] = []
                for _cg in _cond_genes:
                    _cge = gene_eval_by_lower.get(_cg.lower()) or {}
                    _cp = str(_cge.get("effective_phenotype") or _cge.get("phenotype") or "").lower()
                    if any(tok in _cp for tok in ("poor", "ultrarapid", "rapid", "decreased", "intermediate", "no function", "increased")):
                        if _cg.lower() in str(top_reason or "").lower():
                            _non_normal_hits.append(_cg)
                if _non_normal_hits:
                    # Prefer CYP2C19 / firing gene whose diplotype is actionable and not indeterminate
                    _top_ge = gene_eval_by_lower.get(str(_firing_gene).lower()) or {}
                    if (
                        _firing_gene not in _non_normal_hits
                        or _is_gene_indet(_top_ge)
                        or "normal" in str(_top_ge.get("effective_phenotype") or _top_ge.get("phenotype") or "").lower()
                    ):
                        _firing_gene = _non_normal_hits[0]
            base_entry["primary_gene"] = _firing_gene
            base_entry["firing_gene"] = _firing_gene
            _fge = gene_eval_by_lower.get(str(_firing_gene).lower()) or {}
            base_entry["firing_diplotype"] = _fge.get("display_diplotype") or _fge.get("diplotype")
            base_entry["firing_phenotype"] = _fge.get("display_phenotype") or _fge.get("phenotype")
            _best_cpic_lvl = top_rule.cpic_level
            _lvl_rank = {"A": 0, "A/B": 1, "B": 2, "B/C": 3, "C": 4, "D": 5}
            _norm_best = str(_best_cpic_lvl or "").replace("Level", "").strip()
            if (
                _firing_gene
                and (
                    _firing_gene.lower() != str(top_rule.gene_symbol or "").lower()
                    or _norm_best not in _lvl_rank
                )
            ):
                for _cr in catalog.active_rules:
                    if (
                        _cr.canonical_drug_id == drug.drug_id
                        and str(_cr.gene_symbol or "").lower() == _firing_gene.lower()
                        and _cr.cpic_level
                    ):
                        _clean_lv = str(_cr.cpic_level).replace("Level", "").strip()
                        if _clean_lv in _lvl_rank and (
                            _norm_best not in _lvl_rank
                            or _lvl_rank[_norm_best] > _lvl_rank[_clean_lv]
                        ):
                            _best_cpic_lvl = _clean_lv
                            _norm_best = _clean_lv
            if _norm_best not in _lvl_rank:
                _best_cpic_lvl = None
            base_entry["cpic_level"] = _best_cpic_lvl
            if base_entry["matched_rules"] and _firing_gene:
                base_entry["matched_rules"][0]["firing_gene"] = _firing_gene
                base_entry["matched_rules"][0]["firing_diplotype"] = base_entry["firing_diplotype"]
                base_entry["matched_rules"][0]["firing_phenotype"] = base_entry["firing_phenotype"]
                if _best_cpic_lvl:
                    base_entry["matched_rules"][0]["cpic_level"] = _best_cpic_lvl
                    base_entry["matched_rules"][0]["evidence_level"] = f"Level {_best_cpic_lvl}" if len(str(_best_cpic_lvl)) <= 3 else _best_cpic_lvl
            base_entry["matched_rsids"] = sorted(
                {
                    str(rv.get("rsid"))
                    for gl in contributing_genes
                    for rv in ((gene_eval_by_lower.get(gl) or {}).get("rsids") or [])
                    if rv.get("classification") == "called" and rv.get("rsid")
                }
            )
            base_entry["dose_directive"] = top_rule.dose_directive or top_rule.action
            base_entry["alternatives"] = [
                alt
                for mr, _rs, _pl in actionable_hits
                for alt in (mr.alternatives_json or ())
            ]
            base_entry["strength_rating"] = top_rule.cpic_classification or top_rule.classification
            base_entry["evidence_source"] = " / ".join(
                filter(
                    None,
                    [
                        top_rule.source_authority,
                        f"CPIC Level {_best_cpic_lvl}" if _best_cpic_lvl else None,
                        f"DPWG {top_rule.dpwg_level}" if top_rule.dpwg_level else None,
                        f"Ev:{top_rule.evidence_level}" if (top_rule.evidence_level and not _best_cpic_lvl) else None,
                        f"FDA:{top_rule.fda_label_flag}" if top_rule.fda_label_flag and top_rule.fda_label_flag != "none" else None,
                    ],
                )
            )
        elif standard_hits:
            standard_hits.sort(key=lambda pair: _is_rule_priority_key(pair[0]))
            for mr, _rs, _pl in standard_hits:
                matched_rule_ids.append(mr.rule_id)
                unmatched_rule_ids.discard(mr.rule_id)
            contributing_limited = [
                bool(gene_eval_by_lower.get(mr.gene_symbol.lower(), {}).get("is_limited_normal"))
                for mr, _rs, _pl in standard_hits
            ]
            _set_drug_reason("RULE_MATCHED")
            if any(contributing_limited):
                base_entry["state"] = "Standard (limited)"
                base_entry["audit_state"] = "Standard (limited)"
                base_entry["provisional"] = True
                base_entry["reason"] = "Matched STANDARD rule on gene with unassessed alleles (limited normal)"
                _set_drug_reason("LIMITED_ASSAY")
            else:
                base_entry["state"] = "Standard (assessed alleles)"
                base_entry["audit_state"] = "Standard (assessed alleles)"
                base_entry["reason"] = f"{standard_hits[0][1]} (for assessed alleles)"
            if any("population not specified" in str(pl or "").lower() for _mr, _rs, pl in standard_hits):
                base_entry["population_reason_code"] = "POPULATION_NOT_SPECIFIED"
                base_entry["population_reason_text"] = get_reason_text("POPULATION_NOT_SPECIFIED")
            base_entry["tier"] = "Standard"
            top_std = standard_hits[0][0]
            # RULE_MATCHED already set above (LIMITED_ASSAY overwrites for limited)
            base_entry["matched_rules"] = [_serialize_matched_rule(mr, rs, catalog, drug, pop_label=pl) for mr, rs, pl in standard_hits]
            base_entry["recommendation_key"] = top_std.recommendation_key
            base_entry["severity"] = top_std.severity or "Minimal"
            base_entry["primary_gene"] = top_std.gene_symbol
            base_entry["cpic_level"] = str(top_std.cpic_level).replace("Level", "").strip() if top_std.cpic_level else None
            base_entry["matched_rsids"] = sorted(
                {
                    str(rv.get("rsid"))
                    for mr, _rs, _pl in standard_hits
                    for g in _rule_condition_genes(mr)
                    for rv in ((gene_eval_by_lower.get(g.lower()) or {}).get("rsids") or [])
                    if rv.get("classification") == "called" and rv.get("rsid")
                }
            )
            base_entry["dose_directive"] = top_std.dose_directive or top_std.action
            base_entry["alternatives"] = [
                alt
                for mr, _rs, _pl in standard_hits
                for alt in (mr.alternatives_json or ())
            ]
            base_entry["strength_rating"] = top_std.cpic_classification or top_std.classification
            base_entry["evidence_source"] = " / ".join(
                filter(
                    None,
                    [
                        top_std.source_authority,
                        f"CPIC Level {top_std.cpic_level}" if top_std.cpic_level else None,
                        f"DPWG {top_std.dpwg_level}" if top_std.dpwg_level else None,
                        f"Ev:{top_std.evidence_level}" if top_std.evidence_level else None,
                    ],
                )
            )
        elif info_hits:
            info_hits.sort(key=lambda pair: _is_rule_priority_key(pair[0]))
            for mr, _rs, _pl in info_hits:
                matched_rule_ids.append(mr.rule_id)
                unmatched_rule_ids.discard(mr.rule_id)
            base_entry["state"] = "Standard (assessed alleles)"
            base_entry["audit_state"] = "Informational"
            base_entry["tier"] = "Standard"
            _set_drug_reason("RULE_MATCHED")
            base_entry["badge"] = "Optional"
            base_entry["reason"] = f"{info_hits[0][1]} (for assessed alleles)"
            if any("population not specified" in str(pl or "").lower() for _mr, _rs, pl in info_hits):
                base_entry["population_reason_code"] = "POPULATION_NOT_SPECIFIED"
                base_entry["population_reason_text"] = get_reason_text("POPULATION_NOT_SPECIFIED")
            top_inf = info_hits[0][0]
            base_entry["matched_rules"] = [_serialize_matched_rule(mr, rs, catalog, drug, pop_label=pl) for mr, rs, pl in info_hits]
            base_entry["recommendation_key"] = top_inf.recommendation_key
            base_entry["severity"] = top_inf.severity or "Minor"
            base_entry["primary_gene"] = top_inf.gene_symbol
            base_entry["cpic_level"] = str(top_inf.cpic_level).replace("Level", "").strip() if top_inf.cpic_level else None
            base_entry["matched_rsids"] = sorted(
                {
                    str(rv.get("rsid"))
                    for mr, _rs, _pl in info_hits
                    for g in _rule_condition_genes(mr)
                    for rv in ((gene_eval_by_lower.get(g.lower()) or {}).get("rsids") or [])
                    if rv.get("classification") == "called" and rv.get("rsid")
                }
            )
            base_entry["dose_directive"] = top_inf.dose_directive or top_inf.action
            base_entry["strength_rating"] = top_inf.cpic_classification or top_inf.classification
            base_entry["evidence_source"] = " / ".join(
                filter(
                    None,
                    [
                        top_inf.source_authority,
                        f"CPIC Level {top_inf.cpic_level}" if top_inf.cpic_level else None,
                        f"Ev:{top_inf.evidence_level}" if top_inf.evidence_level else None,
                    ],
                )
            )
        elif matched_drafts:
            # A3: CPIC draft text as evidence ONLY, never assigned/inferred tier
            matched_drafts.sort(key=lambda pair: (pair[0].rule_id,))
            matched_draft_cpic_count += len(matched_drafts)
            base_entry["state"] = "Draft CPIC recommendation available (untiered)"
            base_entry["audit_state"] = "Draft CPIC recommendation available (untiered)"
            base_entry["tier"] = None
            base_entry["provisional"] = True
            base_entry["provenance"] = "DATABASE (CPIC)"
            base_entry["reason"] = "CPIC recommendation text - draft, tier not assigned, not clinically validated"
            _set_drug_reason("RULES_WITHHELD_NO_TIER")
            if any("population not specified" in str(pl or "").lower() for _dr, _rs, pl in matched_drafts):
                base_entry["population_reason_code"] = "POPULATION_NOT_SPECIFIED"
                base_entry["population_reason_text"] = get_reason_text("POPULATION_NOT_SPECIFIED")
            base_entry["draft_cpic_recommendations"] = [
                _serialize_draft_cpic_rule(dr, rs, catalog, drug, pop_label=pl)
                for dr, rs, pl in matched_drafts
            ]
        elif any_gene_indeterminate:
            _indet_list = sorted(set(indeterminate_genes))
            # Universal Partial Multi-Gene Actionable Exception:
            # If a multi-gene drug has a confirmed high-risk abnormal call (Poor / Ultrarapid /
            # No Function) on a called gene with an independent actionable rule while another
            # required gene is Indeterminate, emit the confirmed abnormal warning PLUS an
            # explicit caveat naming the indeterminate gene(s). NEVER emit Standard here.
            _partial_hit: Optional[tuple[PgxRuleEntry, str, str]] = None
            _high_risk_toks = ("poor metabolizer", "ultrarapid metabolizer", "poor function", "no function")
            for _pr in cand_rules:
                if _pr.recommendation_key not in ACTIONABLE_RECOMMENDATION_KEYS:
                    continue
                _pgenes = _rule_condition_genes(_pr)
                _p_indet = [g for g in _pgenes if _is_gene_indet(gene_eval_by_lower.get(g.lower()))]
                _p_called_hr = [
                    g for g in _pgenes
                    if not _is_gene_indet(gene_eval_by_lower.get(g.lower()))
                    and (gene_eval_by_lower.get(g.lower()) or {}).get("state") == "called"
                    and any(
                        tok in str((gene_eval_by_lower.get(g.lower()) or {}).get("effective_phenotype") or "").lower()
                        for tok in _high_risk_toks
                    )
                ]
                if _p_called_hr and len(_p_indet) < len(_pgenes):
                    # Try matching against called genes only (single-gene rule OR multi-gene rule where called gene is high-risk)
                    if not _p_indet:
                        _is_ph, _pr_rsn, _pr_pop = _rule_matches_gene_result(
                            _pr, gene_eval_by_lower, catalog, conversion,
                            patient_age=patient_age, patient_ancestry=patient_ancestry,
                            patient_indication=patient_indication,
                        )
                        if _is_ph and _pr_rsn:
                            _partial_hit = (_pr, _pr_rsn, _p_called_hr[0])
                            break
                    elif _pr.recommendation_key in ("TOXICITY", "LACK OF EFFICACY", "REDUCE"):
                        _cg_main = _p_called_hr[0]
                        _cg_pheno = str((gene_eval_by_lower.get(_cg_main.lower()) or {}).get("effective_phenotype") or "").lower()
                        _spec_txt = json.dumps(_pr.condition_spec or {}).lower() + " " + str(_pr.allele_or_phenotype or "").lower()
                        if f"{_cg_main.lower()}:{_cg_pheno}" in _spec_txt or (
                            _cg_main.lower() == str(_pr.gene_symbol or "").lower() and _cg_pheno in _spec_txt
                        ):
                            _partial_hit = (_pr, f"Partial multi-gene match ({_cg_main}: {_cg_pheno})", _cg_main)
                            break

            if _partial_hit is not None:
                _pr, _pr_rsn, _cg_main = _partial_hit
                _cg_ge = gene_eval_by_lower.get(_cg_main.lower()) or {}
                _indet_caveat = (
                    f"Partial result — {', '.join(_indet_list)} is Indeterminate (unphased); "
                    "do not assume normal metabolizer status. Confirmatory genotyping recommended."
                )
                base_entry["state"] = "Actionable"
                base_entry["audit_state"] = f"Actionable (partial: {_pr.tier})"
                base_entry["tier"] = _pr.tier
                base_entry["primary_gene"] = _cg_main
                base_entry["firing_gene"] = _cg_main
                base_entry["firing_diplotype"] = _cg_ge.get("display_diplotype") or _cg_ge.get("diplotype")
                base_entry["firing_phenotype"] = _cg_ge.get("display_phenotype") or _cg_ge.get("phenotype")
                base_entry["partial_indeterminate_genes"] = _indet_list
                base_entry["recommendation_key"] = _pr.recommendation_key
                base_entry["severity"] = _pr.severity or "Major"
                base_entry["dose_directive"] = f"{(_pr.dose_directive or _pr.action or '').rstrip('. ')}. {_indet_caveat}"
                base_entry["reason"] = f"{_pr_rsn}. {_indet_caveat}"
                _lv_clean = str(_pr.cpic_level or "").replace("Level", "").strip()
                _lvl_rank_p = {"A": 0, "A/B": 1, "B": 2, "B/C": 3, "C": 4, "D": 5}
                _best_p_lv = _lv_clean if _lv_clean in _lvl_rank_p else None
                for _cr_p in catalog.active_rules:
                    if (
                        _cr_p.canonical_drug_id == drug.drug_id
                        and str(_cr_p.gene_symbol or "").lower() == _cg_main.lower()
                        and _cr_p.cpic_level
                    ):
                        _cl_p = str(_cr_p.cpic_level).replace("Level", "").strip()
                        if _cl_p in _lvl_rank_p and (_best_p_lv is None or _lvl_rank_p[_cl_p] < _lvl_rank_p[_best_p_lv]):
                            _best_p_lv = _cl_p
                base_entry["cpic_level"] = _best_p_lv
                base_entry["evidence_source"] = " / ".join(filter(None, [_pr.source_authority, f"CPIC Level {_best_p_lv}" if _best_p_lv else None]))
                base_entry["matched_rules"] = [_serialize_matched_rule(_pr, _pr_rsn, catalog, drug)]
                base_entry["matched_rules"][0]["firing_gene"] = _cg_main
                if _best_p_lv:
                    base_entry["matched_rules"][0]["cpic_level"] = _best_p_lv
                    base_entry["matched_rules"][0]["evidence_level"] = f"Level {_best_p_lv}"
                _set_drug_reason("RULE_MATCHED")
            else:
                base_entry["state"] = "Indeterminate"
                base_entry["audit_state"] = "Indeterminate — Cannot Determine Dosing"
                base_entry["display_state"] = "Indeterminate — Cannot Determine Dosing"
                base_entry["tier"] = None
                base_entry["primary_gene"] = _indet_list[0] if _indet_list else base_entry.get("primary_gene")
                base_entry["reason"] = (
                    "Biomarker phenotype is Indeterminate (unphased); do not assume normal metabolizer status. "
                    "Use standard clinical monitoring or confirmatory testing."
                    + (f" Affected gene(s): {', '.join(_indet_list)}." if _indet_list else "")
                )
                indet_codes = {
                    (gene_eval_by_lower.get(g.lower()) or {}).get("reason_code")
                    for g in indeterminate_genes
                }
                _set_drug_reason("AMBIGUOUS_DIPLOTYPE" if "AMBIGUOUS_DIPLOTYPE" in indet_codes else "REQUIRED_VARIANT_MISSING")
        elif any_gene_not_tested:
            base_entry["state"] = "Not tested/Reflex"
            base_entry["audit_state"] = "Not tested/Reflex"
            base_entry["reason"] = f"Required gene(s) not tested on panel/upload: {', '.join(sorted(set(untested_genes)))}"
            untested_codes = {
                (gene_eval_by_lower.get(g.lower()) or {}).get("reason_code")
                for g in untested_genes
            }
            _set_drug_reason("REQUIRED_VARIANT_MISSING" if "REQUIRED_VARIANT_MISSING" in untested_codes else "GENE_NOT_ON_PANEL")
        elif blocked_unassessed_alleles:
            uniq_unass = sorted(set(blocked_unassessed_alleles))
            base_entry["state"] = "Not tested/Reflex"
            base_entry["audit_state"] = f"Not tested/Reflex ({', '.join(uniq_unass)} not assessed)"
            base_entry["reason"] = f"Not tested/Reflex ({', '.join(uniq_unass)} not assessed)"
            _set_drug_reason("NOT_ASSAYABLE_VARIANT")
        else:
            _assign_unmatched_or_evidence_state(rule_related_genes)

        # Item 1b: withhold any decision depending on an unverified rsID.
        if base_entry.get("tier") is not None and base_entry.get("matched_rules"):
            _req_genes_1b = sorted({
                g
                for _mr in base_entry["matched_rules"]
                for g in (_mr.get("required_genes") or [_mr.get("gene_symbol")])
                if g
            })
            _dep_rsids = sorted({
                rs
                for _gs in _req_genes_1b
                for rs in ((cov_by_gene.get(_gs) or {}).get("called_required_variants") or [])
            })
            _ver_by_rsid = (getattr(conversion, "counted_allele_verification", None) or {}).get("by_rsid") or {}
            _unverified = [rs for rs in _dep_rsids if rs in _ver_by_rsid and not _ver_by_rsid[rs].get("verified")]
            if _unverified and unverified_encoding_policy == "declared_with_warning":
                # Phase 5 default: decision stands, labelled on the row.
                base_entry["encoding_notice"] = _encoding_notice
                base_entry["unverified_rsids"] = _unverified
                if base_entry.get("dose_directive"):
                    base_entry["dose_directive"] = (
                        str(base_entry["dose_directive"]).rstrip(". ")
                        + f" ({_encoding_notice})."
                    )
                base_entry["reason"] = (
                    str(base_entry.get("reason") or "").rstrip(". ")
                    + f" [{_encoding_notice} for {', '.join(_unverified)}]."
                )
            elif _unverified:
                base_entry["state"] = "Indeterminate"
                base_entry["audit_state"] = "Indeterminate (counted allele unverified)"
                base_entry["tier"] = None
                base_entry["badge"] = None
                base_entry["dose_directive"] = None
                base_entry["alternatives"] = []
                base_entry["withheld_pending_verification"] = True
                base_entry["unverified_rsids"] = _unverified
                _set_drug_reason("COUNTED_ALLELE_UNVERIFIED")
                base_entry["reason"] = (
                    f"Decision withheld pending genotype verification: counted allele unverified for {', '.join(_unverified)}."
                )

        drug_evaluations.append(base_entry)

    # Apply data-driven pediatric age contraindication guard before summary counts.
    for _de in drug_evaluations:
        apply_pediatric_drug_guard(_de, patient_age)

    # Phase 5 preview tagging: draft-rule decisions and decisions driven by
    # ASSESSED calls from unapproved minimum sets are tagged, excluded from
    # headline counts and priority actions, and counted separately below.
    _draft_rule_ids = (
        {r.rule_id for r in catalog.active_rules if str(r.approval_status or "").lower() == "draft"}
        if include_unreviewed_drafts
        else set()
    )
    preview_decisions: list[dict[str, Any]] = []
    for _de in drug_evaluations:
        _tags: list[str] = []
        _mids = {int(m.get("rule_id")) for m in (_de.get("matched_rules") or []) if m.get("rule_id") is not None}
        if _draft_rule_ids and (_mids & _draft_rule_ids):
            _tags.append("UNREVIEWED DRAFT RULE")
        for _g in _de.get("related_genes") or []:
            _ge = gene_eval_by_lower.get(str(_g).lower()) or {}
            if _ge.get("preview_tag") == "UNAPPROVED ASSESSED SET" and "UNAPPROVED ASSESSED SET" not in _tags:
                # Only tag when the assessed gene actually drives this decision row.
                if _de.get("matched_rules"):
                    _tags.append("UNAPPROVED ASSESSED SET")
                break
        if _tags:
            _de["preview_tag"] = _tags[0]
            _de["preview_tags"] = _tags
            _de["is_preview_result"] = True
            if _de.get("dose_directive"):
                _de["dose_directive"] = str(_de["dose_directive"]).rstrip() + " [" + "; ".join(_tags) + "]"
            if str(_de.get("state") or "").startswith(("Actionable", "Standard")):
                preview_decisions.append(_de)
        else:
            _de["preview_tag"] = ""
            _de["preview_tags"] = []
            _de["is_preview_result"] = False
    preview_results_count = len(preview_decisions)

    # 5. Summary counts & strict invariants (2.6b + A3 + A4 + A3-draft)
    tier_counts = {"Toxicity": 0, "Inefficacy": 0, "Reduced Dose": 0, "Increased Dose": 0, "Standard": 0}
    inferred_absence_tier_counts = {"Toxicity": 0, "Inefficacy": 0, "Reduced Dose": 0, "Increased Dose": 0, "Standard": 0}
    state_counts = {
        "Actionable": 0,
        "Actionable (inferred from absence of assessed variants)": 0,
        "Draft CPIC recommendation available (untiered)": 0,
        "Standard (assessed alleles)": 0,
        "Standard (limited)": 0,
        "Indeterminate": 0,
        "Not tested/Reflex": 0,
        "Evidence only (no dosing rule)": 0,
        "No dosing rule in this knowledge base": 0,
    }
    audit_state_counts: dict[str, int] = {}
    for d in drug_evaluations:
        st = d["state"]
        state_counts[st] = state_counts.get(st, 0) + 1
        ast = d["audit_state"] or st
        audit_state_counts[ast] = audit_state_counts.get(ast, 0) + 1
        # Item 1a: ONE decisions list — tier_counts counts every drug carrying a
        # tier (Actionable + inferred-from-absence + Standard states), which is
        # exactly what tiles/summary/decisions-table display.
        if d.get("tier") in tier_counts and not d.get("is_preview_result") and (
            st == "Actionable"
            or st == "Actionable (inferred from absence of assessed variants)"
            or st in ("Standard (assessed alleles)", "Standard (limited)")
        ):
            tier_counts[d["tier"]] += 1
        if st == "Actionable (inferred from absence of assessed variants)" and d["tier"] in inferred_absence_tier_counts:
            inferred_absence_tier_counts[d["tier"]] += 1

    gene_counts = {"called": 0, "called_limited": 0, "indeterminate": 0, "not tested": 0}
    for g in gene_evaluations:
        if g["state"] == "called":
            if g["is_limited_normal"] or g["limitations"]:
                gene_counts["called_limited"] += 1
            else:
                gene_counts["called"] += 1
        elif g["state"] == "indeterminate":
            gene_counts["indeterminate"] += 1
        elif g["state"] == "not covered":
            pass  # Round 14 (5): excluded from coverage counts
        else:
            gene_counts["not tested"] += 1

    # Update dynamic clinical_action_level & rule count per gene from matched rules
    gene_action_tiers: dict[str, list[str]] = {}
    gene_rule_counts: dict[str, int] = {}
    for de in drug_evaluations:
        for mr in de["matched_rules"]:
            gl = str(mr.get("gene_symbol") or "").lower()
            if gl:
                gene_rule_counts[gl] = gene_rule_counts.get(gl, 0) + 1
                gene_action_tiers.setdefault(gl, []).append(str(mr.get("tier") or de.get("tier") or ""))

    # Genes covered by at least one active rule (condition genes included).
    active_rule_genes = {
        g.lower() for r in catalog.active_rules for g in _rule_condition_genes(r)
    }
    for ge in gene_evaluations:
        gl = ge["gene_symbol"].lower()
        # matched_rules_count = rules that actually matched THIS report for the gene.
        ge["matched_rules_count"] = gene_rule_counts.get(gl, 0)
        ge["approved_rules_affecting_count"] = ge["matched_rules_count"]  # deprecated alias
        tiers_hit = set(gene_action_tiers.get(gl, []))
        if ge["state"] in ("not tested", "indeterminate"):
            ge["clinical_action_level"] = "Not Confirmed (Reflex Advised)"
        elif ge.get("is_proxy_gene"):
            ge["clinical_action_level"] = "Proxy marker only – not a decision"
        elif gl not in active_rule_genes or not tiers_hit:
            ge["clinical_action_level"] = "No dosing rule"
        elif tiers_hit & {"Toxicity", "Inefficacy"}:
            ge["clinical_action_level"] = "High Action"
        elif tiers_hit & {"Reduced Dose", "Increased Dose"}:
            ge["clinical_action_level"] = "Moderate Action"
        elif "Standard" in tiers_hit:
            ge["clinical_action_level"] = "Standard"
        else:
            ge["clinical_action_level"] = "No dosing rule"
        # Item C: every gene carries exactly one primary reason code.
        if not ge.get("reason_code"):
            if ge["clinical_action_level"] == "No dosing rule":
                ge["reason_code"] = "NO_DOSING_RULE_FOR_GENE"
            elif ge["matched_rules_count"] > 0:
                ge["reason_code"] = "RULE_MATCHED"
            if ge.get("reason_code"):
                ge["reason_text"] = get_reason_text(ge["reason_code"])

    # HLA / proxy deduplicated display rows for viewer & PDF (F2)
    tested_proxy_targets = {
        g["gene_symbol"].lower().replace(" proxy", "").strip()
        for g in gene_evaluations
        if g["is_proxy_gene"] and g["state"] == "called"
    }
    consolidated_genes = []
    for g in gene_evaluations:
        gl = g["gene_symbol"].lower()
        if (not g["is_proxy_gene"]) and g["state"] == "not tested" and gl in tested_proxy_targets:
            continue
        consolidated_genes.append(g)

    # Specialty directory: exactly the 12 required specialties in order, one
    # primary specialty per drug (DB canonical_drug_specialties link first).
    by_specialty: dict[str, dict[str, Any]] = {
        sp["specialty_id"]: {
            "specialty_id": sp["specialty_id"],
            "specialty_name": sp["specialty_name"],
            "sort_order": sp["sort_order"],
            "drugs": [],
            "count": 0,
        }
        for sp in REQUIRED_SPECIALTIES
    }
    for de in drug_evaluations:
        sid = _primary_specialty_id(de["drug_name"], de.get("drug_class"), de.get("specialties") or ())
        if sid is None or sid not in by_specialty:
            continue
        by_specialty[sid]["drugs"].append(
            {
                "canonical_drug_id": de["canonical_drug_id"],
                "drug_name": de["drug_name"],
                "brand_names": de["brand_names"],
                "drug_class": de["drug_class"],
                "state": de["state"],
                "tier": de["tier"],
                "badge": de["badge"],
                "dose_directive": de["dose_directive"],
                "alternatives": de["alternatives"],
                "strength_rating": de["strength_rating"],
                "evidence_source": de["evidence_source"],
                "reason": de["reason"],
                "reason_code": de.get("reason_code"),
                "reason_text": de.get("reason_text"),
            }
        )
    for bucket in by_specialty.values():
        bucket["count"] = len(bucket["drugs"])
        bucket["drugs"].sort(key=lambda d: str(d.get("drug_name") or "").lower())

    # Unreachable rule vocabulary & unmatched called phenotypes (2.2)
    unreachable_vocab: list[dict[str, Any]] = []
    seen_unreach_keys: set[tuple[str, str]] = set()
    for r in catalog.active_rules:
        gl = r.gene_symbol.lower()
        reach_set_low = {x.lower() for x in catalog.reachable_phenotypes_by_gene.get(gl, set())}
        for tok in r.normalized_phenotypes:
            if tok and tok.lower() not in reach_set_low and (gl, tok.lower()) not in seen_unreach_keys:
                seen_unreach_keys.add((gl, tok.lower()))
                extra = catalog.unreachable_phenotypes_by_gene.get((gl, tok.lower()), {})
                unreachable_vocab.append(
                    {
                        "gene_symbol": r.gene_symbol,
                        "rule_phenotype": tok,
                        "reason": extra.get("reason", "not_in_assayable_gene_phenotype_map"),
                        "unassessed_alleles": extra.get("unassessed_alleles", []),
                    }
                )

    active_phenos_in_rules: set[tuple[str, str]] = set()
    for r in catalog.active_rules:
        gl = r.gene_symbol.lower()
        for tok in r.normalized_phenotypes:
            active_phenos_in_rules.add((gl, tok.lower()))
        for cp_key, rps in catalog.phenotype_aliases.items():
            if cp_key[0] == gl and any(rp.lower() in {t.lower() for t in r.normalized_phenotypes} for rp in rps):
                active_phenos_in_rules.add(cp_key)

    unmatched_phenotypes = [
        {"gene_symbol": pr.gene_symbol, "phenotype": pr.phenotype}
        for pr in catalog.phenotype_rules
        if (pr.gene_symbol.lower(), pr.phenotype.lower()) not in active_phenos_in_rules
    ]
    # Deduplicate unmatched_phenotypes preserving order
    seen_up: set[tuple[str, str]] = set()
    unmatched_phenotypes_uniq = []
    for item in unmatched_phenotypes:
        k = (item["gene_symbol"], item["phenotype"])
        if k not in seen_up:
            seen_up.add(k)
            unmatched_phenotypes_uniq.append(item)

    report_notices: list[str] = []
    if catalog.rule_mode == "approved_only" and catalog.approved_rules_count == 0:
        report_notices.append("no approved rules in the active release")
    if catalog.rule_mode == "provisional":
        report_notices.append("UNVALIDATED PROVISIONAL KNOWLEDGE RELEASE - NOT FOR CLINICAL USE")
        if catalog.withheld_rules:
            report_notices.append(
                f"Local rules withheld pending classification/evidence: {len(catalog.withheld_rules)}"
            )
        if catalog.cpic_draft_awaiting_tier_total:
            report_notices.append(
                f"CPIC draft recommendations matching this report: {matched_draft_cpic_count} (untiered)"
            )
    elif catalog.clinical_validation_status != "validated":
        report_notices.append("UNVALIDATED PROVISIONAL KNOWLEDGE RELEASE - NOT FOR CLINICAL USE")
    if not catalog.clinpgx_content_enabled:
        report_notices.append("ClinPGx-derived content excluded")
    if not catalog.coverage_catalog.panel_covers_cnv:
        report_notices.append("SNV-based panel; copy number variations were not assessed")

    medication_section_note = (
        None
        if has_meds
        else "No medication list supplied - active prescription collisions not evaluated"
    )
    medication_section_reason_code = None if has_meds else "NO_MEDICATION_LIST"
    medication_section_reason_text = None if has_meds else get_reason_text("NO_MEDICATION_LIST")
    clinpgx_reason_code = None if catalog.clinpgx_content_enabled else "CLINPGX_CONTENT_DISABLED"
    clinpgx_reason_text = None if catalog.clinpgx_content_enabled else get_reason_text("CLINPGX_CONTENT_DISABLED")

    if catalog.rule_mode == "approved_only" and catalog.approved_rules_count == 0:
        operating_state = "approved_only_no_approved_rules"
    elif catalog.clinical_validation_status == "validated" and catalog.rule_mode == "approved_only":
        operating_state = "validated_clinical"
    else:
        operating_state = "provisional_non_clinical"

    pop_not_spec_count = sum(
        1 for d in drug_evaluations if d.get("population_reason_code") == "POPULATION_NOT_SPECIFIED"
    )
    withheld_summary = {
        "draft_awaiting_review": catalog.draft_awaiting_review_count,
        "draft_no_tier": catalog.cpic_draft_awaiting_tier_total,
        "local_incomplete": len(catalog.withheld_rules),
        "population_not_specified": pop_not_spec_count,
        "total_withheld": (
            catalog.draft_awaiting_review_count
            + catalog.cpic_draft_awaiting_tier_total
            + len(catalog.withheld_rules)
        ),
    }
    no_approved_rules_panel = (
        {
            "visible": True,
            "title": "No approved rules in the active release",
            "reason_code": (
                "RULES_WITHHELD_DRAFT"
                if catalog.draft_awaiting_review_count > 0
                else "RULES_WITHHELD_NO_TIER"
            ),
            "reason_text": get_reason_text(
                "RULES_WITHHELD_DRAFT"
                if catalog.draft_awaiting_review_count > 0
                else "RULES_WITHHELD_NO_TIER"
            ),
            "drafts_awaiting_review": catalog.draft_awaiting_review_count,
            "drafts_awaiting_tier": catalog.cpic_draft_awaiting_tier_total,
            "local_incomplete": len(catalog.withheld_rules),
            "action": (
                "An administrator/pharmacologist must review and approve draft rules one at a time in "
                "Knowledge Base Admin (/admin/kba), or switch a non-clinical organization to provisional mode."
            ),
        }
        if operating_state == "approved_only_no_approved_rules"
        else None
    )

    # Item C: separate gene-level and drug-level primary-reason tallies.
    # Report-level codes (NO_MEDICATION_LIST, ClinPGx content) are excluded.
    gene_reason_code_counts: dict[str, int] = {}
    for ge in gene_evaluations:
        rc = ge.get("reason_code")
        if rc:
            gene_reason_code_counts[rc] = gene_reason_code_counts.get(rc, 0) + 1
    drug_reason_code_counts: dict[str, int] = {}
    population_reason_code_counts: dict[str, int] = {}
    for de in drug_evaluations:
        rc = de.get("reason_code")
        if rc:
            drug_reason_code_counts[rc] = drug_reason_code_counts.get(rc, 0) + 1
        prc = de.get("population_reason_code")
        if prc:
            population_reason_code_counts[prc] = population_reason_code_counts.get(prc, 0) + 1
    if not drug_evaluations:
        drug_reason_code_counts["DATA_NOT_LOADED"] = drug_reason_code_counts.get("DATA_NOT_LOADED", 0) + 1

    # Legacy combined field now mirrors the drug-primary tally (back-compat).
    reason_code_counts: dict[str, int] = dict(drug_reason_code_counts)

    reason_code_summary = [
        {"reason_code": code, "count": cnt, "reason_text": get_reason_text(code)}
        for code, cnt in sorted(reason_code_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]
    gene_reason_code_summary = [
        {"reason_code": code, "count": cnt, "reason_text": get_reason_text(code)}
        for code, cnt in sorted(gene_reason_code_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    policy_review_items = {
        "assay_limitation_genes_pending_review": sorted(
            lim.gene_symbol for lim in catalog.assay_limitations.values() if lim.needs_pharmacologist_review
        ),
        "withheld_local_incomplete_rules": catalog.withheld_rules,
        "cpic_draft_awaiting_tier_review_release_counts": {
            "total": catalog.cpic_draft_awaiting_tier_total,
            "panel_reachable": catalog.cpic_draft_awaiting_tier_reachable_count,
            "panel_unreachable": catalog.cpic_draft_awaiting_tier_unreachable_count,
            "matching_this_report": matched_draft_cpic_count,
        },
        "phenoconversion_null_release_conflicts": catalog.phenoconversion_conflicts_null_release,
        "phenotype_aliases_pending_verification": [
            {"gene": g, "canonical": cp, "rule_phenotypes": rps}
            for (g, cp), rps in sorted(catalog.phenotype_aliases.items())
        ],
    }

    regimen_burden = _compute_regimen_burden_score(
        has_meds=has_meds,
        resolved_meds=resolved_meds,
        drug_evaluations=drug_evaluations,
        phenoconversion_alerts=phenoconversion_alerts,
        ddi_alerts=ddi_alerts,
    )

    _rules_by_id_r14 = {r.rule_id: r for r in catalog.active_rules}
    _kb_review_label_r14 = (
        "knowledge-base entries, not yet pharmacologist-reviewed"
        if any(
            not getattr(_rules_by_id_r14.get(_mr.get("rule_id")), "reviewed_by", None)
            for _d in drug_evaluations
            for _mr in (_d.get("matched_rules") or [])
        )
        else None
    )

    _any_encoding_unverified = any(
        (g.get("encoding_unverified") or g.get("encoding_notice"))
        for g in gene_evaluations
    ) or any(d.get("encoding_notice") for d in drug_evaluations)

    executive_metrics = {
        "drugs_evaluated": len(drug_evaluations),
        "tier_counts": tier_counts,
        "preview_results_count": preview_results_count,
        "preview_results_line": (
            f"{preview_results_count} preview results" if include_unreviewed_drafts else None
        ),
        "unverified_encoding_policy": unverified_encoding_policy,
        "encoding_notice": _encoding_notice if _any_encoding_unverified else None,
        "inferred_absence_tier_counts": inferred_absence_tier_counts,
        "state_counts": state_counts,
        "no_relationship_disclaimer": (
            "absence of a relationship in this knowledge base is not evidence that a drug has no pharmacogenomic relevance"
        ),
        "gene_counts": gene_counts,
        "knowledge_base_review_label": _kb_review_label_r14,
        "specialties_count": len(by_specialty),
        "genes_total": len(gene_evaluations),
        "cpic_draft_matching_report_count": matched_draft_cpic_count,
        "regimen_burden_score": regimen_burden,
        "operating_state": operating_state,
        "withheld_summary": withheld_summary,
        "reason_code_counts": reason_code_counts,
        "drug_reason_code_counts": drug_reason_code_counts,
        "gene_reason_code_counts": gene_reason_code_counts,
        "population_reason_code_counts": population_reason_code_counts,
        "reason_code_summary": reason_code_summary,
        "gene_reason_code_summary": gene_reason_code_summary,
        "ehr_lifetime_note": (
            "Germline pharmacogenomic DNA variants remain lifetime-stable; "
            "retain this report permanently in the patient's Electronic Health Record (EHR)."
        ),
    }

    immediate_action_plan = _build_immediate_action_plan(
        drug_evaluations=drug_evaluations,
        gene_eval_by_lower=gene_eval_by_lower,
        resolved_meds=resolved_meds,
        phenoconversion_alerts=phenoconversion_alerts,
        ddi_alerts=ddi_alerts,
        has_meds=has_meds,
        catalog=catalog,
    )
    plain_language_summary = _build_plain_language_summary(
        drug_evaluations=drug_evaluations,
        gene_eval_by_lower=gene_eval_by_lower,
    )
    # Phase 5: summary carries encoding and preview notices.
    if isinstance(plain_language_summary, dict):
        if _any_encoding_unverified and _encoding_notice:
            plain_language_summary["encoding_notice"] = _encoding_notice
        if include_unreviewed_drafts:
            plain_language_summary["preview_results_line"] = f"{preview_results_count} preview results"
    elif isinstance(plain_language_summary, list):
        if _any_encoding_unverified and _encoding_notice:
            plain_language_summary.append(_encoding_notice)
        if include_unreviewed_drafts:
            plain_language_summary.append(f"{preview_results_count} preview results")
    references_formatted = _format_references_with_warnings(
        catalog.publications_pmids,
        catalog.reference_citations_by_pmid,
        catalog.references_structured,
    )
    patient_context_display = _build_patient_context_display(patient_clean, resolved_meds, has_meds)

    deterministic_core = {
        "engine_version": ENGINE_VERSION,
        "release_id": catalog.release_id,
        "release_code": catalog.release_code,
        "rule_mode": catalog.rule_mode,
        "clinpgx_content_enabled": catalog.clinpgx_content_enabled,
        "source_file_sha256": conversion.file_sha256,
        "medications": [m["canonical_name"] for m in resolved_meds],
        "patient_fields": patient_clean,
        "executive_metrics": executive_metrics,
        "genes": [
            {
                "gene_symbol": g["gene_symbol"],
                "state": g["state"],
                "diplotype": g["diplotype"],
                "possible_diplotypes": g["possible_diplotypes"],
                "display_phenotype": g["display_phenotype"],
                "phenotype_basis": g["phenotype_basis"],
            }
            for g in gene_evaluations
        ],
        "drugs": [
            {
                "canonical_drug_id": d["canonical_drug_id"],
                "state": d["state"],
                "tier": d["tier"],
                "badge": d["badge"],
                "rule_ids": [mr["rule_id"] for mr in d["matched_rules"]],
                "draft_cpic_ids": [dr["cpic_recommendation_id"] or dr["rule_id"] for dr in d["draft_cpic_recommendations"]],
            }
            for d in drug_evaluations
        ],
        "phenoconversion_alerts": [p["rule_id"] for p in phenoconversion_alerts],
        "ddi_alerts": [d["interaction_id"] for d in ddi_alerts],
    }
    content_sha256 = _compute_content_sha256(deterministic_core)

    # Collect exact data sources present in this report payload for methodology attribution (A1)
    used_source_keys: set[str] = set()
    for g in gene_evaluations:
        if g.get("source_key"):
            used_source_keys.add(str(g["source_key"]))
    for p in phenoconversion_alerts:
        if p.get("source_key"):
            used_source_keys.add(str(p["source_key"]))
    for ddi in ddi_alerts:
        if ddi.get("source_key"):
            used_source_keys.add(str(ddi["source_key"]))
    for de in drug_evaluations:
        for mr in de["matched_rules"]:
            if mr.get("source_key"):
                used_source_keys.add(str(mr["source_key"]))
        for dr in de["draft_cpic_recommendations"]:
            if dr.get("source_key"):
                used_source_keys.add(str(dr["source_key"]))
        for ev in de["annotation_evidence"]:
            if ev.get("source_key"):
                used_source_keys.add(str(ev["source_key"]))
    for ref in catalog.references_structured:
        if ref.get("source_key"):
            used_source_keys.add(str(ref["source_key"]))

    data_sources_used: list[dict[str, Any]] = []
    for sk in sorted(used_source_keys):
        lic = catalog.licenses_by_source_key.get(sk)
        if lic:
            data_sources_used.append(
                {
                    "license_id": int(lic["id"]),
                    "source_key": lic["source_key"],
                    "source_authority": lic["source_authority"],
                    "license_name": lic["license_name"],
                    "license_url": lic["license_url"],
                    "attribution_text": lic["attribution_text"],
                    "commercial_use_allowed": lic["commercial_use_allowed"],
                    "share_alike": lic["share_alike"],
                    "status": lic["status"],
                    "quoted_from": lic["quoted_from"],
                }
            )

    license_review_pending = any(
        s["status"] == "not_stated" or s["share_alike"] is True or s["commercial_use_allowed"] is False
        for s in data_sources_used
    )
    attribution_lines = [s["attribution_text"] for s in data_sources_used if s.get("attribution_text")]
    if license_review_pending:
        attribution_lines.append("License review pending")

    audit_json = {
        "conversion": conversion.to_audit_dict(),
        "per_gene_coverage": coverage_report["genes"],
        "per_gene_limitations": {
            g["gene_symbol"]: {
                "limitations": g["limitations"],
                "unassessed_alleles": g["unassessed_alleles"],
                "policy_pending_review": g["policy_pending_review"],
            }
            for g in gene_evaluations
            if g["limitations"] or g["unassessed_alleles"]
        },
        "rule_provenance_labels": {
            str(_mr.get("rule_id")): _mr.get("provenance_label")
            for _d in drug_evaluations
            for _mr in (_d.get("matched_rules") or [])
            if _mr.get("rule_id") is not None
        },
        "rules_matched_ids": sorted(set(matched_rule_ids)),
        "rules_unmatched_ids": sorted(unmatched_rule_ids),
        "withheld_local_rules_count": len(catalog.withheld_rules),
        "withheld_local_rule_ids": [w["rule_id"] for w in catalog.withheld_rules],
        "cpic_draft_awaiting_tier_total": catalog.cpic_draft_awaiting_tier_total,
        "cpic_draft_awaiting_tier_reachable_count": catalog.cpic_draft_awaiting_tier_reachable_count,
        "cpic_draft_awaiting_tier_unreachable_count": catalog.cpic_draft_awaiting_tier_unreachable_count,
        "cpic_draft_matching_report_count": matched_draft_cpic_count,
        "drugs_by_state": state_counts,
        "drugs_by_audit_state": audit_state_counts,
        "tier_counts": tier_counts,
        "release_code": catalog.release_code,
        "clinical_validation_status": catalog.clinical_validation_status,
        "normal_phenotype_policy": normal_policy_r14,
        "rule_mode": catalog.rule_mode,
        "clinpgx_content_enabled": catalog.clinpgx_content_enabled,
        "data_sources_used": data_sources_used,
        "license_review_pending": license_review_pending,
        "unreachable_rule_vocabulary": unreachable_vocab,
        "unmatched_called_phenotypes": unmatched_phenotypes_uniq,
        "excluded_canonical_drugs": list(catalog.excluded_canonical_drugs),
        "cpic_unassessed_allele_counts_for_review": dict(catalog.cpic_unassessed_counts_by_gene),
        "needs_pharmacologist_review": policy_review_items,
    }

    methodology_meta = {
        "source_format": conversion.source_format,
        "source_encoding": conversion.source_encoding,
        "genome_build": conversion.genome_build,
        "strand_convention": conversion.strand_convention,
        "strand_spec_url": conversion.strand_spec_url,
        "release_code": catalog.release_code,
        "clinical_validation_status": catalog.clinical_validation_status,
        "rule_mode": catalog.rule_mode,
        "clinpgx_content_enabled": catalog.clinpgx_content_enabled,
        "excluded_content_note": (
            None
            if catalog.clinpgx_content_enabled
            else "ClinPGx-derived rules, annotations, guideline summaries, and references excluded per organization clinpgx_content_enabled=false setting."
        ),
        "withheld_local_rules_count": len(catalog.withheld_rules),
        "cpic_draft_awaiting_tier_total": catalog.cpic_draft_awaiting_tier_total,
        "cpic_draft_awaiting_tier_reachable_count": catalog.cpic_draft_awaiting_tier_reachable_count,
        "cpic_draft_awaiting_tier_unreachable_count": catalog.cpic_draft_awaiting_tier_unreachable_count,
        "cpic_draft_matching_report_count": matched_draft_cpic_count,
        "operating_state": operating_state,
        "withheld_summary": withheld_summary,
        "reason_code_counts": reason_code_counts,
        "excluded_canonical_drugs": list(catalog.excluded_canonical_drugs),
        "panel_scope_note": "result limited to alleles assessed on this panel",
        "no_relationship_disclaimer": (
            "absence of a relationship in this knowledge base is not evidence that a drug has no pharmacogenomic relevance"
        ),
        "gene_allele_coverage_table": [
            {
                "gene_symbol": gsym,
                "assessed_alleles": meta["assessed_alleles"],
                "other_cpic_alleles": meta["cpic_unassessed_alleles_display"],
                "review_status": "informational — for pharmacologist review",
            }
            for gsym, meta in sorted(catalog.cpic_unassessed_counts_by_gene.items())
        ],
        "data_sources_used": data_sources_used,
        "license_review_pending": license_review_pending,
        "license_notice": "License review pending" if license_review_pending else None,
        "data_attribution": " ".join(attribution_lines),
    }

    result_payload = {
        "engine_version": ENGINE_VERSION,
        "content_sha256": content_sha256,
        "source_file_sha256": conversion.file_sha256,
        "sample_id": conversion.sample_id,
        "release": {
            "id": catalog.release_id,
            "release_code": catalog.release_code,
            "source_authority": catalog.source_authority,
            "cpic_version": catalog.cpic_version,
            "dpwg_version": catalog.dpwg_version,
            "pharmvar_version": catalog.pharmvar_version,
            "clinical_validation_status": catalog.clinical_validation_status,
            "validated_by": getattr(catalog, "validated_by_name", None),
            "validated_by_user_id": getattr(catalog, "validated_by_user_id", None),
            "rule_mode": catalog.rule_mode,
            "clinpgx_content_enabled": catalog.clinpgx_content_enabled,
            "withheld_local_rules_count": len(catalog.withheld_rules),
            "cpic_draft_matching_report_count": matched_draft_cpic_count,
        },
        "patient": patient_clean,
        "patient_context_display": patient_context_display,
        "medications_supplied": has_meds,
        "resolved_medications": resolved_meds,
        "medication_section_note": medication_section_note,
        "medication_section_reason_code": medication_section_reason_code,
        "medication_section_reason_text": medication_section_reason_text,
        "clinpgx_reason_code": clinpgx_reason_code,
        "clinpgx_reason_text": clinpgx_reason_text,
        "operating_state": operating_state,
        "withheld_summary": withheld_summary,
        "no_approved_rules_panel": no_approved_rules_panel,
        "reason_code_counts": reason_code_counts,
        "drug_reason_code_counts": drug_reason_code_counts,
        "gene_reason_code_counts": gene_reason_code_counts,
        "population_reason_code_counts": population_reason_code_counts,
        "reason_code_summary": reason_code_summary,
        "gene_reason_code_summary": gene_reason_code_summary,
        "report_notices": report_notices,
        "methodology": methodology_meta,
        "knowledge_base_review_label": _kb_review_label_r14,
        "executive_metrics": executive_metrics,
        "preview_results_count": preview_results_count,
        "preview_results_line": (
            f"{preview_results_count} preview results" if include_unreviewed_drafts else None
        ),
        "preview_drugs": [
            {"drug_name": d["drug_name"], "preview_tag": d.get("preview_tag"), "tier": d.get("tier")}
            for d in drug_evaluations
            if d.get("is_preview_result")
        ],
        "unverified_encoding_policy": unverified_encoding_policy,
        "encoding_notice": _encoding_notice if _any_encoding_unverified else None,
        "include_unreviewed_drafts": bool(include_unreviewed_drafts),
        "gene_results": gene_evaluations,
        "consolidated_gene_results": consolidated_genes,
        "drug_results": drug_evaluations,
        "actionable_drugs": [d for d in drug_evaluations if d["state"] == "Actionable"],
        "actionable_inferred_absence_drugs": [
            d for d in drug_evaluations if d["state"] == "Actionable (inferred from absence of assessed variants)"
        ],
        "draft_cpic_drugs": [
            d for d in drug_evaluations if d["state"] == "Draft CPIC recommendation available (untiered)"
        ],
        "standard_assessed_drugs": [d for d in drug_evaluations if d["state"] == "Standard (assessed alleles)"],
        "standard_limited_drugs": [d for d in drug_evaluations if d["state"] == "Standard (limited)"],
        "evidence_only_drugs": [d for d in drug_evaluations if d["state"] == "Evidence only (no dosing rule)"],
        "no_relationship_drugs": [
            d for d in drug_evaluations if d["state"] == "No dosing rule in this knowledge base"
        ],
        "immediate_action_plan": immediate_action_plan,
        "plain_language_summary": plain_language_summary,
        "specialty_directory": sorted(by_specialty.values(), key=lambda x: (x["sort_order"], x["specialty_name"])),
        "phenoconversion_alerts": phenoconversion_alerts,
        "ddi_alerts": ddi_alerts,
        "references_pmids": catalog.publications_pmids,
        "references_structured": catalog.references_structured,
        "references_formatted": references_formatted,
        "lab_signature_config": catalog.lab_signature_config,
        "audit": audit_json,
    }
    # Dynamic DB-driven enrichment: locked badge tiers, explicit assay-requirement statuses,
    # panel-limitation caveats, and dev-draft banner loaded strictly from PostgreSQL config tables.
    _disclaimers = getattr(catalog, "system_disclaimers_by_key", None) or {}
    _badge_tax = getattr(catalog, "badge_taxonomy", None) or []
    _panel_lims = getattr(catalog, "assay_panel_limitations", None) or []
    _badge_by_code = {str(b.get("badge_code") or "").upper(): b for b in _badge_tax}
    _dev_draft_banner_text = _disclaimers.get("dev_draft_banner")
    _rule_by_id = {r.rule_id: r for r in catalog.active_rules}
    _any_dev_unsigned = bool(getattr(catalog, "kb_release_status", None) == "DEV_DRAFT")
    _assay_reqs = getattr(catalog, "assay_requirements_by_drug", None) or {}
    _requires_assay_drugs: list[dict[str, Any]] = []
    _omitted_drugs: list[dict[str, Any]] = []

    for _d in drug_evaluations:
        _dn_low = str(_d.get("drug_name") or "").strip().lower()
        _req_meta = _assay_reqs.get(_dn_low)
        _rel_genes_low = {str(g).strip().lower() for g in (_d.get("related_genes") or [])}
        _mrules = _d.get("matched_rules") or []
        _top_mr = _mrules[0] if _mrules else None
        _top_rule_obj = _rule_by_id.get(int(_top_mr["rule_id"])) if (_top_mr and _top_mr.get("rule_id") is not None) else None

        if _top_rule_obj is not None:
            if _top_rule_obj.dev_release_status == "DEV_AI_PREAUDITED_PENDING_CLINICAL_SIGNOFF" or not _top_rule_obj.reviewer_signoff:
                _any_dev_unsigned = True
            _badge = _top_rule_obj.proposed_action
            if not _badge:
                _rk = str(_top_rule_obj.recommendation_key or "").upper()
                _badge = (
                    "AVOID_HIGH_RISK" if _rk == "TOXICITY"
                    else "DOSE_ADJUST" if _rk in ("REDUCE", "INCREASE", "LACK OF EFFICACY")
                    else "STANDARD" if _rk == "STANDARD"
                    else "OMIT"
                )
            _d["proposed_action"] = _badge
            _d["dev_release_status"] = _top_rule_obj.dev_release_status or "DEV_AI_PREAUDITED_PENDING_CLINICAL_SIGNOFF"
            if _top_rule_obj.clinician_text:
                _d["clinician_text"] = _top_rule_obj.clinician_text
            if _top_rule_obj.source_authority:
                _d["guideline_source"] = _top_rule_obj.source_authority
            # Dynamically attach panel limitation caveats driven by assay_panel_limitations rows.
            for _lim in _panel_lims:
                _miss_g = str(_lim.get("trigger_missing_gene") or "").strip()
                if not _miss_g:
                    continue
                _aff = {str(x).strip().lower() for x in (_lim.get("affected_drugs_mapping") or [])}
                if _dn_low not in _aff:
                    continue
                _trig_g = str(_lim.get("trigger_gene") or "").strip().lower()
                if _trig_g and _trig_g not in _rel_genes_low:
                    continue
                if (gene_eval_by_lower.get(_miss_g.lower()) or {}).get("state") != "called":
                    _warn_txt = str(_lim.get("limitation_text") or "").strip()
                    if _warn_txt and _warn_txt not in str(_d.get("clinician_text") or ""):
                        _d["clinician_text"] = (str(_d.get("clinician_text") or "") + " " + _warn_txt).strip()
                    if _d.get("proposed_action") == "STANDARD":
                        _d["proposed_action"] = "STANDARD_WITH_CAVEAT"
                    if _req_meta:
                        _d["assay_requirement"] = _req_meta
        elif (
            _req_meta is not None
            and str(_req_meta.get("status_badge") or "").upper() == "NOT_TESTED_REQUIRES_ASSAY"
            and bool(_req_meta.get("high_risk_flag", True))
            and not bool(_req_meta.get("exclude_from_actionable", False))
            and not (
                bool([g.strip() for g in re.split(r"[,;]+", str(_req_meta.get("required_genes") or "")) if g.strip()])
                and all(
                    (
                        (ge := (
                            gene_eval_by_lower.get(rg.lower())
                            or (
                                gene_eval_by_lower.get(rg.split("*", 1)[0].lower())
                                if ("*" in rg and not rg.upper().startswith("HLA-"))
                                else None
                            )
                        )) is not None
                        and ge.get("state") == "called"
                        and not ge.get("is_proxy_gene")
                    )
                    for rg in [g.strip() for g in re.split(r"[,;]+", str(_req_meta.get("required_genes") or "")) if g.strip()]
                )
            )
        ):
            _d["proposed_action"] = "NOT_TESTED_REQUIRES_ASSAY"
            _d["clinician_text"] = _req_meta["clinician_text"]
            _d["guideline_source"] = _req_meta["guideline_source"]
            _d["assay_requirement"] = _req_meta
            _requires_assay_drugs.append(_d)
        elif str(_d.get("state") or "") in ("No dosing rule in this knowledge base", "Evidence only (no dosing rule)"):
            _d["proposed_action"] = "NO_GUIDELINE_ON_FILE"
            _omitted_drugs.append(_d)
        else:
            _d["proposed_action"] = "OMIT"
            _omitted_drugs.append(_d)

        # DB-driven policy flags from pgx_assay_requirements (no hardcoded drug names).
        if _req_meta is not None:
            if not bool(_req_meta.get("high_risk_flag", True)) and "G6PD" in str(_req_meta.get("assay_category") or "").upper():
                _d["high_risk_g6pd_flag"] = False
            if bool(_req_meta.get("exclude_from_actionable", False)):
                _excl_genes = {
                    g.strip().lower()
                    for g in str(_req_meta.get("required_genes") or "").split(",")
                    if g.strip()
                }
                if not _excl_genes or _rel_genes_low == _excl_genes:
                    _d["proposed_action"] = "OMIT"

        _bm = _badge_by_code.get(str(_d.get("proposed_action") or "").upper())
        if _bm:
            _d["badge_meta"] = {
                "badge_code": _bm["badge_code"],
                "display_label": _bm["display_label"],
                "semantic_token": _bm["semantic_token"],
                "severity_rank": _bm["severity_rank"],
            }

    # Ensure guideline_authorities metadata is attached for PDF Section 8 structured citations
    result_payload["guideline_authorities"] = list(getattr(catalog, "guideline_authorities", None) or [])

    # Mathematical reconciliation & Actionable PGx Panel Coverage metrics (computed strictly from drug_evaluations)
    _rec_decided = sum(
        1 for d in drug_evaluations
        if d.get("tier") and str(d.get("state") or "").startswith(("Actionable", "Standard"))
    )
    _rec_indet = sum(1 for d in drug_evaluations if str(d.get("state") or "") == "Indeterminate")
    _rec_req_test = sum(
        1 for d in drug_evaluations
        if str(d.get("state") or "") == "Not tested/Reflex"
        or (not d.get("tier") and str(d.get("proposed_action") or "").upper() == "NOT_TESTED_REQUIRES_ASSAY")
    )
    _rec_no_guideline = len(drug_evaluations) - (_rec_decided + _rec_indet + _rec_req_test)
    _act_pgx_total = _rec_decided + _rec_indet + _rec_req_test
    _act_pgx_pct = round((_rec_decided / _act_pgx_total) * 100.0, 1) if _act_pgx_total > 0 else 0.0
    executive_metrics["reconciled_counts"] = {
        "total_screened": len(drug_evaluations),
        "decided": _rec_decided,
        "indeterminate": _rec_indet,
        "requires_testing": _rec_req_test,
        "no_guideline": _rec_no_guideline,
        "actionable_pgx_total": _act_pgx_total,
        "actionable_pgx_resulted": _rec_decided,
        "actionable_pgx_pct": _act_pgx_pct,
    }

    result_payload["is_dev_draft"] = bool(_any_dev_unsigned)
    result_payload["dev_release_status"] = (
        "DEV_AI_PREAUDITED_PENDING_CLINICAL_SIGNOFF" if _any_dev_unsigned else "CLINICALLY_SIGNED_OFF"
    )
    result_payload["dev_draft_banner"] = _dev_draft_banner_text if _any_dev_unsigned else None
    result_payload["methodology_limitations"] = _disclaimers.get("methodology_limitations")
    result_payload["badge_taxonomy"] = _badge_tax
    result_payload["system_disclaimers"] = _disclaimers
    result_payload["assay_panel_limitations"] = _panel_lims
    result_payload["requires_additional_testing_drugs"] = _requires_assay_drugs
    result_payload["omitted_or_no_guideline_drugs"] = _omitted_drugs

    # Shared canonical report tables consumed identically by BOTH the web viewer
    # and pgx_pdf_report.py so Section 4 and the 12 specialty-wise tables never drift.
    result_payload["shared_report_model"] = build_shared_report_model(result_payload)
    # Round 6 Part A: build the audit source trace from THIS run's catalog and
    # conversion, and store it in the payload. Never re-derived afterwards.
    from app.services.pgx_source_trace import build_source_trace

    result_payload["source_trace"] = build_source_trace(result_payload, catalog, conversion)
    validate_report_consistency(result_payload)
    return result_payload


def _render_patient_message_from_rule(
    mr: dict[str, Any],
    gene_eval_by_lower: dict[str, dict[str, Any]],
) -> Optional[str]:
    gsym = str(mr.get("gene_symbol") or "")
    ge = gene_eval_by_lower.get(gsym.lower(), {})
    tmpl = mr.get("patient_message_template")
    if tmpl and str(tmpl).strip():
        ctx = {
            "gene": gsym,
            "diplotype": ge.get("diplotype") or "called variant",
            "phenotype": ge.get("display_phenotype") or ge.get("phenotype") or "",
            "drug": mr.get("drug_name") or "",
        }
        try:
            return str(tmpl).format_map(ctx).strip()
        except Exception:
            return str(tmpl).strip()
    imp = mr.get("implications")
    if isinstance(imp, dict) and gsym in imp and imp[gsym]:
        return f"{gsym}: {imp[gsym]}"
    if mr.get("rationale"):
        return str(mr["rationale"]).strip()
    return None


def _compute_regimen_burden_score(
    *,
    has_meds: bool,
    resolved_meds: list[dict[str, Any]],
    drug_evaluations: list[dict[str, Any]],
    phenoconversion_alerts: list[dict[str, Any]],
    ddi_alerts: list[dict[str, Any]],
) -> Optional[dict[str, Any]]:
    """Compute Medication Regimen Burden Score (0-100) ONLY from supplied active meds & DB alerts."""
    if not has_meds:
        return None
    by_cid = {d["canonical_drug_id"]: d for d in drug_evaluations}
    by_name = {d["drug_name"].lower(): d for d in drug_evaluations}
    tier_weights = {"Toxicity": 20, "Inefficacy": 15, "Reduced Dose": 10, "Increased Dose": 8}

    genomic_collisions = 0
    antithrombotic_bleeding_index = 0
    seen_cids: set[Any] = set()
    for m in resolved_meds:
        de = by_cid.get(m.get("canonical_drug_id")) or by_name.get(str(m.get("canonical_name") or "").lower())
        if not de or de["canonical_drug_id"] in seen_cids:
            continue
        seen_cids.add(de["canonical_drug_id"])
        if de["state"] == "Actionable" and de.get("tier") in tier_weights:
            genomic_collisions += tier_weights[de["tier"]]
            dclass_low = str(de.get("drug_class") or "").lower()
            atc_up = str(de.get("atc_code") or "").upper()
            if atc_up.startswith("B01") or any(tok in dclass_low for tok in ("anticoagulant", "antiplatelet", "antithrombotic")):
                antithrombotic_bleeding_index += 12

    genomic_collisions = min(50, genomic_collisions)
    phenoconversion_contributions = min(30, len(phenoconversion_alerts) * 15)
    antithrombotic_bleeding_index = min(20, antithrombotic_bleeding_index + len(ddi_alerts) * 10)
    total = min(100, genomic_collisions + phenoconversion_contributions + antithrombotic_bleeding_index)
    level = "HIGH" if total >= 60 else ("MODERATE" if total >= 25 else "LOW")
    return {
        "total_score": total,
        "risk_level": level,
        "genomic_collisions": genomic_collisions,
        "phenoconversion_contributions": phenoconversion_contributions,
        "antithrombotic_bleeding_index": antithrombotic_bleeding_index,
        "evaluated_medications_count": len(resolved_meds),
    }


def _build_immediate_action_plan(
    *,
    drug_evaluations: list[dict[str, Any]],
    gene_eval_by_lower: dict[str, dict[str, Any]],
    resolved_meds: list[dict[str, Any]],
    phenoconversion_alerts: list[dict[str, Any]],
    ddi_alerts: list[dict[str, Any]],
    has_meds: bool,
    catalog: Phase2ReferenceCatalog,
) -> dict[str, Any]:
    med_by_cid: dict[int, dict[str, Any]] = {}
    med_by_name: dict[str, dict[str, Any]] = {}
    for rm in resolved_meds:
        if rm.get("canonical_drug_id") is not None:
            med_by_cid[int(rm["canonical_drug_id"])] = rm
        med_by_name[_norm_token(rm.get("canonical_name"))] = rm

    tier_rank = {"Toxicity": 0, "Inefficacy": 1, "Reduced Dose": 2, "Increased Dose": 3}
    actionable_candidates = [
        d for d in drug_evaluations
        if d["state"] in ("Actionable", "Actionable (inferred from absence of assessed variants)")
        and not d.get("is_preview_result")
    ]

    def _card_sort_key(de: dict[str, Any]) -> tuple[int, int, str]:
        is_rx = (de["canonical_drug_id"] in med_by_cid) or (_norm_token(de["drug_name"]) in med_by_name)
        tr = tier_rank.get(str(de.get("tier") or ""), 9)
        return (0 if is_rx else 1, tr, de["drug_name"])

    actionable_candidates.sort(key=_card_sort_key)

    cards: list[dict[str, Any]] = []
    prn_alerts: list[dict[str, Any]] = []
    transition_pathway: list[dict[str, Any]] = []

    for idx, de in enumerate(actionable_candidates, 1):
        med_match = med_by_cid.get(de["canonical_drug_id"]) or med_by_name.get(_norm_token(de["drug_name"]))
        mrs = de.get("matched_rules") or []
        if not mrs:
            continue
        top_mr = mrs[0]
        driving_genes = []
        seen_g: set[str] = set()
        _fg_primary = str(de.get("firing_gene") or de.get("primary_gene") or "")
        _ordered_gs = ([_fg_primary] if _fg_primary else []) + [
            str(mr.get("gene_symbol") or "") for mr in mrs
        ]
        for gs in _ordered_gs:
            if not gs or gs in seen_g:
                continue
            ge = gene_eval_by_lower.get(gs.lower(), {})
            if ge.get("state") != "called":
                continue
            _dip_l = str(ge.get("diplotype") or "").lower()
            if ("indeterminate" in _dip_l or "unphased" in _dip_l) and _fg_primary and gs.lower() != _fg_primary.lower():
                continue
            seen_g.add(gs)
            driving_genes.append(
                {
                    "gene_symbol": gs,
                    "diplotype": ge.get("display_diplotype") or ge.get("diplotype"),
                    "phenotype": ge.get("display_phenotype") or ge.get("phenotype"),
                }
            )
            if _fg_primary and gs.lower() == _fg_primary.lower():
                break
        if not driving_genes:
            continue

        rel_pconvs = [
            pc for pc in phenoconversion_alerts
            if str(pc.get("target_enzyme") or "").lower() in {g["gene_symbol"].lower() for g in driving_genes}
        ]
        rel_ddis = [
            ddi for ddi in ddi_alerts
            if _norm_token(de["drug_name"]) in {_norm_token(ddi.get("drug_a")), _norm_token(ddi.get("drug_b"))}
        ]
        pmsg = _render_patient_message_from_rule(top_mr, gene_eval_by_lower)
        action_line = top_mr.get("dose_directive") or top_mr.get("action") or de.get("reason") or ""

        card = {
            "priority": idx,
            "canonical_drug_id": de["canonical_drug_id"],
            "drug_name": de["drug_name"],
            "drug_class": de.get("drug_class"),
            "tier": de.get("tier"),
            "state": de["state"],
            "is_active_rx": bool(med_match),
            "current_dose": med_match.get("dose") if med_match else None,
            "current_route": med_match.get("route") if med_match else None,
            "current_indication": med_match.get("indication") if med_match else de.get("indication"),
            "is_prn": bool(med_match.get("is_prn")) if med_match else False,
            "driving_genes": driving_genes,
            "source_ids": [mr["rule_id"] for mr in mrs if mr.get("rule_id") is not None],
            "guideline_source": (
                f"{top_mr.get('source_authority') or 'CPIC'} "
                f"{'Level ' + str(de.get('cpic_level')).replace('Level', '').strip() if de.get('cpic_level') else (top_mr.get('source_version') or '')}"
            ).strip(),
            "strength": top_mr.get("classification") or top_mr.get("cpic_classification"),
            "evidence_level": (
                f"CPIC Level {str(de.get('cpic_level')).replace('Level', '').strip()}"
                if de.get("cpic_level")
                else (top_mr.get("evidence_level") or top_mr.get("cpic_level") or top_mr.get("dpwg_level"))
            ),
            "action_line": action_line,
            "key_monitoring": top_mr.get("monitoring") or f"Not specified in stored Rule #{top_mr.get('rule_id')}",
            "rationale": top_mr.get("rationale") or top_mr.get("source_passage") or "",
            "alternatives": list(de.get("alternatives") or []),
            "patient_message": pmsg,
            "encoding_notice": de.get("encoding_notice") or "",
            "phenoconversion_notes": [
                f"{p['perpetrator_drug']} -> {p['target_enzyme']}: {p.get('unquantified_shift_note') or p.get('phenotype_shift') or p.get('effect')}"
                for p in rel_pconvs
            ],
            "ddi_notes": [
                f"{ddi['drug_a']} + {ddi['drug_b']} ({ddi['severity']}): {ddi.get('recommendation') or ddi.get('clinical_effect')}"
                for ddi in rel_ddis
            ],
        }
        cards.append(card)
        if card["is_prn"]:
            prn_alerts.append(
                {
                    "drug_name": card["drug_name"],
                    "tier": card["tier"],
                    "action_line": card["action_line"],
                    "rule_ids": card["source_ids"],
                }
            )
        transition_pathway.append(
            {
                "step_number": idx,
                "card_priority": card["priority"],
                "drug_name": card["drug_name"],
                "tier": card["tier"],
                "rule_ids": card["source_ids"],
                "directive": card["action_line"],
            }
        )

    # Explicit blockers list for empty states / unevaluated drugs
    uncalled_genes = [
        {
            "gene_symbol": ge["gene_symbol"],
            "state": ge["state"],
            "reason": ge["display_phenotype"],
        }
        for ge in gene_eval_by_lower.values()
        if ge["state"] != "called"
    ]
    unevaluated_drugs = [
        {
            "drug_name": d["drug_name"],
            "state": d["state"],
            "reason": d["reason"],
            "reason_code": d.get("reason_code"),
            "reason_text": d.get("reason_text"),
        }
        for d in drug_evaluations
        if d["state"] in ("Not tested/Reflex", "Indeterminate", "Evidence only (no dosing rule)", "Draft CPIC recommendation available (untiered)")
    ]
    blockers = {
        "medications_supplied": has_meds,
        "rule_mode": catalog.rule_mode,
        "approved_rules_count": catalog.approved_rules_count,
        "withheld_local_rules_count": len(catalog.withheld_rules),
        "cpic_draft_awaiting_tier_total": catalog.cpic_draft_awaiting_tier_total,
        "uncalled_or_indeterminate_genes": sorted(uncalled_genes, key=lambda x: x["gene_symbol"]),
        "unevaluated_drugs_sample": unevaluated_drugs[:40],
        "unevaluated_drugs_total": len(unevaluated_drugs),
    }

    return {
        "shown": bool(cards or has_meds),
        "actionable_cards_count": len(cards),
        "cards": cards,
        "prn_alerts": prn_alerts,
        "transition_pathway": transition_pathway,
        "empty_state_blockers": blockers,
    }


def _build_plain_language_summary(
    *,
    drug_evaluations: list[dict[str, Any]],
    gene_eval_by_lower: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    categories: dict[str, list[dict[str, Any]]] = {
        "Avoid": [],
        "Reduce dose": [],
        "Increase dose": [],
        "Tested normal": [],
        "Not tested (reflex advised)": [],
    }
    sym_map = {
        "Toxicity": "[!]",
        "Inefficacy": "[X]",
        "Reduced Dose": "[v]",
        "Increased Dose": "[^]",
        "Standard": "[*]",
    }
    for d in drug_evaluations:
        st = d["state"]
        tier = d.get("tier")
        matched = d.get("matched_rules") or []
        ann = d.get("annotation_evidence") or []

        if st in ("Actionable", "Actionable (inferred from absence of assessed variants)"):
            cat_key = "Avoid" if tier in ("Toxicity", "Inefficacy") else ("Reduce dose" if tier == "Reduced Dose" else "Increase dose")
        elif st in ("Standard (assessed alleles)", "Standard (limited)"):
            cat_key = "Tested normal"
        elif st in ("Not tested/Reflex", "Indeterminate"):
            cat_key = "Not tested (reflex advised)"
        elif st in ("Evidence only (no dosing rule)", "Draft CPIC recommendation available (untiered)"):
            continue
        else:
            continue

        gene_syms = sorted(
            {mr.get("gene_symbol") for mr in matched if mr.get("gene_symbol")}
            if matched
            else set(d.get("annotated_master_genes") or [])
        )
        gene_calls = []
        for gs in gene_syms:
            ge = gene_eval_by_lower.get(gs.lower())
            if ge:
                gene_calls.append(
                    {
                        "gene_symbol": gs,
                        "diplotype": ge.get("diplotype") or ge.get("state"),
                        "phenotype": ge.get("display_phenotype") or ge.get("phenotype"),
                    }
                )

        if matched:
            top_mr = matched[0]
            plain_eng = _render_patient_message_from_rule(top_mr, gene_eval_by_lower) or d.get("reason") or ""
            ev_strength = top_mr.get("classification") or top_mr.get("cpic_classification") or ""
            ev_src = d.get("evidence_source") or top_mr.get("source_authority") or "DATABASE"
            safer = list(d.get("alternatives") or [])
            dose_dir = d.get("dose_directive")
        else:
            plain_eng = d.get("reason") or "Not evaluated on this panel"
            ev_strength = "Reflex / Uncalled" if cat_key == "Not tested (reflex advised)" else "Annotation"
            ev_src = "; ".join(sorted({str(e.get("source_authority") or e.get("source_table")) for e in ann})) or "DATABASE"
            safer = []
            dose_dir = None

        categories[cat_key].append(
            {
                "canonical_drug_id": d["canonical_drug_id"],
                "drug_name": d["drug_name"],
                "brand_names": d.get("brand_names"),
                "indication": d.get("indication"),
                "gene_calls": gene_calls,
                "plain_english": plain_eng,
                "action_summary": dose_dir or plain_eng,
                "safer_options": safer,
                "state": st,
                "tier": tier,
                "symbol": sym_map.get(str(tier or ""), "[-]"),
                "evidence_strength": ev_strength,
                "evidence_source": ev_src,
                "clinician_review_marker": "Clinician review advised",
            }
        )

    return {"categories": categories}


def _format_references_with_warnings(
    pmids: list[str],
    ref_citations_by_pmid: dict[str, dict[str, Any]],
    refs_structured: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    formatted: list[dict[str, Any]] = []
    seen: set[str] = set()
    for pmid in pmids:
        p = str(pmid).strip()
        if not p or p in seen:
            continue
        seen.add(p)
        cit = ref_citations_by_pmid.get(p)
        if cit:
            authors = cit.get("authors") or []
            auth_str = (
                ", ".join(str(a) for a in authors[:3]) + (" et al." if len(authors) > 3 else "")
            ) if isinstance(authors, list) and authors else "CPIC/ClinPGx Authors"
            auth_disp = auth_str if auth_str.endswith(".") else f"{auth_str}."
            yr = cit.get("year") or ""
            vol = cit.get("volume") or ""
            pgs = cit.get("pages") or ""
            jrn = cit.get("journal") or ""
            vol_pg = f"{yr};{vol}:{pgs}." if (vol and pgs) else (f"{yr}." if yr else "")
            line = " ".join(
                part for part in (auth_disp, f"{cit.get('title')}.", f"{jrn}.", vol_pg, f"PMID: {p}") if part
            ).replace("et al..", "et al.").replace("mecaptopurine", "mercaptopurine")
            formatted.append(
                {
                    "pmid": p,
                    "formatted": line,
                    "resolved": True,
                    "url": cit.get("url"),
                    "source_authority": cit.get("source_authority"),
                    "license_id": cit.get("license_id"),
                }
            )
        else:
            logger.warning("Reference citation missing in reference_citations table for PMID %s", p)
            formatted.append(
                {
                    "pmid": p,
                    "formatted": f"PMID: {p}",
                    "resolved": False,
                    "url": f"https://pubmed.ncbi.nlm.nih.gov/{p}/",
                }
            )
    return formatted


def _serialize_matched_rule(
    mr: PgxRuleEntry,
    match_reason: str,
    catalog: Phase2ReferenceCatalog,
    drug: CanonicalDrugEntry,
    *,
    pop_label: Optional[str] = None,
) -> dict[str, Any]:
    return {
        "provenance": "DATABASE",
        "provenance_label": (
            f"source: CPIC recommendation {mr.cpic_recommendation_id}"
            if mr.cpic_recommendation_id is not None else "source unverified"
        ),
        "rule_id": mr.rule_id,
        "release_code": catalog.release_code,
        "source_release_id": mr.source_release_id if mr.source_release_id is not None else catalog.release_id,
        "preview_tag": (
            "UNREVIEWED DRAFT RULE"
            if str(mr.approval_status or "").lower() == "draft"
            else ""
        ),
        "approval_status": mr.approval_status,
        "gene_symbol": mr.gene_symbol,
        "drug_name": drug.canonical_name,
        "recommendation_key": mr.recommendation_key,
        "tier": mr.tier,
        "severity": mr.severity,
        "classification": mr.classification,
        "evidence_level": mr.evidence_level,
        "fda_label_flag": mr.fda_label_flag,
        "cpic_level": mr.cpic_level,
        "dpwg_level": mr.dpwg_level,
        "source_version": mr.source_version,
        "drug_class": drug.drug_class,
        "required_genes": _rule_condition_genes(mr),
        "modifier_genes": _rule_modifier_genes(mr),
        "specialties": [s["specialty_name"] for s in drug.specialties],
        "population": mr.population or "general",
        "population_group": mr.population_group,
        "population_label": pop_label or mr.population or "general",
        "source_passage": mr.source_passage,
        "action": mr.action,
        "rationale": mr.rationale,
        "monitoring": mr.monitoring,
        "alternatives_json": list(mr.alternatives_json),
        "patient_message_template": mr.patient_message_template,
        "dose_directive": mr.dose_directive or mr.action,
        "evidence_url": mr.evidence_url or mr.cpic_guideline_url,
        "implications": dict(mr.implications),
        "match_reason": match_reason,
        **_license_meta(mr.source_authority, catalog.licenses_by_source_key, source_hint=mr.cpic_guideline_url),
    }


def _serialize_draft_cpic_rule(
    dr: PgxRuleEntry,
    match_reason: str,
    catalog: Phase2ReferenceCatalog,
    drug: CanonicalDrugEntry,
    *,
    pop_label: Optional[str] = None,
) -> dict[str, Any]:
    return {
        "provenance": "DATABASE (CPIC)" if dr.cpic_recommendation_id is not None else "source unverified",
        "provenance_label": (
            f"source: CPIC recommendation {dr.cpic_recommendation_id}"
            if dr.cpic_recommendation_id is not None else "source unverified"
        ),
        "banner": "CPIC recommendation text - draft, tier not assigned, not clinically validated",
        "rule_id": dr.rule_id,
        "cpic_recommendation_id": dr.cpic_recommendation_id,
        "cpic_guideline_id": dr.cpic_guideline_id,
        "cpic_guideline_version": dr.cpic_guideline_version,
        "cpic_guideline_url": dr.cpic_guideline_url,
        "release_code": catalog.release_code,
        "gene_symbol": dr.gene_symbol,
        "drug_name": drug.canonical_name,
        "tier": None,
        "cpic_classification": dr.cpic_classification or dr.classification,
        "implications": dict(dr.implications),
        "population": dr.population or "general",
        "population_group": dr.population_group,
        "population_label": pop_label or dr.population or "general",
        "source_passage": dr.source_passage,
        "match_reason": match_reason,
        **_license_meta("CPIC", catalog.licenses_by_source_key),
    }


def persist_evaluation_and_report_sync(
    conn,
    *,
    organization_id: str,
    report_payload: dict[str, Any],
    patient_id: Optional[str] = None,
    created_by: Optional[str] = None,
    source_filename: Optional[str] = None,
    source_bytes: Optional[bytes] = None,
) -> dict[str, Any]:
    """Persist report payload in clinical_reports and evaluation trace in clinical_cds_evaluations.

    Item 11: when an encryption key is configured, the raw source upload and
    the payload JSON are stored Fernet-encrypted (sign-off prerequisites).
    Without a configured key both columns stay NULL and sign-off remains blocked.
    """
    report_id = f"PGX-{uuid.uuid4().hex[:12].upper()}"
    rel = report_payload["release"]
    rule_mode = rel["rule_mode"]
    audit = report_payload["audit"]
    patient = report_payload.get("patient") or {}
    matched_ids = audit["rules_matched_ids"]

    input_snapshot = {
        "sample_id": report_payload["sample_id"],
        "source_file_sha256": report_payload["source_file_sha256"],
        "rule_mode": rule_mode,
        "medications": report_payload.get("resolved_medications", []),
        "genes": [
            {"gene": g["gene_symbol"], "state": g["state"], "diplotype": g["diplotype"], "phenotype": g["display_phenotype"]}
            for g in report_payload["gene_results"]
        ],
    }

    eval_row = conn.execute(
        text(
            """
            INSERT INTO clinical_cds_evaluations (
                patient_id, specialty_id, primary_reason, current_drug_status,
                phenoconversion_alerts, activity_scores, evidence_level,
                organization_id, release_id, engine_version,
                input_snapshot, matched_rule_ids, computed_at
            )
            VALUES (
                :pid, NULL, :reason, :dstat,
                CAST(:pconv AS jsonb), CAST(:ascores AS jsonb), :evlvl,
                :oid, :rid, :ever,
                CAST(:snap AS jsonb), CAST(:rids AS jsonb), NOW()
            )
            RETURNING id
            """
        ),
        {
            "pid": patient_id,
            "reason": f"PGx Genome Evaluation ({rule_mode})",
            "dstat": f"{report_payload['executive_metrics']['state_counts']['Actionable']} Actionable",
            "pconv": json.dumps(report_payload["phenoconversion_alerts"]),
            "ascores": json.dumps({g["gene_symbol"]: g["activity_score"] for g in report_payload["gene_results"] if g["activity_score"] is not None}),
            "evlvl": rel["clinical_validation_status"],
            "oid": organization_id,
            "rid": rel["id"],
            "ever": report_payload["engine_version"],
            "snap": json.dumps(input_snapshot),
            "rids": json.dumps(matched_ids),
        },
    ).mappings().first()

    has_rsv = bool(
        conn.execute(
            text(
                "SELECT 1 FROM information_schema.columns "
                "WHERE table_name = 'clinical_reports' AND column_name = 'rule_set_version' LIMIT 1"
            )
        ).first()
    )

    from app.config import get_settings as _get_settings
    from app.services.crypto_service import current_key_id as _current_key_id
    from app.services.crypto_service import encrypt_bytes as _encrypt_bytes

    _enc_key = (_get_settings().PGX_INPUT_ENCRYPTION_KEY or "").strip()
    _key_configured = bool(_enc_key and _enc_key != "generate-a-fernet-key-and-keep-it-secret")
    _payload_bytes = json.dumps(report_payload).encode("utf-8")
    # Privacy-minimized retention: do not store raw uploaded patient file bytes.
    # Only the cryptographic source_file_sha256 reference and derived encrypted report are kept.
    _enc_source = None
    _enc_payload = _encrypt_bytes(_payload_bytes) if _key_configured else None
    _enc_key_id = _current_key_id() if _enc_payload else "local-dev-none"
    _enc_alg = "fernet" if _enc_payload else None
    if has_rsv:
        conn.execute(
            text(
                """
                INSERT INTO clinical_reports (
                    id, report_type, title, organization_id, patient_id,
                    patient_name, patient_mrn, status, version, is_demo,
                    payload, created_by, release_id, source_file_name,
                    source_file_sha256, content_sha256, rule_mode, ai_fallback_consent,
                    encryption_key_id, rule_set_version,
                    source_input_encrypted, report_payload_encrypted, source_encryption_algorithm
                )
                VALUES (
                    :id, 'pgx_analysis', :title, :oid, :pid,
                    :pname, :pmrn, 'Draft', '1.0', FALSE,
                    CAST(:payload AS jsonb), :cby, :rid, :sfname,
                    :sfsha, :csha, :rmode, FALSE,
                    :ekid, :rsv,
                    :srcenc, :payenc, :encalg
                )
                """
            ),
            {
                "id": report_id,
                "title": f"Clinical PGx Report ({rel['release_code']})",
                "oid": organization_id,
                "pid": patient_id,
                "pname": patient.get("name"),
                "pmrn": patient.get("mrn"),
                "payload": json.dumps(report_payload),
                "cby": created_by,
                "rid": rel["id"],
                "sfname": source_filename,
                "sfsha": report_payload["source_file_sha256"],
                "csha": report_payload["content_sha256"],
                "rmode": rule_mode,
                "rsv": rel.get("cpic_version") or rel["release_code"],
                "ekid": _enc_key_id,
                "srcenc": _enc_source,
                "payenc": _enc_payload,
                "encalg": _enc_alg,
            },
        )
    else:
        conn.execute(
            text(
                """
                INSERT INTO clinical_reports (
                    id, report_type, title, organization_id, patient_id,
                    patient_name, patient_mrn, status, version, is_demo,
                    payload, created_by, release_id, source_file_name,
                    source_file_sha256, content_sha256, rule_mode, ai_fallback_consent,
                    encryption_key_id,
                    source_input_encrypted, report_payload_encrypted, source_encryption_algorithm
                )
                VALUES (
                    :id, 'pgx_analysis', :title, :oid, :pid,
                    :pname, :pmrn, 'Draft', '1.0', FALSE,
                    CAST(:payload AS jsonb), :cby, :rid, :sfname,
                    :sfsha, :csha, :rmode, FALSE,
                    :ekid,
                    :srcenc, :payenc, :encalg
                )
                """
            ),
            {
                "id": report_id,
                "title": f"Clinical PGx Report ({rel['release_code']})",
                "oid": organization_id,
                "pid": patient_id,
                "pname": patient.get("name"),
                "pmrn": patient.get("mrn"),
                "payload": json.dumps(report_payload),
                "cby": created_by,
                "rid": rel["id"],
                "sfname": source_filename,
                "sfsha": report_payload["source_file_sha256"],
                "csha": report_payload["content_sha256"],
                "rmode": rule_mode,
                "ekid": _enc_key_id,
                "srcenc": _enc_source,
                "payenc": _enc_payload,
                "encalg": _enc_alg,
            },
        )

    return {
        "report_id": report_id,
        "evaluation_id": int(eval_row["id"]),
        "status": "Draft",
        "content_sha256": report_payload["content_sha256"],
    }
