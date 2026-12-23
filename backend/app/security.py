import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import secrets
import struct
import time
from typing import Any, Callable

import bcrypt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from jwt import InvalidTokenError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db, set_session_org_id
from app.modules import PLATFORM_MODULES, normalize_module_keys
from app.services.crypto_service import decrypt_text_if_configured

bearer_scheme = HTTPBearer(auto_error=False)
ACCESS_COOKIE_NAME = "pgx_access_token"
REFRESH_COOKIE_NAME = "pgx_refresh_token"


def hash_password(password: str) -> str:
    raw = (password or "").encode("utf-8")
    if len(raw) > 72:
        raise ValueError("Password exceeds 72-byte maximum length.")
    return bcrypt.hashpw(raw, bcrypt.gensalt()).decode("ascii")


def verify_password(password: str, stored_value: str | None) -> bool:
    if not stored_value or not stored_value.startswith(("$2a$", "$2b$", "$2y$")):
        return False
    raw = (password or "").encode("utf-8")
    if len(raw) > 72:
        return False
    try:
        return bcrypt.checkpw(raw, stored_value.encode("ascii"))
    except (ValueError, UnicodeEncodeError):
        return False


def generate_totp_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def build_totp_uri(secret_b32: str, account_email: str, issuer: str | None = None) -> str:
    issuer = issuer or get_settings().JWT_ISSUER
    return f"otpauth://totp/{issuer}:{account_email}?secret={secret_b32}&issuer={issuer}&digits=6&period=30"


def generate_recovery_codes(count: int = 8) -> tuple[list[str], list[str]]:
    codes = [f"{secrets.token_hex(3).upper()}-{secrets.token_hex(3).upper()}" for _ in range(count)]
    hashes = [hashlib.sha256(c.encode("utf-8")).hexdigest() for c in codes]
    return codes, hashes


def verify_totp_code(secret_or_cipher: str, code: str, *, window: int = 1, interval: int = 30) -> bool:
    clean_code = (code or "").strip().replace(" ", "")
    if not clean_code.isdigit() or len(clean_code) != 6 or not secret_or_cipher:
        return False
    secret_b32 = decrypt_text_if_configured(secret_or_cipher) or secret_or_cipher
    try:
        padded = secret_b32.strip().upper()
        padding = (-len(padded)) % 8
        key = base64.b32decode(padded + ("=" * padding), casefold=True)
    except Exception:
        return False
    counter = int(time.time() // interval)
    for offset in range(-window, window + 1):
        msg = struct.pack(">Q", counter + offset)
        digest = hmac.new(key, msg, hashlib.sha1).digest()
        pos = digest[-1] & 0x0F
        truncated = struct.unpack(">I", digest[pos : pos + 4])[0] & 0x7FFFFFFF
        candidate = f"{truncated % 1_000_000:06d}"
        if hmac.compare_digest(candidate, clean_code):
            return True
    return False


def _parse_user_modules(raw_modules: Any, role: str) -> list[str]:
    if role == "admin":
        return ["all"]
    if isinstance(raw_modules, list):
        items = raw_modules
    elif isinstance(raw_modules, str):
        try:
            parsed = json.loads(raw_modules)
            items = parsed if isinstance(parsed, list) else []
        except Exception:
            items = []
    else:
        items = []
    try:
        return normalize_module_keys(items, allow_all_sentinel=False)
    except ValueError:
        valid: list[str] = []
        for item in items:
            try:
                valid.extend(normalize_module_keys([item], allow_all_sentinel=False))
            except ValueError:
                continue
        return valid


def create_access_token(
    *,
    user_id: int,
    role: str,
    organization_id: str,
    token_version: int = 1,
    expires_minutes: int | None = None,
) -> str:
    if not organization_id or not str(organization_id).strip():
        raise ValueError("organization_id is required when issuing access tokens.")
    settings = get_settings()
    expires = expires_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES
    now = datetime.now(timezone.utc)
    claims: dict[str, Any] = {
        "sub": str(user_id),
        "role": role,
        "organization_id": organization_id,
        "token_version": int(token_version),
        "iss": getattr(settings, "JWT_ISSUER", "pharmasafe-api"),
        "aud": getattr(settings, "JWT_AUDIENCE", "pharmasafe-clients"),
        "jti": secrets.token_hex(12),
        "iat": now,
        "exp": now + timedelta(minutes=expires),
    }
    return jwt.encode(claims, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


async def _authenticate_claims(
    credentials: HTTPAuthorizationCredentials | None,
    session: AsyncSession | None,
    request: Request | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    raw_token: str | None = None
    if (
        credentials is not None
        and credentials.scheme.lower() == "bearer"
        and credentials.credentials
        and credentials.credentials not in ("null", "undefined")
    ):
        raw_token = credentials.credentials
    elif request is not None:
        cookie_tok = request.cookies.get(ACCESS_COOKIE_NAME)
        if cookie_tok and cookie_tok not in ("null", "undefined"):
            raw_token = cookie_tok

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    allowed_alg = (settings.JWT_ALGORITHM or "HS256").strip()
    if allowed_alg.lower() == "none":
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Insecure JWT algorithm configuration.",
        )
    try:
        claims = jwt.decode(
            raw_token,
            settings.SECRET_KEY,
            algorithms=[allowed_alg],
            issuer=getattr(settings, "JWT_ISSUER", "pharmasafe-api"),
            audience=getattr(settings, "JWT_AUDIENCE", "pharmasafe-clients"),
        )
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    sub = claims.get("sub")
    org_id = claims.get("organization_id")
    if not sub or not org_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token.")

    if isinstance(session, AsyncSession):
        await set_session_org_id(session, str(org_id))
        try:
            uid = int(sub)
        except (TypeError, ValueError) as exc:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token.") from exc

        row = (
            await session.execute(
                text(
                    "SELECT id, name, email, role, organization_id, allowed_modules, is_active, "
                    "mfa_enabled, mfa_secret, token_version, license_number, license_verified "
                    "FROM users WHERE id = :uid LIMIT 1"
                ),
                {"uid": uid},
            )
        ).mappings().first()
        if not row:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Account not found or session revoked.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        if row.get("is_active") is False:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account is deactivated or pending administrator approval.",
            )
        db_ver = int(row.get("token_version") or 1)
        tok_ver = int(claims.get("token_version") or 1)
        if tok_ver != db_ver:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session has been revoked. Please sign in again.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        db_role = row.get("role") or "user"
        db_org = row.get("organization_id")
        if not db_org:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account has no assigned organization.")
        claims = dict(claims)
        claims["role"] = db_role
        claims["organization_id"] = db_org
        claims["allowed_modules"] = _parse_user_modules(row.get("allowed_modules"), db_role)
        claims["name"] = row.get("name") or ""
        claims["email"] = row.get("email") or ""
        claims["mfa_enabled"] = bool(row.get("mfa_enabled"))
        claims["token_version"] = db_ver
        claims["license_number"] = row.get("license_number") or ""
        claims["license_verified"] = bool(row.get("license_verified"))
        claims["_db_verified"] = True

    return claims


async def require_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    session: AsyncSession | None = Depends(get_db),
    request: Request = None,
) -> dict[str, Any]:
    claims = await _authenticate_claims(credentials, session, request)
    if claims.get("role") != "admin" or not claims.get("sub"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required.")
    return claims


async def require_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    session: AsyncSession | None = Depends(get_db),
    request: Request = None,
) -> dict[str, Any]:
    return await _authenticate_claims(credentials, session, request)


_MODULE_LABELS: dict[str, str] = {m["key"]: str(m["label"]) for m in PLATFORM_MODULES}


def _module_denied_exception(required: tuple[str, ...]) -> HTTPException:
    primary_key = required[0]
    labels = [_MODULE_LABELS.get(k, k) for k in required]
    primary_label = labels[0]
    return HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={
            "code": "MODULE_NOT_GRANTED",
            "message": f"Module access denied. Required module(s): {', '.join(labels)} ({', '.join(required)}).",
            "action": f"Ask your institutional administrator to grant access to '{primary_label}' in User Management (/admin/users).",
            "module_key": primary_key,
            "module_label": primary_label,
            "required_modules": list(required),
        },
    )


def require_module(*module_keys: str) -> Callable[..., Any]:
    required = tuple(normalize_module_keys(module_keys, allow_all_sentinel=False))
    if not required:
        raise ValueError("require_module requires at least one valid module key.")

    async def _module_guard(
        claims: dict[str, Any] = Depends(require_user),
        session: AsyncSession | None = Depends(get_db),
    ) -> dict[str, Any]:
        role = claims.get("role") or "user"
        if role == "admin":
            return claims

        raw_modules = claims.get("allowed_modules")
        if not claims.get("_db_verified") and raw_modules is None and isinstance(session, AsyncSession):
            try:
                uid = int(claims["sub"])
                row = (
                    await session.execute(
                        text("SELECT role, allowed_modules, is_active FROM users WHERE id = :uid LIMIT 1"),
                        {"uid": uid},
                    )
                ).mappings().first()
                if not row or row.get("is_active") is False:
                    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account inactive or missing.")
                role = row.get("role") or "user"
                if role == "admin":
                    return claims
                raw_modules = row.get("allowed_modules")
            except HTTPException:
                raise
            except Exception as exc:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Module permission check failed.") from exc

        if raw_modules is None:
            raise _module_denied_exception(required)

        user_modules = _parse_user_modules(raw_modules, role)
        if "all" in user_modules or any(key in user_modules for key in required):
            return claims

        raise _module_denied_exception(required)

    return _module_guard
