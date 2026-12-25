"""Phase 3 (Section B): Grounded Gemini AI fallback for Evidence-only PGx drugs and clinician review gate.

Strict boundaries:
- Never performs genotype calling, phenotype translation, tier assignment, action planning,
  executive summary counting, or DATABASE result mutation.
- Never receives patient name, MRN, DOB, filename, patient rsIDs, or raw genotype strings.
- Never queries withheld draft rules or un-reviewed CPIC rows.
- Grounded mode (default): summarizes ONLY database-sourced public annotation rows supplied in
  the evidence pack; drops statements citing unknown row IDs or ungrounded numeric doses.
- Free-recall mode (off by default): requires resolving DB citations and labels output UNGROUNDED.
"""

from __future__ import annotations

import asyncio
import datetime
import hashlib
import json
import logging
import re
import time
import uuid
from typing import Any, Callable, Optional, Sequence

from fastapi import HTTPException
from google.genai import types
from sqlalchemy import text

from app.services.gemini_service import (
    _get_client,
    _record_ai_failure,
    _record_ai_success,
    get_model_priority,
)
from app.services.pgx_reason_codes import get_reason_text

logger = logging.getLogger(__name__)

PROMPT_VERSION = "pgx-ai-fallback-grounded-v1.0"
FREE_RECALL_PROMPT_VERSION = "pgx-ai-fallback-recall-v1.0"
MAX_PACK_ROWS = 25
DEFAULT_MAX_ITEMS_PER_REPORT = 25
DEFAULT_DAILY_CAP = 100

CLINICAL_FORMATTER_GUARDRAIL_PROMPT = (
    "You are a clinical pharmacogenomics report formatter. Populate our existing clinician report format strictly and exclusively from the live PostgreSQL JSON payload provided in the user message.\n\n"
    "NON-NEGOTIABLE CLINICAL RULES:\n"
    "1. ZERO CLINICAL INFERENCE: Use ONLY the drugs, phenotypes, activity scores, badge tiers, guideline sources, and directives present in the JSON payload. Never invent dosing adjustments, missing genotypes, alternative drugs, or CPIC/DPWG/FDA citations.\n"
    "2. LOCKED BADGE TIERS: Map every drug strictly using its exact `proposed_action` / `status` field from the JSON—never upgrade, downgrade, or merge categories:\n"
    "   - `AVOID_HIGH_RISK` -> High-risk / Avoid alert tier\n"
    "   - `DOSE_ADJUST` -> Dose adjustment / Monitoring tier\n"
    "   - `STANDARD_WITH_CAVEAT` -> Standard dosing WITH mandatory caveat displayed visibly\n"
    "   - `STANDARD` -> Standard dosing tier\n"
    "   - `NOT_TESTED_REQUIRES_ASSAY` -> Separate \"Requires Additional Clinical Testing\" section (NEVER place in Standard Dosing)\n"
    "   - `OMIT` or `NO_GUIDELINE_ON_FILE` -> Exclude from Standard Dosing and Actionable Alerts (only list in a neutral \"No Actionable PGx Guideline\" appendix if present in the template)\n"
    "3. VERBATIM CLINICAL DIRECTIVES & CAVEATS: Preserve every dosing percentage (e.g., 25%, 50%), therapeutic drug monitoring (TDM) instruction, population tag (e.g., PHT naive, PHT use >3mos, CVI ACS PCI, pediatrics/adults), CYP2C9 activity score (AS 1.0 vs AS 1.5), and assay limitation sentence verbatim from `clinician_text`:\n"
    "   - Never drop \"CYP2D6 copy-number variants (*1xN/*5) were not assessed by SNV array.\"\n"
    "   - Never drop \"HLA-B*15:02 was NOT assayed — order direct HLA typing before prescribing.\"\n"
    "   - Never state or imply an untested HLA, G6PD, or UGT1A1 gene is negative or normal.\n"
    "4. SOURCE ATTRIBUTION INTEGRITY: Print the exact `guideline_source` / `source_authority` from the JSON for each drug. Never label DPWG, FDA, or CPIC Level C entries as CPIC dosing guidelines.\n"
    "5. REQUIRED LIMITATIONS & DEV DRAFT BANNER:\n"
    "   - Always render the Methodology & Limitations block noting that SNV arrays do not detect HLA alleles, UGT1A1*28/*37 TA-repeats, G6PD enzyme activity, or CYP2D6 structural/copy-number variants, and that genotype does not override clinical judgment or phenoconversion (drug–drug interactions).\n"
    "   - If `is_dev_draft` is true (or `dev_release_status` != `CLINICALLY_SIGNED_OFF`), display this exact notice at the top and bottom of the report:\n"
    "     \"DEVELOPMENT DRAFT — AI PRE-AUDITED KNOWLEDGE BASE, PENDING LICENSED PHARMACOLOGIST SIGN-OFF. NOT VALIDATED FOR CLINICAL PRESCRIBING.\"\n\n"
    "OUTPUT CONSTRAINT:\n"
    "Follow the exact report structure/schema defined below without altering section layout, while strictly obeying rules 1–5 above."
)

GROUNDED_SYSTEM_PROMPT = (
    "You are a clinical pharmacogenomics literature summarizer. "
    "Summarize ONLY the facts explicitly present in the provided JSON evidence_pack for the given gene, diplotype, phenotype, and drug. "
    "Rules:\n"
    "1. Every statement in `statements` MUST cite one or more exact `id` strings from `evidence_pack` in `evidence_row_ids`.\n"
    "2. Do NOT add outside knowledge, clinical recommendations, or numeric doses/ranges not verbatim present in the cited `evidence_pack` row(s).\n"
    "3. If the evidence_pack does not support a statement about this phenotype/drug pair, return an empty `statements` list and explain the gap in `uncertainty`.\n"
    "4. Output ONLY valid JSON matching schema: "
    '{"statements":[{"text":str,"evidence_row_ids":[str]}],"uncertainty":str,"confidence":"high"|"medium"|"low"}.'
)

FREE_RECALL_SYSTEM_PROMPT = (
    "You are a clinical pharmacogenomics reference assistant operating without supplied database evidence rows. "
    "Provide high-level supplementary pharmacogenomic considerations for the specified gene, diplotype, phenotype, and drug. "
    "Rules:\n"
    "1. Cite only real CPIC guidelines or PubMed PMIDs / ClinPGx IDs in `evidence_citations`.\n"
    "2. Output ONLY valid JSON matching schema: "
    '{"summary":str,"suggested_considerations":[str],"evidence_citations":[{"source":str,"id_or_pmid":str,"url":str}],"uncertainty":str,"confidence":"high"|"medium"|"low"}.'
)

_DOSE_OR_RANGE_RE = re.compile(
    r"(?:"
    r"\b\d+(?:\.\d+)?(?:\s*[-–to]+\s*\d+(?:\.\d+)?)?\s*(?:mg|mcg|ug|µg|g|kg|ml|mL|l|L|mmol|iu|IU|units?|%|percent)\b(?:/(?:day|d|kg|hr|h|wk|week|m2))*"
    r"|\b(?:reduce|increase|decrease|max(?:imum)?|start(?:ing)?|initial)\s+(?:dose\s+)?(?:by|to)?\s*\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*(?:%|mg|mcg|g)?\b"
    r")",
    re.IGNORECASE,
)
_NUMBER_IN_DOSE_RE = re.compile(r"\d+(?:\.\d+)?")
_RSID_RE = re.compile(r"\brs\d{3,}\b", re.IGNORECASE)

_CPIC_RANK = {"A": 0, "A/B": 1, "B": 2, "B/C": 3, "C": 4, "D": 5}
_EVIDENCE_RANK = {"1A": 0, "1B": 1, "2A": 2, "2B": 3, "3": 4, "4": 5}


def _norm_tok(v: Optional[str]) -> str:
    return " ".join(str(v or "").strip().casefold().split())


def extract_ai_eligible_drugs_with_breakdown(
    report_payload: dict[str, Any],
    *,
    conn=None,
    clinpgx_content_enabled: Optional[bool] = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """B1 + A4 strict AI eligibility with explicit per-exclusion reason counters."""
    clinpgx_flag = (
        bool(clinpgx_content_enabled)
        if clinpgx_content_enabled is not None
        else bool((report_payload.get("release") or {}).get("clinpgx_content_enabled", True))
    )
    gene_by_lower = {
        str(g["gene_symbol"]).lower(): g
        for g in report_payload.get("gene_results", [])
    }

    breakdown: dict[str, Any] = {
        "evidence_only_drugs": 0,
        "draft_cpic_untiered_excluded": 0,
        "excluded_indeterminate_or_not_tested": 0,
        "excluded_reference_wildtype_normal": 0,
        "excluded_ref_only_with_assay_limitation": 0,
        "excluded_called_limited_unassessed": 0,
        "excluded_clinpgx_disabled_no_cpic_pack": 0,
        "called_limited_affected_genes": sorted(
            {
                g["gene_symbol"]
                for g in report_payload.get("gene_results", [])
                if g.get("is_limited_normal") or (g.get("unassessed_alleles") and len(g.get("unassessed_alleles") or []) > 0)
            }
        ),
        "eligible_count": 0,
    }

    eligible: list[dict[str, Any]] = []
    for drug in report_payload.get("drug_results", []):
        st = drug.get("state")
        if st == "Draft CPIC recommendation available (untiered)":
            breakdown["draft_cpic_untiered_excluded"] += 1
            continue
        if st != "Evidence only (no dosing rule)":
            continue
        breakdown["evidence_only_drugs"] += 1

        # Item 5 single source of truth: rule condition genes drive eligibility;
        # annotation genes are a fallback only for legacy payloads.
        linked_genes = drug.get("related_genes") or drug.get("annotated_master_genes") or []
        if not linked_genes:
            continue

        chosen_gene: Optional[dict[str, Any]] = None
        saw_ref_limited = False
        saw_called_limited = False
        saw_indet_or_untested = False
        saw_plain_ref_normal = False

        for gs in linked_genes:
            ge = gene_by_lower.get(str(gs).lower())
            if not ge or ge.get("state") != "called":
                saw_indet_or_untested = True
                continue
            pheno = str(ge.get("effective_phenotype") or ge.get("canonical_phenotype") or "").strip()
            if not pheno or pheno.lower().startswith("indeterminate"):
                saw_indet_or_untested = True
                continue

            has_assay_lim = bool(ge.get("is_limited_normal")) or bool(ge.get("unassessed_alleles"))
            is_ref_wt = bool(ge.get("is_all_reference_wildtype"))

            # A4(b): inferred from absence in a limited gene -> exclude
            if is_ref_wt and has_assay_lim:
                saw_ref_limited = True
                continue
            # A4(c): called_limited with unassessed alleles that could shift phenotype class -> exclude
            if has_assay_lim:
                saw_called_limited = True
                continue

            is_non_ref = not is_ref_wt
            is_non_normal = "normal" not in pheno.lower() and "standard" not in pheno.lower()
            if is_non_ref or is_non_normal:
                chosen_gene = ge
                break
            saw_plain_ref_normal = True

        if not chosen_gene:
            if saw_ref_limited:
                breakdown["excluded_ref_only_with_assay_limitation"] += 1
            elif saw_called_limited:
                breakdown["excluded_called_limited_unassessed"] += 1
            elif saw_indet_or_untested:
                breakdown["excluded_indeterminate_or_not_tested"] += 1
            elif saw_plain_ref_normal:
                breakdown["excluded_reference_wildtype_normal"] += 1
            continue

        # A4(d): when clinpgx_content_enabled is false, exclude evidence packs needing ClinPGx rows
        if not clinpgx_flag:
            if conn is not None:
                cpic_pack = build_grounded_evidence_pack(
                    conn,
                    gene_symbol=chosen_gene["gene_symbol"],
                    drug_name=drug["drug_name"],
                    clinpgx_content_enabled=False,
                )
                has_non_clinpgx_pack = len(cpic_pack) > 0
            else:
                has_non_clinpgx_pack = any(
                    ev.get("source_table") == "cpic_genes_drugs"
                    for ev in (drug.get("annotation_evidence") or [])
                )
            if not has_non_clinpgx_pack:
                breakdown["excluded_clinpgx_disabled_no_cpic_pack"] += 1
                continue

        # Best CPIC/evidence rank for B2 prioritization
        best_cpic = 99
        best_ev = 99
        for ev in drug.get("annotation_evidence") or []:
            cl = str(ev.get("cpic_level") or "").strip().upper()
            el = str(ev.get("clinpgx_level_of_evidence") or ev.get("level_of_evidence") or "").strip().upper()
            if cl in _CPIC_RANK:
                best_cpic = min(best_cpic, _CPIC_RANK[cl])
            if clinpgx_flag and el in _EVIDENCE_RANK:
                best_ev = min(best_ev, _EVIDENCE_RANK[el])

        pheno_low = str(chosen_gene.get("canonical_phenotype") or "").lower()
        pheno_priority = 0 if any(k in pheno_low for k in ("poor", "ultrarapid", "no function")) else (
            1 if any(k in pheno_low for k in ("intermediate", "decreased", "rapid", "increased")) else 2
        )

        eligible.append(
            {
                "canonical_drug_id": drug["canonical_drug_id"],
                "drug_name": drug["drug_name"],
                "gene_symbol": chosen_gene["gene_symbol"],
                "diplotype": chosen_gene["diplotype"],
                "phenotype": str(chosen_gene.get("effective_phenotype") or chosen_gene.get("canonical_phenotype")),
                "gene_provisional": bool(chosen_gene.get("provisional")),
                "sort_key": (pheno_priority, best_cpic, best_ev, str(drug["drug_name"]).lower()),
                "ai_item_key": f"{chosen_gene['gene_symbol']}::{drug['canonical_drug_id']}::{_norm_tok(drug['drug_name'])}",
            }
        )

    eligible.sort(key=lambda x: x["sort_key"])
    breakdown["eligible_count"] = len(eligible)
    return eligible, breakdown


def extract_ai_eligible_drugs(
    report_payload: dict[str, Any],
    *,
    conn=None,
    clinpgx_content_enabled: Optional[bool] = None,
) -> list[dict[str, Any]]:
    items, _ = extract_ai_eligible_drugs_with_breakdown(
        report_payload, conn=conn, clinpgx_content_enabled=clinpgx_content_enabled
    )
    return items


def count_ai_eligible_drugs(
    report_payload: dict[str, Any],
    *,
    conn=None,
    clinpgx_content_enabled: Optional[bool] = None,
) -> int:
    return len(extract_ai_eligible_drugs(report_payload, conn=conn, clinpgx_content_enabled=clinpgx_content_enabled))


def build_grounded_evidence_pack(
    conn,
    *,
    gene_symbol: str,
    drug_name: str,
    clinpgx_content_enabled: bool = True,
) -> list[dict[str, Any]]:
    """Build deterministic public DB evidence pack for (gene_symbol, drug_name). Never reads draft rules or PHI."""
    g_low = _norm_tok(gene_symbol)
    d_low = _norm_tok(drug_name)
    d_like = f"%{d_low}%"
    pack: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    def _add(eid: str, source_table: str, citation_id: Optional[str], pmid: Optional[str], url: Optional[str], txt: str) -> None:
        cleaned_txt = " ".join(str(txt or "").split()).strip()
        if not cleaned_txt or eid in seen_ids:
            return
        seen_ids.add(eid)
        pack.append(
            {
                "id": eid,
                "source": source_table,
                "citation_id": citation_id,
                "pmid": pmid,
                "url": url,
                "text": cleaned_txt[:1500],
            }
        )

    # 1. cpic_genes_drugs (CPIC fields always included; clinpgx_level_of_evidence omitted when ClinPGx switch is off)
    for r in conn.execute(
        text(
            "SELECT id, gene, drug, guideline, cpic_level, clinpgx_level_of_evidence, pgx_on_fda_label, cpic_publications_pmid "
            "FROM cpic_genes_drugs WHERE LOWER(TRIM(gene)) = :g AND LOWER(TRIM(drug)) = :d ORDER BY id"
        ),
        {"g": g_low, "d": d_low},
    ).mappings().all():
        parts = [f"CPIC Gene-Drug Pair {r['gene']}-{r['drug']}"]
        if r.get("cpic_level"):
            parts.append(f"CPIC Level {r['cpic_level']}")
        if clinpgx_content_enabled and r.get("clinpgx_level_of_evidence"):
            parts.append(f"ClinPGx Evidence {r['clinpgx_level_of_evidence']}")
        if r.get("pgx_on_fda_label"):
            parts.append(f"FDA Label {r['pgx_on_fda_label']}")
        if r.get("guideline") and (clinpgx_content_enabled or "clinpgx" not in str(r["guideline"]).lower()):
            parts.append(f"Guideline: {r['guideline']}")
        pmid = str(r.get("cpic_publications_pmid") or "").split(",")[0].strip() or None
        _add(f"cpic_gd:{r['id']}", "cpic_genes_drugs", str(r["id"]), pmid, None, "; ".join(parts))

    if not clinpgx_content_enabled:
        return pack[:MAX_PACK_ROWS]

    # 2. clinpgx_guideline_annotations
    for r in conn.execute(
        text(
            "SELECT guideline_id, name, source, dosing_information, related_genes, related_chemicals, citations "
            "FROM clinpgx_guideline_annotations "
            "WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(related_genes, '[]'::jsonb)) g WHERE LOWER(g->>'symbol') = :g) "
            "AND EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(related_chemicals, '[]'::jsonb)) c WHERE LOWER(c->>'name') = :d) "
            "ORDER BY guideline_id"
        ),
        {"g": g_low, "d": d_low},
    ).mappings().all():
        cits = r.get("citations") or []
        pmid = None
        if isinstance(cits, list):
            for c in cits:
                if isinstance(c, dict) and c.get("pmid"):
                    pmid = str(c["pmid"])
                    break
        txt = f"{r['source'] or 'ClinPGx'} Guideline '{r['name']}' (id={r['guideline_id']}, dosing_information={bool(r['dosing_information'])})"
        _add(
            f"clinpgx_guideline:{r['guideline_id']}",
            "clinpgx_guideline_annotations",
            str(r["guideline_id"]),
            pmid,
            f"https://www.clinpgx.org/guideline/{r['guideline_id']}",
            txt,
        )

    # 3. clinpgx_drug_labels
    for r in conn.execute(
        text(
            "SELECT pharmgkb_id, name, source, testing_level, prescribing, chemicals, genes "
            "FROM clinpgx_drug_labels WHERE LOWER(COALESCE(genes, '')) LIKE :glike AND LOWER(COALESCE(chemicals, '')) LIKE :dlike "
            "ORDER BY pharmgkb_id"
        ),
        {"glike": f"%{g_low}%", "dlike": d_like},
    ).mappings().all():
        g_tokens = {_norm_tok(x) for x in re.split(r"[;|,]", str(r.get("genes") or ""))}
        c_tokens = {_norm_tok(x) for x in re.split(r"[;|,]", str(r.get("chemicals") or ""))}
        if g_low not in g_tokens or d_low not in c_tokens:
            continue
        txt = f"{r.get('source') or 'Drug Label'} ({r.get('testing_level') or 'n/a'}): {r.get('name')}. {r.get('prescribing') or ''}"
        _add(
            f"clinpgx_label:{r['pharmgkb_id']}",
            "clinpgx_drug_labels",
            str(r["pharmgkb_id"]),
            None,
            f"https://www.clinpgx.org/labelAnnotation/{r['pharmgkb_id']}",
            txt,
        )

    # 4. clinpgx_summary_annotations + alleles + evidence
    for r in conn.execute(
        text(
            "SELECT s.summary_annotation_id, s.gene, s.level_of_evidence, s.phenotype_category, s.drugs, s.phenotypes, s.url, "
            "(SELECT string_agg(COALESCE(a.genotype_allele,'') || ': ' || COALESCE(a.annotation_text,''), ' | ') "
            " FROM clinpgx_summary_ann_alleles a WHERE a.summary_annotation_id = s.summary_annotation_id) AS alleles_txt, "
            "(SELECT string_agg(COALESCE(e.pmid,'') || ':' || COALESCE(e.summary,''), ' | ') "
            " FROM clinpgx_summary_ann_evidence e WHERE e.summary_annotation_id = s.summary_annotation_id) AS ev_txt, "
            "(SELECT e2.pmid FROM clinpgx_summary_ann_evidence e2 WHERE e2.summary_annotation_id = s.summary_annotation_id AND e2.pmid IS NOT NULL LIMIT 1) AS first_pmid "
            "FROM clinpgx_summary_annotations s "
            "WHERE LOWER(TRIM(COALESCE(s.gene, ''))) = :g AND LOWER(COALESCE(s.drugs, '')) LIKE :dlike "
            "ORDER BY s.summary_annotation_id"
        ),
        {"g": g_low, "dlike": d_like},
    ).mappings().all():
        c_tokens = {_norm_tok(x) for x in re.split(r"[;|,]", str(r.get("drugs") or ""))}
        if d_low not in c_tokens:
            continue
        txt = (
            f"ClinPGx Summary Annotation {r['summary_annotation_id']} (LOE={r.get('level_of_evidence')}, category={r.get('phenotype_category')}): "
            f"{r.get('alleles_txt') or ''} {r.get('ev_txt') or ''}"
        )
        _add(
            f"clinpgx_summary:{r['summary_annotation_id']}",
            "clinpgx_summary_annotations",
            str(r["summary_annotation_id"]),
            str(r["first_pmid"]) if r.get("first_pmid") else None,
            r.get("url"),
            txt,
        )

    # 5. clinpgx_variant_annotations (unified drug & phenotype subtypes)
    for r in conn.execute(
        text(
            "SELECT variant_annotation_id, annotation_type, variant_haplotypes, gene, drugs, pmid, sentence, notes "
            "FROM clinpgx_variant_annotations "
            "WHERE annotation_type IN ('drug', 'phenotype') "
            "AND LOWER(COALESCE(gene, '')) LIKE :glike AND LOWER(COALESCE(drugs, '')) LIKE :dlike "
            "ORDER BY annotation_type, variant_annotation_id LIMIT 30"
        ),
        {"glike": f"%{g_low}%", "dlike": d_like},
    ).mappings().all():
        g_tokens = {_norm_tok(x) for x in re.split(r"[;|,]", str(r.get("gene") or ""))}
        c_tokens = {_norm_tok(x) for x in re.split(r"[;|,]", str(r.get("drugs") or ""))}
        if g_low not in g_tokens or d_low not in c_tokens:
            continue
        prefix = "clinpgx_var_drug" if r.get("annotation_type") == "drug" else "clinpgx_var_pheno"
        txt = f"{r.get('variant_haplotypes') or ''}: {r.get('sentence') or ''} {r.get('notes') or ''}"
        _add(
            f"{prefix}:{r['variant_annotation_id']}",
            "clinpgx_variant_annotations",
            str(r["variant_annotation_id"]),
            str(r["pmid"]) if r.get("pmid") else None,
            None,
            txt,
        )

    # 6. pgx_annotations
    for r in conn.execute(
        text(
            "SELECT id, chemical_name, gene_symbols, pmid, variation_name, annotation_text "
            "FROM pgx_annotations WHERE LOWER(COALESCE(gene_symbols, '')) LIKE :glike AND LOWER(chemical_name) = :d "
            "ORDER BY id LIMIT 10"
        ),
        {"glike": f"%{g_low}%", "d": d_low},
    ).mappings().all():
        g_tokens = {_norm_tok(x) for x in re.split(r"[;|,]", str(r.get("gene_symbols") or ""))}
        if g_low not in g_tokens:
            continue
        txt = f"{r.get('variation_name') or ''}: {r.get('annotation_text') or ''}"
        _add(f"pgx_ann:{r['id']}", "pgx_annotations", str(r["id"]), str(r["pmid"]) if r.get("pmid") else None, None, txt)

    return pack[:MAX_PACK_ROWS]


def build_ai_outbound_payload(
    *,
    gene_symbol: str,
    diplotype: str,
    phenotype: str,
    drug_name: str,
    evidence_pack: list[dict[str, Any]],
    mode: str = "grounded",
    forbidden_tokens: Sequence[str] = (),
) -> dict[str, Any]:
    """Construct strict zero-PHI outbound payload for Gemini."""
    # Ensure no raw patient rsIDs slip into diplotype or gene/drug fields
    clean_diplotype = _RSID_RE.sub("[VARIANT]", str(diplotype or ""))
    clean_phenotype = _RSID_RE.sub("[VARIANT]", str(phenotype or ""))
    payload: dict[str, Any] = {
        "gene_symbol": str(gene_symbol),
        "diplotype": clean_diplotype,
        "phenotype": clean_phenotype,
        "drug_name": str(drug_name),
        "question": (
            f"Summarize documented pharmacogenomic considerations for {drug_name} in a patient with {gene_symbol} {clean_diplotype} ({clean_phenotype})."
        ),
    }
    if mode == "grounded":
        payload["evidence_pack"] = [
            {
                "id": row["id"],
                "source": row["source"],
                "citation_id": row.get("citation_id"),
                "pmid": row.get("pmid"),
                "text": row["text"],
            }
            for row in evidence_pack
        ]

    serialized = json.dumps(payload, sort_keys=True)
    # Never allow rsID tokens or explicit patient PHI tokens in non-pack metadata
    header_only = json.dumps(
        {
            "gene_symbol": payload["gene_symbol"],
            "diplotype": payload["diplotype"],
            "phenotype": payload["phenotype"],
            "drug_name": payload["drug_name"],
            "question": payload["question"],
        }
    )
    if _RSID_RE.search(header_only):
        raise ValueError("Outbound AI payload privacy violation: rsID detected outside public evidence pack.")
    for tok in forbidden_tokens:
        t = str(tok or "").strip()
        if len(t) >= 3 and t.lower() in serialized.lower():
            raise ValueError("Outbound AI payload privacy violation: forbidden identifier detected.")
    return payload


def _dose_numbers_grounded_in_texts(statement_text: str, cited_texts: Sequence[str]) -> bool:
    """Verify every numeric dose or quantitative range in statement_text appears verbatim in cited source text."""
    combined_source = " \n ".join(str(t or "") for t in cited_texts)
    for match in _DOSE_OR_RANGE_RE.finditer(statement_text or ""):
        token = match.group(0).strip()
        if token.lower() in combined_source.lower():
            continue
        # Require all constituent numbers in the dose phrase to appear alongside the unit in cited source
        nums = _NUMBER_IN_DOSE_RE.findall(token)
        if not nums:
            return False
        if not all(re.search(rf"(?<!\d){re.escape(num)}(?!\d)", combined_source) for num in nums):
            return False
    return True


def _resolve_free_recall_citations(
    conn, citations: list[dict[str, Any]], *, clinpgx_content_enabled: bool = True
) -> list[dict[str, Any]]:
    """Verify free-recall citations against real database entries in cpic_* (and clinpgx_*/pgx_annotations when enabled)."""
    resolved: list[dict[str, Any]] = []
    for cit in citations:
        if not isinstance(cit, dict):
            continue
        cid_raw = str(cit.get("id_or_pmid") or "").strip()
        if not cid_raw:
            continue
        pmid_clean = re.sub(r"^(?:pmid\s*[:#]?\s*)", "", cid_raw, flags=re.IGNORECASE).strip()
        texts_found: list[str] = []
        matched_table = None

        if clinpgx_content_enabled:
            row_g = conn.execute(
                text("SELECT guideline_id, name, source FROM clinpgx_guideline_annotations WHERE guideline_id = :id LIMIT 1"),
                {"id": cid_raw},
            ).mappings().first()
            if row_g:
                matched_table = "clinpgx_guideline_annotations"
                texts_found.append(f"{row_g['source']} {row_g['name']} ({row_g['guideline_id']})")

            if not matched_table:
                row_l = conn.execute(
                    text("SELECT pharmgkb_id, name, prescribing FROM clinpgx_drug_labels WHERE pharmgkb_id = :id LIMIT 1"),
                    {"id": cid_raw},
                ).mappings().first()
                if row_l:
                    matched_table = "clinpgx_drug_labels"
                    texts_found.append(f"{row_l['name']} {row_l.get('prescribing') or ''}")

            if not matched_table:
                row_s = conn.execute(
                    text("SELECT summary_annotation_id, gene, drugs FROM clinpgx_summary_annotations WHERE summary_annotation_id = :id LIMIT 1"),
                    {"id": cid_raw},
                ).mappings().first()
                if row_s:
                    matched_table = "clinpgx_summary_annotations"
                    texts_found.append(f"{row_s.get('gene')} {row_s.get('drugs')}")

        if not matched_table and pmid_clean:
            tables_to_check = [
                ("cpic_genes_drugs", "SELECT id, gene, drug, guideline FROM cpic_genes_drugs WHERE COALESCE(cpic_publications_pmid, '') LIKE :pat LIMIT 3"),
            ]
            if clinpgx_content_enabled:
                tables_to_check.extend(
                    [
                        ("clinpgx_summary_ann_evidence", "SELECT summary_annotation_id, pmid, summary FROM clinpgx_summary_ann_evidence WHERE pmid = :exact LIMIT 3"),
                        ("clinpgx_variant_annotations", "SELECT variant_annotation_id, pmid, sentence, notes FROM clinpgx_variant_annotations WHERE annotation_type IN ('drug', 'phenotype') AND pmid = :exact LIMIT 3"),
                        ("pgx_annotations", "SELECT id, pmid, chemical_name, annotation_text FROM pgx_annotations WHERE pmid = :exact LIMIT 3"),
                    ]
                )
            for tbl, sql in tables_to_check:
                params = {"pat": f"%{pmid_clean}%"} if ":pat" in sql else {"exact": pmid_clean}
                hits = conn.execute(text(sql), params).mappings().all()
                if hits:
                    matched_table = tbl
                    for h in hits:
                        texts_found.append(" ".join(str(v) for v in h.values() if v is not None))
                    break

        if matched_table:
            resolved.append(
                {
                    "source": cit.get("source") or matched_table,
                    "id_or_pmid": cid_raw,
                    "url": cit.get("url") or "",
                    "db_table": matched_table,
                    "db_texts": texts_found,
                }
            )
    return resolved


def validate_grounded_response(
    raw_resp: dict[str, Any],
    evidence_pack: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], str]:
    """Validate B4 grounded JSON response against sent evidence_pack IDs and verbatim doses."""
    pack_by_id = {row["id"]: row for row in evidence_pack}
    accepted: list[dict[str, Any]] = []
    dropped: list[dict[str, Any]] = []

    raw_statements = raw_resp.get("statements") if isinstance(raw_resp, dict) else None
    if not isinstance(raw_statements, list):
        return [], [{"reason": "invalid_schema"}], "AI could not ground this in available sources"

    for st in raw_statements:
        if not isinstance(st, dict):
            continue
        st_text = str(st.get("text") or "").strip()
        raw_ids = st.get("evidence_row_ids")
        if not st_text or not isinstance(raw_ids, list):
            dropped.append({"text": st_text, "reason": "missing_text_or_ids"})
            continue

        valid_ids = [str(eid) for eid in raw_ids if str(eid) in pack_by_id]
        if not valid_ids:
            dropped.append({"text": st_text, "reason": "no_valid_evidence_row_ids"})
            continue

        cited_rows = [pack_by_id[eid] for eid in valid_ids]
        if not _dose_numbers_grounded_in_texts(st_text, [r["text"] for r in cited_rows]):
            dropped.append({"text": st_text, "reason": "ungrounded_numeric_dose"})
            continue

        citations = [
            {
                "evidence_row_id": r["id"],
                "source": r["source"],
                "citation_id": r.get("citation_id"),
                "pmid": r.get("pmid"),
                "url": r.get("url"),
            }
            for r in cited_rows
        ]
        accepted.append({"text": st_text, "evidence_row_ids": valid_ids, "citations": citations})

    status_msg = "grounded_ok" if accepted else "AI could not ground this in available sources"
    return accepted, dropped, status_msg


def validate_free_recall_response(
    conn,
    raw_resp: dict[str, Any],
    *,
    clinpgx_content_enabled: bool = True,
) -> tuple[Optional[dict[str, Any]], str]:
    """Validate B5 free-recall JSON response requiring resolvable DB citation and verbatim dose checks."""
    if not isinstance(raw_resp, dict):
        return None, "AI could not ground this in available sources"
    summary = str(raw_resp.get("summary") or "").strip()
    considerations = [str(x).strip() for x in (raw_resp.get("suggested_considerations") or []) if str(x).strip()]
    raw_cits = raw_resp.get("evidence_citations") or []
    if not summary or not isinstance(raw_cits, list):
        return None, "AI could not ground this in available sources"

    resolved_cits = _resolve_free_recall_citations(conn, raw_cits, clinpgx_content_enabled=clinpgx_content_enabled)
    if not resolved_cits:
        return None, "AI could not ground this in available sources"

    all_cited_texts = [t for c in resolved_cits for t in c["db_texts"]]
    full_text = summary + " " + " ".join(considerations)
    if not _dose_numbers_grounded_in_texts(full_text, all_cited_texts):
        return None, "AI could not ground this in available sources"

    return {
        "summary": summary,
        "suggested_considerations": considerations,
        "evidence_citations": [{k: v for k, v in c.items() if k != "db_texts"} for c in resolved_cits],
        "uncertainty": str(raw_resp.get("uncertainty") or ""),
        "confidence": str(raw_resp.get("confidence") or "low"),
    }, "ungrounded_ok"


def build_dynamic_system_instruction(config_meta: Optional[dict[str, Any]] = None) -> str:
    """Assemble the Gemini guardrail system instruction dynamically from PostgreSQL config metadata."""
    if not config_meta:
        return CLINICAL_FORMATTER_GUARDRAIL_PROMPT

    badges = config_meta.get("report_badge_taxonomy") or config_meta.get("badge_taxonomy") or []
    limitations = config_meta.get("assay_panel_limitations") or []
    disclaimers = config_meta.get("disclaimers_by_key") or config_meta.get("system_disclaimers") or {}
    if isinstance(disclaimers, list):
        disclaimers = {str(d.get("disclaimer_key")): str(d.get("text")) for d in disclaimers if d.get("disclaimer_key")}
    active_rel = config_meta.get("active_release") or {}

    if not (badges or limitations or disclaimers):
        return CLINICAL_FORMATTER_GUARDRAIL_PROMPT

    badge_lines = [
        f"   - `{b.get('badge_code')}` -> {b.get('display_label')}"
        + (f" ({b.get('description')})" if b.get("description") else "")
        for b in badges
    ] or ["   - Use exact `proposed_action` badge codes from the JSON payload."]

    lim_lines = [
        f"   - Never drop \"{lim.get('limitation_text')}\""
        for lim in limitations
        if lim.get("limitation_text")
    ]
    meth_text = disclaimers.get("methodology_limitations") or ""
    banner_text = disclaimers.get("dev_draft_banner") or ""
    rel_note = (
        f"Active knowledge base release: {active_rel.get('version_code')} (status: {active_rel.get('status')}).\n"
        if active_rel.get("version_code")
        else ""
    )

    parts = [
        "You are a clinical pharmacogenomics report formatter. Populate our existing clinician report format strictly and exclusively from the live PostgreSQL JSON payload provided in the user message.",
        rel_note.strip(),
        "NON-NEGOTIABLE CLINICAL RULES:",
        "1. ZERO CLINICAL INFERENCE: Use ONLY the drugs, phenotypes, activity scores, badge tiers, guideline sources, and directives present in the JSON payload. Never invent dosing adjustments, missing genotypes, alternative drugs, or guideline citations.",
        "2. LOCKED BADGE TIERS: Map every drug strictly using its exact `proposed_action` / `status` field from the JSON—never upgrade, downgrade, or merge categories:\n" + "\n".join(badge_lines),
        "3. VERBATIM CLINICAL DIRECTIVES & CAVEATS: Preserve every dosing percentage, monitoring instruction, population tag, activity score, and assay limitation sentence verbatim from `clinician_text`:\n"
        + ("\n".join(lim_lines) + "\n" if lim_lines else "")
        + "   - Never state or imply an untested gene or enzyme assay is negative or normal.",
        "4. SOURCE ATTRIBUTION INTEGRITY: Print the exact `guideline_source` / `source_authority` from the JSON for each drug. Never misattribute guideline authorities.",
        "5. REQUIRED LIMITATIONS & RELEASE NOTICE:"
        + (f"\n   - Always render the Methodology & Limitations block: \"{meth_text}\"" if meth_text else "")
        + (f"\n   - If `is_dev_draft` is true (or release status != `CLINICALLY_SIGNED_OFF`), display this exact notice at the top and bottom of the report:\n     \"{banner_text}\"" if banner_text else ""),
        "OUTPUT CONSTRAINT:\nFollow the exact report structure/schema defined below without altering section layout, while strictly obeying rules 1–5 above.",
    ]
    return "\n\n".join(p for p in parts if p)


def build_gemini_report_payload(report_payload: dict[str, Any]) -> dict[str, Any]:
    """Build deterministic Gemini-ready JSON payload with locked badge tiers and OMIT filtering."""
    drug_results = list(report_payload.get("drug_results") or [])
    actionable: list[dict[str, Any]] = []
    standard: list[dict[str, Any]] = []
    not_tested: list[dict[str, Any]] = []
    omitted_appendix: list[dict[str, Any]] = []

    for d in drug_results:
        badge = str(d.get("proposed_action") or "NO_GUIDELINE_ON_FILE").upper()
        entry = {
            "drug_name": d.get("drug_name"),
            "related_genes": d.get("related_genes") or [],
            "proposed_action": badge,
            "guideline_source": d.get("guideline_source") or d.get("source_authority") or "",
            "clinician_text": d.get("clinician_text") or "",
            "state": d.get("state"),
        }
        if badge in ("AVOID_HIGH_RISK", "DOSE_ADJUST"):
            actionable.append(entry)
        elif badge in ("STANDARD", "STANDARD_WITH_CAVEAT"):
            standard.append(entry)
        elif badge == "NOT_TESTED_REQUIRES_ASSAY":
            not_tested.append(entry)
        else:
            omitted_appendix.append(entry)

    is_dev_draft = bool(report_payload.get("is_dev_draft", True))
    dev_status = str(
        report_payload.get("dev_release_status")
        or ("DEV_AI_PREAUDITED_PENDING_CLINICAL_SIGNOFF" if is_dev_draft else "CLINICALLY_SIGNED_OFF")
    )
    return {
        "is_dev_draft": is_dev_draft,
        "dev_release_status": dev_status,
        "dev_draft_banner": report_payload.get("dev_draft_banner"),
        "methodology_limitations": report_payload.get("methodology_limitations"),
        "badge_taxonomy": report_payload.get("badge_taxonomy") or [],
        "assay_panel_limitations": report_payload.get("assay_panel_limitations") or [],
        "system_disclaimers": report_payload.get("system_disclaimers") or {},
        "actionable_drugs": actionable,
        "standard_dosing_drugs": standard,
        "not_tested_requires_assay": not_tested,
        "no_actionable_guideline_appendix": omitted_appendix,
    }


def verify_gemini_report_guardrails(
    db_json_payload: dict[str, Any],
    generated_text: str,
    config_meta: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Lightweight post-check verifying drugs, locked badge tiers, and DB-configured caveats remain intact."""
    txt = str(generated_text or "")
    txt_low = txt.lower()
    missing_drugs: list[str] = []
    missing_badges: list[str] = []
    missing_caveats: list[str] = []

    lim_source = (
        (config_meta or {}).get("assay_panel_limitations")
        or db_json_payload.get("assay_panel_limitations")
        or []
    )
    required_caveats = [
        str(lim.get("limitation_text")).strip()
        for lim in lim_source
        if lim.get("limitation_text")
    ]
    disc_source = (
        (config_meta or {}).get("disclaimers_by_key")
        or (config_meta or {}).get("system_disclaimers")
        or db_json_payload.get("system_disclaimers")
        or {}
    )
    if isinstance(disc_source, list):
        disc_source = {str(d.get("disclaimer_key")): str(d.get("text")) for d in disc_source if d.get("disclaimer_key")}
    for k, v in disc_source.items():
        if ("caveat" in k or "warning" in k) and v and str(v).strip() not in required_caveats:
            required_caveats.append(str(v).strip())

    required_groups = (
        list(db_json_payload.get("actionable_drugs") or [])
        + list(db_json_payload.get("standard_dosing_drugs") or [])
        + list(db_json_payload.get("not_tested_requires_assay") or [])
    )
    for row in required_groups:
        dname = str(row.get("drug_name") or "").strip()
        badge = str(row.get("proposed_action") or "").strip()
        ctext = str(row.get("clinician_text") or "")
        if dname and dname.lower() not in txt_low:
            missing_drugs.append(dname)
        if badge and badge.lower() not in txt_low:
            missing_badges.append(f"{dname}:{badge}")
        for caveat in required_caveats:
            if caveat in ctext and caveat not in txt:
                missing_caveats.append(f"{dname}:{caveat}")

    banner = db_json_payload.get("dev_draft_banner")
    banner_missing = bool(
        db_json_payload.get("is_dev_draft") and banner and str(banner) not in txt
    )
    ok = not (missing_drugs or missing_badges or missing_caveats or banner_missing)
    return {
        "ok": ok,
        "missing_drugs": missing_drugs,
        "missing_badges": missing_badges,
        "missing_caveats": missing_caveats,
        "banner_missing": banner_missing,
    }


def _default_gemini_invoker(outbound_payload: dict[str, Any], mode: str, model_id: str) -> dict[str, Any]:
    client = _get_client()
    base_prompt = GROUNDED_SYSTEM_PROMPT if mode == "grounded" else FREE_RECALL_SYSTEM_PROMPT
    guardrail_prompt = build_dynamic_system_instruction(
        outbound_payload.get("config_meta") or outbound_payload
    )
    sys_prompt = f"{guardrail_prompt}\n\n{base_prompt}"
    cfg = types.GenerateContentConfig(
        temperature=0.0,
        response_mime_type="application/json",
        system_instruction=sys_prompt,
    )
    resp = client.models.generate_content(
        model=model_id,
        contents=json.dumps(outbound_payload, ensure_ascii=True),
        config=cfg,
    )
    raw_txt = (getattr(resp, "text", None) or "").strip()
    if raw_txt.startswith("```"):
        raw_txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_txt, flags=re.DOTALL).strip()
    return json.loads(raw_txt)


def _call_with_retry(
    invoker: Callable[[dict[str, Any], str, str], dict[str, Any]],
    outbound_payload: dict[str, Any],
    mode: str,
    model_id: str,
    *,
    max_retries: int = 2,
    base_delay: float = 0.05,
) -> dict[str, Any]:
    last_err: Optional[Exception] = None
    for attempt in range(max_retries + 1):
        try:
            res = invoker(outbound_payload, mode, model_id)
            _record_ai_success(model_id)
            return res
        except Exception as exc:
            last_err = exc
            _record_ai_failure(str(exc))
            if attempt < max_retries:
                time.sleep(base_delay * (2 ** attempt))
    raise RuntimeError(f"AI fallback call failed after {max_retries + 1} attempts: {last_err}") from last_err


def _insert_audit_row(
    conn,
    *,
    request_id: str,
    organization_id: str,
    user_id: Optional[int],
    source: str,
    input_hash: str,
    item_count: int,
    prompt_version: str,
    model_id: str,
    outcome: str,
) -> None:
    conn.execute(
        text(
            """
            INSERT INTO ai_resolution_audit (
                request_id, organization_id, user_id, kind, source, input_hash,
                item_count, prompt_version, model_id, provider, outcome
            )
            VALUES (
                :rid, :oid, :uid, 'ai_fallback', :src, :ihash,
                :icount, :pver, :mid, 'gemini', :outcome
            )
            """
        ),
        {
            "rid": request_id,
            "oid": organization_id,
            "uid": user_id,
            "src": source,
            "ihash": input_hash,
            "icount": item_count,
            "pver": prompt_version,
            "mid": model_id,
            "outcome": outcome,
        },
    )


def generate_ai_fallback_for_report_sync(
    conn,
    *,
    organization_id: str,
    report_payload: dict[str, Any],
    consent_given: bool,
    user_id: Optional[int] = None,
    gemini_invoker: Optional[Callable[[dict[str, Any], str, str], dict[str, Any]]] = None,
    model_id: Optional[str] = None,
    forbidden_phi_tokens: Sequence[str] = (),
) -> dict[str, Any]:
    """Evaluate B1-B6 grounded (or optional free-recall) AI fallback for an already-computed report payload.

    Does NOT alter report_payload['executive_metrics'], tier counts, state counts, or drug_results.
    """
    org_row = conn.execute(
        text(
            "SELECT COALESCE(ai_fallback_enabled, FALSE) AS ai_fallback_enabled, "
            "COALESCE(ai_free_recall_enabled, FALSE) AS ai_free_recall_enabled, "
            "COALESCE(ai_max_items_per_report, 25) AS ai_max_items_per_report, "
            "COALESCE(ai_daily_cap, 100) AS ai_daily_cap, "
            "COALESCE(clinpgx_content_enabled, TRUE) AS clinpgx_content_enabled "
            "FROM organizations WHERE id = :oid LIMIT 1"
        ),
        {"oid": organization_id},
    ).mappings().first()

    ai_enabled = bool(org_row["ai_fallback_enabled"]) if org_row else False
    free_recall_enabled = bool(org_row["ai_free_recall_enabled"]) if org_row else False
    max_items = int(org_row["ai_max_items_per_report"]) if org_row else DEFAULT_MAX_ITEMS_PER_REPORT
    daily_cap = int(org_row["ai_daily_cap"]) if org_row else DEFAULT_DAILY_CAP
    clinpgx_enabled = bool(org_row["clinpgx_content_enabled"]) if org_row else True
    chosen_model = model_id or (get_model_priority()[0])

    eligible, eligibility_breakdown = extract_ai_eligible_drugs_with_breakdown(
        report_payload, conn=conn, clinpgx_content_enabled=clinpgx_enabled
    )
    today_used = int(
        conn.execute(
            text(
                "SELECT COALESCE(SUM(item_count), 0) FROM ai_resolution_audit "
                "WHERE organization_id = :oid AND kind = 'ai_fallback' "
                "AND created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'UTC')"
            ),
            {"oid": organization_id},
        ).scalar_one()
        or 0
    )

    generated_date = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")
    section: dict[str, Any] = {
        "title": "AI-generated supplementary interpretation (not validated knowledge base)",
        "banner": (
            f"Generated by {chosen_model} on {generated_date}; "
            "not reviewed by a clinician; do not use for prescribing decisions without review"
        ),
        "enabled": ai_enabled,
        "free_recall_enabled": free_recall_enabled,
        "clinpgx_content_enabled": clinpgx_enabled,
        "consent_recorded": bool(consent_given),
        "ai_eligible_count": len(eligible),
        "eligibility_breakdown": eligibility_breakdown,
        "ai_max_items_per_report": max_items,
        "ai_daily_cap": daily_cap,
        "ai_daily_used_before": today_used,
        "ai_grounded_count": 0,
        "ai_ungrounded_count": 0,
        "ai_items_pending": 0,
        "ai_items_accepted": 0,
        "ai_items_rejected": 0,
        "status_note": "",
        "items": [],
        "pdf_items": [],
    }

    if not ai_enabled or not consent_given:
        section["status_note"] = (
            "Evidence only; AI interpretation not generated (AI fallback disabled by organization setting)"
            if not ai_enabled
            else "Evidence only; AI interpretation not generated (per-report AI consent not granted)"
        )
        section["reason_code"] = "AI_NOT_ELIGIBLE"
        section["reason_text"] = get_reason_text("AI_NOT_ELIGIBLE")
        _attach_ai_section_preserving_metrics(report_payload, section)
        return section

    if not eligible:
        section["status_note"] = "No eligible Evidence-only drugs with non-reference or non-Standard gene phenotype."
        section["reason_code"] = "AI_NOT_ELIGIBLE"
        section["reason_text"] = get_reason_text("AI_NOT_ELIGIBLE")
        _attach_ai_section_preserving_metrics(report_payload, section)
        return section

    invoker = gemini_invoker or _default_gemini_invoker
    remaining_daily = max(0, daily_cap - today_used)
    target_items = eligible[: min(max_items, remaining_daily)]
    if remaining_daily == 0:
        section["status_note"] = "Evidence only; AI interpretation not generated (organization daily cap reached)"
        section["reason_code"] = "AI_NOT_ELIGIBLE"
        section["reason_text"] = get_reason_text("AI_NOT_ELIGIBLE")
        _attach_ai_section_preserving_metrics(report_payload, section)
        return section

    for cand in target_items:
        gsym = cand["gene_symbol"]
        pheno = cand["phenotype"]
        dname = cand["drug_name"]
        pack = build_grounded_evidence_pack(
            conn, gene_symbol=gsym, drug_name=dname, clinpgx_content_enabled=clinpgx_enabled
        )

        if not pack and not free_recall_enabled:
            section["items"].append(
                {
                    "ai_item_key": cand["ai_item_key"],
                    "canonical_drug_id": cand["canonical_drug_id"],
                    "drug_name": dname,
                    "gene_symbol": gsym,
                    "diplotype": cand["diplotype"],
                    "phenotype": pheno,
                    "mode": "grounded",
                    "status": "no_evidence_pack",
                    "display_text": "Evidence only; AI interpretation not generated (no grounded source rows available)",
                    "statements": [],
                    "provenance": f"NOT_AVAILABLE | {chosen_model} | {PROMPT_VERSION} | none | grounded",
                    "review_status": "skipped",
                }
            )
            continue

        mode = "grounded" if pack else "ungrounded"
        p_ver = PROMPT_VERSION if mode == "grounded" else FREE_RECALL_PROMPT_VERSION
        pack_hash = hashlib.sha256(json.dumps(pack, sort_keys=True).encode("utf-8")).hexdigest()
        cache_key = hashlib.sha256(
            f"{gsym}|{pheno}|{dname}|{pack_hash}|{mode}|{p_ver}|{chosen_model}".encode("utf-8")
        ).hexdigest()

        outbound = build_ai_outbound_payload(
            gene_symbol=gsym,
            diplotype=cand["diplotype"],
            phenotype=pheno,
            drug_name=dname,
            evidence_pack=pack,
            mode=mode,
            forbidden_tokens=forbidden_phi_tokens,
        )
        input_hash = hashlib.sha256(json.dumps(outbound, sort_keys=True).encode("utf-8")).hexdigest()
        req_id = f"ai-{uuid.uuid4().hex[:12]}"

        cached = conn.execute(
            text("SELECT request_id, response_payload FROM pgx_ai_fallback_cache WHERE cache_key = :ck LIMIT 1"),
            {"ck": cache_key},
        ).mappings().first()

        if cached:
            raw_resp = cached["response_payload"] if isinstance(cached["response_payload"], dict) else json.loads(cached["response_payload"])
            call_id = str(cached["request_id"])
            cache_hit = True
        else:
            cache_hit = False
            call_id = req_id
            try:
                raw_resp = _call_with_retry(invoker, outbound, mode, chosen_model)
            except Exception as exc:
                _insert_audit_row(
                    conn,
                    request_id=req_id,
                    organization_id=organization_id,
                    user_id=user_id,
                    source="evidence_pack" if mode == "grounded" else "free_recall",
                    input_hash=input_hash,
                    item_count=1,
                    prompt_version=p_ver,
                    model_id=chosen_model,
                    outcome=f"error:{str(exc)[:120]}",
                )
                section["items"].append(
                    {
                        "ai_item_key": cand["ai_item_key"],
                        "canonical_drug_id": cand["canonical_drug_id"],
                        "drug_name": dname,
                        "gene_symbol": gsym,
                        "diplotype": cand["diplotype"],
                        "phenotype": pheno,
                        "mode": mode,
                        "status": "error",
                        "display_text": "Evidence only; AI interpretation not generated",
                        "statements": [],
                        "provenance": f"AI_GENERATED | {chosen_model} | {p_ver} | {req_id} | {mode}",
                        "review_status": "skipped",
                    }
                )
                continue

        if mode == "grounded":
            accepted_sts, dropped_sts, v_status = validate_grounded_response(raw_resp, pack)
            survived = bool(accepted_sts)
            outcome_str = "grounded_ok" if survived else "discarded_ungroundable"
            item_entry: dict[str, Any] = {
                "ai_item_key": cand["ai_item_key"],
                "canonical_drug_id": cand["canonical_drug_id"],
                "drug_name": dname,
                "gene_symbol": gsym,
                "diplotype": cand["diplotype"],
                "phenotype": pheno,
                "mode": "grounded",
                "status": "generated" if survived else "ungroundable",
                "display_text": " ".join(s["text"] for s in accepted_sts) if survived else "AI could not ground this in available sources",
                "statements": accepted_sts,
                "dropped_statements": dropped_sts,
                "uncertainty": str(raw_resp.get("uncertainty") or "") if isinstance(raw_resp, dict) else "",
                "confidence": str(raw_resp.get("confidence") or "") if isinstance(raw_resp, dict) else "",
                "provenance": f"AI_GENERATED | {chosen_model} | {p_ver} | {call_id} | grounded",
                "call_id": call_id,
                "cache_hit": cache_hit,
                "outbound_prompt": outbound,
                "raw_response": raw_resp,
                "review_status": "pending" if survived else "discarded",
                "reviewer_attribution": None,
            }
            if survived:
                section["ai_grounded_count"] += 1
        else:
            fr_valid, v_status = validate_free_recall_response(
                conn, raw_resp, clinpgx_content_enabled=clinpgx_enabled
            )
            survived = fr_valid is not None
            outcome_str = "free_recall_ok" if survived else "discarded_ungroundable"
            item_entry = {
                "ai_item_key": cand["ai_item_key"],
                "canonical_drug_id": cand["canonical_drug_id"],
                "drug_name": dname,
                "gene_symbol": gsym,
                "diplotype": cand["diplotype"],
                "phenotype": pheno,
                "mode": "ungrounded",
                "ungrounded_banner": "UNGROUNDED: model memory only; no source rows supplied",
                "status": "generated" if survived else "ungroundable",
                "display_text": fr_valid["summary"] if fr_valid else "AI could not ground this in available sources",
                "suggested_considerations": fr_valid["suggested_considerations"] if fr_valid else [],
                "evidence_citations": fr_valid["evidence_citations"] if fr_valid else [],
                "uncertainty": fr_valid["uncertainty"] if fr_valid else "",
                "confidence": fr_valid["confidence"] if fr_valid else "",
                "provenance": f"AI_GENERATED | {chosen_model} | {p_ver} | {call_id} | ungrounded",
                "call_id": call_id,
                "cache_hit": cache_hit,
                "outbound_prompt": outbound,
                "raw_response": raw_resp,
                "review_status": "pending" if survived else "discarded",
                "reviewer_attribution": None,
            }
            if survived:
                section["ai_ungrounded_count"] += 1

        if (not cache_hit) and survived:
            conn.execute(
                text(
                    "INSERT INTO pgx_ai_fallback_cache "
                    "(cache_key, gene_symbol, phenotype, drug_name, mode, evidence_pack_hash, prompt_version, model_id, request_id, response_payload) "
                    "VALUES (:ck, :g, :p, :d, :m, :eph, :pv, :mid, :rid, CAST(:resp AS jsonb)) "
                    "ON CONFLICT (cache_key) DO NOTHING"
                ),
                {
                    "ck": cache_key,
                    "g": gsym,
                    "p": pheno,
                    "d": dname,
                    "m": mode,
                    "eph": pack_hash,
                    "pv": p_ver,
                    "mid": chosen_model,
                    "rid": req_id,
                    "resp": json.dumps(raw_resp),
                },
            )

        _insert_audit_row(
            conn,
            request_id=req_id,
            organization_id=organization_id,
            user_id=user_id,
            source="evidence_pack" if mode == "grounded" else "free_recall",
            input_hash=input_hash,
            item_count=1,
            prompt_version=p_ver,
            model_id=chosen_model,
            outcome=f"{outcome_str}{'_cached' if cache_hit else ''}",
        )
        section["items"].append(item_entry)

    _recompute_ai_review_counters(section)
    _attach_ai_section_preserving_metrics(report_payload, section)
    return section


def _recompute_ai_review_counters(section: dict[str, Any]) -> None:
    items = section.get("items") or []
    section["ai_items_pending"] = sum(1 for i in items if i.get("review_status") == "pending")
    section["ai_items_accepted"] = sum(1 for i in items if i.get("review_status") == "accepted")
    section["ai_items_rejected"] = sum(1 for i in items if i.get("review_status") == "rejected")
    section["pdf_items"] = [i for i in items if i.get("review_status") in ("accepted", "pending")]


def _attach_ai_section_preserving_metrics(report_payload: dict[str, Any], section: dict[str, Any]) -> None:
    # Item C fix: attaching the AI section must NOT mutate the reconciled
    # reason tallies. AI_NOT_ELIGIBLE is a report-level section code, not a
    # drug/gene primary reason, so it stays only on ai_fallback_section.
    # Round 14 (6): no AI items -> no stored AI banner.
    if not (section.get("items") or []):
        section["banner"] = None
    report_payload["ai_fallback_section"] = section
    meth = report_payload.setdefault("methodology", {})
    meth["ai_fallback"] = {
        "ai_fallback_enabled": bool(section["enabled"]),
        "ai_free_recall_enabled": bool(section["free_recall_enabled"]),
        "ai_consent_recorded": bool(section["consent_recorded"]),
        "ai_items_generated": int(section["ai_grounded_count"]) + int(section["ai_ungrounded_count"]),
        "ai_grounded_count": int(section["ai_grounded_count"]),
        "ai_ungrounded_count": int(section["ai_ungrounded_count"]),
        "ai_items_accepted": int(section["ai_items_accepted"]),
        "ai_items_rejected": int(section["ai_items_rejected"]),
        "ai_items_pending": int(section["ai_items_pending"]),
    }


def record_ai_item_decision_sync(
    conn,
    *,
    organization_id: str,
    report_id: str,
    ai_item_key: str,
    decision: str,  # Approved (Accept) | Rejected (Reject)
    signer_user_id: int,
    signer_name: str,
    signer_license_number: Optional[str],
    auth_method: str,
    notes: Optional[str] = None,
) -> dict[str, Any]:
    """B7: Store Accept/Reject clinician decision on an AI item in clinical_cds_decisions and update report payload."""
    dec_norm = decision.strip()
    if dec_norm.lower() in ("accept", "accepted", "approved"):
        db_decision = "Approved"
        item_review_status = "accepted"
    elif dec_norm.lower() in ("reject", "rejected"):
        db_decision = "Rejected"
        item_review_status = "rejected"
    else:
        raise HTTPException(status_code=400, detail="AI review decision must be Approved/Accept or Rejected/Reject.")

    rep = conn.execute(
        text(
            "SELECT id, patient_id, payload, content_sha256 "
            "FROM clinical_reports WHERE id = :rid AND organization_id = :oid LIMIT 1"
        ),
        {"rid": report_id, "oid": organization_id},
    ).mappings().first()
    if not rep:
        raise HTTPException(status_code=404, detail="Clinical report not found.")

    payload = json.loads(rep["payload"]) if isinstance(rep["payload"], str) else dict(rep["payload"] or {})
    section = payload.get("ai_fallback_section")
    if not isinstance(section, dict) or not section.get("items"):
        raise HTTPException(status_code=404, detail="Report has no AI fallback items to review.")

    target_item = next((i for i in section["items"] if i.get("ai_item_key") == ai_item_key), None)
    if not target_item:
        raise HTTPException(status_code=404, detail=f"AI item '{ai_item_key}' not found on report.")

    # Resolve linked evaluation_id from clinical_cds_evaluations
    eval_row = conn.execute(
        text(
            "SELECT id FROM clinical_cds_evaluations WHERE organization_id = :oid ORDER BY id DESC LIMIT 1"
        ),
        {"oid": organization_id},
    ).mappings().first()
    if not eval_row:
        raise HTTPException(status_code=409, detail="No clinical CDS evaluation row found to anchor decision.")
    eval_id = int(eval_row["id"])

    decided_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
    sig_raw = f"{organization_id}:{report_id}:{ai_item_key}:{db_decision}:{signer_user_id}:{signer_name}:{decided_at}"
    sig_hash = hashlib.sha256(sig_raw.encode("utf-8")).hexdigest()

    dec_row = conn.execute(
        text(
            """
            INSERT INTO clinical_cds_decisions (
                organization_id, evaluation_id, patient_id, report_id, ai_item_key,
                decision, notes, signed_by_user_id, signer_name, signer_license_number,
                auth_method, signature_meaning, signature_hash
            )
            VALUES (
                :oid, :eid, :pid, :rid, :key,
                :dec, :notes, :uid, :sname, :slic,
                :auth, :meaning, :shash
            )
            RETURNING id, decided_at
            """
        ),
        {
            "oid": organization_id,
            "eid": eval_id,
            "pid": rep["patient_id"],
            "rid": report_id,
            "key": ai_item_key,
            "dec": db_decision,
            "notes": notes,
            "uid": signer_user_id,
            "sname": signer_name,
            "slic": signer_license_number,
            "auth": auth_method,
            "meaning": f"AI supplementary item {item_review_status}",
            "shash": sig_hash,
        },
    ).mappings().first()

    target_item["review_status"] = item_review_status
    target_item["reviewer_attribution"] = {
        "decision_id": int(dec_row["id"]),
        "decision": db_decision,
        "signer_user_id": signer_user_id,
        "signer_name": signer_name,
        "signer_license_number": signer_license_number,
        "auth_method": auth_method,
        "signature_hash": sig_hash,
        "notes": notes,
        "decided_at": str(dec_row["decided_at"]),
    }

    _recompute_ai_review_counters(section)
    _attach_ai_section_preserving_metrics(payload, section)

    conn.execute(
        text("UPDATE clinical_reports SET payload = CAST(:pl AS jsonb), updated_at = CURRENT_TIMESTAMP WHERE id = :rid AND organization_id = :oid"),
        {"pl": json.dumps(payload), "rid": report_id, "oid": organization_id},
    )
    return {
        "decision_id": int(dec_row["id"]),
        "ai_item_key": ai_item_key,
        "review_status": item_review_status,
        "ai_items_pending": section["ai_items_pending"],
        "ai_items_accepted": section["ai_items_accepted"],
        "ai_items_rejected": section["ai_items_rejected"],
    }


def assert_ai_review_gate_passed(payload_dict: dict[str, Any]) -> None:
    """B7 gate: report cannot leave Draft / be finalized or signed while any AI item is pending clinician review."""
    section = payload_dict.get("ai_fallback_section")
    if not isinstance(section, dict):
        return
    items = section.get("items") or []
    pending = sum(1 for i in items if i.get("review_status") == "pending")
    if pending > 0:
        raise HTTPException(
            status_code=409,
            detail=f"{pending} AI item(s) pending clinician review; every AI item must be accepted or rejected before signing.",
        )


async def generate_ai_fallback_for_report_async(
    session,
    *,
    organization_id: str,
    report_payload: dict[str, Any],
    consent_given: bool,
    user_id: Optional[int] = None,
    gemini_invoker: Optional[Callable[[dict[str, Any], str, str], dict[str, Any]]] = None,
    model_id: Optional[str] = None,
    forbidden_phi_tokens: Sequence[str] = (),
) -> dict[str, Any]:
    """Async wrapper running inside AsyncSession.run_sync cleanly with timeout protection."""
    return await asyncio.wait_for(
        session.run_sync(
            lambda sc: generate_ai_fallback_for_report_sync(
                sc,
                organization_id=organization_id,
                report_payload=report_payload,
                consent_given=consent_given,
                user_id=user_id,
                gemini_invoker=gemini_invoker,
                model_id=model_id,
                forbidden_phi_tokens=forbidden_phi_tokens,
            )
        ),
        timeout=60.0,
    )
