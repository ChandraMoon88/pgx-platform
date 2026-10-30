import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { UploadCloud, Loader2, AlertTriangle, RotateCcw, Dna, User, ChevronLeft } from "lucide-react";

import "./Pharmaco.css";
import { apiFetch } from "../api";
import { usePatient } from "../context/PatientContext";
import { useAuth } from "../context/AuthContext";
import ReportDashboard from "./components/ReportDashboard";

const ACCEPTED_EXTENSIONS = [".txt", ".csv", ".tsv"];

function isAcceptedFile(file) {
  const name = (file?.name || "").toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext));
}

function PharmacoPage() {
  const { patientInfo, setPatientInfo } = usePatient();
  const { user, token, registration, updateAnalysisCount, refreshQuota } = useAuth();
  const [status, setStatus] = useState("idle"); // idle | dragging | loading | error | ready
  const [errorMessage, setErrorMessage] = useState("");
  const [fileName, setFileName] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const [flowStep, setFlowStep] = useState("choose"); // choose | patients | demographics | upload
  const [savedPatients, setSavedPatients] = useState([]);
  const [patientsLoading, setPatientsLoading] = useState(false);
  const [patientsError, setPatientsError] = useState("");
  const [reportCounter, setReportCounter] = useState(() => {
    try {
      const auth = JSON.parse(window.localStorage.getItem("pharmasafe:auth:v3") || "null");
      return Number(window.sessionStorage.getItem(`pharmasafe:report-counter:${auth?.id || "guest"}`) || 0);
    } catch {
      return 0;
    }
  });
  const inputRef = useRef(null);

  const analysisCount = user?.analysis_count || 0;
  const isAdmin = user?.role === "admin";
  const REPORT_LIMIT = user?.analysis_limit || 5;
  const isQuotaExceeded = !isAdmin && analysisCount >= REPORT_LIMIT;

  useEffect(() => {
    refreshQuota();
  }, [refreshQuota, user?.id]);

  const ownedPatientInfo = patientInfo?.ownerUserId != null
    && String(patientInfo.ownerUserId) === String(user?.id)
    ? patientInfo
    : null;

  const patientProfilesKey = user?.id ? `pharmasafe:patient-profiles:${user.id}` : null;

  const loadLocalPatientProfiles = useCallback(() => {
    if (!patientProfilesKey) return [];
    try {
      const parsed = JSON.parse(window.localStorage.getItem(patientProfilesKey) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [patientProfilesKey]);

  const savePatientProfile = useCallback((profile) => {
    if (!patientProfilesKey || !user?.id) return;
    const profiles = loadLocalPatientProfiles();
    const normalizedName = (profile.patientName || "").trim().toLowerCase();
    const existing = profiles.findIndex((item) =>
      normalizedName && (item.patientName || "").trim().toLowerCase() === normalizedName
    );
    const saved = {
      ...profile,
      ownerUserId: user.id,
      profileId: existing >= 0 ? profiles[existing].profileId : `local-${Date.now()}`,
      updatedAt: Date.now(),
    };
    const next = [...profiles];
    if (existing >= 0) next[existing] = saved;
    else next.unshift(saved);
    try {
      window.localStorage.setItem(patientProfilesKey, JSON.stringify(next));
    } catch {
      // The selected profile remains usable for the current report.
    }
  }, [loadLocalPatientProfiles, patientProfilesKey, user?.id]);

  // Patient demographics input state before upload, matching Table 1 of docx
  const [patientForm, setPatientForm] = useState({
    patientName: user?.name || registration?.name || ownedPatientInfo?.patientName || "",
    age: ownedPatientInfo?.age ? String(ownedPatientInfo.age) : "",
    gender: ownedPatientInfo?.gender || "Male",
    dob: ownedPatientInfo?.dob || "",
    height: ownedPatientInfo?.height ? String(ownedPatientInfo.height) : "",
    weight: ownedPatientInfo?.weight ? String(ownedPatientInfo.weight) : "",
    sugarLevels: ownedPatientInfo?.sugar_levels || ownedPatientInfo?.sugarLevels || "",
    currentMedications: ownedPatientInfo?.currentMedications || registration?.current_medications || "",
  });

  const [formErrors, setFormErrors] = useState({});

  const validateField = (field, value) => {
    let err = "";
    if (field === "patientName") {
      if (value && !/^[A-Za-z\s]+$/.test(value)) {
        err = "Patient name must contain only alphabets and spaces (no numbers or special characters).";
      }
    } else if (field === "age") {
      if (value && (!/^\d+$/.test(value) || Number(value) < 0 || Number(value) > 130)) {
        err = "Age must contain only numbers (0-130).";
      }
    } else if (field === "height") {
      if (value && (!/^\d+(\.\d+)?$/.test(value) || Number(value) <= 0)) {
        err = "Height must contain only positive numbers (cm).";
      }
    } else if (field === "weight") {
      if (value && (!/^\d+(\.\d+)?$/.test(value) || Number(value) <= 0)) {
        err = "Weight must contain only positive numbers (kg).";
      }
    } else if (field === "sugarLevels") {
      if (value && (!/^\d+(\.\d+)?$/.test(value) || Number(value) <= 0)) {
        err = "Sugar levels must contain only numbers (mg/dL).";
      }
    } else if (field === "dob") {
      if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value) && !/^\d+$/.test(value.replace(/[-/]/g, ""))) {
        err = "Date of birth must contain only valid date numbers (YYYY-MM-DD).";
      }
    }
    setFormErrors((prev) => ({ ...prev, [field]: err }));
    return err;
  };

  const handleDemographicChange = (field, value) => {
    setPatientForm((prev) => ({ ...prev, [field]: value }));
    validateField(field, value);
  };

  const effectivePatient = useMemo(() => ({
    patientName: patientForm.patientName?.trim() || "Chandra",
    age: patientForm.age?.trim() || "10",
    gender: patientForm.gender || "Male",
    dob: patientForm.dob || "2016-06-14",
    height: patientForm.height?.trim() || "120",
    weight: patientForm.weight?.trim() || "13",
    sugar_levels: patientForm.sugarLevels?.trim() || "89",
    sugarLevels: patientForm.sugarLevels?.trim() || "89",
    currentMedications: patientForm.currentMedications?.trim() || "",
  }), [patientForm]);

  const runAnalysis = useCallback(async (file) => {
    if (!file) return;
    if (isQuotaExceeded) {
      setStatus("error");
      setErrorMessage(
        `Upload limit reached: You have completed ${REPORT_LIMIT}/${REPORT_LIMIT} allowed pharmacogenomic reports. Please contact your clinical administrator to reset or upgrade your quota.`
      );
      return;
    }
    if (!isAcceptedFile(file)) {
      setStatus("error");
      setErrorMessage(
        `"${file.name}" doesn't look like a supported genotype export. Upload a .txt or .csv file.`
      );
      return;
    }

    setFileName(file.name);
    setStatus("loading");
    setErrorMessage("");

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (user?.id) {
        formData.append("user_id", user.id);
      }
      if (effectivePatient?.currentMedications) {
        formData.append("current_medications", effectivePatient.currentMedications);
      }
      if (effectivePatient?.age) {
        formData.append("patient_age", effectivePatient.age);
      }

      const response = await apiFetch("/api/pgx/analyze", {
        method: "POST",
        body: formData,
      }, token);

      if (!response.ok) {
        let detail = `Analysis failed (HTTP ${response.status}).`;
        try {
          const body = await response.json();
          if (body?.detail) detail = body.detail;
        } catch {
          // response wasn't JSON — keep the generic message
        }
        throw new Error(detail);
      }

      const data = await response.json();
      if (data.analysis_count != null && updateAnalysisCount) {
        updateAnalysisCount(data.analysis_count);
      }
      setAnalysis(data);
      setReportCounter((count) => {
        const next = count + 1;
        try {
          window.sessionStorage.setItem(`pharmasafe:report-counter:${user?.id || "guest"}`, String(next));
        } catch {
          // The visible counter remains valid for this session.
        }
        return next;
      });
      setStatus("ready");
    } catch (err) {
      setStatus("error");
      setErrorMessage(err.message || "Something went wrong while analyzing this file.");
    }
  }, [effectivePatient, isQuotaExceeded, token, user?.id, updateAnalysisCount]);

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      if (isQuotaExceeded) return;
      setStatus((s) => (s === "loading" ? s : "idle"));
      const file = e.dataTransfer.files?.[0];
      runAnalysis(file);
    },
    [runAnalysis, isQuotaExceeded]
  );

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    if (isQuotaExceeded) return;
    setStatus((s) => (s === "loading" || s === "ready" ? s : "dragging"));
  }, [isQuotaExceeded]);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    setStatus((s) => (s === "dragging" ? "idle" : s));
  }, []);

  const handleFileInput = (e) => {
    const file = e.target.files?.[0];
    runAnalysis(file);
    e.target.value = "";
  };

  const reset = () => {
    setStatus("idle");
    setErrorMessage("");
    setFileName("");
    setAnalysis(null);
    setFlowStep("choose");
  };

  const choosePatient = async (mode) => {
    if (mode === "existing") {
      setPatientsLoading(true);
      setPatientsError("");
      try {
        const response = await apiFetch(`/api/auth/patient-list?user_id=${user?.id}`, {}, token);
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Unable to load your patient profiles.");
        const remotePatients = Array.isArray(data.patients) ? data.patients : [];
        const localPatients = loadLocalPatientProfiles();
        const accountRegistration = registration?.name ? [{
          ...registration,
          patientName: registration.name,
          profileId: `registration-${registration.id || registration.name}`,
        }] : [];
        const merged = [...remotePatients];
        [...accountRegistration, ...localPatients].forEach((local) => {
          if (!merged.some((remote) =>
            (remote.name || "").trim().toLowerCase() === (local.patientName || "").trim().toLowerCase()
          )) {
            merged.push({ ...local, id: local.profileId, name: local.patientName });
          }
        });
        setSavedPatients(merged);
        setFlowStep("patients");
      } catch (error) {
        setPatientsError(error.message || "Unable to load your patient profiles.");
        setSavedPatients([]);
        setFlowStep("patients");
      } finally {
        setPatientsLoading(false);
      }
      return;
    } else {
      setPatientForm((previous) => ({
        ...previous,
        patientName: "",
        age: "",
        dob: "",
        height: "",
        weight: "",
        sugarLevels: "",
        currentMedications: "",
      }));
    }
    setFlowStep("demographics");
  };

  const selectPatient = (source) => {
    setPatientForm((previous) => ({
      ...previous,
      patientName: source.patientName || source.name || "",
      age: source.age != null ? String(source.age) : "",
      gender: source.gender || source.sex || "Male",
      dob: source.dob || "",
      height: source.height != null ? String(source.height) : "",
      weight: source.weight != null ? String(source.weight) : "",
      sugarLevels: source.sugar_levels || source.sugarLevels || "",
      currentMedications: source.currentMedications || "",
    }));
    savePatientProfile({
      patientName: source.patientName || source.name || "",
      age: source.age,
      gender: source.gender || source.sex,
      dob: source.dob,
      height: source.height,
      weight: source.weight,
      sugar_levels: source.sugar_levels || source.sugarLevels,
      currentMedications: source.currentMedications || "",
    });
    setFlowStep("demographics");
  };

  const continueToUpload = async () => {
    const nameErr = validateField("patientName", patientForm.patientName);
    const ageErr = validateField("age", patientForm.age);
    const heightErr = validateField("height", patientForm.height);
    const weightErr = validateField("weight", patientForm.weight);
    const sugarErr = validateField("sugarLevels", patientForm.sugarLevels);
    const dobErr = validateField("dob", patientForm.dob);

    if (!patientForm.patientName?.trim()) {
      alert("Validation Alert: Patient Name is required.");
      return;
    }
    const errors = [nameErr, ageErr, heightErr, weightErr, sugarErr, dobErr].filter(Boolean);
    if (errors.length > 0) {
      alert("Please correct the following data validation errors:\n• " + errors.join("\n• "));
      return;
    }

    setPatientInfo(effectivePatient);
    savePatientProfile(effectivePatient);
    try {
      await apiFetch("/api/auth/register-patient", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: user.id,
          registration_type: "patient",
          name: effectivePatient.patientName,
          dob: effectivePatient.dob,
          age: Number(effectivePatient.age) || null,
          gender: effectivePatient.gender,
          height: Number(effectivePatient.height) || null,
          weight: Number(effectivePatient.weight) || null,
          sugar_levels: effectivePatient.sugar_levels,
        }),
      }, token);
    } catch {
      // Local account-scoped storage still keeps the profile available.
    }
    setFlowStep("upload");
  };

  if (status === "ready" && analysis) {
    return (
      <div className="pharmaco-scope pgx-page">
        <ReportDashboard analysis={analysis} patientInfo={effectivePatient} fileName={fileName} onReset={reset} />
      </div>
    );
  }

  if (flowStep === "choose") {
    return (
      <div className="pharmaco-scope pgx-page">
        <div className="pgx-upload-shell pgx-patient-choice">
          <div className="pgx-upload-header">
            <div className="pgx-eyebrow"><Dna size={16} /><span>Pharmacogenomics Report</span></div>
            <h1>Select a patient profile</h1>
            <p>Choose a profile from your account or create a new one. The selected demographics will be attached to this pharmacogenomics report.</p>
            <div className="pgx-report-counter">Reports for this account: <strong>{Math.max(reportCounter, analysisCount)} / {REPORT_LIMIT}</strong></div>
          </div>
          <div className="pgx-choice-grid">
            <button type="button" className="pgx-choice-card" onClick={() => choosePatient("existing")}>
              <Dna size={28} />
              <strong>Use an existing patient</strong>
              <span>View and select from your saved patient profiles</span>
            </button>
            <button type="button" className="pgx-choice-card" onClick={() => choosePatient("new")}>
              <User size={28} />
              <strong>Create a new patient</strong>
              <span>Enter demographics for a new patient profile</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (flowStep === "patients") {
    return (
      <div className="pharmaco-scope pgx-page">
        <div className="pgx-upload-shell pgx-patient-choice">
          <button type="button" className="pgx-back-link" onClick={() => setFlowStep("choose")}>
            <ChevronLeft size={16} /> Back to patient profile options
          </button>
          <div className="pgx-upload-header">
            <div className="pgx-eyebrow"><Dna size={16} /><span>Your patient profiles</span></div>
            <h1>Select a patient</h1>
            <p>Choose one saved patient profile from your account. Profiles belonging to other accounts are never shown here.</p>
          </div>
          {patientsLoading && <div className="pgx-profile-state">Loading your patient profiles...</div>}
          {patientsError && <div className="pgx-alert pgx-alert-error">{patientsError}</div>}
          {!patientsLoading && savedPatients.length === 0 && (
            <div className="pgx-profile-state">No saved patient profiles found. Go back and create a new patient profile.</div>
          )}
          <div className="pgx-patient-list">
            {savedPatients.map((patient) => (
              <button type="button" className="pgx-profile-card" key={patient.id} onClick={() => selectPatient(patient)}>
                <User size={22} />
                <span>
                  <strong>{patient.name || patient.patientName || "Unnamed patient"}</strong>
                  <small>{patient.age ? `${patient.age} years` : "Age not recorded"}{patient.gender ? ` · ${patient.gender}` : ""}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pharmaco-scope pgx-page">
      <div className="pgx-upload-shell">
        {flowStep === "upload" && (
        <div className="pgx-upload-header">
          <div className="pgx-eyebrow">
            <Dna size={16} />
            <span>Pharmacogenomics Report Upload</span>
          </div>

          <div style={{ marginTop: "0.75rem", display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            {isAdmin ? (
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.3rem 0.8rem",
                borderRadius: "9999px",
                fontSize: "0.8rem",
                fontWeight: 600,
                background: "rgba(86, 56, 183, 0.1)",
                color: "#5638B7",
                border: "1px solid rgba(86, 56, 183, 0.25)"
              }}>
                👑 Clinical Admin Account · Unlimited Analyses
              </span>
            ) : (
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.3rem 0.85rem",
                borderRadius: "9999px",
                fontSize: "0.82rem",
                fontWeight: 600,
                background: isQuotaExceeded ? "rgba(220, 38, 38, 0.1)" : "rgba(22, 163, 74, 0.1)",
                color: isQuotaExceeded ? "#dc2626" : "#16a34a",
                border: `1px solid ${isQuotaExceeded ? "rgba(220, 38, 38, 0.3)" : "rgba(22, 163, 74, 0.3)"}`
              }}>
                📊 Report Quota: {analysisCount} / {REPORT_LIMIT} Used ({Math.max(0, REPORT_LIMIT - analysisCount)} Remaining)
              </span>
            )}
          </div>

          <h1>Upload genomic data</h1>
          <p>
            Add a 23andMe-style text export or a numeric/allele CSV. The file format is detected automatically,
            then pharmacogenomics-relevant variants are evaluated for medication response and safety.
          </p>
        </div>
        )}

        {flowStep === "upload" && isQuotaExceeded && (
          <div className="pgx-alert pgx-alert-error" style={{ marginBottom: "1.25rem" }}>
            <AlertTriangle size={18} />
            <div>
              <strong>Report Limit Reached ({REPORT_LIMIT} / {REPORT_LIMIT} Used)</strong>
              <p>
                You have reached your limit of {REPORT_LIMIT} pharmacogenomic reports.
                Please contact your clinical administrator to reset or upgrade your user quota.
              </p>
            </div>
          </div>
        )}

        {flowStep === "demographics" && (
        /* Patient Demographics Input Form */
        <div style={{
          background: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "12px",
          padding: "1.75rem 2rem",
          marginBottom: "1.5rem",
          boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
          textAlign: "left",
          width: "100%",
          boxSizing: "border-box"
        }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "1.25rem",
            paddingBottom: "0.75rem",
            borderBottom: "1.5px solid #F1F5F9"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
              <div style={{ background: "#F5F3FF", padding: "0.4rem", borderRadius: "8px", color: "#5638B7" }}>
                <Dna size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 700, color: "#0F172A" }}>
                  Patient demographics and clinical profile
                </h3>
                <p style={{ margin: 0, fontSize: "0.84rem", color: "#64748B" }}>
                  Review the patient details before continuing. These values will appear in the demographic section of the final report.
                </p>
              </div>
            </div>
            <span style={{
              fontSize: "0.75rem",
              fontWeight: 700,
              padding: "0.25rem 0.65rem",
              borderRadius: "9999px",
              background: "#F0FDF4",
              color: "#16A34A",
              border: "1px solid #BBF7D0"
            }}>
              Review ready
            </span>
          </div>

          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: "1.25rem",
            width: "100%"
          }}>
            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                PATIENT / CLINIC NAME *
              </label>
              <input
                type="text"
                value={patientForm.patientName}
                onChange={(e) => handleDemographicChange("patientName", e.target.value)}
                placeholder="e.g. Chandra"
                style={{
                  width: "100%",
                  padding: "0.55rem 0.75rem",
                  borderRadius: "6px",
                  border: formErrors.patientName ? "1.5px solid #dc2626" : "1px solid #CBD5E1",
                  fontSize: "0.88rem",
                  color: "#0F172A",
                  background: formErrors.patientName ? "#fef2f2" : "#FFFFFF"
                }}
              />
              {formErrors.patientName && (
                <div style={{ color: "#dc2626", fontSize: "0.75rem", marginTop: "0.25rem", fontWeight: 600 }}>
                  ⚠️ {formErrors.patientName}
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                AGE (YEARS)
              </label>
              <input
                type="text"
                value={patientForm.age}
                onChange={(e) => handleDemographicChange("age", e.target.value)}
                placeholder="e.g. 10"
                style={{
                  width: "100%",
                  padding: "0.55rem 0.75rem",
                  borderRadius: "6px",
                  border: formErrors.age ? "1.5px solid #dc2626" : "1px solid #CBD5E1",
                  fontSize: "0.88rem",
                  color: "#0F172A",
                  background: formErrors.age ? "#fef2f2" : "#FFFFFF"
                }}
              />
              {formErrors.age && (
                <div style={{ color: "#dc2626", fontSize: "0.75rem", marginTop: "0.25rem", fontWeight: 600 }}>
                  ⚠️ {formErrors.age}
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                GENDER
              </label>
              <select
                value={patientForm.gender}
                onChange={(e) => handleDemographicChange("gender", e.target.value)}
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A", background: "#FFFFFF" }}
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                DATE OF BIRTH
              </label>
              <input
                type="date"
                value={patientForm.dob}
                onChange={(e) => handleDemographicChange("dob", e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "6px",
                  border: formErrors.dob ? "1.5px solid #dc2626" : "1px solid #CBD5E1",
                  fontSize: "0.88rem",
                  color: "#0F172A",
                  background: formErrors.dob ? "#fef2f2" : "#FFFFFF"
                }}
              />
              {formErrors.dob && (
                <div style={{ color: "#dc2626", fontSize: "0.75rem", marginTop: "0.25rem", fontWeight: 600 }}>
                  ⚠️ {formErrors.dob}
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                HEIGHT (CM)
              </label>
              <input
                type="text"
                value={patientForm.height}
                onChange={(e) => handleDemographicChange("height", e.target.value)}
                placeholder="e.g. 120"
                style={{
                  width: "100%",
                  padding: "0.55rem 0.75rem",
                  borderRadius: "6px",
                  border: formErrors.height ? "1.5px solid #dc2626" : "1px solid #CBD5E1",
                  fontSize: "0.88rem",
                  color: "#0F172A",
                  background: formErrors.height ? "#fef2f2" : "#FFFFFF"
                }}
              />
              {formErrors.height && (
                <div style={{ color: "#dc2626", fontSize: "0.75rem", marginTop: "0.25rem", fontWeight: 600 }}>
                  ⚠️ {formErrors.height}
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                WEIGHT (KG)
              </label>
              <input
                type="text"
                value={patientForm.weight}
                onChange={(e) => handleDemographicChange("weight", e.target.value)}
                placeholder="e.g. 13"
                style={{
                  width: "100%",
                  padding: "0.55rem 0.75rem",
                  borderRadius: "6px",
                  border: formErrors.weight ? "1.5px solid #dc2626" : "1px solid #CBD5E1",
                  fontSize: "0.88rem",
                  color: "#0F172A",
                  background: formErrors.weight ? "#fef2f2" : "#FFFFFF"
                }}
              />
              {formErrors.weight && (
                <div style={{ color: "#dc2626", fontSize: "0.75rem", marginTop: "0.25rem", fontWeight: 600 }}>
                  ⚠️ {formErrors.weight}
                </div>
              )}
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                SUGAR LEVELS (MG/DL)
              </label>
              <input
                type="text"
                value={patientForm.sugarLevels}
                onChange={(e) => handleDemographicChange("sugarLevels", e.target.value)}
                placeholder="e.g. 89"
                style={{
                  width: "100%",
                  padding: "0.55rem 0.75rem",
                  borderRadius: "6px",
                  border: formErrors.sugarLevels ? "1.5px solid #dc2626" : "1px solid #CBD5E1",
                  fontSize: "0.88rem",
                  color: "#0F172A",
                  background: formErrors.sugarLevels ? "#fef2f2" : "#FFFFFF"
                }}
              />
              {formErrors.sugarLevels && (
                <div style={{ color: "#dc2626", fontSize: "0.75rem", marginTop: "0.25rem", fontWeight: 600 }}>
                  ⚠️ {formErrors.sugarLevels}
                </div>
              )}
            </div>

            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                CURRENT MEDICATIONS (OPTIONAL PHENOCONVERSION INTAKE)
              </label>
              <input
                type="text"
                value={patientForm.currentMedications}
                onChange={(e) => handleDemographicChange("currentMedications", e.target.value)}
                placeholder="e.g. Warfarin, Clopidogrel, Fluoxetine"
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
            </div>
          </div>
          <button type="button" className="pgx-primary-btn" onClick={continueToUpload} style={{ marginTop: "1.25rem" }}>
            Continue to genomic file upload <Dna size={16} />
          </button>
        </div>
        )}

        {flowStep === "upload" && <div className="pgx-upload-step">
          <button type="button" className="pgx-ghost-btn" onClick={() => setFlowStep("demographics")}>
            ← Back to patient demographics
          </button>
          <p className="pgx-upload-patient">Patient: <strong>{effectivePatient.patientName}</strong></p>
        <div
          className={`pgx-dropzone ${status === "dragging" ? "is-dragging" : ""} ${
            status === "loading" ? "is-loading" : ""
          } ${isQuotaExceeded ? "is-disabled" : ""}`}
          style={isQuotaExceeded ? { opacity: 0.55, cursor: "not-allowed" } : {}}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => {
            if (isQuotaExceeded) {
              setErrorMessage(`Upload limit reached: ${REPORT_LIMIT}/${REPORT_LIMIT} reports used. Please contact your administrator.`);
              setStatus("error");
              return;
            }
            if (status !== "loading") inputRef.current?.click();
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && status !== "loading" && !isQuotaExceeded) {
              inputRef.current?.click();
            }
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".txt,.csv,.tsv"
            disabled={isQuotaExceeded}
            hidden
            onChange={handleFileInput}
          />

          {status === "loading" ? (
            <>
              <Loader2 className="pgx-spin" size={40} />
              <p className="pgx-dropzone-title">Analyzing {fileName}…</p>
              <p className="pgx-dropzone-sub">Detecting format, matching SNPs, calling diplotypes</p>
            </>
          ) : isQuotaExceeded ? (
            <>
              <AlertTriangle size={40} color="#dc2626" />
              <p className="pgx-dropzone-title" style={{ color: "#dc2626" }}>Quota Limit Reached</p>
              <p className="pgx-dropzone-sub">Maximum {REPORT_LIMIT}/{REPORT_LIMIT} reports reached for this user</p>
            </>
          ) : (
            <>
              <UploadCloud size={40} />
              <p className="pgx-dropzone-title">Drop your genotype file here</p>
              <p className="pgx-dropzone-sub">or click to browse — .txt, .csv, .tsv</p>
            </>
          )}
        </div>
        </div>}

        {status === "error" && (
          <div className="pgx-alert pgx-alert-error">
            <AlertTriangle size={18} />
            <div>
              <strong>Couldn't analyze this file.</strong>
              <p>{errorMessage}</p>
            </div>
          </div>
        )}

        {fileName && status !== "loading" && status !== "ready" && (
          <button className="pgx-ghost-btn" onClick={reset}>
            <RotateCcw size={14} /> Start over
          </button>
        )}
      </div>
    </div>
  );
}

export default PharmacoPage;
