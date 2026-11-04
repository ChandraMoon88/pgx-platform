import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  UserCheck,
  Activity,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Building2,
  Calendar,
  FileText,
  AlertCircle,
  Pill,
  CheckCircle2,
} from "lucide-react";
import { usePatient } from "../context/PatientContext";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../api";
import {
  CLINICAL_SPECIALIZATIONS,
  SAMPLE_PGX_DEMO_CASES,
} from "../data/clinicalIndications";
import "./PatientRegistration.css";

export default function PatientRegistration() {
  const navigate = useNavigate();
  const { setPatientInfo } = usePatient();
  const { user, token } = useAuth();

  // Form state matching frame_10s.png walkthrough
  const [patientId, setPatientId] = useState("TECTUM-DEMO-001");
  const [name, setName] = useState("Aarav Mehta");
  const [age, setAge] = useState("58");
  const [sex, setSex] = useState("Male");
  const [reportDate, setReportDate] = useState(
    new Date().toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })
  );

  // Indication & context
  const [specialization, setSpecialization] = useState("Cardiovascular");
  const [indicationCode, setIndicationCode] = useState("ACS");
  const [comorbidities, setComorbidities] = useState("Hypertension, Type 2 Diabetes");
  const [primaryDrug, setPrimaryDrug] = useState("Clopidogrel");

  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [formErrors, setFormErrors] = useState({});

  const validateField = (field, value) => {
    let err = "";
    if (field === "name") {
      if (!value || !value.trim()) {
        err = "Full Name is required.";
      } else if (!/^[A-Za-z\s]+$/.test(value.trim())) {
        err = "Full Name must contain only alphabets and spaces (no numbers or special characters).";
      }
    } else if (field === "patientId") {
      if (!value || !value.trim()) {
        err = "Patient ID / MRN is required.";
      } else if (!/^[A-Za-z0-9\-_\s]+$/.test(value.trim())) {
        err = "Patient ID must contain only alphanumeric characters, dashes, and underscores.";
      }
    } else if (field === "age") {
      if (!value || !String(value).trim()) {
        err = "Age is required.";
      } else if (!/^\d+$/.test(String(value).trim())) {
        err = "Age must contain only numbers (no letters or symbols).";
      } else if (Number(value) < 1 || Number(value) > 120) {
        err = "Age must be a valid number between 1 and 120.";
      }
    }
    setFormErrors((prev) => ({ ...prev, [field]: err }));
    return err;
  };

  // Get indications for selected specialization
  const currentSpecObj = CLINICAL_SPECIALIZATIONS.find(
    (s) => s.specialization === specialization
  );
  const indicationsList = currentSpecObj ? currentSpecObj.indications : [];

  // Handle specialization change
  const handleSpecChange = (e) => {
    const newSpec = e.target.value;
    setSpecialization(newSpec);
    const specObj = CLINICAL_SPECIALIZATIONS.find(
      (s) => s.specialization === newSpec
    );
    if (specObj && specObj.indications.length > 0) {
      setIndicationCode(specObj.indications[0].code);
    }
  };

  // 1-Click Load Demo Profiles (from video and clinical doc)
  const handleLoadDemo = (demo) => {
    setPatientId(demo.id);
    setName(demo.name);
    setAge(demo.age.toString());
    setSex(demo.sex);
    setSpecialization(demo.specialization);
    setIndicationCode(demo.indicationCode);
    setComorbidities(demo.comorbidities.join(", "));
    setPrimaryDrug(demo.primaryDrug);
    setSuccessMsg(`Loaded case profile for ${demo.name} (${demo.indicationName}).`);
    setTimeout(() => setSuccessMsg(""), 4000);
  };

  // Save patient profile with strict data validation
  const handleSaveAndProceed = async (targetRoute = "/workspace?tab=meds") => {
    const nameErr = validateField("name", name);
    const idErr = validateField("patientId", patientId);
    const ageErr = validateField("age", age);

    const errors = [nameErr, idErr, ageErr].filter(Boolean);
    if (errors.length > 0) {
      alert("Data Validation Error:\n\n" + errors.map((e) => "• " + e).join("\n"));
      return;
    }

    setSaving(true);
    const patientData = {
      id: patientId,
      name,
      age: parseInt(age, 10) || 50,
      sex,
      reportDate,
      specialization,
      indicationCode,
      indicationName:
        indicationsList.find((i) => i.code === indicationCode)?.name ||
        indicationCode,
      comorbidities: comorbidities.split(",").map((s) => s.trim()),
      primaryDrug,
      timestamp: Date.now(),
    };

    // Update frontend context
    setPatientInfo(patientData);

    // Sync to PostgreSQL backend if available
    try {
      await apiFetch("/api/auth/register-patient", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: user?.id,
          registration_type: "patient",
          name: patientData.name,
          age: patientData.age,
          gender: patientData.sex,
          address: patientData.comorbidities.join(", "),
        }),
      }, token);
    } catch {
      // Graceful fallback to context storage
    }

    setSaving(false);
    navigate(targetRoute);
  };

  return (
    <div className="registration-container">
      <div className="registration-card">
        {/* Header matching frame_10s.png */}
        <div className="reg-header">
          <div className="reg-badge">
            <UserCheck size={18} color="#059669" />
            <span>Patient Demographics &amp; Clinical Context</span>
          </div>
          <h1 className="reg-title">Patient Intake &amp; Medication Reconciliation</h1>
          <p className="reg-subtitle">
            Enter patient demographics and clinical context, then proceed directly to medication scanning and prescription reconciliation.
          </p>
        </div>

        {/* 1-Click Quick Load Profiles */}
        <div className="reg-quick-cases">
          <span className="quick-cases-label">
            <Sparkles size={14} color="#059669" /> Load Clinical Specimen:
          </span>
          <div className="quick-case-pills">
            {SAMPLE_PGX_DEMO_CASES.map((demo) => (
              <button
                key={demo.id}
                type="button"
                className={`quick-case-btn ${patientId === demo.id ? "active" : ""}`}
                onClick={() => handleLoadDemo(demo)}
              >
                <strong>{demo.name}</strong> ({demo.specialization} · {demo.primaryDrug})
              </button>
            ))}
          </div>
        </div>

        {successMsg && (
          <div className="reg-alert success">
            <CheckCircle2 size={18} color="#059669" />
            <span>{successMsg}</span>
          </div>
        )}

        <form
          className="reg-form"
          onSubmit={(e) => {
            e.preventDefault();
            handleSaveAndProceed("/workspace?tab=meds");
          }}
        >
          {/* Section 1: Demographics */}
          <div className="reg-section">
            <h3 className="section-heading">
              <UserCheck size={18} color="#059669" />
              <span>Core Demographics</span>
            </h3>

            <div className="reg-grid cols-2">
              <div className="form-group">
                <label>Full Name *</label>
                <input
                  type="text"
                  className="reg-input"
                  required
                  value={name}
                  style={formErrors.name ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  onChange={(e) => {
                    setName(e.target.value);
                    validateField("name", e.target.value);
                  }}
                  onBlur={(e) => validateField("name", e.target.value)}
                  placeholder="e.g. Aarav Mehta"
                />
                {formErrors.name && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} />
                    <span>{formErrors.name}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label>Patient ID / MRN *</label>
                <input
                  type="text"
                  className="reg-input"
                  required
                  value={patientId}
                  style={formErrors.patientId ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  onChange={(e) => {
                    setPatientId(e.target.value);
                    validateField("patientId", e.target.value);
                  }}
                  onBlur={(e) => validateField("patientId", e.target.value)}
                  placeholder="e.g. TECTUM-DEMO-001"
                />
                {formErrors.patientId && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} />
                    <span>{formErrors.patientId}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label>Age (years) *</label>
                <input
                  type="number"
                  className="reg-input"
                  required
                  min="1"
                  max="120"
                  value={age}
                  style={formErrors.age ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  onChange={(e) => {
                    setAge(e.target.value);
                    validateField("age", e.target.value);
                  }}
                  onBlur={(e) => validateField("age", e.target.value)}
                  placeholder="e.g. 58"
                />
                {formErrors.age && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} />
                    <span>{formErrors.age}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label>Sex *</label>
                <select
                  className="reg-input"
                  value={sex}
                  onChange={(e) => setSex(e.target.value)}
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other / Unspecified</option>
                </select>
              </div>

              <div className="form-group span-2">
                <label>Report Date</label>
                <input
                  type="text"
                  className="reg-input"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Clinical Indication & Context */}
          <div className="reg-section">
            <h3 className="section-heading">
              <Activity size={18} color="#059669" />
              <span>Clinical Indication &amp; Therapeutic Area</span>
            </h3>

            <div className="reg-grid cols-2">
              <div className="form-group">
                <label>Therapeutic Specialization *</label>
                <select
                  className="reg-input"
                  value={specialization}
                  onChange={handleSpecChange}
                >
                  {CLINICAL_SPECIALIZATIONS.map((s) => (
                    <option key={s.specialization} value={s.specialization}>
                      {s.specialization}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Clinical Indication *</label>
                <select
                  className="reg-input"
                  value={indicationCode}
                  onChange={(e) => setIndicationCode(e.target.value)}
                >
                  {indicationsList.map((ind) => (
                    <option key={ind.code} value={ind.code}>
                      {ind.code} — {ind.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group span-2">
                <label>Primary Medicine under Evaluation</label>
                <input
                  type="text"
                  className="reg-input"
                  value={primaryDrug}
                  onChange={(e) => setPrimaryDrug(e.target.value)}
                  placeholder="e.g. Clopidogrel (CYP2C19), Capecitabine (DPYD), Simvastatin (SLCO1B1)"
                />
              </div>

              <div className="form-group span-2">
                <label>Comorbidities (optional)</label>
                <input
                  type="text"
                  className="reg-input"
                  value={comorbidities}
                  onChange={(e) => setComorbidities(e.target.value)}
                  placeholder="e.g. Hypertension, Type 2 Diabetes, Renal insufficiency"
                />
              </div>
            </div>
          </div>

          {/* Action Row */}
          <div className="reg-actions-row">
            <button
              type="submit"
              className="reg-submit-btn primary"
              disabled={saving}
            >
              <span>{saving ? "Saving Demographics..." : "Save Demographics & Proceed to Medication Scanning"}</span>
              <ArrowRight size={16} />
            </button>

            <button
              type="button"
              className="reg-submit-btn secondary"
              style={{ background: "#eff6ff", color: "#1d4ed8", borderColor: "#bfdbfe" }}
              onClick={() => handleSaveAndProceed(`/drug-to-gene-report?patientId=${encodeURIComponent(patientId)}&name=${encodeURIComponent(name)}&med=${encodeURIComponent(primaryDrug)}&view=form`)}
            >
              <FileText size={16} />
              <span>Generate PGx Report (Drug-to-Gene CDS)</span>
            </button>

            <button
              type="button"
              className="reg-submit-btn secondary"
              onClick={() => handleSaveAndProceed("/clinical-cds?stage=cds")}
            >
              <span>Proceed Directly to CDS Evaluation</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
