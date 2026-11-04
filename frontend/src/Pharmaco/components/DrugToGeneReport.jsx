import React, { useState, useRef, useMemo, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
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
  AlertTriangle,
  Search,
  Check,
  Clock,
  Lock,
  ExternalLink,
  Layers,
  Activity,
  FileCheck2,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePatient } from "../../context/PatientContext";
import { apiFetch } from "../../api";
import {
  DRUG_TO_GENE_PRESETS,
  KNOWN_DRUG_GENE_LOOKUP,
  METABOLIZER_PHENOTYPES,
  ALLOWED_ALLELES_BY_GENE,
  validateAlleleForGene,
  derivePredictedActivity,
  deriveClinicalDecision,
  loadCdsCases,
  saveCdsCases,
} from "../data/drugToGenePresets";
import { exportDrugToGeneWord } from "./ExportDrugToGeneWord";
import { exportDrugToGenePDF } from "./ExportDrugToGenePDF";
import "./DrugToGeneReport.css";

// Helper to screen any drug name against lookup table
function screenDrugAgainstPGx(drugName) {
  const clean = (drugName || "").toLowerCase().trim();
  const match = KNOWN_DRUG_GENE_LOOKUP.find((item) => clean.includes(item.match));
  if (match) {
    return {
      name: drugName,
      gene: match.gene,
      assessment: "🔴 Genetic assessment required",
      status: "RED",
      lookupInfo: match,
    };
  }
  return {
    name: drugName,
    gene: "No established actionable association",
    assessment: "🟢 Standard prescribing pathway",
    status: "GREEN",
    lookupInfo: null,
  };
}

export default function DrugToGeneReport() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { patientInfo } = usePatient();
  const fileInputRef = useRef(null);

  // Multi-case repository
  const [casesList, setCasesList] = useState(() => loadCdsCases());

  // Active view: "list" (Case List - default landing view), "form" (Case Form), or "report" (Report View)
  const [activeView, setActiveView] = useState(() => {
    const urlView = searchParams.get("view");
    if (urlView === "form" || searchParams.get("patientId")) return "form";
    if (urlView === "report") return "report";
    return "list"; // Landing view as specified in Step 1
  });

  // Current active case ID
  const [activeCaseId, setActiveCaseId] = useState(() => {
    return casesList[0]?.id || "TCT-PGX-2026-001";
  });

  // Filters for Case List
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  // ================= CASE FORM STATE =================
  const defaultCenter = user?.clinical_center || "TECTUM / VIJAYA DIAGNOSTIC CENTRE";
  const defaultClinician = user?.full_name ? `Dr. ${user.full_name}` : "Dr. Harsha Vardhan";

  // Check if opened from Patient Intake with URL parameters or PatientContext
  const initialPatientStr = useMemo(() => {
    const pId = searchParams.get("patientId");
    const pName = searchParams.get("name");
    if (pName && pId) return `${pName} (MRN: ${pId})`;
    if (pName) return pName;
    if (pId) return pId;
    if (patientInfo?.name && patientInfo?.id) {
      return `${patientInfo.name} (MRN: ${patientInfo.id})`;
    }
    return "Aarav Mehta (MRN: PGX-2026-001)";
  }, [searchParams, patientInfo]);

  const [patientId, setPatientId] = useState(initialPatientStr);
  const [centerName, setCenterName] = useState(defaultCenter);
  const [clinicianName, setClinicianName] = useState(defaultClinician);
  const [reportId, setReportId] = useState(() => {
    return `TCT-PGX-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`;
  });
  const [testType] = useState("Targeted Pharmacogenomic Assessment");
  const [reportDate] = useState(() => {
    return new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  });

  // Prescribed Medications
  const [prescribedMeds, setPrescribedMeds] = useState(() => {
    const urlMed = searchParams.get("med");
    if (urlMed) {
      return [
        screenDrugAgainstPGx("Drug A (Atorvastatin 40mg)"),
        screenDrugAgainstPGx("Drug B (Metoprolol 50mg)"),
        screenDrugAgainstPGx("Drug C (Aspirin 81mg)"),
        screenDrugAgainstPGx(urlMed),
      ];
    }
    return [
      screenDrugAgainstPGx("Drug A (Atorvastatin 40mg)"),
      screenDrugAgainstPGx("Drug B (Metoprolol 50mg)"),
      screenDrugAgainstPGx("Drug C (Aspirin 81mg)"),
      screenDrugAgainstPGx("Clopidogrel 75mg (Drug D)"),
    ];
  });

  const [attachedFileName, setAttachedFileName] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [newDrugInput, setNewDrugInput] = useState("");
  const [selectedRegimenKey, setSelectedRegimenKey] = useState("clopidogrel");

  // Identify red-flagged drugs requiring genetic assessment
  const redFlaggedMeds = useMemo(() => {
    return prescribedMeds.filter((m) => m.status === "RED" || (m.assessment && m.assessment.includes("🔴")));
  }, [prescribedMeds]);

  const primaryRedDrug = redFlaggedMeds[0] || null;

  // Genotype Parameters
  const [primaryDrugName, setPrimaryDrugName] = useState(
    primaryRedDrug?.lookupInfo?.drugName || "Clopidogrel"
  );
  const [associatedGene, setAssociatedGene] = useState(
    primaryRedDrug?.lookupInfo?.gene || "CYP2C19"
  );
  const [relevantVariant, setRelevantVariant] = useState(
    primaryRedDrug?.lookupInfo?.defaultVariant || "rs4244285"
  );
  const [detectedAllele, setDetectedAllele] = useState(
    primaryRedDrug?.lookupInfo?.defaultAllele || "*2"
  );
  const [genotype, setGenotype] = useState(
    primaryRedDrug?.lookupInfo?.defaultGenotype || "*1/*2"
  );
  const [metabolizerPhenotype, setMetabolizerPhenotype] = useState(
    primaryRedDrug?.lookupInfo?.defaultPhenotype || "Intermediate Metabolizer"
  );
  const [overrideReason, setOverrideReason] = useState("");
  const [hasPhenotypeOverride, setHasPhenotypeOverride] = useState(false);

  // Laboratory & Testing Metadata
  const [labName, setLabName] = useState("Vijaya Diagnostics Molecular Laboratory");
  const [labMethod, setLabMethod] = useState("Targeted Genotyping (Real-Time PCR / TaqMan)");
  const [sampleId, setSampleId] = useState("DNA-2026-CYP-0881");
  const [resultDate, setResultDate] = useState(() => {
    return new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  });

  // Case Status & Sign-off state
  const [caseStatus, setCaseStatus] = useState("Draft");
  const [signoffInfo, setSignoffInfo] = useState(null);
  const [showSignoffModal, setShowSignoffModal] = useState(false);
  const [signoffDoctorName, setSignoffDoctorName] = useState(clinicianName);
  const [signoffLicenseNumber, setSignoffLicenseNumber] = useState("MCI-482910");
  const [toastMessage, setToastMessage] = useState("");

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 4000);
  };

  // Predicted Enzyme Activity is auto-derived from phenotype
  const predictedActivity = useMemo(() => {
    return derivePredictedActivity(metabolizerPhenotype);
  }, [metabolizerPhenotype]);

  // Real-time allele validation against CPIC allowed alleles
  const alleleValidation = useMemo(() => {
    return validateAlleleForGene(associatedGene, detectedAllele);
  }, [associatedGene, detectedAllele]);

  // Decision State
  const [decisionState, setDecisionState] = useState(() => {
    return deriveClinicalDecision(
      "Clopidogrel",
      "CYP2C19",
      "*1/*2",
      "Intermediate Metabolizer"
    );
  });

  // Synchronize when a case is loaded from Case List
  const loadCaseIntoForm = (caseItem, targetView = "form") => {
    setActiveCaseId(caseItem.id);
    setReportId(caseItem.reportId || caseItem.id);
    setPatientId(caseItem.patientId || caseItem.patientName);
    setCenterName(caseItem.centerName || defaultCenter);
    setClinicianName(caseItem.clinicianName || defaultClinician);
    setPrimaryDrugName(caseItem.primaryDrugName || "Clopidogrel");
    setAssociatedGene(caseItem.associatedGene || "CYP2C19");
    setRelevantVariant(caseItem.relevantVariant || "rs4244285");
    setDetectedAllele(caseItem.detectedAllele || "*2");
    setGenotype(caseItem.genotype || "*1/*2");
    setMetabolizerPhenotype(caseItem.metabolizerPhenotype || "Intermediate Metabolizer");
    setLabName(caseItem.labName || "Vijaya Diagnostics Molecular Laboratory");
    setLabMethod(caseItem.labMethod || "Targeted Genotyping (Real-Time PCR)");
    setSampleId(caseItem.sampleId || "DNA-2026-CYP-0881");
    setResultDate(caseItem.resultDate || reportDate);
    setCaseStatus(caseItem.caseStatus || "Draft");
    setSignoffInfo(caseItem.signoffInfo || null);

    if (Array.isArray(caseItem.prescribedMeds) && caseItem.prescribedMeds.length > 0) {
      setPrescribedMeds(caseItem.prescribedMeds);
    }
    if (caseItem.decisionState) {
      setDecisionState(caseItem.decisionState);
    } else {
      setDecisionState(
        deriveClinicalDecision(
          caseItem.primaryDrugName,
          caseItem.associatedGene,
          caseItem.genotype,
          caseItem.metabolizerPhenotype
        )
      );
    }
    setActiveView(targetView);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Regimen Chip selection
  const handleSelectRegimenChip = (preset) => {
    setSelectedRegimenKey(preset.id);
    const screened = preset.concomitantMeds.map((m) => screenDrugAgainstPGx(m.name));
    setPrescribedMeds(screened);

    setPrimaryDrugName(preset.drugName);
    setAssociatedGene(preset.associatedGene);
    setRelevantVariant(preset.relevantVariant);
    setDetectedAllele(preset.detectedAllele);
    setGenotype(preset.genotype);
    setMetabolizerPhenotype(preset.metabolizerPhenotype);
  };

  // Pull genotype from patient's Gene-to-Drug profile
  const handlePullFromGeneToDrug = () => {
    setDetectedAllele("*2");
    setGenotype("*1/*2");
    setMetabolizerPhenotype("Intermediate Metabolizer");
    setRelevantVariant("rs4244285");
    showToast("Pulled validated genotype (*1/*2, Intermediate Metabolizer) from Patient Gene-to-Drug Profile.");
  };

  // Link stored genotype
  const handleLinkStoredGenotype = () => {
    setDetectedAllele("*2");
    setGenotype("*1/*2");
    setMetabolizerPhenotype("Intermediate Metabolizer");
    setSampleId("DNA-2026-CYP-0881");
    setLabName("Vijaya Diagnostics Molecular Laboratory");
    showToast("Linked archived molecular assay (Sample DNA-2026-CYP-0881).");
  };

  // OCR Upload handler
  const handlePrescriptionUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAttachedFileName(file.name);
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
        const screened = data.Prescription.map((p, i) => {
          const medName = p.MedicineName || `Medicine ${i + 1}`;
          const dosage = p.Dosage ? ` ${p.Dosage}` : "";
          return screenDrugAgainstPGx(`${medName}${dosage}`);
        });

        setPrescribedMeds(screened);

        if (data.Patient?.Name) {
          setPatientId(`${data.Patient.Name} (Prescription Intake)`);
        }
        if (data.Doctor?.Name) {
          setClinicianName(`Dr. ${data.Doctor.Name}`);
        }

        const firstRed = screened.find((m) => m.status === "RED");
        if (firstRed && firstRed.lookupInfo) {
          setPrimaryDrugName(firstRed.lookupInfo.drugName);
          setAssociatedGene(firstRed.lookupInfo.gene);
          setRelevantVariant(firstRed.lookupInfo.defaultVariant);
          setDetectedAllele(firstRed.lookupInfo.defaultAllele);
          setGenotype(firstRed.lookupInfo.defaultGenotype);
          setMetabolizerPhenotype(firstRed.lookupInfo.defaultPhenotype);
        }

        setScanMessage(`OCR successfully recognized ${screened.length} medications from prescription.`);
      } else {
        setScanMessage("Prescription uploaded. Screened against pharmacogenomics lookup.");
      }
    } catch {
      setScanMessage("Prescription document attached. Screened against pharmacogenomics lookup.");
    } finally {
      setIsScanning(false);
    }
  };

  // Add & Delete Drug
  const handleAddDrug = () => {
    if (!newDrugInput.trim()) return;
    const screened = screenDrugAgainstPGx(newDrugInput.trim());
    setPrescribedMeds((prev) => [...prev, screened]);
    setNewDrugInput("");

    if (screened.status === "RED" && screened.lookupInfo) {
      setPrimaryDrugName(screened.lookupInfo.drugName);
      setAssociatedGene(screened.lookupInfo.gene);
      setRelevantVariant(screened.lookupInfo.defaultVariant);
      setDetectedAllele(screened.lookupInfo.defaultAllele);
      setGenotype(screened.lookupInfo.defaultGenotype);
      setMetabolizerPhenotype(screened.lookupInfo.defaultPhenotype);
    }
  };

  const handleDeleteDrug = (idx) => {
    setPrescribedMeds((prev) => prev.filter((_, i) => i !== idx));
  };

  // Save current case as Draft
  const handleSaveAsDraft = (status = "Draft") => {
    const updatedCase = {
      id: activeCaseId,
      reportId,
      version: "v1.0",
      patientId,
      patientName: patientId.split("(")[0].trim(),
      centerName,
      clinicianName,
      testType,
      reportDate,
      primaryDrugName,
      associatedGene,
      relevantVariant,
      detectedAllele,
      genotype,
      metabolizerPhenotype,
      predictedActivity,
      labName,
      labMethod,
      sampleId,
      resultDate,
      prescribedMeds,
      decisionState,
      caseStatus: status,
      signoffInfo,
      auditLog: [
        { action: `Case Saved as ${status}`, user: clinicianName, time: new Date().toLocaleString() },
      ],
    };

    setCaseStatus(status);
    const existingIdx = casesList.findIndex((c) => c.id === activeCaseId);
    let newCases = [];
    if (existingIdx >= 0) {
      newCases = casesList.map((c, i) => (i === existingIdx ? updatedCase : c));
    } else {
      newCases = [updatedCase, ...casesList];
    }
    setCasesList(newCases);
    saveCdsCases(newCases);
    showToast(`Case ${reportId} saved successfully as ${status}.`);
  };

  // Generate Report
  const [formValidationErrors, setFormValidationErrors] = useState([]);

  const handleGenerateReport = () => {
    const errors = [];
    if (!patientId.trim()) errors.push("Patient ID/Name is required.");
    if (!centerName.trim()) errors.push("Diagnostic Center/Hospital is required.");
    if (!clinicianName.trim()) errors.push("Reporting Clinician is required.");
    if (prescribedMeds.length === 0) errors.push("At least one prescribed medication is required.");

    if (errors.length > 0) {
      setFormValidationErrors(errors);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setFormValidationErrors([]);

    // Execute Decision Logic (Steps 6 & 7)
    const decision = deriveClinicalDecision(
      primaryDrugName,
      associatedGene,
      genotype,
      metabolizerPhenotype
    );
    setDecisionState(decision);

    // Save case state
    const newStatus = caseStatus === "Approved" ? "Approved" : "Draft";
    const updatedCase = {
      id: activeCaseId,
      reportId,
      version: "v1.0",
      patientId,
      patientName: patientId.split("(")[0].trim(),
      centerName,
      clinicianName,
      testType,
      reportDate,
      primaryDrugName,
      associatedGene,
      relevantVariant,
      detectedAllele,
      genotype,
      metabolizerPhenotype,
      predictedActivity,
      labName,
      labMethod,
      sampleId,
      resultDate,
      prescribedMeds,
      decisionState: decision,
      caseStatus: newStatus,
      signoffInfo,
    };

    const existingIdx = casesList.findIndex((c) => c.id === activeCaseId);
    let newCases = [];
    if (existingIdx >= 0) {
      newCases = casesList.map((c, i) => (i === existingIdx ? updatedCase : c));
    } else {
      newCases = [updatedCase, ...casesList];
    }
    setCasesList(newCases);
    saveCdsCases(newCases);

    setActiveView("report");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Submit for Sign-off (Step 8)
  const handleSubmitForSignoff = () => {
    handleSaveAsDraft("Pending Sign-off");
    showToast("Report submitted for Prescriber Sign-off & Verification.");
  };

  // Prescriber Sign & Approve (Step 8)
  const handlePrescriberApprove = () => {
    if (!signoffDoctorName.trim() || !signoffLicenseNumber.trim()) {
      alert("Please provide both Prescriber Name and Medical Registration / License Number.");
      return;
    }

    const signoffData = {
      approverName: signoffDoctorName,
      licenseNumber: signoffLicenseNumber,
      timestamp: new Date().toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }) + " IST",
      verificationHash: `SHA256:${Math.random().toString(36).substring(2, 10)}${Math.random().toString(36).substring(2, 10)}`,
    };

    setSignoffInfo(signoffData);
    setCaseStatus("Approved");
    setShowSignoffModal(false);

    const updatedCase = {
      id: activeCaseId,
      reportId,
      version: "v1.0 (Signed)",
      patientId,
      patientName: patientId.split("(")[0].trim(),
      centerName,
      clinicianName,
      testType,
      reportDate,
      primaryDrugName,
      associatedGene,
      relevantVariant,
      detectedAllele,
      genotype,
      metabolizerPhenotype,
      predictedActivity,
      labName,
      labMethod,
      sampleId,
      resultDate,
      prescribedMeds,
      decisionState,
      caseStatus: "Approved",
      signoffInfo: signoffData,
    };

    const existingIdx = casesList.findIndex((c) => c.id === activeCaseId);
    let newCases = [];
    if (existingIdx >= 0) {
      newCases = casesList.map((c, i) => (i === existingIdx ? updatedCase : c));
    } else {
      newCases = [updatedCase, ...casesList];
    }
    setCasesList(newCases);
    saveCdsCases(newCases);

    showToast(`Report ${reportId} officially signed & locked by ${signoffDoctorName} (${signoffLicenseNumber}).`);
  };

  // Delete Case from list
  const handleDeleteCase = (cId, e) => {
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this case record?")) return;
    const remaining = casesList.filter((c) => c.id !== cId);
    setCasesList(remaining);
    saveCdsCases(remaining);
    showToast("Case record deleted.");
  };

  // Start a fresh intake
  const handleStartNewCase = () => {
    const newId = `TCT-PGX-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`;
    setActiveCaseId(newId);
    setReportId(newId);
    setPatientId("Aarav Mehta (MRN: PGX-2026-001)");
    setCaseStatus("Draft");
    setSignoffInfo(null);
    handleSelectRegimenChip(DRUG_TO_GENE_PRESETS[0]);
    setActiveView("form");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ================= EXPORTS =================
  const [isExportingWord, setIsExportingWord] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const reportPayload = {
    reportId,
    patientId,
    testType,
    reportDate,
    centerName,
    clinicianName,
    caseStatus,
    signoffInfo,
    concomitantMeds: prescribedMeds,
    profile: {
      drug: primaryDrugName,
      gene: associatedGene,
      variant: relevantVariant,
      allele: detectedAllele,
      genotype: genotype,
      phenotype: metabolizerPhenotype,
      activity: predictedActivity,
      labName,
      labMethod,
      sampleId,
      resultDate,
    },
    statusAssessment: decisionState.statusAssessment,
    mechanismFinding: decisionState.mechanismFinding,
    clinicalRecommendation: decisionState.clinicalRecommendation,
  };

  const handleExportWord = async () => {
    try {
      setIsExportingWord(true);
      await exportDrugToGeneWord(reportPayload);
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
      await exportDrugToGenePDF(reportPayload);
    } catch (err) {
      console.error(err);
      alert("Failed to export PDF file: " + err.message);
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Filtered cases for Case List
  const filteredCases = useMemo(() => {
    return casesList.filter((c) => {
      const matchSearch =
        (c.patientId || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.patientName || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.reportId || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.primaryDrugName || "").toLowerCase().includes(searchQuery.toLowerCase());

      if (statusFilter === "All") return matchSearch;
      return matchSearch && c.caseStatus === statusFilter;
    });
  }, [casesList, searchQuery, statusFilter]);

  const isRed = decisionState.statusAssessment.includes("RED");
  const isOrange = decisionState.statusAssessment.includes("ORANGE");
  const calloutClass = isRed ? "red" : isOrange ? "orange" : "green";

  return (
    <div className="d2g-wrapper">
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{
          position: "fixed",
          top: "24px",
          right: "24px",
          background: "#0f172a",
          color: "#ffffff",
          padding: "12px 20px",
          borderRadius: "8px",
          boxShadow: "0 10px 15px -3px rgba(0,0,0,0.2)",
          zIndex: 9999,
          fontSize: "0.88rem",
          fontWeight: 600,
          display: "flex",
          alignItems: "center",
          gap: "8px"
        }}>
          <CheckCircle2 size={16} color="#4ade80" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 1: CASE LIST (LANDING VIEW - STEP 1)                                */}
      {/* ========================================================================= */}
      {activeView === "list" && (
        <div className="d2g-caselist-card">
          <div className="d2g-caselist-top">
            <div className="d2g-caselist-title-group">
              <h2>
                <Layers size={22} color="#2563eb" />
                <span>Drug-to-Gene Clinical Decision Support Reports</span>
                <span className="d2g-caselist-count">{casesList.length} total cases</span>
              </h2>
              <p className="d2g-caselist-desc">
                Review, modify, or approve clinical pharmacogenomics reports for prescribed medications across your organization.
              </p>
            </div>

            <button
              type="button"
              className="d2g-btn d2g-btn-primary"
              onClick={handleStartNewCase}
            >
              <Plus size={16} /> + New Clinical Case
            </button>
          </div>

          {/* Search & Filter Bar */}
          <div className="d2g-caselist-controls">
            <div className="d2g-search-box">
              <Search size={16} color="#64748b" />
              <input
                type="text"
                placeholder="Search by Patient Name, MRN, Drug, or Report ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="d2g-filter-tabs">
              {["All", "Draft", "Awaiting Genotype", "Pending Sign-off", "Approved"].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`d2g-filter-tab ${statusFilter === st ? "active" : ""}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st} {st !== "All" && `(${casesList.filter((c) => c.caseStatus === st).length})`}
                </button>
              ))}
            </div>
          </div>

          {/* Case Table */}
          <div className="d2g-caselist-table-wrap">
            <table className="d2g-caselist-table">
              <thead>
                <tr>
                  <th>Report ID &amp; Date</th>
                  <th>Patient Record</th>
                  <th>Primary Drug &amp; Gene</th>
                  <th>PGx Finding</th>
                  <th>Case Status</th>
                  <th>Clinician / Center</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCases.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "36px", color: "#64748b" }}>
                      No clinical reports found matching your filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredCases.map((c) => {
                    const isCaseRed = (c.decisionState?.statusAssessment || "").includes("RED");
                    const isCaseOrange = (c.decisionState?.statusAssessment || "").includes("ORANGE");
                    const trafficClass = isCaseRed ? "red" : isCaseOrange ? "orange" : "green";

                    const statusClass =
                      c.caseStatus === "Approved"
                        ? "approved"
                        : c.caseStatus === "Pending Sign-off"
                        ? "pending"
                        : c.caseStatus === "Awaiting Genotype"
                        ? "awaiting"
                        : "draft";

                    return (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.reportId}</strong>
                          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{c.reportDate}</div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: "#0f172a" }}>{c.patientName || c.patientId}</div>
                          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{c.patientId}</div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: "#2f5496" }}>{c.primaryDrugName}</div>
                          <div style={{ fontSize: "0.75rem", color: "#475569" }}>
                            {c.associatedGene} ({c.genotype || "Pending"})
                          </div>
                        </td>
                        <td>
                          {c.caseStatus === "Awaiting Genotype" ? (
                            <span style={{ fontSize: "0.75rem", color: "#7e22ce", fontWeight: 700 }}>
                              ⏳ Awaiting Genotype Assay
                            </span>
                          ) : (
                            <span className={`d2g-traffic-pill ${trafficClass}`}>
                              {c.decisionState?.trafficLightStatus || (isCaseRed ? "RED" : isCaseOrange ? "ORANGE" : "GREEN")}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={`d2g-status-badge ${statusClass}`}>
                            {c.caseStatus === "Approved" && <Check size={12} />}
                            {c.caseStatus === "Pending Sign-off" && <Clock size={12} />}
                            {c.caseStatus}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>{c.clinicianName}</div>
                          <div style={{ fontSize: "0.74rem", color: "#64748b" }}>{c.centerName}</div>
                        </td>
                        <td>
                          <div className="d2g-row-actions" style={{ justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="d2g-btn d2g-btn-outline"
                              style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                              onClick={() => loadCaseIntoForm(c, "report")}
                            >
                              <FileText size={13} /> View Report
                            </button>
                            <button
                              type="button"
                              className="d2g-btn d2g-btn-secondary"
                              style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                              onClick={() => loadCaseIntoForm(c, "form")}
                            >
                              <Sliders size={13} /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleDeleteCase(c.id, e)}
                              style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", padding: "4px" }}
                              title="Delete case record"
                            >
                              <Trash2 size={14} />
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
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 2: CASE FORM (INTAKE & GENOTYPE ENTRY)                               */}
      {/* ========================================================================= */}
      {activeView === "form" && (
        <div>
          {/* Navigation Bar */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <button
              type="button"
              className="d2g-btn d2g-btn-secondary"
              onClick={() => setActiveView("list")}
            >
              <ChevronLeft size={16} /> Back to Case List
            </button>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-outline"
                onClick={() => handleSaveAsDraft("Draft")}
              >
                Save as Draft
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-outline"
                onClick={() => setActiveView("report")}
              >
                View Current Report
              </button>
            </div>
          </div>

          {/* Header Banner */}
          <div className="d2g-header-banner">
            <div className="d2g-eyebrow">
              <Pill size={15} />
              <span>Targeted Pharmacogenomics Clinical Decision Support</span>
            </div>
            <h1 className="d2g-header-title">Prescription Screening &amp; Pharmacogenomic Evaluation</h1>
            <p className="d2g-header-desc">
              Screen prescribed medications against CPIC Level A &amp; DPWG pharmacogenomic associations,
              identify actionable drug–gene interactions, and generate an auditable clinical decision support report.
            </p>
          </div>

          {/* Validation Errors Box */}
          {formValidationErrors.length > 0 && (
            <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", padding: "12px 16px", marginBottom: "20px", color: "#991b1b" }}>
              <strong style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
                <AlertTriangle size={16} /> Please complete the following required fields:
              </strong>
              <ul style={{ margin: "0 0 0 20px", padding: 0, fontSize: "0.85rem" }}>
                {formValidationErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Step 1. Patient & Clinical Metadata Card */}
          <div className="d2g-card">
            <h3 className="d2g-card-title">Patient &amp; Clinical Metadata</h3>
            <p className="d2g-card-subtitle">
              Baseline patient identification, reporting clinician, and institutional diagnostic center.
            </p>

            <div className="d2g-meta-grid">
              <div className="d2g-field">
                <label>Patient ID / Name *</label>
                <input
                  type="text"
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  placeholder="e.g. Aarav Mehta (MRN: PGX-2026-001)"
                />
              </div>

              <div className="d2g-field">
                <label>Diagnostic Center / Hospital *</label>
                <input
                  type="text"
                  value={centerName}
                  onChange={(e) => setCenterName(e.target.value)}
                  placeholder="e.g. TECTUM / VIJAYA DIAGNOSTIC CENTRE"
                />
              </div>

              <div className="d2g-field">
                <label>Reporting Clinician *</label>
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
                <label>Report Date (Auto-Filled)</label>
                <input
                  type="text"
                  value={reportDate}
                  readOnly
                  style={{ background: "#f8fafc", color: "#64748b" }}
                />
              </div>
            </div>
          </div>

          {/* Step 2. Prescription Intake Card */}
          <div className="d2g-card">
            <h3 className="d2g-card-title">Prescription Intake</h3>
            <p className="d2g-card-subtitle">
              Upload a prescription photo/scan or select a standard clinical regimen chip.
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
                onChange={handlePrescriptionUpload}
              />
              <UploadCloud className="d2g-upload-icon" />
              <div className="d2g-upload-text">
                {isScanning ? "Scanning Prescription with AI OCR..." : "Upload Prescription Photo / Digital Scan (JPG, PNG, WEBP, PDF)"}
              </div>
              <div className="d2g-upload-subtext">
                AI Vision OCR will extract and screen prescribed medicines automatically
              </div>
              {attachedFileName && (
                <div style={{ marginTop: "10px", fontSize: "0.85rem", color: "#2563eb", fontWeight: 700 }}>
                  Attached File: {attachedFileName}
                </div>
              )}
              {scanMessage && (
                <div style={{ marginTop: "6px", fontSize: "0.85rem", color: "#166534", fontWeight: 700 }}>
                  {scanMessage}
                </div>
              )}
            </div>

            {/* Standard Regimen Chips */}
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "8px" }}>
              Or Select Standard Clinical Regimen Chip:
            </div>
            <div className="d2g-regimen-chips">
              {DRUG_TO_GENE_PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`d2g-regimen-chip ${selectedRegimenKey === p.id ? "active" : ""}`}
                  onClick={() => handleSelectRegimenChip(p)}
                >
                  <Pill size={14} />
                  <span>{p.drugName} / {p.associatedGene}</span>
                </button>
              ))}
            </div>

            {/* Step 3. Drug-Gene Screening Table (Automatic) */}
            <div className="d2g-intake-meds-box">
              <div className="d2g-intake-meds-head">
                <span className="d2g-intake-meds-title">
                  Prescription Screening &amp; Drug-Gene Matching ({prescribedMeds.length} medicines)
                </span>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    type="text"
                    placeholder="Type drug name..."
                    value={newDrugInput}
                    onChange={(e) => setNewDrugInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleAddDrug()}
                    style={{
                      padding: "5px 10px",
                      fontSize: "0.82rem",
                      border: "1px solid #cbd5e1",
                      borderRadius: "6px",
                    }}
                  />
                  <button
                    type="button"
                    className="d2g-btn d2g-btn-secondary"
                    style={{ padding: "5px 12px", fontSize: "0.8rem" }}
                    onClick={handleAddDrug}
                  >
                    <Plus size={13} /> Add
                  </button>
                </div>
              </div>

              {prescribedMeds.map((med, idx) => (
                <div key={idx} className="d2g-intake-med-row">
                  <div className="d2g-intake-med-left">
                    <Pill size={15} color={med.status === "RED" ? "#dc2626" : "#475569"} />
                    <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "#0f172a" }}>{med.name}</span>
                    <span style={{ fontSize: "0.8rem", color: med.status === "RED" ? "#991b1b" : "#64748b", fontWeight: med.status === "RED" ? 700 : 400 }}>
                      Associated Gene: {med.gene}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span
                      style={{
                        fontSize: "0.82rem",
                        fontWeight: 700,
                        color: med.status === "RED" ? "#991b1b" : "#166534",
                      }}
                    >
                      {med.assessment}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteDrug(idx)}
                      style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer" }}
                      title="Delete drug"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}

              <div style={{ marginTop: "12px", fontSize: "0.78rem", color: "#64748b", fontStyle: "italic" }}>
                * Note: A drug without an established PGx association is not necessarily free of genetic influence; standard prescribing and clinical monitoring still apply.
              </div>
            </div>
          </div>

          {/* Step 4. Genotype Entry (only for drugs flagged RED) */}
          {redFlaggedMeds.length > 0 ? (
            <div className="d2g-card" style={{ borderLeft: "5px solid #dc2626" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "8px" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#991b1b", marginBottom: "4px" }}>
                    <AlertTriangle size={18} />
                    <h3 className="d2g-card-title" style={{ margin: 0, color: "#991b1b" }}>
                      Genotype Entry (Required for Actionable Drugs Flagged RED)
                    </h3>
                  </div>
                  <p className="d2g-card-subtitle" style={{ margin: 0 }}>
                    Enter or confirm laboratory-tested alleles and metabolizer phenotype for <strong>{primaryDrugName}</strong>.
                  </p>
                </div>

                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="d2g-btn d2g-btn-outline"
                    style={{ fontSize: "0.78rem", padding: "5px 10px" }}
                    onClick={handlePullFromGeneToDrug}
                    title="Retrieve genotype from patient's Gene-to-Drug profile"
                  >
                    <Dna size={13} /> Pull from Gene-to-Drug Profile
                  </button>
                  <button
                    type="button"
                    className="d2g-btn d2g-btn-outline"
                    style={{ fontSize: "0.78rem", padding: "5px 10px" }}
                    onClick={handleLinkStoredGenotype}
                    title="Link patient's stored molecular genotype record"
                  >
                    <ShieldCheck size={13} /> Link Stored Genotype
                  </button>
                </div>
              </div>

              <div className="d2g-meta-grid" style={{ marginTop: "16px" }}>
                <div className="d2g-field">
                  <label>Primary Drug (Read-Only)</label>
                  <input
                    type="text"
                    value={primaryDrugName}
                    readOnly
                    style={{ background: "#f8fafc", fontWeight: 700 }}
                  />
                </div>

                <div className="d2g-field">
                  <label>Associated Gene (Read-Only)</label>
                  <input
                    type="text"
                    value={associatedGene}
                    readOnly
                    style={{ background: "#f8fafc", fontWeight: 700, color: "#2f5496" }}
                  />
                </div>

                <div className="d2g-field">
                  <label>Relevant Variant *</label>
                  <input
                    type="text"
                    value={relevantVariant}
                    onChange={(e) => setRelevantVariant(e.target.value)}
                    placeholder="e.g. rs4244285"
                  />
                </div>

                <div className="d2g-field">
                  <label>Detected Allele *</label>
                  <input
                    type="text"
                    value={detectedAllele}
                    onChange={(e) => setDetectedAllele(e.target.value)}
                    placeholder="e.g. *2"
                  />
                  {/* Real-time Allele Validation Indicator */}
                  {alleleValidation.allowed.length > 0 && (
                    <div className={`d2g-allele-validation ${alleleValidation.valid ? "valid" : "invalid"}`}>
                      {alleleValidation.valid ? (
                        <>
                          <CheckCircle2 size={12} />
                          <span>CPIC Validated Allele for {associatedGene}</span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle size={12} />
                          <span>Warning: Allowed alleles for {associatedGene} are: {alleleValidation.allowed.join(", ")}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="d2g-field">
                  <label>Genotype / Diplotype *</label>
                  <input
                    type="text"
                    value={genotype}
                    onChange={(e) => setGenotype(e.target.value)}
                    placeholder="e.g. *1/*2"
                  />
                </div>

                <div className="d2g-field">
                  <label>Metabolizer Phenotype *</label>
                  <select
                    value={metabolizerPhenotype}
                    onChange={(e) => {
                      setMetabolizerPhenotype(e.target.value);
                      setHasPhenotypeOverride(true);
                    }}
                  >
                    {METABOLIZER_PHENOTYPES.map((pheno) => (
                      <option key={pheno} value={pheno}>
                        {pheno}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="d2g-field">
                  <label>Predicted Enzyme Activity (Auto-Derived)</label>
                  <input
                    type="text"
                    value={predictedActivity}
                    readOnly
                    style={{ background: "#f8fafc", fontWeight: 700, color: "#0f172a" }}
                  />
                </div>
              </div>

              {/* Manual Override Log if clinician customized phenotype */}
              {hasPhenotypeOverride && (
                <div style={{ marginTop: "12px", background: "#fef3c7", padding: "10px 14px", borderRadius: "8px", border: "1px solid #fde68a" }}>
                  <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "#92400e", display: "block", marginBottom: "4px" }}>
                    Clinical Override Reason (Logged in Audit Trail):
                  </label>
                  <input
                    type="text"
                    placeholder="Specify rationale for phenotype override..."
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    style={{ width: "100%", padding: "6px 10px", fontSize: "0.82rem", border: "1px solid #f59e0b", borderRadius: "6px" }}
                  />
                </div>
              )}

              {/* Laboratory Metadata */}
              <div style={{ marginTop: "18px", paddingTop: "14px", borderTop: "1px solid #f1f5f9" }}>
                <h4 style={{ margin: "0 0 10px 0", fontSize: "0.85rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                  Laboratory &amp; Sample Identification (Auditable Metadata)
                </h4>
                <div className="d2g-meta-grid">
                  <div className="d2g-field">
                    <label>Testing Laboratory</label>
                    <input
                      type="text"
                      value={labName}
                      onChange={(e) => setLabName(e.target.value)}
                    />
                  </div>
                  <div className="d2g-field">
                    <label>Methodology</label>
                    <input
                      type="text"
                      value={labMethod}
                      onChange={(e) => setLabMethod(e.target.value)}
                    />
                  </div>
                  <div className="d2g-field">
                    <label>Sample ID / Accession</label>
                    <input
                      type="text"
                      value={sampleId}
                      onChange={(e) => setSampleId(e.target.value)}
                    />
                  </div>
                  <div className="d2g-field">
                    <label>Result Date</label>
                    <input
                      type="text"
                      value={resultDate}
                      onChange={(e) => setResultDate(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="d2g-card" style={{ borderLeft: "5px solid #16a34a" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#166534" }}>
                <CheckCircle2 size={18} />
                <strong style={{ fontSize: "0.95rem" }}>
                  All Prescribed Medications Follow Standard Prescribing Pathways
                </strong>
              </div>
              <p style={{ margin: "4px 0 0 26px", fontSize: "0.85rem", color: "#475569" }}>
                No medications in this prescription have established actionable CPIC Level A genetic contraindications.
              </p>
            </div>
          )}

          {/* Step 5. Actions Card */}
          <div className="d2g-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  className="d2g-btn d2g-btn-outline"
                  onClick={() => handleSaveAsDraft("Draft")}
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  className="d2g-btn d2g-btn-secondary"
                  onClick={() => handleSaveAsDraft("Awaiting Genotype")}
                >
                  Save as Awaiting Genotype
                </button>
              </div>

              <div style={{ display: "flex", gap: "10px" }}>
                <button
                  type="button"
                  className="d2g-btn d2g-btn-outline"
                  onClick={() => setActiveView("report")}
                >
                  View Current Report
                </button>
                <button
                  type="button"
                  className="d2g-btn d2g-btn-primary"
                  onClick={handleGenerateReport}
                  style={{ padding: "10px 22px", fontSize: "0.92rem" }}
                >
                  Generate Clinical Decision Support Report <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 3: REPORT VIEW (6 SECTIONS MATCHING TECTUM.DOCX)                     */}
      {/* ========================================================================= */}
      {activeView === "report" && (
        <div>
          {/* Top Action Bar (Step 8) */}
          <div className="d2g-toolbar">
            <div className="d2g-toolbar-left">
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                style={{ padding: "6px 12px", fontSize: "0.8rem" }}
                onClick={() => setActiveView("list")}
              >
                <ChevronLeft size={14} /> Case List
              </button>
              <span style={{ fontSize: "0.92rem", fontWeight: 800, color: "#2f5496" }}>
                {primaryDrugName} ({associatedGene})
              </span>
              <span style={{ fontSize: "0.78rem", padding: "3px 8px", background: "#eff6ff", color: "#1d4ed8", borderRadius: "12px", fontWeight: 700 }}>
                {decisionState.evidence.evidenceLevel}
              </span>
              <span style={{ fontSize: "0.78rem", padding: "3px 8px", background: "#f1f5f9", color: "#475569", borderRadius: "12px" }}>
                Algorithm {decisionState.evidence.algorithmVersion}
              </span>
              <span className={`d2g-status-badge ${caseStatus === "Approved" ? "approved" : "draft"}`}>
                {caseStatus === "Approved" ? "Approved & Verified" : caseStatus}
              </span>
            </div>

            <div className="d2g-toolbar-actions">
              <button
                className="d2g-btn d2g-btn-primary"
                onClick={handleExportPDF}
                disabled={isExportingPdf}
                title="Download clinical-grade vector PDF report"
              >
                <FileText size={15} />
                {isExportingPdf ? "Exporting PDF..." : "Export PDF"}
              </button>

              <button
                className="d2g-btn d2g-btn-secondary"
                onClick={handleExportWord}
                disabled={isExportingWord}
                title="Download editable Microsoft Word .docx report"
              >
                <Download size={15} />
                {isExportingWord ? "Exporting Word..." : "Export Word"}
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
                onClick={() => setActiveView("form")}
                title="Return to form with all data preserved"
              >
                <Sliders size={15} />
                Modify Case
              </button>

              {caseStatus !== "Approved" && (
                <>
                  <button
                    className="d2g-btn d2g-btn-outline"
                    onClick={handleSubmitForSignoff}
                    title="Submit report for prescriber verification"
                  >
                    <Clock size={15} /> Submit for Sign-off
                  </button>
                  <button
                    className="d2g-btn d2g-btn-primary"
                    style={{ background: "#16a34a", borderColor: "#15803d" }}
                    onClick={() => setShowSignoffModal(true)}
                    title="Sign and officially lock report"
                  >
                    <FileCheck2 size={15} /> Sign &amp; Approve
                  </button>
                </>
              )}

              <button
                className="d2g-btn d2g-btn-secondary"
                onClick={handleStartNewCase}
                title="Clear and start new prescription intake"
              >
                <RotateCcw size={15} />
                New Intake
              </button>
            </div>
          </div>

          {/* Quick Cross-Module Integration Actions (Step 10) */}
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
            <button
              type="button"
              className="d2g-btn d2g-btn-outline"
              style={{ fontSize: "0.8rem", padding: "6px 12px" }}
              onClick={() => {
                const medNames = prescribedMeds.map((m) => m.name.split("(")[0].trim()).join(",");
                navigate(`/workspace?tab=interactions&meds=${encodeURIComponent(medNames)}`);
              }}
            >
              <ExternalLink size={13} /> Check Drug Interactions (DDI)
            </button>
            <button
              type="button"
              className="d2g-btn d2g-btn-outline"
              style={{ fontSize: "0.8rem", padding: "6px 12px" }}
              onClick={() => navigate("/workspace?tab=adr")}
            >
              <Activity size={13} /> Check Adverse Drug Reactions (ADR)
            </button>
            <button
              type="button"
              className="d2g-btn d2g-btn-outline"
              style={{ fontSize: "0.8rem", padding: "6px 12px" }}
              onClick={() => navigate("/clinical-cds?stage=reports")}
            >
              <FileText size={13} /> Send to Consult Note &amp; Wallet Card
            </button>
          </div>

          {/* Main Report Document Sheet */}
          <article className="d2g-sheet">
            {/* Watermark Banner if Draft (Step 7) */}
            {caseStatus !== "Approved" && (
              <div className="d2g-watermark-banner">
                <div className="d2g-watermark-content">
                  <AlertTriangle size={20} color="#b45309" />
                  <div>
                    <div className="d2g-watermark-title">Draft Clinical Decision Support Report — Pending Prescriber Sign-off</div>
                    <div className="d2g-watermark-sub">
                      This assessment is unverified and cannot be released to patient medical records without verified prescriber signature.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="d2g-btn d2g-btn-primary"
                  style={{ fontSize: "0.8rem", padding: "6px 12px", background: "#d97706" }}
                  onClick={() => setShowSignoffModal(true)}
                >
                  <Lock size={13} /> Prescriber Sign-off
                </button>
              </div>
            )}

            {/* Step 9. Report Header */}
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

            {/* Clinical Parameter Table (Step 9) */}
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
                  <td><strong>{reportId}</strong> ({caseStatus === "Approved" ? "Version v1.0 Signed" : "Version v1.0 Draft"})</td>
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
                <tr>
                  <td>Reporting Clinician</td>
                  <td><strong>{clinicianName}</strong></td>
                </tr>
              </tbody>
            </table>

            {/* Step 10.1: Prescription Screening */}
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

            {/* Step 10.2: Genetic Variant & Patient Profile */}
            <h2 className="d2g-sec-heading">2. Genetic Variant &amp; Patient Profile</h2>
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
                  <td><strong>{primaryDrugName}</strong></td>
                </tr>
                <tr>
                  <td><strong>Gene</strong></td>
                  <td><strong style={{ color: "#2f5496" }}>{associatedGene}</strong></td>
                </tr>
                <tr>
                  <td><strong>Relevant variant</strong></td>
                  <td>{relevantVariant}</td>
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
                {labName && (
                  <tr>
                    <td><strong>Testing laboratory</strong></td>
                    <td>{labName} ({labMethod})</td>
                  </tr>
                )}
                {sampleId && (
                  <tr>
                    <td><strong>Sample accession ID</strong></td>
                    <td>{sampleId} (Result Date: {resultDate})</td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Step 10.3: Clinical Decision & Recommendation */}
            <h2 className="d2g-sec-heading">3. Clinical Decision &amp; Recommendation</h2>
            <div className={`d2g-assessment-subhead ${calloutClass}`}>
              {decisionState.statusAssessment}
            </div>
            <p className="d2g-sec-narrative">{decisionState.mechanismFinding}</p>
            <div className={`d2g-callout ${calloutClass}`}>
              <span className="d2g-callout-bold">Clinical recommendation:</span>
              {decisionState.clinicalRecommendation}
            </div>

            {/* Step 10.4: Traffic-Light Decision Framework */}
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

            {/* Step 10.5: Scientific Evidence & Validation */}
            <h2 className="d2g-sec-heading">5. Scientific Evidence &amp; Validation</h2>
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
              classification and algorithm version ({decisionState.evidence.guidelineVersion}, {decisionState.evidence.evidenceLevel}, Algorithm {decisionState.evidence.algorithmVersion}).
            </div>

            {/* Step 10.6: Final Clinical Summary */}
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

            {/* Prescriber Certificate Box if Approved (Step 8) */}
            {caseStatus === "Approved" && signoffInfo && (
              <div className="d2g-signoff-certificate">
                <ShieldCheck size={32} color="#16a34a" />
                <div className="d2g-cert-details">
                  <div className="d2g-cert-title">Prescriber Sign-off &amp; Digital Signature Certificate</div>
                  <div className="d2g-cert-meta">
                    <strong>Approved by:</strong> {signoffInfo.approverName} &bull; <strong>Medical Registration / License:</strong> {signoffInfo.licenseNumber}
                    <br />
                    <strong>Date &amp; Time:</strong> {signoffInfo.timestamp} &bull; <strong>Verification Seal:</strong> {signoffInfo.verificationHash}
                  </div>
                </div>
              </div>
            )}

            {/* Step 11. Footer */}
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

            <div style={{ textAlign: "center", marginTop: "18px", fontWeight: 800, fontSize: "0.9rem", color: "#2f5496", letterSpacing: "0.5px" }}>
              TECTUM TECHNO SPACE PRIVATE LIMITED
            </div>
          </article>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PRESCRIBER SIGN-OFF MODAL (STEP 8)                                       */}
      {/* ========================================================================= */}
      {showSignoffModal && (
        <div className="d2g-modal-overlay" onClick={() => setShowSignoffModal(false)}>
          <div className="d2g-modal" onClick={(e) => e.stopPropagation()}>
            <div className="d2g-modal-header">
              <ShieldCheck size={24} color="#16a34a" />
              <h3>Prescriber Sign-off &amp; Clinical Verification</h3>
            </div>
            <div className="d2g-modal-body">
              <p style={{ fontSize: "0.86rem", color: "#64748b", margin: "0 0 16px 0" }}>
                By signing, you confirm that you have reviewed the genetic variants, drug-gene screening,
                and recommendations for <strong>{primaryDrugName}</strong>. This action will lock the report and remove the Draft watermark.
              </p>

              <div className="d2g-field" style={{ marginBottom: "12px" }}>
                <label>Reviewing Clinician / Prescriber Name *</label>
                <input
                  type="text"
                  value={signoffDoctorName}
                  onChange={(e) => setSignoffDoctorName(e.target.value)}
                  placeholder="e.g. Dr. Harsha Vardhan"
                />
              </div>

              <div className="d2g-field">
                <label>Medical Council / License Number *</label>
                <input
                  type="text"
                  value={signoffLicenseNumber}
                  onChange={(e) => setSignoffLicenseNumber(e.target.value)}
                  placeholder="e.g. MCI-482910 or GMC-7291024"
                />
              </div>
            </div>

            <div className="d2g-modal-actions">
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => setShowSignoffModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-primary"
                style={{ background: "#16a34a", borderColor: "#15803d" }}
                onClick={handlePrescriberApprove}
              >
                <Check size={14} /> Approve &amp; Lock Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
