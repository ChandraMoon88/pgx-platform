import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  UserCheck,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { usePatient } from "../context/PatientContext";
import { useAuth } from "../context/AuthContext";
import "./PatientRegistration.css";

export default function PatientRegistration() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromWorkflow = searchParams.get("from");

  const { patientInfo, savePatientProfile } = usePatient();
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

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    const nameErr = validateField("name", name);
    const idErr = validateField("patientId", patientId);
    const ageErr = validateField("age", age);
    const heightErr = validateField("height", height);
    const weightErr = validateField("weight", weight);
    const dobErr = validateField("dob", dob);

    const errors = [nameErr, idErr, ageErr, heightErr, weightErr, dobErr].filter(Boolean);
    if (errors.length > 0) {
      alert("Data Validation Error:\n\n" + errors.map((err) => "• " + err).join("\n"));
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

    if (fromWorkflow === "gene_to_drug") {
      navigate("/pgx-report?step=upload");
    } else if (fromWorkflow === "drug_to_gene") {
      navigate(`/drug-to-gene-report?patientId=${encodeURIComponent(patientData.patientId)}&name=${encodeURIComponent(patientData.name)}&view=flow`);
    } else {
      setSuccessMsg(`Patient Demographics saved successfully for ${patientData.name}.`);
      setTimeout(() => setSuccessMsg(""), 4000);
    }
  };

  return (
    <div className="registration-container">
      <div className="registration-card">
        <div className="reg-header">
          <div className="reg-badge">
            <UserCheck size={18} color="#059669" />
            <span>Patient Demographics</span>
          </div>
          <h1 className="reg-title">Patient Demographics</h1>
          <p className="reg-subtitle">
            Enter patient demographics to attach to your pharmacogenomics evaluation reports.
          </p>
        </div>

        {successMsg && (
          <div className="reg-alert success">
            <CheckCircle2 size={18} color="#059669" />
            <span>{successMsg}</span>
          </div>
        )}

        <form className="reg-form" onSubmit={handleSubmit}>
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

          <div style={{ marginTop: "1.5rem", display: "flex", alignItems: "center", gap: "1rem" }}>
            <button
              type="submit"
              className="reg-submit-btn primary"
              disabled={saving}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "0.5rem",
                padding: "0.75rem 1.5rem",
                borderRadius: "8px",
                background: "#059669",
                color: "#FFFFFF",
                fontWeight: 700,
                fontSize: "0.92rem",
                border: "none",
                cursor: "pointer",
                boxShadow: "0 2px 6px rgba(5, 150, 105, 0.2)"
              }}
            >
              <span>{saving ? "Saving Patient..." : (fromWorkflow ? "Save Patient & Continue" : "Save Patient Demographics")}</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
