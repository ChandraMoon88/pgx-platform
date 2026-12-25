import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { UploadCloud, Loader2, AlertTriangle, RotateCcw, Dna, User, ChevronLeft, UserPlus } from "lucide-react";

import "./Pharmaco.css";
import { apiFetch, DEFAULT_UPLOAD_CONFIG, fetchUploadConfig, parseApiError } from "../api";
import { usePatient } from "../context/PatientContext";
import { useAuth } from "../context/AuthContext";
import ReportDashboard from "./components/ReportDashboard";
import UniversalPgxWorkflow from "./components/UniversalPgxWorkflow";

function isAcceptedFile(file, extensions = DEFAULT_UPLOAD_CONFIG.extensions) {
  const name = (file?.name || "").toLowerCase();
  return (extensions || DEFAULT_UPLOAD_CONFIG.extensions).some((ext) => name.endsWith(ext.toLowerCase()));
}

function PharmacoPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { patientInfo, savedPatients, selectPatient, loadingPatients } = usePatient();
  const { user, token, updateAnalysisCount, refreshQuota } = useAuth();
  const [status, setStatus] = useState("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [fileName, setFileName] = useState("");
  const [sourceFile, setSourceFile] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [savedReportId, setSavedReportId] = useState(null);
  const [loadedReportPatient, setLoadedReportPatient] = useState(null);
  const [inspectProposal, setInspectProposal] = useState(null);
  const [inspectingSchema, setInspectingSchema] = useState(false);
  const [confirmUploadConsent, setConfirmUploadConsent] = useState(false);
  const [dosageBuild] = useState("GRCh38");
  const [dosageCountedAllele, setDosageCountedAllele] = useState("alt");
  const [uploadConfig, setUploadConfig] = useState(DEFAULT_UPLOAD_CONFIG);
  const [quotaError, setQuotaError] = useState(null);

  const [flowStep, setFlowStep] = useState(() => {
    if (searchParams.get("reportId")) {
      return "universal";
    }
    if (searchParams.get("step") === "upload" && (patientInfo?.patientName || patientInfo?.name)) {
      return "universal";
    }
    return "choose";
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
    let active = true;
    fetchUploadConfig(token).then((cfg) => {
      if (active && cfg) setUploadConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const requestedReportId = searchParams.get("reportId");
  useEffect(() => {
    let active = true;
    if (!requestedReportId || !token || flowStep === "universal") return undefined;
    (async () => {
      setStatus("loading");
      setErrorMessage("");
      try {
        const res = await apiFetch(`/api/pgx/reports/${encodeURIComponent(requestedReportId)}`, {}, token);
        if (!res.ok) {
          const errInfo = await parseApiError(res, "Unable to load saved PGx report.");
          throw new Error(errInfo.message);
        }
        const data = await res.json();
        if (!active) return;
        const innerAnalysis = data?.report?.analysis || data?.report || null;
        if (!innerAnalysis) throw new Error("Saved report is missing analysis payload.");
        setAnalysis(innerAnalysis);
        setSavedReportId(data.id);
        setFileName(data?.source?.file_name || `${data.id}.pgx`);
        setLoadedReportPatient({
          patientName: data?.patient?.name || "Saved Patient",
          patientId: data?.patient?.mrn || data?.patient?.id || "",
          clinical_patient_id: data?.patient?.id || null,
        });
        setStatus("ready");
      } catch (err) {
        if (!active) return;
        setStatus("error");
        setErrorMessage(err.message || "Unable to load saved PGx report.");
      }
    })();
    return () => {
      active = false;
    };
  }, [requestedReportId, token, flowStep]);

  const effectivePatient = useMemo(() => {
    if (loadedReportPatient && savedReportId) return loadedReportPatient;
    if (!patientInfo) return null;
    return {
      id: patientInfo.id || patientInfo.patientId || "",
      patientName: patientInfo.patientName || patientInfo.name || "",
      patientId: patientInfo.patientId || patientInfo.mrn || patientInfo.id || "",
      clinical_patient_id: patientInfo.clinical_patient_id || null,
      consentStatus: patientInfo.consent_status || patientInfo.consentStatus || "Not recorded",
      consent_status: patientInfo.consent_status || patientInfo.consentStatus || "Not recorded",
      age: patientInfo.age ? String(patientInfo.age) : "",
      gender: patientInfo.gender || patientInfo.sex || "",
      dob: patientInfo.dob || "",
      height: patientInfo.height ? String(patientInfo.height) : "",
      weight: patientInfo.weight ? String(patientInfo.weight) : "",
      currentMedications: patientInfo.currentMedications || patientInfo.primaryDrug || "",
    };
  }, [patientInfo, loadedReportPatient, savedReportId]);

  const runAnalysis = useCallback(async (file, confirmedMappingOverride = null) => {
    if (!file) return;
    if (isQuotaExceeded) {
      setQuotaError({ count: analysisCount, limit: REPORT_LIMIT });
      setStatus("error");
      setErrorMessage(
        `ANALYSIS_QUOTA_REACHED (${analysisCount}/${REPORT_LIMIT}): Analysis limit reached, contact your administrator.`
      );
      return;
    }
    const allowedExts = uploadConfig?.extensions || DEFAULT_UPLOAD_CONFIG.extensions;
    if (!isAcceptedFile(file, allowedExts)) {
      const lowName = (file?.name || "").toLowerCase();
      setStatus("error");
      setErrorMessage(
        lowName.endsWith(".fastq") || lowName.endsWith(".fq")
          ? `"${file.name}" is an unaligned FASTQ file, which is not supported for clinical genotype calling. Upload one of: ${allowedExts.join(", ")} (max ${uploadConfig?.max_file_size_mb || 50} MB).`
          : `"${file.name}" is not a supported genotype export. Accepted formats: ${allowedExts.join(", ")} (max ${uploadConfig?.max_file_size_mb || 50} MB).`
      );
      return;
    }

    setFileName(file.name);
    setSourceFile(file);
    setStatus("loading");
    setErrorMessage("");
    if (!confirmedMappingOverride) setInspectProposal(null);

    try {
      const linkedClinicalId =
        effectivePatient?.clinical_patient_id ||
        (effectivePatient?.id && String(effectivePatient.id).startsWith("pt-") ? effectivePatient.id : null);

      if (linkedClinicalId && effectivePatient?.consentStatus !== "Granted") {
        if (!confirmUploadConsent) {
          throw new Error("Please confirm genetic data analysis consent below before uploading for this clinical patient.");
        }
        const cForm = new FormData();
        cForm.append("consent_version", "v1.0");
        cForm.append("reason", "Confirmed prior to PGx genomic analysis upload.");
        const cRes = await apiFetch(`/api/pgx/patients/${encodeURIComponent(linkedClinicalId)}/consent`, {
          method: "POST",
          body: cForm,
        }, token);
        if (!cRes.ok) {
          const cErr = await cRes.json().catch(() => ({}));
          throw new Error(cErr?.detail || "Unable to record patient consent.");
        }
      }

      const formData = new FormData();
      formData.append("file", file);
      if (user?.id) {
        formData.append("user_id", user.id);
      }
      if (linkedClinicalId) {
        formData.append("clinical_patient_id", linkedClinicalId);
      }
      if (effectivePatient?.currentMedications) {
        formData.append("current_medications", effectivePatient.currentMedications);
      }
      if (effectivePatient?.age) {
        formData.append("patient_age", effectivePatient.age);
      }
      if (effectivePatient?.height) {
        formData.append("patient_height", effectivePatient.height);
      }
      if (effectivePatient?.weight) {
        formData.append("patient_weight", effectivePatient.weight);
      }
      if (confirmedMappingOverride) {
        formData.append("confirmed_mapping", JSON.stringify(confirmedMappingOverride));
      }
      formData.append("dosage_build", dosageBuild);
      formData.append("dosage_counted_allele", dosageCountedAllele);

      const response = await apiFetch("/api/pgx/analyze", {
        method: "POST",
        body: formData,
      }, token);

      if (!response.ok) {
        const errInfo = await parseApiError(response, `Analysis failed (HTTP ${response.status}).`);
        if (response.status === 429 || errInfo.code === "ANALYSIS_QUOTA_REACHED") {
          setQuotaError({ count: analysisCount, limit: REPORT_LIMIT });
        }
        let detail = errInfo.message;
        if (errInfo.data?.parse_report) {
          const pr = errInfo.data.parse_report;
          detail = `${detail} [ParseReport: rows_read=${pr.rows_read ?? 0}, rows_parsed=${pr.rows_parsed ?? 0}, malformed_rows=${pr.malformed_rows ?? 0}, matched_panel_ids=${pr.matched_panel_ids ?? 0}, delimiter=${pr.detected_delimiter || "?"}, encoding=${pr.detected_encoding || "?"}]`;
        }
        throw new Error(detail);
      }

      const data = await response.json();
      if (data.analysis_count != null && updateAnalysisCount) {
        updateAnalysisCount(data.analysis_count);
      }
      setAnalysis(data);
      setSavedReportId(null);
      setInspectProposal(null);
      setSourceFile(file);
      setStatus("ready");
    } catch (err) {
      setStatus("error");
      setErrorMessage(err.message || "Something went wrong while analyzing this file.");
    }
  }, [effectivePatient, isQuotaExceeded, analysisCount, token, user?.id, REPORT_LIMIT, updateAnalysisCount, dosageBuild, dosageCountedAllele, confirmUploadConsent, uploadConfig]);

  const handleInspectColumns = async () => {
    if (!sourceFile || !token) return;
    setInspectingSchema(true);
    try {
      const fd = new FormData();
      fd.append("file", sourceFile);
      const res = await apiFetch("/api/pgx/inspect-file", { method: "POST", body: fd }, token);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || "Schema inspection failed.");
      setInspectProposal(data);
    } catch (err) {
      setErrorMessage(err.message || "Unable to inspect file schema.");
    } finally {
      setInspectingSchema(false);
    }
  };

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
    setSourceFile(null);
    setAnalysis(null);
    setSavedReportId(null);
    setLoadedReportPatient(null);
    setInspectProposal(null);
    setFlowStep("choose");
    if (requestedReportId) {
      navigate("/pgx-report", { replace: true });
    }
  };

  if (status === "ready" && analysis && effectivePatient) {
    return (
      <div className="pharmaco-scope pgx-page">
        <ReportDashboard
          analysis={analysis}
          patientInfo={effectivePatient}
          fileName={fileName}
          sourceFile={sourceFile}
          initialSavedReportId={savedReportId}
          onReset={reset}
        />
      </div>
    );
  }

  if (flowStep === "universal") {
    return (
      <div className="pharmaco-scope pgx-page">
        <div style={{ maxWidth: "1180px", margin: "0 auto", padding: "0.75rem 1.25rem 0 1.25rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
          <div style={{ fontSize: "0.82rem", color: "#475569", fontWeight: 600 }}>
            {effectivePatient?.patientName ? `Active Patient Profile: ${effectivePatient.patientName}` : "Patient details optional"}
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button type="button" className="pgx-outline-btn" onClick={() => setFlowStep("choose")}>
              Select / Switch Saved Patient
            </button>
          </div>
        </div>
        <UniversalPgxWorkflow
          token={token}
          initialReportId={requestedReportId}
          initialPatient={effectivePatient}
        />
      </div>
    );
  }

  if (flowStep === "choose") {
    return (
      <div className="pharmaco-scope pgx-page">
        <div className="pgx-upload-shell pgx-patient-choice">
          <div className="pgx-upload-header">
            <div className="pgx-eyebrow"><Dna size={16} /><span>Gene-to-Drug Profile Analyzer</span></div>
            <h1>Select a patient profile</h1>
            <p>Choose an existing patient profile from your account or create a new patient profile.</p>
          </div>
          <div className="pgx-choice-grid">
            <button type="button" className="pgx-choice-card" onClick={() => setFlowStep("patients")}>
              <User size={28} />
              <strong>Use an existing patient</strong>
              <span>View and select from your saved patient profiles</span>
            </button>
            <button type="button" className="pgx-choice-card" onClick={() => navigate("/register?from=gene_to_drug")}>
              <UserPlus size={28} />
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
            <ChevronLeft size={16} /> Back to options
          </button>
          <div className="pgx-upload-header">
            <div className="pgx-eyebrow"><Dna size={16} /><span>Your patient profiles</span></div>
            <h1>Select an existing patient</h1>
            <p>Choose one saved patient profile from your account to run a genomic file analysis.</p>
          </div>
          {loadingPatients && <div className="pgx-profile-state">Loading your patient profiles...</div>}
          {!loadingPatients && savedPatients.length === 0 && (
            <div className="pgx-profile-state" style={{ textAlign: "center", padding: "2rem" }}>
              <p>No saved patient profiles found for this account.</p>
              <button
                type="button"
                className="pgx-primary-btn"
                onClick={() => navigate("/register?from=gene_to_drug")}
                style={{ margin: "1rem auto 0 auto" }}
              >
                <UserPlus size={16} /> Create New Patient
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
                  setFlowStep("universal");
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
            Accepted formats: <strong>{(uploadConfig?.extensions || DEFAULT_UPLOAD_CONFIG.extensions).join(", ")}</strong> (max {uploadConfig?.max_file_size_mb || 50} MB). Every variant row and metadata note is read fail-closed; untested loci are never inferred as normal.
          </p>
        </div>

        {effectivePatient && (
          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "#F8FAFC",
            border: "1px solid #E2E8F0",
            borderRadius: "8px",
            padding: "0.6rem 1rem",
            marginBottom: "1.25rem",
            fontSize: "0.86rem"
          }}>
            <div>
              <span style={{ color: "#64748B", fontWeight: 600 }}>Active Patient: </span>
              <strong style={{ color: "#0F172A" }}>{effectivePatient.patientName}</strong>
              {effectivePatient.patientId ? ` (${effectivePatient.patientId})` : ""}
              {effectivePatient.age ? ` · ${effectivePatient.age} yrs` : ""}
              {effectivePatient.gender ? ` · ${effectivePatient.gender}` : ""}
            </div>
            <button
              type="button"
              onClick={() => setFlowStep("choose")}
              style={{
                background: "none",
                border: "none",
                color: "#5638B7",
                fontSize: "0.82rem",
                fontWeight: 700,
                cursor: "pointer",
                textDecoration: "underline"
              }}
            >
              Change Patient
            </button>
          </div>
        )}

        {(isQuotaExceeded || quotaError) && (
          <div className="pgx-alert pgx-alert-error" role="alert" data-testid="quota-reached-banner" style={{ marginBottom: "1.25rem" }}>
            <AlertTriangle size={18} aria-hidden="true" />
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.25rem" }}>
                <span style={{ fontFamily: "monospace", fontSize: "0.74rem", fontWeight: 800, background: "#fee2e2", border: "1px solid #fca5a5", padding: "1px 6px", borderRadius: "4px" }}>
                  ANALYSIS_QUOTA_REACHED
                </span>
                <strong>
                  Analysis Quota Reached ({quotaError?.count ?? analysisCount}/{quotaError?.limit ?? REPORT_LIMIT})
                </strong>
              </div>
              <p style={{ margin: 0 }}>
                Analysis limit reached ({quotaError?.count ?? analysisCount}/{quotaError?.limit ?? REPORT_LIMIT}), contact your administrator to reset or increase your analysis quota.
              </p>
            </div>
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: "0.75rem",
            marginBottom: "1rem",
            padding: "0.8rem 1rem",
            background: "#F8FAFC",
            border: "1px solid #E2E8F0",
            borderRadius: "8px",
          }}
        >
          <div>
            <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#475569", marginBottom: "0.3rem" }}>
              Genome Build (Fixed)
            </div>
            <div
              style={{
                padding: "0.45rem 0.6rem",
                borderRadius: "6px",
                border: "1px solid #CBD5E1",
                fontSize: "0.84rem",
                fontWeight: 600,
                background: "#F1F5F9",
                color: "#0F172A",
              }}
            >
              GRCh38 / hg38
            </div>
          </div>
          <div>
            <label htmlFor="pgx-dosage-counted" style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, color: "#475569", marginBottom: "0.3rem" }}>
              Optional Counted Allele (for Numeric Dosage 0/1/2)
            </label>
            <select
              id="pgx-dosage-counted"
              value={dosageCountedAllele}
              onChange={(e) => setDosageCountedAllele(e.target.value)}
              disabled={status === "loading"}
              style={{ width: "100%", padding: "0.45rem 0.6rem", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "0.84rem", background: "#fff" }}
            >
              <option value="alt">ALT allele (default)</option>
              <option value="effect">Guideline Effect Allele (variant allele)</option>
              <option value="ref">REF allele</option>
            </select>
          </div>
        </div>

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
              accept={uploadConfig?.accept || DEFAULT_UPLOAD_CONFIG.accept}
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
                <p className="pgx-dropzone-title" style={{ color: "#dc2626" }}>ANALYSIS_QUOTA_REACHED ({analysisCount}/{REPORT_LIMIT})</p>
                <p className="pgx-dropzone-sub">Analysis limit reached, contact your administrator</p>
              </>
            ) : (
              <>
                <UploadCloud size={40} />
                <p className="pgx-dropzone-title">Drop your genotype file here</p>
                <p className="pgx-dropzone-sub">
                  or click to browse — {(uploadConfig?.extensions || DEFAULT_UPLOAD_CONFIG.extensions).join(", ")} (max {uploadConfig?.max_file_size_mb || 50} MB; unaligned FASTQ unsupported)
                </p>
              </>
            )}
          </div>
        </div>

        {effectivePatient?.clinical_patient_id && effectivePatient?.consentStatus !== "Granted" && (
          <div style={{ marginBottom: "1rem", padding: "0.75rem 1rem", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: "8px", fontSize: "0.84rem", color: "#92400E" }}>
            <label style={{ display: "flex", alignItems: "flex-start", gap: "0.55rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={confirmUploadConsent}
                onChange={(e) => setConfirmUploadConsent(e.target.checked)}
                style={{ marginTop: "0.2rem" }}
              />
              <span>
                <strong>Genetic Consent Confirmation Required:</strong> I confirm patient consent (`pgx_analysis`) to analyze and link this DNA upload to clinical patient <strong>{effectivePatient.patientName}</strong>.
              </span>
            </label>
          </div>
        )}

        {status === "error" && (
          <div className="pgx-alert pgx-alert-error">
            <AlertTriangle size={18} />
            <div>
              <strong>Couldn't analyze this file.</strong>
              <p>{errorMessage}</p>
              {sourceFile && (
                <div style={{ marginTop: "0.55rem", display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="pgx-outline-btn"
                    onClick={handleInspectColumns}
                    disabled={inspectingSchema}
                  >
                    {inspectingSchema ? "Inspecting Headers..." : "Inspect & Map Columns (AI)"}
                  </button>
                </div>
              )}
              {inspectProposal?.preflight_qc && (
                <div
                  data-testid="preflight-qc-summary"
                  style={{
                    marginTop: "0.75rem",
                    padding: "0.85rem",
                    background: "var(--surface-card, #FFFFFF)",
                    border: "1px solid var(--border-subtle, #CBD5E1)",
                    borderRadius: "10px",
                    color: "var(--text-primary, #0F172A)",
                    fontSize: "0.8rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.45rem",
                  }}
                >
                  <div style={{ fontWeight: 800 }}>Pre-Flight Quality Check Summary</div>
                  <div>
                    <strong>Format:</strong> {inspectProposal.preflight_qc.file_format} ·{" "}
                    <strong>Encoding:</strong>{" "}
                    {inspectProposal.preflight_qc.encoding_verified
                      ? "Verified nucleotide"
                      : "Unverified / user-declared numeric dosage"}
                  </div>
                  <div>
                    <strong>Panel SNV Coverage:</strong>{" "}
                    {inspectProposal.preflight_qc.panel_coverage?.called_snvs ?? 0} /{" "}
                    {inspectProposal.preflight_qc.panel_coverage?.total_panel_snvs ?? 0} (
                    {inspectProposal.preflight_qc.panel_coverage?.coverage_pct ?? 0}%)
                  </div>
                  <div>
                    <strong>Expected to Resolve:</strong>{" "}
                    {(inspectProposal.preflight_qc.genes_expected?.resolved || []).join(", ") || "None"}
                  </div>
                  <div>
                    <strong>Unresolved / Needs More Data:</strong>{" "}
                    {(inspectProposal.preflight_qc.genes_expected?.indeterminate || []).join(", ") || "None"}
                  </div>
                  <div>
                    <strong>Not Assayed (External Lab Supported):</strong>{" "}
                    {(inspectProposal.preflight_qc.genes_expected?.not_assayed || []).join(", ") || "None"}
                  </div>
                </div>
              )}
              {inspectProposal?.proposed_mapping && (
                <div style={{ marginTop: "0.65rem", padding: "0.65rem", background: "var(--surface-card, #FFFFFF)", border: "1px solid var(--border-subtle, #CBD5E1)", borderRadius: "6px", color: "var(--text-primary, #0F172A)", fontSize: "0.8rem" }}>
                  <div><strong>Proposed Mapping ({inspectProposal.file_format || "detected"}):</strong> {JSON.stringify(inspectProposal.proposed_mapping)}</div>
                  <button
                    type="button"
                    className="pgx-primary-btn"
                    style={{ marginTop: "0.5rem", padding: "0.35rem 0.85rem", fontSize: "0.8rem" }}
                    onClick={() => runAnalysis(sourceFile, { ...inspectProposal.proposed_mapping, request_id: inspectProposal.request_id })}
                  >
                    Confirm Mapping &amp; Re-Analyze
                  </button>
                </div>
              )}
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
