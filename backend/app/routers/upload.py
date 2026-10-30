"""
File upload endpoints — preview-then-confirm flow.

Step 1:  POST /api/upload
         Upload any file. Get back: detected table, column mapping,
         10-row preview. Nothing is written to the database yet.

Step 2:  POST /api/upload/confirm
         Send the upload_id (+ optional mapping corrections).
         Data is deduplicated and bulk-inserted into Postgres.

Utility: GET  /api/upload/status/{upload_id}
         GET  /api/upload/history

Supported file types: CSV, XLSX, XLS, JSON, TXT, TSV, PDF, DOCX

Rate limit: 10 uploads/minute per IP (same as prescription OCR --
file parsing is CPU-intensive).
"""
from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.security import require_admin
from app.schemas import (
    UploadConfirmRequest,
    UploadConfirmResponse,
    UploadPreviewResponse,
    UploadStatusResponse,
)
from app.services import (
    column_mapper_service as mapper,
    conflict_handler_service as conflict,
    file_parser_service as parser,
)

router = APIRouter(prefix="/api/upload", tags=["upload"])
logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {"csv", "xlsx", "xls", "json", "txt", "tsv", "pdf", "docx", "doc"}
MAX_FILE_SIZE = 100 * 1024 * 1024   # 100 MB


# ---------------------------------------------------------------------------
# Step 1: Upload + Preview
# ---------------------------------------------------------------------------

@router.post("", response_model=UploadPreviewResponse)
async def upload_file(
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_db),
):
    """
    Accepts any supported file, parses it, and returns a preview with the
    auto-detected column mapping. Nothing is written to the database yet.

    The returned `upload_id` is used in the confirm step.
    The `column_mapping` can be edited by the frontend before confirming.
    """
    # ── Validate ──────────────────────────────────────────────────────────
    filename = file.filename or "upload"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=(
                f"Unsupported file type '.{ext}'. "
                f"Allowed: {', '.join('.' + e for e in sorted(ALLOWED_EXTENSIONS))}"
            ),
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty file.")
    if len(raw_bytes) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File too large (max 100 MB).")

    # ── Parse ─────────────────────────────────────────────────────────────
    try:
        parsed = await parser.parse_uploaded_file(raw_bytes, filename)
    except (ValueError, RuntimeError) as e:
        raise HTTPException(status_code=422, detail=str(e))

    # ── PDF → prescription redirect ────────────────────────────────────────
    if parsed.redirect_to_prescription:
        upload_id = str(uuid.uuid4())
        await _save_upload_record(
            session, upload_id, filename, parsed.file_type,
            "prescription", 0.99, "pending", 0, parsed.temp_path,
        )
        return UploadPreviewResponse(
            upload_id=upload_id,
            filename=filename,
            file_type=parsed.file_type,
            detected_target="prescription",
            detection_confidence=0.99,
            column_mapping={},
            preview_rows=[],
            total_rows=0,
            message=parsed.message,
        )

    if not parsed.rows:
        raise HTTPException(status_code=422, detail="No data rows found in file.")

    # ── Detect target table ───────────────────────────────────────────────
    target_table, confidence = mapper.detect_target_table(parsed.columns)

    # ── Auto-map columns ──────────────────────────────────────────────────
    column_mapping = mapper.auto_map_columns(parsed.columns, target_table)

    # ── Build preview (first 10 rows after mapping applied) ───────────────
    preview_mapped = mapper.apply_mapping(parsed.rows[:10], column_mapping)

    # ── Save upload record to DB ──────────────────────────────────────────
    upload_id = parsed.upload_id
    await _save_upload_record(
        session, upload_id, filename, parsed.file_type,
        target_table, confidence, "previewed",
        parsed.total_rows, parsed.temp_path,
        column_mapping=column_mapping,
        preview_data=preview_mapped,
    )

    return UploadPreviewResponse(
        upload_id=upload_id,
        filename=filename,
        file_type=parsed.file_type,
        detected_target=target_table,
        detection_confidence=confidence,
        column_mapping=column_mapping,
        preview_rows=preview_mapped,
        total_rows=parsed.total_rows,
        message=parsed.message,
    )


# ---------------------------------------------------------------------------
# Step 2: Confirm + Commit
# ---------------------------------------------------------------------------

@router.post("/confirm", response_model=UploadConfirmResponse)
async def confirm_upload(
    payload: UploadConfirmRequest,
    session: AsyncSession = Depends(get_db),
):
    """
    Commits a previously previewed upload to the database.

    Optionally accepts a corrected `column_mapping` to override the
    auto-detected mapping from the preview step.

    Full-record deduplication is applied: rows whose every field value
    exactly matches an existing row are skipped; rows with any difference
    are inserted as new records.
    """
    # ── Load upload record ─────────────────────────────────────────────────
    row = (
        await session.execute(
            text("SELECT * FROM file_uploads WHERE id = :id"),
            {"id": payload.upload_id},
        )
    ).mappings().first()

    if not row:
        raise HTTPException(status_code=404, detail="Upload not found.")
    if row["status"] == "committed":
        raise HTTPException(
            status_code=409,
            detail="This upload has already been committed. Re-upload the file to import again.",
        )
    if row["status"] == "failed":
        raise HTTPException(
            status_code=409,
            detail=f"This upload failed: {row['error_message']}. Re-upload the file.",
        )
    if row["detected_target"] == "prescription":
        raise HTTPException(
            status_code=422,
            detail=(
                "This file was detected as a prescription image. "
                "Use POST /api/prescription/analyze instead."
            ),
        )

    # Use overridden mapping if provided, else fall back to auto-detected
    column_mapping: dict = payload.column_mapping or dict(row["column_mapping"] or {})
    target_table: str = row["detected_target"] or "products"
    temp_path: str = row["temp_file_path"] or ""

    # ── Re-parse the temp file ─────────────────────────────────────────────
    try:
        raw_rows = await asyncio.to_thread(parser.reparse_from_temp, temp_path)
    except FileNotFoundError as e:
        await _mark_failed(session, payload.upload_id, str(e))
        raise HTTPException(status_code=410, detail=str(e))
    except Exception as e:
        await _mark_failed(session, payload.upload_id, str(e))
        raise HTTPException(status_code=422, detail=f"Re-parse failed: {e}")

    # ── Apply column mapping ───────────────────────────────────────────────
    mapped_rows = mapper.apply_mapping(raw_rows, column_mapping)

    # ── Deduplicate + insert ───────────────────────────────────────────────
    try:
        inserted, skipped = await conflict.check_and_insert_rows(
            session, mapped_rows, target_table
        )
    except Exception as e:
        await _mark_failed(session, payload.upload_id, str(e))
        logger.exception("Insert failed for upload %s", payload.upload_id)
        raise HTTPException(status_code=500, detail=f"Database insert failed: {e}")

    # ── Update upload record ───────────────────────────────────────────────
    await session.execute(
        text(
            """
            UPDATE file_uploads
            SET status = 'committed',
                inserted_rows = :inserted,
                skipped_rows  = :skipped,
                committed_at  = now(),
                temp_file_path = NULL
            WHERE id = :id
            """
        ),
        {"inserted": inserted, "skipped": skipped, "id": payload.upload_id},
    )
    await session.commit()

    # ── Clean up temp file in background ──────────────────────────────────
    asyncio.get_event_loop().run_in_executor(
        None, parser.cleanup_temp_file, row["id"]
    )

    # ── Invalidate relevant caches ─────────────────────────────────────────
    from app.cache import cache
    if target_table == "products":
        await cache.delete("pharma:categories")
        await cache.delete_pattern("pharma:search:*")
        await cache.delete_pattern("pharma:product:*")

    total = len(raw_rows)
    return UploadConfirmResponse(
        upload_id=payload.upload_id,
        status="committed",
        inserted_rows=inserted,
        skipped_rows=skipped,
        total_rows=total,
        message=(
            f"Done: {inserted:,} rows inserted, {skipped:,} exact duplicates skipped "
            f"out of {total:,} total rows."
        ),
    )


# ---------------------------------------------------------------------------
# Utility endpoints
# ---------------------------------------------------------------------------

@router.get("/status/{upload_id}", response_model=UploadStatusResponse)
async def get_upload_status(upload_id: str, session: AsyncSession = Depends(get_db)):
    row = (
        await session.execute(
            text("SELECT * FROM file_uploads WHERE id = :id"), {"id": upload_id}
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Upload not found.")
    return _row_to_status(dict(row))


@router.get("/history", response_model=list[UploadStatusResponse], dependencies=[Depends(require_admin)])
async def upload_history(
    limit: int = 20,
    session: AsyncSession = Depends(get_db),
):
    """Returns the most recent uploads, newest first."""
    rows = (
        await session.execute(
            text(
                "SELECT * FROM file_uploads ORDER BY created_at DESC LIMIT :limit"
            ),
            {"limit": min(limit, 100)},
        )
    ).mappings().all()
    return [_row_to_status(dict(r)) for r in rows]


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

async def _save_upload_record(
    session: AsyncSession,
    upload_id: str,
    filename: str,
    file_type: str,
    detected_target: str,
    confidence: float,
    status: str,
    total_rows: int,
    temp_path: str,
    column_mapping: Optional[dict] = None,
    preview_data: Optional[list] = None,
) -> None:
    import json as _json
    await session.execute(
        text(
            """
            INSERT INTO file_uploads
              (id, filename, file_type, detected_target, detection_confidence,
               status, total_rows, temp_file_path, column_mapping, preview_data)
            VALUES
              (:id, :filename, :file_type, :detected_target, :confidence,
               :status, :total_rows, :temp_path, CAST(:column_mapping AS jsonb), CAST(:preview_data AS jsonb))
            """
        ),
        {
            "id": upload_id,
            "filename": filename,
            "file_type": file_type,
            "detected_target": detected_target,
            "confidence": confidence,
            "status": status,
            "total_rows": total_rows,
            "temp_path": temp_path,
            "column_mapping": _json.dumps(column_mapping or {}),
            "preview_data": _json.dumps(preview_data or []),
        },
    )
    await session.commit()


async def _mark_failed(session: AsyncSession, upload_id: str, error: str) -> None:
    await session.execute(
        text(
            "UPDATE file_uploads SET status = 'failed', error_message = :err WHERE id = :id"
        ),
        {"err": error[:2000], "id": upload_id},
    )
    await session.commit()


def _row_to_status(row: dict) -> UploadStatusResponse:
    return UploadStatusResponse(
        id=str(row["id"]),
        filename=row["filename"],
        file_type=row["file_type"],
        detected_target=row.get("detected_target"),
        status=row["status"],
        total_rows=row.get("total_rows"),
        inserted_rows=row.get("inserted_rows"),
        skipped_rows=row.get("skipped_rows"),
        error_message=row.get("error_message"),
        created_at=row.get("created_at"),
        committed_at=row.get("committed_at"),
    )
