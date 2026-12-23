from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Any, Optional

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from fastapi import HTTPException

from app.config import get_settings


def get_multi_fernet(
    primary_key: Optional[str] = None,
    previous_keys: Optional[str] = None,
) -> MultiFernet:
    settings = get_settings()
    primary = (primary_key if primary_key is not None else (settings.PGX_INPUT_ENCRYPTION_KEY or "")).strip()
    if not primary or primary == "generate-a-fernet-key-and-keep-it-secret":
        raise HTTPException(
            status_code=503,
            detail="PGX_INPUT_ENCRYPTION_KEY must be configured.",
        )
    keys: list[Fernet] = []
    try:
        keys.append(Fernet(primary.encode("ascii")))
    except (ValueError, UnicodeEncodeError) as exc:
        raise HTTPException(status_code=503, detail="Configured PGX_INPUT_ENCRYPTION_KEY is invalid.") from exc

    prev_raw = (
        previous_keys
        if previous_keys is not None
        else (getattr(settings, "PGX_PREVIOUS_ENCRYPTION_KEYS", "") or "")
    ).strip()
    for item in prev_raw.split(","):
        k = item.strip()
        if not k:
            continue
        try:
            keys.append(Fernet(k.encode("ascii")))
        except (ValueError, UnicodeEncodeError):
            continue
    return MultiFernet(keys)


def current_key_id() -> str:
    settings = get_settings()
    return (getattr(settings, "PGX_ENCRYPTION_KEY_ID", "k1") or "k1").strip()


def encrypt_bytes(data: bytes) -> bytes:
    return get_multi_fernet().encrypt(data)


def decrypt_bytes(token: bytes) -> bytes:
    try:
        return get_multi_fernet().decrypt(bytes(token))
    except InvalidToken as exc:
        raise HTTPException(status_code=500, detail="Encrypted payload verification failed.") from exc


def rotate_encrypted_bytes(token: bytes) -> bytes:
    return get_multi_fernet().rotate(bytes(token))


def encrypt_text(plaintext: str) -> str:
    return encrypt_bytes(plaintext.encode("utf-8")).decode("ascii")


def decrypt_text(ciphertext: str) -> str:
    return decrypt_bytes(ciphertext.encode("ascii")).decode("utf-8")


def encrypt_text_if_configured(plaintext: str) -> Optional[str]:
    settings = get_settings()
    key = (settings.PGX_INPUT_ENCRYPTION_KEY or "").strip()
    if not key or key == "generate-a-fernet-key-and-keep-it-secret":
        return None
    return encrypt_text(plaintext)


def decrypt_text_if_configured(value: str) -> Optional[str]:
    if not value:
        return None
    settings = get_settings()
    key = (settings.PGX_INPUT_ENCRYPTION_KEY or "").strip()
    if not key or key == "generate-a-fernet-key-and-keep-it-secret":
        return None
    try:
        return get_multi_fernet().decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError, HTTPException):
        return None


def compute_content_sha256(payload: Any) -> str:
    if isinstance(payload, (bytes, bytearray)):
        raw = bytes(payload)
    elif isinstance(payload, str):
        raw = payload.encode("utf-8")
    else:
        raw = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def secure_shred_path(path: str | Path) -> None:
    p = Path(path)
    if not p.exists() or not p.is_file():
        return
    try:
        size = p.stat().st_size
        if size > 0:
            with open(p, "r+b") as fh:
                fh.seek(0)
                fh.write(b"\x00" * min(size, 1024 * 1024))
                if size > 1024 * 1024:
                    remaining = size - 1024 * 1024
                    while remaining > 0:
                        chunk = min(remaining, 1024 * 1024)
                        fh.write(b"\x00" * chunk)
                        remaining -= chunk
                fh.flush()
                os.fsync(fh.fileno())
    finally:
        p.unlink(missing_ok=True)
