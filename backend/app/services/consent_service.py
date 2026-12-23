from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

CONSENT_SCOPES = frozenset(
    {"pgx_analysis", "cds_evaluation", "external_sharing", "ai_processing", "research"}
)
CONSENT_ACTIONS = frozenset({"granted", "revoked"})


def normalize_scope(scope: str) -> str:
    clean = (scope or "").strip().lower()
    if clean not in CONSENT_SCOPES:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported consent scope '{scope}'. Allowed scopes: {', '.join(sorted(CONSENT_SCOPES))}.",
        )
    return clean


def normalize_action(action: str) -> str:
    clean = (action or "").strip().lower()
    if clean not in CONSENT_ACTIONS:
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported consent action '{action}'. Must be 'granted' or 'revoked'.",
        )
    return clean


async def record_consent_async(
    session: AsyncSession,
    *,
    organization_id: str,
    patient_id: str,
    scope: str,
    action: str,
    consent_version: str,
    actor_user_id: Optional[int],
    actor_identity: str,
    reason: Optional[str] = None,
) -> dict[str, Any]:
    clean_scope = normalize_scope(scope)
    clean_action = normalize_action(action)
    row = (
        await session.execute(
            text(
                """
                INSERT INTO patient_consents (
                    organization_id, patient_id, scope, action,
                    consent_version, actor_user_id, actor_identity, reason
                )
                VALUES (
                    :org_id, :pid, :scope, :action,
                    :ver, :actor_uid, :actor_id, :reason
                )
                RETURNING id, organization_id, patient_id, scope, action,
                          consent_version, actor_user_id, actor_identity, reason, recorded_at
                """
            ),
            {
                "org_id": organization_id,
                "pid": patient_id,
                "scope": clean_scope,
                "action": clean_action,
                "ver": consent_version or "v1.0",
                "actor_uid": actor_user_id,
                "actor_id": actor_identity,
                "reason": reason,
            },
        )
    ).mappings().first()

    if clean_scope in ("pgx_analysis", "cds_evaluation"):
        next_status = "Granted" if clean_action == "granted" else "Revoked"
        await session.execute(
            text(
                """
                UPDATE clinical_patients
                SET consent_status = :status,
                    consent_version = :ver,
                    consent_obtained_at = CASE WHEN :status = 'Granted' THEN NOW() ELSE consent_obtained_at END,
                    consent_obtained_by = CASE WHEN :status = 'Granted' THEN :actor ELSE consent_obtained_by END,
                    updated_at = NOW()
                WHERE id = :pid AND organization_id = :org_id
                """
            ),
            {
                "status": next_status,
                "ver": consent_version or "v1.0",
                "actor": actor_identity,
                "pid": patient_id,
                "org_id": organization_id,
            },
        )

    audit_action = "CONSENT_GRANTED" if clean_action == "granted" else "CONSENT_REVOKED"
    await session.execute(
        text(
            """
            INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
            VALUES (:org_id, :pid, :rid, :audit_action, :details, :actor)
            """
        ),
        {
            "org_id": organization_id,
            "pid": patient_id,
            "rid": str(row["id"]) if row else patient_id,
            "audit_action": audit_action,
            "details": f"Consent {clean_action} for scope '{clean_scope}' (version {consent_version or 'v1.0'}).",
            "actor": actor_identity,
        },
    )
    return dict(row)


def record_consent_sync(
    conn: Any,
    *,
    organization_id: str,
    patient_id: str,
    scope: str,
    action: str,
    consent_version: str,
    actor_user_id: Optional[int],
    actor_identity: str,
    reason: Optional[str] = None,
) -> dict[str, Any]:
    clean_scope = normalize_scope(scope)
    clean_action = normalize_action(action)
    cur = conn.cursor() if hasattr(conn, "cursor") else conn
    row = cur.execute(
        """
        INSERT INTO patient_consents (
            organization_id, patient_id, scope, action,
            consent_version, actor_user_id, actor_identity, reason
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id, organization_id, patient_id, scope, action,
                  consent_version, actor_user_id, actor_identity, reason, recorded_at
        """,
        (
            organization_id,
            patient_id,
            clean_scope,
            clean_action,
            consent_version or "v1.0",
            actor_user_id,
            actor_identity,
            reason,
        ),
    ).fetchone()

    if clean_scope in ("pgx_analysis", "cds_evaluation"):
        next_status = "Granted" if clean_action == "granted" else "Revoked"
        cur.execute(
            """
            UPDATE clinical_patients
            SET consent_status = ?,
                consent_version = ?,
                consent_obtained_at = CASE WHEN ? = 'Granted' THEN CURRENT_TIMESTAMP ELSE consent_obtained_at END,
                consent_obtained_by = CASE WHEN ? = 'Granted' THEN ? ELSE consent_obtained_by END,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND organization_id = ?
            """,
            (
                next_status,
                consent_version or "v1.0",
                next_status,
                next_status,
                actor_identity,
                patient_id,
                organization_id,
            ),
        )

    audit_action = "CONSENT_GRANTED" if clean_action == "granted" else "CONSENT_REVOKED"
    cur.execute(
        """
        INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            organization_id,
            patient_id,
            str(row["id"]) if row else patient_id,
            audit_action,
            f"Consent {clean_action} for scope '{clean_scope}' (version {consent_version or 'v1.0'}).",
            actor_identity,
        ),
    )
    return dict(row) if row else {}


async def require_active_consent_async(
    session: AsyncSession,
    *,
    organization_id: str,
    patient_id: str,
    scope: str,
    missing_status_code: int = 409,
) -> dict[str, Any]:
    clean_scope = normalize_scope(scope)
    row = (
        await session.execute(
            text(
                """
                SELECT id, scope, action, consent_version, recorded_at
                FROM patient_consents
                WHERE organization_id = :org_id
                  AND patient_id = :pid
                  AND scope = :scope
                ORDER BY recorded_at DESC, id DESC
                LIMIT 1
                """
            ),
            {"org_id": organization_id, "pid": patient_id, "scope": clean_scope},
        )
    ).mappings().first()
    if isinstance(row, Mapping):
        row_action = row.get("action")
        if row_action in ("granted", "revoked"):
            if row_action != "granted":
                raise HTTPException(
                    status_code=missing_status_code,
                    detail=f"Patient consent for scope '{clean_scope}' was revoked and is no longer active.",
                )
            return dict(row)

    patient = (
        await session.execute(
            text(
                "SELECT consent_status, consent_version FROM clinical_patients "
                "WHERE id = :pid AND organization_id = :org_id LIMIT 1"
            ),
            {"pid": patient_id, "org_id": organization_id},
        )
    ).mappings().first()
    if isinstance(patient, Mapping) and patient.get("consent_status") == "Granted" and clean_scope in ("pgx_analysis", "cds_evaluation", "external_sharing"):
        return {"scope": clean_scope, "action": "granted", "consent_version": patient.get("consent_version") or "legacy"}

    raise HTTPException(
        status_code=missing_status_code,
        detail=f"Explicit patient consent for scope '{clean_scope}' is required before proceeding.",
    )


def require_active_consent_sync(
    conn: Any,
    *,
    organization_id: str,
    patient_id: str,
    scope: str,
) -> dict[str, Any]:
    clean_scope = normalize_scope(scope)
    cur = conn.cursor() if hasattr(conn, "cursor") else conn
    row = cur.execute(
        """
        SELECT id, scope, action, consent_version, recorded_at
        FROM patient_consents
        WHERE organization_id = ?
          AND patient_id = ?
          AND scope = ?
        ORDER BY recorded_at DESC, id DESC
        LIMIT 1
        """,
        (organization_id, patient_id, clean_scope),
    ).fetchone()
    if isinstance(row, Mapping):
        row_action = row.get("action")
        if row_action in ("granted", "revoked"):
            if row_action != "granted":
                raise HTTPException(
                    status_code=409,
                    detail=f"Patient consent for scope '{clean_scope}' was revoked and is no longer active.",
                )
            return dict(row)

    patient = cur.execute(
        "SELECT consent_status, consent_version FROM clinical_patients WHERE id = ? AND organization_id = ? LIMIT 1",
        (patient_id, organization_id),
    ).fetchone()
    if isinstance(patient, Mapping) and patient.get("consent_status") == "Granted" and clean_scope in ("pgx_analysis", "cds_evaluation", "external_sharing"):
        return {"scope": clean_scope, "action": "granted", "consent_version": patient.get("consent_version") or "legacy"}

    raise HTTPException(
        status_code=409,
        detail=f"Explicit patient consent for scope '{clean_scope}' is required before proceeding.",
    )
