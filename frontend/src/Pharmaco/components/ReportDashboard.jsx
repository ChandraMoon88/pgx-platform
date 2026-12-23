import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileDown,
  RotateCcw,
  AlertTriangle,
  Dna,
  Pill,
  Building2,
  X,
  ChevronDown,
} from "lucide-react";

import { useAuth } from "../../context/AuthContext";
import { useMedications } from "../../context/MedicationContext";
import { useToast } from "../../context/ToastContext";
import RecommendationTable from "./RecommendationTable";
import TranslationalReportView from "./TranslationalReportView";
import UnifiedFrontMatter from "./UnifiedFrontMatter";
import {
  SharedGeneResultsTable,
  SharedInputAndAssumptionsBlock,
  SharedSummariesAndNotices,
  SharedTechnicalAppendix,
  SharedWhatWouldCompleteBlock,
} from "./SharedReportBlocks";
import { deriveClinicalReportData } from "./reportDataHelpers";
import { REPORT_FORMAT_OPTIONS, buildTranslationalReportModel } from "./translationalReportData";
import { exportReportToWord } from "./ExportWord";
import { exportReportToPDF } from "./ExportPDF";
import { apiFetch, fetchServerReportPdf } from "../../api";
import {
  RECOMMENDATION_KEY_ITEMS,
  getAccurateSeverityForKeyRow,
  getRecommendationDetails,
  getSection102ReasonText,
  isActionableRecommendation,
  isRecommendedKeyRow,
  isVerifiedStandardRecommendation,
  sortRowsByClinicalSeverity,
} from "./reportContent";

function mapPhenotypeToGaugeZone(row) {
  if (!row || !row.dataAvailable || row.coverageStatus !== "complete" || row.tier == null) {
    return null;
  }
  const low = String(row.phenotype || "").toLowerCase();
  if (low.includes("poor") || row.tier === 0) return "PM";
  if (low.includes("intermediate") || low.includes("decreased") || low.includes("slow") || row.tier === 1) return "IM";
  if (low.includes("ultrarapid") || low.includes("ultra") || row.tier === 4) return "UM";
  if (low.includes("rapid") || low.includes("increased") || row.tier === 3) return "RM";
  if (low.includes("normal") || low.includes("extensive") || low.includes("express") || row.tier === 2) return "NM";
  return null;
}

function buildLiveGuidanceMatrix(fullRows = [], specialtyCatalog = []) {
  const bySpec = new Map();
  const databaseSpecialties = specialtyCatalog
    .map((specialty) => (typeof specialty === "string" ? specialty : specialty?.name))
    .filter(Boolean);
  Array.from(new Set(databaseSpecialties)).forEach((s) =>
    bySpec.set(s, { testedNormal: [], caution: [], alternatives: [] })
  );
  sortRowsByClinicalSeverity(fullRows.filter(isRecommendedKeyRow)).forEach((r) => {
    const spec = r.specialty || "General Pharmacogenomics";
    if (!bySpec.has(spec)) {
      bySpec.set(spec, { testedNormal: [], caution: [], alternatives: [] });
    }
    const bucket = bySpec.get(spec);
    const sev = getAccurateSeverityForKeyRow(r);
    if (sev === "Major") {
      bucket.alternatives.push(r.medicine);
    } else if (sev === "Moderate") {
      bucket.caution.push(r.medicine);
    } else if (isVerifiedStandardRecommendation(r)) {
      bucket.testedNormal.push(r.medicine);
    }
  });

  const formatList = (arr, emptyText) => {
    if (!arr.length) return emptyText;
    return arr.length <= 5 ? arr.join(", ") : `${arr.slice(0, 5).join(", ")} (+${arr.length - 5} more)`;
  };

  return Array.from(bySpec.entries()).map(([specialty, b]) => {
    const assessed = b.alternatives.length + b.caution.length + b.testedNormal.length;
    if (assessed === 0) {
      return {
        specialty,
        alternatives: "Incomplete result (no valid genotype)",
        caution: "Incomplete result (no valid genotype)",
        standard: "Incomplete result (no valid genotype)",
      };
    }
    return {
      specialty,
      alternatives: formatList(b.alternatives, "None flagged"),
      caution: formatList(b.caution, "None"),
      standard: formatList(b.testedNormal, "None confirmed"),
    };
  });
}

function RecommendationKeyBar() {
  return (
    <div
      style={{
        background: "#F8FAFC",
        border: "1.5px solid #CBD5E1",
        borderRadius: "8px",
        padding: "0.75rem 1rem",
        fontSize: "0.78rem",
        fontWeight: 800,
        marginBottom: "1.75rem",
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.55rem" }}>
        <span style={{ color: "#0F172A", fontWeight: 800, marginRight: "0.25rem" }}>RECOMMENDATION KEY (ASSESSED CLINICAL ROWS ONLY):</span>
        {RECOMMENDATION_KEY_ITEMS.map((item) => (
          <span
            key={item.key}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.3rem",
              padding: "0.22rem 0.6rem",
              borderRadius: "6px",
              background: item.bgColor,
              color: item.textColor,
              border: `1.5px solid ${item.borderColor}`,
            }}
          >
            {item.label} {item.symbol}
          </span>
        ))}
      </div>
    </div>
  );
}

function ReportDashboard({ analysis, patientInfo, fileName, sourceFile = null, initialSavedReportId = null, onReset }) {
  const { chronic, current, bulkAddCurrent } = useMedications();
  const { user, token, updateProfile } = useAuth();
  const toast = useToast();
  const autoFilledRef = useRef(false);
  const [savedReportId, setSavedReportId] = useState(initialSavedReportId || analysis?.saved_report_id || analysis?.report_id || null);
  const [savingReport, setSavingReport] = useState(false);

  const clinicianRawName = user?.name || "";
  const clinicianName = /^system(\s+administrator)?$/i.test(clinicianRawName.trim())
    ? ""
    : clinicianRawName.trim();
  const userCenter = user?.clinical_center || "";
  const userLogo = user?.clinical_center_logo || "";

  const [customCenterName, setCustomCenterName] = useState(() => {
    return userCenter || localStorage.getItem(`pgx_custom_center_${user?.id || "guest"}`) || "";
  });
  const [customCenterLogo, setCustomCenterLogo] = useState(() => {
    return userLogo || localStorage.getItem(`pgx_custom_logo_${user?.id || "guest"}`) || "/tectum-logo.png";
  });

  const [showBrandingModal, setShowBrandingModal] = useState(() => {
    const alreadyPrompted = sessionStorage.getItem(`pgx_branding_prompted_${user?.id || "guest"}`);
    return !userCenter && !localStorage.getItem(`pgx_custom_center_${user?.id || "guest"}`) && !alreadyPrompted;
  });

  const [inputCenterName, setInputCenterName] = useState(customCenterName);
  const [inputCenterLogo, setInputCenterLogo] = useState(customCenterLogo);
  const [rememberPreference, setRememberPreference] = useState(true);

  const handleApplyBranding = async (e) => {
    if (e) e.preventDefault();
    const trimmed = inputCenterName.trim();
    setCustomCenterName(trimmed);
    const logoToUse = inputCenterLogo.trim() || "/tectum-logo.png";
    setCustomCenterLogo(logoToUse);

    if (rememberPreference) {
      if (trimmed) {
        localStorage.setItem(`pgx_custom_center_${user?.id || "guest"}`, trimmed);
        localStorage.setItem(`pgx_custom_logo_${user?.id || "guest"}`, logoToUse);
      } else {
        localStorage.removeItem(`pgx_custom_center_${user?.id || "guest"}`);
        localStorage.removeItem(`pgx_custom_logo_${user?.id || "guest"}`);
      }
      if (token && updateProfile) {
        try {
          await updateProfile({
            clinical_center: trimmed,
            clinical_center_logo: logoToUse === "/tectum-logo.png" ? "" : logoToUse,
          });
        } catch (err) {
          void err;
        }
      }
    }
    sessionStorage.setItem(`pgx_branding_prompted_${user?.id || "guest"}`, "true");
    setShowBrandingModal(false);
  };

  const handleSaveReportToDb = async () => {
    const clinicalId =
      patientInfo?.clinical_patient_id ||
      (patientInfo?.id && String(patientInfo.id).startsWith("pt-") ? patientInfo.id : null);
    if (!clinicalId) {
      toast.error("Please select or register a clinical patient profile before archiving to PostgreSQL.");
      return;
    }
    if (!sourceFile) {
      toast.error("Original DNA source file is required to archive an encrypted report.");
      return;
    }
    if (!window.confirm(`Confirm that ${fileName} belongs to patient ${patientInfo?.patientName || clinicalId} and archive it encrypted in PostgreSQL?`)) {
      return;
    }
    setSavingReport(true);
    try {
      if (patientInfo?.consentStatus !== "Granted" && patientInfo?.consent_status !== "Granted") {
        const cForm = new FormData();
        cForm.append("consent_version", "v1.0");
        cForm.append("reason", "Confirmed prior to archiving PGx report.");
        await apiFetch(`/api/pgx/patients/${encodeURIComponent(clinicalId)}/consent`, { method: "POST", body: cForm }, token);
      }
      const fd = new FormData();
      fd.append("clinical_patient_id", clinicalId);
      fd.append("patient_identity_confirmed", "true");
      fd.append("analysis_payload", JSON.stringify(analysis));
      fd.append("source_file", sourceFile);
      const res = await apiFetch("/api/pgx/reports", { method: "POST", body: fd }, token);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.detail || `Failed to save report (HTTP ${res.status}).`);
      }
      setSavedReportId(body.id);
      toast.success(`Report archived in PostgreSQL (${body.id}).`);
    } catch (err) {
      toast.error(err?.message || "Unable to save PGx report to PostgreSQL.");
    } finally {
      setSavingReport(false);
    }
  };

  const handleSkipBranding = () => {
    setCustomCenterName("");
    setCustomCenterLogo("/tectum-logo.png");
    localStorage.removeItem(`pgx_custom_center_${user?.id || "guest"}`);
    localStorage.removeItem(`pgx_custom_logo_${user?.id || "guest"}`);
    sessionStorage.setItem(`pgx_branding_prompted_${user?.id || "guest"}`, "true");
    setShowBrandingModal(false);
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setInputCenterLogo(reader.result);
      reader.readAsDataURL(file);
    }
  };

  const hasCustomCenter = Boolean(customCenterName && customCenterName.trim());
  const centerInfo = useMemo(
    () => ({
      name: hasCustomCenter ? customCenterName.trim() : "",
      logo: customCenterLogo || "/tectum-logo.png",
      clinicianName,
      hasCustomCenter,
    }),
    [hasCustomCenter, customCenterName, customCenterLogo, clinicianName]
  );

  useEffect(() => {
    if (autoFilledRef.current) return;
    autoFilledRef.current = true;
    if (analysis?.current_medications?.length) {
      const added = bulkAddCurrent(analysis.current_medications, "pgx");
      if (added.length) {
        toast.success(`Added ${added.length} medication${added.length === 1 ? "" : "s"} from your PGx intake to your chart.`);
      }
    }
  }, [analysis, bulkAddCurrent, toast]);

  const [reportFormat, setReportFormat] = useState("comprehensive");
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showWordExportMenu, setShowWordExportMenu] = useState(false);

  const activeChartMeds = useMemo(() => [...chronic, ...current], [chronic, current]);
  const data = useMemo(() => deriveClinicalReportData(analysis, patientInfo, centerInfo, activeChartMeds), [analysis, patientInfo, centerInfo, activeChartMeds]);
  const guidanceMatrixRows = useMemo(
    () => buildLiveGuidanceMatrix(data.fullRows, data.specialtyCatalog),
    [data.fullRows, data.specialtyCatalog]
  );

  const actionableAlertRows = useMemo(
    () =>
      sortRowsByClinicalSeverity(
        data.fullRows.filter((r) => isRecommendedKeyRow(r) && isActionableRecommendation(r.recommendation))
      ),
    [data.fullRows]
  );

  const secActionable = actionableAlertRows.length > 0 ? 4 : null;
  const secGenes = actionableAlertRows.length > 0 ? 5 : 4;
  const secGauges = actionableAlertRows.length > 0 ? 6 : 5;
  const secRefPanel = actionableAlertRows.length > 0 ? 7 : 6;
  const stdSecGenes = 3;
  const stdSecComplete = 4;
  const stdSecScope = 5;
  const stdSecGuide = 6;

  const translationalModel = useMemo(
    () =>
      reportFormat === "translational"
        ? buildTranslationalReportModel(analysis, patientInfo, centerInfo, activeChartMeds)
        : null,
    [reportFormat, analysis, patientInfo, centerInfo, activeChartMeds]
  );

  const activeReportMeta = useMemo(
    () => REPORT_FORMAT_OPTIONS.find((opt) => opt.id === reportFormat) || REPORT_FORMAT_OPTIONS[1],
    [reportFormat]
  );

  const openBrandingModal = () => {
    setInputCenterName(customCenterName);
    setInputCenterLogo(customCenterLogo);
    setShowBrandingModal(true);
  };

  const handleExportWordFormat = async (formatId) => {
    setShowWordExportMenu(false);
    if (analysis?.status === "Final") {
      toast.error("Finalized clinical reports cannot be exported as editable client Word drafts.");
      return;
    }
    try {
      await exportReportToWord(analysis, patientInfo, fileName, centerInfo, formatId, activeChartMeds);
    } catch (error) {
      toast.error(error?.message || "Unable to export Word document.");
    }
  };

  const handleExportPdfFormat = async (formatId) => {
    setShowExportMenu(false);
    if (analysis?.status === "Final" && (analysis?.saved_report_id || analysis?.report_id)) {
      try {
        const repId = analysis.saved_report_id || analysis.report_id;
        const blob = await fetchServerReportPdf(repId);
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${repId}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (error) {
        toast.error(error?.message || "Unable to download server-signed PDF.");
      }
      return;
    }
    try {
      await exportReportToPDF(analysis, patientInfo, centerInfo, formatId, activeChartMeds);
    } catch (error) {
      toast.error(error?.message || "Unable to export PDF document.");
    }
  };

  return (
    <div className="pgx-report" style={{ width: "100%", maxWidth: "100%", margin: 0, padding: "1.5rem 2rem", boxSizing: "border-box" }}>
      <header
        className="pgx-report-header pgx-no-print"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.75rem",
          marginBottom: "1.5rem",
          paddingBottom: "1rem",
          borderBottom: "1px solid #E2E8F0",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", color: "#5638B7", fontWeight: 700 }}>
          <Dna size={20} />
          <span style={{ fontSize: "1.1rem" }}>Pharmacogenomics Clinical Decision Support Report</span>
          <span
            style={{
              fontSize: "0.72rem",
              fontWeight: 800,
              padding: "2px 8px",
              borderRadius: "9999px",
              background: data.vm.releaseState?.isValidated ? "#DCFCE7" : "#FEE2E2",
              color: data.vm.releaseState?.isValidated ? "#14532D" : "#991B1B",
              border: `1px solid ${data.vm.releaseState?.isValidated ? "#16A34A" : "#DC2626"}`,
            }}
          >
            {data.vm.releaseState?.isValidated ? "[*] Validated" : "[!] PROVISIONAL - NOT FOR CLINICAL USE"}
          </span>
          <span
            style={{
              fontSize: "0.72rem",
              fontWeight: 700,
              padding: "2px 8px",
              borderRadius: "9999px",
              background: "#F1F5F9",
              color: "#334155",
              border: "1px solid #CBD5E1",
            }}
          >
            Mode: {data.vm.releaseState?.ruleMode || "approved_only"}
          </span>
          {data.vm.releaseState?.withheldSummary && (
            <span
              style={{
                fontSize: "0.72rem",
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: "9999px",
                background: "#F8FAFC",
                color: "#475569",
                border: "1px solid #CBD5E1",
              }}
            >
              Withheld: draft={data.vm.releaseState.withheldSummary.draft_awaiting_review ?? 0} · no_tier={data.vm.releaseState.withheldSummary.draft_no_tier ?? 0} · incomplete={data.vm.releaseState.withheldSummary.local_incomplete ?? 0}
            </span>
          )}
        </div>
        <div className="pgx-report-actions" style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          {sourceFile && !savedReportId && (
            <button
              className="pgx-outline-btn"
              onClick={handleSaveReportToDb}
              disabled={savingReport}
              type="button"
              style={{ fontWeight: 700, borderColor: "#059669", color: "#065F46", background: "#ECFDF5" }}
            >
              {savingReport ? "Archiving..." : "Save Report to Chart"}
            </button>
          )}
          {savedReportId && (
            <span style={{ display: "inline-flex", alignItems: "center", padding: "0.35rem 0.75rem", borderRadius: "6px", background: "#DCFCE7", color: "#14532D", fontWeight: 800, fontSize: "0.8rem", border: "1px solid #16A34A" }}>
              Saved in DB ({savedReportId})
            </span>
          )}
          <button className="pgx-ghost-btn" onClick={onReset} type="button">
            <RotateCcw size={14} /> Analyze another file
          </button>

          <div style={{ position: "relative", display: "inline-block" }}>
            <button
              className="pgx-outline-btn"
              onClick={() => {
                setShowWordExportMenu(!showWordExportMenu);
                setShowExportMenu(false);
              }}
              type="button"
              style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600 }}
            >
              <FileDown size={16} /> Export Word (.docx) <ChevronDown size={14} />
            </button>
            {showWordExportMenu && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  right: 0,
                  marginTop: "4px",
                  background: "#FFFFFF",
                  border: "1.5px solid #CBD5E1",
                  borderRadius: "8px",
                  boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)",
                  width: "290px",
                  zIndex: 9999,
                  overflow: "hidden",
                }}
              >
                {REPORT_FORMAT_OPTIONS.map((option, idx) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleExportWordFormat(option.id)}
                    style={{
                      width: "100%",
                      padding: "0.75rem 1rem",
                      textAlign: "left",
                      background: reportFormat === option.id ? "#F5F3FF" : "#FFFFFF",
                      border: "none",
                      borderBottom: idx < REPORT_FORMAT_OPTIONS.length - 1 ? "1px solid #F1F5F9" : "none",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: "2px",
                    }}
                  >
                    <span style={{ fontWeight: 800, fontSize: "0.86rem", color: option.id === "standard" ? "#0F172A" : "#5638B7" }}>
                      {option.label}
                    </span>
                    <span style={{ fontSize: "0.74rem", color: "#64748B" }}>{option.shortDesc}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{ position: "relative", display: "inline-block" }}>
            <button
              className="pgx-primary-btn"
              onClick={() => {
                setShowExportMenu(!showExportMenu);
                setShowWordExportMenu(false);
              }}
              type="button"
              style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600, background: "#5638B7", color: "#FFFFFF" }}
            >
              <Download size={16} /> Export PDF (.pdf) <ChevronDown size={14} />
            </button>
            {showExportMenu && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  right: 0,
                  marginTop: "4px",
                  background: "#FFFFFF",
                  border: "1.5px solid #CBD5E1",
                  borderRadius: "8px",
                  boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)",
                  width: "290px",
                  zIndex: 9999,
                  overflow: "hidden",
                }}
              >
                {REPORT_FORMAT_OPTIONS.map((option, idx) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleExportPdfFormat(option.id)}
                    style={{
                      width: "100%",
                      padding: "0.75rem 1rem",
                      textAlign: "left",
                      background: reportFormat === option.id ? "#F5F3FF" : "#FFFFFF",
                      border: "none",
                      borderBottom: idx < REPORT_FORMAT_OPTIONS.length - 1 ? "1px solid #F1F5F9" : "none",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: "2px",
                    }}
                  >
                    <span style={{ fontWeight: 800, fontSize: "0.86rem", color: option.id === "standard" ? "#0F172A" : "#5638B7" }}>
                      {option.label}
                    </span>
                    <span style={{ fontSize: "0.74rem", color: "#64748B" }}>{option.shortDesc}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      <div
        className="pgx-no-print"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.75rem",
          background: "#F8FAFC",
          border: "1.5px solid #CBD5E1",
          borderRadius: "10px",
          padding: "0.6rem 1rem",
          marginBottom: "1.5rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 900, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Select Report Format:
          </span>
          {REPORT_FORMAT_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setReportFormat(option.id)}
              style={{
                padding: "0.45rem 1.1rem",
                borderRadius: "6px",
                fontSize: "0.85rem",
                fontWeight: 800,
                cursor: "pointer",
                border: reportFormat === option.id ? "1.5px solid #5638B7" : "1px solid #CBD5E1",
                background: reportFormat === option.id ? "#5638B7" : "#FFFFFF",
                color: reportFormat === option.id ? "#FFFFFF" : "#334155",
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div style={{ fontSize: "0.78rem", color: "#64748B", fontWeight: 700 }}>{activeReportMeta.summaryLine}</div>
      </div>

      {data.vm.releaseState?.noApprovedRulesPanel?.visible && (
        <div
          role="alert"
          style={{
            background: "#FFFBEB",
            border: "1.5px solid #D97706",
            borderRadius: "8px",
            padding: "0.8rem 1rem",
            marginBottom: "1rem",
            color: "#78350F",
            fontSize: "0.84rem",
          }}
        >
          <span style={{ fontFamily: "monospace", fontWeight: 800, marginRight: "6px" }}>
            [{data.vm.releaseState.noApprovedRulesPanel.reason_code || "RULES_WITHHELD_DRAFT"}]
          </span>
          <strong>{data.vm.releaseState.noApprovedRulesPanel.title}:</strong>{" "}
          {data.vm.releaseState.noApprovedRulesPanel.reason_text || getSection102ReasonText(data.vm.releaseState.noApprovedRulesPanel.reason_code)}
        </div>
      )}

      {reportFormat === "translational" ? (
        <TranslationalReportView model={translationalModel} centerInfo={centerInfo} onOpenBrandingModal={openBrandingModal} />
      ) : reportFormat === "comprehensive" ? (
        <div className="pgx-report-body" style={{ background: "#FFFFFF", borderRadius: "12px", border: "1px solid #E2E8F0", padding: "2.25rem 2.75rem" }}>
          <UnifiedFrontMatter
            centerName={data.vm.patient.centerName}
            centerLogo={data.vm.patient.centerLogo}
            hasCustomCenter={data.vm.patient.hasCustomCenter}
            clinicianName={data.vm.patient.clinicianName}
            patientName={data.vm.patient.name}
            subtitle={`Comprehensive Star-Allele Clinical Dossier · Generated ${data.vm.patient.repDate}`}
            onOpenBrandingModal={openBrandingModal}
          />

          <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden", marginBottom: "1.5rem" }}>
            <div style={{ background: "#F1F5F9", padding: "0.75rem 1.25rem", fontWeight: 800, fontSize: "0.92rem", color: "#0F172A", borderBottom: "1px solid #CBD5E1", textTransform: "uppercase" }}>
              Patient &amp; Clinical Information
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1px", background: "#CBD5E1" }}>
              <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>PATIENT NAME</div>
                <div style={{ fontSize: "0.9rem", fontWeight: 800, color: "#0F172A", marginTop: "2px", wordBreak: "break-word" }}>{data.vm.patient.name}</div>
              </div>
              <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>DOB / AGE / SEX</div>
                <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{data.vm.patient.dob} · {data.vm.patient.ageDisplay} · {data.vm.patient.gender}</div>
              </div>
              <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>HEIGHT / WEIGHT / SAMPLE ID</div>
                <div style={{ fontSize: "0.9rem", fontWeight: 800, color: "#5638B7", marginTop: "2px", wordBreak: "break-word" }}>{data.vm.patient.heightDisplay} · {data.vm.patient.weightDisplay} · {data.vm.patient.accessionId}</div>
              </div>
              <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>ORDERING CLINICIAN / FACILITY</div>
                <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A", marginTop: "2px", wordBreak: "break-word" }}>{data.vm.patient.clinicianName} · {data.vm.patient.clinicFacility}</div>
              </div>
              <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>ACTIVE MEDICATIONS DOCUMENTED</div>
                <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A", marginTop: "2px", wordBreak: "break-word" }}>{data.vm.patient.activeRxText}</div>
              </div>
            </div>
          </div>

          <SharedSummariesAndNotices vm={data.vm} />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "0.9rem", marginBottom: "1.5rem" }}>
            <div style={{ background: "#F8FAFC", border: "1.5px solid #CBD5E1", borderRadius: "8px", padding: "0.9rem" }}>
              <span style={{ fontSize: "1.55rem", fontWeight: 900, color: "#5638B7", display: "block" }}>
                {data.vm.genes.genesWithCalls} / {data.vm.genes.totalCoreGenes}
              </span>
              <span style={{ fontSize: "0.74rem", fontWeight: 800, color: "#475569", textTransform: "uppercase" }}>Genes With Assay Calls</span>
            </div>
            <div style={{ background: "#F8FAFC", border: "1.5px solid #CBD5E1", borderRadius: "8px", padding: "0.9rem" }}>
              <span style={{ fontSize: "1.55rem", fontWeight: 900, color: "#0F172A", display: "block" }}>
                {data.vm.counts.assessed} / {data.vm.counts.catalogTotal}
              </span>
              <span style={{ fontSize: "0.74rem", fontWeight: 800, color: "#475569", textTransform: "uppercase" }}>Assessed in Catalog</span>
            </div>
            <div style={{ background: "#FEF2F2", border: "1.5px solid #FECACA", borderRadius: "8px", padding: "0.9rem" }}>
              <span style={{ fontSize: "1.55rem", fontWeight: 900, color: "#DC2626", display: "block" }}>{data.vm.counts.actionable}</span>
              <span style={{ fontSize: "0.74rem", fontWeight: 800, color: "#991B1B", textTransform: "uppercase" }}>Actionable Medication Alerts</span>
            </div>
            <div style={{ background: "#F0FDF4", border: "1.5px solid #BBF7D0", borderRadius: "8px", padding: "0.9rem" }}>
              <span style={{ fontSize: "1.55rem", fontWeight: 900, color: "#16A34A", display: "block" }}>{data.vm.counts.standard}</span>
              <span style={{ fontSize: "0.74rem", fontWeight: 800, color: "#166534", textTransform: "uppercase" }}>Standard (No Adjustment)</span>
            </div>
          </div>

          <RecommendationKeyBar />

          <SharedInputAndAssumptionsBlock vm={data.vm} />

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                1. Review of Active / Specified Medications
              </h2>
              <p style={{ fontSize: "0.86rem", color: "#64748B", margin: 0 }}>
                Medication Risk Score:{" "}
                <strong>
                  {data.vm.mrs.applicable ? `${data.vm.mrs.riskLevel} (${data.vm.mrs.score}/100)` : "Not applicable"}
                </strong>{" "}
                — {data.vm.mrs.summary}
              </p>
            </div>

            {data.vm.patient.activeMedEvaluations.length === 0 ? (
              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "1rem 1.25rem", color: "#475569", fontSize: "0.88rem" }}>
                No active medications were entered for this intake. Review Section 3 below before initiating any therapy.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                {data.vm.patient.activeMedEvaluations.map((med, idx) => (
                  <div key={idx} style={{ border: "1.5px solid #CBD5E1", borderRadius: "8px", overflow: "hidden", background: "#FFFFFF" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", padding: "0.65rem 1rem", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
                      <span style={{ fontWeight: 800, fontSize: "0.95rem", color: "#0F172A" }}>{med.drug}</span>
                      <span style={{ fontWeight: 800, fontSize: "0.76rem", padding: "3px 8px", borderRadius: "4px", background: "#FFFFFF", border: "1px solid #CBD5E1", color: "#0F172A" }}>
                        {med.action}
                      </span>
                    </div>
                    <div style={{ padding: "0.8rem 1rem", fontSize: "0.83rem", color: "#334155", lineHeight: 1.5 }}>
                      <div style={{ fontWeight: 700, color: "#5638B7", marginBottom: "0.3rem" }}>
                        Gene Target: {med.gene} · Call: {med.genotype} · Phenotype: {med.phenotype}
                      </div>
                      <div>{med.summary}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                2. Pharmacogenomic Guidance Overview Matrix
              </h2>
            </div>
            <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.75rem", tableLayout: "fixed", wordBreak: "break-word" }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                    <th style={{ padding: "0.55rem 0.6rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "22%" }}>SPECIALTY</th>
                    <th style={{ padding: "0.55rem 0.6rem", textAlign: "left", color: "#991B1B", fontWeight: 800, width: "26%" }}>TOXICITY ⚠ / LACK OF EFFICACY Ø</th>
                    <th style={{ padding: "0.55rem 0.6rem", textAlign: "left", color: "#9A3412", fontWeight: 800, width: "26%" }}>REDUCE ↓ / INCREASE ↑</th>
                    <th style={{ padding: "0.55rem 0.6rem", textAlign: "left", color: "#166534", fontWeight: 800, width: "26%" }}>STANDARD ★</th>
                  </tr>
                </thead>
                <tbody>
                  {guidanceMatrixRows.map((row, idx) => (
                    <tr key={idx} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                      <td style={{ padding: "0.55rem 0.6rem", fontWeight: 800, color: "#0F172A" }}>{row.specialty}</td>
                      <td style={{ padding: "0.55rem 0.6rem", color: "#991B1B", fontWeight: 700 }}>{row.alternatives}</td>
                      <td style={{ padding: "0.55rem 0.6rem", color: "#9A3412" }}>{row.caution}</td>
                      <td style={{ padding: "0.55rem 0.6rem", color: "#166534" }}>{row.standard}</td>
                    </tr>
                  ))}
                  {guidanceMatrixRows.length === 0 && (
                    <tr>
                      <td colSpan={4} style={{ padding: "0.9rem", textAlign: "center", color: "#64748B" }}>
                        No PGx-specific recommendation is available for the current medication list.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {data.vm.phenoconversionAlerts.length > 0 && (
            <div className="pgx-alert pgx-alert-phenoconversion" style={{ marginBottom: "1.5rem" }}>
              <Pill size={18} />
              <div>
                <strong>Possible phenoconversion from current medications</strong>
                <ul>
                  {data.vm.phenoconversionAlerts.map((a, i) => (
                    <li key={i}>{a.note}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                3. Detailed Specialty Prescribing Guidance ({data.vm.catalog.countsSummaryLine})
              </h2>
            </div>
            <RecommendationTable
              rows={data.vm.catalog.rows}
              specialtyCatalog={data.specialtyCatalog}
              whatWouldComplete={data.vm.whatWouldComplete}
              withheldSummaryLine={data.vm.catalog.withheldSummaryLine}
            />
          </section>

          {data.vm.catalog.actionableRows.length > 0 && (
            <section style={{ marginBottom: "2.25rem" }}>
              <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
                <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                  {secActionable}. Actionable 5-Key Medications Cross-Reference ({data.vm.catalog.actionableRows.length})
                </h2>
              </div>
              <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem", tableLayout: "fixed", wordBreak: "break-word" }}>
                  <thead>
                    <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                      <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "22%" }}>SPECIALTY &amp; DRIVER</th>
                      <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "22%" }}>MEDICINE</th>
                      <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "36%" }}>RECOMMENDATION KEY</th>
                      <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "20%" }}>SEVERITY</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.vm.catalog.actionableRows.map((r, i) => {
                      const recDetails = getRecommendationDetails(r.recommendation_key);
                      return (
                        <tr key={`alert-${r.medicine}-${i}`} style={{ borderBottom: "1px solid #F1F5F9", background: i % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                          <td style={{ padding: "0.6rem 0.85rem", fontWeight: 700, color: "#0F172A" }}>
                            {r.specialty}
                            <div style={{ fontSize: "0.72rem", color: "#64748B", fontWeight: 600 }}>Driver: {r.driverGene}</div>
                          </td>
                          <td style={{ padding: "0.6rem 0.85rem", color: "#0F172A", fontWeight: 600 }}>{r.medicine}</td>
                          <td style={{ padding: "0.6rem 0.85rem" }}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "6px",
                                padding: "0.24rem 0.6rem",
                                borderRadius: "6px",
                                fontSize: "0.75rem",
                                fontWeight: 800,
                                color: recDetails.textColor,
                                background: recDetails.bgColor,
                                border: `1.5px solid ${recDetails.borderColor}`,
                              }}
                            >
                              <span>{recDetails.label}</span>
                              <span>{recDetails.symbol}</span>
                            </span>
                            {r.provisional && (
                              <span style={{ marginLeft: "6px", fontSize: "0.68rem", fontWeight: 800, padding: "2px 6px", borderRadius: "4px", background: "#FEF3C7", color: "#92400E" }}>
                                PROVISIONAL
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "0.6rem 0.85rem", fontWeight: 700, color: r.severity === "Critical" || r.severity === "Major" ? "#DC2626" : "#EA580C" }}>{r.severity}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                {secGenes}. Gene Results Table with Coverage &amp; CPIC Activity Scores
              </h2>
            </div>
            <SharedGeneResultsTable vm={data.vm} />
          </section>

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                {secGauges}. Visual Metabolic Spectrum Gauges
              </h2>
              <p style={{ fontSize: "0.86rem", color: "#64748B", margin: 0 }}>
                Zones are highlighted ONLY when complete panel loci for a metabolizer gene were successfully called. Modifier, proxy, and HLA targets are omitted from metabolizer gauges.
              </p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1rem" }}>
              {data.vm.genes.coreRows
                .filter((row) => row.isMetabolizerForGauge)
                .map((row, idx) => {
                  const activeZone = mapPhenotypeToGaugeZone(row);
                  const zones = [
                    { id: "PM", label: "Poor (PM)", color: "#DC2626", bg: "#FEE2E2" },
                    { id: "IM", label: "Intermed (IM)", color: "#EA580C", bg: "#FFEDD5" },
                    { id: "NM", label: "Normal (NM)", color: "#16A34A", bg: "#DCFCE7" },
                    { id: "RM", label: "Rapid (RM)", color: "#2563EB", bg: "#DBEAFE" },
                    { id: "UM", label: "Ultra (UM)", color: "#7C3AED", bg: "#EDE9FE" },
                  ];
                  return (
                    <div key={idx} style={{ border: "1px solid #CBD5E1", borderRadius: "8px", padding: "0.95rem", background: "#F8FAFC" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.5rem" }}>
                        <span style={{ fontWeight: 800, fontSize: "1rem", color: "#5638B7" }}>{row.gene}</span>
                        <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#0F172A", background: "#FFFFFF", padding: "2px 8px", borderRadius: "4px", border: "1px solid #CBD5E1" }}>
                          {row.diplotype} · {row.status}
                        </span>
                      </div>
                      {activeZone ? (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "4px" }}>
                          {zones.map((z) => {
                            const isActive = z.id === activeZone;
                            return (
                              <div
                                key={z.id}
                                style={{
                                  background: isActive ? z.color : z.bg,
                                  color: isActive ? "#FFFFFF" : z.color,
                                  border: isActive ? `2px solid ${z.color}` : "1px solid #E2E8F0",
                                  borderRadius: "4px",
                                  padding: "6px 2px",
                                  textAlign: "center",
                                  fontSize: "0.68rem",
                                  fontWeight: 800,
                                }}
                              >
                                {z.label}
                                {isActive && <div style={{ fontSize: "0.6rem" }}>▲ CALLED</div>}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ background: "#F1F5F9", border: "1px dashed #94A3B8", borderRadius: "6px", padding: "0.55rem 0.75rem", fontSize: "0.76rem", fontWeight: 700, color: "#475569" }}>
                          {row.status}: Phenotype cannot be confirmed ({row.covTextPlain}).
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </section>

          <SharedWhatWouldCompleteBlock vm={data.vm} />

          <section style={{ marginBottom: "1.5rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                {secRefPanel}. Associated Gene List &amp; Panel Reference
              </h2>
            </div>
            <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem", tableLayout: "fixed", wordBreak: "break-word" }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "12%" }}>GENE</th>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "22%" }}>BIOLOGICAL ROLE</th>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "24%" }}>KEY MEDICATIONS</th>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "24%" }}>CLINICAL SIGNIFICANCE</th>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "18%" }}>GUIDELINE</th>
                  </tr>
                </thead>
                <tbody>
                  {data.vm.genePanelMetadata.map((item) => (
                    <tr key={item.gene} style={{ borderBottom: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "0.6rem 0.75rem", fontWeight: 700, color: "#4A2DA3" }}>{item.gene}</td>
                      <td style={{ padding: "0.6rem 0.75rem", color: "#475569" }}>{item.role}</td>
                      <td style={{ padding: "0.6rem 0.75rem", color: "#4A2DA3" }}>{item.medications}</td>
                      <td style={{ padding: "0.6rem 0.75rem", color: "#0F172A" }}>{item.significance}</td>
                      <td style={{ padding: "0.6rem 0.75rem", color: "#64748B", fontSize: "0.76rem" }}>{item.guidelines}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <SharedTechnicalAppendix vm={data.vm} />
          <div data-testid="pgx-attribution-footer" style={{ fontSize: "0.75rem", color: "#475569", borderTop: "1px solid #CBD5E1", paddingTop: "0.65rem", marginTop: "0.75rem" }}>
            {data.vm.provenance.attributionFooterText}
          </div>
        </div>
      ) : (
        <div className="pgx-report-body" style={{ background: "#FFFFFF", borderRadius: "12px", border: "1px solid #E2E8F0", padding: "2.25rem 2.75rem" }}>
          <UnifiedFrontMatter
            centerName={data.centerName}
            centerLogo={data.centerLogo}
            hasCustomCenter={data.hasCustomCenter}
            clinicianName={data.clinicianName}
            patientName={data.pName}
            subtitle={`Standard Pharmacogenomic Report · Generated ${data.repDate}`}
            onOpenBrandingModal={openBrandingModal}
          />

          <SharedSummariesAndNotices vm={data.vm} />

          <section style={{ marginBottom: "2rem" }}>
            <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden", marginBottom: "1.25rem" }}>
              <div style={{ background: "#F1F5F9", padding: "0.85rem 1.25rem", fontWeight: 900, fontSize: "1.15rem", color: "#0F172A", borderBottom: "1.5px solid #CBD5E1" }}>
                1. DEMOGRAPHIC INFORMATION
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1px", background: "#CBD5E1" }}>
                <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>PATIENT NAME</div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem", wordBreak: "break-word" }}>{data.pName}</div>
                </div>
                <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>AGE / GENDER</div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{data.ageStr} · {data.genderStr}</div>
                </div>
                <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>HEIGHT / WEIGHT / DOB</div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{data.heightStr} · {data.weightStr} · {data.dobStr}</div>
                </div>
                <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>CURATED PANEL GENES ANALYZED</div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{data.genesTested} of {data.genesTotal} Core Genes With Calls</div>
                </div>
                <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>CURRENT MEDICATIONS</div>
                  <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem", wordBreak: "break-word" }}>{data.medsStr}</div>
                </div>
              </div>
            </div>

            <SharedInputAndAssumptionsBlock vm={data.vm} />

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", marginBottom: "1.25rem" }}>
              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "1rem" }}>
                <span style={{ fontSize: "1.5rem", fontWeight: 800, color: "#0F172A", display: "block" }}>
                  {data.vm.counts.assessed} / {data.vm.counts.catalogTotal}
                </span>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                  {data.vm.catalog.countsSummaryLine}
                </span>
              </div>
              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "1rem" }}>
                <span style={{ fontSize: "1.5rem", fontWeight: 800, color: "#0F172A", display: "block" }}>{data.specialtiesAffected}</span>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Specialties With Actionable Findings</span>
              </div>
              <div style={{ background: "#FEF2F2", border: "1px solid rgba(220, 38, 38, 0.3)", borderRadius: "8px", padding: "1rem" }}>
                <span style={{ fontSize: "1.5rem", fontWeight: 800, color: "#DC2626", display: "block" }}>{data.actionableRows.length}</span>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#991B1B", textTransform: "uppercase" }}>Actionable PGx Alerts Flagged</span>
              </div>
              <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: "8px", padding: "1rem" }}>
                <span style={{ fontSize: "1.5rem", fontWeight: 800, color: "#16A34A", display: "block" }}>{data.standardRows.length}</span>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#166534", textTransform: "uppercase" }}>Standard (No Adjustment Indicated)</span>
              </div>
            </div>

            <RecommendationKeyBar />

            {data.phenoAlerts.length > 0 && (
              <div className="pgx-alert pgx-alert-phenoconversion" style={{ marginBottom: "1.5rem" }}>
                <Pill size={18} />
                <div>
                  <strong>Possible phenoconversion from current medications</strong>
                  <ul>
                    {data.phenoAlerts.map((a, i) => (
                      <li key={i}>{a.note}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                2. Specialty-Wise Medication Guidance ({data.vm.catalog.countsSummaryLine})
              </h2>
            </div>
            <RecommendationTable
              rows={data.fullRows}
              specialtyCatalog={data.specialtyCatalog}
              whatWouldComplete={data.vm.whatWouldComplete}
              withheldSummaryLine={data.vm.catalog.withheldSummaryLine}
            />
          </section>

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                {stdSecGenes}. Gene Results Summary (Diplotype, Phenotype &amp; Coverage)
              </h2>
            </div>
            <SharedGeneResultsTable vm={data.vm} />
          </section>

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                {stdSecComplete}. Withheld Medications by Reason &amp; What Would Complete This Report
              </h2>
            </div>
            <SharedWhatWouldCompleteBlock vm={data.vm} />
          </section>

          <section style={{ marginBottom: "2.25rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                {stdSecScope}. Associated Gene List &amp; Panel Scope
              </h2>
            </div>
            <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem", tableLayout: "fixed", wordBreak: "break-word" }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #CBD5E1" }}>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "12%" }}>GENE</th>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "22%" }}>FUNCTIONAL ROLE</th>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "24%" }}>KEY MEDICATIONS</th>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "24%" }}>CLINICAL SIGNIFICANCE</th>
                    <th style={{ padding: "0.6rem 0.75rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "18%" }}>GUIDELINE SOURCE</th>
                  </tr>
                </thead>
                <tbody>
                  {data.vm.genePanelMetadata.map((item, idx) => (
                    <tr key={item.gene} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                      <td style={{ padding: "0.6rem 0.75rem", fontWeight: 700, color: "#4A2DA3" }}>{item.gene}</td>
                      <td style={{ padding: "0.6rem 0.75rem", color: "#475569" }}>{item.role}</td>
                      <td style={{ padding: "0.6rem 0.75rem", color: "#4A2DA3" }}>{item.medications}</td>
                      <td style={{ padding: "0.6rem 0.75rem", color: "#0F172A" }}>{item.significance}</td>
                      <td style={{ padding: "0.6rem 0.75rem", color: "#64748B", fontSize: "0.76rem" }}>{item.guidelines}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section style={{ marginTop: "1rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
                {stdSecGuide}. Clinical Interpretation Notice &amp; Technical Appendix
              </h2>
            </div>
            <div style={{ background: "#F5F3FF", borderLeft: "5px solid #5638B7", borderRadius: "0 8px 8px 0", padding: "1.1rem 1.35rem", marginBottom: "1.15rem", fontSize: "0.92rem", color: "#1E1B4B", lineHeight: 1.6 }}>
              <strong>Your DNA does not replace your physician.</strong> This report supports clinical decisions. An unavailable PGx result does not mean a medicine is genetically risk-free.
            </div>
            <SharedTechnicalAppendix vm={data.vm} />
            <div data-testid="pgx-attribution-footer" style={{ fontSize: "0.75rem", color: "#475569", borderTop: "1px solid #CBD5E1", paddingTop: "0.65rem", marginTop: "0.75rem" }}>
              {data.vm.provenance.attributionFooterText}
            </div>
          </section>
        </div>
      )}

      {showBrandingModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 99999,
            padding: "1rem",
          }}
        >
          <div style={{ background: "#FFFFFF", borderRadius: "14px", boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2)", maxWidth: "540px", width: "100%", padding: "2rem", position: "relative" }}>
            <button
              type="button"
              onClick={handleSkipBranding}
              style={{ position: "absolute", top: "1.25rem", right: "1.25rem", background: "none", border: "none", color: "#94A3B8", cursor: "pointer", padding: "4px" }}
              aria-label="Close"
            >
              <X size={20} />
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.5rem" }}>
              <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#ECFDF5", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Building2 size={24} color="#059669" />
              </div>
              <div>
                <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0F172A", margin: 0 }}>Report Center Branding (Optional)</h3>
                <span style={{ fontSize: "0.82rem", color: "#64748B" }}>Customize hospital, clinic, or diagnostic laboratory title</span>
              </div>
            </div>

            <form onSubmit={handleApplyBranding} style={{ marginTop: "1.1rem" }}>
              <div style={{ marginBottom: "1.1rem" }}>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "0.35rem" }}>
                  Diagnostic Center / Hospital Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Apollo Hospitals, City Clinical Laboratory"
                  value={inputCenterName}
                  onChange={(e) => setInputCenterName(e.target.value)}
                  style={{ width: "100%", padding: "0.6rem 0.85rem", borderRadius: "8px", border: "1.5px solid #CBD5E1", fontSize: "0.88rem", outline: "none", boxSizing: "border-box" }}
                />
              </div>
              <div style={{ marginBottom: "1.1rem" }}>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "0.35rem" }}>
                  Logo URL or Upload (Optional)
                </label>
                <input
                  type="text"
                  placeholder="https://example.com/logo.png or /tectum-logo.png"
                  value={inputCenterLogo}
                  onChange={(e) => setInputCenterLogo(e.target.value)}
                  style={{ width: "100%", padding: "0.6rem 0.85rem", borderRadius: "8px", border: "1.5px solid #CBD5E1", fontSize: "0.88rem", outline: "none", marginBottom: "0.45rem", boxSizing: "border-box" }}
                />
                <input type="file" accept="image/*" onChange={handleLogoUpload} style={{ fontSize: "0.8rem", color: "#64748B" }} />
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "1.5rem" }}>
                <input type="checkbox" id="remember-branding" checked={rememberPreference} onChange={(e) => setRememberPreference(e.target.checked)} />
                <label htmlFor="remember-branding" style={{ fontSize: "0.82rem", color: "#475569", cursor: "pointer" }}>
                  Remember this preference for future reports
                </label>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
                <button type="button" onClick={handleSkipBranding} style={{ padding: "0.6rem 1.15rem", borderRadius: "8px", border: "1px solid #CBD5E1", background: "#F8FAFC", color: "#475569", fontWeight: 700, fontSize: "0.88rem", cursor: "pointer" }}>
                  Skip Branding
                </button>
                <button type="submit" style={{ padding: "0.6rem 1.35rem", borderRadius: "8px", border: "none", background: "#059669", color: "#FFFFFF", fontWeight: 800, fontSize: "0.88rem", cursor: "pointer" }}>
                  Apply &amp; Continue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default ReportDashboard;
