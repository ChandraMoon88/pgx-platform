import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  Download,
  FileText,
  Printer,
  Sliders,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Building2,
  ArrowRight,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePatient } from "../../context/PatientContext";
import { DRUG_TO_GENE_PRESETS } from "../data/drugToGenePresets";
import { exportDrugToGeneWord } from "./ExportDrugToGeneWord";
import { exportDrugToGenePDF } from "./ExportDrugToGenePDF";
import "./DrugToGeneReport.css";

export default function DrugToGeneReport() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { patientInfo } = usePatient();

  // Find initial preset by query drug or default to Clopidogrel (matching TECTUM.docx)
  const initialPreset = useMemo(() => {
    const queryDrug = (searchParams.get("drug") || "").toLowerCase().trim();
    if (queryDrug) {
      const match = DRUG_TO_GENE_PRESETS.find(
        (p) =>
          p.drugName.toLowerCase().includes(queryDrug) ||
          queryDrug.includes(p.drugName.toLowerCase())
      );
      if (match) return match;
    }
    return DRUG_TO_GENE_PRESETS[0]; // Clopidogrel default
  }, [searchParams]);

  const [selectedPresetId, setSelectedPresetId] = useState(initialPreset.id);
  const [showEditor, setShowEditor] = useState(false);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Institution / Center branding
  const defaultCenter = user?.clinical_center || "TECTUM";
  const defaultClinician = user?.full_name ? `Dr. ${user.full_name}` : "Dr. Harsha Vardhan";

  // Editable report fields
  const [centerName, setCenterName] = useState(defaultCenter);
  const [clinicianName, setClinicianName] = useState(defaultClinician);
  const [reportId, setReportId] = useState("TCT-PGX-2026-001");
  const [patientId, setPatientId] = useState(() => {
    if (patientInfo?.fullName) {
      return `${patientInfo.fullName} (MRN: ${patientInfo.mrn || "PGX-2026-001"})`;
    }
    return "PGX-2026-001 (Synthetic Demo)";
  });
  const [testType, setTestType] = useState("Targeted Pharmacogenomic Assessment");
  const [reportDate, setReportDate] = useState(() => {
    return new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  });

  // Clinical profile
  const [profile, setProfile] = useState({
    drug: initialPreset.drugName,
    gene: initialPreset.associatedGene,
    variant: initialPreset.relevantVariant,
    allele: initialPreset.detectedAllele,
    genotype: initialPreset.genotype,
    phenotype: initialPreset.metabolizerPhenotype,
    activity: initialPreset.predictedActivity,
  });

  const [statusAssessment, setStatusAssessment] = useState(initialPreset.statusAssessment);
  const [mechanismFinding, setMechanismFinding] = useState(initialPreset.mechanismFinding);
  const [clinicalRecommendation, setClinicalRecommendation] = useState(initialPreset.clinicalRecommendation);
  const [concomitantMeds, setConcomitantMeds] = useState(initialPreset.concomitantMeds);

  // Switch preset
  const handleSelectPreset = (presetId) => {
    const found = DRUG_TO_GENE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setSelectedPresetId(presetId);
    setProfile({
      drug: found.drugName,
      gene: found.associatedGene,
      variant: found.relevantVariant,
      allele: found.detectedAllele,
      genotype: found.genotype,
      phenotype: found.metabolizerPhenotype,
      activity: found.predictedActivity,
    });
    setStatusAssessment(found.statusAssessment);
    setMechanismFinding(found.mechanismFinding);
    setClinicalRecommendation(found.clinicalRecommendation);
    setConcomitantMeds(found.concomitantMeds);
  };

  const handleResetToDefault = () => {
    handleSelectPreset("clopidogrel");
    setReportId("TCT-PGX-2026-001");
    setPatientId("PGX-2026-001 (Synthetic Demo)");
    setTestType("Targeted Pharmacogenomic Assessment");
    setCenterName(defaultCenter);
    setClinicianName(defaultClinician);
  };

  // Add concomitant med row
  const handleAddMed = () => {
    setConcomitantMeds((prev) => [
      ...prev,
      {
        name: `Medication ${String.fromCharCode(65 + prev.length)}`,
        gene: "No established actionable association",
        assessment: "🟢 Standard prescribing pathway",
        status: "GREEN",
      },
    ]);
  };

  const handleRemoveMed = (index) => {
    setConcomitantMeds((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateMed = (index, field, value) => {
    setConcomitantMeds((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  // Export Handlers
  const currentReportData = {
    reportId,
    patientId,
    testType,
    reportDate,
    centerName,
    clinicianName,
    concomitantMeds,
    profile,
    statusAssessment,
    mechanismFinding,
    clinicalRecommendation,
  };

  const handleExportWord = async () => {
    try {
      setIsExportingWord(true);
      await exportDrugToGeneWord(currentReportData);
    } catch (err) {
      console.error("Export Word error:", err);
      alert("Failed to export Word file: " + err.message);
    } finally {
      setIsExportingWord(false);
    }
  };

  const handleExportPDF = async () => {
    try {
      setIsExportingPdf(true);
      await exportDrugToGenePDF(currentReportData);
    } catch (err) {
      console.error("Export PDF error:", err);
      alert("Failed to export PDF file: " + err.message);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const isRed = statusAssessment.includes("RED");
  const isOrange = statusAssessment.includes("ORANGE");
  const calloutClass = isRed ? "red" : isOrange ? "orange" : "green";

  return (
    <div className="d2g-wrapper">
      {/* Action Toolbar */}
      <div className="d2g-toolbar">
        <div className="d2g-toolbar-left">
          <label className="d2g-select-lbl">Clinical Preset:</label>
          <select
            className="d2g-select"
            value={selectedPresetId}
            onChange={(e) => handleSelectPreset(e.target.value)}
          >
            {DRUG_TO_GENE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.drugName} ({p.associatedGene}) – {p.trafficLightStatus}
              </option>
            ))}
          </select>
          <button
            className="d2g-btn d2g-btn-outline"
            onClick={() => setShowEditor((prev) => !prev)}
            title="Edit clinical variables, patient demographics and institution branding"
          >
            <Sliders size={15} />
            {showEditor ? "Close Customizer" : "Customize Case"}
          </button>
        </div>

        <div className="d2g-toolbar-actions">
          <button
            className="d2g-btn d2g-btn-primary"
            onClick={handleExportWord}
            disabled={isExportingWord}
            title="Download editable Microsoft Word .docx report matching TECTUM.docx"
          >
            <Download size={15} />
            {isExportingWord ? "Exporting Word..." : "Export Word (.docx)"}
          </button>

          <button
            className="d2g-btn d2g-btn-secondary"
            onClick={handleExportPDF}
            disabled={isExportingPdf}
            title="Download clinical-grade vector PDF report"
          >
            <FileText size={15} />
            {isExportingPdf ? "Exporting PDF..." : "Export PDF (.pdf)"}
          </button>

          <button
            className="d2g-btn d2g-btn-secondary"
            onClick={() => window.print()}
            title="Print report directly from browser"
          >
            <Printer size={15} />
            Print
          </button>

          <button
            className="d2g-btn d2g-btn-secondary"
            onClick={handleResetToDefault}
            title="Reset to TECTUM sample case"
          >
            <RotateCcw size={15} />
            Reset
          </button>
        </div>
      </div>

      {/* Customizer Drawer */}
      {showEditor && (
        <div className="d2g-editor-card">
          <div className="d2g-editor-header">
            <h3>Custom Clinical Case & Diagnostic Centre Parameters</h3>
            <span style={{ fontSize: "0.8rem", color: "#64748b" }}>
              Changes update report preview and Word/PDF export in real-time
            </span>
          </div>

          <div className="d2g-form-grid">
            <div className="d2g-field">
              <label>Diagnostic Center / Hospital</label>
              <input
                type="text"
                value={centerName}
                onChange={(e) => setCenterName(e.target.value)}
                placeholder="e.g. TECTUM / VIJAYA DIAGNOSTIC CENTRE"
              />
            </div>
            <div className="d2g-field">
              <label>Reporting Clinician</label>
              <input
                type="text"
                value={clinicianName}
                onChange={(e) => setClinicianName(e.target.value)}
                placeholder="e.g. Dr. Harsha Vardhan"
              />
            </div>
            <div className="d2g-field">
              <label>Report ID</label>
              <input
                type="text"
                value={reportId}
                onChange={(e) => setReportId(e.target.value)}
              />
            </div>
            <div className="d2g-field">
              <label>Patient ID / Name</label>
              <input
                type="text"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
              />
            </div>
            <div className="d2g-field">
              <label>Test Type</label>
              <input
                type="text"
                value={testType}
                onChange={(e) => setTestType(e.target.value)}
              />
            </div>
            <div className="d2g-field">
              <label>Report Date</label>
              <input
                type="text"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
              />
            </div>
          </div>

          <div className="d2g-form-grid">
            <div className="d2g-field">
              <label>Primary Drug</label>
              <input
                type="text"
                value={profile.drug}
                onChange={(e) => setProfile({ ...profile, drug: e.target.value })}
              />
            </div>
            <div className="d2g-field">
              <label>Gene</label>
              <input
                type="text"
                value={profile.gene}
                onChange={(e) => setProfile({ ...profile, gene: e.target.value })}
              />
            </div>
            <div className="d2g-field">
              <label>Relevant Variant</label>
              <input
                type="text"
                value={profile.variant}
                onChange={(e) => setProfile({ ...profile, variant: e.target.value })}
              />
            </div>
            <div className="d2g-field">
              <label>Detected Allele</label>
              <input
                type="text"
                value={profile.allele}
                onChange={(e) => setProfile({ ...profile, allele: e.target.value })}
              />
            </div>
            <div className="d2g-field">
              <label>Genotype</label>
              <input
                type="text"
                value={profile.genotype}
                onChange={(e) => setProfile({ ...profile, genotype: e.target.value })}
              />
            </div>
            <div className="d2g-field">
              <label>Metabolizer Phenotype</label>
              <input
                type="text"
                value={profile.phenotype}
                onChange={(e) => setProfile({ ...profile, phenotype: e.target.value })}
              />
            </div>
            <div className="d2g-field">
              <label>Predicted Enzyme Activity</label>
              <input
                type="text"
                value={profile.activity}
                onChange={(e) => setProfile({ ...profile, activity: e.target.value })}
              />
            </div>
            <div className="d2g-field">
              <label>Assessment Status Line</label>
              <input
                type="text"
                value={statusAssessment}
                onChange={(e) => setStatusAssessment(e.target.value)}
              />
            </div>
          </div>

          <div className="d2g-field" style={{ marginBottom: 14 }}>
            <label>Genotype Mechanism Finding</label>
            <textarea
              rows={2}
              value={mechanismFinding}
              onChange={(e) => setMechanismFinding(e.target.value)}
            />
          </div>

          <div className="d2g-field" style={{ marginBottom: 18 }}>
            <label>Clinical Recommendation Box</label>
            <textarea
              rows={3}
              value={clinicalRecommendation}
              onChange={(e) => setClinicalRecommendation(e.target.value)}
            />
          </div>

          {/* Concomitant Meds Editor */}
          <div style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <label style={{ fontSize: "0.8rem", fontWeight: 700, color: "#475569" }}>
                PRESCRIPTION SCREENING MEDICATIONS (SECTION 1)
              </label>
              <button
                type="button"
                className="d2g-btn d2g-btn-outline"
                style={{ padding: "4px 8px", fontSize: "0.78rem" }}
                onClick={handleAddMed}
              >
                <Plus size={13} /> Add Prescribed Drug
              </button>
            </div>
            {concomitantMeds.map((med, idx) => (
              <div
                key={idx}
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr 1.2fr 40px",
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <input
                  type="text"
                  placeholder="Prescribed medication"
                  value={med.name}
                  onChange={(e) => handleUpdateMed(idx, "name", e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Associated gene"
                  value={med.gene}
                  onChange={(e) => handleUpdateMed(idx, "gene", e.target.value)}
                />
                <input
                  type="text"
                  placeholder="PGx assessment"
                  value={med.assessment}
                  onChange={(e) => handleUpdateMed(idx, "assessment", e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => handleRemoveMed(idx)}
                  style={{
                    background: "#fee2e2",
                    border: "none",
                    borderRadius: 6,
                    cursor: "pointer",
                    color: "#991b1b",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                  title="Remove"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Report Document Sheet (Visual Match to TECTUM.docx) */}
      <article className="d2g-sheet">
        {/* Header */}
        <div className="d2g-doc-header">
          <div>
            <h1 className="d2g-report-title">
              Pharmacogenomic Drug–Gene Clinical Decision Support Report
            </h1>
            <p className="d2g-report-subtitle">
              Transforming Genetic Information into Personalised Medication Intelligence
            </p>
          </div>
          <div className="d2g-brand-group">
            <div className="d2g-center-title">{centerName || "TECTUM"}</div>
            {clinicianName && (
              <div className="d2g-center-clinician">
                Reporting Clinician: {clinicianName}
              </div>
            )}
          </div>
        </div>

        {/* Metadata Table */}
        <table className="d2g-meta-table">
          <thead>
            <tr>
              <th>Clinical Parameter</th>
              <th>Assessment Record</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Report ID</td>
              <td><strong>{reportId}</strong></td>
            </tr>
            <tr>
              <td>Patient ID</td>
              <td><strong>{patientId}</strong></td>
            </tr>
            <tr>
              <td>Test Type</td>
              <td>{testType}</td>
            </tr>
            <tr>
              <td>Report Date</td>
              <td>{reportDate}</td>
            </tr>
          </tbody>
        </table>

        {/* Section 1: Prescription Screening */}
        <h2 className="d2g-sec-heading">1. Prescription Screening</h2>
        <p className="d2g-sec-narrative">
          The Tectum PGx Intelligence Engine screens prescribed medications against
          established pharmacogenomic drug–gene associations to identify medicines requiring
          genetic assessment.
        </p>
        <table className="d2g-table">
          <thead>
            <tr>
              <th style={{ width: "35%" }}>Prescribed medication</th>
              <th style={{ width: "35%" }}>Associated gene</th>
              <th style={{ width: "30%" }}>PGx assessment</th>
            </tr>
          </thead>
          <tbody>
            {concomitantMeds.map((med, index) => {
              const isAssessRed = (med.assessment || "").includes("🔴") || med.status === "RED";
              const isAssessOrange = (med.assessment || "").includes("🟠") || med.status === "ORANGE";
              const badgeClass = isAssessRed
                ? "d2g-badge-red"
                : isAssessOrange
                ? "d2g-badge-orange"
                : "d2g-badge-green";
              return (
                <tr key={index}>
                  <td><strong>{med.name}</strong></td>
                  <td>{med.gene}</td>
                  <td className={badgeClass}>{med.assessment}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Section 2: Genetic Variant & Patient Profile */}
        <h2 className="d2g-sec-heading">2. Genetic Variant & Patient Profile</h2>
        <table className="d2g-table">
          <thead>
            <tr>
              <th style={{ width: "35%" }}>Parameter</th>
              <th style={{ width: "65%" }}>Illustrative result</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Drug</strong></td>
              <td><strong>{profile.drug}</strong></td>
            </tr>
            <tr>
              <td><strong>Gene</strong></td>
              <td><strong style={{ color: "#2f5496" }}>{profile.gene}</strong></td>
            </tr>
            <tr>
              <td><strong>Relevant variant</strong></td>
              <td>{profile.variant}</td>
            </tr>
            <tr>
              <td><strong>Detected allele</strong></td>
              <td>{profile.allele}</td>
            </tr>
            <tr>
              <td><strong>Genotype</strong></td>
              <td><strong>{profile.genotype}</strong></td>
            </tr>
            <tr>
              <td><strong>Metabolizer phenotype</strong></td>
              <td><strong>{profile.phenotype}</strong></td>
            </tr>
            <tr>
              <td><strong>Predicted enzyme activity</strong></td>
              <td>{profile.activity}</td>
            </tr>
          </tbody>
        </table>

        {/* Section 3: Clinical Decision & Recommendation */}
        <h2 className="d2g-sec-heading">3. Clinical Decision & Recommendation</h2>
        <div className={`d2g-assessment-subhead ${calloutClass}`}>
          {statusAssessment}
        </div>
        <p className="d2g-sec-narrative">{mechanismFinding}</p>
        <div className={`d2g-callout ${calloutClass}`}>
          <span className="d2g-callout-bold">Clinical recommendation:</span>
          {clinicalRecommendation}
        </div>

        {/* Section 4: Traffic-Light Decision Framework */}
        <h2 className="d2g-sec-heading">4. Traffic-Light Decision Framework</h2>
        <table className="d2g-table">
          <thead>
            <tr>
              <th style={{ width: "30%" }}>Status</th>
              <th style={{ width: "40%" }}>Interpretation</th>
              <th style={{ width: "30%" }}>System action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="d2g-badge-green">🟢 GREEN – Proceed</td>
              <td>No actionable PGx concern identified</td>
              <td>Standard prescribing pathway</td>
            </tr>
            <tr>
              <td className="d2g-badge-red">🔴 RED – Avoid / Alternative</td>
              <td>Clinically significant genetic concern</td>
              <td>Consider alternative medication</td>
            </tr>
            <tr>
              <td className="d2g-badge-orange">🟠 ORANGE – Adjust</td>
              <td>Guideline-supported dose modification</td>
              <td>Review adjusted treatment regimen</td>
            </tr>
          </tbody>
        </table>

        {/* Section 5: Scientific Evidence & Validation */}
        <h2 className="d2g-sec-heading">5. Scientific Evidence & Validation</h2>
        <p className="d2g-sec-narrative">The interpretation framework can incorporate:</p>
        <ul className="d2g-bullet-list">
          <li>CPIC clinical pharmacogenomic guidelines.</li>
          <li>PharmGKB drug–gene and variant evidence.</li>
          <li>FDA pharmacogenetic drug-label information.</li>
          <li>Published clinical research and validated allele definitions.</li>
        </ul>
        <div className="d2g-callout notice">
          <span className="d2g-callout-bold">Evidence traceability:</span>
          Each recommendation should retain its supporting guideline, version, evidence
          classification and algorithm version.
        </div>

        {/* Section 6: Final Clinical Summary */}
        <h2 className="d2g-sec-heading">6. Final Clinical Summary</h2>
        <p className="d2g-sec-narrative">
          The Tectum platform translates patient-specific genetic information into actionable
          medication intelligence through a structured workflow:
        </p>

        <div className="d2g-workflow-banner">
          Prescription &nbsp;→&nbsp; Drug–Gene Mapping &nbsp;→&nbsp; Variant Identification &nbsp;→&nbsp; Genotype Interpretation &nbsp;→&nbsp; Clinical Decision &nbsp;→&nbsp; PGx Report
        </div>

        <p className="d2g-sec-narrative">Tectum delivers:</p>
        <ul className="d2g-bullet-list">
          <li>Personalised medication assessment</li>
          <li>Potential adverse-response identification</li>
          <li>Alternative treatment insights</li>
          <li>Evidence-supported recommendations</li>
          <li>Auditable clinical reports</li>
        </ul>

        <div className="d2g-tagline">
          AI-Driven Pharmacogenomics | Precision Medicine | Clinical Decision Support
        </div>

        <div className="d2g-callout notice" style={{ fontSize: "0.82rem", lineHeight: 1.5 }}>
          <span className="d2g-callout-bold">Important Notice:</span>
          This is an illustrative synthetic report, not a real patient test result or
          prescription. Clinical recommendations require verified laboratory genotype data,
          relevant clinical information and review by the treating clinician. A drug without an
          established PGx association is not necessarily free of genetic influence. The
          traffic-light categories are decision-support indicators, not autonomous prescribing
          instructions.
        </div>
      </article>
    </div>
  );
}
