from __future__ import annotations

import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.security import require_admin, require_module
from app.services.gemini_service import redact_identifiers

router = APIRouter(prefix="/api/support", tags=["support"])


class SupportTicketCreate(BaseModel):
    subject: str = Field(..., min_length=3, max_length=255)
    category: str = Field(default="Technical Issue / Bug Report", min_length=2, max_length=120)
    priority: str = Field(default="Standard", min_length=2, max_length=40)
    message: str = Field(..., min_length=5, max_length=4000)


class SupportTicketReply(BaseModel):
    admin_reply: str = Field(..., min_length=2, max_length=4000)
    status: str = Field(default="Resolved & Answered", max_length=64)


@router.get("/tickets")
async def list_support_tickets(
    claims: dict = Depends(require_module("support")),
    session: AsyncSession = Depends(get_db),
):
    org_id = claims["organization_id"]
    is_admin = claims.get("role") == "admin"
    uid = int(claims["sub"])
    if is_admin:
        rows = (
            await session.execute(
                text(
                    "SELECT id, organization_id, user_id, user_email, user_name, subject, "
                    "category, priority, message, status, admin_reply, created_at, resolved_at "
                    "FROM support_tickets WHERE organization_id = :oid ORDER BY created_at DESC LIMIT 200"
                ),
                {"oid": org_id},
            )
        ).mappings().all()
    else:
        rows = (
            await session.execute(
                text(
                    "SELECT id, organization_id, user_id, user_email, user_name, subject, "
                    "category, priority, message, status, admin_reply, created_at, resolved_at "
                    "FROM support_tickets WHERE organization_id = :oid AND user_id = :uid "
                    "ORDER BY created_at DESC LIMIT 200"
                ),
                {"oid": org_id, "uid": uid},
            )
        ).mappings().all()
    return {
        "tickets": [
            {
                **dict(r),
                "created_at": r["created_at"].isoformat() if isinstance(r.get("created_at"), datetime.datetime) else r.get("created_at"),
                "resolved_at": r["resolved_at"].isoformat() if isinstance(r.get("resolved_at"), datetime.datetime) else r.get("resolved_at"),
            }
            for r in rows
        ],
        "phi_notice": "Do not include patient names, MRNs, or protected health information in support tickets.",
    }


@router.post("/tickets", status_code=status.HTTP_201_CREATED)
async def create_support_ticket(
    payload: SupportTicketCreate,
    claims: dict = Depends(require_module("support")),
    session: AsyncSession = Depends(get_db),
):
    org_id = claims["organization_id"]
    uid = int(claims["sub"])
    clean_subject = redact_identifiers(payload.subject.strip())
    clean_message = redact_identifiers(payload.message.strip())
    row = (
        await session.execute(
            text(
                """
                INSERT INTO support_tickets (
                    organization_id, user_id, user_email, user_name,
                    subject, category, priority, message, status
                )
                VALUES (:oid, :uid, :uemail, :uname, :subj, :cat, :prio, :msg, 'Pending Admin Review')
                RETURNING id, organization_id, user_id, user_email, user_name,
                          subject, category, priority, message, status, admin_reply, created_at, resolved_at
                """
            ),
            {
                "oid": org_id,
                "uid": uid,
                "uemail": claims.get("email") or "",
                "uname": claims.get("name") or "",
                "subj": clean_subject,
                "cat": payload.category.strip(),
                "prio": payload.priority.strip(),
                "msg": clean_message,
            },
        )
    ).mappings().first()
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity, record_id) "
            "VALUES (:oid, 'SUPPORT_TICKET_CREATED', :det, :usr, :rid)"
        ),
        {
            "oid": org_id,
            "det": f"Created support ticket #{row['id']} ({payload.category.strip()}).",
            "usr": str(uid),
            "rid": str(row["id"]),
        },
    )
    await session.commit()
    item = dict(row)
    item["created_at"] = item["created_at"].isoformat() if isinstance(item.get("created_at"), datetime.datetime) else item.get("created_at")
    return {"ticket": item}


@router.patch("/tickets/{ticket_id}/reply")
async def reply_support_ticket(
    ticket_id: int,
    payload: SupportTicketReply,
    admin_claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    org_id = admin_claims["organization_id"]
    row = (
        await session.execute(
            text(
                """
                UPDATE support_tickets
                SET admin_reply = :reply,
                    status = :status,
                    resolved_at = NOW()
                WHERE id = :tid AND organization_id = :oid
                RETURNING id, organization_id, user_id, user_email, user_name,
                          subject, category, priority, message, status, admin_reply, created_at, resolved_at
                """
            ),
            {
                "reply": redact_identifiers(payload.admin_reply.strip()),
                "status": payload.status.strip() or "Resolved & Answered",
                "tid": ticket_id,
                "oid": org_id,
            },
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Support ticket not found in your organization.")
    await session.commit()
    item = dict(row)
    item["created_at"] = item["created_at"].isoformat() if isinstance(item.get("created_at"), datetime.datetime) else item.get("created_at")
    item["resolved_at"] = item["resolved_at"].isoformat() if isinstance(item.get("resolved_at"), datetime.datetime) else item.get("resolved_at")
    return {"ticket": item}
