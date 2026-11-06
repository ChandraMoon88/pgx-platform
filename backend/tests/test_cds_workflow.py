import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.security import create_access_token

client = TestClient(app)
AUTH_HEADERS = {
    "Authorization": f"Bearer {create_access_token(user_id=999, role='user', organization_id='default')}"
}
ADMIN_HEADERS = {
    "Authorization": f"Bearer {create_access_token(user_id=999, role='admin', organization_id='default')}"
}


def test_get_patients_census():
    response = client.get("/api/cds/patients", headers=AUTH_HEADERS)
    assert response.status_code == 200
    patients = response.json()
    assert len(patients) >= 4
    names = [p["name"] for p in patients]
    assert "Robert Vance" in names
    assert "Sarah Jenkins" in names
    assert "Elena Rostova" in names
    assert "Marcus Chen" in names


import uuid

def test_patient_intake_stage_2():
    test_mrn = f"PT-INT-{uuid.uuid4().hex[:6].upper()}"
    payload = {
        "name": "Integration Test Patient",
        "mrn": test_mrn,
        "age": 62,
        "gender": "Female",
        "date_of_birth": "1964-04-12",
        "specialty_id": "cardiology",
        "primary_diagnosis": "Atrial Fibrillation & Hypertension",
        "indication": "Stroke Prevention",
        "current_drug": "Warfarin",
        "current_dose": "5 mg daily",
        "frequency": "QD",
        "duration": "6 months",
        "adherence": "Good",
        "allergies": "NKDA",
        "weight_kg": 72.0,
        "height_cm": 165.0,
        "bp_systolic": 130,
        "bp_diastolic": 80,
        "heart_rate": 74,
        "gene": "CYP2C9",
        "variant": "*3/*3",
        "genotype": "*3/*3",
        "phenotype": "Poor Metabolizer",
        "clinical_implication": "Severely reduced warfarin S-enantiomer clearance",
        "urgency_tier": "Expedited",
        "consent_status": "Granted",
        "consent_version": "test-v1",
    }
    response = client.post("/api/cds/patients", json=payload, headers=AUTH_HEADERS)
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Integration Test Patient"
    assert data["mrn"] == test_mrn
    assert data["bmi"] is not None


def test_protocol_and_test_orders_stage_4():
    patient_id = "case-metformin-58m"
    response = client.get(f"/api/cds/patients/{patient_id}/protocol", headers=AUTH_HEADERS)
    assert response.status_code == 200
    proto = response.json()
    assert proto["patient_id"] == patient_id

    update_payload = {
        "specialty_id": "diabetes",
        "selected_test_ids": ["dm-hba1c", "dm-egfr", "dm-b12", "dm-oct1"]
    }
    put_res = client.put(f"/api/cds/patients/{patient_id}/protocol", json=update_payload, headers=AUTH_HEADERS)
    assert put_res.status_code == 200
    assert len(put_res.json()["selected_test_ids"]) == 4


def test_lab_biomarker_batch_save_stage_5():
    patient_id = "case-metformin-58m"
    payload = {
        "labs": [
            {
                "test_id": "dm-hba1c",
                "test_name": "HbA1c",
                "specialty_id": "diabetes",
                "value": "8.4",
                "unit": "%",
                "flag": "High",
                "loinc": "4548-4"
            },
            {
                "test_id": "dm-egfr",
                "test_name": "eGFR",
                "specialty_id": "diabetes",
                "value": "48",
                "unit": "mL/min/1.73m²",
                "flag": "Low",
                "loinc": "33914-3"
            }
        ]
    }
    response = client.post(f"/api/cds/patients/{patient_id}/labs", json=payload, headers=AUTH_HEADERS)
    assert response.status_code == 200
    labs = response.json()
    assert any(l["test_id"] == "dm-hba1c" for l in labs)


def test_evaluate_cds_dpyd_class_a():
    patient_id = "case-dpyd-47f"
    client.patch(
        f"/api/cds/patients/{patient_id}/consent",
        json={"status": "Granted", "version": "test-v1"},
        headers=AUTH_HEADERS,
    )
    response = client.post(f"/api/cds/patients/{patient_id}/evaluate-cds", headers=AUTH_HEADERS)
    assert response.status_code == 200
    evaluation = response.json()
    assert "ACTIONABLE" in evaluation["current_drug_status"] or "Contraindicated" in evaluation["current_drug_status"]
    assert "CLASS A BLACK BOX WARNING" in evaluation["primary_reason"]
    assert "DPYD" in evaluation["primary_reason"]
    assert len(evaluation["ranked_alternatives"]) > 0


def test_evaluate_cds_metformin_oct1_renal():
    patient_id = "case-metformin-58m"
    client.patch(
        f"/api/cds/patients/{patient_id}/consent",
        json={"status": "Granted", "version": "test-v1"},
        headers=AUTH_HEADERS,
    )
    response = client.post(f"/api/cds/patients/{patient_id}/evaluate-cds", headers=AUTH_HEADERS)
    assert response.status_code == 200
    evaluation = response.json()
    assert "Continue" in evaluation["current_drug_status"] or "Modify" in evaluation["current_drug_status"]
    assert len(evaluation["ranked_alternatives"]) >= 2
    alt_drugs = [a["drug"] for a in evaluation["ranked_alternatives"]]
    assert any("Empagliflozin" in d or "Semaglutide" in d or "Dapagliflozin" in d for d in alt_drugs)


def test_prescriber_sign_off_stage_8():
    patient_id = "case-metformin-58m"
    sign_off_payload = {
        "physician_decision": "Approved",
        "prescriber_name": "Dr. Sarah Alistair, PharmD",
        "notes": "Agree with CDS recommendation to initiate SGLT2i adjunct therapy."
    }
    client.patch(
        f"/api/cds/patients/{patient_id}/consent",
        json={"status": "Granted", "version": "test-v1"},
        headers=AUTH_HEADERS,
    )
    client.post(f"/api/cds/patients/{patient_id}/evaluate-cds", headers=AUTH_HEADERS)
    response = client.post(f"/api/cds/patients/{patient_id}/decision", json=sign_off_payload, headers=AUTH_HEADERS)
    assert response.status_code == 200
    data = response.json()
    assert data["physician_decision"] == "Approved"
    assert data["prescriber_name"] == "Dr. Sarah Alistair, PharmD"


def test_wallet_card_stage_9():
    patient_id = "case-dpyd-47f"
    response = client.get(f"/api/cds/patients/{patient_id}/wallet-card", headers=AUTH_HEADERS)
    assert response.status_code == 200
    card = response.json()
    assert card["patientName"] == "Sarah Jenkins"
    assert "verificationHash" in card
    assert card["qrPayload"] is not None


def test_consult_report_generation_stage_9():
    patient_id = "case-metformin-58m"
    response = client.get(f"/api/cds/patients/{patient_id}/consult-report", headers=AUTH_HEADERS)
    assert response.status_code == 200
    report = response.json()
    assert "CONSULTATION NOTE" in report["reportText"]
    assert "Robert Vance" in report["reportText"]


def test_audit_logs_stage_10():
    response = client.get("/api/cds/audit-logs", headers=ADMIN_HEADERS)
    assert response.status_code == 200
    logs = response.json()
    assert len(logs) > 0
    actions = [l["action"] for l in logs]
    assert "CDS_EVALUATED" in actions or "PATIENT_ADMITTED" in actions
