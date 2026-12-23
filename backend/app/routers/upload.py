from __future__ import annotations

import asyncio
import hashlib
import logging
import shutil
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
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

router = APIRouter(
    prefix="/api/upload",
    tags=["upload"],
    dependencies=[Depends(require_admin)],
)
logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {"csv", "xlsx", "xls", "json", "txt", "tsv", "pdf", "docx", "doc"}
MAX_FILE_SIZE = 25 * 1024 * 1024



@router.post("", response_model=UploadPreviewResponse)
async def upload_file(
    file: UploadFile = File(...),
    claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    filename = file.filename or "upload"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext in ("vcf", "fastq", "fq"):
        raise HTTPException(
            status_code=415,
            detail="Patient genotype files cannot use catalog bulk upload; submit via /api/pgx/analyze.",
        )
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
        raise HTTPException(status_code=413, detail="File too large (max 25 MB).")
    file_sha256 = hashlib.sha256(raw_bytes).hexdigest()

    try:
        parsed = await parser.parse_uploaded_file(raw_bytes, filename)
    except (ValueError, RuntimeError) as e:
        raise HTTPException(status_code=422, detail=str(e))

    uploader_id = int(claims["sub"]) if str(claims.get("sub") or "").isdigit() else None

    if parsed.redirect_to_prescription:
        await _save_upload_record(
            session, parsed.upload_id, filename, parsed.file_type,
            "prescription", 0.99, "pending", 0, parsed.temp_path,
            organization_id=claims["organization_id"],
            uploaded_by=uploader_id,
            file_sha256=file_sha256,
        )
        return UploadPreviewResponse(
            upload_id=parsed.upload_id,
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
        parser.cleanup_temp_file(parsed.upload_id)
        raise HTTPException(status_code=422, detail="No data rows found in file.")

    target_table, confidence = mapper.detect_target_table(parsed.columns)

    column_mapping = mapper.auto_map_columns(parsed.columns, target_table)

    preview_mapped = mapper.apply_mapping(parsed.rows[:10], column_mapping)

    upload_id = parsed.upload_id
    await _save_upload_record(
        session, upload_id, filename, parsed.file_type,
        target_table, confidence, "previewed",
        parsed.total_rows, parsed.temp_path,
        organization_id=claims["organization_id"],
        uploaded_by=uploader_id,
        file_sha256=file_sha256,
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



@router.post("/confirm", response_model=UploadConfirmResponse)
async def confirm_upload(
    payload: UploadConfirmRequest,
    claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    row = (
        await session.execute(
            text("SELECT * FROM file_uploads WHERE id = :id AND organization_id = :org_id"),
            {"id": payload.upload_id, "org_id": claims["organization_id"]},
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

    column_mapping: dict = payload.column_mapping or dict(row["column_mapping"] or {})
    target_table: str = row["detected_target"] or "products"
    temp_path: str = row["temp_file_path"] or ""

    try:
        raw_rows = await asyncio.to_thread(parser.reparse_from_temp, temp_path)
    except FileNotFoundError as e:
        await _mark_failed(session, payload.upload_id, str(e))
        raise HTTPException(status_code=410, detail=str(e))
    except Exception as e:
        await _mark_failed(session, payload.upload_id, str(e))
        raise HTTPException(status_code=422, detail=f"Re-parse failed: {e}")

    mapped_rows = mapper.apply_mapping(raw_rows, column_mapping)

    try:
        inserted, skipped = await conflict.check_and_insert_rows(
            session, mapped_rows, target_table
        )
    except Exception as e:
        await _mark_failed(session, payload.upload_id, str(e))
        logger.exception("Insert failed for upload %s", payload.upload_id)
        raise HTTPException(status_code=500, detail=f"Database insert failed: {e}")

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

    asyncio.get_event_loop().run_in_executor(
        None, parser.cleanup_temp_file, row["id"]
    )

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



@router.get("/status/{upload_id}", response_model=UploadStatusResponse)
async def get_upload_status(
    upload_id: str,
    claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    row = (
        await session.execute(
            text("SELECT * FROM file_uploads WHERE id = :id AND organization_id = :org_id"),
            {"id": upload_id, "org_id": claims["organization_id"]},
        )
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Upload not found.")
    return _row_to_status(dict(row))


@router.get("/history", response_model=list[UploadStatusResponse], dependencies=[Depends(require_admin)])
async def upload_history(
    limit: int = 20,
    claims: dict = Depends(require_admin),
    session: AsyncSession = Depends(get_db),
):
    rows = (
        await session.execute(
            text(
                "SELECT * FROM file_uploads WHERE organization_id = :org_id ORDER BY created_at DESC LIMIT :limit"
            ),
            {"org_id": claims["organization_id"], "limit": min(limit, 100)},
        )
    ).mappings().all()
    return [_row_to_status(dict(r)) for r in rows]


async def cleanup_stale_uploads(session: AsyncSession, max_age_hours: int = 24) -> dict:
    """Expire stale previewed/pending uploads and delete orphaned temporary upload files."""
    cutoff = datetime.now(timezone.utc) - timedelta(hours=max_age_hours)
    stale_rows = (
        await session.execute(
            text(
                "SELECT id, temp_file_path FROM file_uploads "
                "WHERE status IN ('previewed', 'pending') AND created_at < :cutoff"
            ),
            {"cutoff": cutoff},
        )
    ).mappings().all()

    expired_count = 0
    files_deleted = 0
    upload_root = Path(tempfile.gettempdir()) / "pharma_uploads"

    for r in stale_rows:
        tpath = r.get("temp_file_path")
        if tpath:
            p = Path(tpath)
            target_dir = p.parent if p.parent.parent == upload_root else p
            try:
                if target_dir.exists() and str(target_dir).startswith(str(upload_root)):
                    shutil.rmtree(target_dir, ignore_errors=True)
                    files_deleted += 1
            except OSError:
                pass
        expired_count += 1

    if stale_rows:
        await session.execute(
            text(
                "UPDATE file_uploads SET status = 'expired', temp_file_path = NULL "
                "WHERE status IN ('previewed', 'pending') AND created_at < :cutoff"
            ),
            {"cutoff": cutoff},
        )

    # Also remove temp files for failed uploads whose directories still exist
    failed_rows = (
        await session.execute(
            text("SELECT id, temp_file_path FROM file_uploads WHERE status = 'failed' AND temp_file_path IS NOT NULL")
        )
    ).mappings().all()
    for r in failed_rows:
        tpath = r.get("temp_file_path")
        if tpath:
            p = Path(tpath)
            target_dir = p.parent if p.parent.parent == upload_root else p
            if target_dir.exists() and str(target_dir).startswith(str(upload_root)):
                shutil.rmtree(target_dir, ignore_errors=True)
                files_deleted += 1
    if failed_rows:
        await session.execute(
            text("UPDATE file_uploads SET temp_file_path = NULL WHERE status = 'failed' AND temp_file_path IS NOT NULL")
        )

    # Purge any untracked old temp subdirs in pharma_uploads
    if upload_root.exists():
        cutoff_ts = cutoff.timestamp()
        for entry in upload_root.iterdir():
            try:
                if entry.stat().st_mtime < cutoff_ts:
                    if entry.is_dir():
                        shutil.rmtree(entry, ignore_errors=True)
                    else:
                        entry.unlink(missing_ok=True)
                    files_deleted += 1
            except OSError:
                pass

    await session.commit()
    return {"expired_uploads": expired_count, "temp_entries_removed": files_deleted, "cutoff": cutoff.isoformat()}


@router.post("/cleanup", dependencies=[Depends(require_admin)])
async def trigger_upload_cleanup(
    max_age_hours: int = 24,
    session: AsyncSession = Depends(get_db),
):
    result = await cleanup_stale_uploads(session, max_age_hours=max_age_hours)
    return {"success": True, **result}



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
    organization_id: str,
    uploaded_by: Optional[int] = None,
    file_sha256: Optional[str] = None,
    column_mapping: Optional[dict] = None,
    preview_data: Optional[list] = None,
) -> None:
    import json as _json
    await session.execute(
        text(
            """
            INSERT INTO file_uploads
              (id, organization_id, uploaded_by, file_sha256, scan_status, filename, file_type,
               detected_target, detection_confidence, status, total_rows, temp_file_path,
               column_mapping, preview_data)
            VALUES
              (:id, :org_id, :uploaded_by, :file_sha256, 'clean', :filename, :file_type,
               :detected_target, :confidence, :status, :total_rows, :temp_path,
               CAST(:column_mapping AS jsonb), CAST(:preview_data AS jsonb))
            """
        ),
        {
            "id": upload_id,
            "org_id": organization_id,
            "uploaded_by": uploaded_by,
            "file_sha256": file_sha256,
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
