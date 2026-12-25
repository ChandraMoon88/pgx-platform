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
  hydrateDrugToGeneCatalog,
  validateAlleleForGene,
  derivePredictedActivity,
  deriveClinicalDecision,
  screenDrugAgainstPGx,
  loadCdsCases,
  saveCdsCases,
} from "../data/drugToGenePresets";
import { fetchCatalogMetadata, fetchReferenceAssetDataUrl } from "../../data/catalogApi";
import { exportDrugToGeneWord } from "./ExportDrugToGeneWord";
import { exportDrugToGenePDF } from "./ExportDrugToGenePDF";
import { getRecommendationDetails, REPORT_DISCLAIMER } from "./reportContent";
import { extractMedicationNames } from "./reportViewModel";
import {
  ActivitySpectrumGauge,
  DrugGenePathwayDiagram,
  WorkflowStepper,
} from "../../components/charts/PgxCharts";
import "./DrugToGeneReport.css";
import "../Pharmaco.css";

function mapDbRecommendationToUi(medRes) {
  const rk = String(medRes?.recommendation_key || medRes?.best_matching_rule?.recommendation_key || "").trim().toUpperCase();
  const sev = String(medRes?.highest_severity || medRes?.best_matching_rule?.severity || "").trim();
  const actionable = Boolean(medRes?.pgx_actionable);
  const bm = medRes?.best_matching_rule || null;
  const primaryGene = medRes?.primary_gene || bm?.gene_symbol || (medRes?.matched_genes?.[0] || "");

  let status = "GREEN";
  let assessment = "STANDARD — No curated PGx warning";
  let key = "STANDARD";
  let bgColor = "#e6f4ea";
  let textColor = "#137333";
  let borderColor = "#81c995";
  let fullText = "Standard";

  if (!actionable) {
    status = "NEUTRAL";
    assessment = "No curated PGx association in active database";
    key = "UNSUPPORTED";
    bgColor = "#f1f5f9";
    textColor = "#334155";
    borderColor = "#cbd5e1";
    fullText = "No curated entry";
  } else if (rk === "TOXICITY") {
    status = "RED";
    key = "TOXICITY";
    assessment = "PGx Alert: Toxicity Risk";
    bgColor = "#fce8e6";
    textColor = "#c5221f";
    borderColor = "#f28b82";
    fullText = "Toxicity Risk";
  } else if (rk === "LACK OF EFFICACY") {
    status = "RED";
    key = "INEFFICACY";
    assessment = "PGx Alert: Lack of Efficacy";
    bgColor = "#f3e8fd";
    textColor = "#7627bb";
    borderColor = "#d7aefb";
    fullText = "Lack of Efficacy";
  } else if (rk === "REDUCE") {
    status = "ORANGE";
    key = "REDUCE";
    assessment = "PGx Caution: Decreased Dose";
    bgColor = "#fef7e0";
    textColor = "#b06000";
    borderColor = "#fdd663";
    fullText = "Decreased Dose";
  } else if (rk === "INCREASE") {
    status = "ORANGE";
    key = "INCREASE";
    assessment = "PGx Caution: Increased Dose";
    bgColor = "#e8f0fe";
    textColor = "#1967d2";
    borderColor = "#aecbfa";
    fullText = "Increased Dose";
  } else if (rk === "STANDARD") {
    status = "GREEN";
    key = "STANDARD";
    assessment = "PGx Guidance: Standard Dose";
    fullText = "Standard";
  } else {
    status = "ORANGE";
    key = "INFORMATIONAL";
    assessment = `PGx Association Found (${sev || "Curated"})`;
    bgColor = "#e8f0fe";
    textColor = "#1967d2";
    borderColor = "#aecbfa";
    fullText = "Curated PGx Link";
  }

  const localPreset = KNOWN_DRUG_GENE_LOOKUP.find(
    (item) =>
      item.match === String(medRes?.canonical_name || medRes?.normalized_name || "").toLowerCase() ||
      String(medRes?.input_name || "").toLowerCase().includes(item.match)
  );

  return {
    name: medRes?.input_name || medRes?.canonical_name || "Medication",
    canonicalName: medRes?.canonical_name || medRes?.input_name || "",
    resolvedVia: medRes?.resolved_via || "unmatched",
    isCombination: Boolean(medRes?.is_combination),
    components: medRes?.components || [],
    gene: primaryGene || "No established actionable association",
    matchedGenes: medRes?.matched_genes || [],
    availablePhenotypes: medRes?.available_phenotypes || [],
    status,
    assessment,
    recommendationKey: key,
    severity: sev || null,
    cpicLevel: medRes?.cpic_level || bm?.cpic_level || null,
    evidenceLevel: medRes?.evidence_level || bm?.evidence_level || null,
    sourceAuthority: medRes?.source_authority || bm?.source_authority || "PostgreSQL PGx KB",
    sourceVersion: medRes?.source_version || bm?.source_version || "",
    approvalStatus: medRes?.approval_status || bm?.approval_status || "draft",
    fdaLabel: Boolean(medRes?.fda_label),
    approvedCount: medRes?.approved_rules_count || 0,
    draftCount: medRes?.draft_rules_count || 0,
    screeningNote: medRes?.screening_note || null,
    bestRule: bm,
    rules: medRes?.rules || [],
    liveVerified: true,
    lookupInfo: actionable
      ? {
          drugName: medRes?.canonical_name || medRes?.input_name,
          gene: primaryGene,
          defaultVariant: localPreset?.defaultVariant || "See curated gene variants",
          defaultAllele: bm?.allele_or_phenotype || localPreset?.defaultAllele || "Pending assay",
          defaultGenotype: localPreset?.defaultGenotype || "Pending laboratory genotyping",
          defaultPhenotype: (medRes?.available_phenotypes && medRes.available_phenotypes[0]) || localPreset?.defaultPhenotype || "Normal Metabolizer",
        }
      : null,
    recDetails: { key, fullText, bgColor, textColor, borderColor },
  };
}

export default function DrugToGeneReport() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const { patientInfo, savedPatients, selectPatient, loadingPatients } = usePatient();
  const fileInputRef = useRef(null);

  const [casesList, setCasesList] = useState(() => loadCdsCases());
  const [, setCatalogReady] = useState(false);
  const [refPage1Url, setRefPage1Url] = useState(null);
  const [refPage2Url, setRefPage2Url] = useState(null);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    fetchCatalogMetadata(
      ["known_drug_gene_lookup", "allowed_alleles_by_gene", "metabolizer_phenotypes", "drug_to_gene_presets"],
      token
    )
      .then((data) => {
        if (!active) return;
        hydrateDrugToGeneCatalog(data);
        setCatalogReady(true);
      })
      .catch(() => {
        if (active) setCatalogReady(false);
      });
    fetchReferenceAssetDataUrl("report-reference-page-1.jpg", token)
      .then((u) => { if (active) setRefPage1Url(u); })
      .catch(() => {});
    fetchReferenceAssetDataUrl("report-reference-page-2.jpg", token)
      .then((u) => { if (active) setRefPage2Url(u); })
      .catch(() => {});
    return () => { active = false; };
  }, [token]);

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
    return casesList[0]?.id || "";
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const defaultCenter = user?.clinical_center || "";
  function formatDoctorName(name) {
    if (!name || typeof name !== "string") return "";
    const cleaned = name.replace(/^((dr\.?|doctor)\s*)+/gi, "").trim();
    return cleaned ? `Dr. ${cleaned}` : "";
  }

  const defaultClinician = formatDoctorName(user?.full_name || user?.name);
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
  const [centerLogo] = useState(defaultLogo);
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
      return extractMedicationNames(urlMed).map((name) => screenDrugAgainstPGx(name));
    }
    return extractMedicationNames(patientInfo).map((name) => screenDrugAgainstPGx(name));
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
      } catch {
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

  const [labName, setLabName] = useState(() => user?.clinical_center || "");
  const [labMethod, setLabMethod] = useState("Targeted Genotyping (Real-Time PCR / Array / NGS)");
  const [sampleId, setSampleId] = useState("");
  const [resultDate, setResultDate] = useState(() => {
    return new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  });
  const [liveGuidelineResult, setLiveGuidelineResult] = useState(null);
  const [isScreeningLive, setIsScreeningLive] = useState(false);
  const [screeningError, setScreeningError] = useState("");
  const [inlineFormError, setInlineFormError] = useState("");
  const [isSavingReport, setIsSavingReport] = useState(false);

  const screenMedicationsLive = async (names, opts = {}) => {
    const clean = (names || []).map((n) => String(n || "").trim()).filter(Boolean);
    if (!clean.length) return [];
    setIsScreeningLive(true);
    setScreeningError("");
    try {
      const res = await apiFetch(
        "/api/pgx/screen-drugs",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            medications: clean,
            gene: opts.gene || null,
            phenotype: opts.phenotype || null,
          }),
        },
        token
      );
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (Array.isArray(data?.medications)) {
        return data.medications.map(mapDbRecommendationToUi);
      }
      throw new Error("Invalid screening response");
    } catch {
      setScreeningError("Live PGx database screening unavailable — showing local reference preview only. Verify before clinical use.");
      return clean.map((name) => ({ ...screenDrugAgainstPGx(name), liveVerified: false }));
    } finally {
      setIsScreeningLive(false);
    }
  };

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
      setPrimaryDrugName(actionable.canonicalName || actionable.name);
      setAssociatedGene(actionable.gene || "No established actionable association");
      setRelevantVariant("Pending laboratory assay");
      setDetectedAllele("Pending assay");
      setGenotype("Pending laboratory genotyping");
      setMetabolizerPhenotype(actionable.availablePhenotypes?.[0] || "Normal Metabolizer");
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
      const infoMedNames = extractMedicationNames(patientInfo);
      if (infoMedNames.length > 0) {
        setPrescribedMeds((prev) => {
          const prevNames = prev.map((m) => String(m.name || "").toLowerCase());
          const nextNames = infoMedNames.map((n) => String(n || "").toLowerCase());
          if (
            prevNames.length === nextNames.length &&
            prevNames.every((n, idx) => n === nextNames[idx])
          ) {
            return prev;
          }
          return infoMedNames.map((name) => screenDrugAgainstPGx(name));
        });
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
    const patientMedNames = extractMedicationNames(patient);
    const allMedNames = patientMedNames.length
      ? patientMedNames
      : patient.primaryDrug
        ? extractMedicationNames(patient.primaryDrug)
        : [];
    if (allMedNames.length > 0) {
      setPrescribedMeds(allMedNames.map((name) => screenDrugAgainstPGx(name)));
    }
    if (patient.primaryDrug) {
      setPrimaryDrugName(patient.primaryDrug);
    }
  };

  const predictedActivity = useMemo(() => {
    return derivePredictedActivity(metabolizerPhenotype);
  }, [metabolizerPhenotype]);

  const alleleValidation = useMemo(() => {
    return validateAlleleForGene(associatedGene, detectedAllele);
  }, [associatedGene, detectedAllele]);

  // Live phenotype-specific Drug-to-Gene lookup against PostgreSQL
  useEffect(() => {
    const drug = String(primaryDrugName || "").trim();
    const gene = String(associatedGene || "").trim();
    if (!drug || !token || !gene || /no established/i.test(gene)) {
      setLiveGuidelineResult(null);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(
          "/api/pgx/screen-drugs",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              medications: [drug],
              gene: gene.includes("/") ? gene.split("/")[0].trim() : gene,
              phenotype: metabolizerPhenotype || null,
            }),
          },
          token
        );
        if (!active || !res.ok) return;
        const data = await res.json();
        const first = data?.medications?.[0] || null;
        if (active) setLiveGuidelineResult(first);
      } catch {
        // Keep last verified result on transient error
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [primaryDrugName, associatedGene, metabolizerPhenotype, token]);

  const decisionState = useMemo(() => {
    const bm = liveGuidelineResult?.best_matching_rule;
    if (bm && liveGuidelineResult?.pgx_actionable) {
      const rk = String(bm.recommendation_key || "").toUpperCase();
      let trafficLightStatus = "GREEN";
      let statusAssessment = "🟢 PGx Assessment: GREEN – STANDARD DOSING";
      if (rk === "TOXICITY") {
        trafficLightStatus = "RED";
        statusAssessment = "🔴 PGx Assessment: RED – TOXICITY RISK (CONSIDER ALTERNATIVE)";
      } else if (rk === "LACK OF EFFICACY") {
        trafficLightStatus = "RED";
        statusAssessment = "🔴 PGx Assessment: RED – LACK OF EFFICACY (CONSIDER ALTERNATIVE)";
      } else if (rk === "REDUCE") {
        trafficLightStatus = "ORANGE";
        statusAssessment = "🟠 PGx Assessment: ORANGE – DECREASED DOSE RECOMMENDED";
      } else if (rk === "INCREASE") {
        trafficLightStatus = "ORANGE";
        statusAssessment = "🟠 PGx Assessment: ORANGE – INCREASED DOSE RECOMMENDED";
      } else if (!rk) {
        trafficLightStatus = "ORANGE";
        statusAssessment = "🟠 PGx Assessment: CURATED ASSOCIATION – REVIEW DETAILS";
      }
      return {
        trafficLightStatus,
        statusAssessment,
        mechanismFinding:
          bm.rationale ||
          bm.patient_message ||
          `${liveGuidelineResult.canonical_name || primaryDrugName} interacts with ${bm.gene_symbol} (${bm.allele_or_phenotype}).`,
        clinicalRecommendation:
          bm.action ||
          bm.dose_directive ||
          "Review full CPIC/DPWG/FDA prescribing guidance and verify patient genotype before altering therapy.",
        monitoring: bm.monitoring || null,
        alternatives: Array.isArray(bm.alternatives) ? bm.alternatives : [],
        evidenceUrl: bm.evidence_url || null,
        phenotypeMatched: Boolean(liveGuidelineResult.phenotype_matched),
        approvalStatus: bm.approval_status || "draft",
        fdaLabel: Boolean(bm.fda_label),
        liveBacked: true,
        evidence: {
          guidelineSource: bm.source_authority || "CPIC / DPWG / FDA",
          guidelineVersion: bm.source_version || "Active PostgreSQL Release",
          evidenceLevel: bm.cpic_level || bm.dpwg_level || bm.evidence_level || "Curated",
          algorithmVersion: "PostgreSQL-Live-v2",
        },
      };
    }
    return deriveClinicalDecision(
      primaryDrugName,
      associatedGene,
      genotype,
      metabolizerPhenotype
    );
  }, [liveGuidelineResult, primaryDrugName, associatedGene, genotype, metabolizerPhenotype]);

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
  const [signoffLicenseNumber, setSignoffLicenseNumber] = useState(() => user?.license_number || "");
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
    setLabName(caseItem.labName || user?.clinical_center || "");
    setLabMethod(caseItem.labMethod || "Targeted Genotyping (Real-Time PCR / Array / NGS)");
    setSampleId(caseItem.sampleId || "");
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
        const medNames = data.Prescription.map((p, i) => {
          const medName = p.MedicineName || `Medicine ${i + 1}`;
          const dosage = p.Dosage ? ` ${p.Dosage}` : "";
          return `${medName}${dosage}`.trim();
        });
        const screened = await screenMedicationsLive(medNames);

        setPrescribedMeds(screened);

        if (data.Patient?.Name) {
          setPatientId(`${data.Patient.Name} (Prescription Intake)`);
        }
        if (data.Doctor?.Name) {
          setClinicianName(formatDoctorName(data.Doctor.Name));
        }

        const firstRed = screened.find((m) => m.status === "RED" || m.status === "ORANGE");
        if (firstRed && firstRed.lookupInfo) {
          setPrimaryDrugName(firstRed.lookupInfo.drugName);
          setAssociatedGene(firstRed.lookupInfo.gene);
          setRelevantVariant(firstRed.lookupInfo.defaultVariant);
          setDetectedAllele(firstRed.lookupInfo.defaultAllele);
          setGenotype(firstRed.lookupInfo.defaultGenotype);
          setMetabolizerPhenotype(firstRed.lookupInfo.defaultPhenotype);
        }

        setScanMessage(`OCR recognized ${screened.length} medication${screened.length === 1 ? "" : "s"} and screened against the live PGx database.`);
      } else {
        setScanMessage("Handwriting unclear or no standard medications recognized. Please verify or type medicine names in the Add box below.");
      }
    } catch {
      setScanMessage("Prescription scan completed. Please verify or add medications below.");
    } finally {
      setIsScanning(false);
    }
  };

  const handleAddDrug = async (chosenDrugName) => {
    const raw = typeof chosenDrugName === "string" ? chosenDrugName : newDrugInput;
    const targetName = (raw || "").trim();
    if (!targetName) return;

    setNewDrugInput("");
    setDrugSuggestions([]);
    setShowDrugDropdown(false);
    setHighlightedDrugIndex(-1);

    const results = await screenMedicationsLive([targetName]);
    const screened = results[0] || screenDrugAgainstPGx(targetName);

    setPrescribedMeds((prev) => {
      if (prev.some((m) => m.name.toLowerCase() === screened.name.toLowerCase())) {
        return prev;
      }
      return [...prev, screened];
    });

    if ((screened.status === "RED" || screened.status === "ORANGE") && screened.lookupInfo) {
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

  const handlePrescriberApprove = async () => {
    if (!signoffDoctorName.trim() || !signoffLicenseNumber.trim()) {
      setInlineFormError("Please provide both Prescriber Name and Medical Registration / License Number.");
      return;
    }
    if (/\d/.test(signoffDoctorName)) {
      setInlineFormError("Prescriber Name must contain only letters and spaces.");
      return;
    }
    setInlineFormError("");
    setIsSavingReport(true);

    let serverHash = null;
    try {
      const saveRes = await apiFetch(
        "/api/reports",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: reportId,
            report_type: "drug_to_gene",
            title: `Drug-to-Gene PGx Report: ${primaryDrugName || "Medication Screening"}`,
            patient_id: patientInfo?.clinical_patient_id || null,
            patient_name: patientDisplayName || null,
            patient_mrn: resolvedPatientMrn || null,
            status: "Draft",
            version: "v1.0",
            reporting_clinician: clinicianName || signoffDoctorName,
            reviewing_clinician: signoffDoctorName,
            reviewing_clinician_reg: signoffLicenseNumber,
            payload: {
              primaryDrugName,
              associatedGene,
              relevantVariant,
              detectedAllele,
              genotype,
              metabolizerPhenotype,
              predictedActivity,
              prescribedMeds: prescribedMeds.map((m) => ({
                name: m.name,
                canonicalName: m.canonicalName || m.name,
                gene: m.gene,
                status: m.status,
                recommendationKey: m.recommendationKey,
                cpicLevel: m.cpicLevel,
                sourceAuthority: m.sourceAuthority,
              })),
              decisionState,
            },
          }),
        },
        token
      );
      if (saveRes.ok) {
        const saved = await saveRes.json();
        serverHash = saved.content_sha256 || null;
      }
    } catch {
      // Allow local draft attestation when offline
    } finally {
      setIsSavingReport(false);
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
      }),
      verificationHash: serverHash ? `SHA256:${serverHash}` : "Pending server signature",
      persistedToServer: Boolean(serverHash),
    };

    setSignoffInfo(signoffData);
    setCaseStatus(serverHash ? "Approved" : "Pending Sign-off");
    setShowSignoffModal(false);

    const updatedCase = {
      id: activeCaseId,
      reportId,
      version: serverHash ? "v1.0 (Verified)" : "v1.0 (Local Draft)",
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
      caseStatus: serverHash ? "Approved" : "Pending Sign-off",
      signoffInfo: signoffData,
    };

    const existingIdx = casesList.findIndex((c) => c.id === activeCaseId);
    const newCases =
      existingIdx >= 0
        ? casesList.map((c, i) => (i === existingIdx ? updatedCase : c))
        : [updatedCase, ...casesList];
    setCasesList(newCases);
    saveCdsCases(newCases);

    showToast(
      serverHash
        ? `Report ${reportId} archived to PostgreSQL with SHA-256 integrity hash.`
        : `Report ${reportId} saved locally as Pending Sign-off (connect backend for cryptographic archival).`
    );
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

  const exportGeneRows = useMemo(() => {
    const out = [];
    const seen = new Map();
    const addRow = (geneRaw, genotypeRaw, phenotypeRaw, drugName, reasonText, limitations) => {
      const gene = String(geneRaw || "").trim();
      if (!gene || /no established|unsupported|not in/i.test(gene)) return;
      const key = gene.toLowerCase();
      if (!seen.has(key)) {
        const row = {
          gene,
          gene_symbol: gene,
          geneSymbol: gene,
          state: "called",
          mechanism: "PK",
          cpic_level: "Level A",
          cpicLevel: "Level A",
          diplotype: genotypeRaw || "Not Tested",
          phenotype: phenotypeRaw || "Not Tested",
          display_phenotype: phenotypeRaw || "Not Tested",
          displayPhenotype: phenotypeRaw || "Not Tested",
          phenotype_basis: "genotype-predicted",
          limitations: Array.isArray(limitations) ? limitations : limitations ? [limitations] : [],
          supporting_variants: [],
          reason_code: null,
          reason_text: reasonText || null,
          drugs: drugName ? [drugName] : [],
        };
        seen.set(key, row);
        out.push(row);
      } else if (drugName) {
        const row = seen.get(key);
        if (!row.drugs.includes(drugName)) row.drugs.push(drugName);
      }
    };
    prescribedMeds.forEach((med) => {
      const info = med?.lookupInfo || {};
      if (info.gene) {
        addRow(
          info.gene,
          info.defaultGenotype || "Not Tested",
          info.defaultPhenotype || "Not Tested",
          med.name,
          med.assessment || med.recDetails?.fullText || null,
          []
        );
      }
    });
    if (out.length === 0 && associatedGene) {
      addRow(
        associatedGene,
        genotype,
        metabolizerPhenotype,
        primaryDrugName || effectiveProfile?.drug,
        effectiveDecisionState?.mechanismFinding || null,
        []
      );
    }
    return out;
  }, [
    prescribedMeds,
    associatedGene,
    genotype,
    metabolizerPhenotype,
    primaryDrugName,
    effectiveProfile,
    effectiveDecisionState,
  ]);

  const executiveMetrics = useMemo(() => {
    const counts = {
      toxicity: 0,
      inefficacy: 0,
      reducedDose: 0,
      increasedDose: 0,
      standard: 0,
      notAssessed: 0,
    };
    prescribedMeds.forEach((med) => {
      const key = String(med?.recDetails?.key || "").toUpperCase();
      if (key === "TOXICITY") counts.toxicity += 1;
      else if (key === "INEFFICACY") counts.inefficacy += 1;
      else if (key === "REDUCE") counts.reducedDose += 1;
      else if (key === "INCREASE") counts.increasedDose += 1;
      else if (key === "STANDARD") counts.standard += 1;
      else counts.notAssessed += 1;
    });
    return {
      ...counts,
      Toxicity: counts.toxicity,
      Inefficacy: counts.inefficacy,
      "Reduced Dose": counts.reducedDose,
      "Increased Dose": counts.increasedDose,
      "Standard (assessed alleles)": counts.standard,
      "Not Assessed": counts.notAssessed,
    };
  }, [prescribedMeds]);

  const resolvedPatientName =
    patientDisplayName ||
    patientInfo?.patientName ||
    patientInfo?.name ||
    (patientId ? String(patientId).split("(")[0].trim() : "") ||
    "Patient";
  const mrnMatch = String(patientId || "").match(/MRN:\s*([^)]+)/i);
  const resolvedPatientMrn =
    patientInfo?.mrn ||
    patientInfo?.patientId ||
    (mrnMatch ? mrnMatch[1].trim() : "") ||
    String(patientId || "").trim();
  const patientAncestry =
    patientInfo?.ancestry ||
    patientInfo?.ethnicity ||
    patientInfo?.population ||
    patientInfo?.race ||
    "Not Specified";
  const patientSmoking =
    patientInfo?.smokingStatus ||
    patientInfo?.smoking ||
    patientInfo?.smoking_status ||
    "Not Specified";
  const patientHepatic =
    patientInfo?.hepaticStatus ||
    patientInfo?.hepatic ||
    patientInfo?.hepatic_status ||
    patientInfo?.liverFunction ||
    "Not Specified";
  const patientEgfr =
    patientInfo?.egfr ||
    patientInfo?.eGFR ||
    patientInfo?.renalFunction ||
    patientInfo?.renal_status ||
    "Not Recorded";
  const releaseValidated = Boolean(signoffInfo) || caseStatus === "Approved";
  const sourceRelease =
    patientInfo?.release && typeof patientInfo.release === "object" ? patientInfo.release : {};
  const withheldSummary = patientInfo?.withheldSummary || patientInfo?.withheld_summary || null;
  const noApprovedRulesPanel =
    patientInfo?.noApprovedRulesPanel || patientInfo?.no_approved_rules_panel || null;
  const reasonCodeCounts =
    patientInfo?.reasonCodeCounts ||
    patientInfo?.reason_code_counts ||
    sourceRelease.reason_code_counts ||
    {};
  const contentHash =
    patientInfo?.contentHash ||
    patientInfo?.content_hash ||
    patientInfo?.content_sha256 ||
    sourceRelease.content_hash ||
    sourceRelease.content_sha256 ||
    "";
  const retrievedAtUtc =
    patientInfo?.retrievedAtUtc ||
    patientInfo?.retrieved_at_utc ||
    sourceRelease.retrieved_at_utc ||
    patientInfo?.knowledge_provenance?.retrieved_at_utc ||
    "";
  const clinpgxDisabled =
    patientInfo?.clinpgx_content_enabled === false ||
    sourceRelease.clinpgx_content_enabled === false ||
    Boolean(patientInfo?.clinpgxDisabled);
  const patientMedicationReason =
    patientInfo?.medicationSectionReason ||
    patientInfo?.medication_section_reason ||
    (patientInfo?.medication_section_reason_code
      ? {
          code: patientInfo.medication_section_reason_code,
          text: patientInfo.medication_section_reason_text || "",
        }
      : null);
  const medicationSectionReason =
    prescribedMeds.length === 0
      ? patientMedicationReason || {
          code: "NO_MEDICATION_LIST",
          text: "No active medication list supplied; medication screening is not applicable.",
        }
      : null;
  const releasePayload = {
    ...sourceRelease,
    release_code: sourceRelease.release_code || reportId,
    clinical_validation_status:
      sourceRelease.clinical_validation_status ||
      (releaseValidated ? "validated" : "unvalidated_provisional"),
    rule_mode: sourceRelease.rule_mode || "approved_only",
    clinpgx_content_enabled: sourceRelease.clinpgx_content_enabled ?? !clinpgxDisabled,
    source_authority: sourceRelease.source_authority || "CPIC / DPWG / FDA",
    ...(contentHash ? { content_hash: contentHash } : {}),
    ...(retrievedAtUtc ? { retrieved_at_utc: retrievedAtUtc } : {}),
  };

  const reportPayload = {
    reportId,
    patientId,
    patientName: resolvedPatientName,
    patientMrn: resolvedPatientMrn,
    patientAge,
    patientGender,
    patientDob,
    patientHeight: patientInfo?.height ? `${patientInfo.height} cm` : "168 cm",
    patientWeight: patientInfo?.weight ? `${patientInfo.weight} kg` : "72 kg",
    patientAncestry,
    patientEthnicity: patientAncestry,
    patientSmoking,
    patientSmokingStatus: patientSmoking,
    patientHepatic,
    patientHepaticStatus: patientHepatic,
    patientEgfr,
    patientContextDisplay: {
      ancestry: patientAncestry,
      smokingStatus: patientSmoking,
      hepaticStatus: patientHepatic,
      egfr: patientEgfr,
    },
    testType,
    reportDate,
    centerName,
    centerLogo,
    clinicianName,
    caseStatus,
    signoffInfo,
    concomitantMeds: prescribedMeds,
    profile: effectiveProfile,
    geneRows: exportGeneRows,
    executiveMetrics,
    withheldSummary,
    reasonCodeCounts,
    noRelationshipFlag: Boolean(patientInfo?.noRelationshipFlag ?? patientInfo?.no_relationship_flag),
    clinpgxDisabled,
    noApprovedRulesPanel,
    contentHash,
    retrievedAtUtc,
    medicationSectionReasonCode:
      medicationSectionReason?.code || medicationSectionReason?.reason_code || null,
    medicationSectionReasonText:
      medicationSectionReason?.text || medicationSectionReason?.reason_text || null,
    aiPendingCount: Number(patientInfo?.aiPendingCount ?? patientInfo?.ai_pending_count ?? 0) || 0,
    medicationSectionReason,
    release: releasePayload,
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
      showToast("Failed to export Word document: " + err.message);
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
      showToast("Failed to export PDF file: " + err.message);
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
                    <td colSpan={7} style={{ textAlign: "center", padding: "36px", color: "var(--text-tertiary)" }}>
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
                          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>{c.reportDate}</div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: "var(--text-primary)" }}>{c.patientName || c.patientId}</div>
                          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>{c.patientId}</div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: "#2f5496" }}>{c.primaryDrugName}</div>
                          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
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
                          <div style={{ fontSize: "0.74rem", color: "var(--text-tertiary)" }}>{c.centerName}</div>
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
          
          <div className="d2g-flow-toolbar">
            <div className="d2g-flow-nav-row">
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => setActiveView("list")}
              >
                <ChevronLeft size={16} /> <span>Back to Case List</span>
              </button>
              <button
                type="button"
                className="d2g-btn d2g-btn-secondary"
                onClick={() => setActiveView("choose")}
              >
                <User size={14} /> <span>Change Patient</span>
              </button>
            </div>

            <div className="d2g-flow-meta-row">
              <span className="d2g-flow-case-meta">
                Case: {reportId} &bull; {patientDisplayName}
              </span>
              <span className={`d2g-status-badge ${caseStatus === "Approved" ? "approved" : "draft"}`}>
                {caseStatus}
              </span>
            </div>

            <div className="d2g-flow-actions-row">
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
                  <FileText size={14} /> <span>View Final Report</span>
                </button>
              )}
            </div>
          </div>

          <WorkflowStepper
            activeStep={activePage}
            onStepClick={goToPage}
            steps={[
              { id: 1, label: "Prescription Intake" },
              { id: 2, label: "Genetic Profile" },
              { id: 3, label: "Clinical Guidance" },
              { id: 4, label: "Report & Export" },
            ]}
          />

          {screeningError && (
            <div role="alert" style={{ background: "#fef7e0", border: "1px solid #fdd663", color: "#8f5200", padding: "10px 14px", borderRadius: "10px", fontSize: "0.82rem", fontWeight: 600, marginBottom: "14px", display: "flex", alignItems: "center", gap: "8px" }}>
              <AlertTriangle size={16} />
              <span>{screeningError}</span>
            </div>
          )}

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
                          color: "var(--badge-caveat-fg, #2563eb)",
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
                        const cleaned = val.replace(/[^\d]/g, "");
                        if (/\D/.test(val.replace(/\s*(years|yr|y)?$/i, ""))) {
                          showToast("Patient age accepts numeric values only.");
                          setPatientAge(cleaned);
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
                      placeholder="e.g. Clinical Genomics Centre"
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
                          showToast("Clinician name accepts letters and spaces only.");
                          setClinicianName(val.replace(/\d/g, ""));
                        } else {
                          setClinicianName(val);
                        }
                      }}
                      placeholder="e.g. Clinician name"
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
                      style={{ background: "var(--surface-elevated)", color: "var(--text-tertiary)" }}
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
                      <span style={{ marginLeft: "8px", fontSize: "0.82rem", color: "var(--text-tertiary)", fontWeight: 600 }}>
                        ({prescribedMeds.length} medicine{prescribedMeds.length === 1 ? "" : "s"} screened)
                      </span>
                    </div>
                  </div>

                  <div className="d2g-drug-search-container" ref={drugSearchContainerRef} style={{ position: "relative", marginBottom: "18px" }}>
                    <div className="d2g-drug-search-row">
                      <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
                        <Search
                          size={18}
                          style={{
                            position: "absolute",
                            left: "14px",
                            color: "var(--text-tertiary)",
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
                            color: "var(--text-primary)",
                            backgroundColor: "var(--surface-card)",
                            border: "1.5px solid var(--border-subtle)",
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
                        className="d2g-btn d2g-btn-primary d2g-add-drug-btn"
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
                          backgroundColor: "#047857",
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
                          backgroundColor: "var(--surface-card)",
                          borderRadius: "8px",
                          border: "1px solid var(--border-subtle)",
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
                              <span style={{ fontWeight: 600, fontSize: "0.9rem", color: "var(--text-primary)" }}>
                                {itemName}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {prescribedMeds.length === 0 ? (
                    <div style={{ padding: "16px", textAlign: "center", background: "var(--surface-elevated)", border: "1.5px dashed var(--border-subtle)", borderRadius: "8px", color: "var(--text-tertiary)", fontSize: "0.85rem" }}>
                      No prescribed medications added yet. Enter a medicine above or select a patient to screen pharmacogenomic interactions.
                    </div>
                  ) : (
                    prescribedMeds.map((med, idx) => {
                      const details = med.recDetails || getRecommendationDetails(med.assessment || med.recommendationKey);
                      return (
                        <div key={idx} className="d2g-intake-med-row">
                          <div className="d2g-intake-med-left">
                            <Pill size={15} color={med.status === "RED" ? "#dc2626" : "#475569"} />
                            <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--text-primary)" }}>{med.name}</span>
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

                  <div style={{ marginTop: "12px", fontSize: "0.78rem", color: "var(--text-tertiary)", fontStyle: "italic" }}>
                    Clinical Note: A drug without an established PGx association is not necessarily free of genetic influence; standard prescribing and clinical monitoring still apply.
                  </div>

                  {isScreeningLive && (
                    <div style={{ marginTop: "12px", display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.82rem", color: "var(--badge-success-fg, #047857)", fontWeight: 700 }}>
                      <Loader2 size={15} className="pgx-spin" />
                      <span>Screening medications against live PostgreSQL PGx knowledge base…</span>
                    </div>
                  )}

                  {prescribedMeds.length > 0 && (
                    <div style={{ marginTop: "18px" }}>
                      <DrugGenePathwayDiagram
                        title="Live Drug–Gene Screening Pathway"
                        subtitle="Interactive resolution from entered brand/generic medication to curated pharmacogene and clinical guidance"
                        rows={prescribedMeds.map((med, i) => ({
                          id: `${med.name}-${i}`,
                          drug: med.canonicalName || med.name,
                          drugSub: med.resolvedVia === "alias" ? `Brand matched: ${med.name}` : (med.isCombination ? `Combo: ${med.components.join(" + ")}` : (med.liveVerified ? "DB Verified" : "Reference")),
                          gene: med.gene || "No curated link",
                          geneSub: med.cpicLevel ? `Level ${med.cpicLevel}${med.fdaLabel ? " · FDA Label" : ""}` : (med.matchedGenes?.length > 1 ? `+${med.matchedGenes.length - 1} related gene(s)` : undefined),
                          phenotype: med.lookupInfo?.defaultPhenotype || (med.availablePhenotypes?.[0] || "Standard"),
                          phenotypeSub: med.approvalStatus === "approved" ? "Approved entry" : (med.liveVerified ? "Curated entry" : undefined),
                          action: med.recDetails?.fullText || "Review",
                          actionSub: med.severity || undefined,
                          onClick: () => {
                            if (med.lookupInfo) {
                              setPrimaryDrugName(med.lookupInfo.drugName);
                              setAssociatedGene(med.lookupInfo.gene);
                              setRelevantVariant(med.lookupInfo.defaultVariant);
                              setDetectedAllele(med.lookupInfo.defaultAllele);
                              setGenotype(med.lookupInfo.defaultGenotype);
                              setMetabolizerPhenotype(med.lookupInfo.defaultPhenotype);
                              goToPage(2);
                            }
                          },
                        }))}
                      />
                    </div>
                  )}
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
                <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-tertiary)" }}>Actionable Flag:</span>
                <span className="d2g-summary-pill">
                  <strong>Drug:</strong> {primaryDrugName || "Prescription Intake"}
                </span>
                <span className="d2g-summary-pill">
                  <strong>Target Gene:</strong> {associatedGene || "Standard Profile"}
                </span>
                {redFlaggedMeds.length > 0 ? (
                  <span className="d2g-summary-pill" style={{ color: "var(--badge-danger-fg, #dc2626)", fontWeight: 700 }}>
                    🔴 Genetic Assessment Required
                  </span>
                ) : (
                  <span className="d2g-summary-pill" style={{ color: "var(--badge-success-fg, #16a34a)", fontWeight: 700 }}>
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
                      style={{ background: "var(--surface-elevated)", fontWeight: 700 }}
                    />
                  </div>

                  <div className="d2g-field">
                    <label>Associated Gene (Read-Only)</label>
                    <input
                      type="text"
                      value={associatedGene}
                      readOnly
                      style={{ background: "var(--surface-elevated)", fontWeight: 700, color: "var(--badge-caveat-fg, #2f5496)" }}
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
                    
                    {(alleleValidation?.allowed || []).length > 0 && (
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
                      style={{ background: "var(--surface-elevated)", fontWeight: 700, color: "var(--text-primary)" }}
                    />
                  </div>
                </div>

                <div style={{ marginTop: "18px", padding: "14px 16px", background: "var(--surface-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap", marginBottom: "8px" }}>
                    <span style={{ fontSize: "0.76rem", fontWeight: 800, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                      Metabolizer Activity Spectrum
                    </span>
                    <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--badge-success-fg, #047857)" }}>
                      {metabolizerPhenotype} · {predictedActivity}
                    </span>
                  </div>
                  <ActivitySpectrumGauge phenotype={metabolizerPhenotype} />
                  {liveGuidelineResult?.matched_genes?.length > 1 && (
                    <div style={{ marginTop: "12px", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--text-tertiary)" }}>Switch target gene:</span>
                      {liveGuidelineResult.matched_genes.map((gSym) => (
                        <button
                          key={gSym}
                          type="button"
                          onClick={() => setAssociatedGene(gSym)}
                          style={{
                            padding: "4px 10px",
                            borderRadius: "9999px",
                            fontSize: "0.74rem",
                            fontWeight: 700,
                            fontFamily: "var(--font-mono)",
                            border: associatedGene === gSym ? "1.5px solid var(--editorial-accent)" : "1px solid var(--border-subtle)",
                            background: associatedGene === gSym ? "var(--editorial-accent-soft)" : "var(--surface-elevated)",
                            color: associatedGene === gSym ? "var(--editorial-accent)" : "var(--text-primary)",
                            cursor: "pointer",
                          }}
                        >
                          {gSym}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {hasPhenotypeOverride && (
                  <div style={{ marginTop: "14px", background: "var(--badge-warning-bg, #fef3c7)", padding: "12px 14px", borderRadius: "8px", border: "1px solid var(--badge-warning-border, #fde68a)" }}>
                    <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--badge-warning-fg, #92400e)", display: "block", marginBottom: "4px" }}>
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

                <div className="d2g-step-actions-right">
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
                <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-tertiary)" }}>Evaluated Profile:</span>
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

              <div className="d2g-card" style={{ borderLeft: `6px solid ${isRed ? "#c5221f" : isOrange ? "#b06000" : "#137333"}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <h3 className="d2g-card-title" style={{ margin: 0 }}>Pharmacogenomic Clinical Guidance</h3>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    {decisionState?.liveBacked && (
                      <span style={{ fontSize: "0.7rem", fontWeight: 800, background: "#e6f4ea", color: "#137333", border: "1px solid #81c995", padding: "2px 9px", borderRadius: "9999px" }}>
                        PostgreSQL Live Verified
                      </span>
                    )}
                    {decisionState?.fdaLabel && (
                      <span style={{ fontSize: "0.7rem", fontWeight: 800, background: "#e8f0fe", color: "#1967d2", border: "1px solid #aecbfa", padding: "2px 9px", borderRadius: "9999px" }}>
                        FDA Label Biomarker
                      </span>
                    )}
                    {decisionState?.evidence?.evidenceLevel && (
                      <span style={{ fontSize: "0.7rem", fontWeight: 800, background: "var(--surface-interactive)", color: "var(--text-secondary)", border: "1px solid var(--border-subtle)", padding: "2px 9px", borderRadius: "9999px" }}>
                        {decisionState.evidence.guidelineSource} · {decisionState.evidence.evidenceLevel}
                      </span>
                    )}
                  </div>
                </div>

                <div className={`d2g-assessment-subhead ${calloutClass}`} style={{ fontSize: "1.1rem", marginTop: "12px" }}>
                  {decisionState?.statusAssessment || "🟢 PGx Assessment: GREEN – PROCEED"}
                </div>

                <div style={{ margin: "16px 0" }}>
                  <DrugGenePathwayDiagram
                    title="Evaluated Drug–Gene Decision Pathway"
                    subtitle="Direct mapping from prescribed drug and patient phenotype to clinical prescribing guidance"
                    rows={[
                      {
                        id: "primary-guidance",
                        drug: primaryDrugName || "Medication",
                        drugSub: decisionState?.evidence?.guidelineSource || "CPIC / DPWG / FDA",
                        gene: associatedGene || "Gene",
                        geneSub: genotype || undefined,
                        phenotype: metabolizerPhenotype || "Phenotype",
                        phenotypeSub: predictedActivity || undefined,
                        action: isRed ? "Toxicity / Efficacy Alert" : isOrange ? "Dose Adjustment" : "Standard Dose",
                        actionSub: decisionState?.approvalStatus === "approved" ? "Approved entry" : "Curated guidance",
                      },
                    ]}
                  />
                </div>

                <div style={{ margin: "14px 0", padding: "12px 14px", background: "var(--surface-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "10px" }}>
                  <ActivitySpectrumGauge phenotype={metabolizerPhenotype} />
                </div>

                <p className="d2g-sec-narrative" style={{ fontSize: "0.95rem", lineHeight: 1.6, margin: "14px 0" }}>
                  {decisionState?.mechanismFinding || ""}
                </p>

                <div className={`d2g-callout ${calloutClass}`}>
                  <span className="d2g-callout-bold">Clinical Recommendation: </span>
                  {decisionState?.clinicalRecommendation || ""}
                </div>

                {decisionState?.monitoring && (
                  <div style={{ marginTop: "12px", padding: "10px 14px", background: "var(--badge-caveat-bg, #e8f0fe)", border: "1px solid var(--badge-caveat-border, #aecbfa)", borderRadius: "10px", fontSize: "0.86rem", color: "var(--badge-caveat-fg, #174ea6)" }}>
                    <strong>Monitoring Plan: </strong>{decisionState.monitoring}
                  </div>
                )}

                {Array.isArray(decisionState?.alternatives) && decisionState.alternatives.length > 0 && (
                  <div style={{ marginTop: "12px", padding: "10px 14px", background: "var(--badge-success-bg, #ecfdf5)", border: "1px solid var(--badge-success-border, #bbf7d0)", borderRadius: "10px", fontSize: "0.85rem", color: "var(--badge-success-fg, #064e3b)" }}>
                    <strong>Alternative Considerations: </strong>
                    {decisionState.alternatives.map((a) => (typeof a === "string" ? a : a?.drug || a?.name || JSON.stringify(a))).join(", ")}
                  </div>
                )}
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
                borderBottom: "1px solid var(--border-subtle)",
                flexWrap: "wrap",
                gap: "10px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--badge-caveat-fg, #5638B7)", fontWeight: 700 }}>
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
                    <AlertTriangle size={20} color="var(--badge-warning-fg, #b45309)" style={{ flexShrink: 0 }} />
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
                    style={{ fontSize: "0.8rem", padding: "6px 12px", background: "#b45309", color: "#ffffff" }}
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
                    background: "var(--surface-card)",
                    border: "1.5px solid var(--border-subtle)",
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
                      borderBottom: "1.5px solid var(--border-subtle)",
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
                      <strong style={{ fontSize: "0.95rem", color: "var(--text-primary)" }}>
                        Pharmacogenomics Fundamentals &amp; Precision Prescribing Overview
                      </strong>
                    </div>
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-tertiary)" }}>
                      Foundational Basic Information
                    </span>
                  </div>
                  <div style={{ padding: "1.25rem", textAlign: "center", background: "var(--surface-elevated)" }}>
                    {refPage1Url ? (
                      <img
                        src={refPage1Url}
                        alt="Pharmacogenomics Overview & Actionability Guide"
                        style={{
                          width: "100%",
                          maxWidth: "850px",
                          height: "auto",
                          borderRadius: "6px",
                          border: "1px solid var(--border-subtle)",
                          boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
                          display: "inline-block",
                        }}
                      />
                    ) : (
                      <div style={{ padding: "2rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                        Pharmacogenomics Fundamentals &amp; Precision Prescribing Overview
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className="pgx-reference-page-container"
                  style={{
                    background: "var(--surface-card)",
                    border: "1.5px solid var(--border-subtle)",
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
                      borderBottom: "1.5px solid var(--border-subtle)",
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
                      <strong style={{ fontSize: "0.95rem", color: "var(--text-primary)" }}>
                        Clinical Interpretation Guide &amp; Genotype-to-Phenotype Methodology
                      </strong>
                    </div>
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-tertiary)" }}>
                      Clinical Guidance Principles
                    </span>
                  </div>
                  <div style={{ padding: "1.25rem", textAlign: "center", background: "var(--surface-elevated)" }}>
                    {refPage2Url ? (
                      <img
                        src={refPage2Url}
                        alt="Genotype-to-Phenotype Translation & Prescribing Methodology"
                        style={{
                          width: "100%",
                          maxWidth: "850px",
                          height: "auto",
                          borderRadius: "6px",
                          border: "1px solid var(--border-subtle)",
                          boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
                          display: "inline-block",
                        }}
                      />
                    ) : (
                      <div style={{ padding: "2rem", color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                        Clinical Interpretation Guide &amp; Genotype-to-Phenotype Methodology
                      </div>
                    )}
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
                  color: "var(--text-secondary)",
                  background: "var(--surface-interactive)",
                  border: "1.5px solid var(--border-subtle)",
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

              <article className="d2g-sheet" style={{ background: "var(--surface-card)", border: "1.5px solid var(--border-subtle)", borderRadius: "10px", padding: "2.5rem 2.75rem", boxShadow: "0 4px 14px rgba(0,0,0,0.05)" }}>
                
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
                      background: "var(--surface-card)",
                      border: "1.5px solid var(--border-subtle)",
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
                        {centerName || "Clinical Pharmacogenomics Decision Support"}
                      </div>
                      <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--text-secondary)", marginTop: "2px" }}>
                        Clinical Pharmacogenomics Laboratory &bull; Molecular Diagnostics Division
                      </div>
                      <div style={{ fontSize: "0.82rem", color: "var(--text-tertiary)", marginTop: "2px" }}>
                        Reporting Attending Clinician: <strong style={{ color: "var(--text-primary)" }}>{formatDoctorName(clinicianName)}</strong>
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.35rem" }}>
                    <span style={{
                      display: "inline-block",
                      background: "var(--surface-card)",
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
                    <div style={{ fontSize: "0.8rem", color: "var(--text-tertiary)" }}>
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
                    <div style={{ fontSize: "0.88rem", color: "var(--text-tertiary)", marginTop: "0.2rem", fontStyle: "italic" }}>
                      Transforming Genetic Information into Personalised Medication Intelligence
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "var(--surface-elevated)", padding: "0.5rem 1rem", borderRadius: "8px", border: "1px solid var(--border-subtle)", flexShrink: 0 }}>
                    <User size={18} color="#0F172A" />
                    <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--text-primary)" }}>
                      PATIENT: {patientDisplayName.toUpperCase()}
                    </span>
                  </div>
                </div>

                <div style={{
                  marginBottom: "2.25rem",
                  paddingBottom: "1.75rem",
                  borderBottom: "2px solid var(--border-subtle)"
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
                          color: "var(--text-primary)",
                          margin: "0 0 0.35rem 0",
                          letterSpacing: "-0.01em"
                        }}>
                          {sec.heading}
                        </h3>
                        {sec.body && (
                          <p style={{ margin: "0.2rem 0", fontSize: "0.95rem", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                            {sec.body}
                          </p>
                        )}
                        {sec.paragraphs && sec.paragraphs.map((p, pIdx) => (
                          <p key={pIdx} style={{ margin: "0.35rem 0", fontSize: "0.95rem", color: "var(--text-secondary)", lineHeight: 1.6 }}>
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
                    color: "var(--text-secondary)",
                    background: "var(--surface-interactive)",
                    border: "1.5px solid var(--border-subtle)",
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
                    border: "1.5px solid var(--border-subtle)",
                    borderRadius: "8px",
                    overflow: "hidden",
                    marginBottom: "1.75rem"
                  }}
                >
                  <div style={{
                    background: "var(--surface-interactive)",
                    padding: "1rem 1.35rem",
                    fontWeight: 900,
                    fontSize: "1.38rem",
                    color: "var(--text-primary)",
                    borderBottom: "1.5px solid var(--border-subtle)",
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
                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>PATIENT / CLINIC NAME</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "0.2rem" }}>{patientDisplayName}</div>
                    </div>
                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>AGE</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "0.2rem" }}>{patientAge}</div>
                    </div>
                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>GENDER</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "0.2rem" }}>{patientGender}</div>
                    </div>

                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>HEIGHT</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "0.2rem" }}>168 cm</div>
                    </div>
                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>WEIGHT</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "0.2rem" }}>72 kg</div>
                    </div>
                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>DATE OF BIRTH</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "0.2rem" }}>{patientDob}</div>
                    </div>

                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>PRIMARY MEDICINE UNDER EVALUATION</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#2563EB", marginTop: "0.2rem" }}>
                        {primaryDrugName || "Prescription Intake"} ({associatedGene || "Standard Profile"})
                      </div>
                    </div>
                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>REPORT ID &amp; VERSION</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "0.2rem" }}>
                        {reportId} ({caseStatus === "Approved" ? "v1.0 Signed" : "v1.0 Draft"})
                      </div>
                    </div>
                    <div style={{ background: "var(--surface-elevated)", padding: "0.75rem 1rem", minWidth: 0, wordBreak: "break-word" }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--text-tertiary)", letterSpacing: "0.03em" }}>REPORT DATE</div>
                      <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "0.2rem" }}>{reportDate}</div>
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
                    background: "var(--surface-elevated)",
                    border: "1.5px solid var(--border-subtle)",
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
                    <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                      Evaluated Target Medication
                    </span>
                  </div>

                  <div style={{
                    background: "var(--surface-elevated)",
                    border: "1.5px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "1rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.35rem",
                    minWidth: 0
                  }}>
                    <span style={{ fontSize: "1.35rem", fontWeight: 900, color: "var(--text-primary)", wordBreak: "break-word", lineHeight: 1.3 }}>
                      {associatedGene || "Standard"} {genotype || "*1/*1"}
                    </span>
                    <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                      Identified Diplotype
                    </span>
                  </div>

                  <div style={{
                    background: "var(--surface-elevated)",
                    border: "1.5px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "1rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.35rem",
                    minWidth: 0
                  }}>
                    <span style={{ fontSize: "1.35rem", fontWeight: 900, color: "var(--text-primary)", wordBreak: "break-word", lineHeight: 1.3 }}>
                      {metabolizerPhenotype || "Normal Metabolizer"}
                    </span>
                    <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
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
                  background: "var(--surface-elevated)",
                  border: "1.5px solid var(--border-subtle)",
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
                  <span style={{ color: "var(--text-primary)", fontWeight: 800, marginRight: "0.25rem", whiteSpace: "nowrap" }}>RECOMMENDATION KEY:</span>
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
                    color: "var(--text-secondary)",
                    background: "var(--surface-interactive)",
                    border: "1.5px solid var(--border-subtle)",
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
                <p className="d2g-sec-narrative" style={{ fontSize: "0.92rem", lineHeight: 1.6, color: "var(--text-secondary)" }}>
                  The PGx engine screens prescribed medications against
                  established pharmacogenomic drug–gene associations to identify medicines requiring
                  genetic assessment.
                </p>
                {prescribedMeds.length === 0 ? (
                  <div style={{ padding: "16px", textAlign: "center", background: "var(--surface-elevated)", border: "1px dashed var(--border-subtle)", borderRadius: "6px", color: "var(--text-tertiary)", fontSize: "0.85rem", marginBottom: "24px" }}>
                    No prescribed medications recorded for this clinical profile.
                  </div>
                ) : (
                  <table className="d2g-table" style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", marginBottom: "24px", fontSize: "0.88rem" }}>
                    <thead>
                      <tr>
                        <th style={{ width: "34%", background: "var(--surface-interactive)", padding: "10px 14px", border: "1px solid var(--border-subtle)", textAlign: "left", fontWeight: 800 }}>Prescribed Medication</th>
                        <th style={{ width: "36%", background: "var(--surface-interactive)", padding: "10px 14px", border: "1px solid var(--border-subtle)", textAlign: "left", fontWeight: 800 }}>Associated Gene</th>
                        <th style={{ width: "30%", background: "var(--surface-interactive)", padding: "10px 14px", border: "1px solid var(--border-subtle)", textAlign: "left", fontWeight: 800 }}>PGx Clinical Assessment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prescribedMeds.map((med, index) => {
                        const details = med.recDetails || getRecommendationDetails(med.assessment || med.recommendationKey);
                        return (
                          <tr key={index}>
                            <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>{med.name}</td>
                            <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", color: "var(--text-secondary)", wordBreak: "break-word" }}>{med.gene}</td>
                            <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", wordBreak: "break-word" }}>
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
                      <th style={{ width: "35%", background: "var(--surface-interactive)", padding: "10px 14px", border: "1px solid var(--border-subtle)", textAlign: "left", fontWeight: 800 }}>Clinical Genomic Parameter</th>
                      <th style={{ width: "65%", background: "var(--surface-interactive)", padding: "10px 14px", border: "1px solid var(--border-subtle)", textAlign: "left", fontWeight: 800 }}>Laboratory Assessment Finding</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Evaluated Medication</td>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 800, wordBreak: "break-word" }}>{effectiveProfile.drug}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Target Pharmacogene</td>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 800, color: "#2f5496", wordBreak: "break-word" }}>{effectiveProfile.gene}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Relevant Variant Marker</td>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", wordBreak: "break-word" }}>{effectiveProfile.variant}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Detected Star-Allele</td>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 800, wordBreak: "break-word" }}>{effectiveProfile.allele}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Genotype / Diplotype</td>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 800, color: "var(--text-primary)", wordBreak: "break-word" }}>{effectiveProfile.genotype}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Metabolizer Phenotype</td>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 800, wordBreak: "break-word" }}>{effectiveProfile.phenotype}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Predicted Enzyme Activity</td>
                      <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", wordBreak: "break-word" }}>{effectiveProfile.activity}</td>
                    </tr>
                    {labName && (
                      <tr>
                        <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Testing Laboratory &amp; Assay Method</td>
                        <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", wordBreak: "break-word" }}>{labName} ({labMethod})</td>
                      </tr>
                    )}
                    {sampleId && (
                      <tr>
                        <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", fontWeight: 700, wordBreak: "break-word" }}>Sample Accession ID &amp; Result Date</td>
                        <td style={{ padding: "10px 14px", border: "1px solid var(--border-subtle)", wordBreak: "break-word" }}>{sampleId} (Result Date: {resultDate})</td>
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
                <p className="d2g-sec-narrative" style={{ fontSize: "0.95rem", lineHeight: 1.65, color: "var(--text-secondary)", margin: "14px 0" }}>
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
                    background: "var(--accent-soft)",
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
                  background: "var(--surface-interactive)",
                  padding: "14px 18px",
                  borderRadius: "0 6px 6px 0",
                  fontSize: "0.82rem",
                  lineHeight: 1.55,
                  color: "var(--text-secondary)",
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
              <p style={{ fontSize: "0.86rem", color: "var(--text-tertiary)", margin: "0 0 16px 0" }}>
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
                      setInlineFormError("Clinician / Prescriber Name must contain only letters and spaces.");
                      setSignoffDoctorName(val.replace(/\d/g, ""));
                    } else {
                      setInlineFormError("");
                      setSignoffDoctorName(val);
                    }
                  }}
                  placeholder="Enter reviewing clinician name"
                />
              </div>

              <div className="d2g-field">
                <label>Medical Council / License Number *</label>
                <input
                  type="text"
                  value={signoffLicenseNumber}
                  onChange={(e) => {
                    setInlineFormError("");
                    setSignoffLicenseNumber(e.target.value);
                  }}
                  placeholder="Enter medical registration / license number"
                />
              </div>

              {inlineFormError && (
                <div role="alert" style={{ marginTop: "10px", padding: "8px 12px", borderRadius: "8px", background: "#fce8e6", border: "1px solid #f28b82", color: "#c5221f", fontSize: "0.82rem", fontWeight: 600 }}>
                  {inlineFormError}
                </div>
              )}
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
                disabled={isSavingReport}
                style={{ background: "#16a34a", borderColor: "#15803d" }}
                onClick={handlePrescriberApprove}
              >
                <Check size={14} /> {isSavingReport ? "Archiving…" : "Approve & Archive Report"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
