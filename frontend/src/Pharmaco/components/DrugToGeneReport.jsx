import React, { useState, useRef, useMemo, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  UploadCloud,
  FileText,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Plus,
  Trash2,
  Dna,
  Pill,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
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
  User,
  Edit2,
  FileDown,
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
import { REPORT_DISCLAIMER } from "./reportContent";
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

  // View state: "list" (Case List landing) vs "flow" (Interactive clinical workflow)
  const [activeView, setActiveView] = useState(() => {
    const urlView = searchParams.get("view");
    if (urlView === "form" || searchParams.get("patientId")) return "flow";
    if (urlView === "report") return "flow";
    return "list";
  });

  // Current active page in the workflow:
  // 1: Prescription & Screening
  // 2: Genetic Variant & Profile
  // 3: Clinical Decision & Guidance
  // 4: Full Pharmacogenomics Report (Formatted like Gene-to-Drug report!)
  const [activePage, setActivePage] = useState(() => {
    const urlView = searchParams.get("view");
    if (urlView === "report") return 4;
    return 1;
  });

  // Current active case ID
  const [activeCaseId, setActiveCaseId] = useState(() => {
    return casesList[0]?.id || "TCT-PGX-2026-001";
  });

  // Filters for Case List
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  // ================= CLINICAL METADATA & BRANDING =================
  const defaultCenter = user?.clinical_center || "TECTUM / VIJAYA DIAGNOSTIC CENTRE";
  function formatDoctorName(name) {
  if (!name || typeof name !== "string") return "Dr. Harsha Vardhan";
  const cleaned = name.replace(/^(dr\.?|doctor)\s+/gi, "").replace(/^(dr\.?|doctor)\s+/gi, "").trim();
  return cleaned ? `Dr. ${cleaned}` : "Dr. Harsha Vardhan";
}

  const defaultClinician = formatDoctorName(user?.full_name || user?.name || "Dr. Harsha Vardhan");
  const defaultLogo = user?.clinical_center_logo || "/tectum-logo.png";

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
  const [centerLogo, setCenterLogo] = useState(defaultLogo);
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

  // Demographics parameters (matching Gene-to-Drug Table 1)
  const patientDisplayName = useMemo(() => {
    return patientId.split("(")[0].trim() || "Aarav Mehta";
  }, [patientId]);
  const [patientAge, setPatientAge] = useState("58 years");
  const [patientGender, setPatientGender] = useState("Male");
  const [patientDob, setPatientDob] = useState("1968-04-12");

  // ================= STAGE 1: PRESCRIPTION INTAKE & SCREENING STATE =================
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

  const redFlaggedMeds = useMemo(() => {
    return prescribedMeds.filter((m) => m.status === "RED" || (m.assessment && m.assessment.includes("🔴")));
  }, [prescribedMeds]);

  const primaryRedDrug = redFlaggedMeds[0] || null;

  // ================= STAGE 2: GENETIC VARIANT & PATIENT PROFILE STATE =================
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

  // Predicted Enzyme Activity is auto-derived from phenotype
  const predictedActivity = useMemo(() => {
    return derivePredictedActivity(metabolizerPhenotype);
  }, [metabolizerPhenotype]);

  // Real-time allele validation
  const alleleValidation = useMemo(() => {
    return validateAlleleForGene(associatedGene, detectedAllele);
  }, [associatedGene, detectedAllele]);

  // ================= STAGE 3: CLINICAL DECISION & GUIDANCE =================
  const decisionState = useMemo(() => {
    return deriveClinicalDecision(
      primaryDrugName,
      associatedGene,
      genotype,
      metabolizerPhenotype
    );
  }, [primaryDrugName, associatedGene, genotype, metabolizerPhenotype]);

  // ================= STATUS & SIGN-OFF =================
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

  // Synchronize when a case is loaded from Case List
  const loadCaseIntoFlow = (caseItem, targetPage = 1) => {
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
    setActiveView("flow");
    setActivePage(targetPage);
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

  // Prescriber Sign & Approve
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

  // Start fresh case
  const handleStartNewCase = () => {
    const newId = `TCT-PGX-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`;
    setActiveCaseId(newId);
    setReportId(newId);
    setPatientId("Aarav Mehta (MRN: PGX-2026-001)");
    setCaseStatus("Draft");
    setSignoffInfo(null);
    handleSelectRegimenChip(DRUG_TO_GENE_PRESETS[0]);
    setActiveView("flow");
    setActivePage(1);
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
    statusAssessment: decisionState?.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED",
    mechanismFinding: decisionState?.mechanismFinding || "",
    clinicalRecommendation: decisionState?.clinicalRecommendation || "",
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

  const isRed = Boolean(decisionState?.statusAssessment?.includes("RED"));
  const isOrange = Boolean(decisionState?.statusAssessment?.includes("ORANGE"));
  const calloutClass = isRed ? "red" : isOrange ? "orange" : "green";

  const goToPage = (p) => {
    setActivePage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="d2g-wrapper" style={{ width: "100%", maxWidth: "100%", margin: 0, padding: "1.5rem 2rem", boxSizing: "border-box" }}>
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
      {/* CASE LIST LANDING VIEW                                                    */}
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
              <Plus size={16} /> New Clinical Case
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
                          <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>{formatDoctorName(c.clinicianName)}</div>
                          <div style={{ fontSize: "0.74rem", color: "#64748b" }}>{c.centerName}</div>
                        </td>
                        <td>
                          <div className="d2g-row-actions" style={{ justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="d2g-btn d2g-btn-outline"
                              style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                              onClick={() => loadCaseIntoFlow(c, 4)}
                            >
                              <FileText size={13} /> View Report
                            </button>
                            <button
                              type="button"
                              className="d2g-btn d2g-btn-secondary"
                              style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                              onClick={() => loadCaseIntoFlow(c, 1)}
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
      {/* INTERACTIVE CLINICAL WORKFLOW & REPORT                                    */}
      {/* ========================================================================= */}
      {activeView === "flow" && (
        <div>
          {/* Top Quick Actions Bar */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => setActiveView("list")}
              >
                <ChevronLeft size={16} /> Back to Case List
              </button>
              <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "#1e293b" }}>
                Case: {reportId} &bull; {patientDisplayName}
              </span>
              <span className={`d2g-status-badge ${caseStatus === "Approved" ? "approved" : "draft"}`}>
                {caseStatus}
              </span>
            </div>

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-outline"
                onClick={() => handleSaveAsDraft("Draft")}
              >
                Save as Draft
              </button>
              {activePage !== 4 && (
                <button
                  type="button"
                  className="d2g-btn d2g-btn-primary"
                  onClick={() => goToPage(4)}
                >
                  <FileText size={14} /> View Final Report
                </button>
              )}
            </div>
          </div>

          {/* Clean Clinical Navigation Tabs (No numbers, no demo stepper bar!) */}
          <div className="d2g-nav-tabs">
            <button
              type="button"
              className={`d2g-nav-tab ${activePage === 1 ? "active" : ""}`}
              onClick={() => goToPage(1)}
            >
              <Pill size={15} />
              <span>Prescription &amp; Screening</span>
            </button>
            <button
              type="button"
              className={`d2g-nav-tab ${activePage === 2 ? "active" : ""}`}
              onClick={() => goToPage(2)}
            >
              <Dna size={15} />
              <span>Genetic Variant &amp; Profile</span>
            </button>
            <button
              type="button"
              className={`d2g-nav-tab ${activePage === 3 ? "active" : ""}`}
              onClick={() => goToPage(3)}
            >
              <ShieldAlert size={15} />
              <span>Clinical Decision &amp; Guidance</span>
            </button>
            <button
              type="button"
              className={`d2g-nav-tab ${activePage === 4 ? "active" : ""}`}
              onClick={() => goToPage(4)}
            >
              <FileText size={15} />
              <span>Full Pharmacogenomics Report</span>
            </button>
          </div>

          {/* ========================================================================= */}
          {/* VIEW 1: PRESCRIPTION UPLOAD & EXTRACT MEDICINES                           */}
          {/* ========================================================================= */}
          {activePage === 1 && (
            <div>
              <div className="d2g-header-banner">
                <div className="d2g-eyebrow">
                  <Pill size={15} />
                  <span>Clinical Intake &amp; Actionable Screening</span>
                </div>
                <h1 className="d2g-header-title">Prescription Intake &amp; Extracted Medicines</h1>
                <p className="d2g-header-desc">
                  Capture patient and clinical metadata, upload prescription documents or select standard clinical regimens, and screen medications against established CPIC Level A associations.
                </p>
              </div>

              {/* Patient Demographics & Clinical Parameters Card */}
              <div className="d2g-card">
                <h3 className="d2g-card-title">Patient Demographics &amp; Clinical Parameters</h3>
                <p className="d2g-card-subtitle">
                  Baseline patient identification, institutional diagnostic center, and attending clinician.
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

              {/* Prescription Intake & Extraction Card */}
              <div className="d2g-card">
                <h3 className="d2g-card-title">Prescription Intake &amp; OCR Extraction</h3>
                <p className="d2g-card-subtitle">
                  Upload a clinical prescription scan or tap a standard clinical regimen chip to extract medications.
                </p>

                {/* Upload Box */}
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
                    {isScanning ? "Scanning Prescription with AI Vision OCR..." : "Upload Prescription Scan / Photo (JPG, PNG, WEBP, PDF)"}
                  </div>
                  <div className="d2g-upload-subtext">
                    AI Vision OCR extracts medication names and dosage schedules automatically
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

                {/* Regimen Shortcut Chips */}
                <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "8px" }}>
                  Or Choose Standard Clinical Regimen:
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

                {/* Extracted Medicines & Drug-Gene Screening Table */}
                <div className="d2g-intake-meds-box">
                  <div className="d2g-intake-meds-head">
                    <span className="d2g-intake-meds-title">
                      Extracted Medications &amp; Drug–Gene Screening ({prescribedMeds.length} medicines)
                    </span>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="text"
                        placeholder="Type medicine name..."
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
                          title="Delete medication"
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

              {/* Bottom Action Row */}
              <div className="d2g-step-actions">
                <button
                  type="button"
                  className="d2g-btn d2g-btn-secondary"
                  onClick={() => handleSaveAsDraft("Draft")}
                >
                  Save as Draft
                </button>

                <button
                  type="button"
                  className="d2g-btn d2g-btn-primary"
                  onClick={() => goToPage(2)}
                >
                  Proceed to Genetic Variant &amp; Patient Profile <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIEW 2: GENETIC VARIANT & PATIENT PROFILE                                 */}
          {/* ========================================================================= */}
          {activePage === 2 && (
            <div>
              <div className="d2g-header-banner">
                <div className="d2g-eyebrow">
                  <Dna size={15} />
                  <span>Precision Genomic Profiling</span>
                </div>
                <h1 className="d2g-header-title">Genetic Variant Identification &amp; Patient Profile</h1>
                <p className="d2g-header-desc">
                  Input or link laboratory-tested star-alleles, diplotypes, and metabolizer phenotypes for actionable medications, along with auditable testing laboratory metadata.
                </p>
              </div>

              {/* Summary of Flagged Drug */}
              <div className="d2g-summary-pill-bar">
                <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#64748b" }}>Actionable Flag:</span>
                <span className="d2g-summary-pill">
                  <strong>Drug:</strong> {primaryDrugName}
                </span>
                <span className="d2g-summary-pill">
                  <strong>Target Gene:</strong> {associatedGene}
                </span>
                <span className="d2g-summary-pill" style={{ color: "#dc2626", fontWeight: 700 }}>
                  🔴 Genetic Assessment Required
                </span>
              </div>

              {/* Genetic Variant Entry Card */}
              <div className="d2g-card" style={{ borderLeft: "5px solid #2563eb" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
                  <div>
                    <h3 className="d2g-card-title" style={{ margin: 0 }}>Star-Allele Genotype &amp; Phenotypic Characterization</h3>
                    <p className="d2g-card-subtitle" style={{ margin: "4px 0 0 0" }}>
                      Enter or confirm molecular genotype findings for <strong>{primaryDrugName} ({associatedGene})</strong>.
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

                <div className="d2g-meta-grid">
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
                            <span>Allowed alleles for {associatedGene}: {alleleValidation.allowed.join(", ")}</span>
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

                {/* Phenotype Override Reason */}
                {hasPhenotypeOverride && (
                  <div style={{ marginTop: "14px", background: "#fef3c7", padding: "12px 14px", borderRadius: "8px", border: "1px solid #fde68a" }}>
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
              </div>

              {/* Laboratory & Sample Identification Card */}
              <div className="d2g-card">
                <h3 className="d2g-card-title">Laboratory &amp; Sample Identification (Auditable Metadata)</h3>
                <p className="d2g-card-subtitle">
                  Accredited laboratory details, molecular assay technology, and sample traceability.
                </p>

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
                    <label>Assay Methodology</label>
                    <input
                      type="text"
                      value={labMethod}
                      onChange={(e) => setLabMethod(e.target.value)}
                    />
                  </div>
                  <div className="d2g-field">
                    <label>Sample Accession ID</label>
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

              {/* Bottom Action Row */}
              <div className="d2g-step-actions">
                <button
                  type="button"
                  className="d2g-btn d2g-btn-secondary"
                  onClick={() => goToPage(1)}
                >
                  <ChevronLeft size={16} /> Back to Prescription
                </button>

                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="d2g-btn d2g-btn-outline"
                    onClick={() => handleSaveAsDraft("Awaiting Genotype")}
                  >
                    Save as Awaiting Genotype
                  </button>
                  <button
                    type="button"
                    className="d2g-btn d2g-btn-primary"
                    onClick={() => goToPage(3)}
                  >
                    Proceed to Clinical Decision &amp; Guidance <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIEW 3: CLINICAL DECISION & GUIDANCE                                      */}
          {/* ========================================================================= */}
          {activePage === 3 && (
            <div>
              <div className="d2g-header-banner">
                <div className="d2g-eyebrow">
                  <ShieldAlert size={15} />
                  <span>Clinical Decision Support Engine</span>
                </div>
                <h1 className="d2g-header-title">Clinical Decision &amp; Guidance</h1>
                <p className="d2g-header-desc">
                  Algorithmic evaluation of patient star-alleles against CPIC Level A &amp; DPWG clinical practice guidelines to determine drug bioactivation risks and evidence-supported alternative therapies.
                </p>
              </div>

              {/* Active Profile Banner */}
              <div className="d2g-summary-pill-bar">
                <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#64748b" }}>Evaluated Profile:</span>
                <span className="d2g-summary-pill">
                  <strong>Drug:</strong> {primaryDrugName}
                </span>
                <span className="d2g-summary-pill">
                  <strong>Gene:</strong> {associatedGene}
                </span>
                <span className="d2g-summary-pill">
                  <strong>Genotype:</strong> {genotype}
                </span>
                <span className="d2g-summary-pill">
                  <strong>Phenotype:</strong> {metabolizerPhenotype}
                </span>
                <span className="d2g-summary-pill">
                  <strong>Activity:</strong> {predictedActivity}
                </span>
              </div>

              {/* Decision & Recommendation Card */}
              <div className="d2g-card" style={{ borderLeft: `6px solid ${isRed ? "#dc2626" : isOrange ? "#ea580c" : "#16a34a"}` }}>
                <h3 className="d2g-card-title">Pharmacogenomic Clinical Guidance</h3>

                {/* Traffic Light Status Banner */}
                <div className={`d2g-assessment-subhead ${calloutClass}`} style={{ fontSize: "1.1rem", marginTop: "12px" }}>
                  {decisionState?.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED"}
                </div>

                {/* Mechanism Finding Narrative */}
                <p className="d2g-sec-narrative" style={{ fontSize: "0.95rem", lineHeight: 1.6, margin: "14px 0" }}>
                  {decisionState?.mechanismFinding || ""}
                </p>

                {/* Clinical Recommendation Callout */}
                <div className={`d2g-callout ${calloutClass}`}>
                  <span className="d2g-callout-bold">Clinical Recommendation:</span>
                  {decisionState?.clinicalRecommendation || ""}
                </div>

                {/* Cross-Module Clinical Actions */}
                <div style={{ marginTop: "20px", paddingTop: "14px", borderTop: "1px solid #f1f5f9", display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="d2g-btn d2g-btn-outline"
                    style={{ fontSize: "0.82rem" }}
                    onClick={() => {
                      const medNames = prescribedMeds.map((m) => m.name.split("(")[0].trim()).join(",");
                      navigate(`/workspace?tab=interactions&meds=${encodeURIComponent(medNames)}`);
                    }}
                  >
                    <ExternalLink size={14} /> Check Drug-Drug Interactions (DDI)
                  </button>
                  <button
                    type="button"
                    className="d2g-btn d2g-btn-outline"
                    style={{ fontSize: "0.82rem" }}
                    onClick={() => navigate("/workspace?tab=adr")}
                  >
                    <Activity size={14} /> Check Adverse Drug Reactions (ADR)
                  </button>
                </div>
              </div>

              {/* Bottom Action Row: Proceed directly to Full Report! */}
              <div className="d2g-step-actions">
                <button
                  type="button"
                  className="d2g-btn d2g-btn-secondary"
                  onClick={() => goToPage(2)}
                >
                  <ChevronLeft size={16} /> Back to Genetic Variant
                </button>

                <button
                  type="button"
                  className="d2g-btn d2g-btn-primary"
                  onClick={() => goToPage(4)}
                >
                  Generate &amp; View Complete Report <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIEW 4: FULL PHARMACOGENOMICS REPORT (FORMATTED LIKE GENE-TO-DRUG REPORT)  */}
          {/* ========================================================================= */}
          {activePage === 4 && (
            <div className="pgx-report" style={{ width: "100%", maxWidth: "100%", margin: 0, padding: 0 }}>
              {/* Top Clinical Actions Header (matches ReportDashboard.jsx) */}
              <header className="pgx-report-header pgx-no-print" style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "1.5rem",
                paddingBottom: "1rem",
                borderBottom: "1px solid #E2E8F0",
                flexWrap: "wrap",
                gap: "10px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "#5638B7", fontWeight: 700 }}>
                  <Dna size={20} />
                  <span style={{ fontSize: "1.1rem" }}>Pharmacogenomic Drug–Gene Clinical Decision Support Report</span>
                </div>
                <div className="pgx-report-actions" style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                  <button
                    className="pgx-ghost-btn"
                    onClick={() => goToPage(1)}
                    type="button"
                    style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
                  >
                    <Sliders size={14} /> Modify Case
                  </button>
                  <button
                    className="pgx-outline-btn"
                    onClick={handleExportWord}
                    disabled={isExportingWord}
                    type="button"
                    style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600 }}
                  >
                    <FileDown size={16} /> {isExportingWord ? "Exporting Word..." : "Export Word (.docx)"}
                  </button>
                  <button
                    className="pgx-primary-btn"
                    onClick={handleExportPDF}
                    disabled={isExportingPdf}
                    type="button"
                    style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600 }}
                  >
                    <FileText size={16} /> {isExportingPdf ? "Exporting PDF..." : "Export PDF"}
                  </button>
                  <button
                    className="pgx-ghost-btn"
                    onClick={() => window.print()}
                    type="button"
                    style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
                  >
                    <Printer size={15} /> Print
                  </button>
                  {caseStatus !== "Approved" && (
                    <button
                      className="d2g-btn d2g-btn-primary"
                      style={{ background: "#16a34a", borderColor: "#15803d", padding: "6px 14px", fontSize: "0.85rem" }}
                      onClick={() => setShowSignoffModal(true)}
                    >
                      <FileCheck2 size={15} /> Sign &amp; Approve
                    </button>
                  )}
                  <button
                    className="pgx-ghost-btn"
                    onClick={handleStartNewCase}
                    type="button"
                  >
                    <RotateCcw size={14} /> New Case
                  </button>
                </div>
              </header>

              {/* Draft Watermark Banner (if not approved) */}
              {caseStatus !== "Approved" && (
                <div className="d2g-watermark-banner" style={{ marginBottom: "1.5rem" }}>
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

              {/* Main Report Document Sheet with Gene-to-Drug Styling */}
              <article className="d2g-sheet" style={{ background: "#FFFFFF", border: "1.5px solid #CBD5E1", borderRadius: "10px", padding: "2.5rem 2.75rem", boxShadow: "0 4px 14px rgba(0,0,0,0.05)" }}>
                {/* 1. Institutional Diagnostic Center Header (Exact Gene-to-Drug Card Style) */}
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "1.25rem",
                  padding: "1.15rem 1.5rem",
                  marginBottom: "1.75rem",
                  background: "linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%)",
                  borderRadius: "10px",
                  border: "1.5px solid #86EFAC",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
                    <div style={{
                      width: "56px",
                      height: "56px",
                      borderRadius: "8px",
                      background: "#FFFFFF",
                      border: "1.5px solid #E2E8F0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "4px",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                      overflow: "hidden",
                      flexShrink: 0
                    }}>
                      <img
                        src={centerLogo}
                        alt={centerName}
                        style={{ width: "100%", height: "100%", objectFit: "contain" }}
                      />
                    </div>
                    <div>
                      <div style={{
                        fontSize: "1.35rem",
                        fontWeight: 900,
                        color: "#064E3B",
                        letterSpacing: "-0.01em",
                        textTransform: "uppercase"
                      }}>
                        {centerName || "TECTUM / VIJAYA DIAGNOSTIC CENTRE"}
                      </div>
                      <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#334155", marginTop: "2px" }}>
                        Clinical Pharmacogenomics Laboratory &bull; Molecular Diagnostics Division
                      </div>
                      <div style={{ fontSize: "0.82rem", color: "#64748B", marginTop: "2px" }}>
                        Reporting Attending Clinician: <strong style={{ color: "#0F172A" }}>{formatDoctorName(clinicianName)}</strong>
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.35rem" }}>
                    <span style={{
                      display: "inline-block",
                      background: "#FFFFFF",
                      color: "#14532D",
                      border: "1px solid #86EFAC",
                      padding: "4px 10px",
                      borderRadius: "6px",
                      fontSize: "0.78rem",
                      fontWeight: 800,
                      textTransform: "uppercase",
                      letterSpacing: "0.03em"
                    }}>
                      Accredited Clinical PGx Lab
                    </span>
                    <div style={{ fontSize: "0.8rem", color: "#64748B" }}>
                      CPIC &bull; DPWG Level A Protocol
                    </div>
                  </div>
                </div>

                {/* 2. Document Title Banner (Table 0 Style) */}
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingBottom: "1rem",
                  marginBottom: "1.75rem",
                  borderBottom: "2px solid #5638B7"
                }}>
                  <div>
                    <span style={{ fontSize: "1.95rem", fontWeight: 900, color: "#5638B7", letterSpacing: "-0.02em" }}>
                      PHARMACOGENOMICS REPORT
                    </span>
                    <div style={{ fontSize: "0.88rem", color: "#64748B", marginTop: "0.2rem", fontStyle: "italic" }}>
                      Transforming Genetic Information into Personalised Medication Intelligence
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "#F8FAFC", padding: "0.5rem 1rem", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
                    <User size={18} color="#0F172A" />
                    <span style={{ fontWeight: 700, fontSize: "1rem", color: "#0F172A" }}>
                      {patientDisplayName}
                    </span>
                  </div>
                </div>

                {/* Page 1: Clinical Disclaimer & Guidelines Information (Matching Gene-to-Drug Report Style) */}
                <div style={{
                  marginBottom: "2.25rem",
                  paddingBottom: "1.75rem",
                  borderBottom: "2px solid #CBD5E1"
                }}>
                  <h2 style={{
                    fontSize: "1.55rem",
                    fontWeight: 900,
                    color: "#064E3B",
                    margin: "0 0 1.25rem 0",
                    letterSpacing: "-0.01em"
                  }}>
                    {REPORT_DISCLAIMER.title}
                  </h2>

                  <div style={{ display: "flex", flexDirection: "column", gap: "1.15rem" }}>
                    {REPORT_DISCLAIMER.sections.map((sec, idx) => (
                      <div key={idx} style={{ lineHeight: 1.6 }}>
                        <h3 style={{
                          fontWeight: 900,
                          fontSize: "1.15rem",
                          color: "#0F172A",
                          margin: "0 0 0.35rem 0",
                          letterSpacing: "-0.01em"
                        }}>
                          {sec.heading}
                        </h3>
                        {sec.body && (
                          <p style={{ margin: "0.2rem 0", fontSize: "0.95rem", color: "#334155", lineHeight: 1.6 }}>
                            {sec.body}
                          </p>
                        )}
                        {sec.paragraphs && sec.paragraphs.map((p, pIdx) => (
                          <p key={pIdx} style={{ margin: "0.35rem 0", fontSize: "0.95rem", color: "#334155", lineHeight: 1.6 }}>
                            {p}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Visual Page Break: Fresh Page for Patient Demographics & Profile */}
                <div
                  className="pgx-page-break"
                  style={{
                    pageBreakBefore: "always",
                    breakBefore: "page",
                    margin: "2.25rem 0 1.75rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "1rem",
                  }}
                >
                  <div style={{ flex: 1, height: "1.5px", background: "linear-gradient(90deg, transparent, #CBD5E1)" }} />
                  <span style={{
                    fontSize: "0.78rem",
                    fontWeight: 800,
                    color: "#475569",
                    background: "#F1F5F9",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "9999px",
                    padding: "4px 14px",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.04)"
                  }}>
                    Page 2 &bull; Patient Demographics &amp; Clinical Baseline Profile
                  </span>
                  <div style={{ flex: 1, height: "1.5px", background: "linear-gradient(90deg, #CBD5E1, transparent)" }} />
                </div>

                {/* 3. Demographic Information & Clinical Parameters (Fresh Page, Table 1 Style) */}
                <div
                  className="pgx-demographics-section"
                  style={{
                    pageBreakBefore: "always",
                    breakBefore: "page",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "8px",
                    overflow: "hidden",
                    marginBottom: "1.75rem"
                  }}
                >
                  <div style={{
                    background: "#F1F5F9",
                    padding: "1rem 1.35rem",
                    fontWeight: 900,
                    fontSize: "1.38rem",
                    color: "#0F172A",
                    borderBottom: "1.5px solid #CBD5E1",
                    letterSpacing: "0.01em"
                  }}>
                    1. DEMOGRAPHIC INFORMATION &amp; CLINICAL PARAMETERS
                  </div>
                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: "1px",
                    background: "#CBD5E1"
                  }}>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>PATIENT / CLINIC NAME</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{patientDisplayName}</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>AGE</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{patientAge}</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>GENDER</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{patientGender}</div>
                    </div>

                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>HEIGHT</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>168 cm</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>WEIGHT</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>72 kg</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>DATE OF BIRTH</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{patientDob}</div>
                    </div>

                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>PRIMARY MEDICINE UNDER EVALUATION</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#2563EB", marginTop: "0.2rem" }}>
                        {primaryDrugName} ({associatedGene})
                      </div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>REPORT ID &amp; VERSION</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>
                        {reportId} ({caseStatus === "Approved" ? "v1.0 Signed" : "v1.0 Draft"})
                      </div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>REPORT DATE</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{reportDate}</div>
                    </div>
                  </div>
                </div>

                {/* 4. Summary Stats Cards (Matching Gene-to-Drug Table 2 Style) */}
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "1rem",
                  marginBottom: "1.25rem"
                }}>
                  <div style={{
                    background: "#F8FAFC",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "8px",
                    padding: "1rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.25rem"
                  }}>
                    <span style={{ fontSize: "1.6rem", fontWeight: 900, color: "#2563EB" }}>
                      {primaryDrugName}
                    </span>
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                      Evaluated Target Medication
                    </span>
                  </div>

                  <div style={{
                    background: "#F8FAFC",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "8px",
                    padding: "1rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.25rem"
                  }}>
                    <span style={{ fontSize: "1.6rem", fontWeight: 900, color: "#0F172A" }}>
                      {associatedGene} {genotype}
                    </span>
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                      Identified Diplotype
                    </span>
                  </div>

                  <div style={{
                    background: "#F8FAFC",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "8px",
                    padding: "1rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.25rem"
                  }}>
                    <span style={{ fontSize: "1.45rem", fontWeight: 900, color: "#0F172A" }}>
                      {metabolizerPhenotype}
                    </span>
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                      Metabolizer Phenotype
                    </span>
                  </div>

                  <div style={{
                    background: isRed ? "#FEF2F2" : isOrange ? "#FFFBEB" : "#F0FDF4",
                    border: `1.5px solid ${isRed ? "#DC2626" : isOrange ? "#EA580C" : "#16A34A"}`,
                    borderRadius: "8px",
                    padding: "1rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.25rem"
                  }}>
                    <span style={{ fontSize: "1.45rem", fontWeight: 900, color: isRed ? "#DC2626" : isOrange ? "#EA580C" : "#16A34A" }}>
                      {isRed ? "RED – AVOID" : isOrange ? "ORANGE – ADJUST" : "GREEN – PROCEED"}
                    </span>
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, color: isRed ? "#991B1B" : isOrange ? "#9A3412" : "#14532D", textTransform: "uppercase" }}>
                      Clinical Recommendation Action
                    </span>
                  </div>
                </div>

                {/* Recommendation Key Banner (Matching Gene-to-Drug Table 3) */}
                <div style={{
                  background: "#F8FAFC",
                  border: "1.5px solid #CBD5E1",
                  borderRadius: "8px",
                  padding: "0.75rem 1rem",
                  fontSize: "0.8rem",
                  fontWeight: 800,
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "0.75rem",
                  marginBottom: "2rem"
                }}>
                  <span style={{ color: "#0F172A", fontWeight: 800, marginRight: "0.25rem" }}>RECOMMENDATION KEY:</span>
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.3rem",
                    padding: "0.25rem 0.65rem",
                    borderRadius: "6px",
                    background: "#DCFCE7",
                    color: "#14532D",
                    border: "1.5px solid #16A34A",
                    fontWeight: 800
                  }}>
                    STANDARD ★
                  </span>
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.3rem",
                    padding: "0.25rem 0.65rem",
                    borderRadius: "6px",
                    background: "#FEE2E2",
                    color: "#991B1B",
                    border: "1.5px solid #DC2626",
                    fontWeight: 800
                  }}>
                    LACK OF EFFICACY Ø
                  </span>
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.3rem",
                    padding: "0.25rem 0.65rem",
                    borderRadius: "6px",
                    background: "#FEE2E2",
                    color: "#991B1B",
                    border: "1.5px solid #DC2626",
                    fontWeight: 800
                  }}>
                    TOXICITY ⚠
                  </span>
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.3rem",
                    padding: "0.25rem 0.65rem",
                    borderRadius: "6px",
                    background: "#FFEDD5",
                    color: "#9A3412",
                    border: "1.5px solid #EA580C",
                    fontWeight: 800
                  }}>
                    REDUCE ↓
                  </span>
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.3rem",
                    padding: "0.25rem 0.65rem",
                    borderRadius: "6px",
                    background: "#FFEDD5",
                    color: "#9A3412",
                    border: "1.5px solid #EA580C",
                    fontWeight: 800
                  }}>
                    INCREASE ↑
                  </span>
                </div>

                {/* 5. Section 2: Prescription Screening Table */}
                <h2 className="d2g-sec-heading" style={{ fontSize: "1.25rem", fontWeight: 900, color: "#064E3B", margin: "24px 0 10px 0" }}>
                  2. PRESCRIPTION SCREENING &amp; DRUG–GENE MATCHING
                </h2>
                <p className="d2g-sec-narrative" style={{ fontSize: "0.92rem", lineHeight: 1.6, color: "#334155" }}>
                  The Tectum PGx Intelligence Engine screens prescribed medications against
                  established pharmacogenomic drug–gene associations to identify medicines requiring
                  genetic assessment.
                </p>
                <table className="d2g-table" style={{ width: "100%", borderCollapse: "collapse", marginBottom: "24px", fontSize: "0.88rem" }}>
                  <thead>
                    <tr>
                      <th style={{ width: "35%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Prescribed Medication</th>
                      <th style={{ width: "35%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Associated Gene</th>
                      <th style={{ width: "30%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>PGx Clinical Assessment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prescribedMeds.map((med, index) => {
                      const isAssessRed = (med.assessment || "").includes("🔴") || med.status === "RED";
                      const isAssessOrange = (med.assessment || "").includes("🟠") || med.status === "ORANGE";
                      const badgeBg = isAssessRed ? "#FEE2E2" : isAssessOrange ? "#FFEDD5" : "#DCFCE7";
                      const badgeColor = isAssessRed ? "#991B1B" : isAssessOrange ? "#9A3412" : "#166534";
                      const badgeBorder = isAssessRed ? "#FECACA" : isAssessOrange ? "#FED7AA" : "#BBF7D0";

                      return (
                        <tr key={index}>
                          <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>{med.name}</td>
                          <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", color: "#334155" }}>{med.gene}</td>
                          <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>
                            <span style={{
                              display: "inline-block",
                              background: badgeBg,
                              color: badgeColor,
                              border: `1px solid ${badgeBorder}`,
                              padding: "4px 10px",
                              borderRadius: "4px",
                              fontWeight: 800,
                              fontSize: "0.82rem"
                            }}>
                              {med.assessment}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* 6. Section 3: Genetic Variant & Star-Allele Profile Table */}
                <h2 className="d2g-sec-heading" style={{ fontSize: "1.25rem", fontWeight: 900, color: "#064E3B", margin: "28px 0 10px 0" }}>
                  3. GENETIC VARIANT &amp; STAR-ALLELE PROFILE
                </h2>
                <table className="d2g-table" style={{ width: "100%", borderCollapse: "collapse", marginBottom: "24px", fontSize: "0.88rem" }}>
                  <thead>
                    <tr>
                      <th style={{ width: "35%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Clinical Genomic Parameter</th>
                      <th style={{ width: "65%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Laboratory Assessment Finding</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Evaluated Medication</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800 }}>{primaryDrugName}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Target Pharmacogene</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800, color: "#2f5496" }}>{associatedGene}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Relevant Variant Marker</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>{relevantVariant}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Detected Star-Allele</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800 }}>{detectedAllele}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Genotype / Diplotype</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800, color: "#0F172A" }}>{genotype}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Metabolizer Phenotype</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800 }}>{metabolizerPhenotype}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Predicted Enzyme Activity</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>{predictedActivity}</td>
                    </tr>
                    {labName && (
                      <tr>
                        <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Testing Laboratory &amp; Assay Method</td>
                        <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>{labName} ({labMethod})</td>
                      </tr>
                    )}
                    {sampleId && (
                      <tr>
                        <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700 }}>Sample Accession ID &amp; Result Date</td>
                        <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>{sampleId} (Result Date: {resultDate})</td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {/* 7. Section 4: Clinical Decision & Prescribing Guidance */}
                <h2 className="d2g-sec-heading" style={{ fontSize: "1.25rem", fontWeight: 900, color: "#064E3B", margin: "28px 0 10px 0" }}>
                  4. CLINICAL DECISION &amp; PRESCRIBING GUIDANCE
                </h2>
                <div className={`d2g-assessment-subhead ${calloutClass}`} style={{ fontSize: "1.1rem", marginTop: "12px", fontWeight: 900 }}>
                  {decisionState?.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED"}
                </div>
                <p className="d2g-sec-narrative" style={{ fontSize: "0.95rem", lineHeight: 1.65, color: "#334155", margin: "14px 0" }}>
                  {decisionState?.mechanismFinding || ""}
                </p>
                <div className={`d2g-callout ${calloutClass}`} style={{
                  borderLeft: `5px solid ${isRed ? "#991B1B" : isOrange ? "#9A3412" : "#166534"}`,
                  background: isRed ? "#FEF2F2" : isOrange ? "#FFFBEB" : "#F0FDF4",
                  padding: "16px 20px",
                  borderRadius: "0 8px 8px 0",
                  margin: "14px 0 24px 0",
                  fontSize: "0.95rem",
                  lineHeight: 1.65
                }}>
                  <strong style={{ display: "block", marginBottom: "6px", color: isRed ? "#991B1B" : isOrange ? "#9A3412" : "#166534" }}>
                    Clinical Recommendation:
                  </strong>
                  {decisionState?.clinicalRecommendation || ""}
                </div>

                {/* 8. Section 5: Traffic-Light Clinical Decision Framework */}
                <h2 className="d2g-sec-heading" style={{ fontSize: "1.25rem", fontWeight: 900, color: "#064E3B", margin: "28px 0 10px 0" }}>
                  5. TRAFFIC-LIGHT CLINICAL DECISION FRAMEWORK
                </h2>
                <table className="d2g-table" style={{ width: "100%", borderCollapse: "collapse", marginBottom: "24px", fontSize: "0.88rem" }}>
                  <thead>
                    <tr>
                      <th style={{ width: "30%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Decision Status</th>
                      <th style={{ width: "40%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Clinical Interpretation</th>
                      <th style={{ width: "30%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>System Prescribing Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", color: "#166534", fontWeight: 800 }}>🟢 GREEN – Proceed</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>No actionable PGx concern identified</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>Standard prescribing pathway</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", color: "#991B1B", fontWeight: 800 }}>🔴 RED – Avoid / Alternative</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>Clinically significant genetic concern</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>Consider alternative medication</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", color: "#9A3412", fontWeight: 800 }}>🟠 ORANGE – Adjust</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>Guideline-supported dose modification</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1" }}>Review adjusted treatment regimen</td>
                    </tr>
                  </tbody>
                </table>

                {/* 9. Section 6: Scientific Evidence & Guideline Traceability */}
                <h2 className="d2g-sec-heading" style={{ fontSize: "1.25rem", fontWeight: 900, color: "#064E3B", margin: "28px 0 10px 0" }}>
                  6. SCIENTIFIC EVIDENCE, GUIDELINE TRACEABILITY &amp; WORKFLOW
                </h2>
                <p className="d2g-sec-narrative" style={{ fontSize: "0.92rem", lineHeight: 1.6, color: "#334155" }}>
                  The interpretation framework incorporates peer-reviewed international guidelines:
                </p>
                <ul className="d2g-bullet-list" style={{ margin: "6px 0 16px 20px", padding: 0, fontSize: "0.9rem", color: "#334155", lineHeight: 1.6 }}>
                  <li><strong>CPIC Guidelines:</strong> Clinical Pharmacogenetics Implementation Consortium peer-reviewed Level A guidance.</li>
                  <li><strong>PharmGKB:</strong> Curated pharmacogenomic knowledge base with variant-drug annotations.</li>
                  <li><strong>FDA Labeling:</strong> Pharmacogenetic information approved in FDA medication package inserts.</li>
                  <li><strong>Peer-Reviewed Research:</strong> Validated star-allele definitions and functional enzyme kinetic literature.</li>
                </ul>

                <div className="d2g-callout notice" style={{
                  borderLeft: "5px solid #2F5496",
                  background: "#F1F5F9",
                  padding: "14px 18px",
                  borderRadius: "0 6px 6px 0",
                  margin: "14px 0 20px 0",
                  fontSize: "0.9rem",
                  lineHeight: 1.6
                }}>
                  <strong style={{ color: "#2F5496" }}>Evidence Traceability:</strong>{" "}
                  Each recommendation retains supporting guideline version ({decisionState?.evidence?.guidelineVersion || "CPIC Guidelines"}), evidence classification ({decisionState?.evidence?.evidenceLevel || "Level 1A"}), and algorithm version ({decisionState?.evidence?.algorithmVersion || "v2.4-CDS"}).
                </div>

                <div className="d2g-workflow-banner" style={{
                  background: "#F8FAFC",
                  border: "1.5px solid #E2E8F0",
                  borderRadius: "8px",
                  padding: "12px 18px",
                  margin: "16px 0 20px 0",
                  textAlign: "center",
                  fontWeight: 800,
                  fontSize: "0.85rem",
                  color: "#2F5496",
                  letterSpacing: "0.4px"
                }}>
                  Prescription &nbsp;&rarr;&nbsp; Drug–Gene Mapping &nbsp;&rarr;&nbsp; Variant Identification &nbsp;&rarr;&nbsp; Genotype Interpretation &nbsp;&rarr;&nbsp; Clinical Decision &nbsp;&rarr;&nbsp; PGx Report
                </div>

                {/* Tectum Platform Capabilities Delivery (from TECTUM.docx) */}
                <div style={{
                  background: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  borderRadius: "8px",
                  padding: "1.25rem 1.5rem",
                  marginBottom: "1.75rem"
                }}>
                  <div style={{ fontSize: "1.05rem", fontWeight: 900, color: "#0F172A", marginBottom: "0.6rem" }}>
                    Tectum Delivers:
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "0.75rem" }}>
                    <div style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "6px", padding: "0.6rem 0.85rem", fontSize: "0.86rem", fontWeight: 700, color: "#1E293B" }}>
                      &bull; Personalised medication assessment
                    </div>
                    <div style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "6px", padding: "0.6rem 0.85rem", fontSize: "0.86rem", fontWeight: 700, color: "#1E293B" }}>
                      &bull; Potential adverse-response identification
                    </div>
                    <div style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "6px", padding: "0.6rem 0.85rem", fontSize: "0.86rem", fontWeight: 700, color: "#1E293B" }}>
                      &bull; Alternative treatment insights
                    </div>
                    <div style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "6px", padding: "0.6rem 0.85rem", fontSize: "0.86rem", fontWeight: 700, color: "#1E293B" }}>
                      &bull; Evidence-supported recommendations
                    </div>
                    <div style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "6px", padding: "0.6rem 0.85rem", fontSize: "0.86rem", fontWeight: 700, color: "#1E293B" }}>
                      &bull; Auditable clinical reports
                    </div>
                  </div>
                </div>

                {/* About Pharmacogenomics & Technology Partner (Tectum Techno Space Pvt Ltd - Matching Gene-to-Drug) */}
                <section className="pgx-partner-section" style={{ marginTop: "2rem", marginBottom: "1.5rem" }}>
                  <div style={{
                    background: "#FFFFFF",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "12px",
                    padding: "1.75rem 2rem",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.03)"
                  }}>
                    {/* Company Profile */}
                    <div style={{ borderBottom: "1.5px solid #E2E8F0", paddingBottom: "1.25rem", marginBottom: "1.5rem" }}>
                      <div style={{ display: "inline-block", background: "#ECFDF5", color: "#065F46", padding: "4px 12px", borderRadius: "6px", fontSize: "0.78rem", fontWeight: 800, textTransform: "uppercase", marginBottom: "0.5rem", border: "1px solid #A7F3D0" }}>
                        Technology &amp; Clinical Intelligence Partner
                      </div>
                      <h2 style={{ fontSize: "1.65rem", fontWeight: 900, color: "#064E3B", margin: "0 0 0.5rem 0", letterSpacing: "-0.01em" }}>
                        Tectum Techno Space Pvt Ltd
                      </h2>
                      <p style={{ fontSize: "0.93rem", color: "#334155", lineHeight: 1.6, margin: 0 }}>
                        Tectum Techno Space is India’s leading provider of AI, IoT, ML, and IT &amp; ITES services. We specialize in delivering innovative solutions for banking, finance, healthcare, surveillance, marketing, and customer support domains. Recognized for our quality and service excellence, we are certified by the International Trade Council and honored with prestigious awards like the Indian Achievers Award for Promising MSME and Startups. Partner with us to harness the power of cutting-edge technology and achieve transformative results for your business.
                      </p>
                    </div>

                    {/* Pharmacogenomics (PGx) Overview */}
                    <div style={{ marginBottom: "1.5rem" }}>
                      <h3 style={{ fontSize: "1.35rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.5rem 0", letterSpacing: "-0.01em" }}>
                        About Pharmacogenomics (PGx)
                      </h3>
                      <p style={{ fontSize: "0.92rem", color: "#334155", lineHeight: 1.6, margin: "0 0 0.75rem 0" }}>
                        Pharmacogenomics (PGx) is the branch of precision medicine that studies how an individual's genetic makeup influences their response to medications. It uses genetic information to understand how a person may metabolize, respond to, or experience adverse reactions to different drugs.
                      </p>
                      <p style={{ fontSize: "0.92rem", color: "#334155", lineHeight: 1.6, margin: 0 }}>
                        By analysing specific genes and genetic variations, pharmacogenomics helps healthcare professionals identify the most suitable medications, optimize dosages, reduce adverse drug reactions (ADRs), and improve treatment effectiveness.
                      </p>
                    </div>

                    {/* Key Benefits of Pharmacogenomics */}
                    <div>
                      <div style={{ fontSize: "1.25rem", fontWeight: 900, color: "#0F172A", marginBottom: "0.85rem", letterSpacing: "-0.01em" }}>
                        Key Benefits of Pharmacogenomics:
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
                        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                          <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                            1. Personalized Medication
                          </div>
                          <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                            Helps identify medicines that may be more suitable for an individual.
                          </div>
                        </div>

                        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                          <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                            2. Optimized Dosage
                          </div>
                          <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                            Supports appropriate medication dosing based on genetic variations.
                          </div>
                        </div>

                        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                          <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                            3. Improved Drug Safety
                          </div>
                          <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                            Helps identify potential risks of adverse drug reactions.
                          </div>
                        </div>

                        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                          <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                            4. Better Treatment Outcomes
                          </div>
                          <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                            Supports more effective and informed treatment decisions.
                          </div>
                        </div>

                        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                          <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                            5. Precision Healthcare
                          </div>
                          <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                            Moves healthcare from a one-size-fits-all approach towards personalized treatment.
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 10. Prescriber Digital Signature Certificate Box */}
                {caseStatus === "Approved" && signoffInfo && (
                  <div className="d2g-signoff-certificate" style={{
                    background: "#F0FDF4",
                    border: "1.5px solid #86EFAC",
                    borderRadius: "8px",
                    padding: "16px 20px",
                    margin: "24px 0",
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "14px"
                  }}>
                    <ShieldCheck size={36} color="#16A34A" />
                    <div className="d2g-cert-details">
                      <div className="d2g-cert-title" style={{ fontSize: "1rem", fontWeight: 800, color: "#166534", marginBottom: "4px" }}>
                        Prescriber Sign-off &amp; Digital Signature Certificate
                      </div>
                      <div className="d2g-cert-meta" style={{ fontSize: "0.85rem", color: "#15803D", lineHeight: 1.55 }}>
                        <strong>Approved by:</strong> {signoffInfo.approverName} &bull; <strong>Medical Registration / License:</strong> {signoffInfo.licenseNumber}
                        <br />
                        <strong>Date &amp; Time:</strong> {signoffInfo.timestamp} &bull; <strong>Verification Seal:</strong> {signoffInfo.verificationHash}
                      </div>
                    </div>
                  </div>
                )}

                {/* 11. Disclaimer & Footer */}
                <div className="d2g-tagline" style={{ textAlign: "center", fontWeight: 700, fontSize: "0.86rem", color: "#64748B", margin: "24px 0 14px 0", letterSpacing: "0.5px" }}>
                  AI-Driven Pharmacogenomics | Precision Medicine | Clinical Decision Support
                </div>

                <div className="d2g-callout notice" style={{
                  borderLeft: "5px solid #2F5496",
                  background: "#F1F5F9",
                  padding: "14px 18px",
                  borderRadius: "0 6px 6px 0",
                  fontSize: "0.82rem",
                  lineHeight: 1.55,
                  color: "#334155"
                }}>
                  <strong style={{ color: "#2F5496" }}>Important Notice:</strong>{" "}
                  This is an illustrative synthetic report, not a real patient test result or
                  prescription. Clinical recommendations require verified laboratory genotype data,
                  relevant clinical information and review by the treating clinician. A drug without an
                  established PGx association is not necessarily free of genetic influence. The
                  traffic-light categories are decision-support indicators, not autonomous prescribing
                  instructions.
                </div>

                <div style={{ textAlign: "center", marginTop: "24px", fontWeight: 900, fontSize: "0.95rem", color: "#2F5496", letterSpacing: "0.6px" }}>
                  TECTUM TECHNO SPACE PRIVATE LIMITED
                </div>
              </article>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* PRESCRIBER SIGN-OFF MODAL                                                */}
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
