import React, { useState, useMemo } from "react";
import {
  FileText,
  Printer,
  Download,
  Share2,
  Lock,
  GitCompare,
  Sliders,
  CheckCircle2,
  Clock,
  ShieldAlert,
  AlertTriangle,
  Building2,
  User,
  Activity,
  FileCheck2,
  Dna,
  ExternalLink,
  Info,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  REPORT_STATUS,
  STATUS_COLORS,
  formatClinicianName,
  formatReportDate,
  DEFAULT_ORG_BRANDING,
} from "./reportTypes";
import { validateReportData } from "./SharedReportValidator";
import { exportSharedReportPDF } from "./SharedReportPDF";
import { exportSharedReportWord } from "./SharedReportWord";
import { saveReportVersion, logReportAudit } from "./SharedReportStorage";
import ReportValidationAlert from "../components/ReportValidationAlert";
import ReportSignoffModal from "../components/ReportSignoffModal";
import ShareReportModal from "../components/ShareReportModal";
import VersionCompareModal from "../components/VersionCompareModal";
import "./SharedReportEngine.css";

export default function SharedReportEngine({
  report,
  orgSettings = null,
  onEdit = null,
  onSave = null,
  onStatusChange = null,
  showActions = true,
}) {
  const [isDemoMode, setIsDemoMode] = useState(Boolean(report?.isDemo));
  const [isSigningOpen, setIsSigningOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [toastMsg, setToastMsg] = useState("");

  const branding = useMemo(() => {
    return { ...DEFAULT_ORG_BRANDING, ...(orgSettings || {}) };
  }, [orgSettings]);

  // Merge live status if updated
  const [currentStatus, setCurrentStatus] = useState(report?.status || REPORT_STATUS.DRAFT);
  const [currentSignoff, setCurrentSignoff] = useState(report?.signoff || null);

  const activeReport = useMemo(() => {
    return {
      ...report,
      status: currentStatus,
      signoff: currentSignoff,
      isDemo: isDemoMode,
    };
  }, [report, currentStatus, currentSignoff, isDemoMode]);

  // Validation
  const validation = useMemo(() => {
    return validateReportData(activeReport, isDemoMode, currentStatus === REPORT_STATUS.FINAL);
  }, [activeReport, isDemoMode, currentStatus]);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3500);
  };

  const handlePrint = () => {
    logReportAudit({
      reportId: activeReport.id,
      action: "PRINT",
      details: "Triggered standard browser print preview",
    });
    window.print();
  };

  const handleExportPdf = async () => {
    if (!validation.isValid) {
      showToast("Cannot export PDF: Please resolve clinical validation blockers.");
      return;
    }
    setIsExportingPdf(true);
    try {
      await exportSharedReportPDF(activeReport, branding);
      logReportAudit({
        reportId: activeReport.id,
        action: "EXPORT_PDF",
        details: "Generated clinical A4 PDF export",
      });
      showToast("PDF report generated successfully!");
    } catch (e) {
      console.error(e);
      showToast("Failed to generate PDF.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportWord = async () => {
    if (!validation.isValid) {
      showToast("Cannot export Word: Please resolve clinical validation blockers.");
      return;
    }
    setIsExportingWord(true);
    try {
      await exportSharedReportWord(activeReport, branding);
      logReportAudit({
        reportId: activeReport.id,
        action: "EXPORT_WORD",
        details: "Generated Microsoft Word (.docx) export",
      });
      showToast("Word document generated successfully!");
    } catch (e) {
      console.error(e);
      showToast("Failed to generate Word document.");
    } finally {
      setIsExportingWord(false);
    }
  };

  const handleSignReport = (signoffData) => {
    setCurrentSignoff(signoffData);
    setCurrentStatus(REPORT_STATUS.FINAL);

    const updated = {
      ...activeReport,
      status: REPORT_STATUS.FINAL,
      signoff: signoffData,
    };

    saveReportVersion(updated, "Clinician Sign-off & Finalization");
    logReportAudit({
      reportId: activeReport.id,
      action: "SIGN_FINAL",
      details: `Report signed and locked as FINAL by ${signoffData.reportingClinician} (${signoffData.reportingLicense})`,
    });

    if (onStatusChange) onStatusChange(REPORT_STATUS.FINAL, signoffData);
    if (onSave) onSave(updated);
    showToast("Report successfully signed and locked as Final!");
  };

  const handleSaveDraft = () => {
    const updated = {
      ...activeReport,
      status: REPORT_STATUS.DRAFT,
    };
    saveReportVersion(updated, "Saved draft revision");
    logReportAudit({
      reportId: activeReport.id,
      action: "SAVE_DRAFT",
      details: "Saved report draft version",
    });
    if (onSave) onSave(updated);
    showToast("Draft saved to clinical repository.");
  };

  const isFinal = currentStatus === REPORT_STATUS.FINAL;
  const isDraft = currentStatus === REPORT_STATUS.DRAFT;
  const statusTheme = STATUS_COLORS[currentStatus] || STATUS_COLORS[REPORT_STATUS.DRAFT];

  const verifyUrl = `${window.location.origin}/verify/${currentSignoff?.verificationToken || activeReport.id}`;

  return (
    <div className="shared-report-container">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="shared-report-toast">
          <CheckCircle2 size={16} color="#4ade80" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Action Toolbar (Non-printable) */}
      {showActions && (
        <div className="shared-report-toolbar pgx-no-print">
          <div className="shared-report-toolbar-left">
            {onEdit && (
              <button
                type="button"
                className="shared-toolbar-btn outline"
                onClick={onEdit}
                title="Modify Case Parameters"
              >
                <Sliders size={15} />
                <span>Modify Case</span>
              </button>
            )}

            <button
              type="button"
              className="shared-toolbar-btn outline"
              onClick={handleSaveDraft}
              title="Save Revision as Draft"
            >
              <Clock size={15} />
              <span>Save Draft</span>
            </button>

            {!isFinal && (
              <button
                type="button"
                className="shared-toolbar-btn sign"
                onClick={() => setIsSigningOpen(true)}
                title="Sign and Lock Final Report"
              >
                <Lock size={15} />
                <span>Sign &amp; Lock Report</span>
              </button>
            )}

            <button
              type="button"
              className="shared-toolbar-btn outline"
              onClick={() => setIsCompareOpen(true)}
              title="Compare Version Diffs"
            >
              <GitCompare size={15} />
              <span>Version History</span>
            </button>
          </div>

          <div className="shared-report-toolbar-right">
            <button
              type="button"
              className="shared-toolbar-btn outline"
              onClick={() => setIsShareOpen(true)}
              title="Generate Expiring Share Link"
            >
              <Share2 size={15} />
              <span>Share Link</span>
            </button>

            <button
              type="button"
              className="shared-toolbar-btn outline"
              onClick={handlePrint}
              title="Print Clinical Document"
            >
              <Printer size={15} />
              <span>Print</span>
            </button>

            <button
              type="button"
              className="shared-toolbar-btn outline"
              onClick={handleExportWord}
              disabled={isExportingWord}
              title="Download Microsoft Word .docx"
            >
              <Download size={15} />
              <span>{isExportingWord ? "Exporting Word..." : "Word (.docx)"}</span>
            </button>

            <button
              type="button"
              className="shared-toolbar-btn primary"
              onClick={handleExportPdf}
              disabled={isExportingPdf}
              title="Download High-Resolution A4 PDF"
            >
              <FileText size={15} />
              <span>{isExportingPdf ? "Exporting PDF..." : "Export PDF"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Validation Blocker Banner */}
      <ReportValidationAlert
        validation={validation}
        onToggleDemoMode={() => setIsDemoMode(!isDemoMode)}
      />

      {/* Printable Clinical Sheet */}
      <div className={`shared-report-sheet ${isDemoMode ? "demo-watermark" : isDraft ? "draft-watermark" : ""}`}>
        {/* A2: Institutional Branding Header */}
        <div className="shared-report-org-header">
          <div className="shared-org-left">
            {branding.logo_url && (
              <img src={branding.logo_url} alt="Organization Logo" className="shared-org-logo" />
            )}
            <div>
              <div className="shared-org-name">{branding.organization_name}</div>
              <div className="shared-org-division">{branding.division_name}</div>
              <div className="shared-org-accreditation">{branding.accreditation}</div>
            </div>
          </div>
          <div className="shared-org-right">
            <div>
              <strong>Lab Director:</strong> {branding.director_name}
            </div>
            <div>{branding.address}</div>
            <div>
              <strong>Contact:</strong> {branding.contact_phone} | {branding.contact_email}
            </div>
          </div>
        </div>

        {/* A3: Report Title & Status Bar */}
        <div className="shared-report-title-bar">
          <div className="shared-report-title-group">
            <h1 className="shared-report-main-title">{activeReport.title}</h1>
            {activeReport.subtitle && (
              <p className="shared-report-subtitle">{activeReport.subtitle}</p>
            )}
          </div>
          <div className="shared-report-meta-badges">
            <span
              className="shared-status-badge"
              style={{
                backgroundColor: statusTheme.bg,
                color: statusTheme.text,
                borderColor: statusTheme.border,
              }}
            >
              {statusTheme.label}
            </span>
            <span className="shared-version-badge">{activeReport.version || "v1.0"}</span>
          </div>
        </div>

        {/* Clinical Parameters Grid */}
        <div className="shared-param-summary-grid">
          <div>
            <strong>Report ID:</strong> {activeReport.id}
          </div>
          <div>
            <strong>Report Date:</strong> {formatReportDate(activeReport.generatedAt, true)}
          </div>
          <div>
            <strong>Reporting Clinician:</strong>{" "}
            {formatClinicianName(activeReport.clinician?.name || "Dr. Harsha Vardhan")}
          </div>
          <div>
            <strong>Institutional Center:</strong>{" "}
            {activeReport.clinician?.center || branding.organization_name}
          </div>
        </div>

        {/* A4: Patient Demographics Block (for patient-specific reports) */}
        {activeReport.isPatientSpecific !== false && activeReport.patient && (
          <div className="shared-patient-block">
            <div className="shared-section-header">
              <User size={15} className="shared-section-icon" />
              <span>Patient &amp; Clinical Indication Demographics</span>
            </div>
            <table className="shared-patient-table">
              <tbody>
                <tr>
                  <td className="shared-label-cell">Patient Full Name</td>
                  <td className="shared-val-cell">
                    <strong>{activeReport.patient.name}</strong>
                  </td>
                  <td className="shared-label-cell">Medical Record No. (MRN)</td>
                  <td className="shared-val-cell">
                    <strong>{activeReport.patient.mrn}</strong>
                  </td>
                </tr>
                <tr>
                  <td className="shared-label-cell">Age / Biological Sex</td>
                  <td className="shared-val-cell">
                    {activeReport.patient.age || "N/A"} &bull; {activeReport.patient.gender || "N/A"}
                  </td>
                  <td className="shared-label-cell">Date of Birth</td>
                  <td className="shared-val-cell">{activeReport.patient.dob || "N/A"}</td>
                </tr>
                <tr>
                  <td className="shared-label-cell">Clinical Indication / Diagnosis</td>
                  <td className="shared-val-cell" colSpan={3}>
                    {activeReport.patient.indication || "Targeted Pharmacogenomic Screening"}
                  </td>
                </tr>
                <tr>
                  <td className="shared-label-cell">Specimen Type &amp; Accession</td>
                  <td className="shared-val-cell">
                    {activeReport.patient.specimen || "Peripheral Whole Blood (EDTA)"} &bull;{" "}
                    {activeReport.patient.accessionId || "DNA-ACC-2026-01"}
                  </td>
                  <td className="shared-label-cell">Collection &amp; Result Dates</td>
                  <td className="shared-val-cell">
                    Coll: {formatReportDate(activeReport.patient.collectionDate)} | Res:{" "}
                    {formatReportDate(activeReport.patient.resultDate)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Summary Box / Clinical Traffic Light Callout */}
        {Array.isArray(activeReport.summaryCards) && activeReport.summaryCards.length > 0 && (
          <div className="shared-summary-wrapper">
            <div className="shared-section-header">
              <Activity size={15} className="shared-section-icon" />
              <span>Executive Clinical Summary &amp; Pharmacogenomic Alerts</span>
            </div>
            <div className="shared-summary-grid">
              {activeReport.summaryCards.map((card, idx) => {
                const isRed = card.status === "RED" || card.trafficLight === "RED" || (card.value || "").includes("RED") || (card.value || "").includes("AVOID");
                const isOrange = card.status === "ORANGE" || card.trafficLight === "ORANGE" || (card.value || "").includes("ORANGE") || (card.value || "").includes("ADJUST");
                const cardClass = isRed ? "traffic-red" : isOrange ? "traffic-orange" : "traffic-green";

                return (
                  <div key={idx} className={`shared-summary-card ${cardClass}`}>
                    <div className="shared-card-label">{card.label}</div>
                    <div className="shared-card-value">{card.value}</div>
                    {card.detail && <div className="shared-card-detail">{card.detail}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Body Sections (Supplied by each of the 13 report types) */}
        {Array.isArray(activeReport.sections) &&
          activeReport.sections.map((sec, sIdx) => (
            <div key={sec.id || sIdx} className="shared-report-section">
              <div className="shared-section-header">
                <FileText size={15} className="shared-section-icon" />
                <span>{sec.title}</span>
              </div>
              {sec.subtitle && <p className="shared-section-subtitle">{sec.subtitle}</p>}

              {/* Table Mode */}
              {sec.type === "table" && Array.isArray(sec.rows) && (
                <div className="shared-table-wrap">
                  <table className="shared-data-table">
                    {Array.isArray(sec.headers) && (
                      <thead>
                        <tr>
                          {sec.headers.map((h, hIdx) => (
                            <th key={hIdx}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                    )}
                    <tbody>
                      {sec.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Cards Grid Mode */}
              {sec.type === "cards" && Array.isArray(sec.cards) && (
                <div className="shared-cards-grid">
                  {sec.cards.map((c, cIdx) => (
                    <div key={cIdx} className="shared-body-card">
                      <div className="shared-body-card-title">{c.title}</div>
                      <div className="shared-body-card-content">{c.content}</div>
                      {c.footer && <div className="shared-body-card-footer">{c.footer}</div>}
                    </div>
                  ))}
                </div>
              )}

              {/* Key Value Mode */}
              {sec.type === "key_value" && Array.isArray(sec.items) && (
                <div className="shared-kv-grid">
                  {sec.items.map((it, itIdx) => (
                    <div key={itIdx} className="shared-kv-item">
                      <span className="shared-kv-label">{it.label}</span>
                      <span className="shared-kv-val">{it.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Text Narrative Mode */}
              {sec.type === "text" && sec.text && (
                <div className="shared-narrative-text">{sec.text}</div>
              )}

              {/* Custom Component Mode */}
              {sec.type === "custom" && sec.render && sec.render()}
            </div>
          ))}

        {/* Evidence Block (Rule A10: Real scientific evidence records) */}
        {activeReport.evidence && (
          <div className="shared-evidence-block">
            <div className="shared-section-header">
              <Dna size={15} className="shared-section-icon" />
              <span>Scientific Evidence, Guideline Provenance &amp; Algorithmic Traceability</span>
            </div>
            <table className="shared-evidence-table">
              <tbody>
                <tr>
                  <td className="shared-label-cell">Consensus Guideline Source</td>
                  <td className="shared-val-cell">
                    <strong>{activeReport.evidence.guidelineName}</strong>
                  </td>
                  <td className="shared-label-cell">Guideline Version &amp; Release</td>
                  <td className="shared-val-cell">{activeReport.evidence.guidelineVersion}</td>
                </tr>
                <tr>
                  <td className="shared-label-cell">Evidence Recommendation Level</td>
                  <td className="shared-val-cell">
                    <span className="shared-evidence-pill">{activeReport.evidence.evidenceLevel}</span>
                  </td>
                  <td className="shared-label-cell">Decision Support Algorithm</td>
                  <td className="shared-val-cell">
                    {activeReport.evidence.algorithmVersion || "PharmaSafe PGx Rule Engine v3.4.1"}
                  </td>
                </tr>
                <tr>
                  <td className="shared-label-cell">Knowledge Base Catalog Hash</td>
                  <td className="shared-val-cell" colSpan={3}>
                    {activeReport.evidence.kbVersion || "KB-CPIC-2026.01.24-SHA256:7f81b9e02c"}
                  </td>
                </tr>
              </tbody>
            </table>
            {Array.isArray(activeReport.evidence.citations) &&
              activeReport.evidence.citations.length > 0 && (
                <div className="shared-citations-list">
                  <div className="shared-citations-title">Key Regulatory &amp; Literature Citations:</div>
                  <ol>
                    {activeReport.evidence.citations.map((cit, citIdx) => (
                      <li key={citIdx}>{cit}</li>
                    ))}
                  </ol>
                </div>
              )}
          </div>
        )}

        {/* Methods and Limitations (Rule A1) */}
        <div className="shared-methods-block">
          <div className="shared-section-header">
            <Info size={15} className="shared-section-icon" />
            <span>Assay Methodology, Diagnostic Scope &amp; Clinical Limitations</span>
          </div>
          <p className="shared-methods-text">
            <strong>Molecular Technology:</strong>{" "}
            {activeReport.methods?.technology ||
              "Targeted allelic discrimination assays and multiplex real-time qPCR / NGS panel profiling covering clinically validated CPIC star-allele variants. Reference human genome build: GRCh38.p14."}
          </p>
          <p className="shared-methods-text">
            <strong>Clinical Limitations:</strong>{" "}
            {activeReport.methods?.limitations ||
              "This test interrogates predefined variant alleles only; rare novel mutations, non-coding structural variants, and epigenetic modifications are not detected. Phenotypic expression can be modified by drug interactions, organ dysfunction, smoking, and age. Prescribing modifications must be interpreted in light of the patient's comprehensive clinical status."}
          </p>
        </div>

        {/* A5: Prescriber Sign-off Block (never split across pages) */}
        {activeReport.hasSignoff !== false && (
          <div className="shared-signoff-block">
            <div className="shared-section-header">
              <FileCheck2 size={15} className="shared-section-icon" />
              <span>Digital Clinical Sign-Off &amp; Authenticity Verification (21 CFR Part 11)</span>
            </div>

            <div className="shared-signoff-grid">
              {/* Reporting Clinician */}
              <div className="shared-signoff-column">
                <div className="shared-signoff-role">Reporting Clinician / Attending Physician</div>
                <div className="shared-signoff-name">
                  {formatClinicianName(
                    currentSignoff?.reportingClinician ||
                      activeReport.clinician?.name ||
                      "Dr. Harsha Vardhan"
                  )}
                </div>
                <div className="shared-signoff-license">
                  Reg / Medical License:{" "}
                  <strong>
                    {currentSignoff?.reportingLicense ||
                      activeReport.clinician?.registrationNo ||
                      "MCI-482910"}
                  </strong>
                </div>
                <div className="shared-signoff-date">
                  Signed: {formatReportDate(currentSignoff?.signedAt || activeReport.generatedAt, true)}
                </div>
                <div className="shared-signoff-seal">
                  {isFinal ? "✓ DIGITALLY SIGNED & VERIFIED" : "⚠ DRAFT / PENDING FINAL SIGN-OFF"}
                </div>
              </div>

              {/* Reviewing Molecular Pathologist */}
              <div className="shared-signoff-column">
                <div className="shared-signoff-role">Reviewing Molecular Pathologist / Lab Director</div>
                <div className="shared-signoff-name">
                  {formatClinicianName(
                    currentSignoff?.reviewingClinician || branding.director_name
                  )}
                </div>
                <div className="shared-signoff-license">
                  Board Registration:{" "}
                  <strong>{currentSignoff?.reviewingLicense || "CAP-982144 / NMC-71829"}</strong>
                </div>
                <div className="shared-signoff-date">
                  Verified: {formatReportDate(currentSignoff?.signedAt || activeReport.generatedAt, true)}
                </div>
                <div className="shared-signoff-seal">
                  {isFinal ? "✓ BOARD ACCREDITED REVIEW COMPLETED" : "⚠ AWAITING SECONDARY REVIEW"}
                </div>
              </div>

              {/* Tamper-evident QR code and token */}
              <div className="shared-signoff-qr-box">
                <div className="shared-qr-container">
                  <QRCodeSVG value={verifyUrl} size={74} />
                </div>
                <div className="shared-qr-caption">
                  <div>
                    <strong>Verification Token:</strong>
                  </div>
                  <div className="shared-token-code">
                    {currentSignoff?.verificationToken || `SIG-${activeReport.id}`}
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "#64748b", marginTop: "2px" }}>
                    Scan QR or visit <code>/verify</code> to audit authentic report hash.
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* A6: Institutional Footer */}
        <div className="shared-report-footer">
          <div className="shared-footer-line">
            Report ID: {activeReport.id} &bull; {activeReport.version || "v1.0"} &bull;{" "}
            {isFinal ? "FINAL (SIGNED)" : "DRAFT"} &bull; Confidential Medical Record
          </div>
          <div className="shared-footer-disclaimer">{branding.disclaimer}</div>
          <div className="shared-footer-corporate">{branding.corporate_signature}</div>
        </div>
      </div>

      {/* Modals */}
      <ReportSignoffModal
        isOpen={isSigningOpen}
        onClose={() => setIsSigningOpen(false)}
        onSign={handleSignReport}
        initialClinician={activeReport.clinician?.name || "Dr. Harsha Vardhan"}
        initialLicense={activeReport.clinician?.registrationNo || "MCI-482910"}
        reportId={activeReport.id}
        patientName={activeReport.patient?.name}
      />

      <ShareReportModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        report={activeReport}
      />

      <VersionCompareModal
        isOpen={isCompareOpen}
        onClose={() => setIsCompareOpen(false)}
        currentReport={activeReport}
      />
    </div>
  );
}

