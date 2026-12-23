from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.schemas import PrescriptionAnalysisResponse, PrescriptionConfirmRequest
from app.security import require_module
from app.services import gemini_service
from app.services.drug_decomposition_service import screen_medications_async

router = APIRouter(
    prefix="/api/prescription",
    tags=["prescription"],
    dependencies=[Depends(require_module("prescription"))],
)

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024


@router.post("/analyze", response_model=PrescriptionAnalysisResponse)
async def analyze_prescription(
    file: UploadFile = File(...),
    claims: dict = Depends(require_module("prescription")),
    session: AsyncSession = Depends(get_db),
):
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type '{file.content_type}'. Upload a JPG, PNG, or WEBP image.",
        )

    raw_bytes = await file.read()
    if len(raw_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Image too large (max 15 MB).")
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Empty file upload.")

    org_id = claims["organization_id"]
    org_row = (
        await session.execute(
            text("SELECT ai_enabled FROM organizations WHERE id = :oid LIMIT 1"),
            {"oid": org_id},
        )
    ).mappings().first()
    if not org_row or not bool(org_row.get("ai_enabled")):
        raise HTTPException(
            status_code=403,
            detail="External AI prescription vision is disabled for your organization. An administrator must opt in.",
        )

    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity) "
            "VALUES (:oid, 'AI_PRESCRIPTION_INVOKED', :det, :usr)"
        ),
        {
            "oid": org_id,
            "det": f"Invoked prescription OCR/vision analysis (size={len(raw_bytes)} bytes, EXIF stripped).",
            "usr": str(claims.get("sub") or ""),
        },
    )
    await session.commit()

    try:
        data = await gemini_service.analyze_prescription_image(raw_bytes)
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(status_code=500, detail=str(e)) from e

    medicine_names = [
        med.get("MedicineName", "")
        for med in data.get("Prescription", [])
        if med.get("MedicineName")
    ]
    med_screening = await screen_medications_async(session, medicine_names)

    return PrescriptionAnalysisResponse(
        Patient=data.get("Patient", {}),
        Prescription=data.get("Prescription", []),
        Doctor=data.get("Doctor", {}),
        DateOfIssue=data.get("DateOfIssue", ""),
        Diagnosis=data.get("Diagnosis", ""),
        medicine_names=medicine_names,
        confirmation_required=True,
        confirmed=False,
        medication_screening=med_screening,
    )


@router.post("/confirm")
async def confirm_prescription_medications(
    payload: PrescriptionConfirmRequest,
    claims: dict = Depends(require_module("prescription")),
    session: AsyncSession = Depends(get_db),
):
    if not payload.clinician_confirmed:
        raise HTTPException(
            status_code=400,
            detail="Explicit clinician confirmation of OCR-extracted medications is required before downstream analysis.",
        )
    med_names = [
        m.MedicineName.strip()
        for m in payload.medications
        if m.MedicineName and m.MedicineName.strip()
    ]
    if not med_names:
        raise HTTPException(status_code=400, detail="Provide at least one confirmed medication name.")

    screening = await screen_medications_async(session, med_names)
    await session.execute(
        text(
            "INSERT INTO clinical_audit_logs (organization_id, action, details, user_identity) "
            "VALUES (:oid, 'PRESCRIPTION_MEDS_CONFIRMED', :det, :usr)"
        ),
        {
            "oid": claims["organization_id"],
            "det": f"Clinician confirmed {len(med_names)} OCR medication(s); status={screening['screening_status']}.",
            "usr": str(claims.get("sub") or ""),
        },
    )
    await session.commit()
    return {
        "confirmed": True,
        "confirmed_medications": med_names,
        "medication_screening": screening,
    }
