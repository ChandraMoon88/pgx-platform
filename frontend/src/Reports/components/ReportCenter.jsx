import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FileText,
  Search,
  Filter,
  Download,
  Printer,
  Eye,
  Plus,
  Layers,
  Dna,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  FileCheck2,
  Share2,
  CheckCircle2,
  Clock,
  RotateCcw,
} from "lucide-react";
import {
  REPORT_TYPES,
  REPORT_TYPE_CONFIG,
  REPORT_STATUS,
  STATUS_COLORS,
  formatReportDate,
} from "../engine/reportTypes";
import { fetchReports } from "../engine/SharedReportStorage";
import { VALID_SAMPLE_REPORTS, INVALID_TEST_CASES } from "../sampleData";
import SharedReportEngine from "../engine/SharedReportEngine";
import { exportSharedReportPDF } from "../engine/SharedReportPDF";
import { exportSharedReportWord } from "../engine/SharedReportWord";
import { validateReportData } from "../engine/SharedReportValidator";
import "./ReportCenter.css";

export default function ReportCenter() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [reports, setReports] = useState(() => {
    return VALID_SAMPLE_REPORTS;
  });

  const [activeTab, setActiveTab] = useState("all"); // "all", "patient", "clinical", "operational", "tests"
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedReport, setSelectedReport] = useState(null);
  const [selectedTestCase, setSelectedTestCase] = useState(null);
  const [toastMsg, setToastMsg] = useState("");

  useEffect(() => {
    // Merge any locally stored reports with default sample reports
    fetchReports().then((stored) => {
      if (stored && stored.length > 0) {
        // Merge without duplicating IDs
        const existingIds = new Set(stored.map((s) => s.id));
        const nonDuplicateSamples = VALID_SAMPLE_REPORTS.filter((s) => !existingIds.has(s.id));
        setReports([...stored, ...nonDuplicateSamples]);
      }
    });
  }, []);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3500);
  };

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      // Category filter
      const typeCfg = REPORT_TYPE_CONFIG[r.reportType] || {};
      if (activeTab === "patient" && typeCfg.category !== "patient") return false;
      if (activeTab === "clinical" && typeCfg.category !== "clinical") return false;
      if (activeTab === "operational" && (typeCfg.category !== "operational" && typeCfg.category !== "admin" && typeCfg.category !== "reference")) return false;

      // Status filter
      if (statusFilter !== "all" && r.status !== statusFilter) return false;

      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchId = (r.id || "").toLowerCase().includes(query);
        const matchTitle = (r.title || "").toLowerCase().includes(query);
        const matchPatient = (r.patient?.name || "").toLowerCase().includes(query);
        const matchMrn = (r.patient?.mrn || "").toLowerCase().includes(query);
        const matchClinician = (r.clinician?.name || "").toLowerCase().includes(query);
        return matchId || matchTitle || matchPatient || matchMrn || matchClinician;
      }
      return true;
    });
  }, [reports, activeTab, statusFilter, searchQuery]);

  const handleExportPdf = async (rep, e) => {
    e.stopPropagation();
    try {
      await exportSharedReportPDF(rep);
      showToast(`Exported PDF for ${rep.id}`);
    } catch (err) {
      console.error(err);
      showToast("PDF export failed");
    }
  };

  const handleExportWord = async (rep, e) => {
    e.stopPropagation();
    try {
      await exportSharedReportWord(rep);
      showToast(`Exported Word (.docx) for ${rep.id}`);
    } catch (err) {
      console.error(err);
      showToast("Word export failed");
    }
  };

  return (
    <div className="report-center-wrapper">
      {/* Toast Alert */}
      {toastMsg && (
        <div className="report-center-toast">
          <CheckCircle2 size={16} color="#4ade80" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Viewer Modal */}
      {selectedReport && (
        <div className="report-center-viewer-overlay">
          <div className="report-center-viewer-box">
            <div className="report-center-viewer-header">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <FileText size={20} color="#2563eb" />
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
                    Report Viewer: {selectedReport.title}
                  </h3>
                  <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                    {selectedReport.id} &bull; {selectedReport.version || "v1.0"} &bull; Status: {selectedReport.status}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="report-center-close-btn"
                onClick={() => setSelectedReport(null)}
              >
                &times; Close Viewer
              </button>
            </div>
            <div className="report-center-viewer-body">
              <SharedReportEngine
                report={selectedReport}
                onEdit={() => {
                  setSelectedReport(null);
                  if (selectedReport.reportType === REPORT_TYPES.DRUG_TO_GENE) {
                    navigate("/drug-to-gene-report?view=form");
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="report-center-header">
        <div className="report-center-header-content">
          <div className="report-center-badge">
            <Layers size={14} />
            <span>Universal Pharmacogenomic Report Center</span>
          </div>
          <h1 className="report-center-title">Clinical Report &amp; Provenance Center</h1>
          <p className="report-center-desc">
            Universal institutional repository managing all 13 pharmacogenomic report modalities,
            evidence syntheses, 21 CFR Part 11 audit trails, and compliance validation.
          </p>
        </div>

        <div className="report-center-actions">
          <button
            type="button"
            className="report-center-btn primary"
            onClick={() => navigate("/drug-to-gene-report?view=form")}
          >
            <Plus size={16} />
            <span>+ New Clinical Intake</span>
          </button>
        </div>
      </div>

      {/* Navigation Filter Tabs */}
      <div className="report-center-tabs">
        <button
          type="button"
          className={`report-center-tab ${activeTab === "all" ? "active" : ""}`}
          onClick={() => setActiveTab("all")}
        >
          All Reports ({reports.length})
        </button>
        <button
          type="button"
          className={`report-center-tab ${activeTab === "patient" ? "active" : ""}`}
          onClick={() => setActiveTab("patient")}
        >
          Patient Reports (B1, B2)
        </button>
        <button
          type="button"
          className={`report-center-tab ${activeTab === "clinical" ? "active" : ""}`}
          onClick={() => setActiveTab("clinical")}
        >
          Point-of-Care &amp; Safety (B4–B8)
        </button>
        <button
          type="button"
          className={`report-center-tab ${activeTab === "operational" ? "active" : ""}`}
          onClick={() => setActiveTab("operational")}
        >
          Operational &amp; Admin (B3, B9–B13)
        </button>
        <button
          type="button"
          className={`report-center-tab ${activeTab === "tests" ? "active" : ""}`}
          onClick={() => setActiveTab("tests")}
          style={{ color: "#b91c1c", fontWeight: 700 }}
        >
          Rule A8 Validation Test Suite (6 Tests)
        </button>
      </div>

      {/* Search and Filter Controls */}
      {activeTab !== "tests" && (
        <div className="report-center-controls">
          <div className="report-center-search">
            <Search size={16} color="#64748b" />
            <input
              type="text"
              placeholder="Search reports by ID, Patient Name, MRN, Drug, or Clinician..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="report-center-status-filters">
            <span style={{ fontSize: "0.8rem", color: "#64748b", fontWeight: 700 }}>Status:</span>
            {["all", REPORT_STATUS.DRAFT, REPORT_STATUS.IN_REVIEW, REPORT_STATUS.FINAL].map((st) => (
              <button
                key={st}
                type="button"
                className={`report-status-pill ${statusFilter === st ? "active" : ""}`}
                onClick={() => setStatusFilter(st)}
              >
                {st.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* RULE A8 TEST SUITE VIEW */}
      {activeTab === "tests" && (
        <div className="report-center-tests-card">
          <div className="report-tests-header">
            <div>
              <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800, color: "#991b1b" }}>
                Rule A8 Strict Clinical Validation Test Suite
              </h3>
              <p style={{ margin: "4px 0 0 0", fontSize: "0.82rem", color: "#7f1d1d" }}>
                Demonstration of all 6 safety blocking rules enforced before generation or sign-off.
                Click any case to inspect the exact validation blocker generated by the engine.
              </p>
            </div>
          </div>

          <div className="report-tests-grid">
            {Object.entries(INVALID_TEST_CASES).map(([key, testCase]) => {
              const res = validateReportData(testCase, false, true);
              return (
                <div key={key} className="report-test-item">
                  <div className="report-test-top">
                    <span className="report-test-badge">RULE A8 BLOCKER</span>
                    <span style={{ fontSize: "0.75rem", color: "#64748b", fontWeight: 700 }}>
                      {testCase.id}
                    </span>
                  </div>
                  <h4 className="report-test-name">{testCase.ruleTested}</h4>
                  <p className="report-test-exp">
                    <strong>Expected Blocker:</strong> {testCase.expectedBlocker}
                  </p>
                  <div className="report-test-result">
                    <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#991b1b", marginBottom: "4px" }}>
                      Engine Detected Blocker Message:
                    </div>
                    <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "0.78rem", color: "#7f1d1d" }}>
                      {res.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    className="report-center-btn outline"
                    style={{ marginTop: "12px", width: "100%", justifyContent: "center", fontSize: "0.78rem" }}
                    onClick={() => setSelectedReport(testCase)}
                  >
                    <Eye size={13} /> View Blocked Report in Viewer
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MAIN REPORTS TABLE */}
      {activeTab !== "tests" && (
        <div className="report-center-table-card">
          <table className="report-center-table">
            <thead>
              <tr>
                <th>Report ID &amp; Type</th>
                <th>Patient / Subject</th>
                <th>Prescribed Drug / Topic</th>
                <th>Clinical CDS Status</th>
                <th>Lifecycle Status</th>
                <th>Date Generated</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "40px", color: "#64748b" }}>
                    No reports match your current filter criteria.
                  </td>
                </tr>
              ) : (
                filteredReports.map((rep) => {
                  const cfg = REPORT_TYPE_CONFIG[rep.reportType] || {};
                  const theme = STATUS_COLORS[rep.status] || STATUS_COLORS[REPORT_STATUS.DRAFT];

                  return (
                    <tr key={rep.id} onClick={() => setSelectedReport(rep)} style={{ cursor: "pointer" }}>
                      <td>
                        <div style={{ fontWeight: 800, color: "#0f172a" }}>{rep.id}</div>
                        <div style={{ fontSize: "0.75rem", color: "#2563eb", fontWeight: 700 }}>
                          {cfg.shortTitle || rep.reportType}
                        </div>
                      </td>
                      <td>
                        {rep.isPatientSpecific !== false && rep.patient ? (
                          <div>
                            <div style={{ fontWeight: 700, color: "#1e293b" }}>{rep.patient.name}</div>
                            <div style={{ fontSize: "0.72rem", color: "#64748b" }}>
                              MRN: {rep.patient.mrn} &bull; {rep.patient.age || "Age N/A"}
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: "0.78rem", color: "#64748b", fontStyle: "italic" }}>
                            Institutional / Operational
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: "#334155", fontSize: "0.82rem" }}>
                          {rep.summaryCards?.[0]?.value || rep.title}
                        </div>
                      </td>
                      <td>
                        {rep.summaryCards?.find((c) => c.status === "RED" || c.trafficLight === "RED") ? (
                          <span className="report-traffic-pill red">🔴 AVOID / ACTIONABLE</span>
                        ) : rep.summaryCards?.find((c) => c.status === "ORANGE" || c.trafficLight === "ORANGE") ? (
                          <span className="report-traffic-pill orange">🟠 ADJUST DOSAGE</span>
                        ) : (
                          <span className="report-traffic-pill green">🟢 STANDARD / PASS</span>
                        )}
                      </td>
                      <td>
                        <span
                          className="report-status-badge"
                          style={{
                            background: theme.bg,
                            color: theme.text,
                            borderColor: theme.border,
                          }}
                        >
                          {theme.label}
                        </span>
                      </td>
                      <td style={{ fontSize: "0.78rem", color: "#64748b" }}>
                        {formatReportDate(rep.generatedAt)}
                      </td>
                      <td>
                        <div className="report-row-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="report-action-icon-btn"
                            title="View Full Report"
                            onClick={() => setSelectedReport(rep)}
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            className="report-action-icon-btn"
                            title="Export Word (.docx)"
                            onClick={(e) => handleExportWord(rep, e)}
                          >
                            <Download size={15} />
                          </button>
                          <button
                            type="button"
                            className="report-action-icon-btn"
                            title="Export PDF"
                            onClick={(e) => handleExportPdf(rep, e)}
                          >
                            <FileText size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

