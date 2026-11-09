import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  UserCheck,
  ArrowRight,
  Dna,
  FileText,
  AlertCircle,
  CheckCircle2,
  User,
  PlusCircle,
} from "lucide-react";
import { usePatient } from "../context/PatientContext";
import { useAuth } from "../context/AuthContext";
import "./PatientRegistration.css";

export default function PatientRegistration() {
  const navigate = useNavigate();
  const { patientInfo, savedPatients, savePatientProfile, selectPatient } = usePatient();
  const { user } = useAuth();

  const [patientId, setPatientId] = useState(() => patientInfo?.patientId || patientInfo?.id || "PGX-2026-001");
  const [name, setName] = useState(() => patientInfo?.patientName || patientInfo?.name || "Aarav Mehta");
  const [age, setAge] = useState(() => (patientInfo?.age ? String(patientInfo.age) : "58"));
  const [sex, setSex] = useState(() => patientInfo?.gender || patientInfo?.sex || "Male");
  const [dob, setDob] = useState(() => patientInfo?.dob || "1968-04-12");
  const [height, setHeight] = useState(() => (patientInfo?.height ? String(patientInfo.height) : "172"));
  const [weight, setWeight] = useState(() => (patientInfo?.weight ? String(patientInfo.weight) : "68"));
  const [reportDate, setReportDate] = useState(() =>
    new Date().toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })
  );

  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [formErrors, setFormErrors] = useState({});

  useEffect(() => {
    if (patientInfo && !patientId) {
      setPatientId(patientInfo.patientId || patientInfo.id || "");
      setName(patientInfo.patientName || patientInfo.name || "");
      setAge(patientInfo.age ? String(patientInfo.age) : "");
      setSex(patientInfo.gender || patientInfo.sex || "Male");
      setDob(patientInfo.dob || "");
      setHeight(patientInfo.height ? String(patientInfo.height) : "");
      setWeight(patientInfo.weight ? String(patientInfo.weight) : "");
    }
  }, [patientInfo]);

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
    } else if (field === "height") {
      if (value && (!/^\d+(\.\d+)?$/.test(String(value).trim()) || Number(value) <= 0)) {
        err = "Height must be a positive number in cm.";
      }
    } else if (field === "weight") {
      if (value && (!/^\d+(\.\d+)?$/.test(String(value).trim()) || Number(value) <= 0)) {
        err = "Weight must be a positive number in kg.";
      }
    } else if (field === "dob") {
      if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        err = "Date of Birth must follow YYYY-MM-DD format.";
      }
    }
    setFormErrors((prev) => ({ ...prev, [field]: err }));
    return err;
  };

  const handleSelectExisting = (existing) => {
    selectPatient(existing);
    setPatientId(existing.patientId || existing.id || `PGX-${Date.now()}`);
    setName(existing.patientName || existing.name || "");
    setAge(existing.age ? String(existing.age) : "50");
    setSex(existing.gender || existing.sex || "Male");
    setDob(existing.dob || "1968-04-12");
    setHeight(existing.height ? String(existing.height) : "170");
    setWeight(existing.weight ? String(existing.weight) : "70");
    setSuccessMsg(`Loaded demographics for existing patient: ${existing.patientName || existing.name}`);
    setTimeout(() => setSuccessMsg(""), 3500);
  };

  const handleClearNew = () => {
    setPatientId(`PGX-${new Date().getFullYear()}-${Math.floor(Math.random() * 900) + 100}`);
    setName("");
    setAge("");
    setSex("Male");
    setDob("");
    setHeight("");
    setWeight("");
    setFormErrors({});
    setSuccessMsg("Form cleared. Enter new patient demographics.");
    setTimeout(() => setSuccessMsg(""), 3000);
  };

  const handleSaveAndProceed = async (targetWorkflow) => {
    const nameErr = validateField("name", name);
    const idErr = validateField("patientId", patientId);
    const ageErr = validateField("age", age);
    const heightErr = validateField("height", height);
    const weightErr = validateField("weight", weight);
    const dobErr = validateField("dob", dob);

    const errors = [nameErr, idErr, ageErr, heightErr, weightErr, dobErr].filter(Boolean);
    if (errors.length > 0) {
      alert("Data Validation Error:\n\n" + errors.map((e) => "• " + e).join("\n"));
      return;
    }

    setSaving(true);
    const patientData = {
      id: patientId.trim(),
      patientId: patientId.trim(),
      name: name.trim(),
      patientName: name.trim(),
      age: parseInt(age, 10) || 50,
      gender: sex,
      sex: sex,
      dob: dob || "1968-04-12",
      height: height ? parseFloat(height) : null,
      weight: weight ? parseFloat(weight) : null,
      reportDate,
      ownerUserId: user?.id,
      timestamp: Date.now(),
    };

    await savePatientProfile(patientData);
    setSaving(false);

    if (targetWorkflow === "gene_to_drug") {
      navigate("/pgx-report");
    } else if (targetWorkflow === "drug_to_gene") {
      navigate(`/drug-to-gene-report?patientId=${encodeURIComponent(patientData.patientId)}&name=${encodeURIComponent(patientData.name)}&view=flow`);
    } else {
      navigate("/clinical-cds?stage=cds");
    }
  };

  return (
    <div className="registration-container">
      <div className="registration-card">
        <div className="reg-header">
          <div className="reg-badge">
            <UserCheck size={18} color="#059669" />
            <span>Patient Demographics &amp; Clinical Management</span>
          </div>
          <h1 className="reg-title">Patient Demographics</h1>
          <p className="reg-subtitle">
            Enter or select patient demographics once. From here, choose whether to analyze genomic raw data (Gene-to-Drug) or evaluate prescription guidelines (Drug-to-Gene).
          </p>
        </div>

        {savedPatients && savedPatients.length > 0 && (
          <div style={{
            background: "#F8FAFC",
            border: "1.5px solid #E2E8F0",
            borderRadius: "12px",
            padding: "1rem 1.25rem",
            marginBottom: "0.5rem"
          }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.75rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontWeight: 700, fontSize: "0.92rem", color: "#0F172A" }}>
                <User size={16} color="#059669" />
                <span>Existing Patient Profiles ({savedPatients.length})</span>
              </div>
              <button
                type="button"
                onClick={handleClearNew}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  color: "#059669",
                  background: "#ECFDF5",
                  border: "1px solid #A7F3D0",
                  padding: "0.3rem 0.65rem",
                  borderRadius: "6px",
                  cursor: "pointer"
                }}
              >
                <PlusCircle size={14} /> New Patient
              </button>
            </div>
            <div style={{ display: "flex", gap: "0.6rem", overflowX: "auto", paddingBottom: "0.4rem" }}>
              {savedPatients.map((p) => {
                const isSelected = (patientId && (p.patientId === patientId || p.id === patientId)) ||
                                  (name && (p.patientName || p.name) === name);
                return (
                  <button
                    key={p.id || p.patientId || p.name}
                    type="button"
                    onClick={() => handleSelectExisting(p)}
                    style={{
                      flex: "0 0 auto",
                      textAlign: "left",
                      padding: "0.6rem 0.85rem",
                      borderRadius: "8px",
                      border: isSelected ? "2px solid #059669" : "1px solid #CBD5E1",
                      background: isSelected ? "#ECFDF5" : "#FFFFFF",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      minWidth: "160px"
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: "0.85rem", color: isSelected ? "#065F46" : "#0F172A" }}>
                      {p.patientName || p.name}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#64748B", marginTop: "2px" }}>
                      {p.age ? `${p.age} yrs` : ""} {p.gender || p.sex || ""} · {p.patientId || p.id}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {successMsg && (
          <div className="reg-alert success">
            <CheckCircle2 size={18} color="#059669" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="reg-form">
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
                  placeholder="e.g. PGX-2026-001"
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
                <label>Sex / Gender *</label>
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

              <div className="form-group">
                <label>Date of Birth (YYYY-MM-DD)</label>
                <input
                  type="date"
                  className="reg-input"
                  value={dob}
                  style={formErrors.dob ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  onChange={(e) => {
                    setDob(e.target.value);
                    validateField("dob", e.target.value);
                  }}
                  onBlur={(e) => validateField("dob", e.target.value)}
                />
                {formErrors.dob && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} />
                    <span>{formErrors.dob}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label>Report Date</label>
                <input
                  type="text"
                  className="reg-input"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Height (cm)</label>
                <input
                  type="text"
                  className="reg-input"
                  value={height}
                  placeholder="e.g. 172"
                  style={formErrors.height ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  onChange={(e) => {
                    setHeight(e.target.value);
                    validateField("height", e.target.value);
                  }}
                  onBlur={(e) => validateField("height", e.target.value)}
                />
                {formErrors.height && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} />
                    <span>{formErrors.height}</span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label>Weight (kg)</label>
                <input
                  type="text"
                  className="reg-input"
                  value={weight}
                  placeholder="e.g. 68"
                  style={formErrors.weight ? { borderColor: "#dc2626", backgroundColor: "#fff5f5" } : {}}
                  onChange={(e) => {
                    setWeight(e.target.value);
                    validateField("weight", e.target.value);
                  }}
                  onBlur={(e) => validateField("weight", e.target.value)}
                />
                {formErrors.weight && (
                  <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#dc2626", fontSize: "0.78rem", marginTop: "4px", fontWeight: 500 }}>
                    <AlertCircle size={13} />
                    <span>{formErrors.weight}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div style={{
            background: "#F8FAFC",
            border: "2px solid #E2E8F0",
            borderRadius: "14px",
            padding: "1.5rem",
            marginTop: "0.5rem"
          }}>
            <div style={{ textAlign: "center", marginBottom: "1.25rem" }}>
              <div style={{
                display: "inline-block",
                padding: "0.3rem 0.8rem",
                borderRadius: "999px",
                background: "#E0F2FE",
                color: "#0369A1",
                fontSize: "0.8rem",
                fontWeight: 700,
                marginBottom: "0.4rem"
              }}>
                STEP 2 · CHOOSE REPORT TO GENERATE
              </div>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0F172A", margin: "0.2rem 0" }}>
                Select PGx Analysis Workflow for {name || "Patient"}
              </h2>
              <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
                Demographics will be saved and attached automatically. Select your target analysis:
              </p>
            </div>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "1.25rem"
            }}>
              <div
                style={{
                  background: "#FFFFFF",
                  border: "2px solid #5638B7",
                  borderRadius: "12px",
                  padding: "1.25rem",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  boxShadow: "0 4px 12px rgba(86, 56, 183, 0.08)",
                  transition: "transform 0.15s ease",
                }}
              >
                <div>
                  <div style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "10px",
                    background: "rgba(86, 56, 183, 0.1)",
                    color: "#5638B7",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: "0.75rem"
                  }}>
                    <Dna size={22} />
                  </div>
                  <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#0F172A", margin: "0 0 0.35rem 0" }}>
                    Gene-to-Drug Profile Analyzer
                  </h3>
                  <p style={{ fontSize: "0.82rem", color: "#64748B", lineHeight: 1.45, margin: 0 }}>
                    Upload genomic data file (.txt, .csv) to analyze genotypes, star-alleles, and pharmacogenomic metabolizer phenotypes for this patient.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveAndProceed("gene_to_drug")}
                  style={{
                    marginTop: "1.25rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    width: "100%",
                    padding: "0.75rem 1rem",
                    borderRadius: "8px",
                    background: "#5638B7",
                    color: "#FFFFFF",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    border: "none",
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(86, 56, 183, 0.25)"
                  }}
                >
                  <Dna size={16} />
                  <span>{saving ? "Saving..." : "Generate Gene-to-Drug Report"}</span>
                  <ArrowRight size={16} />
                </button>
              </div>

              <div
                style={{
                  background: "#FFFFFF",
                  border: "2px solid #059669",
                  borderRadius: "12px",
                  padding: "1.25rem",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  boxShadow: "0 4px 12px rgba(5, 150, 105, 0.08)",
                  transition: "transform 0.15s ease",
                }}
              >
                <div>
                  <div style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "10px",
                    background: "rgba(5, 150, 105, 0.1)",
                    color: "#059669",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: "0.75rem"
                  }}>
                    <FileText size={22} />
                  </div>
                  <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "#0F172A", margin: "0 0 0.35rem 0" }}>
                    Drug-to-Gene CDS Report
                  </h3>
                  <p style={{ fontSize: "0.82rem", color: "#64748B", lineHeight: 1.45, margin: 0 }}>
                    Upload prescription scan (AI Vision OCR) or select prescribed medications to evaluate CPIC Level A guidelines and clinical dosing decisions.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveAndProceed("drug_to_gene")}
                  style={{
                    marginTop: "1.25rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    width: "100%",
                    padding: "0.75rem 1rem",
                    borderRadius: "8px",
                    background: "#059669",
                    color: "#FFFFFF",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    border: "none",
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(5, 150, 105, 0.25)"
                  }}
                >
                  <FileText size={16} />
                  <span>{saving ? "Saving..." : "Generate Drug-to-Gene Report"}</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
