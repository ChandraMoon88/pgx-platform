import React, { useState, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  UploadCloud,
  FileText,
  Download,
  Printer,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Plus,
  Trash2,
  Dna,
  Pill,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Building2,
  Activity,
  Layers,
  FileCheck2,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePatient } from "../../context/PatientContext";
import { apiFetch } from "../../api";
import { DRUG_TO_GENE_PRESETS } from "../data/drugToGenePresets";
import { exportDrugToGeneWord } from "./ExportDrugToGeneWord";
import { exportDrugToGenePDF } from "./ExportDrugToGenePDF";
import "./DrugToGeneReport.css";

const STEPS = [
  { key: "prescription", number: 1, label: "Prescription" },
  { key: "mapping", number: 2, label: "Drug–Gene Mapping" },
  { key: "variant", number: 3, label: "Variant Identification" },
  { key: "interpretation", number: 4, label: "Genotype Interpretation" },
  { key: "decision", number: 5, label: "Clinical Decision" },
  { key: "report", number: 6, label: "PGx Report" },
];

export default function DrugToGeneReport() {
  const [searchParams] = useSearchParams();
  const { user, token } = useAuth();
  const { patientInfo } = usePatient();
  const fileInputRef = useRef(null);

  // Workflow current step: starts at prescription
  const [currentStep, setCurrentStep] = useState(() => {
    return searchParams.get("step") || "prescription";
  });

  // Active Preset (defaulting to Clopidogrel TECTUM demo)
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
    return DRUG_TO_GENE_PRESETS[0]; // Clopidogrel
  });

  // Patient & Clinical Profile (Step 1)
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

  // Extracted Prescription Medications (Step 1 -> Step 2)
  const [prescribedMeds, setPrescribedMeds] = useState([
    { name: "Drug A (Atorvastatin 40mg)", gene: "No established actionable association", assessment: "🟢 Standard prescribing pathway", status: "GREEN" },
    { name: "Drug B (Metoprolol 50mg)", gene: "No established actionable association", assessment: "🟢 Standard prescribing pathway", status: "GREEN" },
    { name: "Drug C (Aspirin 81mg)", gene: "No established actionable association", assessment: "🟢 Standard prescribing pathway", status: "GREEN" },
    { name: "Clopidogrel 75mg (Drug D)", gene: "CYP2C19", assessment: "🔴 Genetic assessment required", status: "RED" },
  ]);

  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [newMedInput, setNewMedInput] = useState("");

  // Variant & Genotype State (Step 3 & 4)
  const [selectedVariant, setSelectedVariant] = useState(activePreset.relevantVariant);
  const [detectedAllele, setDetectedAllele] = useState(activePreset.detectedAllele);
  const [genotype, setGenotype] = useState(activePreset.genotype);
  const [metabolizerPhenotype, setMetabolizerPhenotype] = useState(activePreset.metabolizerPhenotype);
  const [predictedActivity, setPredictedActivity] = useState(activePreset.predictedActivity);

  // Clinical Decision State (Step 5)
  const [statusAssessment, setStatusAssessment] = useState(activePreset.statusAssessment);
  const [mechanismFinding, setMechanismFinding] = useState(activePreset.mechanismFinding);
  const [clinicalRecommendation, setClinicalRecommendation] = useState(activePreset.clinicalRecommendation);

  // Exporters Loading state
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Switch Preset Handler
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

  // Prescription OCR Scanner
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
          // Check if matches known CPIC actionable drugs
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
        setScanMessage(`Extracted ${extracted.length} medications from prescription successfully.`);
      } else {
        setScanMessage(data.detail || "Prescription uploaded. No medications detected automatically. You can add them below.");
      }
    } catch (err) {
      console.warn("OCR API fallback:", err);
      setScanMessage("Prescription image loaded. Please verify the extracted medications below.");
    } finally {
      setIsScanning(false);
    }
  };

  // Manual Meds Manipulation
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

  // Compile final report data object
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

  const handleExportWord = async () => {
    try {
      setIsExportingWord(true);
      await exportDrugToGeneWord(currentReportData);
    } catch (err) {
      console.error(err);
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
      console.error(err);
      alert("Failed to export PDF file: " + err.message);
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Step indices
  const currentStepObj = STEPS.find((s) => s.key === currentStep) || STEPS[0];
  const stepIdx = STEPS.findIndex((s) => s.key === currentStep);

  const goToStep = (stepKey) => {
    setCurrentStep(stepKey);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="d2g-wrapper">
      {/* 6-Step Clinical Stepper Bar */}
      <div className="d2g-stepper">
        {STEPS.map((s, idx) => {
          const isCurrent = s.key === currentStep;
          const isDone = idx < stepIdx;
          return (
            <React.Fragment key={s.key}>
              <button
                type="button"
                className={`d2g-step-item ${isCurrent ? "active" : ""} ${isDone ? "completed" : ""}`}
                onClick={() => goToStep(s.key)}
              >
                <div className="d2g-step-circle">
                  {isDone ? <CheckCircle2 size={14} /> : s.number}
                </div>
                <span className="d2g-step-label">{s.label}</span>
              </button>
              {idx < STEPS.length - 1 && <span className="d2g-step-arrow">→</span>}
            </React.Fragment>
          );
        })}
      </div>

      {/* ================= STEP 1: PRESCRIPTION UPLOAD & INTAKE ================= */}
      {currentStep === "prescription" && (
        <div className="d2g-card">
          <div className="d2g-card-head">
            <div className="d2g-card-title-group">
              <h2>Step 1: Prescription Intake & Patient Baseline Profile</h2>
              <p>Upload a clinical prescription photo/document or select a standard clinical regimen.</p>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-primary"
                onClick={() => goToStep("mapping")}
              >
                Proceed to Drug–Gene Mapping <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* Patient Baseline Fields */}
          <div className="d2g-patient-meta-grid">
            <div className="d2g-meta-field">
              <label>Patient ID / Name</label>
              <input
                type="text"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
              />
            </div>
            <div className="d2g-meta-field">
              <label>Diagnostic Center / Hospital</label>
              <input
                type="text"
                value={centerName}
                onChange={(e) => setCenterName(e.target.value)}
              />
            </div>
            <div className="d2g-meta-field">
              <label>Attending Clinician</label>
              <input
                type="text"
                value={clinicianName}
                onChange={(e) => setClinicianName(e.target.value)}
              />
            </div>
            <div className="d2g-meta-field">
              <label>Report ID</label>
              <input
                type="text"
                value={reportId}
                onChange={(e) => setReportId(e.target.value)}
              />
            </div>
          </div>

          {/* Prescription Dropzone */}
          <div
            className="d2g-upload-dropzone"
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
            <div className="d2g-upload-title">
              {isScanning ? "Scanning Prescription with AI OCR..." : "Click to Upload Prescription Image / Scan"}
            </div>
            <div className="d2g-upload-subtitle">
              Supports JPEG, PNG, WEBP prescription photos or clinical medication slips
            </div>
            {scanMessage && (
              <div style={{ marginTop: "10px", fontSize: "0.85rem", color: "#166534", fontWeight: 700 }}>
                {scanMessage}
              </div>
            )}
          </div>

          {/* Quick-Select Clinical Sample Prescriptions */}
          <div className="d2g-samples-bar">
            <div className="d2g-samples-title">Or Quick-Load Guideline Clinical Regimens:</div>
            <div className="d2g-sample-chips">
              {DRUG_TO_GENE_PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`d2g-sample-chip ${activePreset.id === p.id ? "active" : ""}`}
                  onClick={() => handleApplyPreset(p)}
                >
                  <Pill size={14} />
                  <span>{p.drugName} Regimen ({p.associatedGene})</span>
                </button>
              ))}
            </div>
          </div>

          {/* Extracted Prescribed Medications List */}
          <div className="d2g-meds-box">
            <div className="d2g-meds-header">
              <span className="d2g-meds-title">
                Recognized Prescribed Medications ({prescribedMeds.length})
              </span>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="text"
                  placeholder="Add another medication..."
                  value={newMedInput}
                  onChange={(e) => setNewMedInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddMed()}
                  style={{
                    padding: "4px 8px",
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
              <div key={idx} className="d2g-med-row">
                <div className="d2g-med-info">
                  <Pill size={16} color="#475569" />
                  <span className="d2g-med-name">{med.name}</span>
                  <span className="d2g-med-tag">{med.gene}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span
                    style={{
                      fontSize: "0.8rem",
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
                    title="Remove medication"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Navigation Bar */}
          <div className="d2g-nav-bar">
            <span style={{ fontSize: "0.85rem", color: "#64748b" }}>
              Next step will cross-reference extracted drugs against CPIC/PharmGKB PGx targets.
            </span>
            <button
              type="button"
              className="d2g-btn d2g-btn-primary"
              onClick={() => goToStep("mapping")}
            >
              Proceed to Drug–Gene Mapping <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ================= STEP 2: DRUG TO GENE MAPPING ================= */}
      {currentStep === "mapping" && (
        <div className="d2g-card">
          <div className="d2g-card-head">
            <div className="d2g-card-title-group">
              <h2>Step 2: Drug-to-Gene Mapping & Prescription Screening</h2>
              <p>The PGx Intelligence Engine screens prescribed medications against established drug–gene associations.</p>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => goToStep("prescription")}
              >
                <ChevronLeft size={16} /> Back to Prescription
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-primary"
                onClick={() => goToStep("variant")}
              >
                Proceed to Variant Identification <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <p className="d2g-sec-narrative" style={{ marginBottom: "16px" }}>
            The Tectum PGx Intelligence Engine screens prescribed medications against
            established pharmacogenomic drug–gene associations to identify medicines requiring
            genetic assessment.
          </p>

          {/* Table 1: Prescription Screening Table */}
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

          {/* Actionable Drug Identification Callout */}
          <div className="d2g-actionable-card">
            <div className="d2g-actionable-header">
              <AlertTriangle size={20} />
              <span>Target Pharmacogene Flagged for Evaluation: {activePreset.associatedGene}</span>
            </div>
            <p style={{ margin: 0, fontSize: "0.88rem", color: "#7f1d1d", lineHeight: 1.5 }}>
              <strong>{activePreset.drugName}</strong> exhibits an actionable CPIC {activePreset.cpicLevel} pharmacogenomic
              interaction with <strong>{activePreset.associatedGene}</strong>. Advancing to variant identification will
              determine patient-specific alleles and loss-of-function status.
            </p>
          </div>

          {/* Navigation Bar */}
          <div className="d2g-nav-bar">
            <button
              type="button"
              className="d2g-btn d2g-btn-secondary"
              onClick={() => goToStep("prescription")}
            >
              <ChevronLeft size={16} /> Back to Prescription
            </button>
            <button
              type="button"
              className="d2g-btn d2g-btn-primary"
              onClick={() => goToStep("variant")}
            >
              Proceed to Variant Identification <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ================= STEP 3: VARIANT IDENTIFICATION ================= */}
      {currentStep === "variant" && (
        <div className="d2g-card">
          <div className="d2g-card-head">
            <div className="d2g-card-title-group">
              <h2>Step 3: Variant Identification from Genes</h2>
              <p>Identify candidate single-nucleotide polymorphisms (SNPs) and loss-of-function alleles for {activePreset.associatedGene}.</p>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => goToStep("mapping")}
              >
                <ChevronLeft size={16} /> Back to Mapping
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-primary"
                onClick={() => goToStep("interpretation")}
              >
                Proceed to Genotype Interpretation <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div className="d2g-param-grid">
            <div className="d2g-param-card">
              <div className="d2g-param-label">Target Drug</div>
              <div className="d2g-param-val" style={{ color: "#2563eb" }}>{activePreset.drugName}</div>
              <div className="d2g-param-desc">{activePreset.drugClass}</div>
            </div>

            <div className="d2g-param-card">
              <div className="d2g-param-label">Target Pharmacogene</div>
              <div className="d2g-param-val" style={{ color: "#2f5496" }}>{activePreset.associatedGene}</div>
              <div className="d2g-param-desc">CPIC {activePreset.cpicLevel} Therapeutic Guideline</div>
            </div>

            <div className="d2g-param-card">
              <div className="d2g-param-label">Relevant Genomic Variant</div>
              <div className="d2g-param-val">{selectedVariant}</div>
              <div className="d2g-param-desc">Candidate SNP marker</div>
            </div>

            <div className="d2g-param-card">
              <div className="d2g-param-label">Detected Allele</div>
              <div className="d2g-param-val" style={{ color: "#991b1b" }}>{detectedAllele}</div>
              <div className="d2g-param-desc">Loss-of-function variant allele</div>
            </div>
          </div>

          {/* Variant Selector Form */}
          <div style={{ background: "#f8fafc", padding: "16px 20px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
            <h4 style={{ margin: "0 0 10px 0", fontSize: "0.9rem", color: "#0f172a" }}>
              Adjust or Verify Laboratory Variant Call:
            </h4>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                  Variant Identifier (rsID)
                </label>
                <input
                  type="text"
                  value={selectedVariant}
                  onChange={(e) => setSelectedVariant(e.target.value)}
                  style={{ width: "100%", padding: "8px", marginTop: "4px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                  Detected Star Allele
                </label>
                <input
                  type="text"
                  value={detectedAllele}
                  onChange={(e) => setDetectedAllele(e.target.value)}
                  style={{ width: "100%", padding: "8px", marginTop: "4px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                />
              </div>
            </div>
          </div>

          {/* Navigation Bar */}
          <div className="d2g-nav-bar">
            <button
              type="button"
              className="d2g-btn d2g-btn-secondary"
              onClick={() => goToStep("mapping")}
            >
              <ChevronLeft size={16} /> Back to Mapping
            </button>
            <button
              type="button"
              className="d2g-btn d2g-btn-primary"
              onClick={() => goToStep("interpretation")}
            >
              Proceed to Genotype Interpretation <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ================= STEP 4: GENOTYPE INTERPRETATION ================= */}
      {currentStep === "interpretation" && (
        <div className="d2g-card">
          <div className="d2g-card-head">
            <div className="d2g-card-title-group">
              <h2>Step 4: Genotype Interpretation & Patient Profile</h2>
              <p>Translate identified alleles into a diploid diplotype, metabolizer phenotype, and predicted enzyme activity score.</p>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => goToStep("variant")}
              >
                <ChevronLeft size={16} /> Back to Variant
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-primary"
                onClick={() => goToStep("decision")}
              >
                Proceed to Clinical Decision <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* Table 2: Genetic Variant & Patient Profile Table */}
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
                <td><strong style={{ color: "#991b1b" }}>{metabolizerPhenotype}</strong></td>
              </tr>
              <tr>
                <td><strong>Predicted enzyme activity</strong></td>
                <td>{predictedActivity}</td>
              </tr>
            </tbody>
          </table>

          {/* Genotype Edit Fields */}
          <div style={{ background: "#f8fafc", padding: "16px 20px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
            <h4 style={{ margin: "0 0 10px 0", fontSize: "0.9rem", color: "#0f172a" }}>
              Modify Diplotype or Phenotype Classification:
            </h4>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px" }}>
              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b" }}>Genotype</label>
                <input
                  type="text"
                  value={genotype}
                  onChange={(e) => setGenotype(e.target.value)}
                  style={{ width: "100%", padding: "7px", marginTop: "3px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b" }}>Metabolizer Phenotype</label>
                <input
                  type="text"
                  value={metabolizerPhenotype}
                  onChange={(e) => setMetabolizerPhenotype(e.target.value)}
                  style={{ width: "100%", padding: "7px", marginTop: "3px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b" }}>Predicted Activity</label>
                <input
                  type="text"
                  value={predictedActivity}
                  onChange={(e) => setPredictedActivity(e.target.value)}
                  style={{ width: "100%", padding: "7px", marginTop: "3px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                />
              </div>
            </div>
          </div>

          {/* Navigation Bar */}
          <div className="d2g-nav-bar">
            <button
              type="button"
              className="d2g-btn d2g-btn-secondary"
              onClick={() => goToStep("variant")}
            >
              <ChevronLeft size={16} /> Back to Variant
            </button>
            <button
              type="button"
              className="d2g-btn d2g-btn-primary"
              onClick={() => goToStep("decision")}
            >
              Proceed to Clinical Decision <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ================= STEP 5: CLINICAL DECISION ================= */}
      {currentStep === "decision" && (
        <div className="d2g-card">
          <div className="d2g-card-head">
            <div className="d2g-card-title-group">
              <h2>Step 5: Clinical Decision & Recommendation Synthesis</h2>
              <p>Formulate actionable guidance, alternative treatment options, and assign traffic-light safety status.</p>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => goToStep("interpretation")}
              >
                <ChevronLeft size={16} /> Back to Interpretation
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-success"
                onClick={() => goToStep("report")}
              >
                Generate Final PGx Report <FileText size={16} />
              </button>
            </div>
          </div>

          {/* Assessment Banner */}
          <div className={`d2g-decision-box ${statusAssessment.includes("RED") ? "red" : statusAssessment.includes("ORANGE") ? "orange" : "green"}`}>
            <div className="d2g-decision-head">{statusAssessment}</div>
            <div style={{ marginBottom: "10px", fontSize: "0.92rem", color: "#1e293b", lineHeight: 1.55 }}>
              {mechanismFinding}
            </div>
            <div style={{ background: "rgba(255,255,255,0.7)", padding: "12px 14px", borderRadius: "6px", border: "1px solid rgba(0,0,0,0.06)" }}>
              <strong>Clinical recommendation: </strong>
              <span>{clinicalRecommendation}</span>
            </div>
          </div>

          {/* Editable Finding & Recommendation */}
          <div style={{ background: "#f8fafc", padding: "16px 20px", borderRadius: "8px", border: "1px solid #e2e8f0", marginBottom: "20px" }}>
            <h4 style={{ margin: "0 0 10px 0", fontSize: "0.9rem", color: "#0f172a" }}>
              Refine Clinical Narrative & Decision:
            </h4>
            <div style={{ marginBottom: "10px" }}>
              <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "#64748b" }}>Biological Mechanism Finding</label>
              <textarea
                rows={2}
                value={mechanismFinding}
                onChange={(e) => setMechanismFinding(e.target.value)}
                style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
              />
            </div>
            <div>
              <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "#64748b" }}>Clinical Recommendation Guidance</label>
              <textarea
                rows={3}
                value={clinicalRecommendation}
                onChange={(e) => setClinicalRecommendation(e.target.value)}
                style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
              />
            </div>
          </div>

          {/* Traffic-Light Decision Framework */}
          <h4 style={{ margin: "16px 0 8px 0", fontSize: "0.95rem", color: "#0f172a" }}>
            Applicable Traffic-Light Decision Framework:
          </h4>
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

          {/* Navigation Bar */}
          <div className="d2g-nav-bar">
            <button
              type="button"
              className="d2g-btn d2g-btn-secondary"
              onClick={() => goToStep("interpretation")}
            >
              <ChevronLeft size={16} /> Back to Interpretation
            </button>
            <button
              type="button"
              className="d2g-btn d2g-btn-success"
              onClick={() => goToStep("report")}
            >
              Generate Final PGx Report <FileText size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ================= STEP 6: REPORT GENERATION (TECTUM.docx MATCH) ================= */}
      {currentStep === "report" && (
        <div>
          {/* Top Export Toolbar */}
          <div className="d2g-toolbar">
            <div className="d2g-toolbar-left">
              <span style={{ fontSize: "0.9rem", fontWeight: 800, color: "#2f5496" }}>
                Step 6: Clinical Decision Support Report Ready
              </span>
              <span style={{ fontSize: "0.82rem", color: "#64748b" }}>
                Matching TECTUM sample layout with 6 sections
              </span>
            </div>

            <div className="d2g-toolbar-actions">
              <button
                className="d2g-btn d2g-btn-primary"
                onClick={handleExportWord}
                disabled={isExportingWord}
                title="Download editable Microsoft Word .docx report"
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
                onClick={() => goToStep("prescription")}
                title="Start a new prescription screening"
              >
                <RotateCcw size={15} />
                New Screening
              </button>
            </div>
          </div>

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
            <div className={`d2g-assessment-subhead ${statusAssessment.includes("RED") ? "red" : statusAssessment.includes("ORANGE") ? "orange" : "green"}`}>
              {statusAssessment}
            </div>
            <p className="d2g-sec-narrative">{mechanismFinding}</p>
            <div className={`d2g-callout ${statusAssessment.includes("RED") ? "red" : statusAssessment.includes("ORANGE") ? "orange" : "green"}`}>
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
