"""Read-only dynamic configuration & metadata endpoints (DB-driven, cached).

Eliminates hardcoded badge tiers, disclaimers, assay limitations, guideline
authorities, and release status strings from frontend components and Gemini
prompt builders.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache import cache
from app.database import get_db
from app.security import require_admin

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/config", tags=["config"])
admin_config_router = APIRouter(prefix="/api/admin/config", tags=["admin-config"])

_CACHE_TTL_SECONDS = 300


def _cache_key(org_id: str, locale: str) -> str:
    return f"pgx:config:bootstrap:{org_id}:{locale}"


@router.get("/bootstrap")
async def get_config_bootstrap(
    organization_id: str = Query(default="default"),
    locale: str = Query(default="en"),
    session: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Return active KB release, badge taxonomy, disclaimers, panel limitations, and authorities."""
    ck = _cache_key(organization_id, locale)
    try:
        cached = await cache.get(ck)
        if cached:
            return json.loads(cached) if isinstance(cached, str) else cached
    except Exception:
        pass

    rel_rows = (
        await session.execute(
            text(
                "SELECT release_id, knowledge_release_id, version_code, status, "
                "effective_date, active_flag, notes "
                "FROM kb_releases ORDER BY active_flag DESC, release_id DESC"
            )
        )
    ).mappings().all()
    releases = [
        {
            "release_id": int(r["release_id"]),
            "knowledge_release_id": int(r["knowledge_release_id"]) if r["knowledge_release_id"] is not None else None,
            "version_code": r["version_code"],
            "status": r["status"],
            "effective_date": r["effective_date"].isoformat() if r["effective_date"] else None,
            "active_flag": bool(r["active_flag"]),
            "notes": r["notes"],
        }
        for r in rel_rows
    ]
    active_release = next((r for r in releases if r["active_flag"]), releases[0] if releases else None)

    badges = [
        dict(r)
        for r in (
            await session.execute(
                text(
                    "SELECT badge_code, display_label, severity_rank, semantic_token, "
                    "description, display_mode, include_in_actionable, include_in_standard "
                    "FROM report_badge_taxonomy WHERE is_active = TRUE ORDER BY severity_rank ASC"
                )
            )
        ).mappings().all()
    ]

    disclaimers_rows = (
        await session.execute(
            text(
                "SELECT disclaimer_key, locale, scope, text, applies_when_status "
                "FROM system_disclaimers "
                "WHERE is_active = TRUE AND locale IN (:loc, 'en') "
                "ORDER BY CASE WHEN locale = :loc THEN 0 ELSE 1 END, disclaimer_key"
            ),
            {"loc": locale},
        )
    ).mappings().all()
    disclaimers_map: dict[str, dict[str, Any]] = {}
    for dr in disclaimers_rows:
        disclaimers_map.setdefault(str(dr["disclaimer_key"]), dict(dr))

    limitations = [
        dict(r)
        for r in (
            await session.execute(
                text(
                    "SELECT id, panel_id, panel_code, limitation_key, tested_genes, "
                    "untested_markers, limitation_text, affected_drugs_mapping, "
                    "trigger_gene, trigger_missing_gene "
                    "FROM assay_panel_limitations WHERE is_active = TRUE ORDER BY id ASC"
                )
            )
        ).mappings().all()
    ]

    authorities = [
        dict(r)
        for r in (
            await session.execute(
                text(
                    "SELECT authority_code, full_name, region, version, reference_url, priority_rank "
                    "FROM guideline_authorities WHERE is_active = TRUE ORDER BY priority_rank ASC"
                )
            )
        ).mappings().all()
    ]

    pref_row = (
        await session.execute(
            text(
                "SELECT organization_id, locale, authority_priority, selected_panel_code "
                "FROM tenant_preferences WHERE organization_id IN (:oid, 'default') "
                "ORDER BY CASE WHEN organization_id = :oid THEN 0 ELSE 1 END LIMIT 1"
            ),
            {"oid": organization_id},
        )
    ).mappings().first()
    preferences = (
        dict(pref_row)
        if pref_row
        else {
            "organization_id": organization_id,
            "locale": locale,
            "authority_priority": [a["authority_code"] for a in authorities],
            "selected_panel_code": limitations[0]["panel_code"] if limitations else None,
        }
    )

    payload: dict[str, Any] = {
        "active_release": active_release,
        "kb_releases": releases,
        "report_badge_taxonomy": badges,
        "system_disclaimers": list(disclaimers_map.values()),
        "disclaimers_by_key": {k: v["text"] for k, v in disclaimers_map.items()},
        "assay_panel_limitations": limitations,
        "guideline_authorities": authorities,
        "tenant_preferences": preferences,
    }
    try:
        await cache.set(ck, payload, ttl=_CACHE_TTL_SECONDS)
    except Exception:
        pass
    return payload


@admin_config_router.post("/invalidate-cache")
async def invalidate_config_cache(
    organization_id: str = Query(default="default"),
    locale: str = Query(default="en"),
    _admin: dict = Depends(require_admin),
) -> dict[str, Any]:
    """Invalidate cached config bootstrap payload after a KB release or taxonomy update."""
    try:
        await cache.delete(_cache_key(organization_id, locale))
    except Exception:
        pass
    from app.services.pgx_report_engine import clear_reference_catalog_cache

    clear_reference_catalog_cache()
    return {"success": True, "invalidated": _cache_key(organization_id, locale)}
