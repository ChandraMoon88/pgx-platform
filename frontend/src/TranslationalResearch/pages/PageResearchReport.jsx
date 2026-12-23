import React, { useState } from "react";
import {
  Download,
  Printer,
  Copy,
  RefreshCw,
  CheckCircle,
  AlertTriangle,
  Award,
  Layers,
  ArrowRight
} from "lucide-react";
import { MODULES_METADATA } from "../data/translationalData";
import { analyzeModule } from "../services/translationalApi";

function StrengthMeter({ score = 3 }) {
  const s = Math.max(1, Math.min(5, Number(score) || 3));
  return (
    <div className="tr-strength-meter" title={`Evidence strength: ${s}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`tr-meter-dot ${i <= s ? "active" : ""}`}
        />
      ))}
      <span className="tr-meter-num">{s}/5</span>
    </div>
  );
}

export default function PageResearchReport({
  dossier,
  result,
  allResults = {},
  onSaveResult
}) {
  const meta = MODULES_METADATA.report;
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const data = result?.data;

  const handleGenerateReport = async () => {
    const hasInputs = Boolean(
      (dossier?.name && dossier.name.trim()) ||
      (dossier?.indication && dossier.indication.trim()) ||
      allResults?.target ||
      allResults?.ddi ||
      allResults?.dgi ||
      allResults?.pkpd ||
      allResults?.safety
    );
    if (!hasInputs) {
      alert("No inputs provided. Please enter compound details in the Compound Dossier or run an analysis before generating the research report.");
      return;
    }
    setIsGenerating(true);
    const res = await analyzeModule("report", { dossier, inputs: allResults }, dossier);
    onSaveResult("report", res);
    setIsGenerating(false);
  };

  const SIMULATION_DISCLAIMER = "Research simulation - illustrative only, not for clinical decisions";

  const handleCopyMarkdown = () => {
    if (!data) return;
    const md = `> **Notice:** ${SIMULATION_DISCLAIMER}\n\n# ${data.title || "Translational Research Report"}\n\n## Executive Summary\n${data.executive_summary || ""}\n\n## Key Findings\n${(data.key_findings || []).map((kf) => `- ${kf}`).join("\n")}\n`;
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportJson = () => {
    const payload = { disclaimer: SIMULATION_DISCLAIMER, ...(result || data) };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `research_report_${(dossier?.name || "compound").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="tr-module-page tr-report-page">
      <div className="tr-report-toolbar no-print">
        <div className="tr-report-toolbar-left">
          <div className="tr-page-kicker">{meta.kicker}</div>
          <h1 className="tr-page-title">{meta.title}</h1>
        </div>
        <div className="tr-report-toolbar-right">
          {data && (
            <>
              <button
                type="button"
                className="tr-toolbar-btn"
                onClick={handleCopyMarkdown}
              >
                <Copy size={14} />
                <span>{copied ? "Copied!" : "Copy Markdown"}</span>
              </button>
              <button
                type="button"
                className="tr-toolbar-btn"
                onClick={() => window.print()}
              >
                <Printer size={14} />
                <span>Print Report</span>
              </button>
              <button
                type="button"
                className="tr-toolbar-btn"
                onClick={handleExportJson}
              >
                <Download size={14} />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                className="tr-btn-primary"
                disabled={isGenerating}
                onClick={handleGenerateReport}
              >
                <RefreshCw size={14} className={isGenerating ? "animate-spin" : ""} />
                <span>{isGenerating ? "Synthesizing Dossier..." : "Refresh Synthesis"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      <p className="tr-page-lede no-print">{meta.lede}</p>

      {data && (
        <div className="tr-report-document">
          <div
            data-testid="translational-report-disclaimer"
            role="alert"
            style={{
              marginBottom: "14px",
              padding: "10px 14px",
              borderRadius: "8px",
              backgroundColor: "#fffbeb",
              border: "1px solid #f59e0b",
              color: "#92400e",
              fontWeight: 700,
              fontSize: "0.85rem",
            }}
          >
            {SIMULATION_DISCLAIMER}
          </div>
          <header className="tr-doc-header">
            <div className="tr-doc-kicker">CONFIDENTIAL CLINICAL PHARMACOLOGY SYNTHESIS</div>
            <h2 className="tr-doc-main-title">
              {data.title || `${dossier?.name || "Compound"} Translational Research Intelligence Report`}
            </h2>
            <div className="tr-doc-meta-row">
              <span><strong>Subject:</strong> {dossier?.name || "Compound"} ({dossier?.code || "TCT-REF"})</span>
              <span><strong>Stage:</strong> {dossier?.stage || "Preclinical / Phase 1"}</span>
              <span><strong>Indication:</strong> {dossier?.indication || "Proposed Indication"}</span>
              <span><strong>Engine:</strong> Translational Intelligence Engine</span>
              <span><strong>Date:</strong> {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</span>
            </div>
          </header>

          <section className="tr-doc-section">
            <h3 className="tr-doc-section-title">Executive Summary</h3>
            <div className="tr-executive-summary-box">
              <p>{data.executive_summary}</p>
            </div>
          </section>

          <section className="tr-doc-section">
            <h3 className="tr-doc-section-title">
              <span className="tr-doc-num">6.1</span> Key Findings Across Programme
            </h3>
            <div className="tr-key-findings-grid">
              {(data.key_findings || []).map((kf, idx) => (
                <div key={idx} className="tr-finding-card">
                  <span className="tr-finding-idx">0{idx + 1}</span>
                  <p>{kf}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="tr-doc-section">
            <h3 className="tr-doc-section-title">
              <span className="tr-doc-num">6.2</span> Evidence Map
            </h3>
            <p className="tr-section-sub">Translational confidence rating across key research dimensions.</p>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Evidence Domain</th>
                    <th>Strength Score</th>
                    <th>Source Classification</th>
                    <th>Translational Assessment</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.evidence_map || []).map((em, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{em.domain}</td>
                      <td>
                        <StrengthMeter score={em.score || (em.strength === "strong" ? 5 : 4)} />
                      </td>
                      <td>
                        <span className="tr-badge neutral">{em.source || (em.strength === "strong" ? "High Confidence" : "Validated")}</span>
                      </td>
                      <td className="text-slate-700">{em.assessment || em.finding}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-doc-section">
            <h3 className="tr-doc-section-title">
              <span className="tr-doc-num">6.3</span> Research Gaps &amp; Data Needs
            </h3>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Identified Knowledge Gap</th>
                    <th>Development Impact</th>
                    <th>Recommended Study</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.research_gaps || []).map((rg, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{rg.domain || "Clinical Pharmacology"}</td>
                      <td>{rg.gap}</td>
                      <td className="text-amber-800 font-medium">{rg.impact || rg.why_it_matters || "Moderate"}</td>
                      <td className="text-slate-700">{rg.study || "Prospective clinical trial"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-doc-section">
            <h3 className="tr-doc-section-title">
              <span className="tr-doc-num">6.4</span> Testable Hypotheses
            </h3>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Scientific Hypothesis</th>
                    <th>Experimental Test</th>
                    <th>Success Criterion</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.hypotheses || []).map((h, idx) => (
                    <tr key={idx}>
                      <td className="font-mono text-emerald-900 font-bold">H{idx + 1}</td>
                      <td className="font-semibold text-slate-900">{h.hypothesis}</td>
                      <td>{h.test || h.experiment || "Clinical assay"}</td>
                      <td className="text-emerald-800 font-medium">{h.criterion || h.rationale || "Statistically significant biomarker response"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-doc-section">
            <h3 className="tr-doc-section-title">
              <span className="tr-doc-num">6.5</span> Integrated Risk Register
            </h3>
            <p className="tr-section-sub">Prioritised risks evaluated by clinical severity and likelihood.</p>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Risk Identification</th>
                    <th>Impact</th>
                    <th>Likelihood</th>
                    <th>Risk Rating</th>
                    <th>Mitigation &amp; Surveillance Strategy</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.risk_register || []).map((rr, idx) => {
                    const isHigh = String(rr.impact).toLowerCase().includes("high") || String(rr.likelihood).toLowerCase().includes("high");
                    return (
                      <tr key={idx}>
                        <td className="font-semibold text-emerald-900">{rr.risk}</td>
                        <td>{rr.impact}</td>
                        <td>{rr.likelihood}</td>
                        <td>
                          <span className={`tr-level-badge ${isHigh ? "high" : "moderate"}`}>
                            {isHigh ? "High Priority" : "Manageable"}
                          </span>
                        </td>
                        <td>{rr.mitigation}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-doc-section">
            <h3 className="tr-doc-section-title">
              <span className="tr-doc-num">6.6</span> Strategic Development Considerations
            </h3>
            <div className="tr-notes-block full">
              <ul className="tr-bullet-list">
                {(Array.isArray(data.development_considerations)
                  ? data.development_considerations
                  : [data.development_considerations]
                ).filter(Boolean).map((dc, idx) => (
                  <li key={idx}>{dc}</li>
                ))}
              </ul>
            </div>
          </section>

          <section className="tr-doc-section">
            <h3 className="tr-doc-section-title">
              <span className="tr-doc-num">6.7</span> Actionable Next Steps
            </h3>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Step #</th>
                    <th>Recommended Activity</th>
                    <th>Phase / Timing</th>
                    <th>Priority</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.next_steps || []).map((ns, idx) => (
                    <tr key={idx}>
                      <td className="font-mono text-emerald-900 font-bold">0{idx + 1}</td>
                      <td className="font-semibold text-slate-900">{ns.activity || ns.action}</td>
                      <td>{ns.timing}</td>
                      <td>
                        <span className={`tr-level-badge ${String(ns.priority).toLowerCase() === "high" ? "high" : "moderate"}`}>
                          {ns.priority || "High"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {isGenerating && !data && (
        <div className="tr-card" style={{ padding: "48px 30px", textAlign: "center" }}>
          <RefreshCw size={36} color="#059669" className="animate-spin" style={{ margin: "0 auto 16px" }} />
          <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#0f172a", marginBottom: "8px" }}>
            Synthesizing Integrated Research Report...
          </h3>
          <p style={{ fontSize: "0.88rem", color: "#64748b", maxWidth: "560px", margin: "0 auto" }}>
            Consolidating findings from target biology, drug interactions, pharmacogenomics, PK/PD parameters, and toxicology risks across all completed analyses.
          </p>
        </div>
      )}

      {!data && !isGenerating && (
        <div className="tr-card" style={{ padding: "40px 30px", textAlign: "center" }}>
          <Award size={36} color="#059669" style={{ margin: "0 auto 12px" }} />
          <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#0f172a", marginBottom: "8px" }}>
            Integrated Research Report
          </h3>
          <p style={{ fontSize: "0.88rem", color: "#64748b", maxWidth: "560px", margin: "0 auto 20px" }}>
            The research report consolidates target biology, drug interactions, pharmacogenomics, PK/PD simulations, and toxicology risks into a cohesive executive dossier. Click below to synthesize the programme report.
          </p>
          <button
            type="button"
            className="tr-btn-primary"
            disabled={isGenerating}
            onClick={handleGenerateReport}
            style={{ margin: "0 auto" }}
          >
            <RefreshCw size={15} className={isGenerating ? "animate-spin" : ""} />
            <span>{isGenerating ? "Synthesizing Dossier..." : "Synthesize Research Report"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
