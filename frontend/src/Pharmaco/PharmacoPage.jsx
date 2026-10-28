import React, { useCallback, useRef, useState, useMemo } from "react";
import { UploadCloud, Loader2, AlertTriangle, RotateCcw, Dna } from "lucide-react";

import "./Pharmaco.css";
import BASE_URL from "../api";
import { usePatient } from "../context/PatientContext";
import { useAuth } from "../context/AuthContext";
import ReportDashboard from "./components/ReportDashboard";

const ACCEPTED_EXTENSIONS = [".txt", ".csv", ".tsv"];

function isAcceptedFile(file) {
  const name = (file?.name || "").toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext));
}

function PharmacoPage() {
  const { patientInfo } = usePatient();
  const { user, registration, updateAnalysisCount, refreshQuota } = useAuth();
  const [status, setStatus] = useState("idle"); // idle | dragging | loading | error | ready
  const [errorMessage, setErrorMessage] = useState("");
  const [fileName, setFileName] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const inputRef = useRef(null);

  const analysisCount = user?.analysis_count || 0;
  const isAdmin = user?.role === "admin";
  const isQuotaExceeded = !isAdmin && analysisCount >= 10;

  // Patient demographics input state before upload, matching Table 1 of docx
  const [patientForm, setPatientForm] = useState({
    patientName: user?.name || registration?.name || patientInfo?.patientName || "chandra",
    age: patientInfo?.age ? String(patientInfo.age) : "10",
    gender: patientInfo?.gender || "Male",
    dob: patientInfo?.dob || "2016-06-14",
    height: patientInfo?.height ? String(patientInfo.height) : "120",
    weight: patientInfo?.weight ? String(patientInfo.weight) : "13",
    bloodPressure: patientInfo?.blood_pressure || patientInfo?.bloodPressure || "120/80",
    sugarLevels: patientInfo?.sugar_levels || patientInfo?.sugarLevels || "89",
    lipidProfile: patientInfo?.lipid_profile || patientInfo?.lipidProfile || "cholestral",
    temperature: patientInfo?.temperature ? String(patientInfo.temperature) : "97.9",
    currentMedications: patientInfo?.currentMedications || registration?.current_medications || "Warfarin, Clopidogrel",
  });

  const handleDemographicChange = (field, value) => {
    setPatientForm((prev) => ({ ...prev, [field]: value }));
  };

  const effectivePatient = useMemo(() => ({
    patientName: patientForm.patientName?.trim() || "chandra",
    age: patientForm.age?.trim() || "10",
    gender: patientForm.gender || "Male",
    dob: patientForm.dob || "2016-06-14",
    height: patientForm.height?.trim() || "120",
    weight: patientForm.weight?.trim() || "13",
    blood_pressure: patientForm.bloodPressure?.trim() || "120/80",
    bloodPressure: patientForm.bloodPressure?.trim() || "120/80",
    sugar_levels: patientForm.sugarLevels?.trim() || "89",
    sugarLevels: patientForm.sugarLevels?.trim() || "89",
    lipid_profile: patientForm.lipidProfile?.trim() || "cholestral",
    lipidProfile: patientForm.lipidProfile?.trim() || "cholestral",
    temperature: patientForm.temperature?.trim() || "97.9",
    currentMedications: patientForm.currentMedications?.trim() || "",
  }), [patientForm]);

  const runAnalysis = useCallback(async (file) => {
    if (!file) return;
    if (isQuotaExceeded) {
      setStatus("error");
      setErrorMessage(
        "Upload limit reached: You have completed 10/10 allowed pharmacogenomic analyses. Please contact your clinical administrator to reset or upgrade your quota."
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

      const response = await fetch(`${BASE_URL}/api/pgx/analyze`, {
        method: "POST",
        body: formData,
      });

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
      setStatus("ready");
    } catch (err) {
      setStatus("error");
      setErrorMessage(err.message || "Something went wrong while analyzing this file.");
    }
  }, [effectivePatient, isQuotaExceeded, user?.id, updateAnalysisCount]);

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
  };

  if (status === "ready" && analysis) {
    return (
      <div className="pharmaco-scope pgx-page">
        <ReportDashboard analysis={analysis} patientInfo={effectivePatient} fileName={fileName} onReset={reset} />
      </div>
    );
  }

  return (
    <div className="pharmaco-scope pgx-page">
      <div className="pgx-upload-shell">
        <div className="pgx-upload-header">
          <div className="pgx-eyebrow">
            <Dna size={16} />
            <span>Gene-to-Drug Pharmacogenomics</span>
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
                📊 Analysis Quota: {analysisCount} / 10 Used ({Math.max(0, 10 - analysisCount)} Remaining)
              </span>
            )}
          </div>

          <h1>Upload a raw genotype file</h1>
          <p>
            Drag in a 23andMe-style export, a numeric-coded CSV, or a Plus/Minus allele CSV — the format is
            auto-detected. We extract pharmacogenomics-relevant positions to evaluate safe and contra-indicated drugs.
          </p>
        </div>

        {isQuotaExceeded && (
          <div className="pgx-alert pgx-alert-error" style={{ marginBottom: "1.25rem" }}>
            <AlertTriangle size={18} />
            <div>
              <strong>Upload Limit Reached (10 / 10 Used)</strong>
              <p>
                You have reached your limit of 10 pharmacogenomic analyses.
                Please contact your clinical administrator to reset or upgrade your user quota.
              </p>
            </div>
          </div>
        )}

        {/* Patient Demographics Input Form (Before File Upload) */}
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
                  Patient Demographics & Clinical Profile
                </h3>
                <p style={{ margin: 0, fontSize: "0.84rem", color: "#64748B" }}>
                  Verify or edit patient demographics below before uploading your genomic file. All details will populate Table 1 of the report.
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
              ✓ Complete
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
                PATIENT / CLINIC NAME
              </label>
              <input
                type="text"
                value={patientForm.patientName}
                onChange={(e) => handleDemographicChange("patientName", e.target.value)}
                placeholder="e.g. chandra"
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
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
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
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
                style={{ width: "100%", padding: "0.5rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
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
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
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
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                BLOOD PRESSURE (MMHG)
              </label>
              <input
                type="text"
                value={patientForm.bloodPressure}
                onChange={(e) => handleDemographicChange("bloodPressure", e.target.value)}
                placeholder="e.g. 120/80"
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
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
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                LIPID PROFILE
              </label>
              <input
                type="text"
                value={patientForm.lipidProfile}
                onChange={(e) => handleDemographicChange("lipidProfile", e.target.value)}
                placeholder="e.g. cholestral"
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#475569", marginBottom: "0.35rem" }}>
                TEMPERATURE (°F)
              </label>
              <input
                type="text"
                value={patientForm.temperature}
                onChange={(e) => handleDemographicChange("temperature", e.target.value)}
                placeholder="e.g. 97.9"
                style={{ width: "100%", padding: "0.55rem 0.75rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.88rem", color: "#0F172A" }}
              />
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
        </div>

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
              setErrorMessage("Upload limit reached: 10/10 analyses used. Please contact your administrator.");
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
              <p className="pgx-dropzone-sub">Maximum 10/10 file uploads completed for this user</p>
            </>
          ) : (
            <>
              <UploadCloud size={40} />
              <p className="pgx-dropzone-title">Drop your genotype file here</p>
              <p className="pgx-dropzone-sub">or click to browse — .txt, .csv, .tsv</p>
            </>
          )}
        </div>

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
