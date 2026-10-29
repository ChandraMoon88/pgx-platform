"""
Auth & User Access Control Endpoints for PostgreSQL persistence.

  POST /api/auth/signup
  POST /api/auth/login
  GET  /api/admin/users
  PUT  /api/admin/users/{user_id}/permissions
  POST /api/auth/register-patient
  GET  /api/auth/patient-info?user_id=...
"""
import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.config import get_settings
from app.security import create_access_token, hash_password, require_admin, require_user, verify_password
from app.schemas import (
    LoginRequest,
    PatientRegistrationRequest,
    SignupRequest,
    UserCreateRequest,
    UserPermissionUpdate,
    UserQuotaUpdate,
    UserRoleUpdate,
    UserStatusUpdate,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
admin_router = APIRouter(
    prefix="/api/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)
logger = logging.getLogger(__name__)
REPORT_LIMIT = 5


def _parse_allowed_modules(raw_val: Optional[str], role: str) -> list[str]:
    if role == "admin":
        return ["all"]
    if not raw_val:
        return ["prescription", "gene_to_drug"]
    try:
        parsed = json.loads(raw_val)
        if isinstance(parsed, list):
            return parsed
        return ["prescription", "gene_to_drug"]
    except Exception:
        return ["prescription", "gene_to_drug"]


@router.post("/signup", status_code=status.HTTP_201_CREATED)
async def signup(payload: SignupRequest, session: AsyncSession = Depends(get_db)):
    email = payload.email.strip().lower()
    name = payload.name.strip()
    password = payload.password
    mobile = (payload.mobile or "").strip()
    address = (payload.address or "").strip()
    user_type = payload.user_type or "patient"

    if not email or not password or not name:
        raise HTTPException(status_code=400, detail="Name, email, and password are required.")

    # Check if user already exists
    existing = (
        await session.execute(
            text("SELECT id FROM users WHERE email = :e LIMIT 1"),
            {"e": email},
        )
    ).mappings().first()

    if existing:
        raise HTTPException(
            status_code=400,
            detail="An account with this email address already exists. Please log in.",
        )

    default_modules = ["prescription", "gene_to_drug"]
    default_modules_json = json.dumps(default_modules)

    insert_res = await session.execute(
        text(
            """
            INSERT INTO users (name, email, password_hash, user_type, mobile, address, role, allowed_modules)
            VALUES (:name, :email, :pwd, :ut, :mobile, :addr, 'user', :modules)
            RETURNING id, name, email, user_type, mobile, address, role, allowed_modules, created_at
            """
        ),
        {
            "name": name,
            "email": email,
            "pwd": hash_password(password),
            "ut": user_type,
            "mobile": mobile,
            "addr": address,
            "modules": default_modules_json,
        },
    )
    user_row = insert_res.mappings().first()
    await session.commit()

    user_dict = dict(user_row)
    access_token = create_access_token(user_id=user_dict["id"], role="user")
    return {
        "success": True,
        "message": "User registered successfully with standard clinical access.",
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user_dict["id"],
            "name": user_dict["name"],
            "email": user_dict["email"],
            "mobile": user_dict["mobile"],
            "address": user_dict["address"],
            "role": user_dict["role"],
            "allowed_modules": default_modules,
            "analysis_count": 0,
            "analysis_limit": REPORT_LIMIT,
        },
    }


@router.post("/login")
async def login(payload: LoginRequest, session: AsyncSession = Depends(get_db)):
    email = payload.email.strip().lower()
    password = payload.password

    if not email:
        raise HTTPException(status_code=400, detail="Email is required.")

    row = (
        await session.execute(
            text("SELECT * FROM users WHERE email = :e LIMIT 1"),
            {"e": email},
        )
    ).mappings().first()

    if not row:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    user_dict = dict(row)
    if user_dict.get("is_active") is False:
        raise HTTPException(status_code=403, detail="This account is deactivated.")

    stored_hash = user_dict.get("password_hash")
    valid, migrate_plaintext = verify_password(password, stored_hash)
    if not valid:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if migrate_plaintext:
        await session.execute(
            text("UPDATE users SET password_hash = :pwd WHERE id = :uid"),
            {"pwd": hash_password(password), "uid": user_dict["id"]},
        )
        await session.commit()

    user_id = user_dict["id"]
    role = user_dict.get("role") or "user"
    allowed_modules = _parse_allowed_modules(user_dict.get("allowed_modules"), role)

    # Check if patient registration exists for this user
    reg_row = (
        await session.execute(
            text("SELECT * FROM patient_registrations WHERE user_id = :uid ORDER BY id DESC LIMIT 1"),
            {"uid": user_id},
        )
    ).mappings().first()

    reg_dict = dict(reg_row) if reg_row else None

    access_token = create_access_token(user_id=user_id, role=role)
    return {
        "success": True,
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "name": user_dict.get("name") or email.split("@")[0].capitalize(),
            "email": user_dict["email"],
            "mobile": user_dict.get("mobile") or "",
            "address": user_dict.get("address") or "",
            "role": role,
            "allowed_modules": allowed_modules,
            "analysis_count": user_dict.get("analysis_count") or 0,
            "analysis_limit": user_dict.get("analysis_limit") or REPORT_LIMIT,
        },
        "registration": reg_dict,
    }


@router.get("/quota")
async def get_user_quota(
    user_id: int = Query(...),
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    """Fetches the current analysis quota and usage for a given user."""
    if int(claims["sub"]) != user_id and claims.get("role") != "admin":
        raise HTTPException(status_code=403, detail="You may only access your own quota.")
    row = (
        await session.execute(
            text("SELECT id, role, analysis_count, analysis_limit, is_active FROM users WHERE id = :uid"),
            {"uid": user_id},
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
        "user_id": user_id,
        "role": role,
        "analysis_count": count,
        "analysis_limit": limit,
        "remaining": max(0, limit - count) if role != "admin" else 999999,
    }


# ---------------------------------------------------------------------------
# Admin Access Control & Rights Management Endpoints
# ---------------------------------------------------------------------------

@admin_router.get("/users")
async def list_users(session: AsyncSession = Depends(get_db)):
    """List registered users together with their account-owned patient profiles."""
    res = await session.execute(
        text(
            """
            SELECT
                u.id, u.name, u.email, u.mobile, u.address, u.role,
                u.allowed_modules, u.analysis_count, u.analysis_limit,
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
            LEFT JOIN patient_registrations AS p ON p.user_id = u.id
            GROUP BY u.id
            ORDER BY u.id ASC
            """
        )
    )
    users = []
    for r in res.mappings().all():
        u = dict(r)
        role = u.get("role") or "user"
        u["allowed_modules"] = _parse_allowed_modules(u.get("allowed_modules"), role)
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


@admin_router.put("/users/{user_id}/permissions")
async def update_user_permissions(
    user_id: int,
    payload: UserPermissionUpdate,
    session: AsyncSession = Depends(get_db),
):
    """Admin updates the module access rights for a specific user."""
    user_row = (
        await session.execute(
            text("SELECT id, email, role FROM users WHERE id = :uid"),
            {"uid": user_id},
        )
    ).mappings().first()

    if not user_row:
        raise HTTPException(status_code=404, detail="User not found.")

    modules_json = json.dumps(payload.allowed_modules)
    await session.execute(
        text("UPDATE users SET allowed_modules = :mod WHERE id = :uid"),
        {"mod": modules_json, "uid": user_id},
    )
    await session.commit()

    return {
        "success": True,
        "user_id": user_id,
        "allowed_modules": payload.allowed_modules,
        "message": "User permissions updated successfully.",
    }


@admin_router.post("/users/{user_id}/reset-quota")
async def reset_user_quota(user_id: int, session: AsyncSession = Depends(get_db)):
    """Admin resets a user's pharmacogenomic analysis quota back to 0."""
    user_row = (
        await session.execute(
            text("SELECT id, email FROM users WHERE id = :uid"),
            {"uid": user_id},
        )
    ).mappings().first()

    if not user_row:
        raise HTTPException(status_code=404, detail="User not found.")

    await session.execute(
        text("UPDATE users SET analysis_count = 0 WHERE id = :uid"),
        {"uid": user_id},
    )
    await session.commit()

    return {
        "success": True,
        "user_id": user_id,
        "analysis_count": 0,
        "message": "User analysis quota has been successfully reset to 0.",
    }


@admin_router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(payload: UserCreateRequest, session: AsyncSession = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = (await session.execute(
        text("SELECT id FROM users WHERE email = :email"), {"email": email}
    )).mappings().first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    result = await session.execute(
        text(
            """
            INSERT INTO users (name, email, password_hash, role, allowed_modules,
                               analysis_limit, is_active)
            VALUES (:name, :email, :password_hash, :role, :allowed_modules,
                    :analysis_limit, TRUE)
            RETURNING id, name, email, role, analysis_limit, is_active, created_at
            """
        ),
        {
            "name": payload.name.strip(),
            "email": email,
            "password_hash": hash_password(payload.password),
            "role": payload.role,
            "allowed_modules": json.dumps(["all"] if payload.role == "admin" else ["gene_to_drug"]),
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
    if int(admin_claims["sub"]) == user_id and payload.role != "admin":
        raise HTTPException(status_code=400, detail="You cannot remove your own admin role.")
    result = await session.execute(
        text("UPDATE users SET role = :role, allowed_modules = CASE WHEN :role = 'admin' THEN '[\"all\"]' ELSE allowed_modules END WHERE id = :id RETURNING id, role"),
        {"role": payload.role, "id": user_id},
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found.")
    await session.commit()
    return {"success": True, "user": dict(row)}


@admin_router.patch("/users/{user_id}/status")
async def update_user_status(
    user_id: int,
    payload: UserStatusUpdate,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    if int(admin_claims["sub"]) == user_id and not payload.is_active:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own account.")
    result = await session.execute(
        text("UPDATE users SET is_active = :is_active WHERE id = :id RETURNING id, is_active"),
        {"is_active": payload.is_active, "id": user_id},
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found.")
    await session.commit()
    return {"success": True, "user": dict(row)}


@admin_router.patch("/users/{user_id}/quota")
async def update_user_quota(
    user_id: int,
    payload: UserQuotaUpdate,
    session: AsyncSession = Depends(get_db),
):
    result = await session.execute(
        text("UPDATE users SET analysis_limit = :limit WHERE id = :id RETURNING id, analysis_limit"),
        {"limit": payload.analysis_limit, "id": user_id},
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found.")
    await session.commit()
    return {"success": True, "user": dict(row)}


@admin_router.delete("/users/{user_id}")
async def delete_user(
    user_id: int,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    if int(admin_claims["sub"]) == user_id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account.")
    result = await session.execute(
        text("DELETE FROM users WHERE id = :id RETURNING id"), {"id": user_id}
    )
    row = result.mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="User not found.")
    await session.commit()
    return {"success": True, "user_id": user_id}


@admin_router.get("/health")
async def admin_health(session: AsyncSession = Depends(get_db)):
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
    settings = get_settings()
    return {
        "success": True,
        "gemini_configured": bool(settings.gemini_key),
        "db_ok": True,
        **metrics,
    }


# ---------------------------------------------------------------------------
# Patient Registration Endpoints (Legacy compatibility)
# ---------------------------------------------------------------------------

@router.post("/register-patient")
async def register_patient(
    payload: PatientRegistrationRequest,
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    if not payload.name or not payload.name.strip():
        raise HTTPException(status_code=400, detail="Patient / Hospital Name is required.")

    user_id = int(claims["sub"])
    if payload.user_id is not None and payload.user_id != user_id and claims.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Patient profiles must belong to your account.")

    existing_res = await session.execute(
        text(
            """
            SELECT id FROM patient_registrations
            WHERE user_id = :uid AND LOWER(name) = LOWER(:n)
            ORDER BY id DESC LIMIT 1
            """
        ),
        {"uid": user_id, "n": payload.name.strip()},
    )
    existing = existing_res.mappings().first()
    values = {
        "uid": user_id,
        "rt": payload.registration_type,
        "n": payload.name.strip(),
        "dob": payload.dob,
        "age": payload.age,
        "g": payload.gender,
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
                SET registration_type = :rt, dob = :dob, age = :age, gender = :g,
                    height = :h, weight = :w, address = :addr, blood_pressure = :bp,
                    lipid_profile = :lp, sugar_levels = :sl, temperature = :temp
                WHERE id = :id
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
                    user_id, registration_type, name, dob, age, gender, height, weight,
                    address, blood_pressure, lipid_profile, sugar_levels, temperature
                )
                VALUES (
                    :uid, :rt, :n, :dob, :age, :g, :h, :w,
                    :addr, :bp, :lp, :sl, :temp
                )
                RETURNING *
                """
            ),
            values,
        )
    reg_row = res.mappings().first()
    await session.commit()

    return {
        "success": True,
        "registration": dict(reg_row),
    }


@router.get("/patient-info")
async def get_patient_info(
    user_id: int = Query(...),
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    if int(claims["sub"]) != user_id and claims.get("role") != "admin":
        raise HTTPException(status_code=403, detail="You may only access your own patients.")
    reg_row = (
        await session.execute(
            text("SELECT * FROM patient_registrations WHERE user_id = :uid ORDER BY id DESC LIMIT 1"),
            {"uid": user_id},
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
    user_id: int = Query(...),
    claims: dict = Depends(require_user),
    session: AsyncSession = Depends(get_db),
):
    """Return every saved patient profile belonging to the requested account."""
    if int(claims["sub"]) != user_id and claims.get("role") != "admin":
        raise HTTPException(status_code=403, detail="You may only access your own patients.")
    rows = (
        await session.execute(
            text(
                """
                SELECT id, user_id, registration_type, name, dob, age, gender,
                       height, weight, address, blood_pressure, lipid_profile,
                       sugar_levels, temperature, created_at
                FROM patient_registrations
                WHERE user_id = :uid
                ORDER BY created_at DESC, id DESC
                """
            ),
            {"uid": user_id},
        )
    ).mappings().all()
    return {"success": True, "patients": [dict(row) for row in rows]}
