import asyncio
from datetime import datetime, timedelta, timezone
import hmac
import hashlib
import json
import logging
import re
import secrets
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db, set_session_org_id
from app.config import get_settings
from app.db.cds_db import get_cds_db
from app.modules import DEFAULT_USER_MODULES, PLATFORM_MODULES, normalize_module_keys
from app.security import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    build_totp_uri,
    create_access_token,
    generate_recovery_codes,
    generate_totp_secret,
    hash_password,
    require_admin,
    require_module,
    require_user,
    verify_password,
    verify_totp_code,
)
from app.services.consent_service import record_consent_async
from app.services.crypto_service import encrypt_text_if_configured
from app.schemas import (
    KnowledgeReleasePrepareRequest,
    KnowledgeReleasePublishRequest,
    KnowledgeReleaseRollbackRequest,
    LoginRequest,
    MFADisablePayload,
    MFAVerifyPayload,
    OrgAISettingsUpdate,
    PatientRegistrationRequest,
    RefreshTokenRequest,
    SignupRequest,
    UserCreateRequest,
    UserLicenseUpdate,
    UserPermissionUpdate,
    SystemDefaultModulesUpdate,
    UserQuotaUpdate,
    UserRoleUpdate,
    UserStatusUpdate,
    UserProfileUpdateRequest,
)
from app.services.release_gate import (
    compute_release_coverage_async,
    compute_release_rule_snapshot,
)
from app.services.pgx_golden_reference import run_golden_pgx_suite
from app.services.retention_service import run_org_retention_sync

MAX_CLINIC_LOGO_BYTES = 200_000


def _require_named_pharmacologist(admin_claims: dict, purpose: str) -> str:
    configured = str(
        getattr(get_settings(), "PGX_PHARMACOLOGIST_REVIEWER_EMAIL", "") or ""
    ).strip().casefold()
    if not configured:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "PHARMACOLOGIST_REVIEWER_NOT_CONFIGURED",
                "message": f"{purpose} is blocked until a named pharmacologist reviewer is configured.",
                "action": "The platform owner must configure the named pharmacologist reviewer before clinical review can proceed.",
            },
        )
    actor_email = str(admin_claims.get("email") or "").strip().casefold()
    if not actor_email or not hmac.compare_digest(actor_email.encode("utf-8"), configured.encode("utf-8")):
        raise HTTPException(
            status_code=403,
            detail={
                "code": "PHARMACOLOGIST_REVIEWER_REQUIRED",
                "message": f"Only the configured pharmacologist reviewer can perform this {purpose.lower()} action.",
                "action": "Ask the named pharmacologist reviewer to complete this action.",
            },
        )
    return actor_email


def _sanitize_clinic_logo(raw_logo: Optional[str]) -> str:
    val = (raw_logo or "").strip()
    if not val:
        return ""
    low = val.lower()
    if "svg" in low or "<script" in low or "<svg" in low or not low.startswith("data:image/"):
        raise HTTPException(
            status_code=400,
            detail="Clinic logo must be a PNG or JPEG data URL (SVG and scripts are rejected).",
        )
    header, _, b64_part = val.partition(",")
    if ";base64" not in header.lower() or not b64_part:
        raise HTTPException(status_code=400, detail="Invalid base64 image payload for clinic logo.")
    mime = header[5:].split(";", 1)[0].strip().lower()
    if mime not in {"image/png", "image/jpeg", "image/jpg"}:
        raise HTTPException(status_code=400, detail="Only PNG and JPEG clinic logos are permitted.")
    import base64
    import io
    from PIL import Image

    try:
        raw_bytes = base64.b64decode(b64_part, validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 encoding in clinic logo.") from exc
    if len(raw_bytes) > MAX_CLINIC_LOGO_BYTES:
        raise HTTPException(status_code=400, detail="Clinic logo exceeds 200 KB limit.")
    try:
        img = Image.open(io.BytesIO(raw_bytes))
        fmt = (img.format or "").upper()
        if fmt not in {"PNG", "JPEG"}:
            raise HTTPException(status_code=400, detail="Clinic logo image format must be PNG or JPEG.")
        buf = io.BytesIO()
        out_img = img.convert("RGBA" if fmt == "PNG" else "RGB")
        out_img.save(buf, format=fmt)
        reencoded = base64.b64encode(buf.getvalue()).decode("ascii")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Corrupted or unreadable clinic logo image.") from exc
    if len(reencoded) > MAX_CLINIC_LOGO_BYTES * 2:
        raise HTTPException(status_code=400, detail="Re-encoded clinic logo exceeds size limit.")
    out_mime = "image/png" if fmt == "PNG" else "image/jpeg"
    return f"data:{out_mime};base64,{reencoded}"

router = APIRouter(prefix="/api/auth", tags=["auth"])
admin_router = APIRouter(
    prefix="/api/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)
logger = logging.getLogger(__name__)
REPORT_LIMIT = 5

_DEFAULT_SYSTEM_SETTINGS = {
    "organization_name": "",
    "director_name": "",
    "accreditation": "",
    "organization_type": "",
    "guideline_source": "CPIC (Primary) & DPWG (Consensus)",
    "phenotype_terms": "Standard CPIC Metabolizer Classification",
    "units": "SI (Standard International)",
    "date_format": "YYYY-MM-DD (ISO 8601)",
    "time_zone": "UTC / Local Clinical Workstation",
    "session_timeout_mins": 30,
    "mfa_enforced": False,
    "retention_years": 7,
    "test_mode": False,
    "ehr_fhir_endpoint": get_settings().EHR_FHIR_ENDPOINT,
    "default_modules": list(DEFAULT_USER_MODULES),
}


async def _load_org_settings(
    session: AsyncSession, organization_id: str = get_settings().DEFAULT_ORGANIZATION_ID
) -> dict:
    merged = dict(_DEFAULT_SYSTEM_SETTINGS)
    try:
        row = (
            await session.execute(
                text("SELECT settings FROM organizations WHERE id = :oid LIMIT 1"),
                {"oid": organization_id},
            )
        ).mappings().first()
        if row and isinstance(row.get("settings"), dict):
            merged.update(row["settings"])
    except Exception:
        pass
    return merged


async def _save_org_settings(
    session: AsyncSession, updates: dict, organization_id: str = get_settings().DEFAULT_ORGANIZATION_ID
) -> dict:
    current = await _load_org_settings(session, organization_id)
    current.update(updates)
    await session.execute(
        text(
            """
            INSERT INTO organizations (id, name, settings)
            VALUES (:oid, :oname, CAST(:settings AS jsonb))
            ON CONFLICT (id) DO UPDATE
                SET settings = CAST(:settings AS jsonb)
            """
        ),
        {
            "oid": organization_id,
            "oname": current.get("organization_name") or "Default organization",
            "settings": json.dumps(current),
        },
    )
    await session.commit()
    return current


def _parse_allowed_modules(
    raw_val: Optional[str], role: str, default_modules: Optional[list[str]] = None
) -> list[str]:
    if role == "admin":
        return ["all"]
    defaults = list(default_modules or DEFAULT_USER_MODULES)
    if not raw_val:
        return defaults
    try:
        parsed = json.loads(raw_val)
        if isinstance(parsed, list):
            cleaned: list[str] = []
            for item in parsed:
                try:
                    for key in normalize_module_keys([item], allow_all_sentinel=False):
                        if key not in cleaned:
                            cleaned.append(key)
                except ValueError:
                    continue
            return cleaned
        return defaults
    except Exception:
        return defaults


def _sign_invite_code(organization_id: str) -> str:
    secret = get_settings().SECRET_KEY.encode("utf-8")
    sig = hmac.new(secret, organization_id.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    return f"{organization_id}.{sig}"


def _verify_invite_code(invite_code: str) -> Optional[str]:
    if not invite_code or "." not in invite_code:
        return None
    org_id, sig = invite_code.rsplit(".", 1)
    if not org_id or not sig:
        return None
    expected = _sign_invite_code(org_id).rsplit(".", 1)[1]
    if hmac.compare_digest(sig, expected):
        return org_id
    return None


@router.get("/modules")
async def get_platform_modules():
    return {
        "modules": list(PLATFORM_MODULES),
        "default_modules": list(DEFAULT_USER_MODULES),
    }


@router.get("/signup-options")
async def get_signup_options(session: AsyncSession = Depends(get_db)):
    org_settings = await _load_org_settings(session, get_settings().DEFAULT_ORGANIZATION_ID)
    return {
        "allowed_user_types": ["clinician", "pharmacist", "researcher"],
        "invite_required": False,
        "approval_required": True,
        "default_modules": _parse_allowed_modules(
            json.dumps(org_settings.get("default_modules", list(DEFAULT_USER_MODULES))),
            "user",
        ),
        "modules": list(PLATFORM_MODULES),
    }

@router.post("/signup", status_code=status.HTTP_201_CREATED)
async def signup(payload: SignupRequest, session: AsyncSession = Depends(get_db)):
    email = payload.email.strip().lower()
    name = payload.name.strip()
    password = payload.password
    mobile = (payload.mobile or "").strip()
    address = (payload.address or "").strip()
    allowed_types = {"clinician", "pharmacist", "researcher", "patient"}
    raw_type = (payload.user_type or "clinician").strip().lower()
    user_type = raw_type if raw_type in allowed_types else "clinician"
    clinical_center = (payload.clinical_center or "").strip()
    clinical_center_logo = _sanitize_clinic_logo(payload.clinical_center_logo)

    if not email or not password or not name:
        raise HTTPException(status_code=400, detail="Name, email, and password are required.")

    if len(password.encode("utf-8")) > 72:
        raise HTTPException(status_code=400, detail="Password exceeds 72-byte maximum length.")
    if any(ch.isdigit() for ch in name) or any(ch in "<>{}" for ch in name):
        raise HTTPException(
            status_code=400,
            detail="Full Name must contain only valid name characters and cannot include digits or HTML brackets.",
        )
    if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if mobile and not re.match(r"^\d{10}$", mobile):
        raise HTTPException(status_code=400, detail="Mobile number must contain exactly 10 numeric digits.")
    if len(password) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters.")

    existing = (
        await session.execute(
            text("SELECT public.auth_email_exists(:e) AS taken"),
            {"e": email},
        )
    ).mappings().first()

    if existing and existing.get("taken"):
        raise HTTPException(
            status_code=400,
            detail="An account with this email address already exists. Please log in.",
        )

    invited_org_id = None
    if payload.invite_code:
        invited_org_id = _verify_invite_code(payload.invite_code.strip())
        if not invited_org_id:
            raise HTTPException(status_code=403, detail="Invalid or expired organization invite code.")
        org_exists = (
            await session.execute(
                text("SELECT id FROM organizations WHERE id = :oid LIMIT 1"),
                {"oid": invited_org_id},
            )
        ).mappings().first()
        if not org_exists:
            raise HTTPException(status_code=403, detail="Invited organization does not exist.")
        target_org_id = invited_org_id
        is_active = True
    else:
        target_org_id = f"org-{uuid.uuid4().hex[:12]}"
        org_display_name = clinical_center or f"{name} Clinic"
        await session.execute(
            text(
                "INSERT INTO organizations (id, name, organization_type) "
                "VALUES (:oid, :oname, 'clinic')"
            ),
            {"oid": target_org_id, "oname": org_display_name},
        )
        is_active = False

    await set_session_org_id(session, target_org_id)
    org_settings = await _load_org_settings(session, target_org_id)
    default_modules = _parse_allowed_modules(
        json.dumps(org_settings.get("default_modules", list(DEFAULT_USER_MODULES))),
        "user",
    )
    default_modules_json = json.dumps(default_modules)

    insert_res = await session.execute(
        text(
            """
            INSERT INTO users (
                name, email, password_hash, user_type, mobile, address,
                clinical_center, clinical_center_logo, organization_id,
                role, allowed_modules, is_active
            )
            VALUES (
                :name, :email, :pwd, :ut, :mobile, :addr,
                :clinical_center, :clinical_center_logo, :org_id,
                'user', :modules, :is_active
            )
            RETURNING id, name, email, user_type, mobile, address,
                      clinical_center, clinical_center_logo, organization_id,
                      role, allowed_modules, is_active, created_at
            """
        ),
        {
            "name": name,
            "email": email,
            "pwd": hash_password(password),
            "ut": user_type,
            "mobile": mobile,
            "addr": address,
            "clinical_center": clinical_center,
            "clinical_center_logo": clinical_center_logo,
            "org_id": target_org_id,
            "modules": default_modules_json,
            "is_active": is_active,
        },
    )
    user_row = insert_res.mappings().first()
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'USER_SIGNUP', :details, :uid, :rid)"
        ),
        {
            "oid": target_org_id,
            "details": f"Account registered for {email} (pending_approval={not is_active}, org={target_org_id}).",
            "uid": str(user_row["id"]),
            "rid": str(user_row["id"]),
        },
    )
    await session.commit()

    user_dict = dict(user_row)
    response_body = {
        "success": True,
        "pending_approval": not is_active,
        "message": (
            "Invited user registered and activated."
            if is_active
            else "Registration submitted. An administrator must approve and activate your account before sign-in."
        ),
        "user": {
            "id": user_dict["id"],
            "name": user_dict["name"],
            "email": user_dict["email"],
            "organization_id": user_dict["organization_id"],
            "role": "user",
            "is_active": is_active,
            "allowed_modules": default_modules,
            "clinical_center": user_dict.get("clinical_center") or "",
            "clinical_center_logo": user_dict.get("clinical_center_logo") or "",
            "analysis_count": 0,
            "analysis_limit": REPORT_LIMIT,
        },
    }
    if is_active:
        response_body["access_token"] = create_access_token(
            user_id=user_dict["id"],
            role="user",
            organization_id=target_org_id,
        )
        response_body["token_type"] = "bearer"
    return response_body

def _set_auth_cookies(
    response: Response, access_token: str, refresh_token: str
) -> None:
    settings = get_settings()
    is_prod = (settings.ENVIRONMENT or "").strip().lower() == "production"
    max_age_access = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    max_age_refresh = settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=is_prod,
        samesite="lax",
        max_age=max_age_access,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=is_prod,
        samesite="lax",
        max_age=max_age_refresh,
        path="/api/auth",
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE_NAME, path="/")
    response.delete_cookie(REFRESH_COOKIE_NAME, path="/api/auth")


async def _issue_session_tokens(
    session: AsyncSession,
    *,
    user_id: int,
    role: str,
    organization_id: str,
    token_version: int,
    family_id: Optional[uuid.UUID] = None,
) -> tuple[str, str, uuid.UUID]:
    settings = get_settings()
    access_token = create_access_token(
        user_id=user_id,
        role=role,
        organization_id=organization_id,
        token_version=token_version,
    )
    raw_refresh = secrets.token_urlsafe(48)
    refresh_hash = hashlib.sha256(raw_refresh.encode("utf-8")).hexdigest()
    token_id = uuid.uuid4()
    fam = family_id or uuid.uuid4()
    expires_at = datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    await session.execute(
        text(
            """
            INSERT INTO user_refresh_tokens (
                id, user_id, organization_id, token_hash, token_family, expires_at
            )
            VALUES (:id, :uid, :org_id, :th, :fam, :exp)
            """
        ),
        {
            "id": token_id,
            "uid": user_id,
            "org_id": organization_id,
            "th": refresh_hash,
            "fam": fam,
            "exp": expires_at,
        },
    )
    return access_token, raw_refresh, token_id


async def _consume_mfa_or_recovery(
    session: AsyncSession, user_row: dict, code: Optional[str]
) -> bool:
    clean = (code or "").strip()
    if not clean:
        return False
    if verify_totp_code(user_row.get("mfa_secret") or "", clean):
        return True
    hashed = hashlib.sha256(clean.upper().encode("utf-8")).hexdigest()
    raw_codes = user_row.get("mfa_recovery_codes_hash") or []
    if isinstance(raw_codes, str):
        try:
            raw_codes = json.loads(raw_codes)
        except Exception:
            raw_codes = []
    if isinstance(raw_codes, list) and hashed in raw_codes:
        remaining = [c for c in raw_codes if c != hashed]
        await session.execute(
            text("UPDATE users SET mfa_recovery_codes_hash = CAST(:codes AS JSONB) WHERE id = :uid"),
            {"codes": json.dumps(remaining), "uid": user_row["id"]},
        )
        return True
    return False


@router.post("/login")
async def login(
    payload: LoginRequest,
    request: Request = None,
    response: Response = None,
    session: AsyncSession = Depends(get_db),
):
    email = payload.email.strip().lower()
    password = payload.password
    client_ip = request.client.host if (request is not None and request.client) else "unknown"

    if not email:
        raise HTTPException(status_code=400, detail="Email is required.")

    row = (
        await session.execute(
            text("SELECT * FROM public.auth_lookup_user_by_email(:e)"),
            {"e": email},
        )
    ).mappings().first()

    if not row:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    user_dict = dict(row)
    user_id = user_dict["id"]
    org_id = user_dict.get("organization_id") or get_settings().DEFAULT_ORGANIZATION_ID
    await set_session_org_id(session, org_id)
    now_utc = datetime.now(timezone.utc)
    locked_until = user_dict.get("locked_until")
    if locked_until is not None:
        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)
        if locked_until > now_utc:
            raise HTTPException(
                status_code=429,
                detail="Account temporarily locked due to repeated failed login attempts. Try again later.",
            )

    if user_dict.get("is_active") is False:
        raise HTTPException(status_code=403, detail="This account is deactivated.")

    stored_hash = user_dict.get("password_hash")
    if not stored_hash or not str(stored_hash).startswith(("$2a$", "$2b$", "$2y$")):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not verify_password(password, stored_hash):
        failures = int(user_dict.get("failed_login_count") or 0) + 1
        next_lock = None
        audit_action = "LOGIN_FAILED"
        if failures >= 5:
            lock_seconds = 60 * (2 ** min(failures - 5, 4))
            next_lock = now_utc + timedelta(seconds=lock_seconds)
            audit_action = "ACCOUNT_LOCKED"
        await session.execute(
            text("UPDATE users SET failed_login_count = :fc, locked_until = :lu WHERE id = :uid"),
            {"fc": failures, "lu": next_lock, "uid": user_id},
        )
        await session.execute(
            text(
                "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, ip_address, result, record_id) "
                "VALUES (:oid, :act, :det, :usr, :ip, 'denied', :rid)"
            ),
            {
                "oid": org_id,
                "act": audit_action,
                "det": f"Failed login attempt #{failures} for {email}.",
                "usr": str(user_id),
                "ip": client_ip,
                "rid": str(user_id),
            },
        )
        await session.commit()
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    if user_dict.get("mfa_enabled"):
        ok_mfa = await _consume_mfa_or_recovery(session, user_dict, payload.mfa_code)
        if not ok_mfa:
            await session.execute(
                text(
                    "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, ip_address, result, record_id) "
                    "VALUES (:oid, 'LOGIN_MFA_REQUIRED', :det, :usr, :ip, 'denied', :rid)"
                ),
                {
                    "oid": org_id,
                    "det": f"MFA verification failed or missing during login for {email}.",
                    "usr": str(user_id),
                    "ip": client_ip,
                    "rid": str(user_id),
                },
            )
            await session.commit()
            raise HTTPException(status_code=401, detail="Valid TOTP or recovery MFA code is required.")

    role = user_dict.get("role") or "user"
    org_id = user_dict.get("organization_id")
    if not org_id:
        raise HTTPException(status_code=403, detail="Account has no assigned organization.")
    profile_row = (
        await session.execute(
            text(
                "SELECT name, email, allowed_modules, mobile, address, "
                "clinical_center, clinical_center_logo, analysis_count, analysis_limit, "
                "license_number, license_verified "
                "FROM users WHERE id = :uid LIMIT 1"
            ),
            {"uid": user_id},
        )
    ).mappings().first()
    if profile_row:
        user_dict.update(dict(profile_row))
    org_settings = await _load_org_settings(session, org_id)
    allowed_modules = _parse_allowed_modules(
        user_dict.get("allowed_modules"), role, org_settings.get("default_modules")
    )

    # Do not bind a patient record from patient_registrations as the logged-in user's identity;
    # admins/clinicians manage many separate patients via /api/auth/patient-list.
    reg_dict = None
    tok_ver = int(user_dict.get("token_version") or 1)

    await session.execute(
        text("UPDATE users SET last_login_at = NOW(), failed_login_count = 0, locked_until = NULL WHERE id = :uid"),
        {"uid": user_id},
    )
    access_token, refresh_token, _ = await _issue_session_tokens(
        session,
        user_id=user_id,
        role=role,
        organization_id=org_id,
        token_version=tok_ver,
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, ip_address, result, record_id) "
            "VALUES (:oid, 'LOGIN_SUCCEEDED', :det, :usr, :ip, 'success', :rid)"
        ),
        {
            "oid": org_id,
            "det": f"User {email} authenticated.",
            "usr": str(user_id),
            "ip": client_ip,
            "rid": str(user_id),
        },
    )
    await session.commit()
    if response is not None:
        _set_auth_cookies(response, access_token, refresh_token)
    return {
        "success": True,
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "organization_id": org_id,
            "name": user_dict.get("name") or email.split("@")[0].capitalize(),
            "email": user_dict["email"],
            "mobile": user_dict.get("mobile") or "",
            "address": user_dict.get("address") or "",
            "role": role,
            "allowed_modules": allowed_modules,
            "clinical_center": user_dict.get("clinical_center") or "",
            "clinical_center_logo": user_dict.get("clinical_center_logo") or "",
            "analysis_count": user_dict.get("analysis_count") or 0,
            "analysis_limit": user_dict.get("analysis_limit") or REPORT_LIMIT,
            "mfa_enabled": bool(user_dict.get("mfa_enabled")),
            "license_number": user_dict.get("license_number") or "",
            "license_verified": bool(user_dict.get("license_verified")),
        },
        "registration": reg_dict,
    }


@router.post("/refresh")
async def refresh_session(
    request: Request,
    response: Response,
    payload: Optional[RefreshTokenRequest] = None,
    session: AsyncSession = Depends(get_db),
):
    raw_refresh = (payload.refresh_token if payload else None) or request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_refresh:
        raise HTTPException(status_code=401, detail="Refresh token is required.")

    token_hash = hashlib.sha256(raw_refresh.strip().encode("utf-8")).hexdigest()
    tok_row = (
        await session.execute(
            text("SELECT * FROM public.auth_lookup_refresh_token(:th)"),
            {"th": token_hash},
        )
    ).mappings().first()
    if not tok_row:
        raise HTTPException(status_code=401, detail="Invalid refresh token.")

    await set_session_org_id(session, tok_row["organization_id"])
    now_utc = datetime.now(timezone.utc)
    if tok_row.get("revoked_at") is not None:
        await session.execute(
            text("UPDATE user_refresh_tokens SET revoked_at = NOW() WHERE token_family = :fam AND revoked_at IS NULL"),
            {"fam": tok_row["token_family"]},
        )
        await session.execute(
            text("UPDATE users SET token_version = token_version + 1 WHERE id = :uid"),
            {"uid": tok_row["user_id"]},
        )
        await session.commit()
        _clear_auth_cookies(response)
        raise HTTPException(status_code=401, detail="Refresh token reuse detected; session family revoked.")

    exp = tok_row["expires_at"]
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp <= now_utc:
        raise HTTPException(status_code=401, detail="Refresh token expired.")

    user_row = (
        await session.execute(
            text("SELECT id, role, organization_id, is_active, token_version FROM users WHERE id = :uid LIMIT 1"),
            {"uid": tok_row["user_id"]},
        )
    ).mappings().first()
    if not user_row or user_row.get("is_active") is False:
        raise HTTPException(status_code=403, detail="Account inactive or missing.")

    new_access, new_refresh, new_id = await _issue_session_tokens(
        session,
        user_id=user_row["id"],
        role=user_row["role"],
        organization_id=user_row["organization_id"],
        token_version=int(user_row.get("token_version") or 1),
        family_id=tok_row["token_family"],
    )
    await session.execute(
        text("UPDATE user_refresh_tokens SET revoked_at = NOW(), replaced_by_id = :nid WHERE id = :oid"),
        {"nid": new_id, "oid": tok_row["id"]},
    )
    await session.commit()
    _set_auth_cookies(response, new_access, new_refresh)
    return {
        "success": True,
        "access_token": new_access,
        "refresh_token": new_refresh,
        "token_type": "bearer",
    }


@router.post("/logout")
async def logout(
    response: Response,
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    uid = int(claims["sub"])
    org_id = claims["organization_id"]
    await session.execute(
        text("UPDATE user_refresh_tokens SET revoked_at = NOW() WHERE user_id = :uid AND revoked_at IS NULL"),
        {"uid": uid},
    )
    await session.execute(
        text("UPDATE users SET token_version = token_version + 1 WHERE id = :uid"),
        {"uid": uid},
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'LOGOUT', 'User logged out and refresh tokens revoked.', :usr, :rid)"
        ),
        {"oid": org_id, "usr": str(uid), "rid": str(uid)},
    )
    await session.commit()
    _clear_auth_cookies(response)
    return {"success": True, "message": "Logged out and active session revoked."}


@router.post("/mfa/enroll")
async def mfa_enroll(
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    uid = int(claims["sub"])
    email = claims.get("email") or f"user-{uid}"
    secret = generate_totp_secret()
    stored_secret = encrypt_text_if_configured(secret) or secret
    await session.execute(
        text("UPDATE users SET mfa_secret = :sec WHERE id = :uid"),
        {"sec": stored_secret, "uid": uid},
    )
    await session.commit()
    return {
        "success": True,
        "secret": secret,
        "otpauth_uri": build_totp_uri(secret, email),
    }


@router.post("/mfa/verify")
async def mfa_verify(
    payload: MFAVerifyPayload,
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    uid = int(claims["sub"])
    org_id = claims["organization_id"]
    row = (
        await session.execute(
            text("SELECT id, mfa_secret FROM users WHERE id = :uid LIMIT 1"),
            {"uid": uid},
        )
    ).mappings().first()
    if not row or not row.get("mfa_secret"):
        raise HTTPException(status_code=400, detail="Enroll MFA first before verifying.")
    if not verify_totp_code(row["mfa_secret"], payload.code):
        raise HTTPException(status_code=400, detail="Invalid TOTP verification code.")
    codes, hashes = generate_recovery_codes()
    await session.execute(
        text(
            "UPDATE users SET mfa_enabled = TRUE, mfa_enrolled_at = NOW(), "
            "mfa_recovery_codes_hash = CAST(:hashes AS JSONB) WHERE id = :uid"
        ),
        {"hashes": json.dumps(hashes), "uid": uid},
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'MFA_ENROLLED', 'TOTP MFA verified and enabled.', :usr, :rid)"
        ),
        {"oid": org_id, "usr": str(uid), "rid": str(uid)},
    )
    await session.commit()
    return {"success": True, "mfa_enabled": True, "recovery_codes": codes}


@router.post("/mfa/disable")
async def mfa_disable(
    payload: MFADisablePayload,
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    uid = int(claims["sub"])
    org_id = claims["organization_id"]
    row = (
        await session.execute(
            text("SELECT * FROM users WHERE id = :uid LIMIT 1"),
            {"uid": uid},
        )
    ).mappings().first()
    if not row or not verify_password(payload.password, row.get("password_hash")):
        raise HTTPException(status_code=403, detail="Invalid password.")
    if row.get("mfa_enabled") and not await _consume_mfa_or_recovery(session, dict(row), payload.code):
        raise HTTPException(status_code=403, detail="Valid TOTP or recovery code is required.")
    await session.execute(
        text(
            "UPDATE users SET mfa_enabled = FALSE, mfa_secret = NULL, "
            "mfa_enrolled_at = NULL, mfa_recovery_codes_hash = NULL WHERE id = :uid"
        ),
        {"uid": uid},
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'MFA_DISABLED', 'TOTP MFA disabled.', :usr, :rid)"
        ),
        {"oid": org_id, "usr": str(uid), "rid": str(uid)},
    )
    await session.commit()
    return {"success": True, "mfa_enabled": False}

@router.get("/quota")
async def get_user_quota(
    user_id: Optional[int] = Query(None),
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    del user_id
    token_user_id = int(claims["sub"])
    row = (
        await session.execute(
            text("SELECT id, role, analysis_count, analysis_limit, is_active FROM users WHERE id = :uid"),
            {"uid": token_user_id},
        )
    ).mappings().first()

    if not row:
        raise HTTPException(status_code=404, detail="User not found.")

    count = row.get("analysis_count") or 0
    role = row.get("role") or "user"
    if row.get("is_active") is False:
        raise HTTPException(status_code=403, detail="This account is deactivated.")
    limit = row.get("analysis_limit") or REPORT_LIMIT
    return {
        "user_id": token_user_id,
        "role": role,
        "analysis_count": count,
        "analysis_limit": limit,
        "remaining": max(0, limit - count) if role != "admin" else 999999,
    }

@router.put("/profile")
async def update_user_profile(
    payload: UserProfileUpdateRequest,
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    user_id = int(claims["sub"])

    set_clauses = []
    params = {"uid": user_id}

    if payload.name is not None and payload.name.strip():
        set_clauses.append("name = :name")
        params["name"] = payload.name.strip()
    if payload.mobile is not None:
        set_clauses.append("mobile = :mobile")
        params["mobile"] = payload.mobile.strip()
    if payload.address is not None:
        set_clauses.append("address = :address")
        params["address"] = payload.address.strip()
    if payload.clinical_center is not None:
        set_clauses.append("clinical_center = :clinical_center")
        params["clinical_center"] = payload.clinical_center.strip()
    if payload.clinical_center_logo is not None:
        set_clauses.append("clinical_center_logo = :clinical_center_logo")
        params["clinical_center_logo"] = _sanitize_clinic_logo(payload.clinical_center_logo)

    if set_clauses:
        sql = f"UPDATE users SET {', '.join(set_clauses)} WHERE id = :uid"
        await session.execute(text(sql), params)
        await session.commit()

    row = (
        await session.execute(
            text("SELECT * FROM users WHERE id = :uid LIMIT 1"),
            {"uid": user_id},
        )
    ).mappings().first()

    if not row:
        raise HTTPException(status_code=404, detail="User not found.")

    user_dict = dict(row)
    role = user_dict.get("role") or "user"
    org_settings = await _load_org_settings(session, user_dict.get("organization_id") or get_settings().DEFAULT_ORGANIZATION_ID)
    allowed_modules = _parse_allowed_modules(
        user_dict.get("allowed_modules"), role, org_settings.get("default_modules")
    )

    return {
        "success": True,
        "message": "Profile updated successfully.",
        "user": {
            "id": user_id,
            "name": user_dict.get("name") or "",
            "email": user_dict["email"],
            "mobile": user_dict.get("mobile") or "",
            "address": user_dict.get("address") or "",
            "role": role,
            "allowed_modules": allowed_modules,
            "clinical_center": user_dict.get("clinical_center") or "",
            "clinical_center_logo": user_dict.get("clinical_center_logo") or "",
            "analysis_count": user_dict.get("analysis_count") or 0,
            "analysis_limit": user_dict.get("analysis_limit") or REPORT_LIMIT,
        },
    }

@admin_router.get("/users")
async def list_users(
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    res = await session.execute(
        text(
            """
            SELECT
                u.id, u.name, u.email, u.mobile, u.address, u.role,
                u.organization_id, u.allowed_modules, u.analysis_count, u.analysis_limit,
                u.is_active, u.created_at,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', p.id,
                            'name', p.name,
                            'registration_type', p.registration_type,
                            'dob', p.dob,
                            'age', p.age,
                            'gender', p.gender,
                            'height', p.height,
                            'weight', p.weight,
                            'address', p.address,
                            'blood_pressure', p.blood_pressure,
                            'lipid_profile', p.lipid_profile,
                            'sugar_levels', p.sugar_levels,
                            'temperature', p.temperature,
                            'created_at', p.created_at
                        ) ORDER BY p.created_at DESC, p.id DESC
                    ) FILTER (WHERE p.id IS NOT NULL),
                    '[]'::json
                ) AS patients
            FROM users AS u
            LEFT JOIN patient_registrations AS p ON p.user_id = u.id AND p.organization_id = u.organization_id
            WHERE u.organization_id = :org_id
            GROUP BY u.id
            ORDER BY u.id ASC
            """
        ),
        {"org_id": org_id},
    )
    org_settings = await _load_org_settings(session, org_id)
    default_mods = org_settings.get("default_modules")
    users = []
    for r in res.mappings().all():
        u = dict(r)
        role = u.get("role") or "user"
        u["allowed_modules"] = _parse_allowed_modules(u.get("allowed_modules"), role, default_mods)
        u["analysis_count"] = u.get("analysis_count") or 0
        u["analysis_limit"] = u.get("analysis_limit") or REPORT_LIMIT
        u["patients"] = u.get("patients") or []
        u["patient_count"] = len(u["patients"])
        users.append(u)

    return {
        "success": True,
        "users": users,
        "total": len(users),
    }


@admin_router.get("/users/{user_id}/quota")
async def admin_get_user_quota(
    user_id: int,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    row = (
        await session.execute(
            text(
                "SELECT id, role, analysis_count, analysis_limit, is_active "
                "FROM users WHERE id = :uid AND organization_id = :org_id"
            ),
            {"uid": user_id, "org_id": org_id},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found in your organization.")
    count = row.get("analysis_count") or 0
    role = row.get("role") or "user"
    limit = row.get("analysis_limit") or REPORT_LIMIT
    return {
        "user_id": user_id,
        "role": role,
        "analysis_count": count,
        "analysis_limit": limit,
        "remaining": max(0, limit - count) if role != "admin" else 999999,
    }


@admin_router.get("/users/{user_id}/patients")
async def admin_get_user_patients(
    user_id: int,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    rows = (
        await session.execute(
            text(
                """
                SELECT id, user_id, organization_id, clinical_patient_id, registration_type, name, dob, age, gender,
                       height, weight, address, blood_pressure, lipid_profile,
                       sugar_levels, temperature, created_at
                FROM patient_registrations
                WHERE user_id = :uid AND organization_id = :org_id
                ORDER BY created_at DESC, id DESC
                """
            ),
            {"uid": user_id, "org_id": org_id},
        )
    ).mappings().all()
    return {"success": True, "patients": [dict(r) for r in rows]}


@admin_router.post("/invites")
async def create_org_invite(admin_claims: dict = Depends(require_admin)):
    org_id = admin_claims["organization_id"]
    return {
        "success": True,
        "organization_id": org_id,
        "invite_code": _sign_invite_code(org_id),
    }


@admin_router.post("/users/{user_id}/approve")
async def approve_user(
    user_id: int,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    res = await session.execute(
        text(
            "UPDATE users SET is_active = TRUE "
            "WHERE id = :uid AND organization_id = :org_id "
            "RETURNING id, email, is_active, organization_id"
        ),
        {"uid": user_id, "org_id": org_id},
    )
    row = res.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found in your organization.")
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'USER_APPROVED', :details, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "details": f"Approved and activated user {row['email']}.",
            "actor": str(admin_claims["sub"]),
            "rid": str(user_id),
        },
    )
    await session.commit()
    return {"success": True, "user": dict(row)}

@admin_router.put("/users/{user_id}/permissions")
async def update_user_permissions(
    user_id: int,
    payload: UserPermissionUpdate,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    user_row = (
        await session.execute(
            text("SELECT id, email, role FROM users WHERE id = :uid AND organization_id = :org_id"),
            {"uid": user_id, "org_id": org_id},
        )
    ).mappings().first()

    if not user_row:
        raise HTTPException(status_code=404, detail="User not found in your organization.")

    modules_json = json.dumps(payload.allowed_modules)
    await session.execute(
        text("UPDATE users SET allowed_modules = :mod WHERE id = :uid AND organization_id = :org_id"),
        {"mod": modules_json, "uid": user_id, "org_id": org_id},
    )
    await session.commit()

    return {
        "success": True,
        "user_id": user_id,
        "allowed_modules": payload.allowed_modules,
        "message": "User permissions updated successfully.",
    }

@admin_router.post("/users/{user_id}/reset-quota")
async def reset_user_quota(
    user_id: int,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    user_row = (
        await session.execute(
            text("SELECT id, email FROM users WHERE id = :uid AND organization_id = :org_id"),
            {"uid": user_id, "org_id": org_id},
        )
    ).mappings().first()

    if not user_row:
        raise HTTPException(status_code=404, detail="User not found in your organization.")

    await session.execute(
        text("UPDATE users SET analysis_count = 0 WHERE id = :uid AND organization_id = :org_id"),
        {"uid": user_id, "org_id": org_id},
    )
    await session.commit()

    return {
        "success": True,
        "user_id": user_id,
        "analysis_count": 0,
        "message": "User analysis quota has been successfully reset to 0.",
    }

@admin_router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreateRequest,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    email = payload.email.strip().lower()
    existing = (await session.execute(
        text("SELECT id FROM users WHERE LOWER(email) = LOWER(:email)"), {"email": email}
    )).mappings().first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    org_settings = await _load_org_settings(session, org_id)
    default_mods = _parse_allowed_modules(
        json.dumps(org_settings.get("default_modules", list(DEFAULT_USER_MODULES))),
        "user",
    )
    result = await session.execute(
        text(
            """
            INSERT INTO users (name, email, password_hash, organization_id, role, allowed_modules,
                               analysis_limit, is_active)
            VALUES (:name, :email, :password_hash, :org_id, :role, :allowed_modules,
                    :analysis_limit, TRUE)
            RETURNING id, name, email, organization_id, role, analysis_limit, is_active, created_at
            """
        ),
        {
            "name": payload.name.strip(),
            "email": email,
            "password_hash": hash_password(payload.password),
            "org_id": org_id,
            "role": payload.role,
            "allowed_modules": json.dumps(["all"] if payload.role == "admin" else default_mods),
            "analysis_limit": payload.analysis_limit,
        },
    )
    await session.commit()
    return {"success": True, "user": dict(result.mappings().first())}

@admin_router.patch("/users/{user_id}/role")
async def update_user_role(
    user_id: int,
    payload: UserRoleUpdate,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    if int(admin_claims["sub"]) == user_id and payload.role != "admin":
        raise HTTPException(status_code=400, detail="You cannot remove your own admin role.")
    result = await session.execute(
        text(
            "UPDATE users SET role = :role, "
            "allowed_modules = CASE WHEN :role = 'admin' THEN '[\"all\"]' ELSE allowed_modules END "
            "WHERE id = :id AND organization_id = :org_id RETURNING id, role"
        ),
        {"role": payload.role, "id": user_id, "org_id": org_id},
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found in your organization.")
    await session.commit()
    return {"success": True, "user": dict(row)}

@admin_router.patch("/users/{user_id}/status")
async def update_user_status(
    user_id: int,
    payload: UserStatusUpdate,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    if int(admin_claims["sub"]) == user_id and not payload.is_active:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own account.")
    result = await session.execute(
        text(
            "UPDATE users SET is_active = :is_active "
            "WHERE id = :id AND organization_id = :org_id RETURNING id, is_active"
        ),
        {"is_active": payload.is_active, "id": user_id, "org_id": org_id},
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found in your organization.")
    await session.commit()
    return {"success": True, "user": dict(row)}

@admin_router.patch("/users/{user_id}/quota")
async def update_user_quota(
    user_id: int,
    payload: UserQuotaUpdate,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    result = await session.execute(
        text(
            "UPDATE users SET analysis_limit = :limit "
            "WHERE id = :id AND organization_id = :org_id RETURNING id, analysis_limit"
        ),
        {"limit": payload.analysis_limit, "id": user_id, "org_id": org_id},
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found in your organization.")
    await session.commit()
    return {"success": True, "user": dict(row)}

@admin_router.patch("/users/{user_id}/license")
async def update_user_license(
    user_id: int,
    payload: UserLicenseUpdate,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    res = await session.execute(
        text(
            "UPDATE users SET license_number = :lic, license_verified = :ver "
            "WHERE id = :id AND organization_id = :org_id "
            "RETURNING id, name, email, license_number, license_verified"
        ),
        {
            "lic": payload.license_number.strip(),
            "ver": payload.license_verified,
            "id": user_id,
            "org_id": org_id,
        },
    )
    row = res.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found in your organization.")
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'CLINICIAN_LICENSE_UPDATED', :det, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "det": f"Updated clinician license for {row['email']} (verified={payload.license_verified}).",
            "actor": str(admin_claims["sub"]),
            "rid": str(user_id),
        },
    )
    await session.commit()
    return {"success": True, "user": dict(row)}


_SAFEST_PGX_ORG_DEFAULTS = {
    "report_rule_mode": "approved_only",
    "ai_fallback_enabled": False,
    "ai_free_recall_enabled": False,
    "clinpgx_content_enabled": True,
    "ai_max_items_per_report": 25,
}


def _compute_org_settings_warnings(row: dict) -> list[str]:
    warnings: list[str] = []
    if row.get("report_rule_mode") == "provisional":
        warnings.append(
            "report_rule_mode is set to 'provisional': unapproved draft rules are included with mandatory unvalidated banners."
        )
    if row.get("ai_fallback_enabled"):
        warnings.append(
            "ai_fallback_enabled is TRUE: de-identified gene/phenotype/drug queries for 'Evidence only' drugs may be sent to Gemini with per-report patient/clinician consent."
        )
    if row.get("ai_free_recall_enabled"):
        warnings.append(
            "ai_free_recall_enabled is TRUE: AI may cite public database PMIDs/guidelines outside the strict evidence pack (higher risk than grounded mode)."
        )
    if row.get("clinpgx_content_enabled") is False:
        warnings.append(
            "clinpgx_content_enabled is FALSE: ClinPGx/DPWG/PharmGKB rules, annotations, and evidence are excluded from all reports and AI context."
        )
    return warnings


@admin_router.get("/organization/ai-settings")
async def get_org_ai_settings(
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    row = (
        await session.execute(
            text(
                "SELECT id, ai_enabled, ai_input_resolution_enabled, ai_dpa_reference, "
                "report_rule_mode, ai_fallback_enabled, ai_free_recall_enabled, "
                "clinpgx_content_enabled, ai_max_items_per_report, ai_daily_cap, "
                "audit_updated_at, audit_updated_by "
                "FROM organizations WHERE id = :oid LIMIT 1"
            ),
            {"oid": org_id},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Organization not found.")
    data = dict(row)
    if data.get("audit_updated_at") is not None:
        data["audit_updated_at"] = str(data["audit_updated_at"])
    data["safest_defaults"] = dict(_SAFEST_PGX_ORG_DEFAULTS)
    data["warnings"] = _compute_org_settings_warnings(data)
    return data


@admin_router.patch("/organization/ai-settings")
@admin_router.put("/organization/ai-settings")
async def update_org_ai_settings(
    payload: OrgAISettingsUpdate,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    if (payload.ai_enabled or payload.ai_fallback_enabled) and not (payload.ai_dpa_reference or "").strip():
        # Allow existing DPA ref on record if caller omitted or kept ai_enabled false
        existing_dpa = (
            await session.execute(
                text("SELECT ai_dpa_reference FROM organizations WHERE id = :oid LIMIT 1"),
                {"oid": org_id},
            )
        ).scalar_one_or_none()
        if not existing_dpa and payload.ai_enabled:
            raise HTTPException(
                status_code=400,
                detail="Enabling external AI processing requires an executed DPA / BAA reference.",
            )
    actor_identity = f"{admin_claims.get('sub')}:{admin_claims.get('email') or 'admin'}"
    prev_row = (
        await session.execute(
            text(
                "SELECT report_rule_mode, ai_fallback_enabled, ai_free_recall_enabled, "
                "clinpgx_content_enabled, ai_max_items_per_report "
                "FROM organizations WHERE id = :oid LIMIT 1"
            ),
            {"oid": org_id},
        )
    ).mappings().first()
    row = (
        await session.execute(
            text(
                "UPDATE organizations "
                "SET ai_enabled = :en, "
                "    ai_input_resolution_enabled = COALESCE(:res_en, ai_input_resolution_enabled), "
                "    ai_dpa_reference = COALESCE(:dpa, ai_dpa_reference), "
                "    report_rule_mode = COALESCE(:rmode, report_rule_mode), "
                "    ai_fallback_enabled = COALESCE(:afb, ai_fallback_enabled), "
                "    ai_free_recall_enabled = COALESCE(:afr, ai_free_recall_enabled), "
                "    clinpgx_content_enabled = COALESCE(:cpgx, clinpgx_content_enabled), "
                "    ai_max_items_per_report = COALESCE(:amax, ai_max_items_per_report), "
                "    audit_updated_at = NOW(), "
                "    audit_updated_by = :actor "
                "WHERE id = :oid RETURNING id, ai_enabled, ai_input_resolution_enabled, ai_dpa_reference, "
                "report_rule_mode, ai_fallback_enabled, ai_free_recall_enabled, "
                "clinpgx_content_enabled, ai_max_items_per_report, ai_daily_cap, "
                "audit_updated_at, audit_updated_by"
            ),
            {
                "en": payload.ai_enabled,
                "res_en": payload.ai_input_resolution_enabled,
                "dpa": (payload.ai_dpa_reference or "").strip() or None,
                "rmode": payload.report_rule_mode,
                "afb": payload.ai_fallback_enabled,
                "afr": payload.ai_free_recall_enabled,
                "cpgx": payload.clinpgx_content_enabled,
                "amax": payload.ai_max_items_per_report,
                "actor": actor_identity,
                "oid": org_id,
            },
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Organization not found.")
    data = dict(row)
    if data.get("audit_updated_at") is not None:
        data["audit_updated_at"] = str(data["audit_updated_at"])
    warnings = _compute_org_settings_warnings(data)
    changes = []
    for k in ("report_rule_mode", "ai_fallback_enabled", "ai_free_recall_enabled", "clinpgx_content_enabled", "ai_max_items_per_report"):
        if prev_row and prev_row.get(k) != row.get(k):
            changes.append(f"{k}: {prev_row.get(k)} -> {row.get(k)}")
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'ORG_AI_SETTINGS_UPDATED', :det, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "det": (
                f"Org governance updated by {actor_identity}: "
                + (", ".join(changes) if changes else f"ai_enabled={payload.ai_enabled}")
                + (f" | Warnings: {'; '.join(warnings)}" if warnings else "")
            ),
            "actor": actor_identity,
            "rid": org_id,
        },
    )
    await session.commit()
    return {"success": True, **data, "safest_defaults": dict(_SAFEST_PGX_ORG_DEFAULTS), "warnings": warnings}


@admin_router.get("/kba/releases/{release_id}/coverage")
async def get_kba_release_coverage(
    release_id: int,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    del admin_claims
    cov = await compute_release_coverage_async(session, release_id)
    if not cov.get("release"):
        raise HTTPException(status_code=404, detail="Knowledge release not found.")
    return cov


@admin_router.post("/retention/run")
async def trigger_org_retention(
    retention_years: Optional[int] = Query(None, ge=1, le=50),
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    org_settings = await _load_org_settings(session, org_id)
    years = int(retention_years or org_settings.get("retention_years") or 7)
    actor = str(admin_claims.get("sub") or "admin")

    def _run():
        conn = get_cds_db()
        try:
            return run_org_retention_sync(
                conn,
                organization_id=org_id,
                actor_identity=actor,
                retention_years=years,
            )
        finally:
            conn.close()

    return await asyncio.to_thread(_run)


@admin_router.delete("/users/{user_id}")
async def delete_user(
    user_id: int,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    if int(admin_claims["sub"]) == user_id:
        raise HTTPException(status_code=400, detail="You cannot delete or deactivate your own account.")

    target = (
        await session.execute(
            text("SELECT id, role, is_active FROM users WHERE id = :id AND organization_id = :org_id LIMIT 1"),
            {"id": user_id, "org_id": org_id},
        )
    ).mappings().first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found in your organization.")

    if target.get("role") == "admin" and bool(target.get("is_active", True)):
        remaining_admins = await session.scalar(
            text(
                "SELECT COUNT(*) FROM users "
                "WHERE organization_id = :org_id AND role = 'admin' AND is_active = TRUE AND id != :uid"
            ),
            {"org_id": org_id, "uid": user_id},
        )
        if not remaining_admins:
            raise HTTPException(
                status_code=409,
                detail="Cannot deactivate or remove the last active administrator in your organization.",
            )

    anon_email = f"deactivated-{user_id}-{secrets.token_hex(4)}@anonymized.local"
    await session.execute(
        text(
            """
            UPDATE users
            SET is_active = FALSE,
                name = :anon_name,
                email = :anon_email,
                mobile = '',
                address = '',
                clinical_center_logo = '',
                token_version = token_version + 1
            WHERE id = :id AND organization_id = :org_id
            """
        ),
        {
            "anon_name": f"Deactivated User {user_id}",
            "anon_email": anon_email,
            "id": user_id,
            "org_id": org_id,
        },
    )
    await session.execute(
        text("UPDATE user_refresh_tokens SET revoked_at = NOW() WHERE user_id = :uid AND revoked_at IS NULL"),
        {"uid": user_id},
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'USER_DEACTIVATED_ANONYMIZED', :det, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "det": f"Soft-deactivated and anonymized user {user_id}; patient registrations and audit history preserved.",
            "actor": str(admin_claims.get("sub") or "admin"),
            "rid": str(user_id),
        },
    )
    await session.commit()
    return {"success": True, "user_id": user_id, "status": "deactivated_anonymized"}

@admin_router.get("/health")
@admin_router.get("/data-health")
async def admin_health(
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    result = await session.execute(text(
        """
        SELECT
          (SELECT COUNT(*) FROM users) AS total_users,
          (SELECT COUNT(*) FROM users WHERE analysis_count >= analysis_limit) AS quota_saturated_users,
          (SELECT COUNT(*) FROM users WHERE is_active = TRUE) AS active_users,
          (SELECT COUNT(*) FROM file_uploads) AS total_uploads,
          (SELECT COUNT(*) FROM file_uploads WHERE status = 'failed') AS failed_uploads
        """
    ))
    metrics = dict(result.mappings().first())

    rel_row = (
        await session.execute(
            text(
                "SELECT id, release_code, clinical_validation_status, cpic_version, dpwg_version, pharmvar_version "
                "FROM knowledge_releases WHERE is_active = TRUE ORDER BY id DESC LIMIT 1"
            )
        )
    ).mappings().first()

    rule_stats = (
        await session.execute(
            text(
                """
                SELECT
                    COUNT(*) AS total,
                    SUM(CASE WHEN COALESCE(approval_status, 'draft') = 'draft' THEN 1 ELSE 0 END) AS draft,
                    SUM(CASE WHEN approval_status = 'approved' THEN 1 ELSE 0 END) AS approved,
                    SUM(CASE WHEN approval_status = 'superseded' THEN 1 ELSE 0 END) AS superseded,
                    SUM(CASE WHEN COALESCE(needs_tier_review, FALSE) = TRUE AND COALESCE(approval_status, 'draft') = 'draft' THEN 1 ELSE 0 END) AS needs_tier_review,
                    SUM(CASE WHEN COALESCE(review_status, 'pending') = 'pending' AND COALESCE(approval_status, 'draft') = 'draft' THEN 1 ELSE 0 END) AS review_pending,
                    SUM(CASE WHEN review_status = 'approved' THEN 1 ELSE 0 END) AS review_approved,
                    SUM(CASE WHEN review_status = 'rejected' THEN 1 ELSE 0 END) AS review_rejected,
                    SUM(CASE WHEN review_status = 'changes_requested' THEN 1 ELSE 0 END) AS review_changes_requested,
                    SUM(CASE WHEN review_status = 'superseded' THEN 1 ELSE 0 END) AS review_superseded
                FROM master_pgx_rules
                """
            )
        )
    ).mappings().first() or {}

    panel_stats = (
        await session.execute(
            text(
                """
                SELECT
                    (SELECT COUNT(*) FROM knowledge_release_genes WHERE release_id = :rid) AS genes_count,
                    (SELECT COUNT(*) FROM master_variants WHERE release_id = :rid OR release_id IS NULL) AS variants_count,
                    (SELECT COUNT(*) FROM master_alleles WHERE release_id = :rid OR release_id IS NULL) AS alleles_count,
                    (SELECT COUNT(*) FROM gene_phenotype_map WHERE release_id = :rid) AS phenotype_map_count,
                    (SELECT COUNT(*) FROM gene_assay_limitations WHERE release_id = :rid) AS assay_limitations_count,
                    (SELECT COUNT(*) FROM master_variants WHERE forward_strand_verified = TRUE) AS verified_variants_total,
                    (SELECT COUNT(*) FROM master_alleles) AS alleles_total,
                    (SELECT COUNT(*) FROM gene_phenotype_map) AS phenotype_map_total,
                    (SELECT COUNT(*) FROM master_pgx_rules WHERE approval_status = 'draft' AND COALESCE(needs_tier_review, FALSE) = FALSE AND COALESCE(recommendation_key, '') <> '') AS tiered_draft_rules_count
                """
            ),
            {"rid": rel_row["id"] if rel_row else -1},
        )
    ).mappings().first() or {}

    org_mode_row = (
        await session.execute(
            text("SELECT COALESCE(report_rule_mode, 'approved_only') AS report_rule_mode FROM organizations WHERE id = :oid"),
            {"oid": admin_claims.get("organization_id") or "default"},
        )
    ).mappings().first()
    active_rule_mode = str(org_mode_row["report_rule_mode"]) if org_mode_row else "approved_only"

    prod_rows = (
        await session.execute(
            text(
                """
                SELECT
                    COALESCE(product_type, 'UNKNOWN') AS product_type,
                    COUNT(*) AS total,
                    COUNT(canonical_drug_id) AS linked
                FROM products
                GROUP BY COALESCE(product_type, 'UNKNOWN')
                ORDER BY product_type
                """
            )
        )
    ).mappings().all()
    by_product_type: dict[str, dict] = {}
    for pr in prod_rows:
        tot = int(pr["total"] or 0)
        lnk = int(pr["linked"] or 0)
        by_product_type[str(pr["product_type"])] = {
            "total": tot,
            "linked": lnk,
            "unlinked": max(0, tot - lnk),
            "coverage_pct": round((lnk / tot) * 100.0, 2) if tot > 0 else 0.0,
        }

    mod_stats = (
        await session.execute(
            text(
                """
                SELECT
                    (SELECT COUNT(*) FROM drug_components) AS drug_components_count,
                    (SELECT COUNT(*) FROM canonical_drugs) AS canonical_drugs_count,
                    (SELECT COUNT(*) FROM drug_aliases) AS drug_aliases_count,
                    (SELECT COUNT(*) FROM product_components) AS product_components_count,
                    (SELECT COUNT(DISTINCT product_id) FROM product_components) AS combo_products_linked,
                    (SELECT COUNT(*) FROM master_drug_interactions) AS master_drug_interactions,
                    (SELECT COUNT(*) FROM pgx_drug_monographs) AS pgx_drug_monographs,
                    (SELECT COUNT(*) FROM master_diagnostic_tests) AS master_diagnostic_tests,
                    (SELECT COUNT(*) FROM master_diagnostic_reference_ranges) AS master_diagnostic_reference_ranges,
                    (SELECT COUNT(*) FROM master_phenoconversion_rules) AS master_phenoconversion_rules,
                    (SELECT COUNT(*) FROM pgx_annotations) AS pgx_annotations
                """
            )
        )
    ).mappings().first() or {}

    combo_rows = (
        await session.execute(
            text(
                """
                SELECT COALESCE(p.product_type, 'UNKNOWN') AS product_type,
                       COUNT(DISTINCT pc.product_id) AS combo_linked
                FROM product_components pc
                JOIN products p ON p.id = pc.product_id
                WHERE p.canonical_drug_id IS NULL
                GROUP BY COALESCE(p.product_type, 'UNKNOWN')
                """
            )
        )
    ).mappings().all()
    combo_by_type = {str(r["product_type"]): int(r["combo_linked"] or 0) for r in combo_rows}
    for pt, entry in by_product_type.items():
        c_linked = combo_by_type.get(pt, 0)
        entry["combo_linked"] = c_linked
        entry["total_pgx_mapped"] = entry["linked"] + c_linked
        entry["total_pgx_pct"] = round(((entry["linked"] + c_linked) / entry["total"]) * 100.0, 2) if entry["total"] > 0 else 0.0

    data_health = {
        "release": (
            {
                "id": int(rel_row["id"]),
                "release_code": rel_row["release_code"],
                "clinical_validation_status": rel_row["clinical_validation_status"],
                "cpic_version": rel_row["cpic_version"],
                "dpwg_version": rel_row["dpwg_version"],
                "pharmvar_version": rel_row["pharmvar_version"],
            }
            if rel_row
            else None
        ),
        "report_rule_mode": active_rule_mode,
        "rules": {
            "total": int(rule_stats.get("total") or 0),
            "draft": int(rule_stats.get("draft") or 0),
            "approved": int(rule_stats.get("approved") or 0),
            "superseded": int(rule_stats.get("superseded") or 0),
            "needs_tier_review": int(rule_stats.get("needs_tier_review") or 0),
            "tiered_draft_active_in_provisional": int(panel_stats.get("tiered_draft_rules_count") or 0),
            "by_review_status": {
                "pending": int(rule_stats.get("review_pending") or 0),
                "approved": int(rule_stats.get("review_approved") or 0),
                "rejected": int(rule_stats.get("review_rejected") or 0),
                "changes_requested": int(rule_stats.get("review_changes_requested") or 0),
                "superseded": int(rule_stats.get("review_superseded") or 0),
            },
        },
        "panel": {k: int(v or 0) for k, v in panel_stats.items()},
        "product_links": {
            "by_product_type": by_product_type,
            "drug_components_count": int(mod_stats.get("drug_components_count") or 0),
            "product_components_count": int(mod_stats.get("product_components_count") or 0),
            "combo_products_linked": int(mod_stats.get("combo_products_linked") or 0),
            "canonical_drugs_count": int(mod_stats.get("canonical_drugs_count") or 0),
            "drug_aliases_count": int(mod_stats.get("drug_aliases_count") or 0),
        },
        "module_data_counts": {
            "master_drug_interactions": int(mod_stats.get("master_drug_interactions") or 0),
            "pgx_drug_monographs": int(mod_stats.get("pgx_drug_monographs") or 0),
            "master_diagnostic_tests": int(mod_stats.get("master_diagnostic_tests") or 0),
            "master_diagnostic_reference_ranges": int(mod_stats.get("master_diagnostic_reference_ranges") or 0),
            "master_phenoconversion_rules": int(mod_stats.get("master_phenoconversion_rules") or 0),
            "pgx_annotations": int(mod_stats.get("pgx_annotations") or 0),
        },
    }

    settings = get_settings()
    return {
        "success": True,
        "gemini_configured": bool(settings.gemini_key),
        "db_ok": True,
        **metrics,
        "data_health": data_health,
    }


@admin_router.get("/settings")
async def get_platform_settings(
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    org_id = admin_claims.get("organization_id") or get_settings().DEFAULT_ORGANIZATION_ID
    return {"success": True, "settings": await _load_org_settings(session, org_id)}


@admin_router.put("/settings")
async def update_platform_settings(
    payload: dict,
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    org_id = admin_claims.get("organization_id") or get_settings().DEFAULT_ORGANIZATION_ID
    saved = await _save_org_settings(session, payload, org_id)
    return {"success": True, "settings": saved, "message": "Platform settings saved to database."}


@admin_router.get("/system/default-modules")
async def get_system_default_modules(
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    org_id = admin_claims.get("organization_id") or get_settings().DEFAULT_ORGANIZATION_ID
    org_settings = await _load_org_settings(session, org_id)
    return {
        "success": True,
        "default_modules": list(org_settings.get("default_modules", _DEFAULT_SYSTEM_SETTINGS["default_modules"])),
    }


@admin_router.post("/system/default-modules")
async def update_system_default_modules(
    payload: SystemDefaultModulesUpdate,
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    org_id = admin_claims.get("organization_id") or get_settings().DEFAULT_ORGANIZATION_ID
    await _save_org_settings(session, {"default_modules": list(payload.default_modules)}, org_id)
    modules_json = json.dumps(payload.default_modules)
    updated_count = 0
    if payload.apply_to_existing_users:
        res = await session.execute(
            text("UPDATE users SET allowed_modules = :mod WHERE role != 'admin' AND organization_id = :org_id"),
            {"mod": modules_json, "org_id": org_id},
        )
        await session.commit()
        updated_count = res.rowcount if hasattr(res, "rowcount") else 0
    return {
        "success": True,
        "default_modules": payload.default_modules,
        "updated_count": updated_count,
        "message": f"Default modules successfully updated for all {updated_count} users."
        if payload.apply_to_existing_users
        else "System default modules updated for future registrations.",
    }


def _format_release_row(row: dict, stats: dict) -> dict:
    versions = [
        v
        for v in (
            f"CPIC {row['cpic_version']}" if row.get("cpic_version") else None,
            f"DPWG {row['dpwg_version']}" if row.get("dpwg_version") else None,
            f"PharmVar {row['pharmvar_version']}" if row.get("pharmvar_version") else None,
        )
        if v
    ]
    val_status = row.get("clinical_validation_status") or "unvalidated_provisional"
    is_validated = val_status.lower() == "validated"
    if row.get("is_active") and is_validated:
        display_status = "Published"
    elif row.get("is_active"):
        display_status = "Active (Provisional)"
    elif is_validated:
        display_status = "Validated (Inactive)"
    else:
        display_status = "Unvalidated Provisional"
    return {
        "id": row["id"],
        "release_code": row["release_code"],
        "version": row["release_code"],
        "source_authority": row["source_authority"],
        "cpic_version": row.get("cpic_version"),
        "dpwg_version": row.get("dpwg_version"),
        "pharmvar_version": row.get("pharmvar_version"),
        "effective_date": str(row["effective_date"]) if row.get("effective_date") else None,
        "clinical_validation_status": val_status,
        "is_active": bool(row.get("is_active")),
        "status": display_status,
        "release_date": str(row["created_at"])[:10] if row.get("created_at") else None,
        "guidelines": ", ".join(versions) if versions else row["source_authority"],
        "rules_count": row.get("rule_count") or stats.get("rules_count", 0),
        "monographs_count": stats.get("monographs_count", 0),
        "genes_count": stats.get("genes_count", 0),
        "reviewed_by": row.get("source_authority") if is_validated else "Pending qualified clinical review",
        "approved_by": "Clinical Director (Validated)" if is_validated else "Not clinically validated",
        "notes": row.get("license_notes") or "",
        "checksum": row.get("checksum"),
        "prepared_by_user_id": row.get("prepared_by_user_id"),
        "prepared_at": str(row["prepared_at"]) if row.get("prepared_at") else None,
        "validated_by_user_id": row.get("validated_by_user_id"),
        "validated_at": str(row["validated_at"]) if row.get("validated_at") else None,
        "approval_reference": row.get("approval_reference"),
        "retired_by_user_id": row.get("retired_by_user_id"),
        "retired_at": str(row["retired_at"]) if row.get("retired_at") else None,
    }


@admin_router.get("/kba/releases")
async def list_kba_releases(
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(require_admin),
):
    stats_row = (
        await session.execute(
            text(
                """
                SELECT
                    (SELECT COUNT(*) FROM master_pgx_rules) AS rules_count,
                    (SELECT COUNT(*) FROM pgx_drug_monographs) AS monographs_count,
                    (SELECT COUNT(*) FROM knowledge_release_genes) AS genes_count
                """
            )
        )
    ).mappings().first()
    stats = dict(stats_row) if stats_row else {"rules_count": 0, "monographs_count": 0, "genes_count": 0}

    rows = (
        await session.execute(
            text(
                """
                SELECT kr.*, COUNT(r.id) AS rule_count
                FROM knowledge_releases kr
                LEFT JOIN master_pgx_rules r ON r.release_id = kr.id
                GROUP BY kr.id
                ORDER BY kr.is_active DESC, kr.id DESC
                """
            )
        )
    ).mappings().all()
    releases = [_format_release_row(dict(r), stats) for r in rows]
    return {"success": True, "releases": releases, "stats": stats}


async def _verify_admin_second_factor(
    session: AsyncSession, admin_id: int, mfa_code: Optional[str], password: Optional[str]
) -> None:
    admin_row = (
        await session.execute(
            text("SELECT id, password_hash, mfa_enabled, mfa_secret, mfa_recovery_codes_hash FROM users WHERE id = :uid LIMIT 1"),
            {"uid": admin_id},
        )
    ).mappings().first()
    if not admin_row:
        raise HTTPException(status_code=403, detail="Administrator account not found.")
    is_prod = (get_settings().ENVIRONMENT or "").strip().lower() == "production"
    if admin_row.get("mfa_enabled"):
        if not await _consume_mfa_or_recovery(session, dict(admin_row), mfa_code):
            raise HTTPException(status_code=403, detail="Valid TOTP MFA verification code is required.")
        return
    if is_prod:
        raise HTTPException(
            status_code=403,
            detail="Production release governance requires enrolled TOTP MFA for administrators.",
        )
    if not password or not verify_password(password, admin_row.get("password_hash")):
        raise HTTPException(
            status_code=403,
            detail="MFA code or valid password re-authentication is required for release governance.",
        )


@admin_router.post("/kba/releases/{release_id}/prepare")
async def prepare_kba_release(
    release_id: int,
    payload: KnowledgeReleasePrepareRequest,
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    from datetime import date as _date

    admin_id = int(admin_claims["sub"])
    org_id = admin_claims["organization_id"]
    row = (
        await session.execute(
            text("SELECT * FROM knowledge_releases WHERE id = :rid"),
            {"rid": release_id},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Knowledge release not found.")
    if bool(row.get("is_active")):
        raise HTTPException(
            status_code=409,
            detail={
                "code": "ACTIVE_RELEASE_IMMUTABLE",
                "message": "The active knowledge release cannot be prepared or edited.",
                "action": "Create a separate draft release and prepare that draft for review.",
            },
        )

    try:
        eff_date = _date.fromisoformat(payload.effective_date.strip())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="effective_date must be YYYY-MM-DD.") from exc

    snapshot = await compute_release_rule_snapshot(session, release_id)
    await session.execute(
        text(
            """
            UPDATE knowledge_releases
            SET cpic_version = :cpic,
                dpwg_version = COALESCE(:dpwg, dpwg_version),
                pharmvar_version = :pharmvar,
                effective_date = :eff_date,
                approval_reference = :approval_ref,
                license_notes = COALESCE(:notes, license_notes),
                checksum = :checksum,
                prepared_by_user_id = :actor,
                prepared_at = NOW()
            WHERE id = :rid
            """
        ),
        {
            "cpic": payload.cpic_version.strip(),
            "dpwg": payload.dpwg_version.strip() if payload.dpwg_version else None,
            "pharmvar": payload.pharmvar_version.strip(),
            "eff_date": eff_date,
            "approval_ref": payload.approval_reference.strip(),
            "notes": payload.notes,
            "checksum": snapshot["checksum"],
            "actor": admin_id,
            "rid": release_id,
        },
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'KNOWLEDGE_RELEASE_PREPARED', :details, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "details": (
                f"Prepared release {row['release_code']} (ref={payload.approval_reference.strip()}, "
                f"rules={snapshot['pgx_rule_count']}, checksum={snapshot['checksum']})."
            ),
            "actor": str(admin_id),
            "rid": str(release_id),
        },
    )
    await session.commit()
    updated = (
        await session.execute(text("SELECT * FROM knowledge_releases WHERE id = :rid"), {"rid": release_id})
    ).mappings().first()
    formatted = _format_release_row(dict(updated), {"rules_count": snapshot["pgx_rule_count"], "monographs_count": 0, "genes_count": 0})
    return {"success": True, "release": formatted, "snapshot": snapshot}


@admin_router.post("/kba/releases/{release_id}/publish")
async def publish_kba_release(
    release_id: int,
    payload: KnowledgeReleasePublishRequest,
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    admin_id = int(admin_claims["sub"])
    org_id = admin_claims["organization_id"]
    _require_named_pharmacologist(admin_claims, "Release validation")
    await _verify_admin_second_factor(session, admin_id, payload.mfa_code, payload.password)

    row = (
        await session.execute(
            text("SELECT * FROM knowledge_releases WHERE id = :rid"),
            {"rid": release_id},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Knowledge release not found.")

    prepared_by = row.get("prepared_by_user_id")
    if not prepared_by:
        raise HTTPException(
            status_code=409,
            detail="Release must be prepared by a first authorized administrator before approval and publication.",
        )
    if int(prepared_by) == admin_id:
        raise HTTPException(
            status_code=409,
            detail="Separation of duties violation: the approving administrator must differ from the preparing administrator.",
        )
    if (
        not row.get("effective_date")
        or not row.get("cpic_version")
        or not row.get("dpwg_version")
        or not row.get("pharmvar_version")
    ):
        raise HTTPException(
            status_code=409,
            detail={
                "code": "RELEASE_VERSIONS_INCOMPLETE",
                "message": "Release cannot be validated without effective date and pinned CPIC, DPWG, and PharmVar versions.",
                "action": "Prepare the draft release with all required source versions before validation.",
            },
        )

    approved_rule_counts = (
        await session.execute(
            text(
                """
                SELECT
                    COUNT(*) FILTER (
                        WHERE r.approval_status = 'approved'
                          AND r.recommendation_key IS NOT NULL
                          AND COALESCE(r.needs_tier_review, FALSE) = FALSE
                          AND l.status = 'stated'
                    ) AS eligible,
                    COUNT(*) FILTER (
                        WHERE r.approval_status = 'approved'
                          AND (r.license_id IS NULL OR l.status IS DISTINCT FROM 'stated')
                    ) AS unlicensed
                FROM master_pgx_rules r
                LEFT JOIN data_source_licenses l ON l.id = r.license_id
                WHERE r.release_id = :rid
                """
            ),
            {"rid": release_id},
        )
    ).mappings().one()
    if int(approved_rule_counts["eligible"] or 0) == 0:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "NO_REVIEWED_RULES",
                "message": "Release validation is blocked because it has no approved, tiered rules with a stated source license.",
                "action": "The named pharmacologist must review eligible rules one at a time and resolve source-license status before validating the release.",
            },
        )
    if int(approved_rule_counts["unlicensed"] or 0) > 0:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "APPROVED_RULE_LICENSE_UNRESOLVED",
                "message": "The release contains approved rules whose source license is missing or unresolved.",
                "action": "Resolve each source license with the organization’s data-governance reviewer before release validation.",
            },
        )

    prior = (
        await session.execute(
            text("SELECT id, release_code, checksum FROM knowledge_releases WHERE is_active = TRUE LIMIT 1")
        )
    ).mappings().first()
    before_snapshot = await compute_release_rule_snapshot(session, prior["id"]) if prior else {"pgx_rule_count": 0, "checksum": None}
    after_snapshot = await compute_release_rule_snapshot(session, release_id)
    golden_res = run_golden_pgx_suite()
    if not golden_res["passed"]:
        raise HTTPException(
            status_code=409,
            detail=f"Release publish blocked: {len(golden_res['failures'])} golden CPIC/DPWG reference assertion(s) failed.",
        )

    await session.execute(
        text(
            "UPDATE knowledge_releases "
            "SET is_active = FALSE, retired_at = NOW(), retired_by_user_id = :actor "
            "WHERE is_active = TRUE AND id != :rid"
        ),
        {"actor": admin_id, "rid": release_id},
    )
    await session.execute(
        text(
            """
            UPDATE knowledge_releases
            SET is_active = TRUE,
                clinical_validation_status = 'validated',
                validated_by_user_id = :actor,
                validated_at = NOW(),
                approval_reference = :approval_ref,
                checksum = :checksum,
                retired_at = NULL,
                retired_by_user_id = NULL
            WHERE id = :rid
            """
        ),
        {
            "actor": admin_id,
            "approval_ref": payload.approval_reference.strip(),
            "checksum": after_snapshot["checksum"],
            "rid": release_id,
        },
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'KNOWLEDGE_RELEASE_PUBLISHED', :details, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "details": (
                f"Published validated release {row['release_code']} (ref={payload.approval_reference.strip()}, "
                f"prepared_by={prepared_by}, approved_by={admin_id}, "
                f"before_rules={before_snapshot['pgx_rule_count']}, after_rules={after_snapshot['pgx_rule_count']}, "
                f"golden_cases_verified={golden_res['cases_total']}, "
                f"checksum={after_snapshot['checksum']})."
            ),
            "actor": str(admin_id),
            "rid": str(release_id),
        },
    )
    await session.commit()

    updated = (
        await session.execute(text("SELECT * FROM knowledge_releases WHERE id = :rid"), {"rid": release_id})
    ).mappings().first()
    formatted = _format_release_row(dict(updated), {"rules_count": after_snapshot["pgx_rule_count"], "monographs_count": 0, "genes_count": 0})
    return {
        "success": True,
        "release": formatted,
        "message": f"Validated release {formatted['release_code']} activated for the clinical decision engine.",
    }


@admin_router.post("/kba/rollback")
async def rollback_kba_release(
    payload: KnowledgeReleaseRollbackRequest,
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    admin_id = int(admin_claims["sub"])
    org_id = admin_claims["organization_id"]
    await _verify_admin_second_factor(session, admin_id, payload.mfa_code, payload.password)

    current_active = (
        await session.execute(
            text("SELECT id, release_code FROM knowledge_releases WHERE is_active = TRUE LIMIT 1")
        )
    ).mappings().first()
    target = (
        await session.execute(
            text(
                """
                SELECT * FROM knowledge_releases
                WHERE is_active = FALSE
                  AND LOWER(clinical_validation_status) = 'validated'
                ORDER BY id DESC
                LIMIT 1
                """
            )
        )
    ).mappings().first()
    if not target:
        raise HTTPException(
            status_code=409,
            detail="No prior validated knowledge release is available in PostgreSQL for rollback.",
        )

    before_snapshot = await compute_release_rule_snapshot(session, current_active["id"]) if current_active else {"pgx_rule_count": 0}
    after_snapshot = await compute_release_rule_snapshot(session, target["id"])

    await session.execute(
        text("UPDATE knowledge_releases SET is_active = FALSE, retired_at = NOW(), retired_by_user_id = :actor WHERE is_active = TRUE"),
        {"actor": admin_id},
    )
    await session.execute(
        text("UPDATE knowledge_releases SET is_active = TRUE, retired_at = NULL, retired_by_user_id = NULL WHERE id = :rid"),
        {"rid": target["id"]},
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'KNOWLEDGE_RELEASE_ROLLED_BACK', :details, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "details": (
                f"Rolled back to release {target['release_code']} (ref={payload.approval_reference.strip()}, "
                f"before_rules={before_snapshot['pgx_rule_count']}, after_rules={after_snapshot['pgx_rule_count']}, "
                f"checksum={after_snapshot['checksum']})."
            ),
            "actor": str(admin_id),
            "rid": str(target["id"]),
        },
    )
    await session.commit()
    formatted = _format_release_row(dict(target), {"rules_count": after_snapshot["pgx_rule_count"], "monographs_count": 0, "genes_count": 0})
    return {
        "success": True,
        "active_release": formatted,
        "message": f"Rolled back active knowledge base to validated release {formatted['release_code']}.",
    }


_VALID_RECOMMENDATION_KEYS = frozenset(
    {"TOXICITY", "LACK OF EFFICACY", "REDUCE", "INCREASE", "STANDARD", "INFORMATIONAL"}
)


class AdminRuleDecisionRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=1000)
    review_notes: Optional[str] = Field(default=None, max_length=1000)
    recommendation_key: Optional[str] = Field(default=None, max_length=40)
    valid_from_partial: Optional[bool] = None


@admin_router.get("/kba/rules")
async def list_kba_rules(
    status: str = "",
    review_status: str = "",
    conflict_only: bool = False,
    q: str = "",
    limit: int = 100,
    offset: int = 0,
    session: AsyncSession = Depends(get_db),
    _: dict = Depends(require_admin),
):
    limit = min(max(1, limit), 250)
    offset = max(0, offset)
    clauses: list[str] = ["1=1"]
    params: dict[str, object] = {}

    if status and status.strip().lower() not in ("all", ""):
        params["status"] = status.strip().lower()
        clauses.append("LOWER(COALESCE(r.approval_status, 'draft')) = :status")
    if review_status and review_status.strip().lower() not in ("all", ""):
        params["review_status"] = review_status.strip().lower()
        clauses.append("LOWER(COALESCE(r.review_status, 'pending')) = :review_status")
    if conflict_only:
        clauses.append("cg.g_key IS NOT NULL")
    if q and q.strip():
        params["q"] = f"%{q.strip().lower()}%"
        clauses.append(
            "("
            "LOWER(r.drug_name) LIKE :q "
            "OR LOWER(r.gene_symbol) LIKE :q "
            "OR LOWER(r.allele_or_phenotype) LIKE :q "
            "OR LOWER(COALESCE(r.recommendation_key, '')) LIKE :q"
            ")"
        )

    where_sql = " AND ".join(clauses)
    cte_sql = (
        "WITH conflict_groups AS ("
        " SELECT COALESCE(release_id, -1) AS rel_key, "
        "        UPPER(gene_symbol) AS g_key, LOWER(BTRIM(drug_name)) AS d_key, "
        "        LOWER(BTRIM(allele_or_phenotype)) AS p_key, "
        "        COALESCE((condition_spec->'activityscore')::text, '') AS as_key, "
        "        ARRAY_AGG(id ORDER BY id) AS member_ids "
        " FROM master_pgx_rules "
        " WHERE COALESCE(approval_status, 'draft') <> 'superseded' "
        " GROUP BY 1, 2, 3, 4, 5 HAVING COUNT(*) > 1"
        ") "
    )
    from_sql = (
        "FROM master_pgx_rules r "
        "LEFT JOIN conflict_groups cg "
        "  ON cg.rel_key = COALESCE(r.release_id, -1) "
        " AND cg.g_key = UPPER(r.gene_symbol) "
        " AND cg.d_key = LOWER(BTRIM(r.drug_name)) "
        " AND cg.p_key = LOWER(BTRIM(r.allele_or_phenotype)) "
        " AND cg.as_key = COALESCE((r.condition_spec->'activityscore')::text, '') "
        f"WHERE {where_sql}"
    )

    total = (await session.execute(text(f"{cte_sql} SELECT COUNT(*) {from_sql}"), params)).scalar() or 0
    counts_rows = (
        await session.execute(
            text(
                f"""
                {cte_sql}
                SELECT
                    SUM(CASE WHEN COALESCE(r.approval_status, 'draft') = 'draft' THEN 1 ELSE 0 END) AS draft_count,
                    SUM(CASE WHEN COALESCE(r.review_status, 'pending') = 'pending' AND COALESCE(r.approval_status, 'draft') = 'draft' THEN 1 ELSE 0 END) AS pending_count,
                    SUM(CASE WHEN r.approval_status = 'approved' THEN 1 ELSE 0 END) AS approved_count,
                    SUM(CASE WHEN r.review_status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count,
                    SUM(CASE WHEN r.review_status = 'changes_requested' THEN 1 ELSE 0 END) AS changes_requested_count,
                    SUM(CASE WHEN r.approval_status = 'superseded' THEN 1 ELSE 0 END) AS superseded_count,
                    SUM(CASE WHEN COALESCE(r.needs_tier_review, FALSE) = TRUE AND COALESCE(r.approval_status, 'draft') = 'draft' THEN 1 ELSE 0 END) AS needs_tier_review_count,
                    SUM(CASE WHEN cg.g_key IS NOT NULL AND COALESCE(r.approval_status, 'draft') <> 'superseded' THEN 1 ELSE 0 END) AS conflict_count
                FROM master_pgx_rules r
                LEFT JOIN conflict_groups cg
                  ON cg.rel_key = COALESCE(r.release_id, -1)
                 AND cg.g_key = UPPER(r.gene_symbol)
                 AND cg.d_key = LOWER(BTRIM(r.drug_name))
                 AND cg.p_key = LOWER(BTRIM(r.allele_or_phenotype))
                 AND cg.as_key = COALESCE((r.condition_spec->'activityscore')::text, '')
                """
            )
        )
    ).mappings().first()

    query_params = dict(params)
    query_params["limit"] = limit
    query_params["offset"] = offset
    rows = (
        await session.execute(
            text(
                f"""
                {cte_sql}
                SELECT
                    r.id, r.rule_class, r.gene_symbol, r.allele_or_phenotype, r.drug_name,
                    r.drug_aliases, r.severity, r.action, r.rationale, r.cpic_level,
                    r.dpwg_level, r.evidence_level, r.source, r.source_authority, r.source_version,
                    r.source_passage, r.cpic_classification, r.implications, r.comments,
                    COALESCE(r.needs_tier_review, FALSE) AS needs_tier_review,
                    COALESCE(r.review_status, 'pending') AS review_status,
                    r.review_notes, r.reviewed_by, r.reviewed_at,
                    r.cpic_guideline_url, r.tier_reviewed_by, r.tier_reviewed_at,
                    r.recommendation_key, (COALESCE(r.fda_label_flag, 'none') <> 'none') AS fda_label, r.fda_label_flag, r.valid_from_partial,
                    r.approval_status, r.approved_by, r.approved_at, r.release_id,
                    r.cpic_recommendation_id, r.condition_spec,
                    cg.member_ids AS conflict_member_ids,
                    CASE WHEN cg.g_key IS NOT NULL AND COALESCE(r.approval_status, 'draft') <> 'superseded' THEN TRUE ELSE FALSE END AS is_conflict
                {from_sql}
                ORDER BY
                    CASE COALESCE(r.approval_status, 'draft') WHEN 'draft' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
                    CASE UPPER(COALESCE(r.cpic_level, ''))
                        WHEN 'A' THEN 0
                        WHEN 'A/B' THEN 1
                        WHEN 'B' THEN 2
                        WHEN 'B/C' THEN 3
                        WHEN 'C' THEN 4
                        WHEN 'D' THEN 5
                        ELSE 6
                    END,
                    CASE WHEN cg.g_key IS NOT NULL AND COALESCE(r.approval_status, 'draft') <> 'superseded' THEN 0 ELSE 1 END,
                    r.gene_symbol ASC, r.drug_name ASC, r.id ASC
                LIMIT :limit OFFSET :offset
                """
            ),
            query_params,
        )
    ).mappings().all()

    serialized_rules = []
    for r in rows:
        rec = dict(r)
        member_ids = [int(mid) for mid in (rec.pop("conflict_member_ids", None) or []) if int(mid) != int(rec["id"])]
        rec["conflict_ids"] = member_ids
        rec["approved_at"] = str(rec["approved_at"]) if rec.get("approved_at") else None
        rec["reviewed_at"] = str(rec["reviewed_at"]) if rec.get("reviewed_at") else None
        rec["tier_reviewed_at"] = str(rec["tier_reviewed_at"]) if rec.get("tier_reviewed_at") else None
        rec["is_conflict"] = bool(rec.get("is_conflict"))
        serialized_rules.append(rec)

    return {
        "success": True,
        "total": total,
        "counts": {
            "draft": int((counts_rows or {}).get("draft_count") or 0),
            "pending": int((counts_rows or {}).get("pending_count") or 0),
            "approved": int((counts_rows or {}).get("approved_count") or 0),
            "rejected": int((counts_rows or {}).get("rejected_count") or 0),
            "changes_requested": int((counts_rows or {}).get("changes_requested_count") or 0),
            "superseded": int((counts_rows or {}).get("superseded_count") or 0),
            "needs_tier_review": int((counts_rows or {}).get("needs_tier_review_count") or 0),
            "conflicts": int((counts_rows or {}).get("conflict_count") or 0),
        },
        "rules": serialized_rules,
    }


@admin_router.get("/kba/rules/{rule_id}/packet")
async def get_kba_rule_packet(
    rule_id: int,
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    org_id = admin_claims["organization_id"]
    row = (
        await session.execute(
            text(
                """
                SELECT r.*, cd.canonical_name, cd.drug_class, cd.rxnorm_cui, cd.atc_code,
                       kr.release_code, kr.clinical_validation_status
                FROM master_pgx_rules r
                LEFT JOIN canonical_drugs cd ON cd.id = r.canonical_drug_id
                LEFT JOIN knowledge_releases kr ON kr.id = r.release_id
                WHERE r.id = :rid
                """
            ),
            {"rid": rule_id},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="PGx rule not found.")

    conflicts = (
        await session.execute(
            text(
                """
                SELECT id, gene_symbol, drug_name, allele_or_phenotype, recommendation_key,
                       severity, classification, approval_status, review_status,
                       source_authority, source_version, action, cpic_level
                FROM master_pgx_rules
                WHERE id <> :rid
                  AND UPPER(gene_symbol) = UPPER(:gene)
                  AND LOWER(BTRIM(drug_name)) = LOWER(BTRIM(:drug))
                  AND LOWER(BTRIM(allele_or_phenotype)) = LOWER(BTRIM(:pheno))
                  AND COALESCE(approval_status, 'draft') <> 'superseded'
                ORDER BY id ASC
                """
            ),
            {
                "rid": rule_id,
                "gene": row["gene_symbol"],
                "drug": row["drug_name"],
                "pheno": row["allele_or_phenotype"],
            },
        )
    ).mappings().all()

    cpic_ev = (
        await session.execute(
            text(
                """
                SELECT id, gene, drug, guideline, cpic_level, clinpgx_level_of_evidence,
                       pgx_on_fda_label, cpic_publications_pmid
                FROM cpic_genes_drugs
                WHERE UPPER(gene) = UPPER(:gene)
                  AND LOWER(drug) = LOWER(:drug)
                ORDER BY id ASC
                """
            ),
            {"gene": row["gene_symbol"], "drug": row["drug_name"]},
        )
    ).mappings().all()

    audit_rows = (
        await session.execute(
            text(
                """
                SELECT id, action, details, user_identity, record_id, timestamp
                FROM clinical_audit_logs
                WHERE organization_id = :oid
                  AND record_id = :rid_str
                  AND action LIKE 'PGX_RULE_%'
                ORDER BY id DESC
                LIMIT 50
                """
            ),
            {"oid": org_id, "rid_str": str(rule_id)},
        )
    ).mappings().all()

    curation_rows = (
        await session.execute(
            text(
                """
                SELECT id, drug_name, legacy_gene, source, pharmacologist_decision, reference, created_at
                FROM drug_gene_curation_audit
                WHERE reference LIKE :ref_pat
                ORDER BY id DESC
                LIMIT 50
                """
            ),
            {"ref_pat": f"%rule_id={rule_id}%"},
        )
    ).mappings().all()

    rule_dict = dict(row)
    for dt_k in ("approved_at", "reviewed_at", "tier_reviewed_at", "retrieved_at", "created_at"):
        if rule_dict.get(dt_k) is not None:
            rule_dict[dt_k] = str(rule_dict[dt_k])

    return {
        "success": True,
        "rule": rule_dict,
        "conflicting_rules": [dict(c) for c in conflicts],
        "cpic_evidence": [dict(e) for e in cpic_ev],
        "audit_entries": [
            {**dict(a), "timestamp": str(a["timestamp"]) if a.get("timestamp") else None}
            for a in audit_rows
        ],
        "curation_audit": [
            {**dict(ca), "created_at": str(ca["created_at"]) if ca.get("created_at") else None}
            for ca in curation_rows
        ],
    }


@admin_router.post("/kba/rules/{rule_id}/approve")
async def approve_kba_rule(
    rule_id: int,
    payload: AdminRuleDecisionRequest = AdminRuleDecisionRequest(),
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    approver = _require_named_pharmacologist(admin_claims, "Rule approval")
    admin_id = int(admin_claims["sub"])
    org_id = admin_claims["organization_id"]

    row = (
        await session.execute(
            text("SELECT * FROM master_pgx_rules WHERE id = :rid"),
            {"rid": rule_id},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="PGx rule not found.")

    # master_pgx_rules carries source_authority, not license_id; resolve the
    # license through data_source_licenses on source_authority/source_key.
    _src_auth = str(row.get("source_authority") or "").strip()
    license_row = (
        await session.execute(
            text(
                """
                SELECT status
                FROM data_source_licenses
                WHERE lower(source_authority) = lower(:src) OR source_key = lower(:src)
                ORDER BY id
                LIMIT 1
                """
            ),
            {"src": _src_auth},
        )
    ).mappings().first() if _src_auth else None
    if not license_row or license_row.get("status") != "stated":
        raise HTTPException(
            status_code=409,
            detail={
                "code": "RULE_LICENSE_UNRESOLVED",
                "message": "This rule cannot be approved while its source license is missing or unstated.",
                "action": "Ask data governance or counsel to resolve the source license before clinical approval.",
            },
        )

    rec_key_norm: Optional[str] = None
    if payload.recommendation_key is not None and payload.recommendation_key.strip():
        rec_key_norm = payload.recommendation_key.strip().upper()
        if rec_key_norm not in _VALID_RECOMMENDATION_KEYS:
            raise HTTPException(
                status_code=422,
                detail=f"Invalid recommendation_key '{rec_key_norm}'. Allowed: {sorted(_VALID_RECOMMENDATION_KEYS)}.",
            )
    elif not str(row.get("recommendation_key") or "").strip():
        raise HTTPException(
            status_code=422,
            detail="This draft rule has no recommendation_key assigned; supply a valid recommendation_key before approving.",
        )

    notes = (payload.review_notes or payload.reason or "").strip() or None
    update_params: dict[str, object] = {
        "rid": rule_id,
        "approver": approver,
        "notes": notes,
    }
    extra_sets = []
    if rec_key_norm is not None:
        update_params["rec_key"] = rec_key_norm
        extra_sets.append("recommendation_key = :rec_key")
    if payload.valid_from_partial is not None:
        update_params["vfp"] = bool(payload.valid_from_partial)
        extra_sets.append("valid_from_partial = :vfp")
    extra_sql = (", " + ", ".join(extra_sets)) if extra_sets else ""

    await session.execute(
        text(
            f"""
            UPDATE master_pgx_rules
            SET approval_status = 'approved',
                approved_by = :approver,
                approved_at = CURRENT_TIMESTAMP,
                review_status = 'approved',
                review_notes = COALESCE(:notes, review_notes),
                reviewed_by = :approver,
                reviewed_at = CURRENT_TIMESTAMP,
                tier_reviewed_by = :approver,
                tier_reviewed_at = CURRENT_TIMESTAMP,
                needs_tier_review = FALSE
                {extra_sql}
            WHERE id = :rid
            """
        ),
        update_params,
    )
    reason_note = f" Note: {notes}" if notes else ""
    effective_key = rec_key_norm or row.get("recommendation_key") or row.get("severity")
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'PGX_RULE_APPROVED', :details, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "details": (
                f"Approved PGx rule #{rule_id} ({row['gene_symbol']} / {row['drug_name']} / "
                f"{row['allele_or_phenotype']} -> {effective_key}).{reason_note}"
            ),
            "actor": str(admin_id),
            "rid": str(rule_id),
        },
    )
    await session.execute(
        text(
            "INSERT INTO drug_gene_curation_audit "
            "(drug_name, legacy_gene, source, pharmacologist_decision, reference) "
            "VALUES (:drug_name, :gene, :source, :decision, :reference)"
        ),
        {
            "drug_name": row["drug_name"],
            "gene": row["gene_symbol"],
            "source": row.get("source_authority") or row.get("source") or "master_pgx_rules",
            "decision": f"APPROVED by {approver} (key={effective_key}){reason_note}",
            "reference": f"rule_id={rule_id}; release_id={row.get('release_id')}",
        },
    )
    await session.commit()
    updated = (
        await session.execute(text("SELECT * FROM master_pgx_rules WHERE id = :rid"), {"rid": rule_id})
    ).mappings().first()
    u_dict = dict(updated)
    for dt_k in ("approved_at", "reviewed_at", "tier_reviewed_at", "retrieved_at", "created_at"):
        if u_dict.get(dt_k) is not None:
            u_dict[dt_k] = str(u_dict[dt_k])
    return {
        "success": True,
        "rule": u_dict,
    }


async def _record_single_rule_review_status(
    *,
    rule_id: int,
    target_review_status: str,
    audit_action: str,
    payload: AdminRuleDecisionRequest,
    session: AsyncSession,
    admin_claims: dict,
) -> dict:
    _require_named_pharmacologist(admin_claims, "Rule review")
    admin_id = int(admin_claims["sub"])
    org_id = admin_claims["organization_id"]
    actor = str(admin_claims.get("email") or admin_claims.get("name") or admin_id)
    notes = (payload.review_notes or payload.reason or "").strip()
    if not notes:
        raise HTTPException(
            status_code=422,
            detail=f"Reviewer notes are required when setting review_status='{target_review_status}'.",
        )

    row = (
        await session.execute(
            text("SELECT * FROM master_pgx_rules WHERE id = :rid"),
            {"rid": rule_id},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="PGx rule not found.")

    await session.execute(
        text(
            """
            UPDATE master_pgx_rules
            SET approval_status = 'draft',
                review_status = :rstatus,
                review_notes = :notes,
                reviewed_by = :actor,
                reviewed_at = CURRENT_TIMESTAMP
            WHERE id = :rid
            """
        ),
        {
            "rid": rule_id,
            "rstatus": target_review_status,
            "notes": notes,
            "actor": actor,
        },
    )
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, :action, :details, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "action": audit_action,
            "details": (
                f"{target_review_status.upper()} PGx rule #{rule_id} ({row['gene_symbol']} / {row['drug_name']} / "
                f"{row['allele_or_phenotype']}): {notes}"
            ),
            "actor": str(admin_id),
            "rid": str(rule_id),
        },
    )
    await session.execute(
        text(
            "INSERT INTO drug_gene_curation_audit "
            "(drug_name, legacy_gene, source, pharmacologist_decision, reference) "
            "VALUES (:drug_name, :gene, :source, :decision, :reference)"
        ),
        {
            "drug_name": row["drug_name"],
            "gene": row["gene_symbol"],
            "source": row.get("source_authority") or row.get("source") or "master_pgx_rules",
            "decision": f"{target_review_status.upper()} by {actor}: {notes}",
            "reference": f"rule_id={rule_id}; release_id={row.get('release_id')}",
        },
    )
    await session.commit()
    updated = (
        await session.execute(text("SELECT * FROM master_pgx_rules WHERE id = :rid"), {"rid": rule_id})
    ).mappings().first()
    u_dict = dict(updated)
    for dt_k in ("approved_at", "reviewed_at", "tier_reviewed_at", "retrieved_at", "created_at"):
        if u_dict.get(dt_k) is not None:
            u_dict[dt_k] = str(u_dict[dt_k])
    return {"success": True, "rule": u_dict}


@admin_router.post("/kba/rules/{rule_id}/reject")
async def reject_kba_rule(
    rule_id: int,
    payload: AdminRuleDecisionRequest = AdminRuleDecisionRequest(),
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    return await _record_single_rule_review_status(
        rule_id=rule_id,
        target_review_status="rejected",
        audit_action="PGX_RULE_REJECTED",
        payload=payload,
        session=session,
        admin_claims=admin_claims,
    )


@admin_router.post("/kba/rules/{rule_id}/request-change")
async def request_change_kba_rule(
    rule_id: int,
    payload: AdminRuleDecisionRequest = AdminRuleDecisionRequest(),
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    return await _record_single_rule_review_status(
        rule_id=rule_id,
        target_review_status="changes_requested",
        audit_action="PGX_RULE_CHANGE_REQUESTED",
        payload=payload,
        session=session,
        admin_claims=admin_claims,
    )


@admin_router.post("/kba/rules/{rule_id}/supersede")
async def supersede_kba_rule(
    rule_id: int,
    payload: AdminRuleDecisionRequest = AdminRuleDecisionRequest(),
    session: AsyncSession = Depends(get_db),
    admin_claims: dict = Depends(require_admin),
):
    actor = _require_named_pharmacologist(admin_claims, "Rule supersession")
    admin_id = int(admin_claims["sub"])
    org_id = admin_claims["organization_id"]

    row = (
        await session.execute(
            text("SELECT * FROM master_pgx_rules WHERE id = :rid"),
            {"rid": rule_id},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="PGx rule not found.")

    await session.execute(
        text(
            """
            UPDATE master_pgx_rules
            SET approval_status = 'superseded',
                valid_from_partial = FALSE
            WHERE id = :rid
            """
        ),
        {"rid": rule_id},
    )
    reason_note = f" Reason: {payload.reason.strip()}" if payload.reason and payload.reason.strip() else ""
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'PGX_RULE_SUPERSEDED', :details, :actor, :rid)"
        ),
        {
            "oid": org_id,
            "details": (
                f"Superseded PGx rule #{rule_id} ({row['gene_symbol']} / {row['drug_name']} / "
                f"{row['allele_or_phenotype']}).{reason_note}"
            ),
            "actor": str(admin_id),
            "rid": str(rule_id),
        },
    )
    await session.execute(
        text(
            "INSERT INTO drug_gene_curation_audit "
            "(drug_name, legacy_gene, source, pharmacologist_decision, reference) "
            "VALUES (:drug_name, :gene, :source, :decision, :reference)"
        ),
        {
            "drug_name": row["drug_name"],
            "gene": row["gene_symbol"],
            "source": row.get("source_authority") or row.get("source") or "master_pgx_rules",
            "decision": f"SUPERSEDED by {actor}{reason_note}",
            "reference": f"rule_id={rule_id}; release_id={row.get('release_id')}",
        },
    )
    await session.commit()
    updated = (
        await session.execute(text("SELECT * FROM master_pgx_rules WHERE id = :rid"), {"rid": rule_id})
    ).mappings().first()
    return {
        "success": True,
        "rule": {
            **dict(updated),
            "approved_at": str(updated["approved_at"]) if updated.get("approved_at") else None,
        },
    }

@router.post("/register-patient")
async def register_patient(
    payload: PatientRegistrationRequest,
    claims: dict = Depends(require_module("demographics")),
    session: AsyncSession = Depends(get_db),
):
    if not payload.name or not payload.name.strip():
        raise HTTPException(status_code=400, detail="Patient / Hospital Name is required.")

    user_id = int(claims["sub"])
    org_id = claims["organization_id"]

    existing_res = await session.execute(
        text(
            """
            SELECT id FROM patient_registrations
            WHERE user_id = :uid AND organization_id = :org_id AND LOWER(name) = LOWER(:n)
            ORDER BY id DESC LIMIT 1
            """
        ),
        {"uid": user_id, "org_id": org_id, "n": payload.name.strip()},
    )
    existing = existing_res.mappings().first()
    values = {
        "uid": user_id,
        "org_id": org_id,
        "rt": payload.registration_type,
        "n": payload.name.strip(),
        "dob": payload.dob,
        "dob_p": payload.date_of_birth_partial,
        "age": payload.age,
        "age_v": payload.age_value,
        "age_u": payload.age_unit or "years",
        "g": payload.gender,
        "sab": payload.sex_at_birth,
        "gid": payload.gender_identity,
        "h": payload.height,
        "w": payload.weight,
        "addr": payload.address,
        "bp": payload.blood_pressure,
        "lp": payload.lipid_profile,
        "sl": payload.sugar_levels,
        "temp": payload.temperature,
    }
    if existing:
        res = await session.execute(
            text(
                """
                UPDATE patient_registrations
                SET registration_type = :rt, dob = :dob, date_of_birth_partial = :dob_p,
                    age = :age, age_value = :age_v, age_unit = :age_u,
                    gender = :g, sex_at_birth = :sab, gender_identity = :gid,
                    height = :h, weight = :w, address = :addr, blood_pressure = :bp,
                    lipid_profile = :lp, sugar_levels = :sl, temperature = :temp
                WHERE id = :id AND user_id = :uid AND organization_id = :org_id
                RETURNING *
                """
            ),
            {**values, "id": existing["id"]},
        )
    else:
        res = await session.execute(
            text(
                """
                INSERT INTO patient_registrations (
                    user_id, organization_id, registration_type, name, dob, date_of_birth_partial,
                    age, age_value, age_unit, gender, sex_at_birth, gender_identity,
                    height, weight, address, blood_pressure, lipid_profile, sugar_levels, temperature
                )
                VALUES (
                    :uid, :org_id, :rt, :n, :dob, :dob_p,
                    :age, :age_v, :age_u, :g, :sab, :gid,
                    :h, :w, :addr, :bp, :lp, :sl, :temp
                )
                RETURNING *
                """
            ),
            values,
        )
    reg_row = dict(res.mappings().first())
    cp_id = reg_row.get("clinical_patient_id")
    raw_gender = (payload.gender or payload.sex_at_birth or "Unknown").strip().capitalize()
    norm_gender = raw_gender if raw_gender in {"Male", "Female", "Other", "Unknown"} else "Unknown"
    norm_dob = (payload.dob or "").strip() or None
    if cp_id:
        await session.execute(
            text(
                """
                UPDATE clinical_patients
                SET name = :n, gender = :g,
                    sex_at_birth = COALESCE(:sab, sex_at_birth),
                    gender_identity = COALESCE(:gid, gender_identity),
                    date_of_birth_partial = COALESCE(:dob_p, date_of_birth_partial),
                    age_value = COALESCE(:age_v, age_value),
                    age_unit = COALESCE(:age_u, age_unit),
                    date_of_birth_date = CASE WHEN :dob ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN CAST(:dob AS DATE) ELSE date_of_birth_date END,
                    primary_diagnosis = COALESCE(:addr, primary_diagnosis),
                    updated_at = NOW()
                WHERE id = :cpid AND organization_id = :org_id
                """
            ),
            {
                "n": payload.name.strip(),
                "g": norm_gender,
                "sab": payload.sex_at_birth,
                "gid": payload.gender_identity,
                "dob_p": payload.date_of_birth_partial,
                "age_v": payload.age_value,
                "age_u": payload.age_unit or "years",
                "dob": norm_dob,
                "addr": payload.address,
                "cpid": cp_id,
                "org_id": org_id,
            },
        )
    else:
        cp_id = f"pt-reg-{reg_row['id']}"
        mrn_val = f"REG-{org_id[:8].upper()}-{reg_row['id']}"
        await session.execute(
            text(
                """
                INSERT INTO clinical_patients (
                    id, organization_id, mrn, name, gender, sex_at_birth, gender_identity,
                    date_of_birth_date, date_of_birth_partial, age_value, age_unit,
                    primary_diagnosis, status, consent_status
                )
                VALUES (
                    :cpid, :org_id, :mrn, :n, :g, :sab, :gid,
                    CASE WHEN :dob ~ '^\\d{4}-\\d{2}-\\d{2}$' THEN CAST(:dob AS DATE) ELSE NULL END,
                    :dob_p, :age_v, :age_u,
                    :addr, 'Active', 'Not recorded'
                )
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    gender = EXCLUDED.gender,
                    sex_at_birth = COALESCE(EXCLUDED.sex_at_birth, clinical_patients.sex_at_birth),
                    gender_identity = COALESCE(EXCLUDED.gender_identity, clinical_patients.gender_identity),
                    date_of_birth_partial = COALESCE(EXCLUDED.date_of_birth_partial, clinical_patients.date_of_birth_partial),
                    age_value = COALESCE(EXCLUDED.age_value, clinical_patients.age_value),
                    age_unit = COALESCE(EXCLUDED.age_unit, clinical_patients.age_unit),
                    updated_at = NOW()
                """
            ),
            {
                "cpid": cp_id,
                "org_id": org_id,
                "mrn": mrn_val,
                "n": payload.name.strip(),
                "g": norm_gender,
                "sab": payload.sex_at_birth,
                "gid": payload.gender_identity,
                "dob": norm_dob,
                "dob_p": payload.date_of_birth_partial,
                "age_v": payload.age_value,
                "age_u": payload.age_unit or "years",
                "addr": payload.address,
            },
        )
        await session.execute(
            text("UPDATE patient_registrations SET clinical_patient_id = :cpid WHERE id = :rid"),
            {"cpid": cp_id, "rid": reg_row["id"]},
        )
        reg_row["clinical_patient_id"] = cp_id

    if cp_id and (payload.height is not None or payload.weight is not None):
        await session.execute(
            text(
                """
                INSERT INTO patient_vitals_measurements (
                    organization_id, patient_id, weight_kg, height_cm
                )
                VALUES (:org_id, :cpid, :w, :h)
                """
            ),
            {"org_id": org_id, "cpid": cp_id, "w": payload.weight, "h": payload.height},
        )

    consent_status = None
    if payload.grant_pgx_consent and cp_id:
        await record_consent_async(
            session,
            organization_id=org_id,
            patient_id=cp_id,
            scope="pgx_analysis",
            action="granted",
            consent_version=payload.consent_version or "v1.0",
            actor_user_id=user_id,
            actor_identity=str(claims.get("email") or user_id),
            reason="Recorded during patient registration.",
        )
        consent_status = "Granted"
    else:
        c_row = (
            await session.execute(
                text("SELECT consent_status FROM clinical_patients WHERE id = :cpid AND organization_id = :org_id LIMIT 1"),
                {"cpid": cp_id, "org_id": org_id},
            )
        ).mappings().first()
        consent_status = (c_row or {}).get("consent_status") or "Not recorded"

    reg_row["consent_status"] = consent_status
    await session.commit()

    return {
        "success": True,
        "clinical_patient_id": cp_id,
        "consent_status": consent_status,
        "registration": reg_row,
    }

@router.get("/patient-info")
async def get_patient_info(
    user_id: Optional[int] = Query(None),
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    del user_id
    token_user_id = int(claims["sub"])
    org_id = claims["organization_id"]
    reg_row = (
        await session.execute(
            text(
                "SELECT * FROM patient_registrations "
                "WHERE user_id = :uid AND organization_id = :org_id ORDER BY id DESC LIMIT 1"
            ),
            {"uid": token_user_id, "org_id": org_id},
        )
    ).mappings().first()

    if not reg_row:
        return {"success": False, "registration": None}

    return {
        "success": True,
        "registration": dict(reg_row),
    }

@router.get("/patient-list")
async def get_patient_list(
    user_id: Optional[int] = Query(None),
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    del user_id
    token_user_id = int(claims["sub"])
    org_id = claims["organization_id"]
    rows = (
        await session.execute(
            text(
                """
                SELECT pr.id, pr.user_id, pr.organization_id, pr.clinical_patient_id, pr.registration_type,
                       pr.name, pr.dob, pr.age, pr.gender, pr.height, pr.weight, pr.address,
                       pr.blood_pressure, pr.lipid_profile, pr.sugar_levels, pr.temperature, pr.created_at,
                       cp.mrn AS mrn,
                       COALESCE(cp.consent_status, 'Not recorded') AS consent_status,
                       cp.consent_version AS consent_version
                FROM patient_registrations pr
                LEFT JOIN clinical_patients cp ON cp.id = pr.clinical_patient_id AND cp.organization_id = pr.organization_id
                WHERE pr.user_id = :uid AND pr.organization_id = :org_id
                UNION ALL
                SELECT NULL AS id, :uid AS user_id, cp.organization_id, cp.id AS clinical_patient_id, 'patient' AS registration_type,
                       cp.name, cp.date_of_birth_date::TEXT AS dob, cp.age, cp.gender, cp.height_cm AS height, cp.weight_kg AS weight,
                       COALESCE(med.drug_name, cp.primary_diagnosis) AS address,
                       NULL AS blood_pressure, NULL AS lipid_profile, NULL AS sugar_levels, NULL AS temperature, cp.created_at,
                       cp.mrn, COALESCE(cp.consent_status, 'Not recorded') AS consent_status, cp.consent_version
                FROM v_clinical_patients_compat cp
                LEFT JOIN LATERAL (
                    SELECT drug_name FROM clinical_medication_list m
                    WHERE m.patient_id = cp.id AND m.organization_id = cp.organization_id AND COALESCE(m.is_active, TRUE)
                    ORDER BY m.id DESC LIMIT 1
                ) med ON TRUE
                WHERE cp.organization_id = :org_id
                  AND COALESCE(cp.is_demo, FALSE) = FALSE
                  AND NOT EXISTS (
                      SELECT 1 FROM patient_registrations pr2
                      WHERE pr2.clinical_patient_id = cp.id AND pr2.organization_id = cp.organization_id
                  )
                ORDER BY created_at DESC NULLS LAST, name ASC
                """
            ),
            {"uid": token_user_id, "org_id": org_id},
        )
    ).mappings().all()
    return {"success": True, "patients": [dict(row) for row in rows]}
