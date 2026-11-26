import hashlib
import json
import logging
import re

import markdown
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache import cache
from app.config import get_settings
from app.database import get_db
from app.schemas import (
    DietarySuggestionRequest,
    FoodInteractionRequest,
    InteractionRequest,
    SymptomSearchRequest,
)
from app.services import drug_lookup_service as svc
from app.services import gemini_service

router = APIRouter(prefix="/api", tags=["pharma-ai"])
settings = get_settings()
logger = logging.getLogger(__name__)


def _ai_cache_key(prefix: str, *lists) -> str:
    canonical = [sorted(s.lower() for s in lst) for lst in lists]
    raw = json.dumps(canonical, sort_keys=True)
    digest = hashlib.sha256(raw.encode()).hexdigest()[:20]
    return f"pharma:ai:{prefix}:{digest}"


async def _collect_drug_details_and_pgx(
    session: AsyncSession, drug_names: list[str]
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
        pgx = await svc.get_pharmacogenomics(session, name)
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
async def autocomplete(q: str = Query("", min_length=0), session: AsyncSession = Depends(get_db)):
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


@router.post("/analyze-interactions")
async def analyze_interactions(
    payload: InteractionRequest, session: AsyncSession = Depends(get_db)
):
    if not payload.chronic and not payload.current:
        return {
            "risk_level": "UNKNOWN",
            "insight": "<p>No medications were provided for interaction review.</p>",
            "drug_details": [],
            "pgx": [],
        }
    try:
        insight_key = _ai_cache_key("interactions", payload.chronic, payload.current)
        cached_insight = await cache.get(insight_key)

        if cached_insight:
            gemini_html = cached_insight["html"]
            risk_level = cached_insight["risk_level"]
        else:
            gemini_output = await gemini_service.get_medical_insight(
                "drug_drug", {"chronic": payload.chronic, "current": payload.current}
            )
            risk_level = gemini_service.extract_risk_level(gemini_output)
            gemini_html = markdown.markdown(gemini_output)
            await cache.set(
                insight_key,
                {"html": gemini_html, "risk_level": risk_level},
                ttl=settings.CACHE_TTL_AI_INSIGHT,
            )

        drug_details, pgx_data = await _collect_drug_details_and_pgx(
            session, payload.chronic + payload.current
        )
        return {
            "risk_level": risk_level,
            "insight": gemini_html,
            "drug_details": drug_details,
            "pgx": pgx_data,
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
    payload: FoodInteractionRequest, session: AsyncSession = Depends(get_db)
):
    if not payload.drugs:
        return {
            "insight": "<p>No medications were provided for food-interaction review.</p>",
            "drug_details": [],
            "pgx": [],
        }
    try:
        insight_key = _ai_cache_key("food", payload.food, payload.drugs)
        cached_insight = await cache.get(insight_key)

        if cached_insight:
            gemini_html = cached_insight
        else:
            gemini_output = await gemini_service.get_medical_insight(
                "drug_food", {"food": payload.food, "drugs": payload.drugs}
            )
            gemini_html = markdown.markdown(gemini_output)
            await cache.set(insight_key, gemini_html, ttl=settings.CACHE_TTL_AI_INSIGHT)

        drug_details, pgx_data = await _collect_drug_details_and_pgx(session, payload.drugs)
        return {"insight": gemini_html, "drug_details": drug_details, "pgx": pgx_data}
    except Exception as e:
        logger.exception("analyze-food failed for food=%s drugs=%s", payload.food, payload.drugs)
        raise HTTPException(
            status_code=502,
            detail="Unable to analyze food interactions right now. Please try again shortly.",
        ) from e


@router.post("/search-symptoms")
async def search_symptoms_api(
    payload: SymptomSearchRequest, session: AsyncSession = Depends(get_db)
):
    if not payload.symptoms:
        return {"insight": "<p>No symptoms were provided for search.</p>", "drug_details": [], "pgx": []}
    try:
        insight_key = _ai_cache_key("symptoms", payload.symptoms)
        cached_insight = await cache.get(insight_key)

        if cached_insight:
            gemini_html = cached_insight
        else:
            gemini_output = await gemini_service.get_medical_insight(
                "symptoms", {"symptoms": payload.symptoms}
            )
            gemini_html = markdown.markdown(gemini_output)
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

        pgx_data: list[dict] = []
        seen_pgx: set[tuple] = set()
        for name in set(lookup_list):
            pgx = await svc.get_pharmacogenomics(session, name)
            for item in pgx:
                key = (item.get("pmid"), item.get("gene_symbols"),
                       item.get("variation_name"), item.get("publication_text"))
                if key not in seen_pgx:
                    pgx_data.append(item)
                    seen_pgx.add(key)

        return {"insight": gemini_html, "drug_details": suggested_drugs, "pgx": pgx_data}
    except Exception as e:
        logger.exception("search-symptoms failed for symptoms=%s", payload.symptoms)
        raise HTTPException(
            status_code=502,
            detail="Unable to search symptoms right now. Please try again shortly.",
        ) from e


@router.post("/dietary-suggestions")
async def dietary_suggestions(payload: DietarySuggestionRequest):
    try:
        insight_key = _ai_cache_key("dietary", payload.drugs)
        cached = await cache.get(insight_key)
        if cached:
            return {"insight": cached}

        gemini_output = await gemini_service.get_medical_insight(
            "dietary", {"drugs": payload.drugs}
        )
        gemini_html = markdown.markdown(gemini_output)
        await cache.set(insight_key, gemini_html, ttl=settings.CACHE_TTL_AI_INSIGHT)
        return {"insight": gemini_html}
    except Exception as e:
        logger.exception("dietary-suggestions failed for drugs=%s", payload.drugs)
        raise HTTPException(
            status_code=502,
            detail="Unable to generate dietary suggestions right now. Please try again shortly.",
        ) from e
