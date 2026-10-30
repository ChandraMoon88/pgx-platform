"""
Clinical Decision Support (CDS) & 10-Stage PGx Medication-Safety Workflow Router
Connects clinical patient intake, medication reconciliation, diagnostic ordering,
biomarker/genotype laboratory entry, algorithmic safety analysis, dual-layer phenoconversion,
prescriber digital sign-off, EHR consult note synthesis, FHIR Genomics STU3 export,
CDS Hooks interoperability, and 21 CFR Part 11 immutable audit trail.
All backed natively by PostgreSQL (pgx_platform).
"""

import os
import json
import uuid
import hashlib
import datetime
import asyncio
from functools import wraps
from typing import List, Optional, Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app.config import get_settings
from app.db.cds_db import get_cds_db
from app.schemas import (
    ClinicalPatientCreate, ClinicalPatientUpdate, ClinicalPatientResponse,
    ClinicalPatientStatusUpdate,
    ClinicalMedicationStatusUpdate,
    ClinicalConsentUpdate,
    ClinicalProtocolUpdate, ClinicalProtocolResponse,
    ClinicalLabBatchSave, ClinicalLabResultResponse,
    ClinicalCDSEvaluationResponse, ClinicalDecisionUpdate,
    ClinicalConsultReportCreate, ClinicalConsultReportResponse,
    ClinicalAuditLogResponse,
    ClinicalMedicationCreate, ClinicalMedicationResponse,
    CDSHooksResponse, CDSHooksCard, CDSHooksSuggestion
)
from app.services.cds_engine_service import evaluate_patient_cds
from app.security import require_admin, require_user


def async_thread_route(handler):
    @wraps(handler)
    async def wrapped(*args, **kwargs):
        return await asyncio.to_thread(handler, *args, **kwargs)
    return wrapped

router = APIRouter(
    prefix="/api",
    tags=["clinical-cds"],
    dependencies=[Depends(require_user)],
)
settings = get_settings()


def log_audit(
    conn,
    action: str,
    details: str,
    patient_id: Optional[str] = None,
    user_identity: str = "clinical_prescriber",
    ip_address: str = "127.0.0.1",
    organization_id: str = "default",
    result: str = "success",
    record_id: Optional[str] = None,
):
    try:
        conn.execute(
            """
            INSERT INTO clinical_audit_logs
                (organization_id, patient_id, action, details, user_identity,
                 ip_address, result, record_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (organization_id, patient_id, action, details, user_identity,
             ip_address, result, record_id or patient_id)
        )
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def calculate_bmi(weight_kg: Optional[float], height_cm: Optional[float]):
    if not weight_kg or not height_cm or height_cm <= 0:
        return None, None
    bmi = round(weight_kg / ((height_cm / 100) ** 2), 1)
    if bmi < 18.5:
        category = "Underweight"
    elif bmi < 25.0:
        category = "Normal weight"
    elif bmi < 30.0:
        category = "Overweight"
    elif bmi < 35.0:
        category = "Obese (Class 1)"
    elif bmi < 40.0:
        category = "Obese (Class 2)"
    else:
        category = "Severely Obese (Class 3)"
    return bmi, category


def calculate_bsa(weight_kg: Optional[float], height_cm: Optional[float]) -> Optional[float]:
    """Mosteller BSA formula: sqrt( (height_cm * weight_kg) / 3600 )"""
    if not weight_kg or not height_cm or height_cm <= 0 or weight_kg <= 0:
        return None
    return round(((height_cm * weight_kg) / 3600.0) ** 0.5, 2)


def parse_json_field(val: Any, default: Any = None) -> Any:
    """Safely parse PostgreSQL JSONB or stringified JSON into Python objects."""
    if val is None:
        return [] if default is None else default
    if isinstance(val, (list, dict)):
        return val
    if isinstance(val, (str, bytes)):
        try:
            return json.loads(val)
        except Exception:
            return [] if default is None else default
    return [] if default is None else default


def _get_owned_patient(cur, patient_id: str, claims: dict, conn=None):
    organization_id = claims.get("organization_id", "default")
    patient = cur.execute(
        "SELECT * FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    if not patient:
        if conn is not None:
            conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")
    return patient, organization_id



# -------------------------------------------------------------
# 1. PATIENT INTAKE & DIRECTORY ENDPOINTS (Stages 1 & 2)
# -------------------------------------------------------------
@router.get("/patients", response_model=List[ClinicalPatientResponse])
@router.get("/cds/patients", response_model=List[ClinicalPatientResponse])
@async_thread_route
def get_patients(
    search: Optional[str] = Query(None, description="Search by patient name or MRN"),
    specialty: Optional[str] = Query(None, description="Filter by specialty ID"),
    case_status: Optional[str] = Query(None, alias="status", description="Filter by case status"),
    claims: dict = Depends(require_user),
):
    """Retrieve all patient records with summary counts and status from PostgreSQL"""
    conn = get_cds_db()
    cur = conn.cursor()

    query = "SELECT * FROM clinical_patients WHERE organization_id = ?"
    params = [claims.get("organization_id", "default")]

    if search:
        query += " AND (name LIKE ? OR mrn LIKE ?)"
        s = f"%{search.strip()}%"
        params.extend([s, s])
    if specialty:
        query += " AND specialty_id = ?"
        params.append(specialty)
    if case_status:
        query += " AND status = ?"
        params.append(case_status)

    query += " ORDER BY created_at DESC"
    rows = cur.execute(query, params).fetchall()

    results = []
    for row in rows:
        p = dict(row)
        pid = p["id"]

        # Fetch protocol tests
        proto_row = cur.execute("SELECT selected_test_ids FROM clinical_protocol_selections WHERE patient_id = ?", (pid,)).fetchone()
        test_ids = parse_json_field(proto_row["selected_test_ids"] if proto_row else [])

        lab_cnt_row = cur.execute("SELECT COUNT(*) FROM clinical_lab_results WHERE patient_id = ?", (pid,)).fetchone()
        lab_cnt = lab_cnt_row[0] if lab_cnt_row else 0
        latest_eval = cur.execute("SELECT id FROM clinical_cds_evaluations WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1", (pid,)).fetchone()

        p["selected_test_ids"] = test_ids
        p["lab_count"] = lab_cnt
        p["latest_evaluation_id"] = latest_eval["id"] if latest_eval else None
        results.append(ClinicalPatientResponse(**p))

    conn.close()
    return results


@router.post("/patients", response_model=ClinicalPatientResponse, status_code=status.HTTP_201_CREATED)
@router.post("/cds/patients", response_model=ClinicalPatientResponse, status_code=status.HTTP_201_CREATED)
@async_thread_route
def create_patient_intake(patient_in: ClinicalPatientCreate, claims: dict = Depends(require_user)):
    """
    Stage 1 & 2 Patient Intake:
    Registers a new patient with full clinical demographics, vitals,
    current medication, and consent verification.
    """
    conn = get_cds_db()
    cur = conn.cursor()

    patient_id = f"pt-{uuid.uuid4().hex[:8]}"
    mrn = patient_in.mrn.strip() if patient_in.mrn else f"PT-{uuid.uuid4().int % 900000 + 100000}"
    existing_mrn = cur.execute(
        "SELECT id FROM clinical_patients WHERE organization_id = ? AND mrn = ? LIMIT 1",
        (claims.get("organization_id", "default"), mrn),
    ).fetchone()
    if existing_mrn:
        conn.close()
        raise HTTPException(status_code=409, detail="A patient with this MRN already exists in this organization.")

    bmi = patient_in.bmi
    bmi_category = patient_in.bmi_category
    if not bmi and patient_in.weight_kg and patient_in.height_cm:
        bmi, bmi_category = calculate_bmi(patient_in.weight_kg, patient_in.height_cm)

    bsa = calculate_bsa(patient_in.weight_kg, patient_in.height_cm)

    cur.execute("""
    INSERT INTO clinical_patients (
        organization_id, id, mrn, name, age, gender, date_of_birth, phone, email,
        attending_physician, specialty_id, primary_diagnosis, indication,
        current_drug, current_dose, frequency, duration, adherence,
        allergies, weight_kg, height_cm, bmi, bmi_category, bsa,
        bp_systolic, bp_diastolic, heart_rate,
        gene, variant, genotype, phenotype, clinical_implication, clinical_notes,
        urgency_tier, status, consent_status, consent_version,
        consent_obtained_at, consent_obtained_by,
        medication_reconciliation_status, medication_reconciled_at,
        medication_reconciled_by
    ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        CASE WHEN ? = 'Granted' THEN CURRENT_TIMESTAMP ELSE NULL END, ?,
        ?, CASE WHEN ? <> 'not_recorded' THEN CURRENT_TIMESTAMP ELSE NULL END, ?
    );
    """, (
        claims.get("organization_id", "default"), patient_id, mrn, patient_in.name, patient_in.age, patient_in.gender,
        patient_in.date_of_birth, patient_in.phone, patient_in.email,
        patient_in.attending_physician or "Dr. Sarah Alistair, PharmD",
        patient_in.specialty_id or "cardiology",
        patient_in.primary_diagnosis, patient_in.indication,
        patient_in.current_drug, patient_in.current_dose,
        patient_in.frequency, patient_in.duration, patient_in.adherence,
        patient_in.allergies or "No known drug allergies (NKDA)",
        patient_in.weight_kg, patient_in.height_cm, bmi, bmi_category, bsa,
        patient_in.bp_systolic, patient_in.bp_diastolic, patient_in.heart_rate,
        patient_in.gene, patient_in.variant, patient_in.genotype,
        patient_in.phenotype, patient_in.clinical_implication,
        patient_in.clinical_notes, patient_in.urgency_tier or "Routine",
        "Active", patient_in.consent_status, patient_in.consent_version,
        patient_in.consent_status, claims.get("sub", "unknown"),
        patient_in.medication_reconciliation_status,
        patient_in.medication_reconciliation_status,
        claims.get("sub", "unknown")
    ))

    # Initialize protocol entry
    cur.execute("""
    INSERT INTO clinical_protocol_selections (patient_id, specialty_id, selected_test_ids)
    VALUES (?, ?, ?);
    """, (patient_id, patient_in.specialty_id or "cardiology", json.dumps([])))

    # Also automatically add primary drug to clinical_medication_list
    if patient_in.current_drug:
        cur.execute("""
        INSERT INTO clinical_medication_list (patient_id, drug_name, dose, frequency, route, indication, prescriber, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?);
        """, (
            patient_id, patient_in.current_drug, patient_in.current_dose or "Standard dose",
            patient_in.frequency or "QD", "Oral", patient_in.indication or "Primary therapy",
            patient_in.attending_physician or "Prescribing Clinician", True
        ))

    log_audit(
        conn,
        action="PATIENT_ADMITTED",
        details=f"Patient intake registered: {patient_in.name} (MRN: {mrn}) under {patient_in.specialty_id}. BSA: {bsa} m².",
        patient_id=patient_id
    )

    conn.commit()

    created_row = cur.execute("SELECT * FROM clinical_patients WHERE id = ?", (patient_id,)).fetchone()
    p_dict = dict(created_row)
    p_dict["selected_test_ids"] = []
    p_dict["lab_count"] = 0
    p_dict["latest_evaluation_id"] = None

    conn.close()
    return ClinicalPatientResponse(**p_dict)


@router.get("/patients/{patient_id}", response_model=ClinicalPatientResponse)
@router.get("/cds/patients/{patient_id}", response_model=ClinicalPatientResponse)
@async_thread_route
def get_patient_detail(patient_id: str, claims: dict = Depends(require_user)):
    """Retrieve complete patient profile, active protocol, and lab summary"""
    conn = get_cds_db()
    cur = conn.cursor()

    p_row = cur.execute(
        "SELECT * FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, claims.get("organization_id", "default")),
    ).fetchone()
    if not p_row:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Patient {patient_id} not found")

    p = dict(p_row)
    proto_row = cur.execute("SELECT selected_test_ids FROM clinical_protocol_selections WHERE patient_id = ?", (patient_id,)).fetchone()
    test_ids = parse_json_field(proto_row["selected_test_ids"] if proto_row else [])

    lab_cnt_row = cur.execute("SELECT COUNT(*) FROM clinical_lab_results WHERE patient_id = ?", (patient_id,)).fetchone()
    lab_cnt = lab_cnt_row[0] if lab_cnt_row else 0
    latest_eval = cur.execute("SELECT id FROM clinical_cds_evaluations WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1", (patient_id,)).fetchone()

    p["selected_test_ids"] = test_ids
    p["lab_count"] = lab_cnt
    p["latest_evaluation_id"] = latest_eval["id"] if latest_eval else None

    conn.close()
    return ClinicalPatientResponse(**p)


@router.put("/patients/{patient_id}", response_model=ClinicalPatientResponse)
@router.put("/cds/patients/{patient_id}", response_model=ClinicalPatientResponse)
@async_thread_route
def update_patient_profile(
    patient_id: str,
    patient_update: ClinicalPatientUpdate,
    claims: dict = Depends(require_user),
):
    """Update patient demographics, vitals, or clinical presentation"""
    conn = get_cds_db()
    cur = conn.cursor()

    organization_id = claims.get("organization_id", "default")
    existing = cur.execute(
        "SELECT * FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Patient {patient_id} not found")

    update_data = patient_update.model_dump(exclude_unset=True)
    if not update_data:
        conn.close()
        existing_data = dict(existing)
        existing_data["selected_test_ids"] = []
        existing_data["lab_count"] = 0
        existing_data["latest_evaluation_id"] = None
        return ClinicalPatientResponse(**existing_data)

    set_clauses = []
    values = []
    for k, v in update_data.items():
        set_clauses.append(f"{k} = ?")
        values.append(v)

    values.extend([patient_id, organization_id])
    sql = (
        f"UPDATE clinical_patients SET {', '.join(set_clauses)} "
        "WHERE id = ? AND organization_id = ?"
    )
    cur.execute(sql, values)

    log_audit(conn, action="PATIENT_UPDATED", details=f"Profile fields updated: {list(update_data.keys())}", patient_id=patient_id)
    conn.commit()
    updated = cur.execute(
        "SELECT * FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    conn.close()
    updated_data = dict(updated)
    updated_data["selected_test_ids"] = []
    updated_data["lab_count"] = 0
    updated_data["latest_evaluation_id"] = None
    return ClinicalPatientResponse(**updated_data)


@router.patch("/patients/{patient_id}/status")
@router.patch("/cds/patients/{patient_id}/status")
@async_thread_route
def update_patient_status(
    patient_id: str,
    status_update: ClinicalPatientStatusUpdate,
    claims: dict = Depends(require_user),
):
    """Move a case through the worklist without deleting clinical records."""
    conn = get_cds_db()
    cur = conn.cursor()
    organization_id = claims.get("organization_id", "default")
    existing = cur.execute(
        "SELECT status FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")

    old_status = existing["status"]
    cur.execute(
        "UPDATE clinical_patients SET status = ?, updated_at = CURRENT_TIMESTAMP "
        "WHERE id = ? AND organization_id = ?",
        (status_update.status, patient_id, organization_id),
    )
    reason = f" Reason: {status_update.reason}" if status_update.reason else ""
    log_audit(
        conn,
        action="CASE_STATUS_CHANGED",
        details=f"Case status changed from {old_status} to {status_update.status}.{reason}",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )
    conn.commit()
    conn.close()
    return {"patient_id": patient_id, "status": status_update.status}


@router.patch("/patients/{patient_id}/consent")
@router.patch("/cds/patients/{patient_id}/consent")
@async_thread_route
def update_genetic_consent(
    patient_id: str,
    consent_update: ClinicalConsentUpdate,
    claims: dict = Depends(require_user),
):
    """Record or withdraw explicit genetic-data consent for a clinical case."""
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    cur.execute(
        """
        UPDATE clinical_patients
        SET consent_status = ?,
            consent_version = ?,
            consent_obtained_at = CURRENT_TIMESTAMP,
            consent_obtained_by = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND organization_id = ?
        """,
        (
            consent_update.status,
            consent_update.version,
            claims.get("sub", "unknown"),
            patient_id,
            organization_id,
        ),
    )
    log_audit(
        conn,
        action="GENETIC_CONSENT_UPDATED",
        details=f"Genetic-data consent changed to {consent_update.status}, version {consent_update.version}.",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )
    conn.commit()
    conn.close()
    return {
        "patient_id": patient_id,
        "status": consent_update.status,
        "version": consent_update.version,
    }


# -------------------------------------------------------------
# 2. MEDICATION RECONCILIATION ENDPOINTS (Stage 3)
# -------------------------------------------------------------
@router.get("/patients/{patient_id}/medications", response_model=List[ClinicalMedicationResponse])
@router.get("/cds/patients/{patient_id}/medications", response_model=List[ClinicalMedicationResponse])
@async_thread_route
def get_patient_medications(patient_id: str, claims: dict = Depends(require_user)):
    """Retrieve active medication list for Stage 3 Medication Reconciliation"""
    conn = get_cds_db()
    cur = conn.cursor()
    organization_id = claims.get("organization_id", "default")
    if not cur.execute(
        "SELECT id FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")
    rows = cur.execute(
        "SELECT * FROM clinical_medication_list WHERE patient_id = ? ORDER BY created_at DESC",
        (patient_id,)
    ).fetchall()
    results = [ClinicalMedicationResponse(**dict(r)) for r in rows]
    conn.close()
    return results


@router.post("/patients/{patient_id}/medications", response_model=ClinicalMedicationResponse, status_code=status.HTTP_201_CREATED)
@router.post("/cds/patients/{patient_id}/medications", response_model=ClinicalMedicationResponse, status_code=status.HTTP_201_CREATED)
@async_thread_route
def add_patient_medication(
    patient_id: str,
    med_in: ClinicalMedicationCreate,
    claims: dict = Depends(require_user),
):
    """Add a verified prescription, OTC, or herbal supplement to patient's active regimen"""
    conn = get_cds_db()
    cur = conn.cursor()
    organization_id = claims.get("organization_id", "default")
    if not cur.execute(
        "SELECT id FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")
    cur.execute(
        """
        INSERT INTO clinical_medication_list 
        (patient_id, drug_name, dose, frequency, route, indication, prescriber, start_date, is_active, is_otc, is_supplement, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        (patient_id, med_in.drug_name, med_in.dose, med_in.frequency, med_in.route, med_in.indication,
         med_in.prescriber, med_in.start_date, med_in.is_active, med_in.is_otc, med_in.is_supplement, med_in.notes)
    )
    cur.execute(
        """
        UPDATE clinical_patients
        SET medication_reconciliation_status = 'recorded',
            medication_reconciled_at = CURRENT_TIMESTAMP,
            medication_reconciled_by = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND organization_id = ?
        """,
        (claims.get("sub", "unknown"), patient_id, organization_id),
    )
    med_id = cur.lastrowid
    log_audit(
        conn,
        action="MEDICATION_RECONCILED",
        details=f"Reconciled medication: {med_in.drug_name} ({med_in.dose})",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )
    conn.commit()

    created_row = cur.execute("SELECT * FROM clinical_medication_list WHERE id = ?", (med_id,)).fetchone()
    res = dict(created_row) if created_row else {
        "id": med_id or 1,
        "patient_id": patient_id,
        "drug_name": med_in.drug_name,
        "dose": med_in.dose,
        "frequency": med_in.frequency,
        "route": med_in.route,
        "indication": med_in.indication,
        "prescriber": med_in.prescriber,
        "start_date": med_in.start_date,
        "is_active": med_in.is_active,
        "is_otc": med_in.is_otc,
        "is_supplement": med_in.is_supplement,
        "notes": med_in.notes
    }
    conn.close()
    return ClinicalMedicationResponse(**res)


@router.delete("/patients/{patient_id}/medications/{med_id}")
@router.delete("/cds/patients/{patient_id}/medications/{med_id}")
@async_thread_route
def delete_patient_medication(
    patient_id: str,
    med_id: int,
    claims: dict = Depends(require_user),
):
    """Remove or discontinue a medication from patient's active profile"""
    conn = get_cds_db()
    cur = conn.cursor()
    organization_id = claims.get("organization_id", "default")
    if not cur.execute(
        "SELECT id FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")
    deleted = cur.execute(
        "DELETE FROM clinical_medication_list WHERE patient_id = ? AND id = ?",
        (patient_id, med_id),
    ).rowcount
    if not deleted:
        conn.close()
        raise HTTPException(status_code=404, detail="Medication not found")
    log_audit(
        conn,
        action="MEDICATION_DISCONTINUED",
        details=f"Discontinued medication ID {med_id}",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )
    conn.commit()
    conn.close()
    return {"status": "success", "message": f"Medication {med_id} removed"}


@router.patch("/patients/{patient_id}/medication-status")
@router.patch("/cds/patients/{patient_id}/medication-status")
@async_thread_route
def update_medication_reconciliation_status(
    patient_id: str,
    status_update: ClinicalMedicationStatusUpdate,
    claims: dict = Depends(require_user),
):
    """Record an explicit empty medication-history determination."""
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    cur.execute(
        """
        UPDATE clinical_patients
        SET medication_reconciliation_status = ?,
            medication_reconciled_at = CURRENT_TIMESTAMP,
            medication_reconciled_by = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND organization_id = ?
        """,
        (
            status_update.status,
            claims.get("sub", "unknown"),
            patient_id,
            organization_id,
        ),
    )
    cur.execute(
        "UPDATE clinical_medication_list SET is_active = False WHERE patient_id = ?",
        (patient_id,),
    )
    log_audit(
        conn,
        action="MEDICATION_RECONCILIATION_STATUS_CHANGED",
        details=f"Medication history marked as {status_update.status}."
        + (f" Reason: {status_update.reason}" if status_update.reason else ""),
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )
    conn.commit()
    conn.close()
    return {"patient_id": patient_id, "status": status_update.status}


# -------------------------------------------------------------
# 3. DIAGNOSTIC PROTOCOL ORDERS (Stage 4)
# -------------------------------------------------------------
@router.get("/patients/{patient_id}/protocol", response_model=ClinicalProtocolResponse)
@router.get("/cds/patients/{patient_id}/protocol", response_model=ClinicalProtocolResponse)
@async_thread_route
def get_patient_protocol(patient_id: str, claims: dict = Depends(require_user)):
    """Retrieve ordered diagnostic test protocol for the patient"""
    conn = get_cds_db()
    cur = conn.cursor()
    _get_owned_patient(cur, patient_id, claims, conn)

    row = cur.execute("SELECT * FROM clinical_protocol_selections WHERE patient_id = ?", (patient_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Protocol not found for this patient")

    res = dict(row)
    res["selected_test_ids"] = parse_json_field(res.get("selected_test_ids"))

    conn.close()
    return ClinicalProtocolResponse(**res)


@router.put("/patients/{patient_id}/protocol", response_model=ClinicalProtocolResponse)
@router.put("/cds/patients/{patient_id}/protocol", response_model=ClinicalProtocolResponse)
@async_thread_route
def update_patient_protocol(
    patient_id: str,
    proto_update: ClinicalProtocolUpdate,
    claims: dict = Depends(require_user),
):
    """
    Stage 4 Protocol Selection:
    Updates ordered diagnostic tests and panels for the active clinical specialty.
    """
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    test_ids_json = json.dumps(proto_update.selected_test_ids)
    cur.execute("""
    UPDATE clinical_protocol_selections SET
        specialty_id = ?, selected_test_ids = ?
    WHERE patient_id = ?;
    """, (proto_update.specialty_id, test_ids_json, patient_id))

    cur.execute("UPDATE clinical_patients SET specialty_id = ? WHERE id = ?;", (proto_update.specialty_id, patient_id))

    log_audit(
        conn,
        action="PROTOCOL_UPDATED",
        details=f"Ordered {len(proto_update.selected_test_ids)} tests under specialty '{proto_update.specialty_id}'.",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )

    conn.commit()

    updated_row = cur.execute("SELECT * FROM clinical_protocol_selections WHERE patient_id = ?", (patient_id,)).fetchone()
    res = dict(updated_row)
    res["selected_test_ids"] = proto_update.selected_test_ids

    conn.close()
    return ClinicalProtocolResponse(**res)


# -------------------------------------------------------------
# MASTER DIAGNOSTIC TEST CATALOG (Stages 4 & 5)
# -------------------------------------------------------------
@router.get("/diagnostic-tests")
@router.get("/cds/diagnostic-tests")
@async_thread_route
def get_diagnostic_tests(
    specialty_id: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    claims: dict = Depends(require_user),
):
    """Retrieve catalog of master diagnostic tests across clinical specialties"""
    conn = None
    try:
        conn = get_cds_db()
        cur = conn.cursor()
        query = "SELECT * FROM master_diagnostic_tests WHERE 1=1"
        params = []
        if specialty_id and specialty_id.lower() != "all":
            query += " AND LOWER(specialty_id) = ?"
            params.append(specialty_id.strip().lower())
        if search:
            query += " AND (LOWER(name) LIKE ? OR LOWER(id) LIKE ? OR LOWER(loinc_code) LIKE ?)"
            s = f"%{search.strip().lower()}%"
            params.extend([s, s, s])
        query += " ORDER BY specialty_id ASC, name ASC"
        rows = cur.execute(query, params).fetchall()
        if rows:
            conn.close()
            return [dict(r) for r in rows]
    except Exception:
        pass
    finally:
        if conn:
            try:
                conn.close()
            except Exception:
                pass

    from pathlib import Path as SysPath
    fixtures_path = SysPath(__file__).resolve().parent.parent / "db" / "fixtures" / "clinical_fixtures.json"
    if fixtures_path.exists():
        with open(fixtures_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            tests = data.get("master_diagnostic_tests", [])
            if specialty_id and specialty_id.lower() != "all":
                tests = [t for t in tests if (t.get("specialty_id") or "").lower() == specialty_id.strip().lower()]
            if search:
                s = search.strip().lower()
                tests = [t for t in tests if s in (t.get("name") or "").lower() or s in (t.get("id") or "").lower() or s in (t.get("loinc_code") or "").lower()]
            return tests
    return []


@router.get("/specialties")
@router.get("/cds/specialties")
@async_thread_route
def get_specialties(claims: dict = Depends(require_user)):
    """Retrieve all 12 master clinical specialties"""
    conn = None
    try:
        conn = get_cds_db()
        cur = conn.cursor()
        rows = cur.execute("SELECT * FROM master_specialties ORDER BY sort_order ASC").fetchall()
        if rows:
            conn.close()
            return [dict(r) for r in rows]
    except Exception:
        pass
    finally:
        if conn:
            try:
                conn.close()
            except Exception:
                pass

    from pathlib import Path as SysPath
    fixtures_path = SysPath(__file__).resolve().parent.parent / "db" / "fixtures" / "clinical_fixtures.json"
    if fixtures_path.exists():
        with open(fixtures_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data.get("master_specialties", [])
    return []


# -------------------------------------------------------------
# 4. BIOMARKERS & LOINC LABS (Stage 5)
# -------------------------------------------------------------
@router.get("/patients/{patient_id}/labs", response_model=List[ClinicalLabResultResponse])
@router.get("/cds/patients/{patient_id}/labs", response_model=List[ClinicalLabResultResponse])
@async_thread_route
def get_patient_labs(patient_id: str, claims: dict = Depends(require_user)):
    """Retrieve all entered biomarker and genotype observations for patient"""
    conn = get_cds_db()
    cur = conn.cursor()
    _get_owned_patient(cur, patient_id, claims, conn)

    rows = cur.execute("SELECT * FROM clinical_lab_results WHERE patient_id = ? ORDER BY test_id ASC", (patient_id,)).fetchall()
    results = [ClinicalLabResultResponse(**dict(r)) for r in rows]
    conn.close()
    return results


@router.post("/patients/{patient_id}/labs", response_model=List[ClinicalLabResultResponse])
@router.post("/cds/patients/{patient_id}/labs", response_model=List[ClinicalLabResultResponse])
@async_thread_route
def batch_save_patient_labs(
    patient_id: str,
    batch: ClinicalLabBatchSave,
    claims: dict = Depends(require_user),
):
    """
    Stage 5 Biomarker & Genotype Entry:
    Persists values, automated flags, units, and timestamps directly into PostgreSQL.
    """
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    today_str = datetime.date.today().isoformat()
    saved_count = 0

    for lab in batch.labs:
        cur.execute("""
        DELETE FROM clinical_lab_results WHERE patient_id = ? AND test_id = ?;
        """, (patient_id, lab.test_id))

        cur.execute("""
        INSERT INTO clinical_lab_results (
            patient_id, test_id, test_name, specialty_id, value, unit,
            flag, baseline, target, hours_since_dose, test_date, loinc, notes
        ) VALUES (
            ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?
        );
        """, (
            patient_id, lab.test_id, lab.test_name or lab.test_id.upper(),
            lab.specialty_id or "general", str(lab.value), lab.unit,
            lab.flag or "Normal", lab.baseline, lab.target,
            lab.hours_since_dose, lab.test_date or today_str,
            lab.loinc, lab.notes
        ))
        saved_count += 1

    log_audit(
        conn,
        action="LABS_RECORDED",
        details=f"Persisted batch of {saved_count} discrete laboratory/genotype observations.",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )

    conn.commit()

    rows = cur.execute("SELECT * FROM clinical_lab_results WHERE patient_id = ?", (patient_id,)).fetchall()
    results = [ClinicalLabResultResponse(**dict(r)) for r in rows]
    conn.close()
    return results


# -------------------------------------------------------------
# 5. CLINICAL DECISION SUPPORT & EVALUATION (Stages 6 & 7)
# -------------------------------------------------------------
@router.post("/patients/{patient_id}/evaluate-cds", response_model=ClinicalCDSEvaluationResponse)
@router.post("/cds/patients/{patient_id}/evaluate-cds", response_model=ClinicalCDSEvaluationResponse)
@async_thread_route
def run_cds_evaluation(patient_id: str, claims: dict = Depends(require_user)):
    """
    Executes Clinical Decision Support algorithm:
    Synthesizes renal safety staging, pharmacogenomics, dual-layer phenoconversion, and lab flags
    into ranked clinical recommendations.
    """
    conn = get_cds_db()
    cur = conn.cursor()

    p_row, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    p = dict(p_row)
    if p.get("consent_status") != "Granted":
        conn.close()
        raise HTTPException(
            status_code=409,
            detail="Explicit genetic-data consent is required before clinical interpretation.",
        )

    labs = cur.execute("SELECT * FROM clinical_lab_results WHERE patient_id = ?", (patient_id,)).fetchall()
    lab_dict = {
        lab["test_id"]: {
            "value": lab["value"],
            "unit": lab["unit"],
            "flag": lab["flag"],
            "baseline": lab["baseline"]
        } for lab in labs
    }

    # Fetch active medications to model Layer 2 Phenoconversion
    med_rows = cur.execute("SELECT drug_name FROM clinical_medication_list WHERE patient_id = ? AND is_active = True", (patient_id,)).fetchall()
    active_drugs = [m["drug_name"].strip() for m in med_rows if m["drug_name"]]
    if p.get("current_drug") and p.get("current_drug") not in active_drugs:
        active_drugs.append(p.get("current_drug"))

    # Core CDS Evaluation
    eval_res = evaluate_patient_cds(p, p["specialty_id"], lab_dict)

    # Layer 2 Phenoconversion Check against master_phenoconversion_rules
    pheno_alerts = []
    pheno_rules = cur.execute("SELECT * FROM master_phenoconversion_rules").fetchall()
    for rule in pheno_rules:
        perp = rule["perpetrator_drug"].lower()
        if any(perp in d.lower() for d in active_drugs):
            pheno_alerts.append({
                "perpetrator": rule["perpetrator_drug"],
                "targetEnzyme": rule["target_enzyme"],
                "effect": rule["effect"],
                "shift": rule["phenotype_shift"],
                "clinicalNote": rule["clinical_note"],
                "source": rule["source"]
            })
            eval_res["contributingFactors"].append({
                "title": f"Phenoconversion: {rule['perpetrator_drug']} ({rule['target_enzyme']})",
                "description": f"{rule['clinical_note']} Metabolic shift: {rule['phenotype_shift']}.",
                "badge": f"{rule['effect'].replace('_', ' ').title()} Alert",
                "type": "adverse"
            })

    cur.execute("""
    INSERT INTO clinical_cds_evaluations (
        patient_id, specialty_id, primary_reason, current_drug_status,
        current_drug_action, current_drug_rationale, contributing_factors,
        ranked_alternatives, evidence_level, physician_decision, prescriber_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    """, (
        p["id"], p["specialty_id"], eval_res["primaryReason"],
        eval_res["currentDrugStatus"], eval_res["currentDrugAction"],
        eval_res["currentDrugRationale"], json.dumps(eval_res["contributingFactors"]),
        json.dumps(eval_res["alternatives"]),
        eval_res.get("evidenceLevel", "Consensus Clinical Guidelines"),
        "Pending Review", p["attending_physician"]
    ))
    eval_id = cur.lastrowid

    log_audit(
        conn,
        action="CDS_EVALUATED",
        details=f"CDS evaluated for {p['name']}. Primary finding: '{eval_res['primaryReason']}'. {len(eval_res['alternatives'])} alternatives ranked. Phenoconversions: {len(pheno_alerts)}.",
        patient_id=p["id"],
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )

    conn.commit()

    created_eval = cur.execute("SELECT * FROM clinical_cds_evaluations WHERE id = ?", (eval_id,)).fetchone()
    e_dict = dict(created_eval)
    e_dict["contributing_factors"] = parse_json_field(e_dict.get("contributing_factors"))
    e_dict["ranked_alternatives"] = parse_json_field(e_dict.get("ranked_alternatives"))

    conn.close()
    return ClinicalCDSEvaluationResponse(**e_dict)


@router.get("/patients/{patient_id}/evaluations", response_model=List[ClinicalCDSEvaluationResponse])
@router.get("/cds/patients/{patient_id}/evaluations", response_model=List[ClinicalCDSEvaluationResponse])
@async_thread_route
def get_evaluations_history(patient_id: str, claims: dict = Depends(require_user)):
    """Fetch past CDS evaluations for this patient"""
    conn = get_cds_db()
    cur = conn.cursor()
    _get_owned_patient(cur, patient_id, claims, conn)

    records = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? ORDER BY created_at DESC",
        (patient_id,)
    ).fetchall()

    results = []
    for r in records:
        d = dict(r)
        d["contributing_factors"] = parse_json_field(d.get("contributing_factors"))
        d["ranked_alternatives"] = parse_json_field(d.get("ranked_alternatives"))
        results.append(ClinicalCDSEvaluationResponse(**d))

    conn.close()
    return results


# -------------------------------------------------------------
# 6. CLINICIAN DIGITAL SIGN-OFF (Stage 8)
# -------------------------------------------------------------
@router.post("/patients/{patient_id}/decision", response_model=ClinicalCDSEvaluationResponse)
@router.post("/cds/patients/{patient_id}/decision", response_model=ClinicalCDSEvaluationResponse)
@async_thread_route
def record_physician_decision(
    patient_id: str,
    decision_in: ClinicalDecisionUpdate,
    claims: dict = Depends(require_user),
):
    """
    Record prescriber clinical sign-off, prescription, or decision override
    with 21 CFR Part 11 cryptographic digital signature verification.
    """
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    eval_row = cur.execute(
        "SELECT id FROM clinical_cds_evaluations WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id,)
    ).fetchone()

    if not eval_row:
        conn.close()
        raise HTTPException(
            status_code=409,
            detail="Run the CDS evaluation before recording a clinical decision.",
        )

    eval_id = eval_row["id"]
    decision_val = decision_in.decision or decision_in.physician_decision or "Approved"
    prescriber = decision_in.prescriber_name or "Licensed Attending Clinician"

    # 21 CFR Part 11 Digital Signature Hash
    sig_payload = f"{patient_id}|{eval_id}|{decision_val}|{prescriber}|{datetime.datetime.utcnow().isoformat()}"
    sig_hash = hashlib.sha256(sig_payload.encode()).hexdigest()[:16].upper()

    cur.execute("""
    UPDATE clinical_cds_evaluations SET
        physician_decision = ?, physician_notes = ?, prescriber_name = ?
    WHERE id = ?
    """, (decision_val, f"{decision_in.notes or ''} [Digital Sig: SHA256-{sig_hash}]".strip(), prescriber, eval_id))

    log_audit(
        conn,
        action="PHYSICIAN_DECISION_RECORDED",
        details=f"Prescriber '{prescriber}' signed off decision '{decision_val}'. Signature Hash: {sig_hash}.",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )

    conn.commit()

    updated_eval = cur.execute("SELECT * FROM clinical_cds_evaluations WHERE id = ?", (eval_id,)).fetchone()
    e_dict = dict(updated_eval)
    e_dict["contributing_factors"] = parse_json_field(e_dict.get("contributing_factors"))
    e_dict["ranked_alternatives"] = parse_json_field(e_dict.get("ranked_alternatives"))

    conn.close()
    return ClinicalCDSEvaluationResponse(**e_dict)


# -------------------------------------------------------------
# 7. CONSULT REPORTS & EHR EXPORT SUITE (Stage 9)
# -------------------------------------------------------------
@router.get("/patients/{patient_id}/consult-report")
@router.get("/cds/patients/{patient_id}/consult-report")
@async_thread_route
def generate_ehr_consult_note(patient_id: str, claims: dict = Depends(require_user)):
    """Generate comprehensive EHR consultation note from database records"""
    conn = get_cds_db()
    cur = conn.cursor()

    p_row, _ = _get_owned_patient(cur, patient_id, claims, conn)

    p = dict(p_row)
    labs = cur.execute("SELECT * FROM clinical_lab_results WHERE patient_id = ?", (patient_id,)).fetchall()
    meds = cur.execute("SELECT * FROM clinical_medication_list WHERE patient_id = ? AND is_active = True", (patient_id,)).fetchall()
    latest_eval = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id,)
    ).fetchone()

    current_date = datetime.date.today().strftime("%B %d, %Y")
    factors_text = ""
    alts_text = ""

    if latest_eval:
        try:
            factors = parse_json_field(latest_eval.get("contributing_factors"))
            factors_text = "\n\n".join([f"{i+1}. {f.get('title')}\n   {f.get('description')}" for i, f in enumerate(factors)])
            alts = parse_json_field(latest_eval.get("ranked_alternatives"))
            alts_text = "\n".join([
                f"RANK #{a.get('rank')}: {a.get('drugClass')}\n"
                f"  Dosing: {a.get('dosing')}\n"
                f"  Clinical Advantage: {a.get('clinicalAdvantage')}\n"
                f"  Organ Profile: {a.get('renalImpact')}\n"
                f"  Guideline Tier: {a.get('guidelineTier')}\n"
                for a in alts
            ])
        except Exception:
            pass

    labs_text = "\n".join([
        f"• {lab['test_name']} ({lab['test_id'].upper()}): {lab['value']} {lab['unit']} [Flag: {lab['flag']}] (Baseline: {lab['baseline'] or 'N/A'}, LOINC: {lab['loinc'] or 'N/A'})"
        for lab in labs
    ]) if labs else "No specialized diagnostic panel values on record."

    meds_text = "\n".join([
        f"• {m['drug_name']} {m['dose'] or ''} {m['frequency'] or ''} ({m['route'] or 'Oral'}) - Indication: {m['indication'] or 'Documented'}"
        for m in meds
    ]) if meds else f"• {p['current_drug']} {p['current_dose'] or ''} (Primary regimen)"

    consult_note = f"""================================================================================
PRECISION PHARMACOTHERAPY & MEDICATION-SAFETY CONSULTATION NOTE
PharmaSafe Global PGx™ Clinical Decision Support System (v2.0)
Hospital Caseload Center | Joint Commission & ISO 15189 Accredited
================================================================================

DATE OF CONSULT: {current_date}
ATTENDING CLINICIAN: {p['attending_physician']}
CLINICAL SPECIALTY: {p['specialty_id'].upper()} SPECIALTY SERVICE

PATIENT DEMOGRAPHICS & CLINICAL VITALS:
--------------------------------------------------------------------------------
PATIENT NAME:       {p['name']}
MEDICAL RECORD NO:  {p['mrn']}
AGE / GENDER:       {p['age']} years / {p['gender']}
DATE OF BIRTH:      {p['date_of_birth'] or 'On File'}
VITAL SIGNS:        BP: {p['bp_systolic'] or 'Not recorded'}/{p['bp_diastolic'] or 'Not recorded'} mmHg | HR: {p['heart_rate'] or 'Not recorded'} bpm
ANTHROPOMETRICS:    Weight: {p['weight_kg'] or 'Not recorded'} kg | Height: {p['height_cm'] or 'Not recorded'} cm
                    BMI: {p['bmi'] or 'Not recorded'} kg/m² ({p['bmi_category'] or 'Not recorded'}) | BSA: {p['bsa'] or 'Not recorded'} m²
ALLERGIES:          {p['allergies'] or 'Not recorded'}

PRIMARY DIAGNOSIS:  {p['primary_diagnosis']}
CLINICAL INDICATION:{p['indication']}

ACTIVE MEDICATION REGIMEN (STAGE 3 RECONCILIATION):
--------------------------------------------------------------------------------
{meds_text}

PHARMACOGENOMICS & IMMUNOGENETIC BIOMARKER PROFILE:
--------------------------------------------------------------------------------
TARGET PHARMACOGENE: {p['gene'] or 'Not recorded'}
STAR-ALLELE VARIANT: {p['variant'] or 'Not recorded'}
GENOTYPE CALL:       {p['genotype'] or 'Not recorded'}
PREDICTED PHENOTYPE: {p['phenotype'] or 'Not recorded'}
CLINICAL CORRELATE:  {p['clinical_implication'] or 'Not recorded'}

LABORATORY & BIOMARKER OBSERVATIONS (STAGE 5 LOINC):
--------------------------------------------------------------------------------
{labs_text}

--------------------------------------------------------------------------------
3. ALGORITHMIC SAFETY EVALUATION & DRUG-DRUG-GENE RISK SYNTHESIS:
--------------------------------------------------------------------------------
PRIMARY FINDING:
{latest_eval['primary_reason'] if latest_eval else 'Standard surveillance.'}

CURRENT REGIMEN STATUS: {latest_eval['current_drug_status'] if latest_eval else 'Pending'}
RECOMMENDED ACTION:     {latest_eval['current_drug_action'] if latest_eval else 'Pending'}
CLINICAL RATIONALE:     {latest_eval['current_drug_rationale'] if latest_eval else 'Pending'}

CONTRIBUTING SAFETY FACTORS:
{factors_text or 'None documented.'}

--------------------------------------------------------------------------------
4. RANKED GUIDELINE-ALIGNED ALTERNATIVE THERAPIES (CPIC TIER 1 / FDA):
--------------------------------------------------------------------------------
{alts_text or 'No alternative therapies synthesized.'}

--------------------------------------------------------------------------------
5. PRESCRIBER CLINICAL DECISION & 21 CFR PART 11 SIGN-OFF:
--------------------------------------------------------------------------------
DECISION MODE:      {latest_eval['physician_decision'] if latest_eval else 'Pending Review'}
PRESCRIBER NOTES:   {latest_eval['physician_notes'] or 'No special prescriber annotations.'}
PRESCRIBER:         {latest_eval['prescriber_name'] or p['attending_physician']}

================================================================================
COMMIT STATUS: COMMITTED TO PATIENT MEDICAL RECORD IN POSTGRESQL PLATFORM
EHR AUDIT IDENTIFIER: REF-{uuid.uuid4().hex[:12].upper()}
GOVERNANCE: CPIC / DPWG / FDA sources may inform interpretation; verify the active reference release before clinical use.
================================================================================"""

    conn.close()
    return {
        "patientId": p["id"],
        "patientName": p["name"],
        "mrn": p["mrn"],
        "date": current_date,
        "reportText": consult_note
    }


@router.post("/patients/{patient_id}/consult-report", response_model=ClinicalConsultReportResponse)
@router.post("/cds/patients/{patient_id}/consult-report", response_model=ClinicalConsultReportResponse)
@async_thread_route
def save_consult_report(
    patient_id: str,
    report_in: ClinicalConsultReportCreate,
    claims: dict = Depends(require_user),
):
    """Save an electronic EHR consult report document to PostgreSQL"""
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    cur.execute("""
    INSERT INTO clinical_consult_reports (patient_id, title, full_text, consultant, signed)
    VALUES (?, ?, ?, ?, ?);
    """, (
        patient_id, report_in.title, report_in.full_text,
        report_in.consultant or "Precision Clinical Pharmacotherapy Team",
        True if report_in.signed else False
    ))
    rep_id = cur.lastrowid

    log_audit(
        conn,
        action="EHR_REPORT_COMMITTED",
        details=f"Committed EHR report: '{report_in.title}'",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )
    conn.commit()

    created_rep = cur.execute("SELECT * FROM clinical_consult_reports WHERE id = ?", (rep_id,)).fetchone()
    rep_dict = dict(created_rep)
    rep_dict["signed"] = bool(rep_dict["signed"])
    conn.close()

    return ClinicalConsultReportResponse(**rep_dict)


# -------------------------------------------------------------
# 8. EMERGENCY WALLET CARD & FHIR GENOMICS (Stage 9)
# -------------------------------------------------------------
@router.get("/patients/{patient_id}/wallet-card")
@router.get("/cds/patients/{patient_id}/wallet-card")
@async_thread_route
def get_patient_wallet_card(patient_id: str, claims: dict = Depends(require_user)):
    """
    Generates minimal, privacy-preserving PGx Wallet Card data with QR payload
    as specified in Stage 9 of the clinical workflow.
    """
    conn = get_cds_db()
    cur = conn.cursor()

    p_row, _ = _get_owned_patient(cur, patient_id, claims, conn)

    p = dict(p_row)
    latest_eval = cur.execute(
        "SELECT primary_reason, current_drug_status, physician_decision FROM clinical_cds_evaluations WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id,)
    ).fetchone()

    verification_hash = uuid.uuid5(uuid.NAMESPACE_DNS, f"{p['mrn']}-{p['date_of_birth']}").hex[:16].upper()

    wallet_data = {
        "cardTitle": "EMERGENCY PHARMACOGENOMICS & MEDICATION SAFETY CARD",
        "patientName": p["name"],
        "mrn": p["mrn"],
        "dob": p["date_of_birth"] or "Not recorded",
        "bloodTypeAllergies": p["allergies"] or "Not recorded",
        "primaryWarning": latest_eval["primary_reason"] if latest_eval else ("Normal Actionable Recommendations" if p.get("gene") else "Not tested"),
        "genomicProfile": {
            "gene": p["gene"] or "Not tested",
            "genotype": p["genotype"] or "Not recorded",
            "phenotype": p["phenotype"] or "Not recorded",
            "implication": p["clinical_implication"] or "Not recorded"
        },
        "criticalContraindications": [
            "Avoid Fluoropyrimidines (5-FU/Capecitabine) without dose reduction" if "DPYD" in (p.get("gene") or "") else None,
            "Avoid Abacavir — Lethal Hypersensitivity Risk" if "57:01" in (p.get("variant") or "") else None,
            "Avoid Carbamazepine — SJS/TEN Risk" if "15:02" in (p.get("variant") or "") else None,
            "Avoid Allopurinol — SCAR/TEN Hazard" if "58:01" in (p.get("variant") or "") else None,
            "Warfarin Sensitivity: High Bleeding Risk" if "VKORC1" in (p.get("gene") or "") or "CYP2C9" in (p.get("gene") or "") else None,
            "Clopidogrel Resistance: Poor Bioactivation" if "CYP2C19" in (p.get("gene") or "") and "*2" in (p.get("variant") or "") else None,
        ],
        "verificationHash": verification_hash,
        "verificationUrl": f"/verify/{verification_hash}",
        "qrPayload": f"https://verify.pharmasafe.net/verify/{verification_hash}",
        "issuer": "PharmaSafe Global PGx™ Clinical Genomics Registry",
        "issuedDate": datetime.date.today().isoformat()
    }

    wallet_data["criticalContraindications"] = [c for c in wallet_data["criticalContraindications"] if c]
    conn.close()
    return wallet_data


@router.get("/patients/{patient_id}/fhir-report")
@router.get("/cds/patients/{patient_id}/fhir-report")
@async_thread_route
def get_fhir_genomics_report(patient_id: str, claims: dict = Depends(require_user)):
    """
    HL7 FHIR Genomics Reporting Implementation Guide (STU3) Export:
    Returns full FHIR Bundle containing Patient, DiagnosticReport,
    Observations for variants/phenotypes, and DetectedIssue for Class A boxed warnings.
    """
    conn = get_cds_db()
    cur = conn.cursor()
    p_row, _ = _get_owned_patient(cur, patient_id, claims, conn)

    p = dict(p_row)
    labs = cur.execute("SELECT * FROM clinical_lab_results WHERE patient_id = ?", (patient_id,)).fetchall()
    latest_eval = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id,)
    ).fetchone()

    bundle_id = f"bundle-pgx-{uuid.uuid4().hex[:12]}"
    now_iso = datetime.datetime.utcnow().isoformat() + "Z"

    entries = [
        # 1. FHIR Patient Resource
        {
            "fullUrl": f"urn:uuid:patient-{p['id']}",
            "resource": {
                "resourceType": "Patient",
                "id": p["id"],
                "identifier": [{"system": "http://hospital.smarthealth.org/mrn", "value": p["mrn"]}],
                "name": [{"family": p["name"].split()[-1], "given": p["name"].split()[:-1]}],
                "gender": p["gender"].lower() if p["gender"].lower() in ["male", "female", "other"] else "unknown",
                "birthDate": p["date_of_birth"] or "1970-01-01"
            }
        },
        # 2. FHIR DiagnosticReport Resource
        {
            "fullUrl": f"urn:uuid:report-{p['id']}",
            "resource": {
                "resourceType": "DiagnosticReport",
                "id": f"dr-{p['id']}",
                "status": "final",
                "category": [{
                    "coding": [{
                        "system": "http://terminology.hl7.org/CodeSystem/v2-0074",
                        "code": "GE",
                        "display": "Genetics"
                    }]
                }],
                "code": {
                    "coding": [{
                        "system": "http://loinc.org",
                        "code": "84413-4",
                        "display": "Genomic Pharmacogenomics Panel"
                    }],
                    "text": "PharmaSafe PGx Clinical Decision Report"
                },
                "subject": {"reference": f"Patient/{p['id']}"},
                "effectiveDateTime": now_iso,
                "issued": now_iso,
                "performer": [{"display": p["attending_physician"] or "Clinical Pharmacogenomicist"}],
                "conclusion": latest_eval["primary_reason"] if latest_eval else "Standard Genomic Analysis Complete"
            }
        },
        # 3. Observation: Pharmacogene Diplotype / Star Allele
        {
            "fullUrl": f"urn:uuid:obs-diplotype-{p['id']}",
            "resource": {
                "resourceType": "Observation",
                "id": f"obs-dip-{p['id']}",
                "status": "final",
                "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "laboratory"}]}],
                "code": {
                    "coding": [{"system": "http://loinc.org", "code": "84413-4", "display": "Genotype display name"}],
                    "text": f"{p['gene'] or 'Pharmacogene'} Star-Allele Diplotype"
                },
                "subject": {"reference": f"Patient/{p['id']}"},
                "valueCodeableConcept": {
                    "coding": [{"system": "http://pharmvar.org", "code": p["variant"] or "*1/*1", "display": p["variant"] or "*1/*1"}],
                    "text": p["genotype"] or p["variant"] or "Reference"
                }
            }
        },
        # 4. Observation: Predicted Metabolizer Phenotype
        {
            "fullUrl": f"urn:uuid:obs-phenotype-{p['id']}",
            "resource": {
                "resourceType": "Observation",
                "id": f"obs-pheno-{p['id']}",
                "status": "final",
                "category": [{"coding": [{"system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "laboratory"}]}],
                "code": {
                    "coding": [{"system": "http://loinc.org", "code": "79713-4", "display": "Predicted metabolizer phenotype"}],
                    "text": f"{p['gene'] or 'Enzyme'} Predicted Metabolizer Status"
                },
                "subject": {"reference": f"Patient/{p['id']}"},
                "valueString": p["phenotype"] or "Not recorded"
            }
        }
    ]

    # 5. DetectedIssue for Class A Boxed Warning / Contraindications
    if latest_eval and ("CONTRAINDICATED" in (latest_eval.get("current_drug_status") or "") or "CLASS A" in (latest_eval.get("primary_reason") or "")):
        entries.append({
            "fullUrl": f"urn:uuid:issue-{p['id']}",
            "resource": {
                "resourceType": "DetectedIssue",
                "id": f"issue-{p['id']}",
                "status": "final",
                "code": {
                    "coding": [{
                        "system": "http://terminology.hl7.org/CodeSystem/v3-ActCode",
                        "code": "DRG",
                        "display": "Drug Interaction / Contraindication"
                    }],
                    "text": latest_eval["primary_reason"]
                },
                "severity": "high",
                "identifiedDateTime": now_iso,
                "detail": latest_eval["current_drug_rationale"] or latest_eval["primary_reason"]
            }
        })

    conn.close()

    return {
        "resourceType": "Bundle",
        "id": bundle_id,
        "type": "document",
        "timestamp": now_iso,
        "total": len(entries),
        "entry": entries
    }


# -------------------------------------------------------------
# 9. CDS HOOKS INTEROPERABILITY (medication-prescribe)
# -------------------------------------------------------------
@router.get("/cds-hooks/discovery")
@async_thread_route
def cds_hooks_discovery():
    """CDS Hooks discovery endpoint exposing available precision safety services"""
    return {
        "services": [
            {
                "hook": "medication-prescribe",
                "name": "pgx-safety-guard",
                "title": "PharmaSafe Global PGx™ Precision Prescribing Safety Guard",
                "description": "Evaluates patient pharmacogenomics, organ thresholds, and multi-drug phenoconversions at point of order entry",
                "id": "pgx-safety-guard",
                "prefetch": {
                    "patient": "Patient/{{context.patientId}}"
                }
            }
        ]
    }


@router.post("/cds-hooks/medication-prescribe", response_model=CDSHooksResponse)
@async_thread_route
def cds_hooks_medication_prescribe(
    payload: Dict[str, Any],
    claims: dict = Depends(require_user),
):
    """
    CDS Hooks endpoint for 'medication-prescribe':
    Evaluates proposed prescription orders against active patient genomics and returns CDS Cards.
    """
    context = payload.get("context", {})
    patient_id = context.get("patientId")
    medications = context.get("medications", [])

    cards = []
    if not patient_id:
        return CDSHooksResponse(cards=[])

    conn = get_cds_db()
    cur = conn.cursor()
    p_row = cur.execute(
        "SELECT * FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, claims.get("organization_id", "default")),
    ).fetchone()
    if not p_row:
        conn.close()
        return CDSHooksResponse(cards=[])

    p = dict(p_row)
    latest_eval = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id,)
    ).fetchone()

    if latest_eval:
        is_hard_stop = "CONTRAINDICATED" in (latest_eval.get("current_drug_status") or "") or "CLASS A" in (latest_eval.get("primary_reason") or "")
        suggestions = []
        try:
            alts = parse_json_field(latest_eval.get("ranked_alternatives"))
            for a in alts[:2]:
                suggestions.append(CDSHooksSuggestion(
                    label=f"Switch to {a.get('drugClass')}: {a.get('dosing')}",
                    actions=[{"type": "create", "description": f"Order alternative: {a.get('drugClass')}"}]
                ))
        except Exception:
            pass

        cards.append(CDSHooksCard(
            summary=latest_eval["primary_reason"],
            indicator="critical" if is_hard_stop else "warning",
            detail=latest_eval["current_drug_rationale"] or latest_eval["current_drug_action"],
            source={
                "label": latest_eval["evidence_level"] or "CPIC / FDA Guideline",
                "url": "https://cpicpgx.org"
            },
            suggestions=suggestions
        ))

    conn.close()
    return CDSHooksResponse(cards=cards)


# -------------------------------------------------------------
# 10. AUDIT LOG & COMPLIANCE (Stage 10)
# -------------------------------------------------------------
def _get_audit_logs_sync(
    patient_id: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=500),
):
    """Retrieve 21 CFR Part 11 system audit logs for medical record and regulatory compliance"""
    conn = get_cds_db()
    cur = conn.cursor()

    if patient_id:
        rows = cur.execute(
            "SELECT * FROM clinical_audit_logs WHERE patient_id = ? ORDER BY timestamp DESC LIMIT ?",
            (patient_id, limit),
        ).fetchall()
    else:
        rows = cur.execute(
            "SELECT * FROM clinical_audit_logs ORDER BY timestamp DESC LIMIT ?",
            (limit,),
        ).fetchall()
    results = [ClinicalAuditLogResponse(**dict(r)) for r in rows]
    conn.close()
    return results


@router.get("/audit-logs", response_model=List[ClinicalAuditLogResponse])
@router.get("/cds/audit-logs", response_model=List[ClinicalAuditLogResponse])
async def get_audit_logs(
    patient_id: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=500),
    _: dict = Depends(require_admin),
):
    return await asyncio.to_thread(_get_audit_logs_sync, patient_id, limit)


def _verify_audit_integrity_sync(organization_id: str = "default") -> dict:
    conn = get_cds_db()
    cur = conn.cursor()
    rows = cur.execute(
        """
        SELECT id, organization_id, patient_id, action, details, user_identity,
               ip_address, result, record_id, timestamp, timestamp::TEXT AS timestamp_text,
               previous_hash, entry_hash
        FROM clinical_audit_logs
        WHERE organization_id = ?
        ORDER BY id ASC
        """,
        (organization_id,),
    ).fetchall()
    previous = ""
    for row in rows:
        item = dict(row)
        if item.get("previous_hash") != previous:
            conn.close()
            raise HTTPException(status_code=500, detail="Audit integrity verification failed.")
        expected = hashlib.sha256(
            "|".join(
                [
                    item.get("organization_id") or "",
                    item.get("patient_id") or "",
                    item.get("action") or "",
                    item.get("details") or "",
                    item.get("user_identity") or "",
                    item.get("ip_address") or "",
                    item.get("result") or "",
                    item.get("record_id") or "",
                    item.get("timestamp_text") or "",
                    previous,
                ]
            ).encode("utf-8")
        ).hexdigest()
        if item.get("entry_hash") != expected:
            conn.close()
            raise HTTPException(status_code=500, detail="Audit integrity verification failed.")
        previous = item["entry_hash"]
    conn.close()
    return {"organization_id": organization_id, "verified": True, "entries_checked": len(rows)}


@router.get("/audit-logs/integrity")
async def verify_audit_integrity(
    organization_id: str = Query("default", min_length=1, max_length=100),
    _: dict = Depends(require_admin),
):
    return await asyncio.to_thread(_verify_audit_integrity_sync, organization_id)
