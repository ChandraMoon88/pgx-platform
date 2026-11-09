import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { UploadCloud, Loader2, AlertTriangle, RotateCcw, Dna, User, ChevronLeft, PlusCircle } from "lucide-react";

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
  const navigate = useNavigate();
  const { patientInfo, savedPatients, selectPatient, loadingPatients } = usePatient();
  const { user, token, updateAnalysisCount, refreshQuota } = useAuth();
  const [status, setStatus] = useState("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [fileName, setFileName] = useState("");
  const [analysis, setAnalysis] = useState(null);

  const [flowStep, setFlowStep] = useState(() => (patientInfo?.patientName || patientInfo?.name ? "upload" : "patients"));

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

  useEffect(() => {
    if (patientInfo?.patientName || patientInfo?.name) {
      setFlowStep("upload");
    }
  }, [patientInfo]);

  const effectivePatient = useMemo(() => {
    if (!patientInfo) return null;
    return {
      patientName: patientInfo.patientName || patientInfo.name || "",
      patientId: patientInfo.patientId || patientInfo.id || "",
      age: patientInfo.age ? String(patientInfo.age) : "50",
      gender: patientInfo.gender || patientInfo.sex || "Male",
      dob: patientInfo.dob || "1968-04-12",
      height: patientInfo.height ? String(patientInfo.height) : "170",
      weight: patientInfo.weight ? String(patientInfo.weight) : "70",
      currentMedications: patientInfo.currentMedications || patientInfo.primaryDrug || "",
    };
  }, [patientInfo]);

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
        }
        throw new Error(detail);
      }

      const data = await response.json();
      if (data.analysis_count != null && updateAnalysisCount) {
        updateAnalysisCount(data.analysis_count);
      }
      setAnalysis(data);
      try {
        localStorage.setItem("latest_pgx_analysis", JSON.stringify(data));
      } catch (e) {
      }
      setReportCounter((count) => {
        const next = count + 1;
        try {
          window.sessionStorage.setItem(`pharmasafe:report-counter:${user?.id || "guest"}`, String(next));
        } catch {
        }
        return next;
      });
      setStatus("ready");
    } catch (err) {
      setStatus("error");
      setErrorMessage(err.message || "Something went wrong while analyzing this file.");
    }
  }, [effectivePatient, isQuotaExceeded, token, user?.id, updateAnalysisCount, REPORT_LIMIT]);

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
    setFlowStep("upload");
  };

  if (status === "ready" && analysis && effectivePatient) {
    return (
      <div className="pharmaco-scope pgx-page">
        <ReportDashboard analysis={analysis} patientInfo={effectivePatient} fileName={fileName} onReset={reset} />
      </div>
    );
  }

  if (flowStep === "patients" || !effectivePatient?.patientName) {
    return (
      <div className="pharmaco-scope pgx-page">
        <div className="pgx-upload-shell pgx-patient-choice">
          <div className="pgx-upload-header">
            <div className="pgx-eyebrow"><Dna size={16} /><span>Gene-to-Drug Profile Analyzer</span></div>
            <h1>Select an existing patient</h1>
            <p>Choose a saved patient profile from your account to run a genomic file analysis. To add a new patient, use the Patient Demographics section in the sidebar.</p>
          </div>
          {loadingPatients && <div className="pgx-profile-state">Loading your patient profiles...</div>}
          {!loadingPatients && savedPatients.length === 0 && (
            <div className="pgx-profile-state" style={{ textAlign: "center", padding: "2rem" }}>
              <p>No saved patient profiles found for this account.</p>
              <button
                type="button"
                className="pgx-primary-btn"
                onClick={() => navigate("/register")}
                style={{ margin: "1rem auto 0 auto" }}
              >
                <PlusCircle size={16} /> Register New Patient in Demographics
              </button>
            </div>
          )}
          <div className="pgx-patient-list">
            {savedPatients.map((patient) => (
              <button
                type="button"
                className="pgx-profile-card"
                key={patient.id || patient.patientId || patient.name}
                onClick={() => {
                  selectPatient(patient);
                  setFlowStep("upload");
                }}
              >
                <User size={22} />
                <span>
                  <strong>{patient.name || patient.patientName || "Unnamed patient"}</strong>
                  <small>
                    {patient.age ? `${patient.age} years` : "Age not recorded"}
                    {patient.gender ? ` · ${patient.gender}` : ""}
                    {patient.patientId ? ` · MRN: ${patient.patientId}` : ""}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <div style={{ marginTop: "1.75rem", textAlign: "center" }}>
            <button
              type="button"
              onClick={() => navigate("/register")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.6rem 1.25rem",
                borderRadius: "8px",
                background: "#ECFDF5",
                color: "#059669",
                border: "1.5px solid #A7F3D0",
                fontWeight: 700,
                fontSize: "0.88rem",
                cursor: "pointer"
              }}
            >
              <PlusCircle size={16} /> ➕ Register New Patient Demographics
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pharmaco-scope pgx-page">
      <div className="pgx-upload-shell">
        <div className="pgx-upload-header">
          <div className="pgx-eyebrow">
            <Dna size={16} />
            <span>Gene-to-Drug Profile Analyzer</span>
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
            Add a 23andMe-style text export or a numeric/allele CSV. Pharmacogenomics-relevant variants are evaluated for medication response and safety.
          </p>
        </div>

        {effectivePatient && (
          <div style={{
            background: "#FFFFFF",
            border: "1.5px solid #CBD5E1",
            borderRadius: "10px",
            padding: "1rem 1.25rem",
            marginBottom: "1.25rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "1rem",
            boxShadow: "0 2px 6px rgba(0,0,0,0.03)"
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <div style={{ background: "#EDE9FE", color: "#5638B7", padding: "0.55rem", borderRadius: "8px" }}>
                <User size={22} />
              </div>
              <div>
                <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Selected Patient Profile
                </div>
                <div style={{ fontSize: "1.08rem", fontWeight: 800, color: "#0F172A" }}>
                  {effectivePatient.patientName} {effectivePatient.patientId ? `(MRN: ${effectivePatient.patientId})` : ""}
                </div>
                <div style={{ fontSize: "0.82rem", color: "#475569", marginTop: "2px" }}>
                  {effectivePatient.age ? `${effectivePatient.age} yrs` : ""} · {effectivePatient.gender}
                  {effectivePatient.dob ? ` · DOB: ${effectivePatient.dob}` : ""}
                  {effectivePatient.height ? ` · ${effectivePatient.height}cm` : ""}
                  {effectivePatient.weight ? ` · ${effectivePatient.weight}kg` : ""}
                  {effectivePatient.currentMedications ? ` · Meds: ${effectivePatient.currentMedications}` : ""}
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                type="button"
                onClick={() => setFlowStep("patients")}
                style={{
                  padding: "0.45rem 0.85rem",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  color: "#5638B7",
                  background: "#FFFFFF",
                  border: "1.5px solid #DDD6FE",
                  borderRadius: "6px",
                  cursor: "pointer"
                }}
              >
                Change Patient
              </button>
              <button
                type="button"
                onClick={() => navigate("/register")}
                style={{
                  padding: "0.45rem 0.85rem",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  color: "#059669",
                  background: "#ECFDF5",
                  border: "1.5px solid #A7F3D0",
                  borderRadius: "6px",
                  cursor: "pointer"
                }}
              >
                Patient Demographics
              </button>
            </div>
          </div>
        )}

        {isQuotaExceeded && (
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

        <div className="pgx-upload-step">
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
                <p className="pgx-dropzone-sub">Matching SNPs, calling diplotypes, evaluating CPIC guidelines</p>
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
