import json
import secrets
import uuid
import hashlib
import logging
import datetime
from typing import Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.schemas import ReportRevisePayload
from app.security import require_module, verify_password, verify_totp_code
from app.services.consent_service import require_active_consent_async
from app.services.crypto_service import compute_content_sha256
from app.services.pdf_service import render_clinical_report_pdf
from app.services.pgx_ai_fallback_service import (
    assert_ai_review_gate_passed,
    record_ai_item_decision_sync,
)
from app.services.release_gate import assert_release_usable, get_active_release_async
from app.services.report_service import persist_clinical_report_async

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/reports",
    tags=["shared-reports"],
)
public_report_router = APIRouter(
    prefix="/api/public",
    tags=["public-reports"],
)

settings = get_settings()

_PUBLIC_VERIFY_ERROR = "Verification token is invalid, expired, or has been revoked."


def _parse_json_col(val: Any) -> Any:
    if isinstance(val, str):
        try:
            return json.loads(val)
        except Exception:
            return val
    return val


class ReportCreatePayload(BaseModel):
    id: Optional[str] = None
    report_type: str
    title: str
    patient_id: Optional[str] = None
    patient_name: Optional[str] = None
    patient_mrn: Optional[str] = None
    status: str = "Draft"
    version: str = "v1.0"
    reporting_clinician: Optional[str] = None
    reporting_clinician_reg: Optional[str] = None
    reviewing_clinician: Optional[str] = None
    reviewing_clinician_reg: Optional[str] = None
    is_demo: bool = False
    payload: Dict[str, Any]
    signoff_data: Optional[Dict[str, Any]] = None


class ReportSignoffPayload(BaseModel):
    approver_name: Optional[str] = None
    license_number: Optional[str] = None
    role: str = "Reviewing Clinician"
    notes: Optional[str] = None
    password: Optional[str] = None
    mfa_code: Optional[str] = None
    signature_meaning: str = "Clinical Review and Final Sign-Off"


class ReportSharePayload(BaseModel):
    recipient_email: str
    recipient_name: Optional[str] = None
    expiration_days: int = 7


class ReportRejectPayload(BaseModel):
    reason: str
    affected_items: Optional[list[str]] = None
    requested_changes: Optional[str] = None


@router.get("")
async def list_reports(
    report_type: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    search: Optional[str] = None,
    patient_id: Optional[str] = None,
    current_user: dict = Depends(require_module("consult_note", "clinical_cds", "gene_to_drug", "signoff")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    clauses = [
        "organization_id = :org_id",
        "COALESCE(is_demo, FALSE) = FALSE",
        "EXISTS (SELECT 1 FROM organizations o WHERE o.id = clinical_reports.organization_id AND COALESCE(o.is_demo, FALSE) = FALSE)",
        "(patient_id IS NULL OR NOT EXISTS (SELECT 1 FROM clinical_patients p WHERE p.id = clinical_reports.patient_id AND COALESCE(p.is_demo, FALSE) = TRUE))",
    ]
    params: Dict[str, Any] = {"org_id": org_id}

    if report_type and report_type != "all":
        clauses.append("report_type = :report_type")
        params["report_type"] = report_type

    if status_filter and status_filter != "all":
        clauses.append("status = :status_filter")
        params["status_filter"] = status_filter

    if patient_id:
        clauses.append("(patient_id = :pid OR patient_mrn = :pid)")
        params["pid"] = patient_id

    if search:
        params["search"] = f"%{search.lower()}%"
        clauses.append(
            "("
            "LOWER(id) LIKE :search OR "
            "LOWER(title) LIKE :search OR "
            "LOWER(COALESCE(patient_name, '')) LIKE :search OR "
            "LOWER(COALESCE(patient_mrn, '')) LIKE :search OR "
            "LOWER(COALESCE(reporting_clinician, '')) LIKE :search"
            ")"
        )

    where_sql = " AND ".join(clauses)
    rows = (
        await session.execute(
            text(
                f"""
                SELECT id, report_type, title, organization_id, patient_id, patient_name,
                       patient_mrn, status, version, reporting_clinician, reviewing_clinician,
                       verification_hash, is_demo, payload, signoff_data, created_by,
                       created_at, updated_at
                FROM clinical_reports
                WHERE {where_sql}
                ORDER BY updated_at DESC
                """
            ),
            params,
        )
    ).mappings().all()

    results = []
    for r in rows:
        results.append({
            "id": r["id"],
            "report_type": r["report_type"],
            "title": r["title"],
            "organization_id": r["organization_id"],
            "patient_id": r["patient_id"],
            "patient_name": r["patient_name"],
            "patient_mrn": r["patient_mrn"],
            "status": r["status"],
            "version": r["version"],
            "reporting_clinician": r["reporting_clinician"],
            "reviewing_clinician": r["reviewing_clinician"],
            "verification_hash": r["verification_hash"],
            "is_demo": bool(r["is_demo"]),
            "payload": _parse_json_col(r["payload"]),
            "signoff_data": _parse_json_col(r["signoff_data"]),
            "created_by": r["created_by"],
            "created_at": str(r["created_at"]) if r["created_at"] else None,
            "updated_at": str(r["updated_at"]) if r["updated_at"] else None,
        })
    return {"success": True, "count": len(results), "reports": results}


@router.get("/{report_id}")
async def get_report_detail(
    report_id: str,
    current_user: dict = Depends(require_module("consult_note", "clinical_cds", "gene_to_drug", "signoff")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    r = (
        await session.execute(
            text(
                """
                SELECT id, report_type, title, organization_id, patient_id, patient_name,
                       patient_mrn, status, version, reporting_clinician, reporting_clinician_reg,
                       reviewing_clinician, reviewing_clinician_reg, verification_hash, content_sha256,
                       signed_at, signed_by_user_id, signature_meaning, auth_method, encryption_key_id,
                       is_demo, payload, signoff_data, created_by, created_at, updated_at
                FROM clinical_reports
                WHERE id = :report_id AND organization_id = :org_id AND COALESCE(is_demo, FALSE) = FALSE
                """
            ),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().first()
    if not r:
        raise HTTPException(status_code=404, detail="Clinical report not found.")

    v_rows = (
        await session.execute(
            text(
                """
                SELECT id, version, status, change_summary, created_by, created_at
                FROM clinical_report_versions
                WHERE report_id = :report_id AND organization_id = :org_id
                ORDER BY created_at DESC
                """
            ),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().all()
    versions = [dict(v) for v in v_rows]

    s_rows = (
        await session.execute(
            text(
                """
                SELECT id, recipient_email, recipient_name, expires_at, revoked, access_count, last_accessed_at, created_at
                FROM clinical_report_shares
                WHERE report_id = :report_id AND organization_id = :org_id AND revoked = FALSE AND expires_at > CURRENT_TIMESTAMP
                ORDER BY created_at DESC
                """
            ),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().all()
    shares = [dict(s) for s in s_rows]

    report_obj = {
        "id": r["id"],
        "report_type": r["report_type"],
        "title": r["title"],
        "organization_id": r["organization_id"],
        "patient_id": r["patient_id"],
        "patient_name": r["patient_name"],
        "patient_mrn": r["patient_mrn"],
        "status": r["status"],
        "version": r["version"],
        "reporting_clinician": r["reporting_clinician"],
        "reporting_clinician_reg": r["reporting_clinician_reg"],
        "reviewing_clinician": r["reviewing_clinician"],
        "reviewing_clinician_reg": r["reviewing_clinician_reg"],
        "verification_hash": r["verification_hash"],
        "content_sha256": r.get("content_sha256"),
        "signed_at": str(r["signed_at"]) if r.get("signed_at") else None,
        "signed_by_user_id": r.get("signed_by_user_id"),
        "signature_meaning": r.get("signature_meaning"),
        "auth_method": r.get("auth_method"),
        "encryption_key_id": r.get("encryption_key_id"),
        "is_demo": bool(r["is_demo"]),
        "payload": _parse_json_col(r["payload"]),
        "signoff_data": _parse_json_col(r["signoff_data"]),
        "created_by": r["created_by"],
        "created_at": str(r["created_at"]) if r["created_at"] else None,
        "updated_at": str(r["updated_at"]) if r["updated_at"] else None,
        "versions": versions,
        "shares": shares,
    }
    return {"success": True, "report": report_obj}


@router.post("")
async def save_report(
    body: ReportCreatePayload,
    current_user: dict = Depends(require_module("consult_note", "clinical_cds", "gene_to_drug", "signoff")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    user_name = current_user.get("name", "Clinician")
    rep_id = body.id or f"TCT-PGX-{datetime.datetime.now().year}-{str(uuid.uuid4())[:8].upper()}"

    active_release = await get_active_release_async(session)
    if str(body.status or "").strip().lower() == "final":
        assert_release_usable("report_signoff", active_release, require_validated=True)
        assert_ai_review_gate_passed(body.payload if isinstance(body.payload, dict) else {})
    gate_meta = assert_release_usable("report_save", active_release)

    existing = (
        await session.execute(
            text(
                "SELECT id, organization_id, status, version, payload, signoff_data, content_sha256 "
                "FROM clinical_reports WHERE id = :report_id"
            ),
            {"report_id": rep_id},
        )
    ).mappings().first()
    if existing and existing["organization_id"] != org_id:
        raise HTTPException(status_code=404, detail="Clinical report not found.")

    persisted = await persist_clinical_report_async(
        session,
        report_id=rep_id,
        report_type=body.report_type,
        title=body.title,
        organization_id=org_id,
        patient_id=body.patient_id,
        patient_name=body.patient_name,
        patient_mrn=body.patient_mrn,
        status_val=body.status,
        version=body.version,
        reporting_clinician=body.reporting_clinician,
        reporting_clinician_reg=body.reporting_clinician_reg,
        reviewing_clinician=body.reviewing_clinician,
        reviewing_clinician_reg=body.reviewing_clinician_reg,
        is_demo=body.is_demo,
        gate_meta=gate_meta,
        payload=body.payload,
        signoff_data=body.signoff_data,
        actor_name=user_name,
        existing_row=dict(existing) if existing else None,
    )
    new_status = persisted["status"]
    content_sha256 = persisted["content_sha256"]

    await session.execute(
        text(
            """
            INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
            VALUES (:org_id, :pid, :rid, :action, :details, :actor)
            """
        ),
        {
            "org_id": org_id,
            "pid": body.patient_id or None,
            "rid": rep_id,
            "action": "REPORT_SAVE",
            "details": f"Report {rep_id} ({body.title}) saved as {new_status}",
            "actor": user_name,
        },
    )
    await session.commit()

    return {
        "success": True,
        "id": rep_id,
        "content_sha256": content_sha256,
        "message": f"Report {rep_id} saved successfully.",
    }


@router.post("/{report_id}/sign")
async def sign_report(
    report_id: str,
    body: ReportSignoffPayload,
    current_user: dict = Depends(require_module("signoff")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    signer_uid = int(current_user["sub"])

    r = (
        await session.execute(
            text(
                "SELECT id, title, version, patient_id, is_demo, payload, report_type, "
                "release_id, source_input_encrypted, report_payload_encrypted "
                "FROM clinical_reports WHERE id = :report_id AND organization_id = :org_id"
            ),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().first()
    if not r:
        raise HTTPException(status_code=404, detail="Report not found.")
    if r.get("is_demo"):
        raise HTTPException(
            status_code=400,
            detail="Demo reports cannot be digitally signed as clinical records.",
        )

    active_release = await get_active_release_async(session)
    assert_release_usable("report_signoff", active_release, require_validated=True)

    user_row = (
        await session.execute(
            text(
                "SELECT id, name, password_hash, mfa_enabled, mfa_secret, license_number, license_verified "
                "FROM users WHERE id = :uid AND organization_id = :org_id LIMIT 1"
            ),
            {"uid": signer_uid, "org_id": org_id},
        )
    ).mappings().first()
    if not user_row:
        raise HTTPException(status_code=403, detail="Authenticated clinician account not found.")

    auth_method = "password_reauth"
    if user_row.get("mfa_enabled"):
        if not body.mfa_code or not verify_totp_code(user_row.get("mfa_secret") or "", body.mfa_code):
            raise HTTPException(status_code=403, detail="Valid TOTP MFA verification code is required for report sign-off.")
        auth_method = "totp_mfa"
    else:
        if not body.password or not verify_password(body.password, user_row.get("password_hash")):
            raise HTTPException(status_code=403, detail="Password or MFA re-authentication is required for report sign-off.")

    signer_name = (user_row.get("name") or "").strip() or (body.approver_name or "").strip()
    signer_license = (user_row.get("license_number") or "").strip() or (body.license_number or "").strip()
    if not signer_name or not signer_license:
        raise HTTPException(
            status_code=400,
            detail="Verified clinician name and Medical Registration / License number are required for digital sign-off.",
        )

    raw_payload = r.get("payload")
    payload_dict = json.loads(raw_payload) if isinstance(raw_payload, str) else (raw_payload or {})
    if str(r.get("report_type") or "").lower().startswith("pgx"):
        from app.services.universal_parser import unverified_counted_alleles_from_payload

        _unverified_rsids = unverified_counted_alleles_from_payload(payload_dict)
        if _unverified_rsids:
            raise HTTPException(
                status_code=409,
                detail=(
                    "PGx report sign-off blocked: counted allele unverified for "
                    f"{len(_unverified_rsids)} rsID(s) ({', '.join(_unverified_rsids[:10])}"
                    f"{'…' if len(_unverified_rsids) > 10 else ''}). "
                    "Re-upload with a nucleotide-letters companion file to verify dosage encoding."
                ),
            )
        if not r.get("source_input_encrypted") or not r.get("report_payload_encrypted"):
            raise HTTPException(
                status_code=409,
                detail="PGx report sign-off requires a report saved with its encrypted source file and derived analysis.",
            )
        release_id = r.get("release_id")
        if not release_id:
            raise HTTPException(
                status_code=409,
                detail="PGx reports cannot be signed until they are linked to an active, clinically validated knowledge release.",
            )
        release = (
            await session.execute(
                text(
                    "SELECT id, clinical_validation_status FROM knowledge_releases "
                    "WHERE id = :rid AND is_active = TRUE"
                ),
                {"rid": release_id},
            )
        ).mappings().first()
        provenance = payload_dict.get("knowledge_provenance") or {}
        analysis_payload = payload_dict.get("analysis") or {}
        if not provenance:
            provenance = analysis_payload.get("knowledge_provenance") or {}
        release_status = str(release.get("clinical_validation_status") or "").lower() if release else ""
        provenance_status = str(provenance.get("clinical_validation_status") or "").lower()
        provenance_release_id = provenance.get("release_id")
        if (
            not release
            or release_status != "validated"
            or provenance_status != "validated"
            or str(provenance_release_id) != str(release_id)
        ):
            raise HTTPException(
                status_code=409,
                detail="Finalize disabled: knowledge release not clinically validated (active release must be validated before signing).",
            )

    validation_errors = payload_dict.get("validation_errors") or []
    validation_error_count = payload_dict.get("validation_error_count", 0)
    if (isinstance(validation_errors, list) and len(validation_errors) > 0) or validation_error_count:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot sign off report with {validation_error_count} unresolved validation error(s)."
                if validation_error_count
                else f"Cannot sign off report with unresolved validation errors: {'; '.join(map(str, validation_errors))}"
            ),
        )
    assert_ai_review_gate_passed(payload_dict)
    canonical_payload = json.dumps(payload_dict, sort_keys=True, separators=(",", ":"))
    content_sha256 = hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()
    signed_now = datetime.datetime.now(datetime.timezone.utc)
    timestamp_iso = signed_now.isoformat()
    raw_hash = hashlib.sha256(
        f"{report_id}:{r['version']}:{content_sha256}:{signer_uid}:{signer_license}:{timestamp_iso}".encode("utf-8")
    ).hexdigest()
    token = f"TCT-VERIFY-{raw_hash[:16].upper()}"

    timestamp_str = signed_now.strftime("%d %B %Y, %H:%M UTC")
    signoff_data = {
        "approver_name": signer_name,
        "signed_by_user_id": signer_uid,
        "license_number": signer_license,
        "license_verified": bool(user_row.get("license_verified")),
        "role": body.role,
        "auth_method": auth_method,
        "signature_meaning": body.signature_meaning,
        "content_sha256": content_sha256,
        "timestamp": timestamp_str,
        "verification_hash": token,
        "verification_url": f"/verify/{token}",
        "notes": body.notes,
    }
    signoff_json = json.dumps(signoff_data)

    await session.execute(
        text(
            """
            UPDATE clinical_reports
            SET status = 'Final', reviewing_clinician = :rev_name, reviewing_clinician_reg = :rev_reg,
                signed_by_user_id = :signer_uid, signed_at = :signed_now, auth_method = :auth_method,
                signature_meaning = :sig_meaning, content_sha256 = :content_sha256,
                verification_hash = :token, signoff_data = :signoff_data, updated_at = CURRENT_TIMESTAMP
            WHERE id = :report_id AND organization_id = :org_id
            """
        ),
        {
            "rev_name": signer_name,
            "rev_reg": signer_license,
            "signer_uid": signer_uid,
            "signed_now": signed_now,
            "auth_method": auth_method,
            "sig_meaning": body.signature_meaning,
            "content_sha256": content_sha256,
            "token": token,
            "signoff_data": signoff_json,
            "report_id": report_id,
            "org_id": org_id,
        },
    )

    version_id = f"{report_id}-{r['version']}-FINAL"
    await session.execute(
        text(
            """
            INSERT INTO clinical_report_versions
                (id, organization_id, report_id, version, status, content_sha256, payload, signoff_data, change_summary, created_by)
            SELECT :vid, organization_id, id, version, 'Final', content_sha256, payload, :signoff_data,
                   'Approved and digitally signed', :signer_name
            FROM clinical_reports WHERE id = :report_id AND organization_id = :org_id
            ON CONFLICT (id) DO UPDATE SET signoff_data = EXCLUDED.signoff_data, content_sha256 = EXCLUDED.content_sha256
            """
        ),
        {
            "vid": version_id,
            "signoff_data": signoff_json,
            "signer_name": signer_name,
            "report_id": report_id,
            "org_id": org_id,
        },
    )

    await session.execute(
        text(
            """
            INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
            VALUES (:org_id, :pid, :rid, :action, :details, :actor)
            """
        ),
        {
            "org_id": org_id,
            "pid": r["patient_id"] or None,
            "rid": report_id,
            "action": "REPORT_SIGNOFF",
            "details": f"Report {report_id} signed by uid={signer_uid} ({signer_name}, {signer_license}) via {auth_method}. sha256={content_sha256}",
            "actor": str(signer_uid),
        },
    )
    await session.commit()

    return {
        "success": True,
        "status": "Final",
        "content_sha256": content_sha256,
        "signed_by_user_id": signer_uid,
        "auth_method": auth_method,
        "verification_hash": token,
        "verification_url": f"/verify/{token}",
        "signoff_data": signoff_data,
        "message": f"Report {report_id} successfully signed and locked as Final.",
    }


@router.post("/{report_id}/revise")
async def revise_report(
    report_id: str,
    body: ReportRevisePayload,
    current_user: dict = Depends(require_module("signoff", "consult_note", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    actor = current_user.get("name") or str(current_user.get("sub") or "Clinician")
    r = (
        await session.execute(
            text("SELECT * FROM clinical_reports WHERE id = :report_id AND organization_id = :org_id"),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().first()
    if not r:
        raise HTTPException(status_code=404, detail="Report not found.")
    if r["status"] != "Final":
        raise HTTPException(status_code=409, detail="Only Final signed reports require formal revision versioning.")

    old_version = str(r["version"] or "v1.0")
    version_id = f"{report_id}-{old_version}-{uuid.uuid4().hex[:6]}"
    prior_payload = r["payload"] if isinstance(r["payload"], str) else json.dumps(r["payload"] or {})
    prior_signoff = r["signoff_data"] if isinstance(r["signoff_data"], str) else (json.dumps(r["signoff_data"]) if r.get("signoff_data") else None)
    prior_hash = r.get("content_sha256") or compute_content_sha256(_parse_json_col(r["payload"]) or {})

    await session.execute(
        text(
            """
            INSERT INTO clinical_report_versions
                (id, organization_id, report_id, version, status, content_sha256, payload, signoff_data, change_summary, created_by)
            VALUES (:vid, :oid, :rid, :ver, 'Superseded', :sha, :payload, :signoff, :summary, :actor)
            ON CONFLICT (report_id, version) DO UPDATE SET
                status = 'Superseded',
                change_summary = COALESCE(EXCLUDED.change_summary, clinical_report_versions.change_summary)
            """
        ),
        {
            "vid": version_id,
            "oid": org_id,
            "rid": report_id,
            "ver": old_version,
            "sha": prior_hash,
            "payload": prior_payload,
            "signoff": prior_signoff,
            "summary": body.change_summary,
            "actor": actor,
        },
    )

    try:
        major_minor = float(old_version.lstrip("v"))
        next_version = f"v{major_minor + 1.0:.1f}"
    except Exception:
        next_version = f"{old_version}.1"

    next_payload = body.payload if body.payload is not None else (json.loads(prior_payload) if isinstance(prior_payload, str) else prior_payload)
    next_hash = compute_content_sha256(next_payload)
    next_title = (body.title or r["title"]).strip()

    await session.execute(
        text(
            """
            UPDATE clinical_reports
            SET status = 'Draft',
                version = :next_ver,
                title = :next_title,
                payload = :next_payload,
                content_sha256 = :next_hash,
                verification_hash = NULL,
                signed_at = NULL,
                signed_by_user_id = NULL,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = :report_id AND organization_id = :org_id
            """
        ),
        {
            "next_ver": next_version,
            "next_title": next_title,
            "next_payload": json.dumps(next_payload),
            "next_hash": next_hash,
            "report_id": report_id,
            "org_id": org_id,
        },
    )
    await session.execute(
        text(
            """
            INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
            VALUES (:oid, :pid, :rid, 'REPORT_REVISED', :details, :actor)
            """
        ),
        {
            "oid": org_id,
            "pid": r.get("patient_id"),
            "rid": report_id,
            "details": f"Revised Final {old_version} -> Draft {next_version}: {body.change_summary}",
            "actor": str(current_user.get("sub", "")),
        },
    )
    await session.commit()
    return {"success": True, "id": report_id, "previous_version": old_version, "version": next_version, "status": "Draft", "archived_version_id": version_id}


@router.post("/{report_id}/reject")
async def reject_and_remove_draft_report(
    report_id: str,
    body: ReportRejectPayload,
    current_user: dict = Depends(require_module("signoff")),
    session: AsyncSession = Depends(get_db),
):
    """Pharmacologist rejects an unsigned Draft report with feedback and removes it.

    Signed Final reports are immutable and cannot be removed (use /revise).
    An immutable audit log entry captures the rejection reason and requested updates
    so the issue can be fixed before generating a new report.
    """
    reason = (body.reason or "").strip()
    if len(reason) < 5:
        raise HTTPException(
            status_code=400,
            detail="Please provide a rejection reason describing what is wrong (at least 5 characters).",
        )
    org_id = current_user["organization_id"]
    actor_id = str(current_user.get("sub") or "")
    actor_name = current_user.get("name") or actor_id or "Pharmacologist"

    r = (
        await session.execute(
            text(
                "SELECT id, organization_id, patient_id, status, version, content_sha256, title "
                "FROM clinical_reports WHERE id = :report_id AND organization_id = :org_id"
            ),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().first()
    if not r:
        raise HTTPException(status_code=404, detail="Report not found.")
    if r["status"] != "Draft":
        raise HTTPException(
            status_code=409,
            detail="Only unsigned Draft reports can be rejected and removed. Final signed reports are immutable.",
        )

    feedback = {
        "report_id": report_id,
        "title": r.get("title"),
        "version": r.get("version"),
        "content_sha256": r.get("content_sha256"),
        "rejected_by": actor_name,
        "rejected_by_user_id": actor_id or None,
        "reason": reason,
        "affected_items": [str(x).strip() for x in (body.affected_items or []) if str(x).strip()],
        "requested_changes": (body.requested_changes or "").strip() or None,
    }
    await session.execute(
        text(
            """
            INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
            VALUES (:oid, :pid, :rid, 'REPORT_REJECTED_AND_REMOVED', :details, :actor)
            """
        ),
        {
            "oid": org_id,
            "pid": r.get("patient_id"),
            "rid": report_id,
            "details": json.dumps(feedback),
            "actor": actor_id or actor_name,
        },
    )
    await session.execute(
        text("DELETE FROM clinical_reports WHERE id = :report_id AND organization_id = :org_id AND status = 'Draft'"),
        {"report_id": report_id, "org_id": org_id},
    )
    await session.commit()
    return {
        "success": True,
        "removed_report_id": report_id,
        "status": "rejected_and_removed",
        "feedback": feedback,
    }


@router.get("/{report_id}/pdf")
async def download_server_report_pdf(
    report_id: str,
    current_user: dict = Depends(require_module("consult_note", "clinical_cds", "gene_to_drug", "signoff")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    r = (
        await session.execute(
            text("SELECT * FROM clinical_reports WHERE id = :report_id AND organization_id = :org_id"),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().first()
    if not r:
        raise HTTPException(status_code=404, detail="Report not found.")
    gate_meta = assert_release_usable("report_pdf_export", await get_active_release_async(session), require_validated=False)
    row_dict = dict(r)
    row_dict["payload"] = _parse_json_col(row_dict.get("payload"))
    row_dict["signoff_data"] = _parse_json_col(row_dict.get("signoff_data"))
    pdf_bytes = render_clinical_report_pdf(
        row_dict,
        is_provisional=bool(gate_meta["provisional"]),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{report_id}.pdf"',
            "X-Report-Content-SHA256": str(r.get("content_sha256") or ""),
        },
    )


def _require_trace_role(current_user: dict) -> None:
    role = str(current_user.get("role") or "").strip().lower()
    if role not in ("admin", "clinician"):
        raise HTTPException(status_code=403, detail="Source trace is available to admin and clinician users only.")


async def _load_stored_trace(session: AsyncSession, report_id: str, org_id: str) -> dict:
    r = (
        await session.execute(
            text("SELECT payload FROM clinical_reports WHERE id = :report_id AND organization_id = :org_id AND COALESCE(is_demo, FALSE) = FALSE"),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().first()
    if not r:
        raise HTTPException(status_code=404, detail="Clinical report not found.")
    payload = _parse_json_col(r.get("payload")) or {}
    trace = payload.get("source_trace")
    if not trace:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "SOURCE_TRACE_NOT_GENERATED",
                "message": "This report was generated before source traces were stored; no trace is available.",
                "action": "Regenerate the report from the original source file to create a trace.",
            },
        )
    return trace


@router.get("/{report_id}/source-trace")
async def get_report_source_trace(
    report_id: str,
    current_user: dict = Depends(require_module("consult_note", "clinical_cds", "gene_to_drug", "signoff")),
    session: AsyncSession = Depends(get_db),
):
    _require_trace_role(current_user)
    trace = await _load_stored_trace(session, report_id, current_user["organization_id"])
    return {"success": True, "report_id": report_id, "source_trace": trace}


@router.get("/{report_id}/source-trace.xlsx")
async def download_report_source_trace_xlsx(
    report_id: str,
    current_user: dict = Depends(require_module("consult_note", "clinical_cds", "gene_to_drug", "signoff")),
    session: AsyncSession = Depends(get_db),
):
    _require_trace_role(current_user)
    trace = await _load_stored_trace(session, report_id, current_user["organization_id"])
    from app.services.pgx_source_trace_files import build_source_trace_xlsx

    data = build_source_trace_xlsx(report_id, trace)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="Source trace {report_id}.xlsx"'},
    )


@router.get("/{report_id}/source-trace.pdf")
async def download_report_source_trace_pdf(
    report_id: str,
    current_user: dict = Depends(require_module("consult_note", "clinical_cds", "gene_to_drug", "signoff")),
    session: AsyncSession = Depends(get_db),
):
    _require_trace_role(current_user)
    trace = await _load_stored_trace(session, report_id, current_user["organization_id"])
    from app.services.pgx_source_trace_files import build_source_trace_pdf

    data = build_source_trace_pdf(report_id, trace)
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Source trace {report_id}.pdf"'},
    )


@router.post("/{report_id}/share")
async def create_share_link(
    report_id: str,
    body: ReportSharePayload,
    current_user: dict = Depends(require_module("consult_note", "signoff", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    user_name = current_user.get("name", "Clinician")
    rep_row = (
        await session.execute(
            text(
                "SELECT id, status, is_demo, patient_id FROM clinical_reports "
                "WHERE id = :report_id AND organization_id = :org_id"
            ),
            {"report_id": report_id, "org_id": org_id},
        )
    ).mappings().first()
    if not rep_row:
        raise HTTPException(status_code=404, detail="Report not found.")
    if rep_row.get("is_demo"):
        raise HTTPException(status_code=403, detail="Demo reports cannot be publicly shared.")
    if rep_row.get("status") != "Final":
        raise HTTPException(status_code=409, detail="Only Final signed reports can be shared externally.")
    if rep_row.get("patient_id"):
        await require_active_consent_async(
            session,
            organization_id=org_id,
            patient_id=rep_row["patient_id"],
            scope="external_sharing",
        )

    share_id = f"SHR-{uuid.uuid4().hex[:16].upper()}"
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    expires_at = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(
        days=max(1, min(body.expiration_days, 365))
    )

    await session.execute(
        text(
            """
            INSERT INTO clinical_report_shares
                (id, organization_id, report_id, token_hash, recipient_email, recipient_name, expires_at, created_by)
            VALUES (:sid, :oid, :rid, :thash, :email, :name, :exp, :actor)
            """
        ),
        {
            "sid": share_id,
            "oid": org_id,
            "rid": report_id,
            "thash": token_hash,
            "email": body.recipient_email,
            "name": body.recipient_name,
            "exp": expires_at,
            "actor": user_name,
        },
    )

    await session.execute(
        text(
            """
            INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
            VALUES (:oid, :pid, :rid, :action, :details, :actor)
            """
        ),
        {
            "oid": org_id,
            "pid": rep_row["patient_id"] or None,
            "rid": report_id,
            "action": "REPORT_SHARE",
            "details": f"Report {report_id} shared (share_id={share_id}) with {body.recipient_email} (Expires: {expires_at.isoformat()})",
            "actor": user_name,
        },
    )
    await session.commit()

    return {
        "success": True,
        "share_id": share_id,
        "share_token": raw_token,
        "share_url": f"/verify/{raw_token}",
        "expires_at": expires_at.isoformat(),
    }


@router.delete("/shares/{share_id}")
async def revoke_share(
    share_id: str,
    current_user: dict = Depends(require_module("consult_note", "signoff", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    user_name = current_user.get("name", "Clinician")

    existing = (
        await session.execute(
            text(
                """
                SELECT s.id AS share_id, s.report_id, r.organization_id, r.patient_id
                FROM clinical_report_shares s
                JOIN clinical_reports r ON r.id = s.report_id
                WHERE s.id = :sid
                  AND s.organization_id = :org_id
                  AND r.organization_id = :org_id
                LIMIT 1
                """
            ),
            {"sid": share_id, "org_id": org_id},
        )
    ).mappings().first()
    if not existing:
        raise HTTPException(status_code=404, detail="Share record not found.")

    await session.execute(
        text("UPDATE clinical_report_shares SET revoked = TRUE WHERE id = :sid AND organization_id = :org_id"),
        {"sid": share_id, "org_id": org_id},
    )
    await session.execute(
        text(
            """
            INSERT INTO clinical_audit_logs (organization_id, patient_id, record_id, action, details, user_identity)
            VALUES (:oid, :pid, :rid, 'SHARE_REVOKE', :details, :actor)
            """
        ),
        {
            "oid": existing["organization_id"],
            "pid": existing["patient_id"] or None,
            "rid": existing["report_id"],
            "details": f"Share link {share_id} revoked by {user_name}",
            "actor": user_name,
        },
    )
    await session.commit()
    return {"success": True, "message": "Share link successfully revoked."}


async def verify_clinical_report_token(token: str, session: AsyncSession) -> dict:
    clean_token = (token or "").strip()
    if len(clean_token) < 16:
        raise HTTPException(status_code=404, detail=_PUBLIC_VERIFY_ERROR)

    token_hash = hashlib.sha256(clean_token.encode("utf-8")).hexdigest()
    r = (
        await session.execute(
            text(
                """
                SELECT s.id AS share_id, s.organization_id AS share_org_id,
                       s.expires_at, s.revoked,
                       r.id, r.organization_id, r.report_type, r.status, r.version,
                       r.reviewing_clinician_reg, r.verification_hash,
                       r.is_demo, r.payload, r.signoff_data, r.updated_at
                FROM clinical_report_shares s
                JOIN clinical_reports r ON r.id = s.report_id
                WHERE s.token_hash = :token_hash
                LIMIT 1
                """
            ),
            {"token_hash": token_hash},
        )
    ).mappings().first()

    now_utc = datetime.datetime.now(datetime.timezone.utc)
    expires_at = r.get("expires_at") if r else None
    if isinstance(expires_at, str):
        try:
            expires_at = datetime.datetime.fromisoformat(expires_at)
        except Exception:
            expires_at = None
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=datetime.timezone.utc)

    is_invalid = (
        not r
        or bool(r.get("revoked"))
        or (expires_at is None or expires_at <= now_utc)
        or bool(r.get("is_demo"))
        or r.get("status") != "Final"
    )
    if is_invalid:
        if r:
            await session.execute(
                text(
                    """
                    INSERT INTO clinical_audit_logs (organization_id, record_id, action, details, user_identity, result)
                    VALUES (:oid, :rid, 'PUBLIC_VERIFY_DENIED', :details, 'public_verifier', 'denied')
                    """
                ),
                {
                    "oid": r["organization_id"],
                    "rid": r["id"],
                    "details": f"Denied public verification for share {r['share_id']}.",
                },
            )
            await session.commit()
        raise HTTPException(status_code=404, detail=_PUBLIC_VERIFY_ERROR)

    await session.execute(
        text(
            "UPDATE clinical_report_shares SET access_count = access_count + 1, last_accessed_at = CURRENT_TIMESTAMP "
            "WHERE id = :sid"
        ),
        {"sid": r["share_id"]},
    )
    await session.execute(
        text(
            """
            INSERT INTO clinical_audit_logs (organization_id, record_id, action, details, user_identity, result)
            VALUES (:oid, :rid, 'PUBLIC_VERIFY_ACCESSED', :details, 'public_verifier', 'success')
            """
        ),
        {
            "oid": r["organization_id"],
            "rid": r["id"],
            "details": f"Verified Final report via share {r['share_id']}.",
        },
    )
    await session.commit()

    _lab_row = (
        await session.execute(
            text(
                "SELECT laboratory_name FROM clinical_lab_config "
                "WHERE organization_id = :oid LIMIT 1"
            ),
            {"oid": r["organization_id"]},
        )
    ).mappings().first()
    _org_row = (
        await session.execute(
            text("SELECT name FROM organizations WHERE id = :oid LIMIT 1"),
            {"oid": r["organization_id"]},
        )
    ).mappings().first()
    issuing_organization = (
        (_lab_row or {}).get("laboratory_name")
        or (_org_row or {}).get("name")
        or "Clinical Decision Support Registry"
    )

    payload_dict = _parse_json_col(r.get("payload")) or {}
    meta = payload_dict.get("provenance") if isinstance(payload_dict, dict) else {}
    if not isinstance(meta, dict):
        meta = {}

    signoff_dict = _parse_json_col(r.get("signoff_data")) or {}
    if not isinstance(signoff_dict, dict):
        signoff_dict = {}

    signer_role = signoff_dict.get("role") or "Reviewing Clinician"
    registration_number = r.get("reviewing_clinician_reg") or signoff_dict.get("license_number")
    signed_at = signoff_dict.get("timestamp") or str(r["updated_at"])

    return {
        "success": True,
        "valid": True,
        "status": "Authentic & Verified (Final Signed)",
        "report_id": r["id"],
        "report_type": r["report_type"],
        "report_version": r["version"],
        "signer_role": signer_role,
        "registration_number": registration_number,
        "signed_at": signed_at,
        "verification_hash": r["verification_hash"],
        "expires_at": str(expires_at),
        "engine_version": meta.get("engine_version") or "Not recorded in payload",
        "knowledge_release": meta.get("knowledge_release") or "Provenance unavailable",
        "accreditation": "Registry verification confirms signed database record only",
        "issuing_organization": issuing_organization,
        "timestamp": signed_at,
        "disclaimer": "This public registry verification confirms that the token matches a locked Final clinical report record without exposing patient PHI.",
    }


class AiItemDecisionPayload(BaseModel):
    ai_item_key: str
    decision: str  # Approved | Rejected | accept | reject
    notes: Optional[str] = None
    password: Optional[str] = None
    mfa_code: Optional[str] = None


@router.post("/{report_id}/ai-decisions")
async def decide_ai_fallback_item(
    report_id: str,
    body: AiItemDecisionPayload,
    current_user: dict = Depends(require_module("signoff", "clinical_cds")),
    session: AsyncSession = Depends(get_db),
):
    org_id = current_user["organization_id"]
    uid = int(current_user["sub"])
    user_row = (
        await session.execute(
            text(
                "SELECT id, name, password_hash, mfa_enabled, mfa_secret, license_number "
                "FROM users WHERE id = :uid AND organization_id = :org_id LIMIT 1"
            ),
            {"uid": uid, "org_id": org_id},
        )
    ).mappings().first()
    if not user_row:
        raise HTTPException(status_code=403, detail="Authenticated clinician account not found.")

    auth_method = "password_reauth"
    if user_row.get("mfa_enabled"):
        if not body.mfa_code or not verify_totp_code(user_row.get("mfa_secret") or "", body.mfa_code):
            raise HTTPException(status_code=403, detail="Valid TOTP MFA verification code required.")
        auth_method = "totp_mfa"
    else:
        if not body.password or not verify_password(body.password, user_row.get("password_hash")):
            raise HTTPException(status_code=403, detail="Password re-authentication required for AI item review.")

    res = await session.run_sync(
        lambda sc: record_ai_item_decision_sync(
            sc,
            organization_id=org_id,
            report_id=report_id,
            ai_item_key=body.ai_item_key,
            decision=body.decision,
            signer_user_id=uid,
            signer_name=str(user_row.get("name") or current_user.get("email") or "Clinician"),
            signer_license_number=user_row.get("license_number"),
            auth_method=auth_method,
            notes=body.notes,
        )
    )
    await session.commit()
    return {"success": True, **res}


@public_report_router.get("/verify/{token}")
async def verify_report_public(token: str, session: AsyncSession = Depends(get_db)):
    return await verify_clinical_report_token(token, session)
