from __future__ import annotations

import datetime
import json
from typing import Any, Optional

from fastapi import HTTPException


def _row_dict(row: Any) -> dict[str, Any]:
    if row is None:
        return {}
    return {k: (v.isoformat() if isinstance(v, (datetime.datetime, datetime.date)) else v) for k, v in dict(row).items()}


def build_patient_export_bundle_sync(
    conn: Any,
    *,
    organization_id: str,
    patient_id: str,
    actor_user_id: Optional[int],
    actor_identity: str,
) -> dict[str, Any]:
    cur = conn.cursor() if hasattr(conn, "cursor") else conn
    patient = cur.execute(
        "SELECT * FROM clinical_patients WHERE id = ? AND organization_id = ? LIMIT 1",
        (patient_id, organization_id),
    ).fetchone()
    if not patient:
        raise HTTPException(status_code=404, detail="Clinical patient not found in your organization.")

    meds = cur.execute(
        "SELECT * FROM clinical_medication_list WHERE patient_id = ? AND organization_id = ? ORDER BY created_at ASC",
        (patient_id, organization_id),
    ).fetchall()
    labs = cur.execute(
        "SELECT * FROM clinical_lab_results WHERE patient_id = ? AND organization_id = ? ORDER BY created_at ASC",
        (patient_id, organization_id),
    ).fetchall()
    evals = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at ASC",
        (patient_id, organization_id),
    ).fetchall()
    consents = cur.execute(
        "SELECT * FROM patient_consents WHERE patient_id = ? AND organization_id = ? ORDER BY recorded_at ASC",
        (patient_id, organization_id),
    ).fetchall()
    reports = cur.execute(
        """
        SELECT id, report_type, title, status, version, content_sha256, release_id, signed_at, created_at
        FROM clinical_reports
        WHERE patient_id = ? AND organization_id = ?
        ORDER BY created_at ASC
        """,
        (patient_id, organization_id),
    ).fetchall()

    p_clean = _row_dict(patient)
    p_clean.pop("phi_encrypted_blob", None)

    summary = {
        "medications_count": len(meds),
        "labs_count": len(labs),
        "evaluations_count": len(evals),
        "consents_count": len(consents),
        "reports_count": len(reports),
    }

    req_row = cur.execute(
        """
        INSERT INTO patient_data_requests (
            organization_id, patient_id, request_type, status,
            requested_by_user_id, reason, result_summary, completed_at
        )
        VALUES (?, ?, 'export', 'completed', ?, 'Data subject portability export', ?::jsonb, NOW())
        RETURNING id, created_at, completed_at
        """,
        (organization_id, patient_id, actor_user_id, json.dumps(summary)),
    ).fetchone()

    cur.execute(
        """
        INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
        VALUES (?, ?, ?, 'PATIENT_DATA_EXPORTED', ?, ?)
        """,
        (
            organization_id,
            patient_id,
            str(req_row["id"]) if req_row else patient_id,
            f"Exported patient data bundle ({summary}).",
            actor_identity,
        ),
    )

    return {
        "request_id": req_row["id"] if req_row else None,
        "exported_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "patient": p_clean,
        "medications": [_row_dict(r) for r in meds],
        "lab_results": [_row_dict(r) for r in labs],
        "evaluations": [_row_dict(r) for r in evals],
        "consents": [_row_dict(r) for r in consents],
        "reports": [_row_dict(r) for r in reports],
        "summary": summary,
    }


def execute_patient_erasure_sync(
    conn: Any,
    *,
    organization_id: str,
    patient_id: str,
    actor_user_id: Optional[int],
    actor_identity: str,
    reason: Optional[str] = None,
) -> dict[str, Any]:
    cur = conn.cursor() if hasattr(conn, "cursor") else conn
    patient = cur.execute(
        "SELECT id, legal_hold, legal_hold_reason, anonymized_at FROM clinical_patients WHERE id = ? AND organization_id = ? LIMIT 1",
        (patient_id, organization_id),
    ).fetchone()
    if not patient:
        raise HTTPException(status_code=404, detail="Clinical patient not found in your organization.")

    held_report = cur.execute(
        "SELECT id, legal_hold_reason FROM clinical_reports WHERE patient_id = ? AND organization_id = ? AND legal_hold = TRUE LIMIT 1",
        (patient_id, organization_id),
    ).fetchone()

    if bool(patient.get("legal_hold")) or held_report is not None:
        hold_reason = patient.get("legal_hold_reason") or (held_report.get("legal_hold_reason") if held_report else None) or "Active legal hold"
        cur.execute(
            """
            INSERT INTO patient_data_requests (
                organization_id, patient_id, request_type, status,
                requested_by_user_id, reason, result_summary, completed_at
            )
            VALUES (?, ?, 'erasure', 'blocked_legal_hold', ?, ?, ?::jsonb, NOW())
            """,
            (
                organization_id,
                patient_id,
                actor_user_id,
                reason or "Erasure requested",
                json.dumps({"blocked": True, "hold_reason": hold_reason}),
            ),
        )
        cur.execute(
            """
            INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity, result)
            VALUES (?, ?, ?, 'PATIENT_ERASURE_BLOCKED', ?, ?, 'denied')
            """,
            (
                organization_id,
                patient_id,
                patient_id,
                f"Erasure request blocked by legal hold: {hold_reason}.",
                actor_identity,
            ),
        )
        conn.commit()
        raise HTTPException(
            status_code=409,
            detail=f"Erasure is blocked because this record is under active legal hold ({hold_reason}).",
        )

    erased_label = f"ANONYMIZED-{patient_id[-8:].upper()}"
    cur.execute(
        """
        UPDATE clinical_patients
        SET name = ?,
            phone = NULL,
            email = NULL,
            date_of_birth_date = NULL,
            emergency_contact = NULL,
            clinical_notes = '[REDACTED PER ERASURE REQUEST]',
            phi_encrypted_blob = NULL,
            status = 'Cancelled',
            erasure_requested_at = COALESCE(erasure_requested_at, NOW()),
            anonymized_at = NOW(),
            updated_at = NOW()
        WHERE id = ? AND organization_id = ?
        """,
        (erased_label, patient_id, organization_id),
    )

    summary = {"anonymized_label": erased_label, "audit_and_signed_reports_retained": True}
    req_row = cur.execute(
        """
        INSERT INTO patient_data_requests (
            organization_id, patient_id, request_type, status,
            requested_by_user_id, reason, result_summary, completed_at
        )
        VALUES (?, ?, 'erasure', 'completed', ?, ?, ?::jsonb, NOW())
        RETURNING id, completed_at
        """,
        (organization_id, patient_id, actor_user_id, reason or "Right to erasure executed", json.dumps(summary)),
    ).fetchone()

    cur.execute(
        """
        INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
        VALUES (?, ?, ?, 'PATIENT_DATA_ERASED', ?, ?)
        """,
        (
            organization_id,
            patient_id,
            str(req_row["id"]) if req_row else patient_id,
            "Anonymized patient direct identifiers; immutable audit trail and signed report hashes retained.",
            actor_identity,
        ),
    )
    return {
        "request_id": req_row["id"] if req_row else None,
        "status": "completed",
        "patient_id": patient_id,
        "anonymized_label": erased_label,
    }


def run_org_retention_sync(
    conn: Any,
    *,
    organization_id: str,
    actor_identity: str,
    retention_years: int = 7,
) -> dict[str, Any]:
    cur = conn.cursor() if hasattr(conn, "cursor") else conn
    years = max(1, int(retention_years))
    cutoff_row = cur.execute(
        """
        SELECT COUNT(*) AS expired_unheld
        FROM clinical_reports
        WHERE organization_id = ?
          AND legal_hold = FALSE
          AND status IN ('Draft', 'Superseded')
          AND created_at < NOW() - (? * INTERVAL '1 year')
        """,
        (organization_id, years),
    ).fetchone()
    expired_count = int(cutoff_row["expired_unheld"]) if cutoff_row else 0
    cur.execute(
        """
        INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity)
        VALUES (?, 'RETENTION_JOB_EXECUTED', ?, ?)
        """,
        (
            organization_id,
            f"Evaluated {years}-year retention policy: {expired_count} expired unheld draft/superseded report(s).",
            actor_identity,
        ),
    )
    conn.commit()
    return {
        "organization_id": organization_id,
        "retention_years": years,
        "expired_unheld_reports": expired_count,
    }
