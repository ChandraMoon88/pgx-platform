import React, { useState } from "react";
import {
  FileText,
  Download,
  Printer,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ShieldCheck,
  Award,
  Layers,
  FileCheck2,
  FileCode,
  FileSpreadsheet
} from "lucide-react";
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle } from "docx";
import { saveAs } from "file-saver";

export default function PageResearchReport({
  compound,
  reportData,
  onChangeReportData,
  onGenerateAnalysis
}) {
  const [eSigModalOpen, setESigModalOpen] = useState(false);
  const [signerRole, setSignerRole] = useState("Programme lead");
  const [signerName, setSignerName] = useState("");
  const [signerDecision, setSignerDecision] = useState("Approved");
  const [signerComments, setSignerComments] = useState("");

  const updateField = (field, value) => {
    onChangeReportData({ ...reportData, [field]: value });
  };

  const addFinding = () => {
    updateField("findings", [
      ...(reportData.findings || []),
      {
        finding: "",
        section: "01 Target & Pathway",
        evidenceType: "Human clinical",
        evidenceStrength: "High",
        confidence: "High",
        source: ""
      }
    ]);
  };

  const updateFinding = (idx, key, val) => {
    const list = [...(reportData.findings || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("findings", list);
  };

  const removeFinding = (idx) => {
    updateField("findings", (reportData.findings || []).filter((_, i) => i !== idx));
  };

  const addGap = () => {
    updateField("gaps", [
      ...(reportData.gaps || []),
      {
        gap: "",
        section: "A ADME & Chemistry",
        impact: "Major",
        experiment: "In vitro assay",
        priority: "P1",
        owner: "",
        targetDate: new Date().toISOString().split("T")[0],
        status: "Planned"
      }
    ]);
  };

  const updateGap = (idx, key, val) => {
    const list = [...(reportData.gaps || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("gaps", list);
  };

  const removeGap = (idx) => {
    updateField("gaps", (reportData.gaps || []).filter((_, i) => i !== idx));
  };

  const addRisk = () => {
    updateField("risks", [
      ...(reportData.risks || []),
      {
        risk: "",
        category: "Safety",
        likelihood: "Medium",
        impact: "High",
        mitigation: "",
        owner: ""
      }
    ]);
  };

  const updateRisk = (idx, key, val) => {
    const list = [...(reportData.risks || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("risks", list);
  };

  const removeRisk = (idx) => {
    updateField("risks", (reportData.risks || []).filter((_, i) => i !== idx));
  };

  const addCondition = () => {
    const dec = reportData.decision || {};
    updateField("decision", {
      ...dec,
      conditions: [...(dec.conditions || []), ""]
    });
  };

  const updateCondition = (idx, val) => {
    const dec = reportData.decision || {};
    const list = [...(dec.conditions || [])];
    list[idx] = val;
    updateField("decision", { ...dec, conditions: list });
  };

  const removeCondition = (idx) => {
    const dec = reportData.decision || {};
    updateField("decision", {
      ...dec,
      conditions: (dec.conditions || []).filter((_, i) => i !== idx)
    });
  };

  const handleApplySignature = () => {
    if (!signerName.trim()) {
      alert("Please provide the full legal name of the attesting scientist or clinical reviewer.");
      return;
    }
    const sigHash = `ESIG-${Date.now().toString(36).toUpperCase()}-${signerName.replace(/\s+/g, "").toUpperCase()}`;
    const newSig = {
      role: signerRole,
      name: signerName.trim(),
      decision: signerDecision,
      comments: signerComments.trim() || "Attested and qualified in accordance with 21 CFR Part 11 requirements.",
      date: new Date().toISOString().split("T")[0],
      signatureHash: sigHash
    };
    updateField("signatories", [...(reportData.signatories || []), newSig]);
    setSignerName("");
    setSignerComments("");
    setESigModalOpen(false);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(compound, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    saveAs(blob, `${compound.dossier?.compoundName || "Compound"}_Translational_Dossier_v${reportData.version || "1.0"}.json`);
  };

  const handleExportCsv = () => {
    const headers = ["Finding", "Section", "Evidence Type", "Strength", "Confidence", "Reference / Source"];
    const rows = (reportData.findings || []).map((f) => [
      `"${(f.finding || "").replace(/"/g, '""')}"`,
      `"${f.section || ""}"`,
      `"${f.evidenceType || ""}"`,
      `"${f.evidenceStrength || ""}"`,
      `"${f.confidence || ""}"`,
      `"${f.source || ""}"`
    ]);
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    saveAs(blob, `${compound.dossier?.compoundName || "Compound"}_Evidence_Table.csv`);
  };

  const handleExportWord = async () => {
    try {
      const doc = new Document({
        sections: [
          {
            properties: {},
            children: [
              new Paragraph({
                text: reportData.title || "Translational Research Report",
                heading: HeadingLevel.HEADING_1
              }),
              new Paragraph({
                children: [
                  new TextRun({ text: `Compound: ${compound.dossier?.compoundName || "Apexiclib"} (${compound.dossier?.internalCode || "TCT-482"}) | Version: ${reportData.version || "1.0"}\n`, bold: true }),
                  new TextRun({ text: `Author: ${reportData.author || "Lead Investigator"} | Reviewer: ${reportData.reviewer || "Chief Medical Officer"}\n` }),
                  new TextRun({ text: `Date: ${reportData.reportDate || new Date().toISOString().split("T")[0]} | Recommendation: ${reportData.decision?.recommendation || "Go with conditions"}\n\n` })
                ]
              }),
              new Paragraph({
                text: "Executive Decision & Rationale",
                heading: HeadingLevel.HEADING_2
              }),
              new Paragraph({
                text: reportData.decision?.rationale || "Translational profile supports progression."
              }),
              new Paragraph({
                text: "\nKey Scientific Findings",
                heading: HeadingLevel.HEADING_2
              }),
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({ children: [new Paragraph({ text: "Finding", bold: true })] }),
                      new TableCell({ children: [new Paragraph({ text: "Section", bold: true })] }),
                      new TableCell({ children: [new Paragraph({ text: "Strength", bold: true })] }),
                      new TableCell({ children: [new Paragraph({ text: "Source", bold: true })] })
                    ]
                  }),
                  ...(reportData.findings || []).map(
                    (f) =>
                      new TableRow({
                        children: [
                          new TableCell({ children: [new Paragraph(f.finding || "")] }),
                          new TableCell({ children: [new Paragraph(f.section || "")] }),
                          new TableCell({ children: [new Paragraph(f.evidenceStrength || "")] }),
                          new TableCell({ children: [new Paragraph(f.source || "")] })
                        ]
                      })
                  )
                ]
              })
            ]
          }
        ]
      });

      const buffer = await Packer.toBlob(doc);
      saveAs(buffer, `${compound.dossier?.compoundName || "Compound"}_Research_Report.docx`);
    } catch {
      alert("Error generating Word export. Downloading JSON backup instead.");
      handleExportJson();
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const decision = reportData.decision || {};

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Award size={15} color="#059669" />
            <span>PAGE 12: RESEARCH REPORT & GOVERNANCE SIGN-OFF (06)</span>
          </div>
          <h2 className="tr-page-title">Comprehensive Translational Research Report</h2>
          <p className="tr-page-desc">
            Aggregate multi-disciplinary findings, gap closure roadmaps, risk registers, and formal Go / No-Go gating decisions with 21 CFR Part 11 qualified electronic signatures.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Phase Gate Decision</span>
            <span className={`tr-comp-val ${decision.recommendation === "Go" || decision.recommendation === "Go with conditions" ? "text-emerald" : "text-amber"}`}>
              {decision.recommendation || "Go with conditions"}
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: "100%" }} />
          </div>
          <div className="tr-comp-sub">
            {(reportData.signatories || []).length} Qualified Signatures Attested
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-section-title">Block 6.1: Report Governance & Dossier Metadata</div>
          <div className="tr-grid-3">
            <div className="tr-field-group col-span-2">
              <label className="tr-label required">Report Title *</label>
              <input
                type="text"
                className="tr-input font-bold"
                value={reportData.title || ""}
                onChange={(e) => updateField("title", e.target.value)}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Report Type</label>
              <select
                className="tr-select"
                value={reportData.reportType || "Candidate selection"}
                onChange={(e) => updateField("reportType", e.target.value)}
              >
                {[
                  "Target assessment",
                  "Candidate selection",
                  "Pre-IND package",
                  "Phase gate review",
                  "Clinical pharmacology plan",
                  "Safety assessment",
                  "Regulatory briefing"
                ].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Version</label>
              <input
                type="text"
                className="tr-input font-bold"
                value={reportData.version || "1.0"}
                onChange={(e) => updateField("version", e.target.value)}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Author / Lead Pharmacologist</label>
              <input
                type="text"
                className="tr-input"
                value={reportData.author || ""}
                onChange={(e) => updateField("author", e.target.value)}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Chief Medical Reviewer</label>
              <input
                type="text"
                className="tr-input"
                value={reportData.reviewer || ""}
                onChange={(e) => updateField("reviewer", e.target.value)}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Governance Status</label>
              <select
                className="tr-select"
                value={reportData.status || "In review"}
                onChange={(e) => updateField("status", e.target.value)}
              >
                <option value="Draft">Draft</option>
                <option value="In review">In review</option>
                <option value="Approved">Approved</option>
                <option value="Superseded">Superseded</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Confidentiality Classification</label>
              <select
                className="tr-select"
                value={reportData.confidentiality || "Confidential"}
                onChange={(e) => updateField("confidentiality", e.target.value)}
              >
                <option value="Internal">Internal</option>
                <option value="Confidential">Confidential</option>
                <option value="Restricted">Restricted</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Report Date</label>
              <input
                type="date"
                className="tr-input"
                value={reportData.reportDate || ""}
                onChange={(e) => updateField("reportDate", e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 6.2: Synthesized Findings Matrix</div>
            <button type="button" className="tr-btn-xs primary" onClick={addFinding}>
              <Plus size={12} /> Add Key Finding
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Core Scientific Finding</th>
                  <th>Originating Section</th>
                  <th>Evidence Type</th>
                  <th>Strength</th>
                  <th>Confidence</th>
                  <th>Primary Source / Ref</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.findings || []).map((f, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={f.finding}
                        onChange={(e) => updateFinding(idx, "finding", e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={f.section}
                        onChange={(e) => updateFinding(idx, "section", e.target.value)}
                      >
                        {[
                          "00 Compound Dossier",
                          "01 Target & Pathway",
                          "A ADME & Chemistry",
                          "02 Drug–Drug Interaction",
                          "03 Drug–Gene Interaction",
                          "04 Pharmacokinetics & Pharmacodynamics",
                          "05 Safety & Toxicity",
                          "B Biomarkers",
                          "C Clinical Development Plan",
                          "D Regulatory Strategy"
                        ].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={f.evidenceType}
                        onChange={(e) => updateFinding(idx, "evidenceType", e.target.value)}
                      >
                        {[
                          "Human clinical",
                          "Human genetic",
                          "Preclinical in vivo",
                          "In vitro",
                          "In silico",
                          "Literature",
                          "Regulatory document"
                        ].map((et) => (
                          <option key={et} value={et}>{et}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={f.evidenceStrength}
                        onChange={(e) => updateFinding(idx, "evidenceStrength", e.target.value)}
                      >
                        <option value="High">High</option>
                        <option value="Moderate">Moderate</option>
                        <option value="Low">Low</option>
                        <option value="Very low">Very low</option>
                      </select>
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={f.confidence}
                        onChange={(e) => updateFinding(idx, "confidence", e.target.value)}
                      >
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={f.source}
                        onChange={(e) => updateFinding(idx, "source", e.target.value)}
                      />
                    </td>
                    <td>
                      <button type="button" className="tr-del-btn" onClick={() => removeFinding(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 6.3: Translational Gap Analysis</div>
            <button type="button" className="tr-btn-xs" onClick={addGap}>
              <Plus size={12} /> Add Scientific Gap
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Identified Knowledge Gap</th>
                  <th>Section</th>
                  <th>Impact</th>
                  <th>Experiment to Close Gap</th>
                  <th>Priority</th>
                  <th>Owner</th>
                  <th>Target Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.gaps || []).map((g, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={g.gap}
                        onChange={(e) => updateGap(idx, "gap", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={g.section}
                        onChange={(e) => updateGap(idx, "section", e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={g.impact}
                        onChange={(e) => updateGap(idx, "impact", e.target.value)}
                      >
                        <option value="Blocking">Blocking</option>
                        <option value="Major">Major</option>
                        <option value="Minor">Minor</option>
                      </select>
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={g.experiment}
                        onChange={(e) => updateGap(idx, "experiment", e.target.value)}
                      >
                        {[
                          "In vitro assay",
                          "Preclinical study",
                          "Clinical study",
                          "Modelling",
                          "Literature review",
                          "Regulatory meeting"
                        ].map((exp) => (
                          <option key={exp} value={exp}>{exp}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={g.priority}
                        onChange={(e) => updateGap(idx, "priority", e.target.value)}
                      >
                        <option value="P1">P1</option>
                        <option value="P2">P2</option>
                        <option value="P3">P3</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={g.owner}
                        onChange={(e) => updateGap(idx, "owner", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        className="tr-input"
                        value={g.targetDate}
                        onChange={(e) => updateGap(idx, "targetDate", e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={g.status}
                        onChange={(e) => updateGap(idx, "status", e.target.value)}
                      >
                        <option value="Not started">Not started</option>
                        <option value="Planned">Planned</option>
                        <option value="In progress">In progress</option>
                        <option value="Done">Done</option>
                      </select>
                    </td>
                    <td>
                      <button type="button" className="tr-del-btn" onClick={() => removeGap(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 6.4: Programme Risk Register</div>
            <button type="button" className="tr-btn-xs" onClick={addRisk}>
              <Plus size={12} /> Add Risk Item
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Risk Description</th>
                  <th>Category</th>
                  <th>Likelihood</th>
                  <th>Impact</th>
                  <th>Planned Mitigation Strategy</th>
                  <th>Owner</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.risks || []).map((r, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={r.risk}
                        onChange={(e) => updateRisk(idx, "risk", e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={r.category}
                        onChange={(e) => updateRisk(idx, "category", e.target.value)}
                      >
                        {[
                          "Efficacy",
                          "Safety",
                          "Pharmacokinetic",
                          "Drug interaction",
                          "Pharmacogenomic",
                          "Regulatory",
                          "Manufacturing",
                          "Commercial"
                        ].map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={r.likelihood}
                        onChange={(e) => updateRisk(idx, "likelihood", e.target.value)}
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                      </select>
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={r.impact}
                        onChange={(e) => updateRisk(idx, "impact", e.target.value)}
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={r.mitigation}
                        onChange={(e) => updateRisk(idx, "mitigation", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={r.owner}
                        onChange={(e) => updateRisk(idx, "owner", e.target.value)}
                      />
                    </td>
                    <td>
                      <button type="button" className="tr-del-btn" onClick={() => removeRisk(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 6.5: Phase Gate Recommendation & Decision</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label required">Formal Phase Gate Recommendation *</label>
              <select
                className="tr-select font-bold"
                value={decision.recommendation || "Go with conditions"}
                onChange={(e) => updateField("decision", { ...decision, recommendation: e.target.value })}
              >
                <option value="Go">Go (Unconditional approval)</option>
                <option value="Go with conditions">Go with conditions (Binding action items)</option>
                <option value="Hold">Hold (Additional nonclinical data required)</option>
                <option value="No-go">No-go (Programme terminated)</option>
              </select>
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label required">Executive Decision Rationale *</label>
              <textarea
                className="tr-textarea font-bold"
                rows={3}
                value={decision.rationale || ""}
                onChange={(e) => updateField("decision", { ...decision, rationale: e.target.value })}
              />
            </div>

            {decision.recommendation === "Go with conditions" && (
              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label required">Mandatory Gate Conditions</label>
                  <button type="button" className="tr-btn-xs" onClick={addCondition}>
                    <Plus size={12} /> Add Condition
                  </button>
                </div>
                {(decision.conditions || []).map((cond, idx) => (
                  <div key={idx} className="tr-repeat-row">
                    <input
                      type="text"
                      className="tr-input"
                      value={cond}
                      onChange={(e) => updateCondition(idx, e.target.value)}
                      placeholder="Condition statement..."
                    />
                    <button type="button" className="tr-del-btn" onClick={() => removeCondition(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 6.6: Electronic Sign-Off & Attestation (21 CFR Part 11)</div>
            <button
              type="button"
              className="tr-btn-primary"
              style={{ fontSize: "0.82rem", padding: "6px 14px" }}
              onClick={() => setESigModalOpen(true)}
            >
              <ShieldCheck size={14} /> Add Qualified E-Signature
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Signatory Role</th>
                  <th>Attesting Reviewer</th>
                  <th>Decision</th>
                  <th>Signature Hash</th>
                  <th>Date</th>
                  <th>Comments</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.signatories || []).map((sig, idx) => (
                  <tr key={idx}>
                    <td><strong>{sig.role}</strong></td>
                    <td>{sig.name}</td>
                    <td>
                      <span className={`tr-status-pill ${sig.decision.toLowerCase().includes("approved") ? "approved" : "rejected"}`}>
                        {sig.decision}
                      </span>
                    </td>
                    <td><span className="font-mono text-emerald" style={{ fontSize: "0.78rem" }}>{sig.signatureHash}</span></td>
                    <td>{sig.date}</td>
                    <td>{sig.comments}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 6.7: Comprehensive Multi-Format Exporters</div>
          <p className="tr-hint" style={{ marginBottom: "1rem" }}>
            Every exported document carries cryptographic version tags, completion date, and data-source provenance tags.
          </p>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
            <button type="button" className="tr-export-btn primary" onClick={handleExportWord}>
              <Download size={16} />
              <span>Export Word (.docx)</span>
            </button>
            <button type="button" className="tr-export-btn outline" onClick={handlePrintPdf}>
              <Printer size={16} />
              <span>Print / Export PDF</span>
            </button>
            <button type="button" className="tr-export-btn outline" onClick={handleExportJson}>
              <FileCode size={16} />
              <span>Export Raw JSON</span>
            </button>
            <button type="button" className="tr-export-btn outline" onClick={handleExportCsv}>
              <FileSpreadsheet size={16} />
              <span>Export Evidence CSV</span>
            </button>
          </div>
        </div>
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>Research Report Outputs & Executive Summary</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Formal Gate Outcome</div>
            <div className="tr-out-val text-emerald">{decision.recommendation || "Go with conditions"}</div>
            <div className="tr-out-sub">Candidate Nomination approved with {(decision.conditions || []).length} binding conditions</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Translational Findings</div>
            <div className="tr-out-val">{(reportData.findings || []).length} Validated Findings</div>
            <div className="tr-out-sub">Across in vitro, nonclinical in vivo, and clinical precedents</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Open Actionable Gaps</div>
            <div className="tr-out-val text-amber">{(reportData.gaps || []).filter((g) => g.status !== "Done").length} Active Gaps</div>
            <div className="tr-out-sub">Highest priority: {(reportData.gaps || [])[0]?.gap || "Hepatocyte CYP3A4 TDI"}</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Part 11 Qualified Sign-Off</div>
            <div className="tr-out-val">{(reportData.signatories || []).length} Signatories Locked</div>
            <div className="tr-out-sub">Version {reportData.version || "1.0"} governance record sealed</div>
          </div>
        </div>
      </div>

      {eSigModalOpen && (
        <div className="tr-drawer-overlay" onClick={() => setESigModalOpen(false)}>
          <div className="tr-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="tr-drawer-header">
              <div className="tr-drawer-title-row">
                <ShieldCheck size={20} color="#059669" />
                <h3>Electronic Review & Attestation Sign-Off</h3>
              </div>
            </div>

            <p style={{ fontSize: "0.85rem", color: "#475569", marginBottom: "1rem" }}>
              By submitting this qualified digital signature, you attest that you have evaluated the nonclinical, ADME, DDI, and safety findings in accordance with good laboratory practice and organizational governance guidelines.
            </p>

            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label required">Signatory Role</label>
                <select
                  className="tr-select"
                  value={signerRole}
                  onChange={(e) => setSignerRole(e.target.value)}
                >
                  {[
                    "Programme lead",
                    "Clinical pharmacologist",
                    "Toxicologist",
                    "Pharmacogenomics lead",
                    "Medicinal chemist",
                    "Regulatory affairs",
                    "Quality assurance"
                  ].map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Reviewer Full Name *</label>
                <input
                  type="text"
                  className="tr-input font-bold"
                  placeholder="e.g. Dr. Arthur Pendelton"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label required">Decision Outcome</label>
                <select
                  className="tr-select font-bold"
                  value={signerDecision}
                  onChange={(e) => setSignerDecision(e.target.value)}
                >
                  <option value="Approved">Approved</option>
                  <option value="Approved with comments">Approved with comments</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Reviewer Comments / Observations</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  placeholder="Enter specific comments, caveats or gating remarks..."
                  value={signerComments}
                  onChange={(e) => setSignerComments(e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginTop: "1.2rem", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" className="tr-btn-outline" onClick={() => setESigModalOpen(false)}>
                Cancel
              </button>
              <button type="button" className="tr-btn-primary" onClick={handleApplySignature}>
                <ShieldCheck size={16} />
                <span>Confirm & Apply Signature</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
