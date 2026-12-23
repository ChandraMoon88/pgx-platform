
import asyncio
import datetime
import hashlib
import hmac
import json
import logging
import uuid
from functools import wraps
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from app.config import get_settings
from app.db.cds_db import get_cds_db
from app.schemas import (
    AuditAnchorCreateRequest,
    ClinicalPatientCreate, ClinicalPatientUpdate, ClinicalPatientResponse,
    ClinicalPatientStatusUpdate,
    ClinicalMedicationStatusUpdate,
    ClinicalConsentUpdate,
    PatientConsentCreate,
    ClinicalProtocolUpdate, ClinicalProtocolResponse,
    ClinicalLabBatchSave, ClinicalLabResultResponse,
    ClinicalCDSEvaluationResponse, ClinicalDecisionUpdate,
    ClinicalConsultReportCreate, ClinicalConsultReportResponse,
    ClinicalAuditLogResponse,
    ClinicalMedicationCreate, ClinicalMedicationResponse,
    CDSHooksResponse, CDSHooksCard, CDSHooksSuggestion,
    LegalHoldUpdate,
    PatientErasureRequest,
)
from app.services.cds_engine_service import evaluate_patient_cds
from app.services.consent_service import record_consent_sync, require_active_consent_sync
from app.services.drug_decomposition_service import screen_medications_sync
from app.services.release_gate import (
    PROVISIONAL_BANNER_TEXT,
    assert_release_usable,
    build_evidence_snapshot_sync,
    get_active_release_sync,
)
from app.services.retention_service import (
    build_patient_export_bundle_sync,
    execute_patient_erasure_sync,
)
from app.services.universal_parser import parse_locale_decimal
from app.security import (
    _parse_user_modules,
    require_admin,
    require_module,
    verify_password,
    verify_totp_code,
)

logger = logging.getLogger(__name__)


def async_thread_route(handler):
    @wraps(handler)
    async def wrapped(*args, **kwargs):
        return await asyncio.to_thread(handler, *args, **kwargs)
    return wrapped

router = APIRouter(
    prefix="/api",
    tags=["clinical-cds"],
)
settings = get_settings()


def log_audit(
    conn,
    action: str,
    details: str,
    patient_id: Optional[str] = None,
    user_identity: str = "clinical_prescriber",
    ip_address: str = "",
    organization_id: str = settings.DEFAULT_ORGANIZATION_ID,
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
    if not weight_kg or not height_cm or height_cm <= 0 or weight_kg <= 0:
        return None
    return round(((height_cm * weight_kg) / 3600.0) ** 0.5, 2)


def parse_json_field(val: Any, default: Any = None) -> Any:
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


def _caller_org_id(claims: dict) -> str:
    org_id = str(claims.get("organization_id") or "").strip()
    if not org_id:
        raise HTTPException(status_code=403, detail="Organization context is required.")
    return org_id


_PATIENT_COMPAT_FROM = """
FROM v_clinical_patients_compat cp
JOIN clinical_patients cp_raw ON cp_raw.id = cp.id AND cp_raw.organization_id = cp.organization_id
LEFT JOIN LATERAL (
    SELECT drug_name, dose, frequency, notes
    FROM clinical_medication_list m
    WHERE m.patient_id = cp.id AND m.organization_id = cp.organization_id AND COALESCE(m.is_active, TRUE)
    ORDER BY m.id DESC LIMIT 1
) med ON TRUE
LEFT JOIN LATERAL (
    SELECT gene_symbol, variant, genotype, phenotype, clinical_implication
    FROM patient_pgx_profiles p
    WHERE p.patient_id = cp.id AND p.organization_id = cp.organization_id
    ORDER BY p.id DESC LIMIT 1
) pgx ON TRUE
""".strip()

_PATIENT_COMPAT_SELECT = (
    "SELECT cp.*, "
    "cp_raw.sex_at_birth, cp_raw.gender_identity, cp_raw.date_of_birth_partial, cp_raw.age_value, cp_raw.age_unit, "
    "COALESCE(cp.age, CASE WHEN cp_raw.age_unit = 'years' THEN FLOOR(cp_raw.age_value)::INT ELSE 0 END, 0) AS age, "
    "cp.date_of_birth_date::TEXT AS date_of_birth, "
    "CASE WHEN cp.bmi IS NULL THEN NULL WHEN cp.bmi < 18.5 THEN 'Underweight' "
    "WHEN cp.bmi < 25.0 THEN 'Normal' WHEN cp.bmi < 30.0 THEN 'Overweight' ELSE 'Obese' END AS bmi_category, "
    "med.drug_name AS current_drug, med.dose AS current_dose, med.frequency AS frequency, "
    "NULL::TEXT AS duration, med.notes AS adherence, "
    "pgx.gene_symbol AS gene, pgx.variant AS variant, pgx.genotype AS genotype, "
    "pgx.phenotype AS phenotype, pgx.clinical_implication AS clinical_implication "
    + _PATIENT_COMPAT_FROM
)

_LAB_COMPAT_SELECT = (
    "SELECT *, COALESCE(numeric_value::TEXT, '') AS value, ucum_unit AS unit, "
    "COALESCE(unit_status, CASE WHEN ucum_unit IS NULL OR btrim(ucum_unit) = '' THEN 'unknown' ELSE 'known' END) AS unit_status, "
    "observed_at::TEXT AS test_date FROM clinical_lab_results"
)

_KNOWN_LAB_UNITS: frozenset[str] = frozenset({
    "mg/dl", "mmol/l", "ml/min/1.73m2", "ml/min", "u/l", "iu/l", "g/dl", "g/l",
    "ng/ml", "pg/ml", "ug/l", "mcg/l", "umol/l", "pmol/l", "nmol/l", "meq/l",
    "k/ul", "10^9/l", "10^12/l", "%", "s", "sec", "inr", "mmhg", "bpm", "kg",
    "cm", "m2", "mg/l", "copies/ml", "ng/l", "miu/l", "uiu/ml", "mm/hr",
    "ratio", "score", "index", "{score}", "fl", "pg", "cel", "c", "f",
})


def _resolve_lab_unit_status(unit: Optional[str], explicit_status: Optional[str]) -> str:
    if explicit_status in ("known", "unknown", "unrecognized"):
        return explicit_status
    clean = str(unit or "").strip()
    if not clean:
        return "unknown"
    return "known" if clean.lower() in _KNOWN_LAB_UNITS else "unrecognized"


def _get_owned_patient(cur, patient_id: str, claims: dict, conn=None):
    organization_id = _caller_org_id(claims)
    patient = cur.execute(
        f"{_PATIENT_COMPAT_SELECT} WHERE cp.id = ? AND cp.organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    if not patient:
        if conn is not None:
            conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")
    return patient, organization_id



@router.get("/patients", response_model=List[ClinicalPatientResponse])
@router.get("/cds/patients", response_model=List[ClinicalPatientResponse])
@async_thread_route
def get_patients(
    search: Optional[str] = Query(None, description="Search by patient name or MRN"),
    specialty: Optional[str] = Query(None, description="Filter by specialty ID"),
    case_status: Optional[str] = Query(None, alias="status", description="Filter by case status"),
    claims: dict = Depends(require_module("census", "clinical_cds", "signoff", "consult_note")),
):
    organization_id = _caller_org_id(claims)
    conn = get_cds_db()
    cur = conn.cursor()

    query = f"{_PATIENT_COMPAT_SELECT} WHERE cp.organization_id = ?"
    params = [organization_id]

    if search:
        query += " AND (cp.name LIKE ? OR cp.mrn LIKE ?)"
        s = f"%{search.strip()}%"
        params.extend([s, s])
    if specialty:
        query += " AND cp.specialty_id = ?"
        params.append(specialty)
    if case_status:
        query += " AND cp.status = ?"
        params.append(case_status)

    query += " ORDER BY cp.created_at DESC"
    rows = cur.execute(query, params).fetchall()

    results = []
    for row in rows:
        p = dict(row)
        pid = p["id"]

        proto_row = cur.execute(
            "SELECT selected_test_ids FROM clinical_protocol_selections WHERE patient_id = ? AND organization_id = ?",
            (pid, organization_id),
        ).fetchone()
        test_ids = parse_json_field(proto_row["selected_test_ids"] if proto_row else [])

        lab_cnt_row = cur.execute(
            "SELECT COUNT(*) FROM clinical_lab_results WHERE patient_id = ? AND organization_id = ?",
            (pid, organization_id),
        ).fetchone()
        lab_cnt = lab_cnt_row[0] if lab_cnt_row else 0
        latest_eval = cur.execute(
            "SELECT id FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC LIMIT 1",
            (pid, organization_id),
        ).fetchone()

        p["selected_test_ids"] = test_ids
        p["lab_count"] = lab_cnt
        p["latest_evaluation_id"] = latest_eval["id"] if latest_eval else None
        results.append(ClinicalPatientResponse(**p))

    conn.close()
    return results


def _normalize_specialty_id(cur, raw_spec: Optional[str]) -> str:
    s = str(raw_spec or "cardiovascular").strip().lower()
    if not s:
        return "cardiovascular"
    row = cur.execute(
        "SELECT COALESCE(canonical_specialty_id, id) AS cid FROM master_specialties WHERE LOWER(id) = ? LIMIT 1",
        (s,),
    ).fetchone()
    if row and row["cid"]:
        return str(row["cid"])
    legacy_map = {
        "cardiology": "cardiovascular",
        "oncology": "anti-cancer",
        "psychiatry": "psychiatric",
        "infectious_disease": "infections",
        "neurology": "neurological",
    }
    return legacy_map.get(s, s)


@router.post("/patients", response_model=ClinicalPatientResponse, status_code=status.HTTP_201_CREATED)
@router.post("/cds/patients", response_model=ClinicalPatientResponse, status_code=status.HTTP_201_CREATED)
@async_thread_route
def create_patient_intake(
    patient_in: ClinicalPatientCreate,
    claims: dict = Depends(require_module("demographics", "census", "clinical_cds")),
):
    organization_id = _caller_org_id(claims)
    conn = get_cds_db()
    cur = conn.cursor()

    patient_id = f"pt-{uuid.uuid4().hex[:8]}"
    mrn = patient_in.mrn.strip() if patient_in.mrn else f"PT-{uuid.uuid4().int % 900000 + 100000}"
    existing_mrn = cur.execute(
        "SELECT id FROM clinical_patients WHERE organization_id = ? AND mrn = ? LIMIT 1",
        (organization_id, mrn),
    ).fetchone()
    if existing_mrn:
        conn.close()
        raise HTTPException(status_code=409, detail="A patient with this MRN already exists in this organization.")

    bmi, bmi_category = calculate_bmi(patient_in.weight_kg, patient_in.height_cm) if (patient_in.weight_kg and patient_in.height_cm) else (patient_in.bmi, patient_in.bmi_category)
    bsa = calculate_bsa(patient_in.weight_kg, patient_in.height_cm)
    dob_date = None
    dob_partial = patient_in.date_of_birth_partial
    if patient_in.date_of_birth:
        try:
            dob_date = datetime.date.fromisoformat(str(patient_in.date_of_birth).strip()[:10])
        except ValueError:
            dob_date = None
    elif not dob_partial and patient_in.age is not None and int(patient_in.age) >= 0 and (patient_in.age_unit or "years") == "years":
        today = datetime.date.today()
        try:
            dob_date = today.replace(year=max(1900, today.year - int(patient_in.age)))
        except ValueError:
            dob_date = datetime.date(max(1900, today.year - int(patient_in.age)), 1, 1)

    canonical_spec_id = _normalize_specialty_id(cur, patient_in.specialty_id or "cardiovascular")
    cur.execute(
        "INSERT INTO organizations (id, name, organization_type) VALUES (?, ?, 'clinic') ON CONFLICT (id) DO NOTHING;",
        (organization_id, organization_id),
    )

    cur.execute("""
    INSERT INTO clinical_patients (
        organization_id, id, mrn, name, gender, sex_at_birth, gender_identity,
        date_of_birth_date, date_of_birth_partial, age_value, age_unit, phone, email,
        attending_physician, specialty_id, primary_diagnosis, indication,
        allergies, clinical_notes,
        urgency_tier, status, consent_status, consent_version,
        consent_obtained_at, consent_obtained_by,
        medication_reconciliation_status, medication_reconciled_at,
        medication_reconciled_by
    ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?,
        CASE WHEN ? = 'Granted' THEN CURRENT_TIMESTAMP ELSE NULL END, ?,
        ?, CASE WHEN ? <> 'not_recorded' THEN CURRENT_TIMESTAMP ELSE NULL END, ?
    );
    """, (
        organization_id, patient_id, mrn, patient_in.name, patient_in.gender or "Unknown",
        patient_in.sex_at_birth, patient_in.gender_identity,
        dob_date, dob_partial, patient_in.age_value, patient_in.age_unit or "years",
        patient_in.phone, patient_in.email,
        patient_in.attending_physician or "Dr. Sarah Alistair, PharmD",
        canonical_spec_id,
        patient_in.primary_diagnosis, patient_in.indication,
        patient_in.allergies or "No known drug allergies (NKDA)",
        patient_in.clinical_notes, patient_in.urgency_tier or "Routine",
        "Active", patient_in.consent_status, patient_in.consent_version,
        patient_in.consent_status, str(claims.get("sub", "unknown")),
        patient_in.medication_reconciliation_status,
        patient_in.medication_reconciliation_status,
        str(claims.get("sub", "unknown"))
    ))

    if any(
        v is not None
        for v in (
            patient_in.weight_kg,
            patient_in.height_cm,
            patient_in.bp_systolic,
            patient_in.bp_diastolic,
            patient_in.heart_rate,
        )
    ):
        cur.execute("""
        INSERT INTO patient_vitals_measurements (
            organization_id, patient_id, weight_kg, height_cm, bp_systolic, bp_diastolic, heart_rate
        ) VALUES (?, ?, ?, ?, ?, ?, ?);
        """, (
            organization_id, patient_id,
            patient_in.weight_kg, patient_in.height_cm,
            patient_in.bp_systolic, patient_in.bp_diastolic, patient_in.heart_rate,
        ))

    if any(
        v is not None
        for v in (patient_in.gene, patient_in.variant, patient_in.genotype, patient_in.phenotype, patient_in.clinical_implication)
    ):
        gene_sym = None
        if patient_in.gene:
            g_row = cur.execute("SELECT symbol FROM master_genes WHERE UPPER(symbol) = UPPER(?) LIMIT 1", (patient_in.gene.strip(),)).fetchone()
            gene_sym = g_row["symbol"] if g_row else None
        cur.execute("""
        INSERT INTO patient_pgx_profiles (
            organization_id, patient_id, gene_symbol, variant, genotype, phenotype, clinical_implication
        ) VALUES (?, ?, ?, ?, ?, ?, ?);
        """, (
            organization_id, patient_id, gene_sym,
            patient_in.variant, patient_in.genotype, patient_in.phenotype, patient_in.clinical_implication,
        ))

    cur.execute("""
    INSERT INTO clinical_protocol_selections (organization_id, patient_id, specialty_id, selected_test_ids)
    VALUES (?, ?, ?, ?::jsonb);
    """, (organization_id, patient_id, canonical_spec_id, json.dumps([])))

    if patient_in.current_drug:
        cur.execute("""
        INSERT INTO clinical_medication_list (organization_id, patient_id, drug_name, dose, frequency, route, indication, prescriber, is_active, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """, (
            organization_id, patient_id, patient_in.current_drug, patient_in.current_dose or "Standard dose",
            patient_in.frequency or "QD", "Oral", patient_in.indication or "Primary therapy",
            patient_in.attending_physician or "Prescribing Clinician", True,
            patient_in.adherence,
        ))

    if patient_in.consent_status == "Granted":
        actor_sub = str(claims.get("sub", "unknown"))
        actor_uid = int(actor_sub) if actor_sub.isdigit() else None
        for scope_name in ("pgx_analysis", "cds_evaluation", "external_sharing"):
            record_consent_sync(
                conn,
                organization_id=organization_id,
                patient_id=patient_id,
                scope=scope_name,
                action="granted",
                consent_version=patient_in.consent_version or "v1.0",
                actor_user_id=actor_uid,
                actor_identity=actor_sub,
                reason="Initial consent recorded at patient registration",
            )

    log_audit(
        conn,
        action="PATIENT_ADMITTED",
        details=f"Patient intake registered: {patient_in.name} (MRN: {mrn}) under {canonical_spec_id}. BSA: {bsa} m².",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=str(claims.get("sub", "unknown")),
    )

    conn.commit()

    created_row = cur.execute(
        f"{_PATIENT_COMPAT_SELECT} WHERE cp.id = ? AND cp.organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    p_dict = dict(created_row)
    p_dict["selected_test_ids"] = []
    p_dict["lab_count"] = 0
    p_dict["latest_evaluation_id"] = None

    conn.close()
    return ClinicalPatientResponse(**p_dict)


@router.get("/patients/{patient_id}", response_model=ClinicalPatientResponse)
@router.get("/cds/patients/{patient_id}", response_model=ClinicalPatientResponse)
@async_thread_route
def get_patient_detail(
    patient_id: str,
    claims: dict = Depends(require_module("census", "clinical_cds", "signoff", "consult_note")),
):
    organization_id = _caller_org_id(claims)
    conn = get_cds_db()
    cur = conn.cursor()

    p_row = cur.execute(
        f"{_PATIENT_COMPAT_SELECT} WHERE cp.id = ? AND cp.organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    if not p_row:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Patient {patient_id} not found")

    p = dict(p_row)
    proto_row = cur.execute(
        "SELECT selected_test_ids FROM clinical_protocol_selections WHERE patient_id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    test_ids = parse_json_field(proto_row["selected_test_ids"] if proto_row else [])

    lab_cnt_row = cur.execute(
        "SELECT COUNT(*) FROM clinical_lab_results WHERE patient_id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    lab_cnt = lab_cnt_row[0] if lab_cnt_row else 0
    latest_eval = cur.execute(
        "SELECT id FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id, organization_id),
    ).fetchone()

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
    claims: dict = Depends(require_module("demographics", "census", "clinical_cds")),
):
    organization_id = _caller_org_id(claims)
    conn = get_cds_db()
    cur = conn.cursor()
    existing = cur.execute(
        f"{_PATIENT_COMPAT_SELECT} WHERE cp.id = ? AND cp.organization_id = ?",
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

    if "specialty_id" in update_data and update_data["specialty_id"]:
        update_data["specialty_id"] = _normalize_specialty_id(cur, update_data["specialty_id"])
    if "mrn" in update_data and update_data["mrn"]:
        dup_mrn = cur.execute(
            "SELECT id FROM clinical_patients WHERE organization_id = ? AND mrn = ? AND id <> ? LIMIT 1",
            (organization_id, update_data["mrn"], patient_id),
        ).fetchone()
        if dup_mrn:
            conn.close()
            raise HTTPException(status_code=409, detail="A patient with this MRN already exists in this organization.")

    direct_patient_cols = {
        "name", "mrn", "gender", "sex_at_birth", "gender_identity",
        "date_of_birth_partial", "age_value", "age_unit",
        "phone", "email", "attending_physician",
        "specialty_id", "primary_diagnosis", "indication", "allergies",
        "emergency_contact", "clinical_notes", "urgency_tier", "status",
    }
    set_clauses = []
    values = []
    for k, v in update_data.items():
        if k == "date_of_birth":
            if v:
                try:
                    set_clauses.append("date_of_birth_date = ?")
                    values.append(datetime.date.fromisoformat(str(v).strip()[:10]))
                except ValueError:
                    pass
            else:
                set_clauses.append("date_of_birth_date = NULL")
        elif k in direct_patient_cols:
            set_clauses.append(f"{k} = ?")
            values.append(v)

    if set_clauses:
        set_clauses.append("updated_at = CURRENT_TIMESTAMP")
        values.extend([patient_id, organization_id])
        cur.execute(
            f"UPDATE clinical_patients SET {', '.join(set_clauses)} WHERE id = ? AND organization_id = ?",
            values,
        )

    vitals_keys = ("weight_kg", "height_cm", "bp_systolic", "bp_diastolic", "heart_rate")
    if any(k in update_data for k in vitals_keys):
        cur.execute(
            """
            INSERT INTO patient_vitals_measurements (
                organization_id, patient_id, weight_kg, height_cm, bp_systolic, bp_diastolic, heart_rate
            ) VALUES (?, ?, ?, ?, ?, ?, ?);
            """,
            (
                organization_id, patient_id,
                update_data.get("weight_kg", existing.get("weight_kg")),
                update_data.get("height_cm", existing.get("height_cm")),
                update_data.get("bp_systolic", existing.get("bp_systolic")),
                update_data.get("bp_diastolic", existing.get("bp_diastolic")),
                update_data.get("heart_rate", existing.get("heart_rate")),
            ),
        )

    pgx_keys = ("gene", "variant", "genotype", "phenotype", "clinical_implication")
    if any(k in update_data for k in pgx_keys):
        gene_val = update_data.get("gene", existing.get("gene"))
        gene_sym = None
        if gene_val:
            g_row = cur.execute("SELECT symbol FROM master_genes WHERE UPPER(symbol) = UPPER(?) LIMIT 1", (str(gene_val).strip(),)).fetchone()
            gene_sym = g_row["symbol"] if g_row else None
        cur.execute(
            """
            INSERT INTO patient_pgx_profiles (
                organization_id, patient_id, gene_symbol, variant, genotype, phenotype, clinical_implication
            ) VALUES (?, ?, ?, ?, ?, ?, ?);
            """,
            (
                organization_id, patient_id, gene_sym,
                update_data.get("variant", existing.get("variant")),
                update_data.get("genotype", existing.get("genotype")),
                update_data.get("phenotype", existing.get("phenotype")),
                update_data.get("clinical_implication", existing.get("clinical_implication")),
            ),
        )

    if any(k in update_data for k in ("current_drug", "current_dose", "frequency", "adherence")):
        new_drug = update_data.get("current_drug") or existing.get("current_drug")
        if new_drug:
            cur.execute(
                """
                INSERT INTO clinical_medication_list (
                    organization_id, patient_id, drug_name, dose, frequency, route, indication, is_active, notes
                ) VALUES (?, ?, ?, ?, ?, 'Oral', 'Updated regimen', TRUE, ?);
                """,
                (
                    organization_id, patient_id, new_drug,
                    update_data.get("current_dose", existing.get("current_dose")),
                    update_data.get("frequency", existing.get("frequency")),
                    update_data.get("adherence", existing.get("adherence")),
                ),
            )

    log_audit(
        conn,
        action="PATIENT_UPDATED",
        details=f"Profile fields updated: {list(update_data.keys())}",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=str(claims.get("sub", "unknown")),
    )
    conn.commit()
    updated = cur.execute(
        f"{_PATIENT_COMPAT_SELECT} WHERE cp.id = ? AND cp.organization_id = ?",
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
    claims: dict = Depends(require_module("census", "clinical_cds")),
):
    organization_id = _caller_org_id(claims)
    conn = get_cds_db()
    cur = conn.cursor()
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
    claims: dict = Depends(require_module("census", "clinical_cds", "demographics")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    actor_sub = str(claims.get("sub", "unknown"))
    actor_uid = int(actor_sub) if actor_sub.isdigit() else None
    ledger_action = "granted" if consent_update.status == "Granted" else "revoked"
    for scope_name in ("pgx_analysis", "cds_evaluation", "external_sharing"):
        record_consent_sync(
            conn,
            organization_id=organization_id,
            patient_id=patient_id,
            scope=scope_name,
            action=ledger_action,
            consent_version=consent_update.version,
            actor_user_id=actor_uid,
            actor_identity=actor_sub,
            reason=f"Updated via genetic consent toggle ({consent_update.status})",
        )
    log_audit(
        conn,
        action="GENETIC_CONSENT_UPDATED",
        details=f"Genetic-data consent changed to {consent_update.status}, version {consent_update.version}.",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=actor_sub,
    )
    conn.commit()
    conn.close()
    return {
        "patient_id": patient_id,
        "status": consent_update.status,
        "version": consent_update.version,
    }


@router.get("/patients/{patient_id}/consents")
@router.get("/cds/patients/{patient_id}/consents")
@async_thread_route
def list_patient_consents(
    patient_id: str,
    claims: dict = Depends(require_module("census", "clinical_cds", "demographics")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    rows = cur.execute(
        """
        SELECT id, organization_id, patient_id, scope, action, consent_version,
               actor_user_id, actor_identity, reason, recorded_at
        FROM patient_consents
        WHERE organization_id = ? AND patient_id = ?
        ORDER BY recorded_at DESC, id DESC
        """,
        (organization_id, patient_id),
    ).fetchall()
    conn.close()
    history = [dict(r) for r in rows]
    active_scopes: dict[str, str] = {}
    for entry in history:
        if entry["scope"] not in active_scopes:
            active_scopes[entry["scope"]] = entry["action"]
    return {
        "patient_id": patient_id,
        "active_scopes": active_scopes,
        "history": history,
    }


@router.post("/patients/{patient_id}/consents", status_code=status.HTTP_201_CREATED)
@router.post("/cds/patients/{patient_id}/consents", status_code=status.HTTP_201_CREATED)
@async_thread_route
def append_patient_consent(
    patient_id: str,
    payload: PatientConsentCreate,
    claims: dict = Depends(require_module("census", "clinical_cds", "demographics")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    actor_sub = str(claims.get("sub", "unknown"))
    actor_uid = int(actor_sub) if actor_sub.isdigit() else None
    entry = record_consent_sync(
        conn,
        organization_id=organization_id,
        patient_id=patient_id,
        scope=payload.scope,
        action=payload.action,
        consent_version=payload.version,
        actor_user_id=actor_uid,
        actor_identity=actor_sub,
        reason=payload.reason,
    )
    conn.commit()
    conn.close()
    return entry


@router.get("/patients/{patient_id}/medications", response_model=List[ClinicalMedicationResponse])
@router.get("/cds/patients/{patient_id}/medications", response_model=List[ClinicalMedicationResponse])
@async_thread_route
def get_patient_medications(
    patient_id: str,
    claims: dict = Depends(require_module("clinical_cds", "census", "prescription")),
):
    organization_id = _caller_org_id(claims)
    conn = get_cds_db()
    cur = conn.cursor()
    if not cur.execute(
        "SELECT id FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")
    rows = cur.execute(
        "SELECT * FROM clinical_medication_list WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC",
        (patient_id, organization_id)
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
    claims: dict = Depends(require_module("clinical_cds", "census", "prescription")),
):
    organization_id = _caller_org_id(claims)
    conn = get_cds_db()
    cur = conn.cursor()
    if not cur.execute(
        "SELECT id FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")
    cur.execute(
        """
        INSERT INTO clinical_medication_list
        (organization_id, patient_id, drug_name, dose, frequency, route, indication, prescriber, start_date, is_active, is_otc, is_supplement, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        (organization_id, patient_id, med_in.drug_name, med_in.dose, med_in.frequency, med_in.route, med_in.indication,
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

    created_row = cur.execute(
        "SELECT * FROM clinical_medication_list WHERE id = ? AND organization_id = ?",
        (med_id, organization_id),
    ).fetchone()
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
    claims: dict = Depends(require_module("clinical_cds", "census", "prescription")),
):
    organization_id = _caller_org_id(claims)
    conn = get_cds_db()
    cur = conn.cursor()
    if not cur.execute(
        "SELECT id FROM clinical_patients WHERE id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Patient case not found")
    deleted = cur.execute(
        "DELETE FROM clinical_medication_list WHERE patient_id = ? AND id = ? AND organization_id = ?",
        (patient_id, med_id, organization_id),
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
    claims: dict = Depends(require_module("clinical_cds", "census", "prescription")),
):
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
        "UPDATE clinical_medication_list SET is_active = False WHERE patient_id = ? AND organization_id = ?",
        (patient_id, organization_id),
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


@router.get("/patients/{patient_id}/protocol", response_model=ClinicalProtocolResponse)
@router.get("/cds/patients/{patient_id}/protocol", response_model=ClinicalProtocolResponse)
@async_thread_route
def get_patient_protocol(
    patient_id: str,
    claims: dict = Depends(require_module("clinical_cds", "census")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    row = cur.execute(
        "SELECT * FROM clinical_protocol_selections WHERE patient_id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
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
    claims: dict = Depends(require_module("clinical_cds", "census")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    test_ids_json = json.dumps(proto_update.selected_test_ids)
    canonical_spec_id = _normalize_specialty_id(cur, proto_update.specialty_id)
    cur.execute("""
    UPDATE clinical_protocol_selections SET
        specialty_id = ?, selected_test_ids = ?::jsonb, updated_at = CURRENT_TIMESTAMP
    WHERE patient_id = ? AND organization_id = ?;
    """, (canonical_spec_id, test_ids_json, patient_id, organization_id))

    cur.execute(
        "UPDATE clinical_patients SET specialty_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND organization_id = ?;",
        (canonical_spec_id, patient_id, organization_id),
    )

    log_audit(
        conn,
        action="PROTOCOL_UPDATED",
        details=f"Ordered {len(proto_update.selected_test_ids)} tests under specialty '{canonical_spec_id}'.",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )

    conn.commit()

    updated_row = cur.execute(
        "SELECT * FROM clinical_protocol_selections WHERE patient_id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    res = dict(updated_row)
    res["selected_test_ids"] = proto_update.selected_test_ids

    conn.close()
    return ClinicalProtocolResponse(**res)


@router.get("/diagnostic-tests")
@router.get("/cds/diagnostic-tests")
@async_thread_route
def get_diagnostic_tests(
    specialty_id: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    claims: dict = Depends(require_module("clinical_cds", "census", "gene_to_drug", "drug_to_gene", "demographics")),
):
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
        return [dict(r) for r in rows]
    except Exception as exc:
        logger.exception("Failed to query master_diagnostic_tests")
        raise HTTPException(
            status_code=503,
            detail="Diagnostic test catalog database query failed.",
        ) from exc
    finally:
        if conn:
            try:
                conn.close()
            except Exception as close_exc:
                logger.warning("Failed closing DB connection in get_diagnostic_tests: %s", close_exc)


@router.get("/specialties")
@router.get("/cds/specialties")
@async_thread_route
def get_specialties(
    claims: dict = Depends(require_module("clinical_cds", "census", "gene_to_drug", "drug_to_gene", "demographics")),
):
    conn = None
    try:
        conn = get_cds_db()
        cur = conn.cursor()
        rows = cur.execute("SELECT * FROM master_specialties ORDER BY sort_order ASC").fetchall()
        return [dict(r) for r in rows]
    except Exception as exc:
        logger.exception("Failed to query master_specialties")
        raise HTTPException(
            status_code=503,
            detail="Clinical specialty catalog database query failed.",
        ) from exc
    finally:
        if conn:
            try:
                conn.close()
            except Exception as close_exc:
                logger.warning("Failed closing DB connection in get_specialties: %s", close_exc)


@router.get("/reference-catalog")
@router.get("/cds/reference-catalog")
@async_thread_route
def get_reference_catalog(
    claims: dict = Depends(require_module("clinical_cds", "census", "gene_to_drug", "drug_to_gene", "demographics")),
):
    conn = None
    try:
        conn = get_cds_db()
        cur = conn.cursor()
        genes = [
            dict(r)
            for r in cur.execute(
                "SELECT symbol, full_name, chromosome, pharmacogene_class, cpic_level FROM master_genes ORDER BY symbol ASC"
            ).fetchall()
        ]
        alleles = [
            dict(r)
            for r in cur.execute(
                "SELECT gene_symbol, allele_name, rsid, function_status, activity_score "
                "FROM master_alleles ORDER BY gene_symbol ASC, allele_name ASC"
            ).fetchall()
        ]
        drugs = [
            dict(r)
            for r in cur.execute(
                "SELECT DISTINCT ON (LOWER(cd.canonical_name)) "
                "cd.id, cd.canonical_name AS name, cd.rxnorm_cui AS rxnorm, cd.atc_code AS atc, "
                "cd.drug_class, r.gene_symbol, r.cpic_level, r.rule_class, "
                "COALESCE(cds.specialty_id, '') AS specialty_id "
                "FROM canonical_drugs cd "
                "LEFT JOIN master_pgx_rules r ON r.canonical_drug_id = cd.id "
                "LEFT JOIN canonical_drug_specialties cds ON cds.canonical_drug_id = cd.id "
                "ORDER BY LOWER(cd.canonical_name) ASC, r.id ASC NULLS LAST LIMIT 500"
            ).fetchall()
        ]
        rel = cur.execute(
            "SELECT id, release_code, clinical_validation_status, cpic_version, dpwg_version, pharmvar_version "
            "FROM knowledge_releases ORDER BY is_active DESC, id DESC LIMIT 1"
        ).fetchone()
        return {
            "genes": genes,
            "alleles": alleles,
            "drugs": drugs,
            "release": dict(rel) if rel else None,
        }
    except Exception as exc:
        logger.exception("Failed to query CDS reference catalog")
        raise HTTPException(
            status_code=503,
            detail="CDS reference catalog database query failed.",
        ) from exc
    finally:
        if conn:
            try:
                conn.close()
            except Exception as close_exc:
                logger.warning("Failed closing DB connection in get_reference_catalog: %s", close_exc)


def _eval_governance_fields(gate_meta: dict) -> dict:
    return {
        "provisional": gate_meta["provisional"],
        "provisional_banner": gate_meta["banner"],
        "clinical_validation_status": gate_meta["clinical_validation_status"],
        "knowledge_release": {
            "release_id": gate_meta["release_id"],
            "release_code": gate_meta["release_code"],
            "clinical_validation_status": gate_meta["clinical_validation_status"],
            "is_validated": gate_meta["is_validated"],
            "cpic_version": gate_meta["cpic_version"],
            "dpwg_version": gate_meta["dpwg_version"],
            "pharmvar_version": gate_meta["pharmvar_version"],
            "effective_date": gate_meta["effective_date"],
        },
    }


@router.get("/patients/{patient_id}/labs", response_model=List[ClinicalLabResultResponse])
@router.get("/cds/patients/{patient_id}/labs", response_model=List[ClinicalLabResultResponse])
@async_thread_route
def get_patient_labs(
    patient_id: str,
    claims: dict = Depends(require_module("clinical_cds", "census")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    rows = cur.execute(
        f"{_LAB_COMPAT_SELECT} WHERE patient_id = ? AND organization_id = ? ORDER BY test_id ASC",
        (patient_id, organization_id),
    ).fetchall()
    results = [ClinicalLabResultResponse(**dict(r)) for r in rows]
    conn.close()
    return results


@router.post("/patients/{patient_id}/labs", response_model=List[ClinicalLabResultResponse])
@router.post("/cds/patients/{patient_id}/labs", response_model=List[ClinicalLabResultResponse])
@async_thread_route
def batch_save_patient_labs(
    patient_id: str,
    batch: ClinicalLabBatchSave,
    claims: dict = Depends(require_module("clinical_cds", "census")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    today_str = datetime.date.today().isoformat()
    saved_count = 0

    for lab in batch.labs:
        cur.execute("""
        DELETE FROM clinical_lab_results WHERE patient_id = ? AND test_id = ? AND organization_id = ?;
        """, (patient_id, lab.test_id, organization_id))

        canon_row = cur.execute(
            """
            SELECT id FROM master_diagnostic_tests WHERE id = ?
            UNION ALL
            SELECT canonical_test_id AS id FROM master_diagnostic_test_aliases
            WHERE alias_test_id = ? AND canonical_test_id IS NOT NULL
            LIMIT 1
            """,
            (lab.test_id, lab.test_id),
        ).fetchone()
        canonical_test_id = canon_row["id"] if canon_row else None

        obs_date_str = str(lab.test_date or today_str).strip()
        observed_dt = None
        try:
            if len(obs_date_str) == 10:
                observed_dt = datetime.date.fromisoformat(obs_date_str)
        except ValueError:
            observed_dt = None
        numeric_val = parse_locale_decimal(lab.value)
        unit_status = _resolve_lab_unit_status(lab.unit, getattr(lab, "unit_status", None))
        # master_specialties no longer contains 'other' (migration 050);
        # normalize through the canonical taxonomy with a safe fallback.
        _lab_spec = _normalize_specialty_id(cur, lab.specialty_id or "cardiovascular")
        if not cur.execute("SELECT 1 FROM master_specialties WHERE id = ?", (_lab_spec,)).fetchone():
            _lab_spec = "cardiovascular"

        cur.execute("""
        INSERT INTO clinical_lab_results (
            organization_id, patient_id, test_id, canonical_test_id, test_name, specialty_id,
            numeric_value, ucum_unit, unit_status, observed_at,
            flag, baseline, target, hours_since_dose, loinc, notes
        ) VALUES (
            ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?
        );
        """, (
            organization_id, patient_id, lab.test_id, canonical_test_id, lab.test_name or lab.test_id.upper(),
            _lab_spec,
            numeric_val, lab.unit, unit_status, observed_dt,
            lab.flag or "Normal", lab.baseline, lab.target,
            lab.hours_since_dose,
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

    rows = cur.execute(
        f"{_LAB_COMPAT_SELECT} WHERE patient_id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchall()
    results = [ClinicalLabResultResponse(**dict(r)) for r in rows]
    conn.close()
    return results


@router.post("/patients/{patient_id}/evaluate-cds", response_model=ClinicalCDSEvaluationResponse)
@router.post("/cds/patients/{patient_id}/evaluate-cds", response_model=ClinicalCDSEvaluationResponse)
@async_thread_route
def run_cds_evaluation(
    patient_id: str,
    claims: dict = Depends(require_module("clinical_cds")),
):
    conn = get_cds_db()
    cur = conn.cursor()

    p_row, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    p = dict(p_row)
    try:
        require_active_consent_sync(
            conn,
            organization_id=organization_id,
            patient_id=patient_id,
            scope="cds_evaluation",
        )
    except HTTPException:
        conn.close()
        raise

    active_release = get_active_release_sync(conn)
    gate_meta = assert_release_usable("cds_evaluate", active_release, require_validated=False)

    labs = cur.execute(
        f"{_LAB_COMPAT_SELECT} WHERE patient_id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchall()
    lab_dict = {
        lab["test_id"]: {
            "value": lab["value"],
            "unit": lab["unit"],
            "flag": lab["flag"],
            "baseline": lab["baseline"]
        } for lab in labs
    }

    med_rows = cur.execute(
        "SELECT drug_name FROM clinical_medication_list WHERE patient_id = ? AND organization_id = ? AND is_active = True",
        (patient_id, organization_id),
    ).fetchall()
    active_drugs = [m["drug_name"].strip() for m in med_rows if m["drug_name"]]
    if p.get("current_drug") and p.get("current_drug") not in active_drugs:
        active_drugs.append(p.get("current_drug"))

    med_screening = screen_medications_sync(conn, active_drugs)
    screened_drugs = list(active_drugs)
    for ing in med_screening.get("resolved_ingredients") or []:
        if all(ing.lower() != d.lower() for d in screened_drugs):
            screened_drugs.append(ing)

    eval_res = evaluate_patient_cds(
        p,
        p["specialty_id"],
        lab_dict,
        db_conn=conn,
        active_drugs=screened_drugs,
    )
    pheno_alerts = eval_res.get("phenoconversionAlerts", [])
    ddi_alerts = eval_res.get("drugInteractionAlerts", [])
    evidence_snapshot = build_evidence_snapshot_sync(conn, gate_meta.get("release_id"))
    input_snapshot = {
        "patient_pgx": {
            "gene": p.get("gene"),
            "variant": p.get("variant"),
            "genotype": p.get("genotype"),
            "phenotype": p.get("phenotype"),
            "current_drug": p.get("current_drug"),
            "specialty_id": p.get("specialty_id"),
        },
        "labs": lab_dict,
        "active_drugs": active_drugs,
        "medication_screening": med_screening,
        "evidence_snapshot": evidence_snapshot,
    }
    matched_rule_ids = eval_res.get("dbRuleIdsMatched", [])

    cur.execute("""
    INSERT INTO clinical_cds_evaluations (
        organization_id, patient_id, specialty_id, primary_reason, current_drug_status,
        current_drug_action, current_drug_rationale, contributing_factors,
        ranked_alternatives, evidence_level, physician_decision, prescriber_name,
        release_id, engine_version, input_snapshot, matched_rule_ids
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb);
    """, (
        organization_id, p["id"], p["specialty_id"], eval_res["primaryReason"],
        eval_res["currentDrugStatus"], eval_res["currentDrugAction"],
        eval_res["currentDrugRationale"], json.dumps(eval_res["contributingFactors"]),
        json.dumps(eval_res["alternatives"]),
        eval_res.get("evidenceLevel", "Consensus Clinical Guidelines"),
        "Pending Review", p["attending_physician"],
        gate_meta["release_id"], "2.0.0",
        json.dumps(input_snapshot), json.dumps(matched_rule_ids),
    ))
    eval_id = cur.lastrowid

    log_audit(
        conn,
        action="CDS_EVALUATED",
        details=f"CDS evaluated for {p['name']}. Primary finding: '{eval_res['primaryReason']}'. {len(eval_res['alternatives'])} alternatives ranked. Phenoconversions: {len(pheno_alerts)}, DDIs: {len(ddi_alerts)}.",
        patient_id=p["id"],
        organization_id=organization_id,
        user_identity=claims.get("sub", "unknown"),
    )

    conn.commit()

    created_eval = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE id = ? AND organization_id = ?",
        (eval_id, organization_id),
    ).fetchone()
    e_dict = dict(created_eval)
    e_dict["contributing_factors"] = parse_json_field(e_dict.get("contributing_factors"))
    e_dict["ranked_alternatives"] = parse_json_field(e_dict.get("ranked_alternatives"))
    e_dict.update(_eval_governance_fields(gate_meta))

    conn.close()
    return ClinicalCDSEvaluationResponse(**e_dict)


@router.get("/patients/{patient_id}/evaluations", response_model=List[ClinicalCDSEvaluationResponse])
@router.get("/cds/patients/{patient_id}/evaluations", response_model=List[ClinicalCDSEvaluationResponse])
@async_thread_route
def get_evaluations_history(
    patient_id: str,
    claims: dict = Depends(require_module("clinical_cds", "signoff", "consult_note", "census")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    gate_meta = assert_release_usable("cds_evaluations_read", get_active_release_sync(conn), require_validated=False)
    gov = _eval_governance_fields(gate_meta)

    records = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC",
        (patient_id, organization_id)
    ).fetchall()

    results = []
    for r in records:
        d = dict(r)
        d["contributing_factors"] = parse_json_field(d.get("contributing_factors"))
        d["ranked_alternatives"] = parse_json_field(d.get("ranked_alternatives"))
        d.update(gov)
        results.append(ClinicalCDSEvaluationResponse(**d))

    conn.close()
    return results


@router.post("/patients/{patient_id}/decision", response_model=ClinicalCDSEvaluationResponse)
@router.post("/cds/patients/{patient_id}/decision", response_model=ClinicalCDSEvaluationResponse)
@async_thread_route
def record_physician_decision(
    patient_id: str,
    decision_in: ClinicalDecisionUpdate,
    claims: dict = Depends(require_module("signoff")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)

    eval_row = cur.execute(
        "SELECT id FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id, organization_id)
    ).fetchone()

    if not eval_row:
        conn.close()
        raise HTTPException(
            status_code=409,
            detail="Run the CDS evaluation before recording a clinical decision.",
        )

    eval_id = eval_row["id"]
    decision_val = decision_in.decision or decision_in.physician_decision or "Approved"
    active_release = get_active_release_sync(conn)
    if decision_val.strip().lower() == "approved":
        try:
            gate_meta = assert_release_usable(
                "physician_decision_approved", active_release, require_validated=True
            )
        except HTTPException:
            conn.close()
            raise
    else:
        gate_meta = assert_release_usable(
            "physician_decision_review", active_release, require_validated=False
        )

    uid_raw = str(claims.get("sub") or "")
    if not uid_raw.isdigit():
        conn.close()
        raise HTTPException(status_code=401, detail="Authenticated clinician identity is required.")
    signer_uid = int(uid_raw)
    signer_row = cur.execute(
        """
        SELECT id, name, password_hash, mfa_enabled, mfa_secret, license_number, license_verified, is_active
        FROM users
        WHERE id = ?
        LIMIT 1
        """,
        (signer_uid,),
    ).fetchone()
    if not signer_row or signer_row.get("is_active") is False:
        conn.close()
        raise HTTPException(status_code=403, detail="Signer account is inactive or missing.")

    signer_name = (signer_row.get("name") or "").strip() or f"Clinician #{signer_uid}"
    signer_license = signer_row.get("license_number")
    auth_method = "session"
    if decision_val.strip().lower() == "approved":
        if signer_row.get("mfa_enabled") and signer_row.get("mfa_secret"):
            if not decision_in.mfa_code or not verify_totp_code(signer_row["mfa_secret"], decision_in.mfa_code):
                conn.close()
                raise HTTPException(
                    status_code=401,
                    detail="Valid MFA verification code is required to approve clinical decisions.",
                )
            auth_method = "mfa"
        else:
            if not decision_in.password or not verify_password(decision_in.password, signer_row.get("password_hash")):
                conn.close()
                raise HTTPException(
                    status_code=401,
                    detail="Valid password re-authentication is required to approve clinical decisions.",
                )
            auth_method = "password"
    elif decision_in.mfa_code and signer_row.get("mfa_secret") and verify_totp_code(signer_row["mfa_secret"], decision_in.mfa_code):
        auth_method = "mfa"
    elif decision_in.password and verify_password(decision_in.password, signer_row.get("password_hash")):
        auth_method = "password"

    signature_meaning = (decision_in.signature_meaning or "Clinical Decision Sign-Off").strip()
    sig_payload = f"{patient_id}|{eval_id}|{decision_val}|{signer_uid}|{signer_name}|{datetime.datetime.utcnow().isoformat()}"
    sig_hash = hashlib.sha256(sig_payload.encode()).hexdigest()[:16].upper()
    annotated_notes = f"{decision_in.notes or ''} [Digital Sig: SHA256-{sig_hash}]".strip()

    cur.execute(
        """
        INSERT INTO clinical_cds_decisions (
            organization_id, evaluation_id, patient_id, decision, notes,
            signed_by_user_id, signer_name, signer_license_number,
            auth_method, signature_meaning, signature_hash
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            organization_id,
            eval_id,
            patient_id,
            decision_val,
            annotated_notes,
            signer_uid,
            signer_name,
            signer_license,
            auth_method,
            signature_meaning,
            sig_hash,
        ),
    )

    cur.execute("""
    UPDATE clinical_cds_evaluations SET
        physician_decision = ?, physician_notes = ?, prescriber_name = ?
    WHERE id = ? AND organization_id = ?
    """, (decision_val, annotated_notes, signer_name, eval_id, organization_id))

    log_audit(
        conn,
        action="PHYSICIAN_DECISION_RECORDED",
        details=f"Clinician '{signer_name}' (user #{signer_uid}) recorded '{decision_val}' via {auth_method}. Signature Hash: {sig_hash}.",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=str(signer_uid),
    )

    conn.commit()

    updated_eval = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE id = ? AND organization_id = ?",
        (eval_id, organization_id),
    ).fetchone()
    e_dict = dict(updated_eval)
    e_dict["contributing_factors"] = parse_json_field(e_dict.get("contributing_factors"))
    e_dict["ranked_alternatives"] = parse_json_field(e_dict.get("ranked_alternatives"))
    e_dict.update(_eval_governance_fields(gate_meta))

    conn.close()
    return ClinicalCDSEvaluationResponse(**e_dict)


@router.get("/patients/{patient_id}/consult-report")
@router.get("/cds/patients/{patient_id}/consult-report")
@async_thread_route
def generate_ehr_consult_note(
    patient_id: str,
    claims: dict = Depends(require_module("consult_note", "clinical_cds", "signoff")),
):
    conn = get_cds_db()
    cur = conn.cursor()

    p_row, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    gate_meta = assert_release_usable("consult_note", get_active_release_sync(conn), require_validated=False)

    p = dict(p_row)
    labs = cur.execute(
        f"{_LAB_COMPAT_SELECT} WHERE patient_id = ? AND organization_id = ?",
        (patient_id, organization_id),
    ).fetchall()
    meds = cur.execute(
        "SELECT * FROM clinical_medication_list WHERE patient_id = ? AND organization_id = ? AND is_active = True",
        (patient_id, organization_id),
    ).fetchall()
    latest_eval = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id, organization_id)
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

    banner_block = (
        f"*** {PROVISIONAL_BANNER_TEXT} (Release: {gate_meta['release_code']}, Status: {gate_meta['clinical_validation_status']}) ***\n"
        if gate_meta["provisional"]
        else ""
    )
    consult_note = f"""{banner_block}================================================================================
PRECISION PHARMACOTHERAPY & MEDICATION-SAFETY CONSULTATION NOTE
Clinical PGx Clinical Decision Support System (v2.0)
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
        "reportText": consult_note,
        "provisional": gate_meta["provisional"],
        "provisionalBanner": gate_meta["banner"],
        "isValidated": gate_meta["is_validated"],
        "knowledgeRelease": _eval_governance_fields(gate_meta)["knowledge_release"],
    }


@router.post("/patients/{patient_id}/consult-report", response_model=ClinicalConsultReportResponse)
@router.post("/cds/patients/{patient_id}/consult-report", response_model=ClinicalConsultReportResponse)
@async_thread_route
def save_consult_report(
    patient_id: str,
    report_in: ClinicalConsultReportCreate,
    claims: dict = Depends(require_module("consult_note", "signoff", "clinical_cds")),
):
    if report_in.signed:
        role = claims.get("role") or "user"
        mods = _parse_user_modules(claims.get("allowed_modules"), role)
        if role != "admin" and "all" not in mods and "signoff" not in mods:
            raise HTTPException(
                status_code=403,
                detail="Module access denied. Signing a consult report requires the 'signoff' module.",
            )

    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    active_release = get_active_release_sync(conn)
    if report_in.signed:
        try:
            gate_meta = assert_release_usable("consult_signoff", active_release, require_validated=True)
        except HTTPException:
            conn.close()
            raise
    else:
        gate_meta = assert_release_usable("consult_draft", active_release, require_validated=False)

    cur.execute("""
    INSERT INTO clinical_consult_reports (organization_id, patient_id, title, full_text, consultant, signed)
    VALUES (?, ?, ?, ?, ?, ?);
    """, (
        organization_id, patient_id, report_in.title, report_in.full_text,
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

    created_rep = cur.execute(
        "SELECT * FROM clinical_consult_reports WHERE id = ? AND organization_id = ?",
        (rep_id, organization_id),
    ).fetchone()
    rep_dict = dict(created_rep)
    rep_dict["signed"] = bool(rep_dict["signed"])
    rep_dict.update(_eval_governance_fields(gate_meta))
    conn.close()

    return ClinicalConsultReportResponse(**rep_dict)


@router.get("/patients/{patient_id}/wallet-card")
@router.get("/cds/patients/{patient_id}/wallet-card")
@async_thread_route
def get_patient_wallet_card(
    patient_id: str,
    claims: dict = Depends(require_module("consult_note", "clinical_cds")),
):
    conn = get_cds_db()
    cur = conn.cursor()

    p_row, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    try:
        require_active_consent_sync(
            conn,
            organization_id=organization_id,
            patient_id=patient_id,
            scope="cds_evaluation",
        )
    except HTTPException:
        conn.close()
        raise
    gate_meta = assert_release_usable("wallet_card", get_active_release_sync(conn), require_validated=False)

    p = dict(p_row)
    latest_eval = cur.execute(
        "SELECT primary_reason, current_drug_status, physician_decision FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id, organization_id)
    ).fetchone()

    verification_hash = uuid.uuid5(uuid.NAMESPACE_DNS, f"{p['mrn']}-{p['date_of_birth']}").hex[:16].upper()

    wallet_data = {
        "cardTitle": (
            f"EMERGENCY PHARMACOGENOMICS & MEDICATION SAFETY CARD ({PROVISIONAL_BANNER_TEXT})"
            if gate_meta["provisional"]
            else "EMERGENCY PHARMACOGENOMICS & MEDICATION SAFETY CARD"
        ),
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
        "qrPayload": settings.verify_url_for(verification_hash) or f"/verify/{verification_hash}",
        "issuer": "Clinical Genomics Registry",
        "issuedDate": datetime.date.today().isoformat(),
        "provisional": gate_meta["provisional"],
        "provisionalBanner": gate_meta["banner"],
        "isValidated": gate_meta["is_validated"],
        "clinicalNotice": gate_meta["banner"],
        "knowledgeRelease": _eval_governance_fields(gate_meta)["knowledge_release"],
    }

    wallet_data["criticalContraindications"] = [c for c in wallet_data["criticalContraindications"] if c]
    conn.close()
    return wallet_data


@router.get("/patients/{patient_id}/fhir-report")
@router.get("/cds/patients/{patient_id}/fhir-report")
@async_thread_route
def get_fhir_genomics_report(
    patient_id: str,
    claims: dict = Depends(require_module("consult_note", "clinical_cds")),
):
    conn = get_cds_db()
    cur = conn.cursor()
    p_row, organization_id = _get_owned_patient(cur, patient_id, claims, conn)
    try:
        require_active_consent_sync(
            conn,
            organization_id=organization_id,
            patient_id=patient_id,
            scope="cds_evaluation",
        )
    except HTTPException:
        conn.close()
        raise
    gate_meta = assert_release_usable("fhir_report", get_active_release_sync(conn), require_validated=False)

    p = dict(p_row)
    latest_eval = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id, organization_id)
    ).fetchone()

    bundle_id = f"bundle-pgx-{uuid.uuid4().hex[:12]}"
    now_iso = datetime.datetime.utcnow().isoformat() + "Z"
    provisional_meta = (
        {
            "tag": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/v3-ActCode",
                    "code": "PROVISIONAL",
                    "display": PROVISIONAL_BANNER_TEXT,
                }
            ]
        }
        if gate_meta["provisional"]
        else {
            "tag": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/v3-ActCode",
                    "code": "VALIDATED",
                    "display": f"Validated release {gate_meta['release_code']}",
                }
            ]
        }
    )

    entries = [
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
        {
            "fullUrl": f"urn:uuid:report-{p['id']}",
            "resource": {
                "resourceType": "DiagnosticReport",
                "id": f"dr-{p['id']}",
                "meta": provisional_meta,
                "status": "preliminary" if gate_meta["provisional"] else "final",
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
                    "text": "Clinical PGx Decision Report"
                },
                "subject": {"reference": f"Patient/{p['id']}"},
                "effectiveDateTime": now_iso,
                "issued": now_iso,
                "performer": [{"display": p["attending_physician"] or "Clinical Pharmacogenomicist"}],
                "conclusion": latest_eval["primary_reason"] if latest_eval else "Standard Genomic Analysis Complete"
            }
        },
        {
            "fullUrl": f"urn:uuid:obs-diplotype-{p['id']}",
            "resource": {
                "resourceType": "Observation",
                "id": f"obs-dip-{p['id']}",
                "status": "preliminary" if gate_meta["provisional"] else "final",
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
        {
            "fullUrl": f"urn:uuid:obs-phenotype-{p['id']}",
            "resource": {
                "resourceType": "Observation",
                "id": f"obs-pheno-{p['id']}",
                "status": "preliminary" if gate_meta["provisional"] else "final",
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

    if latest_eval and ("CONTRAINDICATED" in (latest_eval.get("current_drug_status") or "") or "CLASS A" in (latest_eval.get("primary_reason") or "")):
        entries.append({
            "fullUrl": f"urn:uuid:issue-{p['id']}",
            "resource": {
                "resourceType": "DetectedIssue",
                "id": f"issue-{p['id']}",
                "status": "preliminary" if gate_meta["provisional"] else "final",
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
        "meta": provisional_meta,
        "type": "document",
        "timestamp": now_iso,
        "total": len(entries),
        "entry": entries
    }


SUPPORTED_CDS_HOOKS = ("medication-prescribe", "order-select", "order-sign")


def _redact_cds_hooks_payload(payload: Dict[str, Any], hook_type: str, service_id: str) -> Dict[str, Any]:
    context = payload.get("context") or {}
    draft_orders = context.get("draftOrders") or {}
    medications = context.get("medications") or []
    entries = draft_orders.get("entry") if isinstance(draft_orders, dict) else []
    return {
        "hook": hook_type,
        "service_id": service_id,
        "hookInstance": payload.get("hookInstance"),
        "patientId": context.get("patientId"),
        "draftOrderCount": len(entries) if isinstance(entries, list) else 0,
        "medicationCount": len(medications) if isinstance(medications, list) else 0,
    }


def _execute_cds_hook(
    payload: Dict[str, Any],
    claims: dict,
    *,
    service_id: str = "pgx-safety-guard",
) -> CDSHooksResponse:
    import time as _time
    organization_id = _caller_org_id(claims)
    started = _time.perf_counter()
    context = payload.get("context") or {}
    patient_id = context.get("patientId")
    hook_type = str(payload.get("hook") or "medication-prescribe").strip()
    if hook_type not in SUPPORTED_CDS_HOOKS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported CDS Hook '{hook_type}'. Supported hooks: {', '.join(SUPPORTED_CDS_HOOKS)}.",
        )

    redacted_payload = _redact_cds_hooks_payload(payload, hook_type, service_id)
    cards = []
    if not patient_id:
        conn = get_cds_db()
        try:
            elapsed_ms = int((_time.perf_counter() - started) * 1000)
            conn.execute(
                "INSERT INTO cds_hooks_log (organization_id, hook_type, patient_id, request_payload, response_cards, processing_time_ms) "
                "VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?)",
                (organization_id, hook_type, None, json.dumps(redacted_payload), json.dumps([]), elapsed_ms),
            )
            conn.commit()
        finally:
            conn.close()
        return CDSHooksResponse(cards=[])

    conn = get_cds_db()
    cur = conn.cursor()
    p_row = cur.execute(
        f"{_PATIENT_COMPAT_SELECT} WHERE cp.id = ? AND cp.organization_id = ?",
        (patient_id, organization_id),
    ).fetchone()
    if not p_row:
        elapsed_ms = int((_time.perf_counter() - started) * 1000)
        try:
            conn.execute(
                "INSERT INTO cds_hooks_log (organization_id, hook_type, patient_id, request_payload, response_cards, processing_time_ms) "
                "VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?)",
                (organization_id, hook_type, None, json.dumps(redacted_payload), json.dumps([]), elapsed_ms),
            )
            conn.commit()
        finally:
            conn.close()
        return CDSHooksResponse(cards=[])

    try:
        require_active_consent_sync(
            conn,
            organization_id=organization_id,
            patient_id=patient_id,
            scope="cds_evaluation",
        )
    except HTTPException:
        conn.close()
        raise

    gate_meta = assert_release_usable("cds_hooks", get_active_release_sync(conn), require_validated=False)
    latest_eval = cur.execute(
        "SELECT * FROM clinical_cds_evaluations WHERE patient_id = ? AND organization_id = ? ORDER BY created_at DESC LIMIT 1",
        (patient_id, organization_id)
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

        summary_text = latest_eval["primary_reason"]
        detail_text = latest_eval["current_drug_rationale"] or latest_eval["current_drug_action"]
        if gate_meta["provisional"]:
            summary_text = f"[{PROVISIONAL_BANNER_TEXT}] {summary_text}"
            detail_text = f"{PROVISIONAL_BANNER_TEXT}: {detail_text or ''}".strip()

        cards.append(CDSHooksCard(
            summary=summary_text,
            indicator="critical" if is_hard_stop else "warning",
            detail=detail_text,
            source={
                "label": latest_eval["evidence_level"] or "CPIC / FDA Guideline",
                "url": "https://cpicpgx.org"
            },
            suggestions=suggestions
        ))

    elapsed_ms = int((_time.perf_counter() - started) * 1000)
    try:
        cur.execute(
            "INSERT INTO cds_hooks_log (organization_id, hook_type, patient_id, request_payload, response_cards, processing_time_ms) "
            "VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?)",
            (
                organization_id,
                hook_type,
                patient_id,
                json.dumps(redacted_payload),
                json.dumps([c.model_dump() for c in cards]),
                elapsed_ms,
            ),
        )
        conn.commit()
    except Exception:
        conn.rollback()
        logger.warning("Failed to record cds_hooks_log entry", exc_info=True)
    finally:
        conn.close()
    return CDSHooksResponse(cards=cards)


@router.get("/cds-services")
@router.get("/cds-hooks/discovery")
@async_thread_route
def cds_hooks_discovery(
    _: dict = Depends(require_module("clinical_cds")),
):
    return {
        "services": [
            {
                "hook": "medication-prescribe",
                "name": "pgx-safety-guard",
                "title": "Clinical PGx Precision Prescribing Safety Guard",
                "description": "Evaluates patient pharmacogenomics, organ thresholds, and multi-drug phenoconversions at point of order entry",
                "id": "pgx-safety-guard",
                "prefetch": {"patient": "Patient/{{context.patientId}}"},
            },
            {
                "hook": "order-select",
                "name": "pgx-order-select",
                "title": "Clinical PGx Order-Select Screening",
                "description": "Screens candidate medication orders for PGx alerts before signature",
                "id": "pgx-order-select",
                "prefetch": {"patient": "Patient/{{context.patientId}}"},
            },
            {
                "hook": "order-sign",
                "name": "pgx-order-sign",
                "title": "Clinical PGx Order-Sign Verification",
                "description": "Performs final PGx contraindication and phenoconversion check on order signature",
                "id": "pgx-order-sign",
                "prefetch": {"patient": "Patient/{{context.patientId}}"},
            },
        ]
    }


@router.post("/cds-services/{service_id}", response_model=CDSHooksResponse)
@async_thread_route
def cds_services_invoke(
    service_id: str,
    payload: Dict[str, Any],
    claims: dict = Depends(require_module("clinical_cds")),
):
    if service_id not in {"pgx-safety-guard", "pgx-order-select", "pgx-order-sign"}:
        raise HTTPException(status_code=404, detail=f"CDS Hook service '{service_id}' not found.")
    return _execute_cds_hook(payload, claims, service_id=service_id)


@router.post("/cds-hooks/medication-prescribe", response_model=CDSHooksResponse)
@async_thread_route
def cds_hooks_medication_prescribe(
    payload: Dict[str, Any],
    claims: dict = Depends(require_module("clinical_cds")),
):
    return _execute_cds_hook(payload, claims, service_id="pgx-safety-guard")


def _get_audit_logs_sync(
    organization_id: str,
    patient_id: Optional[str] = None,
    limit: int = 50,
):
    conn = get_cds_db()
    cur = conn.cursor()

    if patient_id:
        rows = cur.execute(
            "SELECT l.* FROM clinical_audit_logs l "
            "JOIN organizations o ON o.id = l.organization_id "
            "LEFT JOIN clinical_patients p ON p.id = l.patient_id "
            "WHERE l.organization_id = ? AND l.patient_id = ? "
            "  AND COALESCE(o.is_demo, FALSE) = FALSE AND COALESCE(p.is_demo, FALSE) = FALSE "
            "ORDER BY l.timestamp DESC LIMIT ?",
            (organization_id, patient_id, limit),
        ).fetchall()
    else:
        rows = cur.execute(
            "SELECT l.* FROM clinical_audit_logs l "
            "JOIN organizations o ON o.id = l.organization_id "
            "LEFT JOIN clinical_patients p ON p.id = l.patient_id "
            "WHERE l.organization_id = ? "
            "  AND COALESCE(o.is_demo, FALSE) = FALSE AND COALESCE(p.is_demo, FALSE) = FALSE "
            "ORDER BY l.timestamp DESC LIMIT ?",
            (organization_id, limit),
        ).fetchall()
    results = [ClinicalAuditLogResponse(**dict(r)) for r in rows]
    conn.close()
    return results


@router.get("/audit-logs", response_model=List[ClinicalAuditLogResponse])
@router.get("/cds/audit-logs", response_model=List[ClinicalAuditLogResponse])
async def get_audit_logs(
    request: Request,
    response: Response,
    patient_id: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=500),
    admin_claims: dict = Depends(require_admin),
):
    if request.url.path.rstrip("/") == "/api/audit-logs":
        response.headers["Deprecation"] = "true"
        response.headers["Link"] = '</api/cds/audit-logs>; rel="successor-version"'
    org_id = _caller_org_id(admin_claims)
    return await asyncio.to_thread(_get_audit_logs_sync, org_id, patient_id, limit)


def _verify_audit_integrity_sync(organization_id: str = settings.DEFAULT_ORGANIZATION_ID) -> dict:
    conn = get_cds_db()
    cur = conn.cursor()
    rows = cur.execute(
        """
        SELECT id, organization_id, patient_id, action, details, user_identity,
               ip_address, result, record_id, timestamp,
               to_char(timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS timestamp_text,
               previous_hash, entry_hash
        FROM clinical_audit_logs
        WHERE organization_id = ?
        ORDER BY id ASC
        """,
        (organization_id,),
    ).fetchall()

    items = [dict(row) for row in rows]
    first_chained_idx = next(
        (
            idx
            for idx, item in enumerate(items)
            if item.get("entry_hash") is not None or item.get("previous_hash") is not None
        ),
        None,
    )

    if first_chained_idx is None:
        pre_ids = [item["id"] for item in items]
        conn.close()
        return {
            "organization_id": organization_id,
            "verified": len(items) == 0,
            "status": "no_hashed_entries" if items else "empty",
            "entries_checked": 0,
            "total_entries": len(items),
            "first_chained_id": None,
            "pre_chain_unverified": {
                "count": len(pre_ids),
                "id_range": f"{pre_ids[0]}-{pre_ids[-1]}" if pre_ids else None,
                "status": "pre-chain, unverified",
            },
            "mismatch_count": 0,
            "mismatches": [],
        }

    pre_chain_items = items[:first_chained_idx]
    chained_items = items[first_chained_idx:]
    pre_ids = [item["id"] for item in pre_chain_items]

    previous = ""
    mismatches = []
    for item in chained_items:
        row_id = item.get("id")
        if item.get("entry_hash") is None or item.get("previous_hash") is None:
            mismatches.append(
                {
                    "id": row_id,
                    "reason": "missing_hash_after_chain_start",
                }
            )
            continue

        if item.get("previous_hash") != previous:
            mismatches.append(
                {
                    "id": row_id,
                    "reason": "previous_hash_mismatch",
                    "expected_previous_hash": previous,
                    "actual_previous_hash": item.get("previous_hash"),
                }
            )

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
                    item.get("previous_hash") or "",
                ]
            ).encode("utf-8")
        ).hexdigest()
        if item.get("entry_hash") != expected:
            mismatches.append(
                {
                    "id": row_id,
                    "reason": "entry_hash_mismatch",
                    "expected_entry_hash": expected,
                    "actual_entry_hash": item.get("entry_hash"),
                }
            )
        previous = item["entry_hash"]

    conn.close()
    return {
        "organization_id": organization_id,
        "verified": len(mismatches) == 0,
        "status": "verified" if not mismatches else "integrity_mismatch",
        "entries_checked": len(chained_items),
        "total_entries": len(items),
        "first_chained_id": chained_items[0]["id"],
        "pre_chain_unverified": {
            "count": len(pre_ids),
            "id_range": f"{pre_ids[0]}-{pre_ids[-1]}" if pre_ids else None,
            "status": "pre-chain, unverified",
        },
        "mismatch_count": len(mismatches),
        "mismatches": mismatches[:25],
    }


@router.get("/audit-logs/integrity")
async def verify_audit_integrity(
    organization_id: Optional[str] = Query(None, min_length=1, max_length=100),
    admin_claims: dict = Depends(require_admin),
):
    caller_org = _caller_org_id(admin_claims)
    if organization_id and organization_id != caller_org:
        raise HTTPException(
            status_code=403,
            detail="Cross-organization audit log verification is forbidden.",
        )
    return await asyncio.to_thread(_verify_audit_integrity_sync, caller_org)


def _create_audit_anchor_sync(organization_id: str, actor_uid: Optional[int], requested_uri: Optional[str]) -> dict:
    cfg = get_settings()
    conn = get_cds_db()
    cur = conn.cursor()
    latest = cur.execute(
        """
        SELECT id, entry_hash, timestamp
        FROM clinical_audit_logs
        WHERE organization_id = ? AND entry_hash IS NOT NULL
        ORDER BY id DESC
        LIMIT 1
        """,
        (organization_id,),
    ).fetchone()
    if not latest:
        conn.close()
        raise HTTPException(
            status_code=409,
            detail="No hash-chained audit entries exist yet for this organization.",
        )

    last_id = int(latest["id"])
    entry_hash = str(latest["entry_hash"])
    signing_msg = f"{organization_id}|{last_id}|{entry_hash}".encode("utf-8")
    anchor_sig = hmac.new(cfg.SECRET_KEY.encode("utf-8"), signing_msg, hashlib.sha256).hexdigest()

    anchor_dir = Path(cfg.AUDIT_ANCHOR_DIR)
    anchor_dir.mkdir(parents=True, exist_ok=True)
    anchor_file = anchor_dir / f"{organization_id}-anchor-{last_id}.json"
    anchor_doc = {
        "organization_id": organization_id,
        "last_audit_id": last_id,
        "entry_hash": entry_hash,
        "anchor_signature": anchor_sig,
        "anchored_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    }
    anchor_file.write_text(json.dumps(anchor_doc, indent=2), encoding="utf-8")
    resolved_uri = (requested_uri or "").strip() or anchor_file.as_uri()

    inserted = cur.execute(
        """
        INSERT INTO audit_chain_anchors (
            organization_id, last_audit_id, entry_hash, anchor_signature, storage_uri, anchored_by_user_id
        )
        VALUES (?, ?, ?, ?, ?, ?)
        RETURNING id, organization_id, last_audit_id, entry_hash, anchor_signature, storage_uri, anchored_by_user_id, anchored_at
        """,
        (organization_id, last_id, entry_hash, anchor_sig, resolved_uri, actor_uid),
    ).fetchone()
    conn.commit()
    conn.close()
    return dict(inserted)


def _list_audit_anchors_sync(organization_id: str, limit: int = 50) -> list[dict]:
    conn = get_cds_db()
    rows = conn.execute(
        """
        SELECT id, organization_id, last_audit_id, entry_hash, anchor_signature, storage_uri, anchored_by_user_id, anchored_at
        FROM audit_chain_anchors
        WHERE organization_id = ?
        ORDER BY anchored_at DESC, id DESC
        LIMIT ?
        """,
        (organization_id, limit),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@router.post("/audit-logs/anchor", status_code=status.HTTP_201_CREATED)
async def create_audit_anchor(
    payload: Optional[AuditAnchorCreateRequest] = None,
    admin_claims: dict = Depends(require_admin),
):
    caller_org = _caller_org_id(admin_claims)
    sub = str(admin_claims.get("sub") or "")
    actor_uid = int(sub) if sub.isdigit() else None
    requested_uri = payload.storage_uri if payload else None
    return await asyncio.to_thread(_create_audit_anchor_sync, caller_org, actor_uid, requested_uri)


@router.get("/audit-logs/anchors")
async def list_audit_anchors(
    limit: int = Query(50, ge=1, le=200),
    admin_claims: dict = Depends(require_admin),
):
    caller_org = _caller_org_id(admin_claims)
    return await asyncio.to_thread(_list_audit_anchors_sync, caller_org, limit)


@router.post("/patients/{patient_id}/legal-hold")
@router.post("/cds/patients/{patient_id}/legal-hold")
@async_thread_route
def set_patient_legal_hold(
    patient_id: str,
    payload: LegalHoldUpdate,
    admin_claims: dict = Depends(require_admin),
):
    conn = get_cds_db()
    cur = conn.cursor()
    _, organization_id = _get_owned_patient(cur, patient_id, admin_claims, conn)
    cur.execute(
        "UPDATE clinical_patients SET legal_hold = ?, legal_hold_reason = ?, updated_at = NOW() WHERE id = ? AND organization_id = ?",
        (payload.legal_hold, payload.reason, patient_id, organization_id),
    )
    cur.execute(
        "UPDATE clinical_reports SET legal_hold = ?, legal_hold_reason = ? WHERE patient_id = ? AND organization_id = ?",
        (payload.legal_hold, payload.reason, patient_id, organization_id),
    )
    log_audit(
        conn,
        action="LEGAL_HOLD_UPDATED",
        details=f"Legal hold set to {payload.legal_hold} (reason: {payload.reason or 'none'}).",
        patient_id=patient_id,
        organization_id=organization_id,
        user_identity=str(admin_claims.get("sub", "admin")),
    )
    conn.commit()
    conn.close()
    return {"patient_id": patient_id, "legal_hold": payload.legal_hold, "reason": payload.reason}


@router.post("/patients/{patient_id}/export")
@router.post("/cds/patients/{patient_id}/export")
@async_thread_route
def export_patient_data(
    patient_id: str,
    claims: dict = Depends(require_module("clinical_cds", "census", "demographics")),
):
    conn = get_cds_db()
    try:
        org_id = _caller_org_id(claims)
        sub = str(claims.get("sub") or "")
        actor_uid = int(sub) if sub.isdigit() else None
        bundle = build_patient_export_bundle_sync(
            conn,
            organization_id=org_id,
            patient_id=patient_id,
            actor_user_id=actor_uid,
            actor_identity=sub or "user",
        )
        conn.commit()
        return bundle
    finally:
        conn.close()


@router.post("/patients/{patient_id}/erasure-request")
@router.post("/cds/patients/{patient_id}/erasure-request")
@async_thread_route
def erase_patient_data(
    patient_id: str,
    payload: PatientErasureRequest,
    admin_claims: dict = Depends(require_admin),
):
    conn = get_cds_db()
    try:
        org_id = _caller_org_id(admin_claims)
        sub = str(admin_claims.get("sub") or "")
        actor_uid = int(sub) if sub.isdigit() else None
        res = execute_patient_erasure_sync(
            conn,
            organization_id=org_id,
            patient_id=patient_id,
            actor_user_id=actor_uid,
            actor_identity=sub or "admin",
            reason=payload.reason,
        )
        conn.commit()
        return res
    finally:
        conn.close()
