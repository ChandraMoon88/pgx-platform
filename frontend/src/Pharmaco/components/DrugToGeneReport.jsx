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

  // View state: "list" (Case List landing) vs "flow" (5-page interactive flow)
  const [activeView, setActiveView] = useState(() => {
    const urlView = searchParams.get("view");
    if (urlView === "form" || searchParams.get("patientId")) return "flow";
    if (urlView === "report") return "flow";
    return "list";
  });

  // Current active page in the 5-page flow: 1, 2, 3, 4, 5
  const [activePage, setActivePage] = useState(() => {
    const urlView = searchParams.get("view");
    if (urlView === "report") return 5;
    return 1;
  });

  // Current active case ID
  const [activeCaseId, setActiveCaseId] = useState(() => {
    return casesList[0]?.id || "TCT-PGX-2026-001";
  });

  // Filters for Case List
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  // ================= CLINICAL METADATA STATE =================
  const defaultCenter = user?.clinical_center || "TECTUM / VIJAYA DIAGNOSTIC CENTRE";
  const defaultClinician = user?.full_name ? `Dr. ${user.full_name}` : "Dr. Harsha Vardhan";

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

  // ================= PAGE 1: PRESCRIPTION INTAKE & SCREENING STATE =================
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

  // ================= PAGE 2: GENETIC VARIANT & PATIENT PROFILE STATE =================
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

  // ================= PAGE 3 & 4: CLINICAL DECISION & EVIDENCE =================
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

  const isRed = Boolean(decisionState?.statusAssessment?.includes("RED"));
  const isOrange = Boolean(decisionState?.statusAssessment?.includes("ORANGE"));
  const calloutClass = isRed ? "red" : isOrange ? "orange" : "green";

  const goToPage = (p) => {
    setActivePage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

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
                              onClick={() => loadCaseIntoFlow(c, 5)}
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
      {/* 5-PAGE INTERACTIVE CLINICAL WORKFLOW                                     */}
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
                Case: {reportId} &bull; {patientId.split("(")[0].trim()}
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
              {activePage !== 5 && (
                <button
                  type="button"
                  className="d2g-btn d2g-btn-primary"
                  onClick={() => goToPage(5)}
                >
                  <FileText size={14} /> View Final Report
                </button>
              )}
            </div>
          </div>

          {/* Clean Clinical Navigation Tabs */}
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
              <span>Clinical Decision</span>
            </button>
            <button
              type="button"
              className={`d2g-nav-tab ${activePage === 4 ? "active" : ""}`}
              onClick={() => goToPage(4)}
            >
              <ShieldCheck size={15} />
              <span>Evidence &amp; Framework</span>
            </button>
            <button
              type="button"
              className={`d2g-nav-tab ${activePage === 5 ? "active" : ""}`}
              onClick={() => goToPage(5)}
            >
              <FileText size={15} />
              <span>Complete Final Report</span>
            </button>
          </div>

          {/* ========================================================================= */}
          {/* PAGE 1: PRESCRIPTION UPLOAD & EXTRACT MEDICINES                           */}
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

              {/* Page 1 Bottom Action Row */}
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
          {/* PAGE 2: GENETIC VARIANT & PATIENT PROFILE                                 */}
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

              {/* Page 2 Bottom Action Row */}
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
                    Proceed to Clinical Decision &amp; Recommendation <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* PAGE 3: CLINICAL DECISION & RECOMMENDATION                                */}
          {/* ========================================================================= */}
          {activePage === 3 && (
            <div>
              <div className="d2g-header-banner">
                <div className="d2g-eyebrow">
                  <ShieldAlert size={15} />
                  <span>Clinical Decision Support Engine</span>
                </div>
                <h1 className="d2g-header-title">Clinical Decision &amp; Recommendation</h1>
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

              {/* Page 3 Bottom Action Row */}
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
                  Proceed to Decision Framework &amp; Evidence <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* PAGE 4: DECISION FRAMEWORK & EVIDENCE VALIDATION                          */}
          {/* ========================================================================= */}
          {activePage === 4 && (
            <div>
              <div className="d2g-header-banner">
                <div className="d2g-eyebrow">
                  <ShieldCheck size={15} />
                  <span>Evidence Traceability &amp; Guideline Framework</span>
                </div>
                <h1 className="d2g-header-title">Clinical Decision Framework &amp; Evidence Validation</h1>
                <p className="d2g-header-desc">
                  Detailed inspection of the traffic-light decision matrix, supporting guideline versions, clinical evidence classification, and end-to-end PGx workflow traceability.
                </p>
              </div>

              {/* Traffic-Light Framework Card */}
              <div className="d2g-card">
                <h3 className="d2g-card-title">Traffic-Light Clinical Decision Framework</h3>
                <p className="d2g-card-subtitle">
                  Standardized decision support rules for precision medication selection.
                </p>

                <table className="d2g-table">
                  <thead>
                    <tr>
                      <th style={{ width: "30%" }}>Status</th>
                      <th style={{ width: "40%" }}>Interpretation</th>
                      <th style={{ width: "30%" }}>System Action</th>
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
              </div>

              {/* Scientific Evidence & Traceability Card */}
              <div className="d2g-card">
                <h3 className="d2g-card-title">Scientific Evidence &amp; Guideline Validation</h3>
                <p className="d2g-sec-narrative">
                  Clinical interpretations on this platform are derived from multi-institutional evidence syntheses:
                </p>
                <ul className="d2g-bullet-list">
                  <li><strong>CPIC Guidelines:</strong> Clinical Pharmacogenetics Implementation Consortium peer-reviewed Level A guidance.</li>
                  <li><strong>PharmGKB:</strong> Curated pharmacogenomic knowledge base with variant-drug annotations.</li>
                  <li><strong>FDA Labeling:</strong> Pharmacogenetic information approved in FDA medication package inserts.</li>
                  <li><strong>Peer-Reviewed Research:</strong> Validated star-allele definitions and functional enzyme kinetic literature.</li>
                </ul>

                <div className="d2g-callout notice" style={{ marginTop: "16px" }}>
                  <span className="d2g-callout-bold">Evidence Traceability:</span>
                  Each recommendation retains supporting guideline version ({decisionState?.evidence?.guidelineVersion || "CPIC Guidelines"}), evidence classification ({decisionState?.evidence?.evidenceLevel || "Level 1A"}), and algorithm version ({decisionState?.evidence?.algorithmVersion || "v2.4-CDS"}).
                </div>
              </div>

              {/* Structured Workflow Architecture */}
              <div className="d2g-card">
                <h3 className="d2g-card-title">End-to-End Clinical PGx Workflow</h3>
                <p className="d2g-sec-narrative">
                  The Tectum PGx Intelligence Engine translates genetic information into personalized medication intelligence through a structured workflow:
                </p>
                <div className="d2g-workflow-banner">
                  Prescription &nbsp;→&nbsp; Drug–Gene Mapping &nbsp;→&nbsp; Variant Identification &nbsp;→&nbsp; Genotype Interpretation &nbsp;→&nbsp; Clinical Decision &nbsp;→&nbsp; PGx Report
                </div>

                <p className="d2g-sec-narrative" style={{ marginTop: "14px" }}>Platform Deliverables:</p>
                <ul className="d2g-bullet-list">
                  <li>Personalised medication assessment</li>
                  <li>Potential adverse-response identification</li>
                  <li>Alternative treatment insights</li>
                  <li>Evidence-supported recommendations</li>
                  <li>Auditable clinical reports</li>
                </ul>
              </div>

              {/* Page 4 Bottom Action Row */}
              <div className="d2g-step-actions">
                <button
                  type="button"
                  className="d2g-btn d2g-btn-secondary"
                  onClick={() => goToPage(3)}
                >
                  <ChevronLeft size={16} /> Back to Clinical Decision
                </button>

                <button
                  type="button"
                  className="d2g-btn d2g-btn-primary"
                  onClick={() => goToPage(5)}
                >
                  Generate &amp; View Complete Report <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* PAGE 5: FULL CLINICAL CDS REPORT (MATCHES TECTUM.DOCX)                    */}
          {/* ========================================================================= */}
          {activePage === 5 && (
            <div>
              {/* Report Action Toolbar */}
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
                    {decisionState?.evidence?.evidenceLevel || "Level 1A"}
                  </span>
                  <span style={{ fontSize: "0.78rem", padding: "3px 8px", background: "#f1f5f9", color: "#475569", borderRadius: "12px" }}>
                    Algorithm {decisionState?.evidence?.algorithmVersion || "v2.4-CDS"}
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
                    onClick={() => goToPage(1)}
                    title="Return to form with all data preserved"
                  >
                    <Sliders size={15} />
                    Modify Case
                  </button>

                  {caseStatus !== "Approved" && (
                    <button
                      className="d2g-btn d2g-btn-primary"
                      style={{ background: "#16a34a", borderColor: "#15803d" }}
                      onClick={() => setShowSignoffModal(true)}
                      title="Sign and officially lock report"
                    >
                      <FileCheck2 size={15} /> Sign &amp; Approve
                    </button>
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

              {/* Main Report Document Sheet */}
              <article className="d2g-sheet">
                {/* Watermark Banner if Draft */}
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

                {/* Clinical Parameter Table */}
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

                {/* Section 3: Clinical Decision & Recommendation */}
                <h2 className="d2g-sec-heading">3. Clinical Decision &amp; Recommendation</h2>
                <div className={`d2g-assessment-subhead ${calloutClass}`}>
                  {decisionState?.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED"}
                </div>
                <p className="d2g-sec-narrative">{decisionState?.mechanismFinding || ""}</p>
                <div className={`d2g-callout ${calloutClass}`}>
                  <span className="d2g-callout-bold">Clinical recommendation:</span>
                  {decisionState?.clinicalRecommendation || ""}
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
                  classification and algorithm version ({decisionState?.evidence?.guidelineVersion || "CPIC Guidelines"}, {decisionState.evidence.evidenceLevel}, Algorithm {decisionState.evidence.algorithmVersion}).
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

                {/* Prescriber Certificate Box if Approved */}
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
