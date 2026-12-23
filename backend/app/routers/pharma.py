import hashlib
import json
import logging
import re

import bleach
import markdown
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache import cache
from app.config import get_settings
from app.database import get_db
from app.security import require_module
from app.schemas import (
    DietarySuggestionRequest,
    FoodInteractionRequest,
    InteractionRequest,
    SymptomSearchRequest,
)
from app.services import drug_lookup_service as svc
from app.services import gemini_service
from app.services.pgx_reason_codes import get_reason_text

router = APIRouter(prefix="/api", tags=["pharma-ai"])
settings = get_settings()
logger = logging.getLogger(__name__)

_AI_ALLOWED_TAGS = [
    "p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li",
    "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "code", "pre",
    "table", "thead", "tbody", "tr", "th", "td", "a", "div", "span",
]
_AI_ALLOWED_ATTRS = {
    "a": ["href", "title"],
    "div": ["class", "data-ai-generated"],
    "p": ["class"],
    "span": ["class"],
}
_AI_ALLOWED_PROTOCOLS = ["http", "https", "mailto"]


def _sanitize_ai_html(raw_html: str) -> str:
    cleaned = re.sub(r"<script\b[^>]*>.*?</script>", "", raw_html or "", flags=re.IGNORECASE | re.DOTALL)
    cleaned = re.sub(r"<style\b[^>]*>.*?</style>", "", cleaned, flags=re.IGNORECASE | re.DOTALL)
    return bleach.clean(
        cleaned,
        tags=_AI_ALLOWED_TAGS,
        attributes=_AI_ALLOWED_ATTRS,
        protocols=_AI_ALLOWED_PROTOCOLS,
        strip=True,
    )


def _ai_cache_key(prefix: str, *lists) -> str:
    canonical = [sorted(s.lower() for s in lst) for lst in lists]
    raw = json.dumps(canonical, sort_keys=True)
    digest = hashlib.sha256(raw.encode()).hexdigest()[:20]
    return f"pharma:ai:{prefix}:{digest}"


async def _is_clinpgx_enabled(session: AsyncSession, claims: dict) -> bool:
    org_id = claims.get("organization_id")
    if not org_id:
        return True
    try:
        val = (
            await session.execute(
                text("SELECT COALESCE(clinpgx_content_enabled, TRUE) FROM organizations WHERE id = :oid LIMIT 1"),
                {"oid": org_id},
            )
        ).scalar()
        return True if val is None else bool(val)
    except Exception:
        return True


async def _collect_drug_details_and_pgx(
    session: AsyncSession,
    drug_names: list[str],
    *,
    clinpgx_content_enabled: bool = True,
) -> tuple[list[dict], list[dict]]:
    all_names = list({d for d in drug_names if d and d.strip()})

    drug_details = []
    for name in all_names:
        details = await svc.find_drug_data(session, name)
        if details:
            drug_details.append(details)

    lookup_list = list(all_names)
    for detail in drug_details:
        composition = detail.get("salt_composition") or ""
        if composition:
            for part in re.split(r"\+|,", composition):
                clean = re.sub(r"\(.*?\)", "", part).strip()
                if clean:
                    lookup_list.append(clean)

    pgx_data: list[dict] = []
    seen_pgx: set[tuple] = set()
    for name in set(lookup_list):
        pgx = await svc.get_pharmacogenomics(session, name, exclude_clinpgx=not clinpgx_content_enabled)
        for item in pgx:
            key = (item.get("pmid"), item.get("gene_symbols"),
                   item.get("variation_name"), item.get("publication_text"))
            if key not in seen_pgx:
                pgx_data.append(item)
                seen_pgx.add(key)

    return drug_details, pgx_data


def search_fallback_medications(query: str, limit: int = 20) -> list[str]:
    q = query.strip().lower()
    if not q:
        return []
    from app.services.prescription_ocr_service import COMMON_DRUG_DATABASE, BRAND_TO_GENERIC, ABBREVIATIONS
    candidates = list(COMMON_DRUG_DATABASE)
    for b, g in BRAND_TO_GENERIC.items():
        candidates.append(g)
        candidates.append(b.title())
    for a, full in ABBREVIATIONS.items():
        if a == q:
            candidates.insert(0, full)
    exact_prefix = []
    boundary = []
    substr = []
    seen = set()
    for term in candidates:
        t_low = term.lower()
        if t_low in seen:
            continue
        if t_low == q or t_low.startswith(q):
            seen.add(t_low)
            exact_prefix.append(term)
        elif f" {q}" in t_low or f"({q}" in t_low or f"+{q}" in t_low:
            seen.add(t_low)
            boundary.append(term)
        elif q in t_low:
            seen.add(t_low)
            substr.append(term)
    return (exact_prefix + boundary + substr)[:limit]


@router.get("/autocomplete")
async def autocomplete(
    q: str = Query("", min_length=0),
    _: dict = Depends(
        require_module(
            "prescription",
            "ddi",
            "food_interactions",
            "adr_checker",
            "clinical_cds",
            "gene_to_drug",
            "drug_to_gene",
        )
    ),
    session: AsyncSession = Depends(get_db),
):
    query = q.strip()
    if len(query) < 2:
        return []
    key = cache.make_key("autocomplete", query)
    cached = await cache.get(key)
    if cached is not None:
        return cached
    try:
        db_results = await svc.autocomplete_terms(session, query)
    except Exception:
        db_results = []
    fallback_results = search_fallback_medications(query, limit=20)
    seen = set()
    combined = []
    for term in (db_results or []):
        t_str = str(term).strip()
        t_low = t_str.lower()
        if t_str and t_low not in seen:
            seen.add(t_low)
            combined.append(t_str)
    for term in fallback_results:
        t_str = str(term).strip()
        t_low = t_str.lower()
        if t_str and t_low not in seen:
            seen.add(t_low)
            combined.append(t_str)
    result = combined[:20]
    await cache.set(key, result, ttl=settings.CACHE_TTL_SEARCH)
    return result


async def _query_db_drug_interactions(
    session: AsyncSession,
    drug_names: list[str],
    *,
    clinpgx_content_enabled: bool = True,
) -> list[dict]:
    """Query PostgreSQL master_drug_interactions by canonical IDs or drug names."""
    clean_names = [str(d or "").strip() for d in drug_names if str(d or "").strip()]
    if len(clean_names) < 2:
        return []
    lower_names = [d.lower() for d in clean_names]

    canon_ids: set[int] = set()
    try:
        rows = (
            await session.execute(
                text(
                    "SELECT id FROM canonical_drugs WHERE LOWER(BTRIM(canonical_name)) = ANY(:names) "
                    "UNION "
                    "SELECT canonical_drug_id FROM drug_aliases "
                    "WHERE LOWER(BTRIM(alias_text)) = ANY(:names) AND is_ambiguous = FALSE"
                ),
                {"names": lower_names},
            )
        ).scalars().all()
        canon_ids = {int(cid) for cid in rows if cid is not None}
    except Exception:
        canon_ids = set()

    try:
        where_sql = "WHERE COALESCE(source, '') NOT ILIKE '%ClinPGx%'" if not clinpgx_content_enabled else ""
        ddi_rows = (
            await session.execute(
                text(
                    "SELECT id, drug_a, drug_b, severity, mechanism, clinical_effect, "
                    "recommendation, evidence_level, source, drug_a_canonical_id, drug_b_canonical_id "
                    f"FROM master_drug_interactions {where_sql} ORDER BY id ASC"
                )
            )
        ).mappings().all()
    except Exception:
        return []

    def _matches(term: str, cid: int | None) -> bool:
        if cid is not None and cid in canon_ids:
            return True
        tl = (term or "").strip().lower()
        if not tl:
            return False
        parts = [p.strip() for p in re.split(r"[/(),]+", tl) if len(p.strip()) >= 4]
        if tl not in parts:
            parts.insert(0, tl)
        return any(p in d or d in p for p in parts for d in lower_names)

    matched = []
    for row in ddi_rows:
        if _matches(row.get("drug_a") or "", row.get("drug_a_canonical_id")) and _matches(
            row.get("drug_b") or "", row.get("drug_b_canonical_id")
        ):
            matched.append(
                {
                    "id": row["id"],
                    "drug_a": row["drug_a"],
                    "drug_b": row["drug_b"],
                    "severity": row["severity"],
                    "mechanism": row["mechanism"],
                    "clinical_effect": row["clinical_effect"],
                    "recommendation": row["recommendation"],
                    "evidence_level": row["evidence_level"],
                    "source": row["source"],
                }
            )
    return matched


async def _require_org_ai_enabled(
    session: AsyncSession, claims: dict, action_name: str, summary: str
) -> None:
    org_id = claims.get("organization_id")
    uid = str(claims.get("sub") or "")
    row = (
        await session.execute(
            text("SELECT ai_enabled FROM organizations WHERE id = :oid LIMIT 1"),
            {"oid": org_id},
        )
    ).mappings().first()
    if not row or not bool(row.get("ai_enabled")):
        raise HTTPException(
            status_code=403,
            detail="External AI analysis is disabled for your organization. An administrator must opt in with a DPA reference.",
        )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity) "
            "VALUES (:oid, 'AI_ANALYSIS_INVOKED', :det, :usr)"
        ),
        {
            "oid": org_id,
            "det": f"Invoked external AI ({action_name}): {gemini_service.redact_identifiers(summary)[:250]}",
            "usr": uid,
        },
    )
    await session.commit()


@router.post("/analyze-interactions")
async def analyze_interactions(
    payload: InteractionRequest,
    claims: dict = Depends(require_module("ddi", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    clinpgx_enabled = await _is_clinpgx_enabled(session, claims)
    if not payload.chronic and not payload.current:
        return {
            "risk_level": "UNKNOWN",
            "insight": "<p>No medications were provided for interaction review.</p>",
            "drug_details": [],
            "pgx": [],
            "db_interactions": [],
            "clinpgx_content_enabled": clinpgx_enabled,
            "reason_code": "NO_MEDICATION_LIST",
            "reason_text": get_reason_text("NO_MEDICATION_LIST"),
        }
    await _require_org_ai_enabled(
        session, claims, "analyze-interactions", f"drugs={len(payload.chronic) + len(payload.current)}"
    )
    try:
        all_drugs = payload.chronic + payload.current
        db_interactions = await _query_db_drug_interactions(
            session, all_drugs, clinpgx_content_enabled=clinpgx_enabled
        )

        insight_key = _ai_cache_key("interactions", payload.chronic, payload.current, ["1" if clinpgx_enabled else "0"])
        cached_insight = await cache.get(insight_key)

        gemini_html = ""
        risk_level = "LOW"
        if cached_insight:
            gemini_html = cached_insight["html"]
            risk_level = cached_insight["risk_level"]
        else:
            try:
                gemini_output = await gemini_service.get_medical_insight(
                    "drug_drug", {"chronic": payload.chronic, "current": payload.current}
                )
                risk_level = gemini_service.extract_risk_level(gemini_output)
                gemini_html = _sanitize_ai_html(markdown.markdown(gemini_output))
                await cache.set(
                    insight_key,
                    {"html": gemini_html, "risk_level": risk_level},
                    ttl=settings.CACHE_TTL_AI_INSIGHT,
                )
            except Exception as ai_exc:
                logger.warning("Gemini interaction narrative unavailable; using DB DDI/PGx fallback: %s", ai_exc)
                if not db_interactions:
                    raise

        if db_interactions:
            severities = {str(d.get("severity") or "").lower() for d in db_interactions}
            if "contraindicated" in severities or ("major" in severities and risk_level not in ("HIGH", "CRITICAL")):
                risk_level = "HIGH"
            ddi_notes = "".join(
                f"<li><strong>{d['drug_a']} + {d['drug_b']} ({d['severity']})</strong>: "
                f"{d['clinical_effect']}. {d['recommendation']}</li>"
                for d in db_interactions
            )
            gemini_html = (
                f"<div class='db-ddi-alerts'><h4>Curated Database Drug-Drug Interactions</h4>"
                f"<ul>{ddi_notes}</ul></div>" + gemini_html
            )

        drug_details, pgx_data = await _collect_drug_details_and_pgx(
            session, all_drugs, clinpgx_content_enabled=clinpgx_enabled
        )
        wrapped_ai = _sanitize_ai_html(
            f"<div class='ai-unvalidated-narrative' data-ai-generated='true'>"
            f"<p class='ai-disclosure'><strong>AI-Generated Narrative (Not Clinically Validated)</strong></p>"
            f"{gemini_html}</div>"
        )
        sources = sorted({str(d.get("source") or "Curated DB") for d in db_interactions})
        if not db_interactions:
            empty_reason_code = "CLINPGX_CONTENT_DISABLED" if not clinpgx_enabled else "DATA_NOT_LOADED"
            empty_reason_text = "No interaction data loaded for this drug; absence is not evidence of safety."
        else:
            empty_reason_code = "CLINPGX_CONTENT_DISABLED" if not clinpgx_enabled else None
            empty_reason_text = get_reason_text("CLINPGX_CONTENT_DISABLED") if not clinpgx_enabled else None
        return {
            "risk_level": risk_level,
            "insight": wrapped_ai,
            "drug_details": drug_details,
            "pgx": pgx_data,
            "db_interactions": db_interactions,
            "clinpgx_content_enabled": clinpgx_enabled,
            "reason_code": empty_reason_code,
            "reason_text": empty_reason_text,
            "empty_interaction_notice": (
                "No interaction data loaded for this drug; absence is not evidence of safety."
                if not db_interactions
                else None
            ),
            "ai_generated": True,
            "ai_notice": "AI-generated - not clinically validated. Do not include directly in signed clinical reports.",
            "curated_sources": sources,
        }
    except Exception as e:
        logger.exception("analyze-interactions failed for chronic=%s current=%s",
                          payload.chronic, payload.current)
        raise HTTPException(
            status_code=502,
            detail="Unable to analyze drug interactions right now. Please try again shortly.",
        ) from e


@router.post("/analyze-food")
async def analyze_food(
    payload: FoodInteractionRequest,
    claims: dict = Depends(require_module("food_interactions")),
    session: AsyncSession = Depends(get_db),
):
    if not payload.drugs:
        return {
            "insight": "<p>No medications were provided for food-interaction review.</p>",
            "drug_details": [],
            "pgx": [],
        }
    await _require_org_ai_enabled(
        session, claims, "analyze-food", f"foods={len(payload.food)},drugs={len(payload.drugs)}"
    )
    try:
        insight_key = _ai_cache_key("food", payload.food, payload.drugs)
        cached_insight = await cache.get(insight_key)

        if cached_insight:
            gemini_html = cached_insight
        else:
            gemini_output = await gemini_service.get_medical_insight(
                "drug_food", {"food": payload.food, "drugs": payload.drugs}
            )
            gemini_html = _sanitize_ai_html(markdown.markdown(gemini_output))
            await cache.set(insight_key, gemini_html, ttl=settings.CACHE_TTL_AI_INSIGHT)

        clinpgx_enabled = await _is_clinpgx_enabled(session, claims)
        drug_details, pgx_data = await _collect_drug_details_and_pgx(
            session, payload.drugs, clinpgx_content_enabled=clinpgx_enabled
        )
        wrapped_ai = _sanitize_ai_html(
            f"<div class='ai-unvalidated-narrative' data-ai-generated='true'>"
            f"<p class='ai-disclosure'><strong>AI-Generated Narrative (Not Clinically Validated)</strong></p>"
            f"{gemini_html}</div>"
        )
        return {
            "insight": wrapped_ai,
            "drug_details": drug_details,
            "pgx": pgx_data,
            "clinpgx_content_enabled": clinpgx_enabled,
            "ai_generated": True,
            "ai_notice": "AI-generated - not clinically validated. Do not include directly in signed clinical reports.",
            "curated_sources": ["pgx_annotations"] if pgx_data else [],
        }
    except Exception as e:
        logger.exception("analyze-food failed for food=%s drugs=%s", payload.food, payload.drugs)
        raise HTTPException(
            status_code=502,
            detail="Unable to analyze food interactions right now. Please try again shortly.",
        ) from e


@router.post("/search-symptoms")
async def search_symptoms_api(
    payload: SymptomSearchRequest,
    claims: dict = Depends(require_module("adr_checker", "prescription")),
    session: AsyncSession = Depends(get_db),
):
    if not payload.symptoms:
        return {"insight": "<p>No symptoms were provided for search.</p>", "drug_details": [], "pgx": []}
    await _require_org_ai_enabled(
        session, claims, "search-symptoms", f"symptoms={len(payload.symptoms)}"
    )
    try:
        insight_key = _ai_cache_key("symptoms", payload.symptoms)
        cached_insight = await cache.get(insight_key)

        if cached_insight:
            gemini_html = cached_insight
        else:
            gemini_output = await gemini_service.get_medical_insight(
                "symptoms", {"symptoms": payload.symptoms}
            )
            gemini_html = _sanitize_ai_html(markdown.markdown(gemini_output))
            await cache.set(insight_key, gemini_html, ttl=settings.CACHE_TTL_AI_INSIGHT)

        suggested_drugs = await svc.search_by_symptoms(session, payload.symptoms)

        lookup_list = []
        for d in suggested_drugs:
            if d.get("product_name"):
                lookup_list.append(d["product_name"])
            for part in re.split(r"\+|,", d.get("salt_composition") or ""):
                clean = re.sub(r"\(.*?\)", "", part).strip()
                if clean:
                    lookup_list.append(clean)

        clinpgx_enabled = await _is_clinpgx_enabled(session, claims)
        pgx_data: list[dict] = []
        seen_pgx: set[tuple] = set()
        for name in set(lookup_list):
            pgx = await svc.get_pharmacogenomics(session, name, exclude_clinpgx=not clinpgx_enabled)
            for item in pgx:
                key = (item.get("pmid"), item.get("gene_symbols"),
                       item.get("variation_name"), item.get("publication_text"))
                if key not in seen_pgx:
                    pgx_data.append(item)
                    seen_pgx.add(key)

        wrapped_ai = _sanitize_ai_html(
            f"<div class='ai-unvalidated-narrative' data-ai-generated='true'>"
            f"<p class='ai-disclosure'><strong>AI-Generated Narrative (Not Clinically Validated)</strong></p>"
            f"{gemini_html}</div>"
        )
        return {
            "insight": wrapped_ai,
            "drug_details": suggested_drugs,
            "pgx": pgx_data,
            "ai_generated": True,
            "ai_notice": "AI-generated - not clinically validated. Do not include directly in signed clinical reports.",
            "curated_sources": ["products", "pgx_annotations"] if pgx_data else ["products"],
        }
    except Exception as e:
        logger.exception("search-symptoms failed for symptoms=%s", payload.symptoms)
        raise HTTPException(
            status_code=502,
            detail="Unable to search symptoms right now. Please try again shortly.",
        ) from e


@router.post("/dietary-suggestions")
async def dietary_suggestions(
    payload: DietarySuggestionRequest,
    claims: dict = Depends(require_module("food_interactions")),
    session: AsyncSession = Depends(get_db),
):
    await _require_org_ai_enabled(
        session, claims, "dietary-suggestions", f"drugs={len(payload.drugs)}"
    )
    try:
        insight_key = _ai_cache_key("dietary", payload.drugs)
        cached = await cache.get(insight_key)
        if cached:
            return {"insight": cached}

        gemini_output = await gemini_service.get_medical_insight(
            "dietary", {"drugs": payload.drugs}
        )
        gemini_html = _sanitize_ai_html(markdown.markdown(gemini_output))
        await cache.set(insight_key, gemini_html, ttl=settings.CACHE_TTL_AI_INSIGHT)
        wrapped_ai = _sanitize_ai_html(
            f"<div class='ai-unvalidated-narrative' data-ai-generated='true'>"
            f"<p class='ai-disclosure'><strong>AI-Generated Narrative (Not Clinically Validated)</strong></p>"
            f"{gemini_html}</div>"
        )
        return {
            "insight": wrapped_ai,
            "ai_generated": True,
            "ai_notice": "AI-generated - not clinically validated. Do not include directly in signed clinical reports.",
            "curated_sources": [],
        }
    except Exception as e:
        logger.exception("dietary-suggestions failed for drugs=%s", payload.drugs)
        raise HTTPException(
            status_code=502,
            detail="Unable to generate dietary suggestions right now. Please try again shortly.",
        ) from e
