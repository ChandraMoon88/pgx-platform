from fastapi import APIRouter, File, HTTPException, UploadFile

from app.schemas import PrescriptionAnalysisResponse
from app.services import gemini_service

router = APIRouter(prefix="/api/prescription", tags=["prescription"])

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024


@router.post("/analyze", response_model=PrescriptionAnalysisResponse)
async def analyze_prescription(file: UploadFile = File(...)):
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

    return PrescriptionAnalysisResponse(
        Patient=data.get("Patient", {}),
        Prescription=data.get("Prescription", []),
        Doctor=data.get("Doctor", {}),
        DateOfIssue=data.get("DateOfIssue", ""),
        Diagnosis=data.get("Diagnosis", ""),
        medicine_names=medicine_names,
    )
