from __future__ import annotations

import hashlib
import json
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

PROVISIONAL_BANNER_TEXT = "PROVISIONAL - NOT FOR CLINICAL USE"

VALIDATED_REQUIRED_PURPOSES = frozenset(
    {
        "report_signoff",
        "physician_decision_approved",
        "consult_signoff",
        "publish_release",
    }
)


async def get_active_release_async(session: AsyncSession) -> Optional[dict[str, Any]]:
    row = (
        await session.execute(
            text(
                """
                SELECT id, release_code, source_authority, cpic_version, dpwg_version,
                       pharmvar_version, effective_date, checksum,
                       clinical_validation_status, is_active,
                       prepared_by_user_id, prepared_at,
                       validated_by_user_id, validated_at, approval_reference
                FROM knowledge_releases
                WHERE is_active = TRUE
                ORDER BY id DESC
                LIMIT 1
                """
            )
        )
    ).mappings().first()
    return dict(row) if row else None


def get_active_release_sync(conn: Any) -> Optional[dict[str, Any]]:
    cur = conn.cursor() if hasattr(conn, "cursor") else conn
    row = cur.execute(
        """
        SELECT id, release_code, source_authority, cpic_version, dpwg_version,
               pharmvar_version, effective_date, checksum,
               clinical_validation_status, is_active,
               prepared_by_user_id, prepared_at,
               validated_by_user_id, validated_at, approval_reference
        FROM knowledge_releases
        WHERE is_active = TRUE
        ORDER BY id DESC
        LIMIT 1
        """
    ).fetchone()
    return dict(row) if row else None


def assert_release_usable(
    purpose: str,
    release: Optional[dict[str, Any]],
    *,
    require_validated: Optional[bool] = None,
) -> dict[str, Any]:
    must_be_validated = (
        require_validated if require_validated is not None else (purpose in VALIDATED_REQUIRED_PURPOSES)
    )
    status_raw = str((release or {}).get("clinical_validation_status") or "unvalidated_provisional").strip().lower()
    is_active = bool((release or {}).get("is_active"))
    has_versions = bool(
        (release or {}).get("cpic_version")
        or (release or {}).get("dpwg_version")
    ) and bool((release or {}).get("pharmvar_version"))
    is_validated = bool(release) and is_active and status_raw == "validated" and has_versions

    if must_be_validated and not is_validated:
        if not release:
            detail = (
                "knowledge release not clinically validated: No active clinical knowledge release is configured. "
                "Clinical sign-off and final approval are blocked."
            )
        elif status_raw != "validated":
            detail = (
                f"knowledge release not clinically validated: active knowledge release '{release.get('release_code')}' "
                f"has status '{release.get('clinical_validation_status')}' ({PROVISIONAL_BANNER_TEXT}). "
                "Clinical sign-off and final approval are disabled until a release is clinically validated."
            )
        else:
            detail = (
                f"knowledge release not clinically validated: Active knowledge release '{release.get('release_code')}' "
                "is missing pinned CPIC/DPWG and PharmVar versions. "
                "Clinical sign-off and final approval are disabled."
            )
        raise HTTPException(
            status_code=409,
            detail={
                "code": "RELEASE_NOT_VALIDATED",
                "message": detail,
                "action": (
                    "An administrator and named pharmacologist must validate the active knowledge release "
                    "in Knowledge Base Admin (/admin/kba) with password/MFA re-authentication before sign-off."
                ),
            },
        )

    return {
        "release_id": release.get("id") if release else None,
        "release_code": release.get("release_code") if release else "NONE",
        "clinical_validation_status": status_raw if release else "missing",
        "is_validated": is_validated,
        "provisional": not is_validated,
        "banner": None if is_validated else PROVISIONAL_BANNER_TEXT,
        "cpic_version": release.get("cpic_version") if release else None,
        "dpwg_version": release.get("dpwg_version") if release else None,
        "pharmvar_version": release.get("pharmvar_version") if release else None,
        "effective_date": str(release.get("effective_date")) if release and release.get("effective_date") else None,
        "purpose": purpose,
    }


async def compute_release_rule_snapshot(session: AsyncSession, release_id: int) -> dict[str, Any]:
    rules = (
        await session.execute(
            text(
                """
                SELECT id, rule_class, gene_symbol, allele_or_phenotype, drug_name, severity, action
                FROM master_pgx_rules
                WHERE release_id = :rid
                ORDER BY id ASC
                """
            ),
            {"rid": release_id},
        )
    ).mappings().all()
    ddis = (
        await session.execute(
            text(
                """
                SELECT id, drug_a, drug_b, severity
                FROM master_drug_interactions
                WHERE release_id = :rid
                ORDER BY id ASC
                """
            ),
            {"rid": release_id},
        )
    ).mappings().all()
    phenos = (
        await session.execute(
            text(
                """
                SELECT id, perpetrator_drug, target_enzyme, effect
                FROM master_phenoconversion_rules
                WHERE release_id = :rid
                ORDER BY id ASC
                """
            ),
            {"rid": release_id},
        )
    ).mappings().all()

    canonical = json.dumps(
        {
            "pgx_rules": [dict(r) for r in rules],
            "drug_interactions": [dict(d) for d in ddis],
            "phenoconversion_rules": [dict(p) for p in phenos],
        },
        sort_keys=True,
        default=str,
    )
    return {
        "pgx_rule_count": len(rules),
        "ddi_count": len(ddis),
        "phenoconversion_count": len(phenos),
        "checksum": hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
    }


def allow_static_knowledge_fallback() -> bool:
    import os
    from app.config import get_settings

    settings = get_settings()
    if (settings.ENVIRONMENT or "").strip().lower() == "production":
        return False
    env_flag = (os.environ.get("ALLOW_STATIC_FALLBACK") or "").strip().lower()
    if env_flag in {"0", "false", "no", "off"}:
        return False
    return True


async def build_evidence_snapshot_async(session: AsyncSession, release_id: Optional[int]) -> dict[str, Any]:
    if not release_id:
        return {"release_id": None, "counts": {}, "source": "unversioned"}
    cov = await compute_release_coverage_async(session, int(release_id))
    return {"release_id": int(release_id), "coverage": cov}


def build_evidence_snapshot_sync(conn: Any, release_id: Optional[int]) -> dict[str, Any]:
    if not release_id:
        return {"release_id": None, "counts": {}, "source": "unversioned"}
    cov = compute_release_coverage_sync(conn, int(release_id))
    return {"release_id": int(release_id), "coverage": cov}


async def compute_release_coverage_async(session: AsyncSession, release_id: int) -> dict[str, Any]:
    from app.services.pgx_189_panel import PANEL_MEDICINES

    rel = (
        await session.execute(
            text(
                "SELECT id, release_code, clinical_validation_status, cpic_version, pharmvar_version "
                "FROM knowledge_releases WHERE id = :rid LIMIT 1"
            ),
            {"rid": release_id},
        )
    ).mappings().first()
    counts_row = (
        await session.execute(
            text(
                """
                SELECT
                    (SELECT COUNT(*) FROM knowledge_release_genes WHERE release_id = :rid) AS genes_count,
                    (SELECT COUNT(*) FROM master_alleles WHERE release_id = :rid OR release_id IS NULL) AS alleles_count,
                    (SELECT COUNT(*) FROM master_variants WHERE release_id = :rid OR release_id IS NULL) AS variants_count,
                    (SELECT COUNT(*) FROM master_pgx_rules WHERE release_id = :rid) AS pgx_rules_count,
                    (SELECT COUNT(*) FROM master_drug_interactions WHERE release_id = :rid) AS ddi_count,
                    (SELECT COUNT(*) FROM master_phenoconversion_rules WHERE release_id = :rid) AS phenoconversion_count,
                    (SELECT COUNT(*) FROM canonical_drugs WHERE release_id = :rid OR release_id IS NULL) AS canonical_drugs_count,
                    (SELECT COUNT(*) FROM drug_components) AS combination_components_count
                """
            ),
            {"rid": release_id},
        )
    ).mappings().first()
    return {
        "release": dict(rel) if rel else None,
        "panel_medicines_count": len(PANEL_MEDICINES),
        **(dict(counts_row) if counts_row else {}),
    }


def compute_release_coverage_sync(conn: Any, release_id: int) -> dict[str, Any]:
    from app.services.pgx_189_panel import PANEL_MEDICINES

    cur = conn.cursor() if hasattr(conn, "cursor") else conn
    rel = cur.execute(
        "SELECT id, release_code, clinical_validation_status, cpic_version, pharmvar_version FROM knowledge_releases WHERE id = ? LIMIT 1",
        (release_id,),
    ).fetchone()
    counts_row = cur.execute(
        """
        SELECT
            (SELECT COUNT(*) FROM knowledge_release_genes WHERE release_id = ?) AS genes_count,
            (SELECT COUNT(*) FROM master_alleles WHERE release_id = ? OR release_id IS NULL) AS alleles_count,
            (SELECT COUNT(*) FROM master_variants WHERE release_id = ? OR release_id IS NULL) AS variants_count,
            (SELECT COUNT(*) FROM master_pgx_rules WHERE release_id = ?) AS pgx_rules_count,
            (SELECT COUNT(*) FROM master_drug_interactions WHERE release_id = ?) AS ddi_count,
            (SELECT COUNT(*) FROM master_phenoconversion_rules WHERE release_id = ?) AS phenoconversion_count,
            (SELECT COUNT(*) FROM canonical_drugs WHERE release_id = ? OR release_id IS NULL) AS canonical_drugs_count,
            (SELECT COUNT(*) FROM drug_components) AS combination_components_count
        """,
        (release_id, release_id, release_id, release_id, release_id, release_id, release_id),
    ).fetchone()
    return {
        "release": dict(rel) if rel else None,
        "panel_medicines_count": len(PANEL_MEDICINES),
        **(dict(counts_row) if counts_row else {}),
    }
