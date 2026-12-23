from __future__ import annotations

from collections import defaultdict, deque
import threading
import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.security import require_module
from app.services.semantic_resolution_service import resolve_semantic_inputs

router = APIRouter(prefix="/api/semantic", tags=["semantic-resolution"])

_USER_RL_LOCK = threading.Lock()
_USER_RL_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def reset_semantic_user_rate_limits() -> None:
    with _USER_RL_LOCK:
        _USER_RL_BUCKETS.clear()


def _enforce_user_rate_limit(user_id: int, org_id: str) -> None:
    settings = get_settings()
    limit = max(1, int(getattr(settings, "RATE_LIMIT_SEMANTIC", 30)))
    now = time.time()
    cutoff = now - 60.0
    key = f"{org_id}:{user_id}"
    with _USER_RL_LOCK:
        dq = _USER_RL_BUCKETS[key]
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Semantic resolution per-user rate limit exceeded. Please wait briefly.",
            )
        dq.append(now)


class SemanticResolveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["medication_list", "lab_tests"]
    text: str = Field(..., min_length=1, max_length=4000)
    source: Literal["typed", "ocr"] = "typed"

    @field_validator("text")
    @classmethod
    def validate_non_empty_text(cls, v: str) -> str:
        settings = get_settings()
        max_len = int(getattr(settings, "SEMANTIC_MAX_TEXT_LENGTH", 4000))
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Input text cannot be empty.")
        if len(cleaned) > max_len:
            raise ValueError(f"Input text exceeds {max_len} characters.")
        return cleaned


class SemanticConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_id: str = Field(..., min_length=4, max_length=100)
    accepted_count: int = Field(default=0, ge=0, le=500)
    edited_count: int = Field(default=0, ge=0, le=500)
    rejected_count: int = Field(default=0, ge=0, le=500)
    confirmed_ids: list[str] = Field(default_factory=list)


@router.post("/resolve")
async def resolve_semantic_endpoint(
    payload: SemanticResolveRequest,
    claims: dict = Depends(require_module("prescription", "ddi", "clinical_cds", "gene_to_drug", "drug_to_gene")),
    session: AsyncSession = Depends(get_db),
):
    uid = int(claims["sub"])
    org_id = claims["organization_id"]
    _enforce_user_rate_limit(uid, org_id)

    try:
        return await resolve_semantic_inputs(
            session,
            organization_id=org_id,
            user_id=uid,
            kind=payload.kind,
            raw_text=payload.text,
            source=payload.source,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to resolve input terms cleanly right now.",
        ) from exc


@router.post("/confirm")
async def confirm_semantic_resolution(
    payload: SemanticConfirmRequest,
    claims: dict = Depends(require_module("prescription", "ddi", "clinical_cds", "gene_to_drug", "drug_to_gene")),
    session: AsyncSession = Depends(get_db),
):
    uid = int(claims["sub"])
    org_id = claims["organization_id"]
    row = (
        await session.execute(
            text(
                """
                UPDATE ai_resolution_audit
                SET accepted_count = :acc,
                    edited_count = :ed,
                    rejected_count = :rej,
                    outcome = 'clinician_confirmed'
                WHERE request_id = :rid AND organization_id = :oid
                RETURNING request_id, outcome, accepted_count, edited_count, rejected_count
                """
            ),
            {
                "acc": payload.accepted_count,
                "ed": payload.edited_count,
                "rej": payload.rejected_count,
                "rid": payload.request_id.strip(),
                "oid": org_id,
            },
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Semantic resolution request not found in your organization.")
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'SEMANTIC_INPUT_CONFIRMED', :det, :usr, :rec)"
        ),
        {
            "oid": org_id,
            "det": (
                f"Clinician confirmed resolution {payload.request_id}: "
                f"accepted={payload.accepted_count}, edited={payload.edited_count}, rejected={payload.rejected_count}."
            ),
            "usr": str(uid),
            "rec": payload.request_id.strip(),
        },
    )
    await session.commit()
    return {"success": True, **dict(row), "confirmed_ids": payload.confirmed_ids}
