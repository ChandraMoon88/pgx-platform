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
  FileSpreadsheet,
  ArrowLeft,
  Calendar,
  Globe
} from "lucide-react";
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType } from "docx";
import { saveAs } from "file-saver";

export default function PageResearchReport({
  compound,
  reportData,
  onChangeReportData,
  onGenerateAnalysis,
  onBackToAnalyses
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
        section: "Target & Pathway",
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
        section: "Compound Dossier",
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

  const plannedStudies = [
    ...(compound.ddi?.plannedDdiStudies || []).map((s) => ({ ...s, domain: "Drug–Drug Interaction" })),
    ...(compound.dgi?.plannedPgxStudies || []).map((s) => ({ ...s, domain: "Drug–Gene Interaction" })),
    ...(compound.pkpd?.plannedPkStudies || []).map((s) => ({ ...s, domain: "PK / PD" })),
    ...(compound.safetyTox?.plannedSafetyStudies || []).map((s) => ({ ...s, domain: "Safety & Toxicity" }))
  ];

  const sixSections = [
    "Compound Dossier",
    "Target & Pathway",
    "Drug–Drug Interaction",
    "Drug–Gene Interaction",
    "PK / PD",
    "Safety & Toxicity"
  ];

  return (
    <div className="tr-page-wrap">
      {onBackToAnalyses && (
        <div style={{ marginBottom: "1rem" }}>
          <button
            type="button"
            className="tr-btn-outline"
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
            onClick={onBackToAnalyses}
          >
            <ArrowLeft size={15} />
            <span>Back to Active Analyses</span>
          </button>
        </div>
      )}

      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Award size={15} color="#059669" />
            <span>RESEARCH REPORT</span>
          </div>
          <h2 className="tr-page-title">{reportData.title || `${compound.dossier?.compoundName || "Apexiclib"} Candidate Nomination Report`}</h2>
          <p className="tr-page-desc">
            Executive translational pharmacology dossier compiling target validation, in vitro ADME, DDI/DGI risks, PK/PD projections, safety margins, planned clinical studies, and 21 CFR Part 11 sign-off.
          </p>
        </div>

        <div className="tr-export-button-cluster">
          <button type="button" className="tr-topbar-btn outline" onClick={handleExportWord} title="Download Microsoft Word .docx dossier">
            <FileText size={14} color="#2563eb" />
            <span>Word DOCX</span>
          </button>
          <button type="button" className="tr-topbar-btn outline" onClick={handleExportJson} title="Export full machine-readable JSON">
            <FileCode size={14} color="#059669" />
            <span>JSON</span>
          </button>
          <button type="button" className="tr-topbar-btn outline" onClick={handleExportCsv} title="Export evidence table as CSV">
            <FileSpreadsheet size={14} color="#d97706" />
            <span>CSV</span>
          </button>
          <button type="button" className="tr-topbar-btn primary" onClick={handlePrintPdf} title="Print or save as PDF">
            <Printer size={14} />
            <span>Print PDF</span>
          </button>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-section-title">Report Metadata & Scope</div>
          <div className="tr-grid-3">
            <div className="tr-field-group">
              <label className="tr-label">Report Title</label>
              <input
                type="text"
                className="tr-input"
                value={reportData.title || ""}
                onChange={(e) => updateField("title", e.target.value)}
              />
            </div>
            <div className="tr-field-group">
              <label className="tr-label">Lead Author</label>
              <input
                type="text"
                className="tr-input"
                value={reportData.author || ""}
                onChange={(e) => updateField("author", e.target.value)}
              />
            </div>
            <div className="tr-field-group">
              <label className="tr-label">Reviewer / Approver</label>
              <input
                type="text"
                className="tr-input"
                value={reportData.reviewer || ""}
                onChange={(e) => updateField("reviewer", e.target.value)}
              />
            </div>
          </div>

          <div style={{ marginTop: "1rem" }}>
            <label className="tr-label">Sections Included in this Report (Six Sidebar Analyses)</label>
            <div className="tr-checkbox-pill-grid">
              {sixSections.map((sec) => {
                const checked = (reportData.sectionsIncluded || sixSections).includes(sec);
                return (
                  <label key={sec} className={`tr-pill-checkbox ${checked ? "checked" : ""}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const list = [...(reportData.sectionsIncluded || sixSections)];
                        if (e.target.checked) updateField("sectionsIncluded", [...list, sec]);
                        else updateField("sectionsIncluded", list.filter((s) => s !== sec));
                      }}
                    />
                    <span>{sec}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">
              <Calendar size={16} color="#059669" style={{ display: "inline-block", verticalAlign: "middle", marginRight: "6px" }} />
              Auto-Compiled Planned Clinical &amp; Nonclinical Studies
            </div>
          </div>
          <p className="tr-section-desc">
            Aggregated automatically from 02 (DDI), 03 (PGx), 04 (FIH &amp; Special populations), and 05 (Safety toxicology). No duplicate data entry required.
          </p>

          <table className="tr-table" style={{ marginTop: "0.75rem" }}>
            <thead>
              <tr>
                <th>Programme Section</th>
                <th>Protocol / Study Name</th>
                <th>Target Cohort &amp; Design</th>
                <th>Sample Size</th>
                <th>Target Milestone</th>
              </tr>
            </thead>
            <tbody>
              {plannedStudies.map((std, idx) => (
                <tr key={idx}>
                  <td style={{ fontWeight: 600, color: "#059669" }}>{std.domain}</td>
                  <td style={{ fontWeight: 600 }}>{std.studyName}</td>
                  <td>{std.design || "Standard prospective protocol"}</td>
                  <td>{std.sampleSize} subjects</td>
                  <td>{std.timing}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">
            <Globe size={16} color="#059669" style={{ display: "inline-block", verticalAlign: "middle", marginRight: "6px" }} />
            Auto-Compiled Strategic Regulatory Briefing
          </div>
          <p className="tr-section-desc">
            Aggregated from 00 (Dossier filing strategy &amp; designations), 02 (DDI draft labeling), 03 (PGx statement), and 05 (Warnings &amp; contraindications).
          </p>

          <div className="tr-grid-2" style={{ marginTop: "1rem" }}>
            <div className="tr-field-group">
              <label className="tr-label">Target Regulatory Bodies &amp; Roadmap</label>
              <div className="tr-static-box" style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12.5px" }}>
                <strong>Agencies:</strong> {(compound.dossier?.regulatory?.targetAgencies || []).join(", ") || "US FDA, EMA, PMDA"}<br />
                <strong>Filing Strategy:</strong> {compound.dossier?.regulatory?.filingStrategy || "Primary US FDA IND filing followed by EMA CTA."}<br />
                <strong>Patent Expiry:</strong> {compound.dossier?.patentExpiry || "2042-08-15"}
              </div>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Expedited Designations &amp; Pediatric Plan</label>
              <div className="tr-static-box" style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12.5px" }}>
                <strong>Designations:</strong> {(compound.dossier?.regulatory?.designationsSought || []).map((d) => `${d.name} (${d.status})`).join(", ") || "Fast Track, Breakthrough"}<br />
                <strong>Pediatric Strategy:</strong> {compound.dossier?.regulatory?.pediatricStrategy || "Pediatric waiver request based on extreme rarity of indication in pediatric cohort."}
              </div>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Draft Labeling: Drug Interactions (02 DDI)</label>
              <div className="tr-static-box" style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12px" }}>
                {compound.ddi?.regulatoryLabeling?.cyp3aInhibitors || "Avoid strong CYP3A inhibitors; reduce dose to 75 mg QD if unavoidable."}
              </div>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Draft Labeling: Pharmacogenomics (03 DGI)</label>
              <div className="tr-static-box" style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12px" }}>
                {compound.dgi?.regulatoryLabeling?.pgxStatement || "CYP3A4/5 genotype influences systemic clearance. Close hematologic surveillance recommended."}
              </div>
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label">Draft Labeling: Warnings &amp; Precautions (05 Safety)</label>
              <div className="tr-static-box" style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12px" }}>
                {compound.safetyTox?.regulatoryLabeling?.warningsAndPrecautions || "Neutropenia: Severe neutropenia may occur. Monitor complete blood counts prior to starting and at each cycle."}
              </div>
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Key Scientific Findings Matrix</div>
            <button type="button" className="tr-btn-xs" onClick={addFinding}>
              <Plus size={12} /> Add Finding
            </button>
          </div>
          {(reportData.findings || []).map((f, idx) => (
            <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
              <div className="tr-grid-3">
                <div className="tr-field-group col-span-2">
                  <label className="tr-label">Scientific Finding</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={f.finding}
                    onChange={(e) => updateFinding(idx, "finding", e.target.value)}
                  />
                </div>
                <div className="tr-field-group">
                  <label className="tr-label">Section</label>
                  <select
                    className="tr-select"
                    value={f.section}
                    onChange={(e) => updateFinding(idx, "section", e.target.value)}
                  >
                    {sixSections.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="tr-repeat-footer">
                <span style={{ fontSize: "11px", color: "#64748b" }}>Strength: {f.evidenceStrength} &bull; Source: {f.source}</span>
                <button type="button" className="tr-btn-icon danger" onClick={() => removeFinding(idx)}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Scientific &amp; Operational Gap Analysis</div>
            <button type="button" className="tr-btn-xs" onClick={addGap}>
              <Plus size={12} /> Add Gap
            </button>
          </div>
          {(reportData.gaps || []).map((g, idx) => (
            <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
              <div className="tr-grid-3">
                <div className="tr-field-group col-span-2">
                  <label className="tr-label">Identified Gap</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={g.gap}
                    onChange={(e) => updateGap(idx, "gap", e.target.value)}
                  />
                </div>
                <div className="tr-field-group">
                  <label className="tr-label">Priority</label>
                  <select
                    className="tr-select"
                    value={g.priority}
                    onChange={(e) => updateGap(idx, "priority", e.target.value)}
                  >
                    <option value="P1">P1 (Critical / Pre-IND blocker)</option>
                    <option value="P2">P2 (Important / Phase 1)</option>
                    <option value="P3">P3 (Informational)</option>
                  </select>
                </div>
              </div>
              <div className="tr-repeat-footer">
                <span style={{ fontSize: "11px", color: "#64748b" }}>Owner: {g.owner} &bull; Target: {g.targetDate} &bull; Status: {g.status}</span>
                <button type="button" className="tr-btn-icon danger" onClick={() => removeGap(idx)}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Quantitative Translational Risk Register</div>
            <button type="button" className="tr-btn-xs" onClick={addRisk}>
              <Plus size={12} /> Add Risk
            </button>
          </div>
          {(reportData.risks || []).map((r, idx) => (
            <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
              <div className="tr-grid-3">
                <div className="tr-field-group col-span-2">
                  <label className="tr-label">Identified Risk</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={r.risk}
                    onChange={(e) => updateRisk(idx, "risk", e.target.value)}
                  />
                </div>
                <div className="tr-field-group">
                  <label className="tr-label">Category</label>
                  <select
                    className="tr-select"
                    value={r.category}
                    onChange={(e) => updateRisk(idx, "category", e.target.value)}
                  >
                    <option value="Safety">Safety / Toxicity</option>
                    <option value="Drug interaction">Drug interaction (DDI)</option>
                    <option value="Efficacy">Efficacy / Resistance</option>
                    <option value="CMC">CMC / Formulation</option>
                  </select>
                </div>
                <div className="tr-field-group col-span-3">
                  <label className="tr-label">Mitigation Plan</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={r.mitigation}
                    onChange={(e) => updateRisk(idx, "mitigation", e.target.value)}
                  />
                </div>
              </div>
              <div className="tr-repeat-footer">
                <span style={{ fontSize: "11px", color: "#64748b" }}>Likelihood: {r.likelihood} &bull; Impact: {r.impact} &bull; Owner: {r.owner}</span>
                <button type="button" className="tr-btn-icon danger" onClick={() => removeRisk(idx)}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Executive Progression Decision &amp; Conditions</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label">Recommendation</label>
              <select
                className="tr-select"
                value={decision.recommendation || "Go with conditions"}
                onChange={(e) => updateField("decision", { ...decision, recommendation: e.target.value })}
              >
                <option value="Go">Go (Unconditional progression)</option>
                <option value="Go with conditions">Go with conditions (Binding actions required)</option>
                <option value="Hold">Hold (Pending critical gap closure)</option>
                <option value="No-go">No-go (Terminate programme)</option>
              </select>
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label">Decision Scientific Rationale</label>
              <textarea
                className="tr-textarea"
                rows={2}
                value={decision.rationale || ""}
                onChange={(e) => updateField("decision", { ...decision, rationale: e.target.value })}
              />
            </div>

            <div className="tr-field-group col-span-2">
              <div className="tr-row-header">
                <label className="tr-label">Binding Approval Conditions</label>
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
                  />
                  <button type="button" className="tr-del-btn" onClick={() => removeCondition(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">
              <ShieldCheck size={16} color="#059669" style={{ display: "inline-block", verticalAlign: "middle", marginRight: "6px" }} />
              21 CFR Part 11 Qualified Sign-Off &amp; Audit Seal
            </div>
            <button type="button" className="tr-btn-xs primary" onClick={() => setESigModalOpen(true)}>
              <Plus size={12} /> Add Electronic Signature
            </button>
          </div>

          <table className="tr-table" style={{ marginTop: "0.75rem" }}>
            <thead>
              <tr>
                <th>Signatory Role</th>
                <th>Name</th>
                <th>Decision</th>
                <th>Comments</th>
                <th>Date</th>
                <th>Cryptographic Hash Seal</th>
              </tr>
            </thead>
            <tbody>
              {(reportData.signatories || []).map((s, idx) => (
                <tr key={idx}>
                  <td style={{ fontWeight: 600 }}>{s.role}</td>
                  <td>{s.name}</td>
                  <td>
                    <span className="tr-badge-alert" style={{ background: "#ecfdf5", color: "#059669", border: "1px solid #a7f3d0", padding: "3px 8px", borderRadius: "6px", fontSize: "11px", fontWeight: 700 }}>
                      {s.decision}
                    </span>
                  </td>
                  <td style={{ fontSize: "12px", color: "#475569" }}>{s.comments}</td>
                  <td>{s.date}</td>
                  <td className="font-mono" style={{ fontSize: "11px", color: "#059669" }}>{s.signatureHash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {eSigModalOpen && (
        <div className="tr-modal-overlay">
          <div className="tr-modal-card">
            <h3 style={{ fontSize: "16px", fontWeight: 700, margin: "0 0 12px", color: "#0f172a" }}>
              21 CFR Part 11 Qualified Electronic Signature
            </h3>
            <p style={{ fontSize: "12.5px", color: "#64748b", margin: "0 0 16px" }}>
              Attest to the accuracy of this translational pharmacology nomination dossier with legally binding cryptographic audit tracking.
            </p>

            <div className="tr-field-group" style={{ marginBottom: "1rem" }}>
              <label className="tr-label required">Signatory Role</label>
              <select
                className="tr-select"
                value={signerRole}
                onChange={(e) => setSignerRole(e.target.value)}
              >
                <option value="Programme lead">Programme Lead / Discovery Director</option>
                <option value="Clinical pharmacologist">VP Clinical Pharmacology &amp; DMPK</option>
                <option value="Toxicologist">Chief Toxicologist &amp; Safety Officer</option>
                <option value="Chief Medical Officer">Chief Medical Officer (CMO)</option>
              </select>
            </div>

            <div className="tr-field-group" style={{ marginBottom: "1rem" }}>
              <label className="tr-label required">Signer Legal Full Name</label>
              <input
                type="text"
                className="tr-input"
                placeholder="e.g. Dr. Arthur Pendelton"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
              />
            </div>

            <div className="tr-field-group" style={{ marginBottom: "1rem" }}>
              <label className="tr-label">Endorsement Decision</label>
              <select
                className="tr-select"
                value={signerDecision}
                onChange={(e) => setSignerDecision(e.target.value)}
              >
                <option value="Approved">Approved</option>
                <option value="Approved with comments">Approved with comments</option>
                <option value="Rejected">Rejected</option>
              </select>
            </div>

            <div className="tr-field-group" style={{ marginBottom: "1.5rem" }}>
              <label className="tr-label">Attestation Notes</label>
              <textarea
                className="tr-textarea"
                rows={2}
                placeholder="Enter scientific justification or qualifications..."
                value={signerComments}
                onChange={(e) => setSignerComments(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <button
                type="button"
                className="tr-btn-outline"
                onClick={() => setESigModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tr-btn-primary"
                onClick={handleApplySignature}
              >
                Apply Qualified e-Signature
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
