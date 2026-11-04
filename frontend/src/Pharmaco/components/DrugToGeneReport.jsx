import React, { useState, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  UploadCloud,
  FileText,
  Download,
  Printer,
  ChevronLeft,
  RotateCcw,
  Plus,
  Trash2,
  Dna,
  Pill,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Building2,
  Sliders,
  CheckCircle2,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePatient } from "../../context/PatientContext";
import { apiFetch } from "../../api";
import { DRUG_TO_GENE_PRESETS } from "../data/drugToGenePresets";
import { exportDrugToGeneWord } from "./ExportDrugToGeneWord";
import { exportDrugToGenePDF } from "./ExportDrugToGenePDF";
import "./DrugToGeneReport.css";

export default function DrugToGeneReport() {
  const [searchParams] = useSearchParams();
  const { user, token } = useAuth();
  const { patientInfo } = usePatient();
  const fileInputRef = useRef(null);

  // View state: "intake" (clinical screening & prescription input) or "report" (full CDS report)
  const [view, setView] = useState(() => {
    return searchParams.get("view") === "intake" ? "intake" : "report";
  });

  // Active Curated Drug Preset (defaulting to Clopidogrel TECTUM sample)
  const [activePreset, setActivePreset] = useState(() => {
    const qDrug = (searchParams.get("drug") || "").toLowerCase().trim();
    if (qDrug) {
      const match = DRUG_TO_GENE_PRESETS.find(
        (p) =>
          p.drugName.toLowerCase().includes(qDrug) ||
          qDrug.includes(p.drugName.toLowerCase())
      );
      if (match) return match;
    }
    return DRUG_TO_GENE_PRESETS[0]; // Clopidogrel (CYP2C19)
  });

  // Patient & Clinical Center Details
  const defaultCenter = user?.clinical_center || "TECTUM";
  const defaultClinician = user?.full_name ? `Dr. ${user.full_name}` : "Dr. Harsha Vardhan";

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

  // Extracted Prescribed Medications
  const [prescribedMeds, setPrescribedMeds] = useState(activePreset.concomitantMeds);
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [newMedInput, setNewMedInput] = useState("");

  // Pharmacogenomic Variant & Profile
  const [selectedVariant, setSelectedVariant] = useState(activePreset.relevantVariant);
  const [detectedAllele, setDetectedAllele] = useState(activePreset.detectedAllele);
  const [genotype, setGenotype] = useState(activePreset.genotype);
  const [metabolizerPhenotype, setMetabolizerPhenotype] = useState(activePreset.metabolizerPhenotype);
  const [predictedActivity, setPredictedActivity] = useState(activePreset.predictedActivity);

  // Clinical Decision
  const [statusAssessment, setStatusAssessment] = useState(activePreset.statusAssessment);
  const [mechanismFinding, setMechanismFinding] = useState(activePreset.mechanismFinding);
  const [clinicalRecommendation, setClinicalRecommendation] = useState(activePreset.clinicalRecommendation);

  // Export Loading States
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Apply Regimen Preset
  const handleApplyPreset = (preset) => {
    setActivePreset(preset);
    setSelectedVariant(preset.relevantVariant);
    setDetectedAllele(preset.detectedAllele);
    setGenotype(preset.genotype);
    setMetabolizerPhenotype(preset.metabolizerPhenotype);
    setPredictedActivity(preset.predictedActivity);
    setStatusAssessment(preset.statusAssessment);
    setMechanismFinding(preset.mechanismFinding);
    setClinicalRecommendation(preset.clinicalRecommendation);
    setPrescribedMeds(preset.concomitantMeds);
  };

  // Prescription AI OCR Upload
  const handlePrescriptionFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsScanning(true);
    setScanMessage("");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await apiFetch("/api/prescription/analyze", {
        method: "POST",
        body: formData,
      }, token);

      const data = await res.json();
      if (res.ok && data?.Prescription && data.Prescription.length > 0) {
        const extracted = data.Prescription.map((p, i) => {
          const medName = p.MedicineName || `Medicine ${i + 1}`;
          const matchActionable = DRUG_TO_GENE_PRESETS.find((pre) =>
            medName.toLowerCase().includes(pre.drugName.toLowerCase())
          );
          if (matchActionable) {
            return {
              name: `${medName} (${p.Dosage || "Rx"})`,
              gene: matchActionable.associatedGene,
              assessment: matchActionable.trafficLightBadge,
              status: matchActionable.trafficLightStatus,
            };
          }
          return {
            name: `${medName} (${p.Dosage || "Rx"})`,
            gene: "No established actionable association",
            assessment: "🟢 Standard prescribing pathway",
            status: "GREEN",
          };
        });

        setPrescribedMeds(extracted);
        if (data.Patient?.Name) {
          setPatientId(`${data.Patient.Name} (Prescription Intake)`);
        }
        if (data.Doctor?.Name) {
          setClinicianName(`Dr. ${data.Doctor.Name}`);
        }
        setScanMessage(`Recognized ${extracted.length} medications from prescription.`);
      } else {
        setScanMessage("Prescription uploaded. Verify and adjust the recognized medications below.");
      }
    } catch (err) {
      console.warn("Prescription OCR fallback:", err);
      setScanMessage("Prescription image loaded. Please review medications below.");
    } finally {
      setIsScanning(false);
    }
  };

  // Medication list handlers
  const handleAddMed = () => {
    if (!newMedInput.trim()) return;
    const medName = newMedInput.trim();
    const matchActionable = DRUG_TO_GENE_PRESETS.find((pre) =>
      medName.toLowerCase().includes(pre.drugName.toLowerCase())
    );

    const newMedObj = matchActionable
      ? {
          name: medName,
          gene: matchActionable.associatedGene,
          assessment: matchActionable.trafficLightBadge,
          status: matchActionable.trafficLightStatus,
        }
      : {
          name: medName,
          gene: "No established actionable association",
          assessment: "🟢 Standard prescribing pathway",
          status: "GREEN",
        };

    setPrescribedMeds((prev) => [...prev, newMedObj]);
    setNewMedInput("");
  };

  const handleRemoveMed = (index) => {
    setPrescribedMeds((prev) => prev.filter((_, i) => i !== index));
  };

  // Full Report Payload
  const currentReportData = {
    reportId,
    patientId,
    testType,
    reportDate,
    centerName,
    clinicianName,
    concomitantMeds: prescribedMeds,
    profile: {
      drug: activePreset.drugName,
      gene: activePreset.associatedGene,
      variant: selectedVariant,
      allele: detectedAllele,
      genotype: genotype,
      phenotype: metabolizerPhenotype,
      activity: predictedActivity,
    },
    statusAssessment,
    mechanismFinding,
    clinicalRecommendation,
  };

  // Exporters
  const handleExportWord = async () => {
    try {
      setIsExportingWord(true);
      await exportDrugToGeneWord(currentReportData);
    } catch (err) {
      console.error(err);
      alert("Failed to export Word document: " + err.message);
    } finally {
      setIsExportingWord(false);
    }
  };

  const handleExportPDF = async () => {
    try {
      setIsExportingPdf(true);
      await exportDrugToGenePDF(currentReportData);
    } catch (err) {
      console.error(err);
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
      {/* ================= INTAKE & SCREENING VIEW ================= */}
      {view === "intake" && (
        <div>
          {/* Header Banner */}
          <div className="d2g-header-banner">
            <div className="d2g-eyebrow">
              <Pill size={16} />
              <span>Targeted Pharmacogenomics CDS</span>
            </div>
            <h1 className="d2g-header-title">Prescription Screening & Pharmacogenomic Evaluation</h1>
            <p className="d2g-header-desc">
              Screen prescribed medications against CPIC Level A & DPWG pharmacogenomic associations,
              identify actionable drug–gene interactions, and generate an auditable clinical decision support report.
            </p>
          </div>

          {/* Patient Demographics & Clinic Info */}
          <div className="d2g-card">
            <h3 className="d2g-card-title">Patient Profile & Clinical Metadata</h3>
            <p className="d2g-card-subtitle">Demographics and institutional details for the clinical report header.</p>

            <div className="d2g-meta-grid">
              <div className="d2g-field">
                <label>Patient ID / Name</label>
                <input
                  type="text"
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  placeholder="e.g. PGX-2026-001 (Synthetic Demo)"
                />
              </div>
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
            </div>
          </div>

          {/* Prescription Intake & Medication Screening */}
          <div className="d2g-card">
            <h3 className="d2g-card-title">Prescription Intake & Medication Screening</h3>
            <p className="d2g-card-subtitle">
              Upload prescription capture or select an established clinical regimen to parse prescribed medicines.
            </p>

            {/* Upload Dropzone */}
            <div
              className="d2g-upload-box"
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: "none" }}
                accept="image/*,application/pdf"
                onChange={handlePrescriptionFileUpload}
              />
              <UploadCloud className="d2g-upload-icon" />
              <div className="d2g-upload-text">
                {isScanning ? "Scanning Prescription with AI OCR..." : "Upload Prescription Photo or Digital Scan"}
              </div>
              <div className="d2g-upload-subtext">
                Supports camera captures, JPG, PNG, WEBP, or clinical medication orders
              </div>
              {scanMessage && (
                <div style={{ marginTop: "10px", fontSize: "0.85rem", color: "#166534", fontWeight: 700 }}>
                  {scanMessage}
                </div>
              )}
            </div>

            {/* Curated Guideline Regimens */}
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "8px" }}>
              Standard Clinical Regimens:
            </div>
            <div className="d2g-regimen-chips">
              {DRUG_TO_GENE_PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`d2g-regimen-chip ${activePreset.id === p.id ? "active" : ""}`}
                  onClick={() => handleApplyPreset(p)}
                >
                  <Pill size={14} />
                  <span>{p.drugName} Regimen ({p.associatedGene})</span>
                </button>
              ))}
            </div>

            {/* Recognized Medications List */}
            <div className="d2g-intake-meds-box">
              <div className="d2g-intake-meds-head">
                <span className="d2g-intake-meds-title">
                  Prescribed Medications to Screen ({prescribedMeds.length})
                </span>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    type="text"
                    placeholder="Add prescribed drug..."
                    value={newMedInput}
                    onChange={(e) => setNewMedInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleAddMed()}
                    style={{
                      padding: "4px 10px",
                      fontSize: "0.82rem",
                      border: "1px solid #cbd5e1",
                      borderRadius: "6px",
                    }}
                  />
                  <button
                    type="button"
                    className="d2g-btn d2g-btn-secondary"
                    style={{ padding: "4px 10px", fontSize: "0.8rem" }}
                    onClick={handleAddMed}
                  >
                    <Plus size={13} /> Add
                  </button>
                </div>
              </div>

              {prescribedMeds.map((med, idx) => (
                <div key={idx} className="d2g-intake-med-row">
                  <div className="d2g-intake-med-left">
                    <Pill size={15} color="#475569" />
                    <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "#0f172a" }}>{med.name}</span>
                    <span style={{ fontSize: "0.78rem", color: "#64748b" }}>{med.gene}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span
                      style={{
                        fontSize: "0.82rem",
                        fontWeight: 700,
                        color: med.status === "RED" ? "#991b1b" : med.status === "ORANGE" ? "#9a3412" : "#166534",
                      }}
                    >
                      {med.assessment}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveMed(idx)}
                      style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer" }}
                      title="Remove"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Target Pharmacogenomic Variant & Lab Call */}
            <div className="d2g-genomic-params-box">
              <h4 style={{ margin: "0 0 10px 0", fontSize: "0.9rem", color: "#0f172a" }}>
                Target Pharmacogene & Laboratory Genotype:
              </h4>
              <div className="d2g-genomic-grid">
                <div className="d2g-field">
                  <label>Primary Drug</label>
                  <input
                    type="text"
                    value={activePreset.drugName}
                    readOnly
                    style={{ background: "#f1f5f9" }}
                  />
                </div>
                <div className="d2g-field">
                  <label>Associated Gene</label>
                  <input
                    type="text"
                    value={activePreset.associatedGene}
                    readOnly
                    style={{ background: "#f1f5f9", fontWeight: 700, color: "#2f5496" }}
                  />
                </div>
                <div className="d2g-field">
                  <label>Relevant Variant</label>
                  <input
                    type="text"
                    value={selectedVariant}
                    onChange={(e) => setSelectedVariant(e.target.value)}
                  />
                </div>
                <div className="d2g-field">
                  <label>Detected Allele</label>
                  <input
                    type="text"
                    value={detectedAllele}
                    onChange={(e) => setDetectedAllele(e.target.value)}
                  />
                </div>
                <div className="d2g-field">
                  <label>Genotype</label>
                  <input
                    type="text"
                    value={genotype}
                    onChange={(e) => setGenotype(e.target.value)}
                  />
                </div>
                <div className="d2g-field">
                  <label>Metabolizer Phenotype</label>
                  <input
                    type="text"
                    value={metabolizerPhenotype}
                    onChange={(e) => setMetabolizerPhenotype(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="d2g-intake-actions">
              <button
                type="button"
                className="d2g-btn d2g-btn-outline"
                onClick={() => setView("report")}
              >
                View Current Report
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-primary"
                onClick={() => {
                  setView("report");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Generate Clinical Decision Support Report <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= FINAL CLINICAL REPORT VIEW (TECTUM.docx) ================= */}
      {view === "report" && (
        <div>
          {/* Action Toolbar */}
          <div className="d2g-toolbar">
            <div className="d2g-toolbar-left">
              <span style={{ fontSize: "0.95rem", fontWeight: 800, color: "#2f5496" }}>
                Pharmacogenomic CDS Report: {activePreset.drugName} ({activePreset.associatedGene})
              </span>
              <span style={{ fontSize: "0.78rem", padding: "3px 8px", background: "#eff6ff", color: "#1d4ed8", borderRadius: "12px", fontWeight: 700 }}>
                CPIC {activePreset.cpicLevel}
              </span>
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
                onClick={() => setView("intake")}
                title="Modify prescription medications or clinical parameters"
              >
                <Sliders size={15} />
                Modify Case
              </button>

              <button
                className="d2g-btn d2g-btn-secondary"
                onClick={() => {
                  handleApplyPreset(DRUG_TO_GENE_PRESETS[0]);
                  setView("intake");
                }}
                title="Start a new screening intake"
              >
                <RotateCcw size={15} />
                New Intake
              </button>
            </div>
          </div>

          {/* Main Clinical Report Document Sheet (Matches TECTUM.docx) */}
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
                {prescribedMeds.map((med, index) => {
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
                  <td><strong>{activePreset.drugName}</strong></td>
                </tr>
                <tr>
                  <td><strong>Gene</strong></td>
                  <td><strong style={{ color: "#2f5496" }}>{activePreset.associatedGene}</strong></td>
                </tr>
                <tr>
                  <td><strong>Relevant variant</strong></td>
                  <td>{selectedVariant}</td>
                </tr>
                <tr>
                  <td><strong>Detected allele</strong></td>
                  <td>{detectedAllele}</td>
                </tr>
                <tr>
                  <td><strong>Genotype</strong></td>
                  <td><strong>{genotype}</strong></td>
                </tr>
                <tr>
                  <td><strong>Metabolizer phenotype</strong></td>
                  <td><strong>{metabolizerPhenotype}</strong></td>
                </tr>
                <tr>
                  <td><strong>Predicted enzyme activity</strong></td>
                  <td>{predictedActivity}</td>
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
      )}
    </div>
  );
}
