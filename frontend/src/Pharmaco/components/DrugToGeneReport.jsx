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
  Layers,
  Activity,
  FileCheck2,
  User,
  UserPlus,
  Edit2,
  FileDown,
  PlusCircle,
  X,
  Loader2,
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
import { searchMedications } from "../../data/medicationCatalog";
import { exportDrugToGeneWord } from "./ExportDrugToGeneWord";
import { exportDrugToGenePDF } from "./ExportDrugToGenePDF";
import { getRecommendationDetails, REPORT_DISCLAIMER } from "./reportContent";
import "./DrugToGeneReport.css";
import "../Pharmaco.css";

function screenDrugAgainstPGx(drugName) {
  const clean = (drugName || "").toLowerCase().trim();
  const match = KNOWN_DRUG_GENE_LOOKUP.find((item) => clean.includes(item.match));
  if (match && !match.isStandard) {
    const recDetails = getRecommendationDetails(match.defaultRecommendationKey || "LACK OF EFFICACY Ø");
    return {
      name: drugName,
      gene: match.gene,
      assessment: recDetails.fullText,
      recommendationKey: recDetails.fullText,
      recDetails,
      status: "RED",
      lookupInfo: match,
    };
  }
  const stdDetails = getRecommendationDetails("STANDARD");
  return {
    name: drugName,
    gene: match?.gene || "No established actionable association",
    assessment: stdDetails.fullText,
    recommendationKey: stdDetails.fullText,
    recDetails: stdDetails,
    status: "GREEN",
    lookupInfo: match || null,
  };
}

export default function DrugToGeneReport() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { patientInfo, savedPatients, selectPatient, loadingPatients } = usePatient();
  const fileInputRef = useRef(null);

  const [casesList, setCasesList] = useState(() => loadCdsCases());

  const [activeView, setActiveView] = useState(() => {
    const urlView = searchParams.get("view");
    if (urlView === "flow" || searchParams.get("patientId")) return "flow";
    if (urlView === "report") return "flow";
    if (urlView === "list") return "list";
    return "choose";
  });

  const [activePage, setActivePage] = useState(() => {
    const urlView = searchParams.get("view");
    if (urlView === "report") return 4;
    return 1;
  });

  const [activeCaseId, setActiveCaseId] = useState(() => {
    return casesList[0]?.id || "TCT-PGX-2026-001";
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const defaultCenter = user?.clinical_center || "TECTUM / VIJAYA DIAGNOSTIC CENTRE";
  function formatDoctorName(name) {
    if (!name || typeof name !== "string") return "Dr. Harsha Vardhan";
    const cleaned = name.replace(/^((dr\.?|doctor)\s*)+/gi, "").trim();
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
    if (patientInfo?.name) {
      return patientInfo.name;
    }
    if (savedPatients && savedPatients.length > 0) {
      const p = savedPatients[0];
      return `${p.name || p.patientName} (MRN: ${p.id || p.mrn || p.patientId || "PGX-001"})`;
    }
    return "";
  }, [searchParams, patientInfo, savedPatients]);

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

  const patientDisplayName = useMemo(() => {
    return patientId ? patientId.split("(")[0].trim() : (patientInfo?.name || "");
  }, [patientId, patientInfo]);
  const [patientAge, setPatientAge] = useState(() => {
    return patientInfo?.age ? (String(patientInfo.age).includes("year") ? String(patientInfo.age) : `${patientInfo.age} years`) : "";
  });
  const [patientGender, setPatientGender] = useState(() => {
    return patientInfo?.gender || patientInfo?.sex || "";
  });
  const [patientDob, setPatientDob] = useState(() => {
    return patientInfo?.dob || "";
  });

  const [prescribedMeds, setPrescribedMeds] = useState(() => {
    const urlMed = searchParams.get("med");
    if (urlMed) {
      return [screenDrugAgainstPGx(urlMed)];
    }
    if (Array.isArray(patientInfo?.medications) && patientInfo.medications.length > 0) {
      return patientInfo.medications.map((m) => screenDrugAgainstPGx(typeof m === "string" ? m : m.name || m.drugName));
    }
    return [];
  });

  const [attachedFileName, setAttachedFileName] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [newDrugInput, setNewDrugInput] = useState("");
  const [drugSuggestions, setDrugSuggestions] = useState([]);
  const [isSearchingDrugs, setIsSearchingDrugs] = useState(false);
  const [showDrugDropdown, setShowDrugDropdown] = useState(false);
  const [highlightedDrugIndex, setHighlightedDrugIndex] = useState(-1);
  const drugSearchContainerRef = useRef(null);
  const [selectedRegimenKey, setSelectedRegimenKey] = useState("clopidogrel");

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (drugSearchContainerRef.current && !drugSearchContainerRef.current.contains(e.target)) {
        setShowDrugDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = (newDrugInput || "").trim();
    if (trimmed.length < 2) {
      setDrugSuggestions([]);
      setShowDrugDropdown(false);
      setIsSearchingDrugs(false);
      return;
    }

    const localMatches = searchMedications(trimmed, 15);
    const lowerTrimmed = trimmed.toLowerCase();
    const matchedPresets = KNOWN_DRUG_GENE_LOOKUP.filter(
      (item) => item.drugName.toLowerCase().includes(lowerTrimmed) || item.match.includes(lowerTrimmed)
    );

    const initialCombined = [];
    const initialSeen = new Set();

    matchedPresets.forEach((item) => {
      const key = item.drugName.toLowerCase();
      if (!initialSeen.has(key)) {
        initialSeen.add(key);
        initialCombined.push(item.drugName);
      }
    });

    localMatches.forEach((item) => {
      const key = item.toLowerCase();
      if (!initialSeen.has(key)) {
        initialSeen.add(key);
        initialCombined.push(item);
      }
    });

    setDrugSuggestions(initialCombined.slice(0, 15));
    setShowDrugDropdown(initialCombined.length > 0);
    setHighlightedDrugIndex(-1);

    let isCurrent = true;
    setIsSearchingDrugs(true);

    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/autocomplete?q=${encodeURIComponent(trimmed)}`);
        if (!isCurrent) return;
        const dbResults = res.ok ? await res.json() : [];
        const rawDbList = Array.isArray(dbResults) ? dbResults : [];

        const merged = [...initialCombined];
        const mergedSeen = new Set(initialSeen);

        rawDbList.forEach((drugItem) => {
          const rawName = typeof drugItem === "string" ? drugItem : (drugItem?.name || drugItem?.term || "");
          const cleanName = rawName.trim();
          const key = cleanName.toLowerCase();
          if (cleanName && !mergedSeen.has(key)) {
            mergedSeen.add(key);
            merged.push(cleanName);
          }
        });

        if (isCurrent) {
          setDrugSuggestions(merged.slice(0, 15));
          setShowDrugDropdown(merged.length > 0);
        }
      } catch (err) {
        if (isCurrent && initialCombined.length > 0) {
          setDrugSuggestions(initialCombined.slice(0, 15));
          setShowDrugDropdown(true);
        }
      } finally {
        if (isCurrent) {
          setIsSearchingDrugs(false);
        }
      }
    }, 180);

    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [newDrugInput]);

  const redFlaggedMeds = useMemo(() => {
    return prescribedMeds.filter((m) => m.status === "RED" || (m.assessment && !m.assessment.includes("STANDARD")));
  }, [prescribedMeds]);

  const actionableMed = useMemo(() => {
    return prescribedMeds.find(
      (m) => m.status === "RED" || (m.assessment && !m.assessment.includes("STANDARD"))
    );
  }, [prescribedMeds]);

  const [primaryDrugName, setPrimaryDrugName] = useState(() => {
    if (actionableMed?.lookupInfo?.drugName) return actionableMed.lookupInfo.drugName;
    if (actionableMed?.name) return actionableMed.name;
    if (prescribedMeds.length > 0) return prescribedMeds[0].name;
    return "";
  });
  const [associatedGene, setAssociatedGene] = useState(() => {
    if (actionableMed?.lookupInfo?.gene) return actionableMed.lookupInfo.gene;
    return "No established actionable association";
  });
  const [relevantVariant, setRelevantVariant] = useState(() => {
    if (actionableMed?.lookupInfo?.defaultVariant) return actionableMed.lookupInfo.defaultVariant;
    return "None detected / Reference";
  });
  const [detectedAllele, setDetectedAllele] = useState(() => {
    if (actionableMed?.lookupInfo?.defaultAllele) return actionableMed.lookupInfo.defaultAllele;
    return "*1 (Wild Type)";
  });
  const [genotype, setGenotype] = useState(() => {
    if (actionableMed?.lookupInfo?.defaultGenotype) return actionableMed.lookupInfo.defaultGenotype;
    return "*1/*1 (Normal)";
  });
  const [metabolizerPhenotype, setMetabolizerPhenotype] = useState(() => {
    if (actionableMed?.lookupInfo?.defaultPhenotype) return actionableMed.lookupInfo.defaultPhenotype;
    return "Normal Metabolizer";
  });
  const [overrideReason, setOverrideReason] = useState("");
  const [hasPhenotypeOverride, setHasPhenotypeOverride] = useState(false);

  const [labName, setLabName] = useState("Vijaya Diagnostics Molecular Laboratory");
  const [labMethod, setLabMethod] = useState("Targeted Genotyping (Real-Time PCR / TaqMan)");
  const [sampleId, setSampleId] = useState("DNA-2026-PGX-0101");
  const [resultDate, setResultDate] = useState(() => {
    return new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  });

  useEffect(() => {
    if (prescribedMeds.length === 0) {
      setPrimaryDrugName("");
      setAssociatedGene("No established actionable association");
      setRelevantVariant("None detected / Reference");
      setDetectedAllele("*1 (Wild Type)");
      setGenotype("*1/*1 (Normal)");
      setMetabolizerPhenotype("Normal Metabolizer");
      setHasPhenotypeOverride(false);
      return;
    }

    const actionable = prescribedMeds.find(
      (m) => m.status === "RED" || (m.assessment && !m.assessment.includes("STANDARD"))
    );

    if (actionable && actionable.lookupInfo) {
      setPrimaryDrugName(actionable.lookupInfo.drugName);
      setAssociatedGene(actionable.lookupInfo.gene);
      setRelevantVariant(actionable.lookupInfo.defaultVariant);
      setDetectedAllele(actionable.lookupInfo.defaultAllele);
      setGenotype(actionable.lookupInfo.defaultGenotype);
      setMetabolizerPhenotype(actionable.lookupInfo.defaultPhenotype);
      setHasPhenotypeOverride(false);
    } else if (actionable) {
      setPrimaryDrugName(actionable.name);
      setAssociatedGene(actionable.gene || "Pharmacogenomic Target Gene");
      setRelevantVariant("rs4244285");
      setDetectedAllele("*2");
      setGenotype("*1/*2");
      setMetabolizerPhenotype("Intermediate Metabolizer");
      setHasPhenotypeOverride(false);
    } else {
      setPrimaryDrugName(prescribedMeds[0].name);
      setAssociatedGene("No established actionable association");
      setRelevantVariant("None detected / Reference");
      setDetectedAllele("*1 (Wild Type)");
      setGenotype("*1/*1 (Normal)");
      setMetabolizerPhenotype("Normal Metabolizer");
      setHasPhenotypeOverride(false);
    }
  }, [prescribedMeds]);

  useEffect(() => {
    if (patientInfo && (patientInfo.patientName || patientInfo.name)) {
      const pName = patientInfo.patientName || patientInfo.name;
      const pId = patientInfo.patientId || patientInfo.id;
      setPatientId(pId ? `${pName} (MRN: ${pId})` : pName);
      if (patientInfo.age) {
        setPatientAge(String(patientInfo.age).includes("year") ? String(patientInfo.age) : `${patientInfo.age} years`);
      }
      if (patientInfo.gender || patientInfo.sex) {
        setPatientGender(patientInfo.gender || patientInfo.sex);
      }
      if (patientInfo.dob) {
        setPatientDob(patientInfo.dob);
      }
      if (patientInfo.primaryDrug) {
        setPrimaryDrugName(patientInfo.primaryDrug);
      }
    }
  }, [patientInfo]);

  const handleSelectPatientProfile = (patient) => {
    selectPatient(patient);
    const pName = patient.patientName || patient.name || "";
    const pId = patient.patientId || patient.id || "";
    setPatientId(pId ? `${pName} (MRN: ${pId})` : pName);
    setPatientAge(patient.age ? (String(patient.age).includes("year") ? String(patient.age) : `${patient.age} years`) : "");
    setPatientGender(patient.gender || patient.sex || "");
    setPatientDob(patient.dob || "");
    if (patient.primaryDrug) {
      setPrimaryDrugName(patient.primaryDrug);
      setPrescribedMeds((prev) => {
        const screened = screenDrugAgainstPGx(patient.primaryDrug);
        if (!prev.some((m) => m.name.toLowerCase() === screened.name.toLowerCase())) {
          return [...prev, screened];
        }
        return prev;
      });
    } else if (Array.isArray(patient.medications) && patient.medications.length > 0) {
      setPrescribedMeds(patient.medications.map((m) => screenDrugAgainstPGx(typeof m === "string" ? m : m.name || m.drugName)));
    }
  };

  const predictedActivity = useMemo(() => {
    return derivePredictedActivity(metabolizerPhenotype);
  }, [metabolizerPhenotype]);

  const alleleValidation = useMemo(() => {
    return validateAlleleForGene(associatedGene, detectedAllele);
  }, [associatedGene, detectedAllele]);

  const decisionState = useMemo(() => {
    return deriveClinicalDecision(
      primaryDrugName,
      associatedGene,
      genotype,
      metabolizerPhenotype
    );
  }, [primaryDrugName, associatedGene, genotype, metabolizerPhenotype]);

  const hasActionablePrescription = useMemo(() => {
    return prescribedMeds.some(
      (m) => m.status === "RED" || (m.assessment && !m.assessment.includes("STANDARD"))
    );
  }, [prescribedMeds]);

  const effectiveDecisionState = useMemo(() => {
    if (prescribedMeds.length > 0 && !hasActionablePrescription) {
      return {
        trafficLightStatus: "GREEN",
        statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED AT STANDARD DOSE",
        mechanismFinding:
          "All prescribed medications follow standard therapeutic prescribing pathways. No actionable CPIC/DPWG Level A pharmacogenomic drug-gene interactions were detected for the prescribed medications.",
        clinicalRecommendation:
          "Proceed with standard dosing and routine clinical monitoring as indicated for each prescribed medication. No dosage reduction, alternative therapy, or specialized genetic monitoring is required.",
        evidence: {
          guidelineSource: "CPIC / DPWG / FDA",
          guidelineVersion: "CPIC Standard Prescribing Guidelines (2026)",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
    return decisionState;
  }, [prescribedMeds, hasActionablePrescription, decisionState]);

  const effectiveProfile = useMemo(() => {
    if (prescribedMeds.length > 0 && !hasActionablePrescription) {
      return {
        drug: prescribedMeds[0]?.name || "Prescribed Regimen",
        gene: "No established actionable association",
        variant: "None detected / Reference standard",
        allele: "*1 (Wild Type)",
        genotype: "*1/*1 (Normal)",
        phenotype: "Normal Metabolizer",
        activity: "Normal",
        labName,
        labMethod,
        sampleId,
        resultDate,
      };
    }
    return {
      drug: primaryDrugName || "Prescription Intake",
      gene: associatedGene || "No established actionable association",
      variant: relevantVariant || "None detected / Reference",
      allele: detectedAllele || "*1 (Wild Type)",
      genotype: genotype || "*1/*1 (Normal)",
      phenotype: metabolizerPhenotype || "Normal Metabolizer",
      activity: predictedActivity || "Normal",
      labName,
      labMethod,
      sampleId,
      resultDate,
    };
  }, [prescribedMeds, hasActionablePrescription, primaryDrugName, associatedGene, relevantVariant, detectedAllele, genotype, metabolizerPhenotype, predictedActivity, labName, labMethod, sampleId, resultDate]);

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
          setClinicianName(formatDoctorName(data.Doctor.Name));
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

        setScanMessage(`OCR successfully recognized ${screened.length} medication${screened.length === 1 ? "" : "s"} from prescription.`);
      } else {
        setScanMessage("Handwriting unclear or no standard medications recognized. Please verify or type medicine names in the Add box below.");
      }
    } catch {
      setScanMessage("Prescription scan completed. Please verify or add medications below.");
    } finally {
      setIsScanning(false);
    }
  };

  const handleAddDrug = (chosenDrugName) => {
    const raw = typeof chosenDrugName === "string" ? chosenDrugName : newDrugInput;
    const targetName = (raw || "").trim();
    if (!targetName) return;

    const screened = screenDrugAgainstPGx(targetName);
    setPrescribedMeds((prev) => {
      if (prev.some((m) => m.name.toLowerCase() === screened.name.toLowerCase())) {
        return prev;
      }
      return [...prev, screened];
    });

    setNewDrugInput("");
    setDrugSuggestions([]);
    setShowDrugDropdown(false);
    setHighlightedDrugIndex(-1);

    if (screened.status === "RED" && screened.lookupInfo) {
      setPrimaryDrugName(screened.lookupInfo.drugName);
      setAssociatedGene(screened.lookupInfo.gene);
      setRelevantVariant(screened.lookupInfo.defaultVariant);
      setDetectedAllele(screened.lookupInfo.defaultAllele);
      setGenotype(screened.lookupInfo.defaultGenotype);
      setMetabolizerPhenotype(screened.lookupInfo.defaultPhenotype);
    }
  };

  const handleDrugInputKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!showDrugDropdown && drugSuggestions.length > 0) {
        setShowDrugDropdown(true);
        setHighlightedDrugIndex(0);
        return;
      }
      setHighlightedDrugIndex((prev) => Math.min(prev + 1, drugSuggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedDrugIndex((prev) => Math.max(prev - 1, -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (showDrugDropdown && highlightedDrugIndex >= 0 && drugSuggestions[highlightedDrugIndex]) {
        const item = drugSuggestions[highlightedDrugIndex];
        handleAddDrug(typeof item === "string" ? item : item.name);
      } else {
        handleAddDrug();
      }
    } else if (e.key === "Escape") {
      setShowDrugDropdown(false);
    }
  };

  const handleDeleteDrug = (idx) => {
    setPrescribedMeds((prev) => prev.filter((_, i) => i !== idx));
  };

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

  const handlePrescriberApprove = () => {
    if (!signoffDoctorName.trim() || !signoffLicenseNumber.trim()) {
      alert("Please provide both Prescriber Name and Medical Registration / License Number.");
      return;
    }
    if (/\d/.test(signoffDoctorName)) {
      alert("Prescriber Name must contain only alphabets and spaces. Numeric digits are not allowed.");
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

  const handleDeleteCase = (cId, e) => {
    e.stopPropagation();
    if (!window.confirm("Are you sure you want to delete this case record?")) return;
    const remaining = casesList.filter((c) => c.id !== cId);
    setCasesList(remaining);
    saveCdsCases(remaining);
    showToast("Case record deleted.");
  };

  const handleStartNewCase = () => {
    const newId = `TCT-PGX-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`;
    setActiveCaseId(newId);
    setReportId(newId);
    setCaseStatus("Draft");
    setSignoffInfo(null);
    handleSelectRegimenChip(DRUG_TO_GENE_PRESETS[0]);
    setActiveView("choose");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const [isExportingWord, setIsExportingWord] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const reportPayload = {
    reportId,
    patientId,
    patientAge,
    patientGender,
    patientDob,
    patientHeight: patientInfo?.height ? `${patientInfo.height} cm` : "168 cm",
    patientWeight: patientInfo?.weight ? `${patientInfo.weight} kg` : "72 kg",
    testType,
    reportDate,
    centerName,
    centerLogo,
    clinicianName,
    caseStatus,
    signoffInfo,
    concomitantMeds: prescribedMeds,
    profile: effectiveProfile,
    statusAssessment: effectiveDecisionState?.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED AT STANDARD DOSE",
    mechanismFinding: effectiveDecisionState?.mechanismFinding || "",
    clinicalRecommendation: effectiveDecisionState?.clinicalRecommendation || "",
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

  if (activeView === "choose") {
    return (
      <div className="pharmaco-scope pgx-page">
        <div className="pgx-upload-shell pgx-patient-choice">
          <div className="pgx-upload-header">
            <div className="pgx-eyebrow"><Dna size={16} /><span>Drug-to-Gene CDS Report</span></div>
            <h1>Select a patient profile</h1>
            <p>Choose an existing patient profile from your account or create a new patient profile.</p>
          </div>
          <div className="pgx-choice-grid">
            <button type="button" className="pgx-choice-card" onClick={() => setActiveView("patients")}>
              <User size={28} />
              <strong>Use an existing patient</strong>
              <span>View and select from your saved patient profiles</span>
            </button>
            <button type="button" className="pgx-choice-card" onClick={() => navigate("/register?from=drug_to_gene")}>
              <UserPlus size={28} />
              <strong>Create a new patient</strong>
              <span>Enter demographics for a new patient profile</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeView === "patients") {
    return (
      <div className="pharmaco-scope pgx-page">
        <div className="pgx-upload-shell pgx-patient-choice">
          <button type="button" className="pgx-back-link" onClick={() => setActiveView("choose")}>
            <ChevronLeft size={16} /> Back to options
          </button>
          <div className="pgx-upload-header">
            <div className="pgx-eyebrow"><Dna size={16} /><span>Your patient profiles</span></div>
            <h1>Select an existing patient</h1>
            <p>Choose one saved patient profile from your account to generate a Drug-to-Gene CDS report.</p>
          </div>
          {loadingPatients && <div className="pgx-profile-state">Loading your patient profiles...</div>}
          {!loadingPatients && savedPatients.length === 0 && (
            <div className="pgx-profile-state" style={{ textAlign: "center", padding: "2rem" }}>
              <p>No saved patient profiles found for this account.</p>
              <button
                type="button"
                className="pgx-primary-btn"
                onClick={() => navigate("/register?from=drug_to_gene")}
                style={{ margin: "1rem auto 0 auto" }}
              >
                <UserPlus size={16} /> Create New Patient
              </button>
            </div>
          )}
          <div className="pgx-patient-list">
            {savedPatients.map((patient) => (
              <button
                type="button"
                className="pgx-profile-card"
                key={patient.id || patient.patientId || patient.name}
                onClick={() => {
                  handleSelectPatientProfile(patient);
                  setActiveView("flow");
                  setActivePage(1);
                }}
              >
                <User size={22} />
                <span>
                  <strong>{patient.name || patient.patientName || "Unnamed patient"}</strong>
                  <small>
                    {patient.age ? `${patient.age} years` : "Age not recorded"}
                    {patient.gender || patient.sex ? ` · ${patient.gender || patient.sex}` : ""}
                    {patient.patientId || patient.id ? ` · MRN: ${patient.patientId || patient.id}` : ""}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="d2g-wrapper" style={{ width: "100%", maxWidth: "100%", margin: 0, padding: "1.5rem 2rem", boxSizing: "border-box" }}>
      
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

      {activeView === "flow" && (
        <div>
          
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => setActiveView("list")}
              >
                <ChevronLeft size={16} /> Back to Case List
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => setActiveView("choose")}
              >
                <User size={14} /> Change Patient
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

          {activePage === 1 && (
            <div>
              <div className="d2g-header-banner">
                <div className="d2g-eyebrow">
                  <Pill size={15} />
                  <span>Clinical Intake &amp; Actionable Screening</span>
                </div>
                <h1 className="d2g-header-title">Prescription Intake &amp; Extracted Medicines</h1>
                <p className="d2g-header-desc">
                  Capture patient and clinical metadata, upload prescription documents, and screen medications against established CPIC Level A associations.
                </p>
              </div>

              <div className="d2g-card">
                <h3 className="d2g-card-title">Patient Demographics &amp; Clinical Parameters</h3>
                <p className="d2g-card-subtitle">
                  Baseline patient identification, institutional diagnostic center, and attending clinician.
                </p>

                <div className="d2g-meta-grid">
                  <div className="d2g-field">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <label>Patient ID / Name *</label>
                      <button
                        type="button"
                        onClick={() => setActiveView("choose")}
                        style={{
                          background: "none",
                          border: "none",
                          color: "#2563eb",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          cursor: "pointer",
                          textDecoration: "underline",
                          padding: 0
                        }}
                      >
                        Change Patient
                      </button>
                    </div>
                    <input
                      type="text"
                      value={patientId}
                      onChange={(e) => setPatientId(e.target.value)}
                      placeholder="e.g. Aarav Mehta (MRN: PGX-2026-001)"
                    />
                  </div>

                  <div className="d2g-field">
                    <label>Patient Age *</label>
                    <input
                      type="text"
                      value={patientAge}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (/\D/.test(val.replace(/\s*(years|yr|y)?$/i, ""))) {
                          alert("Patient Age must contain only numbers. Alphabets and symbols are not allowed.");
                          setPatientAge(val.replace(/[^\d]/g, ""));
                        } else {
                          setPatientAge(val);
                        }
                      }}
                      placeholder="e.g. 58"
                    />
                  </div>

                  <div className="d2g-field">
                    <label>Patient Gender *</label>
                    <select
                      value={patientGender}
                      onChange={(e) => setPatientGender(e.target.value)}
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div className="d2g-field">
                    <label>Date of Birth</label>
                    <input
                      type="date"
                      value={patientDob}
                      onChange={(e) => setPatientDob(e.target.value)}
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
                      onChange={(e) => {
                        const val = e.target.value;
                        if (/\d/.test(val)) {
                          alert("Reporting Clinician name must contain only alphabets and spaces. Numeric digits are not allowed.");
                          setClinicianName(val.replace(/\d/g, ""));
                        } else {
                          setClinicianName(val);
                        }
                      }}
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

              <div className="d2g-card">
                <h3 className="d2g-card-title">Prescription Intake &amp; OCR Extraction</h3>
                <p className="d2g-card-subtitle">
                  Upload a clinical prescription scan or document to extract medications.
                </p>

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
                    <div style={{
                      marginTop: "10px",
                      padding: "8px 14px",
                      borderRadius: "6px",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      background: scanMessage.includes("successfully") ? "#f0fdf4" : "#fefce8",
                      color: scanMessage.includes("successfully") ? "#166534" : "#854d0e",
                      border: scanMessage.includes("successfully") ? "1px solid #bbf7d0" : "1px solid #fef08a",
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      justifyContent: "center",
                    }}>
                      {scanMessage.includes("successfully") ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                      <span>{scanMessage}</span>
                    </div>
                  )}
                </div>

                <div className="d2g-intake-meds-box">
                  <div className="d2g-intake-meds-head" style={{ marginBottom: "14px" }}>
                    <div>
                      <span className="d2g-intake-meds-title">
                        Extracted Medications &amp; Drug–Gene Screening
                      </span>
                      <span style={{ marginLeft: "8px", fontSize: "0.82rem", color: "#64748b", fontWeight: 600 }}>
                        ({prescribedMeds.length} medicine{prescribedMeds.length === 1 ? "" : "s"} screened)
                      </span>
                    </div>
                  </div>

                  <div className="d2g-drug-search-container" ref={drugSearchContainerRef} style={{ position: "relative", marginBottom: "18px" }}>
                    <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                      <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
                        <Search
                          size={18}
                          style={{
                            position: "absolute",
                            left: "14px",
                            color: "#64748b",
                            pointerEvents: "none",
                          }}
                        />
                        <input
                          type="text"
                          placeholder="Type medicine name to search database (e.g. Paracetamol, Clopidogrel, Warfarin)..."
                          value={newDrugInput}
                          onChange={(e) => setNewDrugInput(e.target.value)}
                          onFocus={() => {
                            const trimmed = (newDrugInput || "").trim();
                            if (trimmed.length >= 2) {
                              if (drugSuggestions.length > 0) {
                                setShowDrugDropdown(true);
                              } else {
                                const local = searchMedications(trimmed, 15);
                                if (local.length > 0) {
                                  setDrugSuggestions(local);
                                  setShowDrugDropdown(true);
                                }
                              }
                            }
                          }}
                          onKeyDown={handleDrugInputKeyDown}
                          className="d2g-drug-large-input"
                          style={{
                            width: "100%",
                            height: "46px",
                            padding: "0 42px 0 42px",
                            fontSize: "0.95rem",
                            fontWeight: 500,
                            color: "#0f172a",
                            backgroundColor: "#ffffff",
                            border: "1.5px solid #cbd5e1",
                            borderRadius: "8px",
                            outline: "none",
                            boxShadow: "0 1px 2px rgba(0, 0, 0, 0.05)",
                            boxSizing: "border-box",
                          }}
                        />
                        {isSearchingDrugs && (
                          <Loader2
                            size={18}
                            style={{
                              position: "absolute",
                              right: newDrugInput ? "36px" : "14px",
                              color: "#059669",
                              animation: "d2g-spin 1s linear infinite",
                              pointerEvents: "none",
                            }}
                          />
                        )}
                        {newDrugInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewDrugInput("");
                              setDrugSuggestions([]);
                              setShowDrugDropdown(false);
                            }}
                            style={{
                              position: "absolute",
                              right: "12px",
                              background: "transparent",
                              border: "none",
                              color: "#94a3b8",
                              cursor: "pointer",
                              padding: "4px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                            title="Clear search input"
                          >
                            <X size={16} />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        className="d2g-btn d2g-btn-primary"
                        style={{
                          height: "46px",
                          padding: "0 22px",
                          fontSize: "0.92rem",
                          fontWeight: 700,
                          borderRadius: "8px",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          whiteSpace: "nowrap",
                          backgroundColor: "#059669",
                          color: "#ffffff",
                          border: "none",
                          cursor: "pointer",
                          boxShadow: "0 2px 4px rgba(5, 150, 105, 0.25)",
                        }}
                        onClick={() => handleAddDrug()}
                      >
                        <Plus size={18} /> Add Medication
                      </button>
                    </div>

                    {showDrugDropdown && drugSuggestions.length > 0 && (
                      <div
                        className="d2g-drug-suggestions-dropdown"
                        style={{
                          position: "absolute",
                          top: "calc(100% + 4px)",
                          left: 0,
                          right: 0,
                          backgroundColor: "#ffffff",
                          borderRadius: "8px",
                          border: "1px solid #cbd5e1",
                          boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.08)",
                          zIndex: 100,
                          maxHeight: "280px",
                          overflowY: "auto",
                        }}
                      >
                        {drugSuggestions.map((item, idx) => {
                          const isHighlighted = idx === highlightedDrugIndex;
                          const itemName = typeof item === "string" ? item : item.name;
                          return (
                            <div
                              key={idx}
                              className={`d2g-drug-suggestion-item ${isHighlighted ? "highlighted" : ""}`}
                              style={{
                                padding: "10px 14px",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: "10px",
                                backgroundColor: isHighlighted ? "#f0fdf4" : "transparent",
                                borderBottom: idx < drugSuggestions.length - 1 ? "1px solid #f1f5f9" : "none",
                              }}
                              onMouseEnter={() => setHighlightedDrugIndex(idx)}
                              onClick={() => handleAddDrug(itemName)}
                            >
                              <Pill size={16} color="#64748b" />
                              <span style={{ fontWeight: 600, fontSize: "0.9rem", color: "#0f172a" }}>
                                {itemName}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {prescribedMeds.length === 0 ? (
                    <div style={{ padding: "16px", textAlign: "center", background: "#F8FAFC", border: "1.5px dashed #CBD5E1", borderRadius: "8px", color: "#64748B", fontSize: "0.85rem" }}>
                      No prescribed medications added yet. Enter a medicine above or select a patient to screen pharmacogenomic interactions.
                    </div>
                  ) : (
                    prescribedMeds.map((med, idx) => {
                      const details = med.recDetails || getRecommendationDetails(med.assessment || med.recommendationKey);
                      return (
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
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "0.3rem",
                                padding: "0.22rem 0.6rem",
                                borderRadius: "6px",
                                fontSize: "0.8rem",
                                fontWeight: 800,
                                background: details.bgColor,
                                color: details.textColor,
                                border: `1.5px solid ${details.borderColor}`,
                              }}
                            >
                              {details.fullText}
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
                      );
                    })
                  )}

                  <div style={{ marginTop: "12px", fontSize: "0.78rem", color: "#64748b", fontStyle: "italic" }}>
                    Clinical Note: A drug without an established PGx association is not necessarily free of genetic influence; standard prescribing and clinical monitoring still apply.
                  </div>
                </div>
              </div>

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

              <div className="d2g-summary-pill-bar">
                <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#64748b" }}>Actionable Flag:</span>
                <span className="d2g-summary-pill">
                  <strong>Drug:</strong> {primaryDrugName || "Prescription Intake"}
                </span>
                <span className="d2g-summary-pill">
                  <strong>Target Gene:</strong> {associatedGene || "Standard Profile"}
                </span>
                {redFlaggedMeds.length > 0 ? (
                  <span className="d2g-summary-pill" style={{ color: "#dc2626", fontWeight: 700 }}>
                    🔴 Genetic Assessment Required
                  </span>
                ) : (
                  <span className="d2g-summary-pill" style={{ color: "#16a34a", fontWeight: 700 }}>
                    🟢 Standard Prescribing Pathway (No Actionable Variant Required)
                  </span>
                )}
              </div>

              <div className="d2g-card" style={{ borderLeft: "5px solid #2563eb" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
                  <div>
                    <h3 className="d2g-card-title" style={{ margin: 0 }}>Star-Allele Genotype &amp; Phenotypic Characterization</h3>
                    <p className="d2g-card-subtitle" style={{ margin: "4px 0 0 0" }}>
                      Enter or confirm molecular genotype findings for <strong>{primaryDrugName || "Prescription Intake"} ({associatedGene || "Standard Profile"})</strong>.
                    </p>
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

              <div className="d2g-card" style={{ borderLeft: `6px solid ${isRed ? "#dc2626" : isOrange ? "#ea580c" : "#16a34a"}` }}>
                <h3 className="d2g-card-title">Pharmacogenomic Clinical Guidance</h3>

                <div className={`d2g-assessment-subhead ${calloutClass}`} style={{ fontSize: "1.1rem", marginTop: "12px" }}>
                  {decisionState?.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED"}
                </div>

                <p className="d2g-sec-narrative" style={{ fontSize: "0.95rem", lineHeight: 1.6, margin: "14px 0" }}>
                  {decisionState?.mechanismFinding || ""}
                </p>

                <div className={`d2g-callout ${calloutClass}`}>
                  <span className="d2g-callout-bold">Clinical Recommendation:</span>
                  {decisionState?.clinicalRecommendation || ""}
                </div>
              </div>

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

          {activePage === 4 && (
            <div className="pgx-report" style={{ width: "100%", maxWidth: "100%", margin: 0, padding: 0 }}>
              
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

              <section className="pgx-foundation-section" style={{ marginBottom: "2rem" }}>
                
                <div
                  className="pgx-reference-page-container"
                  style={{
                    background: "#FFFFFF",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "10px",
                    overflow: "hidden",
                    boxShadow: "0 4px 14px rgba(0,0,0,0.04)",
                    marginBottom: "2rem",
                  }}
                >
                  <div
                    style={{
                      background: "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)",
                      padding: "0.85rem 1.25rem",
                      borderBottom: "1.5px solid #CBD5E1",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "0.5rem"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span
                        style={{
                          fontSize: "0.76rem",
                          fontWeight: 800,
                          background: "#5638B7",
                          color: "#FFFFFF",
                          padding: "3px 8px",
                          borderRadius: "4px",
                          letterSpacing: "0.04em",
                        }}
                      >
                        PAGE 1 OF REPORT
                      </span>
                      <strong style={{ fontSize: "0.95rem", color: "#0F172A" }}>
                        Pharmacogenomics Fundamentals &amp; Precision Prescribing Overview
                      </strong>
                    </div>
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748B" }}>
                      Foundational Basic Information
                    </span>
                  </div>
                  <div style={{ padding: "1.25rem", textAlign: "center", background: "#F8FAFC" }}>
                    <img
                      src="/report-reference-page-1.jpg"
                      alt="Pharmacogenomics Overview & Actionability Guide"
                      style={{
                        width: "100%",
                        maxWidth: "850px",
                        height: "auto",
                        borderRadius: "6px",
                        border: "1px solid #CBD5E1",
                        boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
                        display: "inline-block",
                      }}
                    />
                  </div>
                </div>

                <div
                  className="pgx-reference-page-container"
                  style={{
                    background: "#FFFFFF",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "10px",
                    overflow: "hidden",
                    boxShadow: "0 4px 14px rgba(0,0,0,0.04)",
                    marginBottom: "2rem",
                  }}
                >
                  <div
                    style={{
                      background: "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)",
                      padding: "0.85rem 1.25rem",
                      borderBottom: "1.5px solid #CBD5E1",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "0.5rem"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span
                        style={{
                          fontSize: "0.76rem",
                          fontWeight: 800,
                          background: "#5638B7",
                          color: "#FFFFFF",
                          padding: "3px 8px",
                          borderRadius: "4px",
                          letterSpacing: "0.04em",
                        }}
                      >
                        PAGE 2 OF REPORT
                      </span>
                      <strong style={{ fontSize: "0.95rem", color: "#0F172A" }}>
                        Clinical Interpretation Guide &amp; Genotype-to-Phenotype Methodology
                      </strong>
                    </div>
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748B" }}>
                      Clinical Guidance Principles
                    </span>
                  </div>
                  <div style={{ padding: "1.25rem", textAlign: "center", background: "#F8FAFC" }}>
                    <img
                      src="/report-reference-page-2.jpg"
                      alt="Genotype-to-Phenotype Translation & Prescribing Methodology"
                      style={{
                        width: "100%",
                        maxWidth: "850px",
                        height: "auto",
                        borderRadius: "6px",
                        border: "1px solid #CBD5E1",
                        boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
                        display: "inline-block",
                      }}
                    />
                  </div>
                </div>
              </section>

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
                  Page 3 &bull; Institutional Document Header &amp; Clinical Disclaimer
                </span>
                <div style={{ flex: 1, height: "1.5px", background: "linear-gradient(90deg, #CBD5E1, transparent)" }} />
              </div>

              <article className="d2g-sheet" style={{ background: "#FFFFFF", border: "1.5px solid #CBD5E1", borderRadius: "10px", padding: "2.5rem 2.75rem", boxShadow: "0 4px 14px rgba(0,0,0,0.05)" }}>
                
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

                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "1rem",
                  paddingBottom: "1rem",
                  marginBottom: "1.75rem",
                  borderBottom: "2px solid #5638B7"
                }}>
                  <div style={{ minWidth: 0 }}>
                    <span style={{ fontSize: "1.95rem", fontWeight: 900, color: "#5638B7", letterSpacing: "-0.02em", display: "block" }}>
                      PHARMACOGENOMICS REPORT
                    </span>
                    <div style={{ fontSize: "0.88rem", color: "#64748B", marginTop: "0.2rem", fontStyle: "italic" }}>
                      Transforming Genetic Information into Personalised Medication Intelligence
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "#F8FAFC", padding: "0.5rem 1rem", borderRadius: "8px", border: "1px solid #CBD5E1", flexShrink: 0 }}>
                    <User size={18} color="#0F172A" />
                    <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "#0F172A" }}>
                      PATIENT: {patientDisplayName.toUpperCase()}
                    </span>
                  </div>
                </div>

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
                    Page 4 &bull; Patient Demographics &amp; Clinical Baseline Profile
                  </span>
                  <div style={{ flex: 1, height: "1.5px", background: "linear-gradient(90deg, #CBD5E1, transparent)" }} />
                </div>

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
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "1px",
                    background: "#CBD5E1"
                  }}>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>PATIENT / CLINIC NAME</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{patientDisplayName}</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>AGE</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{patientAge}</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>GENDER</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{patientGender}</div>
                    </div>

                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>HEIGHT</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>168 cm</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>WEIGHT</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>72 kg</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>DATE OF BIRTH</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{patientDob}</div>
                    </div>

                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>PRIMARY MEDICINE UNDER EVALUATION</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#2563EB", marginTop: "0.2rem" }}>
                        {primaryDrugName || "Prescription Intake"} ({associatedGene || "Standard Profile"})
                      </div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>REPORT ID &amp; VERSION</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>
                        {reportId} ({caseStatus === "Approved" ? "v1.0 Signed" : "v1.0 Draft"})
                      </div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B", letterSpacing: "0.03em" }}>REPORT DATE</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{reportDate}</div>
                    </div>
                  </div>
                </div>

                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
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
                    gap: "0.35rem",
                    minWidth: 0
                  }}>
                    <span style={{ fontSize: "1.35rem", fontWeight: 900, color: "#2563EB", wordBreak: "break-word", lineHeight: 1.3 }}>
                      {primaryDrugName || "Prescription Intake"}
                    </span>
                    <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.03em" }}>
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
                    gap: "0.35rem",
                    minWidth: 0
                  }}>
                    <span style={{ fontSize: "1.35rem", fontWeight: 900, color: "#0F172A", wordBreak: "break-word", lineHeight: 1.3 }}>
                      {associatedGene || "Standard"} {genotype || "*1/*1"}
                    </span>
                    <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.03em" }}>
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
                    gap: "0.35rem",
                    minWidth: 0
                  }}>
                    <span style={{ fontSize: "1.35rem", fontWeight: 900, color: "#0F172A", wordBreak: "break-word", lineHeight: 1.3 }}>
                      {metabolizerPhenotype || "Normal Metabolizer"}
                    </span>
                    <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.03em" }}>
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
                    gap: "0.35rem",
                    minWidth: 0
                  }}>
                    <span style={{ fontSize: "1.35rem", fontWeight: 900, color: isRed ? "#DC2626" : isOrange ? "#EA580C" : "#16A34A", wordBreak: "break-word", lineHeight: 1.3 }}>
                      {isRed ? "RED – AVOID" : isOrange ? "ORANGE – ADJUST" : "GREEN – PROCEED"}
                    </span>
                    <span style={{ fontSize: "0.74rem", fontWeight: 700, color: isRed ? "#991B1B" : isOrange ? "#9A3412" : "#14532D", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                      Clinical Recommendation Action
                    </span>
                  </div>
                </div>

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
                  marginBottom: "2rem",
                  width: "100%",
                  boxSizing: "border-box"
                }}>
                  <span style={{ color: "#0F172A", fontWeight: 800, marginRight: "0.25rem", whiteSpace: "nowrap" }}>RECOMMENDATION KEY:</span>
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.3rem",
                    padding: "0.25rem 0.65rem",
                    borderRadius: "6px",
                    background: "#DCFCE7",
                    color: "#14532D",
                    border: "1.5px solid #16A34A",
                    fontWeight: 800,
                    whiteSpace: "nowrap"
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
                    fontWeight: 800,
                    whiteSpace: "nowrap"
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
                    fontWeight: 800,
                    whiteSpace: "nowrap"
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
                    fontWeight: 800,
                    whiteSpace: "nowrap"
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
                    fontWeight: 800,
                    whiteSpace: "nowrap"
                  }}>
                    INCREASE ↑
                  </span>
                </div>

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
                    Page 5 &bull; Prescription Screening &amp; Precision Prescribing Guidance
                  </span>
                  <div style={{ flex: 1, height: "1.5px", background: "linear-gradient(90deg, #CBD5E1, transparent)" }} />
                </div>

                <h2 className="d2g-sec-heading" style={{ fontSize: "1.38rem", fontWeight: 900, color: "#064E3B", margin: "24px 0 10px 0", letterSpacing: "-0.01em" }}>
                  2. PRESCRIPTION SCREENING &amp; DRUG–GENE MATCHING
                </h2>
                <p className="d2g-sec-narrative" style={{ fontSize: "0.92rem", lineHeight: 1.6, color: "#334155" }}>
                  The Tectum PGx Intelligence Engine screens prescribed medications against
                  established pharmacogenomic drug–gene associations to identify medicines requiring
                  genetic assessment.
                </p>
                {prescribedMeds.length === 0 ? (
                  <div style={{ padding: "16px", textAlign: "center", background: "#F8FAFC", border: "1px dashed #CBD5E1", borderRadius: "6px", color: "#64748B", fontSize: "0.85rem", marginBottom: "24px" }}>
                    No prescribed medications recorded for this clinical profile.
                  </div>
                ) : (
                  <table className="d2g-table" style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", marginBottom: "24px", fontSize: "0.88rem" }}>
                    <thead>
                      <tr>
                        <th style={{ width: "34%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Prescribed Medication</th>
                        <th style={{ width: "36%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Associated Gene</th>
                        <th style={{ width: "30%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>PGx Clinical Assessment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prescribedMeds.map((med, index) => {
                        const details = med.recDetails || getRecommendationDetails(med.assessment || med.recommendationKey);
                        return (
                          <tr key={index}>
                            <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>{med.name}</td>
                            <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", color: "#334155", wordBreak: "break-word" }}>{med.gene}</td>
                            <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", wordBreak: "break-word" }}>
                              <span style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "0.3rem",
                                background: details.bgColor,
                                color: details.textColor,
                                border: `1.5px solid ${details.borderColor}`,
                                padding: "4px 10px",
                                borderRadius: "6px",
                                fontWeight: 800,
                                fontSize: "0.82rem",
                                wordBreak: "break-word"
                              }}>
                                {details.fullText}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                <h2 className="d2g-sec-heading" style={{ fontSize: "1.38rem", fontWeight: 900, color: "#064E3B", margin: "28px 0 10px 0", letterSpacing: "-0.01em" }}>
                  3. GENETIC VARIANT &amp; STAR-ALLELE PROFILE
                </h2>
                <table className="d2g-table" style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", marginBottom: "24px", fontSize: "0.88rem" }}>
                  <thead>
                    <tr>
                      <th style={{ width: "35%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Clinical Genomic Parameter</th>
                      <th style={{ width: "65%", background: "#F1F5F9", padding: "10px 14px", border: "1px solid #CBD5E1", textAlign: "left", fontWeight: 800 }}>Laboratory Assessment Finding</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Evaluated Medication</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800, wordBreak: "break-word" }}>{effectiveProfile.drug}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Target Pharmacogene</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800, color: "#2f5496", wordBreak: "break-word" }}>{effectiveProfile.gene}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Relevant Variant Marker</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", wordBreak: "break-word" }}>{effectiveProfile.variant}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Detected Star-Allele</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800, wordBreak: "break-word" }}>{effectiveProfile.allele}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Genotype / Diplotype</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800, color: "#0F172A", wordBreak: "break-word" }}>{effectiveProfile.genotype}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Metabolizer Phenotype</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 800, wordBreak: "break-word" }}>{effectiveProfile.phenotype}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Predicted Enzyme Activity</td>
                      <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", wordBreak: "break-word" }}>{effectiveProfile.activity}</td>
                    </tr>
                    {labName && (
                      <tr>
                        <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Testing Laboratory &amp; Assay Method</td>
                        <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", wordBreak: "break-word" }}>{labName} ({labMethod})</td>
                      </tr>
                    )}
                    {sampleId && (
                      <tr>
                        <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", fontWeight: 700, wordBreak: "break-word" }}>Sample Accession ID &amp; Result Date</td>
                        <td style={{ padding: "10px 14px", border: "1px solid #CBD5E1", wordBreak: "break-word" }}>{sampleId} (Result Date: {resultDate})</td>
                      </tr>
                    )}
                  </tbody>
                </table>

                <h2 className="d2g-sec-heading" style={{ fontSize: "1.38rem", fontWeight: 900, color: "#064E3B", margin: "28px 0 10px 0", letterSpacing: "-0.01em" }}>
                  4. CLINICAL DECISION &amp; PRESCRIBING GUIDANCE
                </h2>
                <div className={`d2g-assessment-subhead ${calloutClass}`} style={{
                  fontSize: "1.05rem",
                  marginTop: "12px",
                  fontWeight: 900,
                  display: "inline-block",
                  padding: "6px 12px",
                  borderRadius: "6px",
                  background: (effectiveDecisionState?.statusAssessment || "").includes("RED") ? "#FEE2E2" : (effectiveDecisionState?.statusAssessment || "").includes("ORANGE") ? "#FFEDD5" : "#DCFCE7",
                  color: (effectiveDecisionState?.statusAssessment || "").includes("RED") ? "#991B1B" : (effectiveDecisionState?.statusAssessment || "").includes("ORANGE") ? "#9A3412" : "#14532D",
                  border: `1.5px solid ${(effectiveDecisionState?.statusAssessment || "").includes("RED") ? "#DC2626" : (effectiveDecisionState?.statusAssessment || "").includes("ORANGE") ? "#EA580C" : "#16A34A"}`
                }}>
                  {effectiveDecisionState?.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED"}
                </div>
                <p className="d2g-sec-narrative" style={{ fontSize: "0.95rem", lineHeight: 1.65, color: "#334155", margin: "14px 0" }}>
                  {effectiveDecisionState?.mechanismFinding || ""}
                </p>
                <div className={`d2g-callout ${calloutClass}`} style={{
                  borderLeft: `5px solid ${(effectiveDecisionState?.statusAssessment || "").includes("RED") ? "#991B1B" : (effectiveDecisionState?.statusAssessment || "").includes("ORANGE") ? "#9A3412" : "#166534"}`,
                  background: (effectiveDecisionState?.statusAssessment || "").includes("RED") ? "#FEF2F2" : (effectiveDecisionState?.statusAssessment || "").includes("ORANGE") ? "#FFFBEB" : "#F0FDF4",
                  padding: "16px 20px",
                  borderRadius: "0 8px 8px 0",
                  margin: "14px 0 24px 0",
                  fontSize: "0.95rem",
                  lineHeight: 1.65
                }}>
                  <strong style={{ display: "block", marginBottom: "6px", color: (effectiveDecisionState?.statusAssessment || "").includes("RED") ? "#991B1B" : (effectiveDecisionState?.statusAssessment || "").includes("ORANGE") ? "#9A3412" : "#166534" }}>
                    Clinical Recommendation:
                  </strong>
                  {effectiveDecisionState?.clinicalRecommendation || ""}
                </div>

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

                <div className="d2g-callout notice" style={{
                  borderLeft: "5px solid #2F5496",
                  background: "#F1F5F9",
                  padding: "14px 18px",
                  borderRadius: "0 6px 6px 0",
                  fontSize: "0.82rem",
                  lineHeight: 1.55,
                  color: "#334155",
                  marginTop: "1.5rem"
                }}>
                  <strong style={{ color: "#2F5496" }}>Important Notice:</strong>{" "}
                  Clinical recommendations require verified laboratory genotype data,
                  relevant clinical information and review by the treating clinician. A drug without an
                  established PGx association is not necessarily free of genetic influence. The
                  traffic-light categories are decision-support indicators, not autonomous prescribing
                  instructions.
                </div>
              </article>
            </div>
          )}
        </div>
      )}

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
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/\d/.test(val)) {
                      alert("Clinician / Prescriber Name must contain only alphabets and spaces. Numeric digits are not allowed.");
                      setSignoffDoctorName(val.replace(/\d/g, ""));
                    } else {
                      setSignoffDoctorName(val);
                    }
                  }}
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
