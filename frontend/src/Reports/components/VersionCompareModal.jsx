import React, { useState } from "react";
import { GitCompare, X, ArrowRight, ShieldCheck, Clock, FileText } from "lucide-react";

export default function VersionCompareModal({ isOpen, onClose, versions = [], currentReport = null }) {
  if (!isOpen) return null;

  const versionList = versions.length > 0 ? versions : [
    {
      version: currentReport?.version || "v1.0",
      status: currentReport?.status || "Draft",
      created_at: currentReport?.generatedAt || new Date().toISOString(),
      report_data: currentReport,
    }
  ];

  const [leftIndex, setLeftIndex] = useState(0);
  const [rightIndex, setRightIndex] = useState(Math.min(1, versionList.length - 1));

  const leftVer = versionList[leftIndex] || {};
  const rightVer = versionList[rightIndex] || {};

  const leftData = leftVer.report_data || leftVer;
  const rightData = rightVer.report_data || rightVer;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.7)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: "1.5rem",
      }}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "12px",
          width: "100%",
          maxWidth: "1050px",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.35)",
          overflow: "hidden",
          border: "1px solid #cbd5e1",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 24px",
            background: "#2f5496",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <GitCompare size={22} color="#93c5fd" />
            <div>
              <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>
                Side-by-Side Version Comparison (Rule C2)
              </h3>
              <p style={{ margin: 0, fontSize: "0.75rem", color: "#bfdbfe" }}>
                Immutable version history audit comparing report parameters, genotypes, and recommendations
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "#bfdbfe",
              cursor: "pointer",
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Controls Bar */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "20px",
            padding: "14px 24px",
            background: "#f8fafc",
            borderBottom: "1px solid #e2e8f0",
          }}
        >
          <div>
            <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "#475569", display: "block", marginBottom: "4px" }}>
              Baseline Version (Left Pane):
            </label>
            <select
              value={leftIndex}
              onChange={(e) => setLeftIndex(Number(e.target.value))}
              style={{
                width: "100%",
                padding: "6px 10px",
                fontSize: "0.85rem",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
              }}
            >
              {versionList.map((v, i) => (
                <option key={i} value={i}>
                  {v.version || `v${i + 1}.0`} - {v.status || "Status"} ({new Date(v.created_at || Date.now()).toLocaleDateString()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "#475569", display: "block", marginBottom: "4px" }}>
              Comparison Version (Right Pane):
            </label>
            <select
              value={rightIndex}
              onChange={(e) => setRightIndex(Number(e.target.value))}
              style={{
                width: "100%",
                padding: "6px 10px",
                fontSize: "0.85rem",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
              }}
            >
              {versionList.map((v, i) => (
                <option key={i} value={i}>
                  {v.version || `v${i + 1}.0`} - {v.status || "Status"} ({new Date(v.created_at || Date.now()).toLocaleDateString()})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Diff Content View */}
        <div style={{ flex: 1, overflowY: "auto", padding: "24px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
            {/* Left Column */}
            <div style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "16px", background: "#ffffff" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "12px", borderBottom: "1px solid #f1f5f9", paddingBottom: "8px" }}>
                <span style={{ fontWeight: 800, color: "#1e293b" }}>{leftData.version || "v1.0"}</span>
                <span style={{ fontSize: "0.78rem", padding: "2px 8px", borderRadius: "4px", background: "#f1f5f9", color: "#475569", fontWeight: 700 }}>
                  {leftData.status || "Draft"}
                </span>
              </div>

              <div style={{ fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Report Title:</div>
                  <div>{leftData.title}</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Patient:</div>
                  <div>{leftData.patient?.name} (MRN: {leftData.patient?.mrn})</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Guideline Evidence:</div>
                  <div>{leftData.evidence?.guidelineName} {leftData.evidence?.guidelineVersion} ({leftData.evidence?.evidenceLevel})</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Summary Finding:</div>
                  <div style={{ padding: "8px", background: "#f8fafc", borderRadius: "4px", border: "1px solid #e2e8f0" }}>
                    {leftData.summaryCards?.[0]?.value || "No summary card available"}
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Sign-off State:</div>
                  <div>{leftData.signoff?.reportingClinician ? `Signed by ${leftData.signoff.reportingClinician} (${leftData.signoff.reportingLicense})` : "Unsigned / Draft"}</div>
                </div>
              </div>
            </div>

            {/* Right Column */}
            <div style={{ border: "1px solid #e2e8f0", borderRadius: "8px", padding: "16px", background: "#ffffff" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "12px", borderBottom: "1px solid #f1f5f9", paddingBottom: "8px" }}>
                <span style={{ fontWeight: 800, color: "#1e293b" }}>{rightData.version || "v2.0"}</span>
                <span style={{ fontSize: "0.78rem", padding: "2px 8px", borderRadius: "4px", background: "#dcfce7", color: "#166534", fontWeight: 700 }}>
                  {rightData.status || "Final"}
                </span>
              </div>

              <div style={{ fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Report Title:</div>
                  <div>{rightData.title}</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Patient:</div>
                  <div>{rightData.patient?.name} (MRN: {rightData.patient?.mrn})</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Guideline Evidence:</div>
                  <div>{rightData.evidence?.guidelineName} {rightData.evidence?.guidelineVersion} ({rightData.evidence?.evidenceLevel})</div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Summary Finding:</div>
                  <div style={{ padding: "8px", background: "#f8fafc", borderRadius: "4px", border: "1px solid #e2e8f0" }}>
                    {rightData.summaryCards?.[0]?.value || "No summary card available"}
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: "#64748b" }}>Sign-off State:</div>
                  <div>{rightData.signoff?.reportingClinician ? `Signed by ${rightData.signoff.reportingClinician} (${rightData.signoff.reportingLicense})` : "Unsigned / Draft"}</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "14px 24px",
            background: "#f8fafc",
            borderTop: "1px solid #e2e8f0",
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "7px 18px",
              fontSize: "0.85rem",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#334155",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Close Diff Viewer
          </button>
        </div>
      </div>
    </div>
  );
}

