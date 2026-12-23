from __future__ import annotations

import json
from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.crypto_service import compute_content_sha256, current_key_id


def build_report_provenance_payload(
    raw_payload: Optional[dict[str, Any]],
    *,
    gate_meta: dict[str, Any],
    evidence_snapshot: Optional[dict[str, Any]] = None,
) -> tuple[dict[str, Any], str, str]:
    enriched = dict(raw_payload or {})
    enriched["release_gate"] = gate_meta
    if evidence_snapshot is not None:
        enriched["evidence_snapshot"] = evidence_snapshot
    content_sha256 = compute_content_sha256(enriched)
    key_id = current_key_id()
    return enriched, content_sha256, key_id


def persist_clinical_report_sync(
    db: Any,
    *,
    report_id: str,
    report_type: str,
    title: str,
    organization_id: str,
    patient_id: Optional[str],
    patient_name: Optional[str],
    patient_mrn: Optional[str],
    status_val: str,
    version: str,
    reporting_clinician: Optional[str],
    reporting_clinician_reg: Optional[str],
    reviewing_clinician: Optional[str],
    reviewing_clinician_reg: Optional[str],
    is_demo: bool,
    gate_meta: dict[str, Any],
    payload: dict[str, Any],
    signoff_data: Optional[dict[str, Any]],
    actor_name: str,
    existing_row: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    enriched, content_sha256, key_id = build_report_provenance_payload(payload, gate_meta=gate_meta)
    payload_json = json.dumps(enriched)
    signoff_json = json.dumps(signoff_data) if signoff_data else None

    if existing_row:
        if existing_row.get("status") == "Final":
            version_id = f"{report_id}-{existing_row['version']}"
            prior_payload = (
                existing_row["payload"]
                if isinstance(existing_row["payload"], str)
                else json.dumps(existing_row["payload"] or {})
            )
            prior_signoff = (
                existing_row["signoff_data"]
                if isinstance(existing_row["signoff_data"], str)
                else (json.dumps(existing_row["signoff_data"]) if existing_row.get("signoff_data") else None)
            )
            db.execute(
                """
                INSERT INTO clinical_report_versions
                (id, organization_id, report_id, version, status, content_sha256, payload, signoff_data, change_summary, created_by)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (report_id, version) DO UPDATE SET
                    status = 'Superseded',
                    change_summary = COALESCE(EXCLUDED.change_summary, clinical_report_versions.change_summary)
                """,
                [
                    version_id,
                    organization_id,
                    report_id,
                    existing_row["version"],
                    "Superseded",
                    existing_row.get("content_sha256") or compute_content_sha256(existing_row["payload"] or {}),
                    prior_payload,
                    prior_signoff,
                    "Superseded on report revision",
                    actor_name,
                ],
            )
            try:
                v_num = float(str(existing_row["version"]).lstrip("v") or "1.0") + 1.0
                new_version = f"v{v_num:.1f}"
            except Exception:
                new_version = f"{existing_row['version']}.1"
            new_status = "Draft"
        else:
            new_version = version
            new_status = status_val

        db.execute(
            """
            UPDATE clinical_reports
            SET report_type = %s, title = %s, patient_id = %s, patient_name = %s,
                patient_mrn = %s, status = %s, version = %s, reporting_clinician = %s,
                reporting_clinician_reg = %s, reviewing_clinician = %s,
                reviewing_clinician_reg = %s, is_demo = %s, release_id = %s,
                content_sha256 = %s, encryption_key_id = %s, payload = %s,
                signoff_data = %s, updated_at = NOW()
            WHERE id = %s AND organization_id = %s
            """,
            [
                report_type,
                title,
                patient_id,
                patient_name,
                patient_mrn,
                new_status,
                new_version,
                reporting_clinician,
                reporting_clinician_reg,
                reviewing_clinician,
                reviewing_clinician_reg,
                is_demo,
                gate_meta.get("release_id"),
                content_sha256,
                key_id,
                payload_json,
                signoff_json,
                report_id,
                organization_id,
            ],
        )
    else:
        new_version = version
        new_status = status_val
        db.execute(
            """
            INSERT INTO clinical_reports (
                id, report_type, title, organization_id, patient_id, patient_name,
                patient_mrn, status, version, reporting_clinician, reporting_clinician_reg,
                reviewing_clinician, reviewing_clinician_reg, is_demo, release_id,
                content_sha256, encryption_key_id, payload, signoff_data, created_by
            ) VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
            )
            """,
            [
                report_id,
                report_type,
                title,
                organization_id,
                patient_id,
                patient_name,
                patient_mrn,
                new_status,
                new_version,
                reporting_clinician,
                reporting_clinician_reg,
                reviewing_clinician,
                reviewing_clinician_reg,
                is_demo,
                gate_meta.get("release_id"),
                content_sha256,
                key_id,
                payload_json,
                signoff_json,
                actor_name,
            ],
        )

    return {
        "report_id": report_id,
        "status": new_status,
        "version": new_version,
        "content_sha256": content_sha256,
        "encryption_key_id": key_id,
    }


async def persist_clinical_report_async(
    session: AsyncSession,
    *,
    report_id: str,
    report_type: str,
    title: str,
    organization_id: str,
    patient_id: Optional[str],
    patient_name: Optional[str],
    patient_mrn: Optional[str],
    status_val: str,
    version: str,
    reporting_clinician: Optional[str],
    reporting_clinician_reg: Optional[str],
    reviewing_clinician: Optional[str],
    reviewing_clinician_reg: Optional[str],
    is_demo: bool,
    gate_meta: dict[str, Any],
    payload: dict[str, Any],
    signoff_data: Optional[dict[str, Any]],
    actor_name: str,
    existing_row: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    enriched, content_sha256, key_id = build_report_provenance_payload(payload, gate_meta=gate_meta)
    payload_json = json.dumps(enriched)
    signoff_json = json.dumps(signoff_data) if signoff_data else None

    if existing_row:
        if existing_row.get("status") == "Final":
            version_id = f"{report_id}-{existing_row['version']}"
            prior_payload = (
                existing_row["payload"]
                if isinstance(existing_row["payload"], str)
                else json.dumps(existing_row["payload"] or {})
            )
            prior_signoff = (
                existing_row["signoff_data"]
                if isinstance(existing_row["signoff_data"], str)
                else (json.dumps(existing_row["signoff_data"]) if existing_row.get("signoff_data") else None)
            )
            await session.execute(
                text(
                    """
                    INSERT INTO clinical_report_versions
                    (id, organization_id, report_id, version, status, content_sha256, payload, signoff_data, change_summary, created_by)
                    VALUES (:vid, :oid, :rid, :ver, :st, :sha, :payload, :signoff, :summary, :actor)
                    ON CONFLICT (report_id, version) DO UPDATE SET
                        status = 'Superseded',
                        change_summary = COALESCE(EXCLUDED.change_summary, clinical_report_versions.change_summary)
                    """
                ),
                {
                    "vid": version_id,
                    "oid": organization_id,
                    "rid": report_id,
                    "ver": existing_row["version"],
                    "st": "Superseded",
                    "sha": existing_row.get("content_sha256") or compute_content_sha256(existing_row["payload"] or {}),
                    "payload": prior_payload,
                    "signoff": prior_signoff,
                    "summary": "Superseded on report revision",
                    "actor": actor_name,
                },
            )
            try:
                v_num = float(str(existing_row["version"]).lstrip("v") or "1.0") + 1.0
                new_version = f"v{v_num:.1f}"
            except Exception:
                new_version = f"{existing_row['version']}.1"
            new_status = "Draft"
        else:
            new_version = version
            new_status = status_val

        await session.execute(
            text(
                """
                UPDATE clinical_reports
                SET report_type = :report_type, title = :title, patient_id = :patient_id, patient_name = :patient_name,
                    patient_mrn = :patient_mrn, status = :status, version = :version, reporting_clinician = :reporting_clinician,
                    reporting_clinician_reg = :reporting_clinician_reg, reviewing_clinician = :reviewing_clinician,
                    reviewing_clinician_reg = :reviewing_clinician_reg, is_demo = :is_demo, release_id = :release_id,
                    content_sha256 = :content_sha256, encryption_key_id = :encryption_key_id, payload = :payload,
                    signoff_data = :signoff_data, updated_at = CURRENT_TIMESTAMP
                WHERE id = :report_id AND organization_id = :organization_id
                """
            ),
            {
                "report_type": report_type,
                "title": title,
                "patient_id": patient_id,
                "patient_name": patient_name,
                "patient_mrn": patient_mrn,
                "status": new_status,
                "version": new_version,
                "reporting_clinician": reporting_clinician,
                "reporting_clinician_reg": reporting_clinician_reg,
                "reviewing_clinician": reviewing_clinician,
                "reviewing_clinician_reg": reviewing_clinician_reg,
                "is_demo": is_demo,
                "release_id": gate_meta.get("release_id"),
                "content_sha256": content_sha256,
                "encryption_key_id": key_id,
                "payload": payload_json,
                "signoff_data": signoff_json,
                "report_id": report_id,
                "organization_id": organization_id,
            },
        )
    else:
        new_version = version
        new_status = status_val
        await session.execute(
            text(
                """
                INSERT INTO clinical_reports (
                    id, report_type, title, organization_id, patient_id, patient_name,
                    patient_mrn, status, version, reporting_clinician, reporting_clinician_reg,
                    reviewing_clinician, reviewing_clinician_reg, is_demo, release_id,
                    content_sha256, encryption_key_id, payload, signoff_data, created_by
                ) VALUES (
                    :report_id, :report_type, :title, :organization_id, :patient_id, :patient_name,
                    :patient_mrn, :status, :version, :reporting_clinician, :reporting_clinician_reg,
                    :reviewing_clinician, :reviewing_clinician_reg, :is_demo, :release_id,
                    :content_sha256, :encryption_key_id, :payload, :signoff_data, :created_by
                )
                """
            ),
            {
                "report_id": report_id,
                "report_type": report_type,
                "title": title,
                "organization_id": organization_id,
                "patient_id": patient_id,
                "patient_name": patient_name,
                "patient_mrn": patient_mrn,
                "status": new_status,
                "version": new_version,
                "reporting_clinician": reporting_clinician,
                "reporting_clinician_reg": reporting_clinician_reg,
                "reviewing_clinician": reviewing_clinician,
                "reviewing_clinician_reg": reviewing_clinician_reg,
                "is_demo": is_demo,
                "release_id": gate_meta.get("release_id"),
                "content_sha256": content_sha256,
                "encryption_key_id": key_id,
                "payload": payload_json,
                "signoff_data": signoff_json,
                "created_by": actor_name,
            },
        )

    return {
        "report_id": report_id,
        "status": new_status,
        "version": new_version,
        "content_sha256": content_sha256,
        "encryption_key_id": key_id,
    }
