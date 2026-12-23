import React, { useEffect, useState } from "react";
import { AlertTriangle, UploadCloud, Loader2, Info } from "lucide-react";
import { apiFetch, DEFAULT_UPLOAD_CONFIG, fetchServerReportPdf, fetchUploadConfig, parseApiError } from "../../api";
import { useAuth } from "../../context/AuthContext";
import CanonicalPgxReportViewer from "./CanonicalPgxReportViewer";

export default function UniversalPgxWorkflow({
  token = "",
  initialReportId = null,
  initialPatient = null,
}) {
  const { user } = useAuth() || {};
  const [step, setStep] = useState(initialReportId ? "report" : "upload");
  const [uploadConfig, setUploadConfig] = useState(DEFAULT_UPLOAD_CONFIG);
  const [quotaBanner, setQuotaBanner] = useState(null);
  const [capabilities, setCapabilities] = useState({
    ai_fallback_enabled: false,
    clinpgx_content_enabled: true,
    report_rule_mode: "approved_only",
    ai_disclosure_summary: "",
    clinpgx_disabled_notice: null,
    active_release: null,
  });

  const [primaryFile, setPrimaryFile] = useState(null);

  const [needsBuildOrStrand, setNeedsBuildOrStrand] = useState(false);
  const [genomeBuild, setGenomeBuild] = useState("");
  const [strand, setStrand] = useState("");
  const [availableSamples, setAvailableSamples] = useState([]);
  const [selectedSample, setSelectedSample] = useState("");
  const [dosageCountedAllele, setDosageCountedAllele] = useState("alt");
  const [needsEncodingDeclaration, setNeedsEncodingDeclaration] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [errorDetails, setErrorDetails] = useState(null);

  const [mappingState, setMappingState] = useState(null);
  const [columnRoles, setColumnRoles] = useState({});
  const [confirmedMappingRequestId, setConfirmedMappingRequestId] = useState("");

  const [reportState, setReportState] = useState({
    reportId: initialReportId || null,
    meta: null,
    payload: null,
  });
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [capRes, cfg] = await Promise.all([
          apiFetch("/api/pgx/org-capabilities", {}, token),
          fetchUploadConfig(token),
        ]);
        if (active && cfg) setUploadConfig(cfg);
        if (!capRes || !capRes.ok) return;
        const data = await capRes.json();
        if (active && data) setCapabilities(data);
      } catch {
        // Non-fatal; safest defaults remain active
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!initialReportId) return undefined;
    let active = true;
    (async () => {
      setLoading(true);
      setErrorBanner("");
      try {
        const res = await apiFetch(`/api/reports/${encodeURIComponent(initialReportId)}`, {}, token);
        if (!res.ok) {
          const errInfo = await parseApiError(res, "Unable to load saved clinical report.");
          throw new Error(errInfo.message);
        }
        const data = await res.json();
        if (!active) return;
        const inner = data.payload?.executive_metrics ? data.payload : null;
        if (!inner) {
          throw new Error("Loaded report uses legacy format rather than canonical PGx engine payload.");
        }
        setReportState({
          reportId: data.id,
          meta: data,
          payload: inner,
        });
        setStep("report");
      } catch (err) {
        if (active) setErrorBanner(err.message || "Unable to load saved report.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialReportId, token]);

  // Active saved patient (selected on the Pharmaco page): link it to the
  // generated report and send its demographics/medications so the report
  // patient block is populated instead of "Not provided".
  const linkedClinicalPatientId =
    initialPatient?.clinical_patient_id ||
    (initialPatient?.id && String(initialPatient.id).startsWith("pt-") ? initialPatient.id : null);

  const buildFormData = (mappingReqIdOverride = "") => {
    const fd = new FormData();
    if (primaryFile) fd.append("file", primaryFile);
    if (dosageCountedAllele) {
      fd.append("dosage_counted_allele", dosageCountedAllele);
    }
    if (genomeBuild) fd.append("genome_build", genomeBuild);
    if (strand) fd.append("strand", strand);
    if (selectedSample) fd.append("vcf_sample", selectedSample);
    if (linkedClinicalPatientId) fd.append("clinical_patient_id", linkedClinicalPatientId);
    if (initialPatient?.patientName) fd.append("patient_name", initialPatient.patientName);
    const _patientMrn = initialPatient?.patientId;
    if (_patientMrn && !String(_patientMrn).startsWith("pt-")) fd.append("patient_mrn", _patientMrn);
    if (initialPatient?.dob && /^\d{4}-\d{2}-\d{2}/.test(String(initialPatient.dob))) {
      fd.append("patient_dob", initialPatient.dob);
    }
    const _patientSex = String(initialPatient?.gender || "").trim();
    if (/^m/i.test(_patientSex)) fd.append("patient_sex", "Male");
    else if (/^f/i.test(_patientSex)) fd.append("patient_sex", "Female");
    if (initialPatient?.age && /^-?\d/.test(String(initialPatient.age).trim())) {
      fd.append("patient_age", String(initialPatient.age).trim());
      fd.append("patient_age_unit", "years");
    }
    if (initialPatient?.currentMedications) fd.append("medications", initialPatient.currentMedications);
    const reqId = mappingReqIdOverride || confirmedMappingRequestId;
    if (reqId) fd.append("mapping_request_id", reqId);
    return fd;
  };

  const applyUploadErrorState = (statusCode, errInfo) => {
    setErrorDetails(errInfo);
    const errCode = errInfo?.code || errInfo?.errorCode || errInfo?.data?.error_code || "";
    const rawMsg = String(errInfo?.rawMessage || errInfo?.message || "");
    if (statusCode === 429 || errCode === "ANALYSIS_QUOTA_REACHED") {
      setQuotaBanner({
        count: user?.analysis_count ?? user?.analysis_limit ?? 5,
        limit: user?.analysis_limit ?? 5,
        message: errInfo?.rawMessage || "Analysis limit reached, contact your administrator.",
      });
    }
    if (
      errCode === "BUILD_AMBIGUOUS" ||
      errInfo?.data?.needs_build_or_strand ||
      /genome build is not declared|genome_build must be declared/i.test(rawMsg)
    ) {
      setNeedsBuildOrStrand(true);
    }
    if (errCode === "ENCODING_UNKNOWN" || errInfo?.data?.needs_encoding_declaration) {
      setNeedsEncodingDeclaration(true);
    }
    if (errCode === "MULTI_SAMPLE_REQUIRED" && Array.isArray(errInfo?.data?.samples)) {
      setAvailableSamples(errInfo.data.samples);
    }
  };

  const handlePreviewCoverage = async (e, mappingReqIdOverride = "") => {
    if (e?.preventDefault) e.preventDefault();
    if (!primaryFile) {
      setErrorBanner("Please select a genotype file to analyze.");
      return;
    }
    if (needsBuildOrStrand && !genomeBuild) {
      setErrorBanner("Please select GRCh37 (hg19) or GRCh38 (hg38) under Genome Build before submitting.");
      return;
    }
    setLoading(true);
    setErrorBanner("");
    setErrorDetails(null);
    setQuotaBanner(null);
    try {
      const fd = buildFormData(mappingReqIdOverride);
      const res = await apiFetch("/api/pgx/universal/preview", { method: "POST", body: fd }, token);
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Unable to parse genotype file.");
        applyUploadErrorState(res.status, errInfo);
        throw new Error(errInfo.message);
      }
      const data = await res.json();
      if (data.status === "mapping_required") {
        setMappingState(data);
        setColumnRoles(data.proposed_columns || {});
        setStep("mapping");
      } else {
        await handleGenerateReport(mappingReqIdOverride);
      }
    } catch (err) {
      setErrorBanner(err.message || "Preview failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmMapping = async () => {
    if (!mappingState?.request_id) return;
    setLoading(true);
    setErrorBanner("");
    try {
      const res = await apiFetch(
        "/api/pgx/universal/confirm-mapping",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            request_id: mappingState.request_id,
            column_roles: columnRoles,
          }),
        },
        token
      );
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Invalid column mapping.");
        throw new Error(errInfo.message);
      }
      setConfirmedMappingRequestId(mappingState.request_id);
      await handlePreviewCoverage(null, mappingState.request_id);
    } catch (err) {
      setErrorBanner(err.message || "Unable to confirm column mapping.");
      setLoading(false);
    }
  };

  const handleGenerateReport = async (mappingReqIdOverride = "") => {
    if (!primaryFile) return;
    setLoading(true);
    setErrorBanner("");
    setErrorDetails(null);
    try {
      const fd = buildFormData(mappingReqIdOverride);

      const res = await apiFetch("/api/pgx/universal/generate-report", { method: "POST", body: fd }, token);
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Failed to generate clinical PGx report.");
        applyUploadErrorState(res.status, errInfo);
        throw new Error(errInfo.message);
      }
      const data = await res.json();
      setReportState({
        reportId: data.report_id,
        meta: {
          id: data.report_id,
          status: data.status || "Draft",
          created_at: new Date().toISOString(),
          title: `Clinical PGx Report (${data.payload?.release?.release_code || ""})`,
        },
        payload: data.payload,
      });
      setStep("report");
    } catch (err) {
      setErrorBanner(err.message || "Report generation failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!reportState.reportId) return;
    setDownloadingPdf(true);
    setErrorBanner("");
    try {
      const blob = await fetchServerReportPdf(reportState.reportId, token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${reportState.reportId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorBanner(err.message || "Failed to download PDF.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const resetWorkflow = () => {
    setPrimaryFile(null);
    setNeedsBuildOrStrand(false);
    setGenomeBuild("");
    setStrand("");
    setAvailableSamples([]);
    setSelectedSample("");
    setNeedsEncodingDeclaration(false);
    setMappingState(null);
    setConfirmedMappingRequestId("");
    setReportState({ reportId: null, meta: null, payload: null });
    setErrorBanner("");
    setErrorDetails(null);
    setQuotaBanner(null);
    setStep("upload");
  };

  const isUserAtQuota =
    user && user.role !== "admin" && typeof user.analysis_limit === "number" && (user.analysis_count || 0) >= user.analysis_limit;
  const activeQuota = quotaBanner || (isUserAtQuota ? { count: user.analysis_count || 0, limit: user.analysis_limit } : null);

  return (
    <div style={{ padding: "1.25rem", maxWidth: "1180px", margin: "0 auto" }} data-testid="universal-pgx-workflow">
      {capabilities.clinpgx_disabled_notice ? (
        <div role="note" data-testid="clinpgx-disabled-notice" style={{ background: "#FFFBEB", border: "1px solid #F59E0B", borderRadius: "8px", padding: "0.7rem 1rem", marginBottom: "1rem", fontSize: "0.85rem", color: "#78350F" }}>
          <Info size={16} aria-hidden="true" style={{ marginRight: "6px", verticalAlign: "text-bottom" }} />
          {capabilities.clinpgx_disabled_notice}
        </div>
      ) : null}

      {activeQuota && (
        <div role="alert" data-testid="quota-reached-banner" style={{ background: "#FEF2F2", border: "1.5px solid #DC2626", borderRadius: "8px", padding: "0.85rem 1rem", marginBottom: "1rem", color: "#991B1B", fontSize: "0.86rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", fontWeight: 800 }}>
            <AlertTriangle size={16} aria-hidden="true" />
            <span style={{ fontFamily: "monospace", background: "#FEE2E2", border: "1px solid #FCA5A5", padding: "1px 6px", borderRadius: "4px" }}>
              ANALYSIS_QUOTA_REACHED
            </span>
            <span>Analysis quota reached: {activeQuota.count}/{activeQuota.limit}</span>
          </div>
          <div style={{ marginTop: "0.25rem" }}>
            Analysis limit reached ({activeQuota.count}/{activeQuota.limit}), contact your administrator to reset or increase your analysis quota.
          </div>
        </div>
      )}

      {errorBanner ? (
        <div role="alert" data-testid="workflow-error-banner" style={{ background: "#FEE2E2", border: "1.5px solid #DC2626", borderRadius: "8px", padding: "0.85rem 1rem", marginBottom: "1rem", color: "#991B1B", fontSize: "0.85rem", fontWeight: 600 }}>
          <AlertTriangle size={16} aria-hidden="true" style={{ marginRight: "6px", verticalAlign: "text-bottom" }} />
          {errorDetails?.code ? (
            <span style={{ fontFamily: "monospace", background: "#FFFFFF", border: "1px solid #FCA5A5", padding: "1px 5px", borderRadius: "4px", marginRight: "6px" }}>
              {errorDetails.code}
            </span>
          ) : null}
          <span>{errorBanner}</span>
          {errorDetails?.action ? (
            <div style={{ marginTop: "0.25rem", fontWeight: 500, color: "#7F1D1D" }}>
              Next step: {errorDetails.action}
            </div>
          ) : null}
        </div>
      ) : null}

      {step === "upload" && (
        <form onSubmit={(e) => handlePreviewCoverage(e)} style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "10px", padding: "1.35rem" }}>
          <h1 style={{ margin: "0 0 0.35rem 0", fontSize: "1.3rem", fontWeight: 900 }}>
            Upload Pharmacogenomics Genotype File
          </h1>
          <p style={{ margin: "0 0 1rem 0", fontSize: "0.85rem", color: "#475569" }}>
            Accepted formats: <strong>{(uploadConfig?.extensions || DEFAULT_UPLOAD_CONFIG.extensions).join(", ")}</strong> (max {uploadConfig?.max_file_size_mb || 50} MB). Supports 23andMe/AncestryDNA, Illumina Final Report / Plus-Minus, VCF / VCF.GZ, PLINK, CSV / TSV / XLSX / JSON. Unrecognized delimited files open a human-confirmed column mapping step.
          </p>

          <div>
            <label htmlFor="pgx-primary-file" style={{ display: "block", fontSize: "0.84rem", fontWeight: 700, marginBottom: "0.3rem" }}>
              Genotype File (Required)
            </label>
            <input
              id="pgx-primary-file"
              type="file"
              accept={uploadConfig?.accept || DEFAULT_UPLOAD_CONFIG.accept}
              onChange={(e) => {
                setPrimaryFile(e.target.files?.[0] || null);
                setNeedsBuildOrStrand(false);
                setGenomeBuild("");
                setStrand("");
                setErrorBanner("");
                setErrorDetails(null);
                setConfirmedMappingRequestId("");
              }}
            />
          </div>

          {needsEncodingDeclaration && (
            <fieldset data-testid="numeric-encoding-fieldset" style={{ border: "1.5px solid #D97706", background: "#FFFBEB", borderRadius: "8px", padding: "0.85rem 1rem", marginTop: "0.9rem" }}>
              <legend style={{ fontWeight: 800, color: "#92400E", fontSize: "0.86rem" }}>Numeric Dosage Encoding Declaration</legend>
              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", fontSize: "0.82rem" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                  <input
                    type="radio"
                    name="dosage_counted_allele"
                    value="alt"
                    checked={dosageCountedAllele === "alt"}
                    onChange={() => setDosageCountedAllele("alt")}
                  />
                  Alternate allele dosage
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                  <input
                    type="radio"
                    name="dosage_counted_allele"
                    value="ref"
                    checked={dosageCountedAllele === "ref"}
                    onChange={() => setDosageCountedAllele("ref")}
                  />
                  Reference allele dosage
                </label>
              </div>
            </fieldset>
          )}

          {needsBuildOrStrand && (
            <fieldset data-testid="build-strand-fieldset" style={{ border: "1.5px solid #1A73E8", background: "#E8F0FE", borderRadius: "10px", padding: "0.95rem 1.1rem", marginTop: "0.95rem", marginBottom: "1rem" }}>
              <legend style={{ fontWeight: 800, color: "#1557B0", fontSize: "0.86rem", padding: "0 6px" }}>Genome Build &amp; Strand Specification</legend>
              <p style={{ margin: "0 0 0.7rem 0", fontSize: "0.8rem", color: "#1E3A8A", lineHeight: 1.45 }}>
                Your file does not declare whether coordinates use <strong>GRCh37 (hg19)</strong> or <strong>GRCh38 (hg38)</strong>. Select the genome build below and click <strong>Inspect File &amp; Evaluate Coverage</strong> again (your file stays selected).
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.75rem" }}>
                <div>
                  <label htmlFor="pgx-genome-build" style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#0F172A", marginBottom: "0.25rem" }}>Genome Build (Required)</label>
                  <select
                    id="pgx-genome-build"
                    value={genomeBuild}
                    onChange={(e) => {
                      setGenomeBuild(e.target.value);
                      if (e.target.value) setErrorBanner("");
                    }}
                    style={{ width: "100%", padding: "0.5rem 0.65rem", borderRadius: "8px", border: !genomeBuild ? "1.5px solid #1A73E8" : "1px solid #16A34A", background: "#FFFFFF", fontSize: "0.86rem", fontWeight: 600 }}
                  >
                    <option value="">-- Select Genome Build --</option>
                    <option value="GRCh37">GRCh37 / hg19</option>
                    <option value="GRCh38">GRCh38 / hg38</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="pgx-strand" style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#0F172A", marginBottom: "0.25rem" }}>Strand Convention</label>
                  <select id="pgx-strand" value={strand} onChange={(e) => setStrand(e.target.value)} style={{ width: "100%", padding: "0.5rem 0.65rem", borderRadius: "8px", border: "1px solid #CBD5E1", background: "#FFFFFF", fontSize: "0.86rem" }}>
                    <option value="">Format default / unstated</option>
                    <option value="forward">Forward (+) strand</option>
                  </select>
                </div>
              </div>
            </fieldset>
          )}

          {availableSamples.length > 1 && (
            <div style={{ marginBottom: "1rem" }}>
              <label htmlFor="pgx-vcf-sample" style={{ display: "block", fontSize: "0.84rem", fontWeight: 700, marginBottom: "0.25rem" }}>
                Select Sample Column
              </label>
              <select id="pgx-vcf-sample" value={selectedSample} onChange={(e) => setSelectedSample(e.target.value)} style={{ padding: "0.45rem", borderRadius: "6px", border: "1px solid #CBD5E1" }}>
                <option value="">-- Choose sample --</option>
                {availableSamples.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !primaryFile}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.5rem",
              background: !primaryFile || loading ? "#94A3B8" : "#0F766E",
              color: "#FFFFFF",
              border: "none",
              borderRadius: "8px",
              padding: "0.65rem 1.25rem",
              fontWeight: 700,
              cursor: !primaryFile || loading ? "not-allowed" : "pointer",
            }}
          >
            {loading ? <Loader2 size={16} className="pgx-spin" aria-hidden="true" /> : <UploadCloud size={16} aria-hidden="true" />}
            <span>{loading ? "Analyzing File..." : "Inspect File & Evaluate Coverage"}</span>
          </button>
        </form>
      )}

      {step === "mapping" && mappingState && (
        <section aria-label="Column Mapping Confirmation" data-testid="column-mapping-step" style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "10px", padding: "1.35rem" }}>
          <h2 style={{ margin: "0 0 0.35rem 0", fontSize: "1.2rem", fontWeight: 900 }}>
            Confirm Column Roles Before Parsing
          </h2>
          <p style={{ margin: "0 0 0.85rem 0", fontSize: "0.84rem", color: "#475569" }}>
            {mappingState.provider === "gemini"
              ? `Gemini AI (${mappingState.model_id}) proposed column roles strictly from structural shape tokens. Review and confirm below.`
              : "Assign the role for each uploaded column using the masked shape tokens below."}
          </p>

          <div style={{ overflowX: "auto", marginBottom: "1rem" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
              <thead>
                <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #CBD5E1" }}>
                  <th style={{ padding: "0.55rem", textAlign: "left" }}>Column Name</th>
                  <th style={{ padding: "0.55rem", textAlign: "left" }}>Masked Sample Shape Tokens</th>
                  <th style={{ padding: "0.55rem", textAlign: "left" }}>Assigned Role</th>
                </tr>
              </thead>
              <tbody>
                {(mappingState.headers || []).map((col, colIdx) => (
                  <tr key={col} style={{ borderBottom: "1px solid #E2E8F0" }}>
                    <td style={{ padding: "0.55rem", fontWeight: 700 }}>{col}</td>
                    <td style={{ padding: "0.55rem", fontFamily: "monospace", color: "#475569" }}>
                      {(mappingState.shape_rows || []).map((r) => r[colIdx]).join(" | ") || "N/A"}
                    </td>
                    <td style={{ padding: "0.55rem" }}>
                      <select
                        aria-label={`Role for column ${col}`}
                        value={columnRoles[col] || "ignore"}
                        onChange={(e) => setColumnRoles((prev) => ({ ...prev, [col]: e.target.value }))}
                        style={{ padding: "0.4rem", borderRadius: "6px", border: "1px solid #CBD5E1" }}
                      >
                        {(mappingState.allowed_roles || []).map((roleOpt) => (
                          <option key={roleOpt} value={roleOpt}>{roleOpt}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", gap: "0.65rem" }}>
            <button
              type="button"
              onClick={handleConfirmMapping}
              disabled={loading}
              style={{ background: "#0F766E", color: "#FFFFFF", border: "none", borderRadius: "8px", padding: "0.6rem 1.15rem", fontWeight: 700, cursor: "pointer" }}
            >
              {loading ? "Confirming..." : "Confirm Mapping & Preview Coverage"}
            </button>
            <button type="button" onClick={resetWorkflow} style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "0.6rem 1rem" }}>
              Cancel
            </button>
          </div>
        </section>
      )}

      {step === "report" && reportState.payload && (
        <CanonicalPgxReportViewer
          reportId={reportState.reportId}
          reportMeta={reportState.meta}
          reportPayload={reportState.payload}
          token={token}
          onDownloadPdf={handleDownloadPdf}
          downloadingPdf={downloadingPdf}
          onStartOver={resetWorkflow}
          onPayloadUpdated={(nextPayload, metaPatch) => {
            setReportState((prev) => ({
              ...prev,
              payload: nextPayload || prev.payload,
              meta: metaPatch ? { ...(prev.meta || {}), ...metaPatch } : prev.meta,
            }));
          }}
        />
      )}
    </div>
  );
}