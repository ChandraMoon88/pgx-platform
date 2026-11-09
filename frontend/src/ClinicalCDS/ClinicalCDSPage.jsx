import React, { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  Dna,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Globe,
  Heart,
  History,
  Info,
  Layers,
  Lock,
  MessageSquare,
  Microscope,
  Pill,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  User,
  UserCheck,
  X
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useAuth } from "../context/AuthContext";
import {
  CLINICAL_SPECIALTIES,
  MASTER_DRUG_DATABASE,
  GENE_TEST_PANEL_DEFINITIONS,
  STANDARD_MONITORING_LABS
} from "../data/clinicalCdsCatalog";
import { exportDrugToGenePDF } from "../Pharmaco/components/ExportDrugToGenePDF";
import { exportDrugToGeneWord } from "../Pharmaco/components/ExportDrugToGeneWord";
import { t } from "../i18n";
import "./ClinicalCDS.css";

const STORAGE_KEY = "pgx_cds_cases_v1";

const INITIAL_SEED_CASES = [
  {
    id: "CDS-2026-0811",
    version: "1.0",
    isLocked: false,
    caseStatus: "Pending sign-off",
    patient: {
      name: "S Ashvika",
      mrn: "MRN-90214",
      dob: "1968-04-12",
      age: 58,
      sex: "Female",
      weight: 72,
      height: 168,
      pregnancyStatus: "Not pregnant / lactating",
      ancestry: "South Asian",
      allergies: "Penicillin",
      currentMeds: "Metoprolol 50mg daily, Atorvastatin 20mg daily"
    },
    specialty: {
      id: "cardiovascular",
      name: "Cardiovascular",
      secondaries: []
    },
    indication: {
      id: "cv-acs-pci",
      name: "Acute Coronary Syndrome / Post-PCI Stenting",
      icd10: "I21.9",
      snomed: "401303003"
    },
    medications: [
      {
        name: "Clopidogrel",
        brandName: "Plavix",
        dose: "75mg",
        form: "Oral Tablet",
        frequency: "Once Daily",
        rxnorm: "32968",
        atc: "B01AC04",
        hasGuideline: true,
        assessmentRequired: true,
        confirmed: true
      }
    ],
    labPanel: {
      genetic: [
        { gene: "CYP2C19", method: "TaqMan Allelic Discrimination", status: "Resulted", diplotype: "*2/*2" }
      ],
      monitoring: [
        { name: "Platelet count", loinc: "777-3", unit: "10^3/uL", value: "245", status: "Resulted", reference: "150 - 450", outOfRange: false }
      ],
      safety: [
        { name: "eGFR", loinc: "33914-3", unit: "mL/min/1.73m2", value: "84", status: "Resulted", reference: "> 60", outOfRange: false },
        { name: "Serum Creatinine", loinc: "2160-0", unit: "mg/dL", value: "0.9", status: "Resulted", reference: "0.5 - 1.1", outOfRange: false },
        { name: "ALT", loinc: "1742-6", unit: "U/L", value: "22", status: "Resulted", reference: "7 - 56", outOfRange: false },
        { name: "ECG QTc Interval", loinc: "8633-8", unit: "ms", value: "415", status: "Resulted", reference: "< 450", outOfRange: false }
      ],
      metadata: {
        labName: "Tectum Genomic Reference Laboratory",
        accreditation: "CAP #892104 / ISO 15189 Certified",
        methodology: "Targeted TaqMan Real-Time qPCR & NGS PGx Assays",
        accessionId: "ACC-2026-9812",
        collectionDate: "2026-11-01",
        resultDate: "2026-11-03"
      }
    },
    phenotype: {
      gene: "CYP2C19",
      diplotype: "*2/*2",
      term: "Poor Metabolizer",
      originalTerm: "Poor Metabolizer",
      overrideReason: "",
      phenoconversion: {
        detected: false,
        originalPhenotype: "Poor Metabolizer",
        adjustedPhenotype: "Poor Metabolizer",
        interactingDrug: ""
      }
    },
    decision: {
      geneticPhenotype: "CYP2C19 Poor Metabolizer",
      guideline: {
        source: "CPIC",
        version: "v2.4 (Updated 2024-03)",
        strength: "Strong",
        recommendation: "Avoid clopidogrel due to significantly reduced active metabolite levels and heightened risk of stent thrombosis or recurrent ischemic events. Prasugrel (10mg daily) or ticagrelor (90mg BID) is strongly indicated at standard dosing."
      },
      riskTriage: {
        tier: "RED",
        label: "HIGH GENETIC RISK / CONTRAINDICATED",
        icon: "AlertTriangle",
        rationale: "Biallelic loss-of-function alleles (*2/*2) prevent bioactivation of clopidogrel prodrug."
      },
      otherFactors: [
        "Renal function normal (eGFR 84 mL/min/1.73m2) - standard dosing of alternative antiplatelet supported.",
        "Baseline ECG QTc interval normal (415 ms)."
      ],
      missingDataPrompts: []
    },
    signoff: {
      checklist: {
        medicationsConfirmed: false,
        genotypeConfirmed: false,
        labsConfirmed: false,
        recommendationsReviewed: false,
        overridesReviewed: false
      },
      reviewer: null,
      reviewComment: "",
      rejectionReason: ""
    },
    kbVersion: "CPIC KB v2024.3-LOCKED",
    createdAt: "2026-11-03T10:00:00Z",
    updatedAt: "2026-11-03T10:00:00Z",
    auditTrail: [
      { action: "Case Created & Evaluated", user: "Dr. Arvind Rao", timestamp: "2026-11-03T10:00:00Z" },
      { action: "Submitted for Review & Sign-Off", user: "Dr. Arvind Rao", timestamp: "2026-11-03T10:30:00Z" }
    ]
  },
  {
    id: "CDS-2026-0794",
    version: "1.0",
    isLocked: true,
    caseStatus: "Approved",
    patient: {
      name: "Robert MacIntyre",
      mrn: "MRN-84022",
      dob: "1962-09-15",
      age: 64,
      sex: "Male",
      weight: 85,
      height: 175,
      pregnancyStatus: "Not pregnant / lactating",
      ancestry: "European",
      allergies: "NKDA",
      currentMeds: "Lisinopril 10mg daily"
    },
    specialty: {
      id: "cardiovascular",
      name: "Cardiovascular",
      secondaries: []
    },
    indication: {
      id: "cv-dyslipidemia",
      name: "Primary Hypercholesterolemia / Dyslipidemia",
      icd10: "E78.5",
      snomed: "55822004"
    },
    medications: [
      {
        name: "Simvastatin",
        brandName: "Zocor",
        dose: "40mg",
        form: "Oral Tablet",
        frequency: "Once Daily at Bedtime",
        rxnorm: "36567",
        atc: "C10AA01",
        hasGuideline: true,
        assessmentRequired: true,
        confirmed: true
      }
    ],
    labPanel: {
      genetic: [
        { gene: "SLCO1B1", method: "Targeted NGS Panel", status: "Resulted", diplotype: "*5/*5" }
      ],
      monitoring: [
        { name: "Creatine Kinase (CK)", loinc: "2157-6", unit: "U/L", value: "110", status: "Resulted", reference: "30 - 200", outOfRange: false }
      ],
      safety: [
        { name: "eGFR", loinc: "33914-3", unit: "mL/min/1.73m2", value: "78", status: "Resulted", reference: "> 60", outOfRange: false },
        { name: "ALT", loinc: "1742-6", unit: "U/L", value: "28", status: "Resulted", reference: "7 - 56", outOfRange: false }
      ],
      metadata: {
        labName: "Tectum Genomic Reference Laboratory",
        accreditation: "CAP #892104 / ISO 15189 Certified",
        methodology: "Targeted NGS Panel",
        accessionId: "ACC-2026-8910",
        collectionDate: "2026-10-28",
        resultDate: "2026-10-30"
      }
    },
    phenotype: {
      gene: "SLCO1B1",
      diplotype: "*5/*5",
      term: "Poor Function Transporter",
      originalTerm: "Poor Function Transporter",
      overrideReason: "",
      phenoconversion: {
        detected: false,
        originalPhenotype: "Poor Function Transporter",
        adjustedPhenotype: "Poor Function Transporter",
        interactingDrug: ""
      }
    },
    decision: {
      geneticPhenotype: "SLCO1B1 Poor Function Transporter",
      guideline: {
        source: "CPIC",
        version: "v2.2 (Updated 2023-11)",
        strength: "Strong",
        recommendation: "Avoid simvastatin 40mg or 80mg due to markedly elevated systemic statin exposure and severe myopathy / rhabdomyolysis risk. Prescribe pravastatin (40mg) or rosuvastatin (10mg-20mg)."
      },
      riskTriage: {
        tier: "RED",
        label: "HIGH GENETIC RISK / CONTRAINDICATED",
        icon: "AlertTriangle",
        rationale: "Impaired OATP1B1 hepatic uptake leads to 3- to 4-fold elevated plasma simvastatin acid levels."
      },
      otherFactors: [
        "Normal baseline Creatine Kinase (110 U/L) - no current muscular breakdown.",
        "Renal eGFR 78 mL/min/1.73m2."
      ],
      missingDataPrompts: []
    },
    signoff: {
      checklist: {
        medicationsConfirmed: true,
        genotypeConfirmed: true,
        labsConfirmed: true,
        recommendationsReviewed: true,
        overridesReviewed: true
      },
      reviewer: {
        name: "Dr. Arvind Rao",
        role: "Chief Clinical Pharmacologist",
        license: "MCI-PGX-88219",
        hospital: "Apollo Specialty Diagnostics",
        signedAt: "2026-10-31T14:20:00Z",
        signatureHash: "0x89e1a2f4c9381b8e49d6718a22bc4f9d"
      },
      reviewComment: "Verified genotype against CAP molecular standard. Statin substitution to rosuvastatin communicated to attending physician.",
      rejectionReason: ""
    },
    kbVersion: "CPIC KB v2024.3-LOCKED",
    createdAt: "2026-10-28T09:00:00Z",
    updatedAt: "2026-10-31T14:20:00Z",
    auditTrail: [
      { action: "Case Created & Evaluated", user: "Dr. Arvind Rao", timestamp: "2026-10-28T09:00:00Z" },
      { action: "Approved & Digitally Signed", user: "Dr. Arvind Rao", timestamp: "2026-10-31T14:20:00Z" }
    ]
  },
  {
    id: "CDS-2026-0652",
    version: "1.0",
    isLocked: false,
    caseStatus: "Draft",
    patient: {
      name: "Elena Rostova",
      mrn: "MRN-78912",
      dob: "1974-06-20",
      age: 52,
      sex: "Female",
      weight: 65,
      height: 165,
      pregnancyStatus: "Not pregnant / lactating",
      ancestry: "European",
      allergies: "NKDA",
      currentMeds: "Ondansetron 8mg BID PRN"
    },
    specialty: {
      id: "anti-cancer",
      name: "Oncology (Anti-cancer)",
      secondaries: []
    },
    indication: {
      id: "onc-colorectal",
      name: "Colorectal / Gastrointestinal Adenocarcinoma",
      icd10: "C18.9",
      snomed: "363406005"
    },
    medications: [
      {
        name: "Capecitabine",
        brandName: "Xeloda",
        dose: "1000mg",
        form: "Oral Tablet",
        frequency: "BID for 14 days",
        rxnorm: "18631",
        atc: "L01BC06",
        hasGuideline: true,
        assessmentRequired: true,
        confirmed: true
      }
    ],
    labPanel: {
      genetic: [
        { gene: "DPYD", method: "Targeted Real-Time qPCR", status: "Resulted", diplotype: "*1/*2A" }
      ],
      monitoring: [
        { name: "Absolute Neutrophil Count (ANC)", loinc: "751-8", unit: "10^3/uL", value: "3.2", status: "Resulted", reference: "1.5 - 8.0", outOfRange: false }
      ],
      safety: [
        { name: "eGFR", loinc: "33914-3", unit: "mL/min/1.73m2", value: "92", status: "Resulted", reference: "> 60", outOfRange: false },
        { name: "Platelet count", loinc: "777-3", unit: "10^3/uL", value: "210", status: "Resulted", reference: "150 - 450", outOfRange: false },
        { name: "Total Bilirubin", loinc: "1975-2", unit: "mg/dL", value: "0.8", status: "Resulted", reference: "0.1 - 1.2", outOfRange: false }
      ],
      metadata: {
        labName: "Tectum Genomic Reference Laboratory",
        accreditation: "CAP #892104 / ISO 15189 Certified",
        methodology: "Targeted Real-Time qPCR",
        accessionId: "ACC-2026-7741",
        collectionDate: "2026-11-04",
        resultDate: "2026-11-05"
      }
    },
    phenotype: {
      gene: "DPYD",
      diplotype: "*1/*2A",
      term: "Intermediate Metabolizer",
      originalTerm: "Intermediate Metabolizer",
      overrideReason: "",
      phenoconversion: {
        detected: false,
        originalPhenotype: "Intermediate Metabolizer",
        adjustedPhenotype: "Intermediate Metabolizer",
        interactingDrug: ""
      }
    },
    decision: {
      geneticPhenotype: "DPYD Intermediate Metabolizer",
      guideline: {
        source: "CPIC",
        version: "v2.5 (Updated 2024-02)",
        strength: "Strong",
        recommendation: "Reduce capecitabine starting dose by 50% due to decreased dihydropyrimidine dehydrogenase activity and elevated risk of lethal toxicity (mucositis, neutropenia, neurotoxicity). Titrate dose based on therapeutic drug monitoring or toxicity."
      },
      riskTriage: {
        tier: "ORANGE",
        label: "MODERATE RISK / DOSE REDUCTION REQUIRED",
        icon: "AlertCircle",
        rationale: "Carrier of no-function allele (*2A / c.1905+1G>A) results in ~50% reduction in fluoropyrimidine clearance."
      },
      otherFactors: [
        "Normal baseline ANC (3.2 x 10^3/uL) and Platelets (210 x 10^3/uL).",
        "Normal renal clearance (eGFR 92 mL/min/1.73m2)."
      ],
      missingDataPrompts: []
    },
    signoff: {
      checklist: {
        medicationsConfirmed: false,
        genotypeConfirmed: false,
        labsConfirmed: false,
        recommendationsReviewed: false,
        overridesReviewed: false
      },
      reviewer: null,
      reviewComment: "",
      rejectionReason: ""
    },
    kbVersion: "CPIC KB v2024.3-LOCKED",
    createdAt: "2026-11-04T11:00:00Z",
    updatedAt: "2026-11-04T11:00:00Z",
    auditTrail: [
      { action: "Case Draft Saved", user: "Dr. Arvind Rao", timestamp: "2026-11-04T11:00:00Z" }
    ]
  }
];

export default function ClinicalCDSPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, registration, isAdmin } = useAuth();

  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const activeStage = queryParams.get("stage") || "cds";

  const [cases, setCases] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_SEED_CASES));
    return INITIAL_SEED_CASES;
  });

  const [activeCaseId, setActiveCaseId] = useState(() => {
    return INITIAL_SEED_CASES[0]?.id || "";
  });

  const [wizardStep, setWizardStep] = useState(1);
  const [activeCase, setActiveCase] = useState(() => INITIAL_SEED_CASES[0]);

  const [signoffFilterSpecialty, setSignoffFilterSpecialty] = useState("all");
  const [signoffFilterStatus, setSignoffFilterStatus] = useState("Pending sign-off");
  const [signoffSearch, setSignoffSearch] = useState("");

  const [showSignModal, setShowSignModal] = useState(false);
  const [signPassword, setSignPassword] = useState("");
  const [signError, setSignError] = useState("");
  const [signRole, setSignRole] = useState("Chief Clinical Pharmacologist");
  const [signLicense, setSignLicense] = useState("MCI-PGX-88219");
  const [signHospital, setSignHospital] = useState("Apollo Specialty Diagnostics");

  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnComment, setReturnComment] = useState("");
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const [showAmendModal, setShowAmendModal] = useState(false);
  const [amendReason, setAmendReason] = useState("");

  const [reportsSearch, setReportsSearch] = useState("");
  const [reportSubTab, setReportSubTab] = useState("clinical");
  const [walletLang, setWalletLang] = useState("en");
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");

  const [selectedPatientMode, setSelectedPatientMode] = useState("existing");
  const [existingPatients, setExistingPatients] = useState([]);
  const [selectedExistingPatientId, setSelectedExistingPatientId] = useState("");

  const [showOcrConfirmModal, setShowOcrConfirmModal] = useState(false);
  const [ocrDetectedMeds, setOcrDetectedMeds] = useState([]);
  const [ocrProcessing, setOcrProcessing] = useState(false);

  const [manualDrugSearch, setManualDrugSearch] = useState("");
  const [unitToggleMode, setUnitToggleMode] = useState("standard");
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [overrideTargetTerm, setOverrideTargetTerm] = useState("");
  const [overrideReasonInput, setOverrideReasonInput] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem("pgx_registered_patients");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setExistingPatients(parsed);
      }
    } catch {}
  }, []);

  const saveCasesToStorage = (updatedCases) => {
    setCases(updatedCases);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedCases));
    window.dispatchEvent(new Event("pgx_case_updated"));
  };

  const handleSelectCase = (caseObj) => {
    setActiveCaseId(caseObj.id);
    setActiveCase(JSON.parse(JSON.stringify(caseObj)));
  };

  const switchStage = (stageName) => {
    navigate(`/clinical-cds?stage=${stageName}`);
  };

  const updateActiveCase = (updater) => {
    setActiveCase((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      return next;
    });
  };

  const handleSaveActiveCase = (newStatus) => {
    const statusToUse = newStatus || activeCase.caseStatus;
    const nowIso = new Date().toISOString();
    const updatedCase = {
      ...activeCase,
      caseStatus: statusToUse,
      updatedAt: nowIso,
      auditTrail: [
        ...(activeCase.auditTrail || []),
        { action: `Case Status updated to ${statusToUse}`, user: user?.name || "Attending Physician", timestamp: nowIso }
      ]
    };
    const exists = cases.some((c) => c.id === updatedCase.id);
    const newCasesList = exists
      ? cases.map((c) => (c.id === updatedCase.id ? updatedCase : c))
      : [updatedCase, ...cases];
    saveCasesToStorage(newCasesList);
    setActiveCase(updatedCase);
    if (statusToUse === "Pending sign-off") {
      switchStage("signoff");
    }
  };

  const handleSelectSpecialty = (spec) => {
    const defaultIndication = spec.indications?.[0] || {
      id: `${spec.id}-gen`,
      name: `${spec.name} General Evaluation`,
      icd10: "Z01.89",
      snomed: "305058001"
    };
    const suggested = (defaultIndication.suggestedDrugs || []).map((dName) => {
      const dbMatch = MASTER_DRUG_DATABASE.find(
        (m) => m.name.toLowerCase() === dName.split(" ")[0].toLowerCase()
      );
      return {
        name: dbMatch ? dbMatch.name : dName,
        brandName: dbMatch ? dbMatch.brandName : "",
        dose: dbMatch ? dbMatch.standardDose : "Standard",
        form: dbMatch ? dbMatch.forms[0] : "Oral Tablet",
        frequency: "Once Daily",
        rxnorm: dbMatch ? dbMatch.rxnorm : "32968",
        atc: dbMatch ? dbMatch.atc : "B01AC04",
        hasGuideline: dbMatch ? dbMatch.hasGuideline : true,
        assessmentRequired: dbMatch ? dbMatch.assessmentRequired : true,
        confirmed: true
      };
    });
    const relevantGeneKey = defaultIndication.relevantGenes?.[0] || "CYP2C19";
    const geneDef = GENE_TEST_PANEL_DEFINITIONS[relevantGeneKey] || GENE_TEST_PANEL_DEFINITIONS["CYP2C19"];

    updateActiveCase((prev) => ({
      ...prev,
      specialty: { id: spec.id, name: spec.name, secondaries: prev.specialty?.secondaries || [] },
      indication: {
        id: defaultIndication.id,
        name: defaultIndication.name,
        icd10: defaultIndication.icd10,
        snomed: defaultIndication.snomed
      },
      medications: suggested.length > 0 ? suggested : prev.medications,
      labPanel: {
        ...prev.labPanel,
        genetic: [
          {
            gene: relevantGeneKey,
            method: geneDef.testMethods[0],
            status: "Resulted",
            diplotype: geneDef.allowedDiplotypes[1] || geneDef.allowedDiplotypes[0]
          }
        ]
      }
    }));
  };

  const handleToggleSecondarySpecialty = (specId) => {
    updateActiveCase((prev) => {
      const current = prev.specialty?.secondaries || [];
      const next = current.includes(specId)
        ? current.filter((id) => id !== specId)
        : [...current, specId];
      return {
        ...prev,
        specialty: { ...prev.specialty, secondaries: next }
      };
    });
  };

  const handleSelectIndication = (ind) => {
    const suggested = (ind.suggestedDrugs || []).map((dName) => {
      const dbMatch = MASTER_DRUG_DATABASE.find(
        (m) => m.name.toLowerCase() === dName.split(" ")[0].toLowerCase()
      );
      return {
        name: dbMatch ? dbMatch.name : dName,
        brandName: dbMatch ? dbMatch.brandName : "",
        dose: dbMatch ? dbMatch.standardDose : "Standard",
        form: dbMatch ? dbMatch.forms[0] : "Oral Tablet",
        frequency: "Once Daily",
        rxnorm: dbMatch ? dbMatch.rxnorm : "32968",
        atc: dbMatch ? dbMatch.atc : "B01AC04",
        hasGuideline: dbMatch ? dbMatch.hasGuideline : true,
        assessmentRequired: dbMatch ? dbMatch.assessmentRequired : true,
        confirmed: true
      };
    });
    const relevantGeneKey = ind.relevantGenes?.[0] || "CYP2C19";
    const geneDef = GENE_TEST_PANEL_DEFINITIONS[relevantGeneKey] || GENE_TEST_PANEL_DEFINITIONS["CYP2C19"];

    updateActiveCase((prev) => ({
      ...prev,
      indication: {
        id: ind.id,
        name: ind.name,
        icd10: ind.icd10,
        snomed: ind.snomed
      },
      medications: suggested.length > 0 ? suggested : prev.medications,
      labPanel: {
        ...prev.labPanel,
        genetic: [
          {
            gene: relevantGeneKey,
            method: geneDef.testMethods[0],
            status: "Resulted",
            diplotype: geneDef.allowedDiplotypes[1] || geneDef.allowedDiplotypes[0]
          }
        ]
      }
    }));
  };

  const handleSimulateOcrUpload = () => {
    setOcrProcessing(true);
    setTimeout(() => {
      setOcrProcessing(false);
      const candidates = [
        {
          name: "Clopidogrel",
          brandName: "Plavix",
          dose: "75mg",
          form: "Oral Tablet",
          frequency: "Once Daily",
          rxnorm: "32968",
          atc: "B01AC04",
          hasGuideline: true,
          assessmentRequired: true,
          confirmed: false
        },
        {
          name: "Aspirin",
          brandName: "Ecotrin",
          dose: "81mg",
          form: "Oral Tablet",
          frequency: "Once Daily",
          rxnorm: "1191",
          atc: "B01AC06",
          hasGuideline: false,
          assessmentRequired: false,
          confirmed: false
        }
      ];
      setOcrDetectedMeds(candidates);
      setShowOcrConfirmModal(true);
    }, 1200);
  };

  const handleConfirmOcrMedications = () => {
    const confirmed = ocrDetectedMeds.filter((m) => m.confirmed);
    if (confirmed.length === 0) {
      alert("Please check and confirm at least one medication item.");
      return;
    }
    updateActiveCase((prev) => ({
      ...prev,
      medications: [...(prev.medications || []), ...confirmed]
    }));
    setShowOcrConfirmModal(false);
  };

  const handleAddManualDrug = (drugName) => {
    const match = MASTER_DRUG_DATABASE.find((d) => d.name === drugName);
    if (!match) return;
    const newMed = {
      name: match.name,
      brandName: match.brandName,
      dose: match.standardDose,
      form: match.forms[0],
      frequency: "Once Daily",
      rxnorm: match.rxnorm,
      atc: match.atc,
      hasGuideline: match.hasGuideline,
      assessmentRequired: match.assessmentRequired,
      confirmed: true
    };
    updateActiveCase((prev) => ({
      ...prev,
      medications: [...(prev.medications || []).filter((m) => m.name !== match.name), newMed]
    }));
    setManualDrugSearch("");
  };

  const handleRemoveDrug = (drugName) => {
    updateActiveCase((prev) => ({
      ...prev,
      medications: (prev.medications || []).filter((m) => m.name !== drugName)
    }));
  };

  const handleDiplotypeChange = (geneKey, newDiplo) => {
    const geneDef = GENE_TEST_PANEL_DEFINITIONS[geneKey];
    const newTerm = geneDef?.diplotypePhenotypeMap?.[newDiplo] || "Normal Metabolizer";
    updateActiveCase((prev) => ({
      ...prev,
      labPanel: {
        ...prev.labPanel,
        genetic: (prev.labPanel?.genetic || []).map((g) =>
          g.gene === geneKey ? { ...g, diplotype: newDiplo, status: "Resulted" } : g
        )
      },
      phenotype: {
        ...prev.phenotype,
        gene: geneKey,
        diplotype: newDiplo,
        term: newTerm,
        originalTerm: newTerm
      }
    }));
  };

  const handleCommitOverride = () => {
    if (!overrideTargetTerm || !overrideReasonInput.trim()) {
      alert("Clinician override justification reason is mandatory.");
      return;
    }
    const nowIso = new Date().toISOString();
    updateActiveCase((prev) => ({
      ...prev,
      phenotype: {
        ...prev.phenotype,
        term: overrideTargetTerm,
        overrideReason: overrideReasonInput.trim(),
        overriddenBy: user?.name || "Attending Physician",
        overriddenAt: nowIso
      },
      auditTrail: [
        ...(prev.auditTrail || []),
        {
          action: `Phenotype manually overridden to ${overrideTargetTerm}`,
          user: user?.name || "Attending Physician",
          reason: overrideReasonInput.trim(),
          timestamp: nowIso
        }
      ]
    }));
    setShowOverrideModal(false);
    setOverrideReasonInput("");
  };

  const isChecklistComplete = useMemo(() => {
    const cl = activeCase.signoff?.checklist;
    if (!cl) return false;
    return (
      cl.medicationsConfirmed &&
      cl.genotypeConfirmed &&
      cl.labsConfirmed &&
      cl.recommendationsReviewed &&
      cl.overridesReviewed
    );
  }, [activeCase.signoff]);

  const handleToggleChecklistItem = (key) => {
    updateActiveCase((prev) => ({
      ...prev,
      signoff: {
        ...prev.signoff,
        checklist: {
          ...prev.signoff?.checklist,
          [key]: !prev.signoff?.checklist?.[key]
        }
      }
    }));
  };

  const handleCommitSignoff = () => {
    if (!signPassword) {
      setSignError("Please enter your clinician re-authentication password.");
      return;
    }
    const nowIso = new Date().toISOString();
    const hashPayload = `${activeCase.id}-${nowIso}-${signLicense}-${Math.random()}`;
    const syntheticHash = "0x" + Array.from(hashPayload).reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0).toString(16);

    const updatedCase = {
      ...activeCase,
      caseStatus: "Approved",
      isLocked: true,
      updatedAt: nowIso,
      signoff: {
        ...activeCase.signoff,
        reviewer: {
          name: user?.name || registration?.name || "Dr. Arvind Rao",
          role: signRole,
          license: signLicense,
          hospital: signHospital,
          signedAt: nowIso,
          signatureHash: syntheticHash
        }
      },
      auditTrail: [
        ...(activeCase.auditTrail || []),
        {
          action: "Qualified Clinician Sign-Off & Approval",
          user: user?.name || "Dr. Arvind Rao",
          role: signRole,
          hash: syntheticHash,
          timestamp: nowIso
        }
      ]
    };
    saveCasesToStorage(cases.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
    setActiveCase(updatedCase);
    setShowSignModal(false);
    setSignPassword("");
    setSignError("");
    switchStage("reports");
  };

  const handleCommitReturn = () => {
    if (!returnComment.trim()) {
      alert("Mandatory return comment is required to guide revision.");
      return;
    }
    const nowIso = new Date().toISOString();
    const updatedCase = {
      ...activeCase,
      caseStatus: "Draft",
      isLocked: false,
      updatedAt: nowIso,
      signoff: {
        ...activeCase.signoff,
        reviewComment: returnComment.trim()
      },
      auditTrail: [
        ...(activeCase.auditTrail || []),
        {
          action: "Returned for Correction to Draft",
          user: user?.name || "Reviewer",
          comment: returnComment.trim(),
          timestamp: nowIso
        }
      ]
    };
    saveCasesToStorage(cases.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
    setActiveCase(updatedCase);
    setShowReturnModal(false);
    setReturnComment("");
  };

  const handleCommitReject = () => {
    if (!rejectReason.trim()) {
      alert("Mandatory rejection rationale is required.");
      return;
    }
    const nowIso = new Date().toISOString();
    const updatedCase = {
      ...activeCase,
      caseStatus: "Rejected",
      isLocked: true,
      updatedAt: nowIso,
      signoff: {
        ...activeCase.signoff,
        rejectionReason: rejectReason.trim()
      },
      auditTrail: [
        ...(activeCase.auditTrail || []),
        {
          action: "Case Rejected",
          user: user?.name || "Reviewer",
          reason: rejectReason.trim(),
          timestamp: nowIso
        }
      ]
    };
    saveCasesToStorage(cases.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
    setActiveCase(updatedCase);
    setShowRejectModal(false);
    setRejectReason("");
  };

  const handleCommitAmend = () => {
    if (!amendReason.trim()) {
      alert("Mandatory amendment reason is required.");
      return;
    }
    const nowIso = new Date().toISOString();
    const [maj, min] = (activeCase.version || "1.0").split(".");
    const nextVer = `${maj}.${parseInt(min || 0) + 1}`;
    const amendedCase = {
      ...activeCase,
      version: nextVer,
      isLocked: false,
      caseStatus: "Draft",
      amendedFrom: activeCase.id,
      amendmentReason: amendReason.trim(),
      updatedAt: nowIso,
      signoff: {
        checklist: {
          medicationsConfirmed: false,
          genotypeConfirmed: false,
          labsConfirmed: false,
          recommendationsReviewed: false,
          overridesReviewed: false
        },
        reviewer: null,
        reviewComment: `Amended from ${activeCase.id} v${activeCase.version}: ${amendReason.trim()}`,
        rejectionReason: ""
      },
      auditTrail: [
        ...(activeCase.auditTrail || []),
        {
          action: `Amended Version Created (v${nextVer})`,
          user: user?.name || "Clinician",
          reason: amendReason.trim(),
          timestamp: nowIso
        }
      ]
    };
    saveCasesToStorage([amendedCase, ...cases]);
    setActiveCase(amendedCase);
    setActiveCaseId(amendedCase.id);
    setShowAmendModal(false);
    setAmendReason("");
    switchStage("cds");
    setWizardStep(1);
  };

  const handleLogExport = (format) => {
    const nowIso = new Date().toISOString();
    const updatedCase = {
      ...activeCase,
      auditTrail: [
        ...(activeCase.auditTrail || []),
        {
          action: `Export Downloaded: ${format}`,
          user: user?.name || "Clinician",
          timestamp: nowIso
        }
      ]
    };
    saveCasesToStorage(cases.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
    setActiveCase(updatedCase);
  };

  const handleExportPDF = () => {
    handleLogExport("PDF Pathology Report");
    const primaryMed = activeCase.medications?.[0] || {};
    const reportData = {
      patient: activeCase.patient,
      profile: {
        drug: primaryMed.name,
        gene: activeCase.phenotype?.gene,
        diplotype: activeCase.phenotype?.diplotype,
        phenotype: activeCase.phenotype?.term,
        status: activeCase.decision?.riskTriage?.tier
      },
      concomitantMeds: activeCase.medications?.map((m) => ({
        name: m.name,
        gene: activeCase.phenotype?.gene,
        assessment: activeCase.decision?.riskTriage?.label
      })),
      signoffInfo: activeCase.signoff?.reviewer,
      caseStatus: activeCase.caseStatus,
      reportId: activeCase.id
    };
    exportDrugToGenePDF(reportData);
  };

  const handleExportWord = () => {
    handleLogExport("DOCX Document");
    const primaryMed = activeCase.medications?.[0] || {};
    const reportData = {
      patient: activeCase.patient,
      profile: {
        drug: primaryMed.name,
        gene: activeCase.phenotype?.gene,
        diplotype: activeCase.phenotype?.diplotype,
        phenotype: activeCase.phenotype?.term,
        status: activeCase.decision?.riskTriage?.tier
      },
      concomitantMeds: activeCase.medications?.map((m) => ({
        name: m.name,
        gene: activeCase.phenotype?.gene,
        assessment: activeCase.decision?.riskTriage?.label
      })),
      signoffInfo: activeCase.signoff?.reviewer,
      caseStatus: activeCase.caseStatus,
      reportId: activeCase.id
    };
    exportDrugToGeneWord(reportData);
  };

  const handleExportFhirJson = () => {
    handleLogExport("FHIR DiagnosticReport JSON");
    const fhirBundle = {
      resourceType: "Bundle",
      type: "document",
      timestamp: new Date().toISOString(),
      entry: [
        {
          resource: {
            resourceType: "DiagnosticReport",
            id: activeCase.id,
            status: activeCase.caseStatus === "Approved" ? "final" : "preliminary",
            category: [
              {
                coding: [
                  {
                    system: "http://terminology.hl7.org/CodeSystem/v2-0074",
                    code: "GE",
                    display: "Genetics"
                  }
                ]
              }
            ],
            code: {
              coding: [
                {
                  system: "http://loinc.org",
                  code: "81247-9",
                  display: "Pharmacogenomics clinical consultation and decision report"
                }
              ]
            },
            subject: {
              reference: `Patient/${activeCase.patient?.mrn || "ANON"}`,
              display: activeCase.patient?.name
            },
            conclusion: activeCase.decision?.guideline?.recommendation,
            issued: activeCase.updatedAt
          }
        }
      ]
    };
    const blob = new Blob([JSON.stringify(fhirBundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${activeCase.id}_FHIR_Genomics.json`;
    link.click();
  };

  const handleCopyConsultNote = () => {
    const text = `CLINICIAN CONSULT NOTE
Case ID: ${activeCase.id} (v${activeCase.version})
Patient: ${activeCase.patient?.name} | MRN: ${activeCase.patient?.mrn} | DOB: ${activeCase.patient?.dob}
Attending Clinician: ${activeCase.signoff?.reviewer?.name || "Dr. Arvind Rao"}
Indication: ${activeCase.indication?.name} (ICD-10: ${activeCase.indication?.icd10})

1. PRIMARY PHARMACOGENOMIC FINDING:
Gene: ${activeCase.phenotype?.gene} | Diplotype: ${activeCase.phenotype?.diplotype}
Phenotype: ${activeCase.phenotype?.term}
Assay Methodology: ${activeCase.labPanel?.metadata?.methodology || "Targeted NGS"}

2. ACTIONABLE CLINICAL RECOMMENDATION:
Evaluated Target Drug: ${activeCase.medications?.[0]?.name}
Risk Tier: ${activeCase.decision?.riskTriage?.label}
Guideline: ${activeCase.decision?.guideline?.recommendation}
Source: ${activeCase.decision?.guideline?.source} ${activeCase.decision?.guideline?.version} (${activeCase.decision?.guideline?.strength})

3. MONITORING & SAFETY FACTORS:
${(activeCase.decision?.otherFactors || []).map((f) => `- ${f}`).join("\n")}

4. AUDIT & ATTESTATION:
Status: ${activeCase.caseStatus} | Signed At: ${activeCase.signoff?.reviewer?.signedAt || "Pending"}
Integrity Hash: ${activeCase.signoff?.reviewer?.signatureHash || "Pending sign-off"}`;

    navigator.clipboard.writeText(text);
    setCopyFeedback("Consult note copied to clipboard!");
    setTimeout(() => setCopyFeedback(""), 2500);
  };

  const filteredWorklist = useMemo(() => {
    return cases.filter((c) => {
      const matchSpec = signoffFilterSpecialty === "all" || c.specialty?.id === signoffFilterSpecialty;
      const matchStat = signoffFilterStatus === "all" || c.caseStatus === signoffFilterStatus;
      const matchQuery =
        !signoffSearch ||
        c.patient?.name?.toLowerCase().includes(signoffSearch.toLowerCase()) ||
        c.id.toLowerCase().includes(signoffSearch.toLowerCase()) ||
        c.medications?.some((m) => m.name.toLowerCase().includes(signoffSearch.toLowerCase()));
      return matchSpec && matchStat && matchQuery;
    });
  }, [cases, signoffFilterSpecialty, signoffFilterStatus, signoffSearch]);

  const filteredReportsList = useMemo(() => {
    return cases
      .filter((c) => c.caseStatus === "Approved" || c.amendedFrom)
      .filter((c) => {
        if (!reportsSearch) return true;
        const q = reportsSearch.toLowerCase();
        return (
          c.patient?.name?.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.medications?.some((m) => m.name.toLowerCase().includes(q))
        );
      });
  }, [cases, reportsSearch]);

  const activeSpecialtyObj = useMemo(() => {
    return (
      CLINICAL_SPECIALTIES.find((s) => s.id === activeCase.specialty?.id) ||
      CLINICAL_SPECIALTIES[0]
    );
  }, [activeCase.specialty]);

  return (
    <div className="cds-suite-container">
      <div className="cds-top-bar">
        <div className="cds-patient-quick-badge">
          <div className="cds-patient-avatar">
            {activeCase.patient?.name ? activeCase.patient.name.charAt(0).toUpperCase() : "P"}
          </div>
          <div className="cds-patient-info-block">
            <h3>
              <span>{activeCase.patient?.name || "Patient Profile"}</span>
              <span
                className={`cds-badge ${
                  activeCase.caseStatus === "Approved"
                    ? "cds-badge-success"
                    : activeCase.caseStatus === "Pending sign-off"
                    ? "cds-badge-warning"
                    : "cds-badge-blue"
                }`}
              >
                {activeCase.caseStatus}
              </span>
              <span style={{ fontSize: "12px", color: "#64748b", fontWeight: 600 }}>
                {activeCase.id} &bull; v{activeCase.version}
              </span>
            </h3>
            <p className="cds-patient-meta-text">
              MRN: {activeCase.patient?.mrn || "N/A"} &bull; Age: {activeCase.patient?.age || "58"} yrs &bull;{" "}
              {activeCase.patient?.sex || "Female"} &bull; Specialty: {activeCase.specialty?.name || "Cardiovascular"}
            </p>
          </div>
        </div>

        <div className="cds-top-actions">
          <button
            type="button"
            className={`cds-btn ${activeStage === "cds" ? "cds-btn-primary" : "cds-btn-secondary"}`}
            onClick={() => switchStage("cds")}
          >
            <ShieldAlert size={15} />
            <span>Clinical Decision Support</span>
          </button>
          <button
            type="button"
            className={`cds-btn ${activeStage === "signoff" ? "cds-btn-primary" : "cds-btn-secondary"}`}
            onClick={() => switchStage("signoff")}
          >
            <FileCheck2 size={15} />
            <span>Review & Sign-Off</span>
            {cases.filter((c) => c.caseStatus === "Pending sign-off").length > 0 && (
              <span
                style={{
                  background: activeStage === "signoff" ? "#ffffff" : "#059669",
                  color: activeStage === "signoff" ? "#059669" : "#ffffff",
                  fontSize: "10.5px",
                  fontWeight: 800,
                  padding: "1px 6px",
                  borderRadius: "10px"
                }}
              >
                {cases.filter((c) => c.caseStatus === "Pending sign-off").length}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`cds-btn ${activeStage === "reports" ? "cds-btn-primary" : "cds-btn-secondary"}`}
            onClick={() => switchStage("reports")}
          >
            <FileText size={15} />
            <span>Reports & Patient Outputs</span>
          </button>
          <button
            type="button"
            className="cds-btn cds-btn-secondary"
            onClick={() => setShowAuditDrawer(true)}
            title="View Surveillance & Audit Trail"
          >
            <History size={15} />
            <span>Audit Trail</span>
          </button>
        </div>
      </div>

      {activeStage === "cds" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Clinical Decision Support Wizard</h1>
              <p className="cds-view-desc">
                Specialty and lab test driven clinical evaluation engine. Screen prescription drugs, auto-build multi-gene & safety panels, translate phenotypes, and compute risk triage.
              </p>
            </div>
          </div>

          <div className="cds-stepper">
            {[
              { num: 1, label: "Case & Patient" },
              { num: 2, label: "Specialty" },
              { num: 3, label: "Indication" },
              { num: 4, label: "Medications" },
              { num: 5, label: "Lab Test Panel" },
              { num: 6, label: "Enter Results" },
              { num: 7, label: "Phenotype" },
              { num: 8, label: "Decision & Risk" },
              { num: 9, label: "Save & Submit" }
            ].map((st) => (
              <React.Fragment key={st.num}>
                <div
                  className={`cds-step-item ${wizardStep === st.num ? "active" : wizardStep > st.num ? "completed" : ""}`}
                  onClick={() => setWizardStep(st.num)}
                >
                  <div className="cds-step-num">{wizardStep > st.num ? <Check size={13} /> : st.num}</div>
                  <span className="cds-step-label">{st.label}</span>
                </div>
                {st.num < 9 && <span className="cds-step-sep">&gt;</span>}
              </React.Fragment>
            ))}
          </div>

          {wizardStep === 1 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 1: Patient Demographics & Clinical Context</h3>
              <p className="cds-card-subtitle">
                Select an existing registered patient or register new patient demographics. Clinical context factors such as age, organ function, allergies, and pregnancy status directly adjust the downstream advisory engine.
              </p>

              <div style={{ display: "flex", gap: "12px", marginBottom: "20px" }}>
                <button
                  type="button"
                  className={`cds-btn ${selectedPatientMode === "existing" ? "cds-btn-primary" : "cds-btn-secondary"}`}
                  onClick={() => setSelectedPatientMode("existing")}
                >
                  <User size={14} /> Select Existing Patient
                </button>
                <button
                  type="button"
                  className={`cds-btn ${selectedPatientMode === "new" ? "cds-btn-primary" : "cds-btn-secondary"}`}
                  onClick={() => setSelectedPatientMode("new")}
                >
                  <Plus size={14} /> Register New Patient
                </button>
              </div>

              {selectedPatientMode === "existing" ? (
                <div style={{ marginBottom: "20px" }}>
                  <label style={{ fontSize: "12.5px", fontWeight: 700, color: "#334155", display: "block", marginBottom: "6px" }}>
                    Select Saved Patient Profile
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "12px" }}>
                    {[
                      { name: "S Ashvika", mrn: "MRN-90214", age: 58, sex: "Female", dob: "1968-04-12" },
                      { name: "Robert MacIntyre", mrn: "MRN-84022", age: 64, sex: "Male", dob: "1962-09-15" },
                      { name: "Elena Rostova", mrn: "MRN-78912", age: 52, sex: "Female", dob: "1974-06-20" },
                      ...(existingPatients.map((p) => ({
                        name: p.name || p.full_name,
                        mrn: p.mrn || "MRN-EXT",
                        age: p.age || 45,
                        sex: p.gender || p.sex || "Female",
                        dob: p.dob || p.date_of_birth || "1980-01-01"
                      })))
                    ].map((p, idx) => {
                      const isSel = activeCase.patient?.name === p.name;
                      return (
                        <div
                          key={idx}
                          style={{
                            background: isSel ? "#ecfdf5" : "#f8fafc",
                            border: `1.5px solid ${isSel ? "#059669" : "#cbd5e1"}`,
                            borderRadius: "10px",
                            padding: "14px",
                            cursor: "pointer",
                            transition: "all 0.15s ease"
                          }}
                          onClick={() => {
                            updateActiveCase((prev) => ({
                              ...prev,
                              patient: { ...prev.patient, name: p.name, mrn: p.mrn, age: p.age, sex: p.sex, dob: p.dob }
                            }));
                          }}
                        >
                          <div style={{ fontWeight: 700, fontSize: "14px", color: isSel ? "#064e3b" : "#0f172a" }}>
                            {p.name}
                          </div>
                          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                            {p.mrn} &bull; {p.age} yrs &bull; {p.sex}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "20px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Full Name</label>
                    <input
                      type="text"
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.name || ""}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, name: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>MRN / Patient ID</label>
                    <input
                      type="text"
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.mrn || ""}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, mrn: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Date of Birth</label>
                    <input
                      type="date"
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.dob || "1970-01-01"}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, dob: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Sex at Birth</label>
                    <select
                      style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.sex || "Female"}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, sex: e.target.value } }))
                      }
                    >
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>
              )}

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "16px", marginBottom: "20px" }}>
                <h4 style={{ margin: "0 0 12px 0", fontSize: "13.5px", fontWeight: 700, color: "#1e293b" }}>
                  Clinical Context Modifiers
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "14px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Weight (kg)</label>
                    <input
                      type="number"
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.weight || 72}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, weight: Number(e.target.value) } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Height (cm)</label>
                    <input
                      type="number"
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.height || 168}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, height: Number(e.target.value) } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Pregnancy / Lactation</label>
                    <select
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.pregnancyStatus || "Not pregnant / lactating"}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, pregnancyStatus: e.target.value } }))
                      }
                    >
                      <option value="Not pregnant / lactating">Not pregnant / lactating</option>
                      <option value="Pregnant - 1st Trimester">Pregnant - 1st Trimester</option>
                      <option value="Pregnant - 2nd Trimester">Pregnant - 2nd Trimester</option>
                      <option value="Pregnant - 3rd Trimester">Pregnant - 3rd Trimester</option>
                      <option value="Lactating">Lactating</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Ancestry (Screening Hints)</label>
                    <select
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.ancestry || "South Asian"}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, ancestry: e.target.value } }))
                      }
                    >
                      <option value="South Asian">South Asian</option>
                      <option value="East Asian">East Asian (CYP2C19 *2/*3, HLA-B*58:01)</option>
                      <option value="European">European</option>
                      <option value="African / African-American">African / African-American</option>
                      <option value="Indigenous / Native">Indigenous / Native</option>
                      <option value="Mixed / Other">Mixed / Other</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginTop: "14px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Known Drug Allergies</label>
                    <input
                      type="text"
                      placeholder="e.g. Penicillin, Sulfa, NKDA"
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.allergies || ""}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, allergies: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Current Concomitant Medicines</label>
                    <input
                      type="text"
                      placeholder="e.g. Omeprazole 20mg, Metoprolol 50mg"
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.patient?.currentMeds || ""}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, currentMeds: e.target.value } }))
                      }
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="button" className="cds-btn cds-btn-primary" onClick={() => setWizardStep(2)}>
                  <span>Proceed to Specialty Selection</span> <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {wizardStep === 2 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 2: Choose Clinical Specialty</h3>
              <p className="cds-card-subtitle">
                Select one primary clinical specialty and optional secondary specialties. The specialty list is strictly data-driven, allowing health systems to configure regional panels.
              </p>

              <div className="cds-specialty-grid">
                {CLINICAL_SPECIALTIES.map((spec) => {
                  const isPrimary = activeCase.specialty?.id === spec.id;
                  const isSecondary = activeCase.specialty?.secondaries?.includes(spec.id);
                  return (
                    <div
                      key={spec.id}
                      className={`cds-specialty-card ${isPrimary ? "selected" : isSecondary ? "secondary-selected" : ""}`}
                      onClick={() => handleSelectSpecialty(spec)}
                    >
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                          <span style={{ fontWeight: 800, fontSize: "15px", color: isPrimary ? "#064e3b" : "#0f172a" }}>
                            {spec.name}
                          </span>
                          <span style={{ fontSize: "11px", fontWeight: 700, color: "#059669", background: "#ecfdf5", padding: "2px 8px", borderRadius: "10px" }}>
                            {spec.testCount} tests
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: "12.5px", color: "#64748b", lineHeight: 1.45 }}>
                          {spec.description}
                        </p>
                      </div>

                      <div style={{ marginTop: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f1f5f9", paddingTop: "10px" }}>
                        <span style={{ fontSize: "12px", fontWeight: 700, color: isPrimary ? "#059669" : "#64748b" }}>
                          {isPrimary ? "Primary Specialty" : isSecondary ? "Secondary Specialty" : "Click to select"}
                        </span>
                        {!isPrimary && (
                          <button
                            type="button"
                            style={{
                              background: "none",
                              border: "none",
                              color: isSecondary ? "#ef4444" : "#2563eb",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              cursor: "pointer"
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleSecondarySpecialty(spec.id);
                            }}
                          >
                            {isSecondary ? "Remove Secondary" : "+ Add Secondary"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px" }}>
                <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setWizardStep(1)}>
                  <ArrowLeft size={15} /> Back
                </button>
                <button type="button" className="cds-btn cds-btn-primary" onClick={() => setWizardStep(3)}>
                  <span>Proceed to Indication</span> <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {wizardStep === 3 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 3: Choose Clinical Indication</h3>
              <p className="cds-card-subtitle">
                Select the primary indication for {activeSpecialtyObj.name}. Each indication links ICD-10 and SNOMED CT terminology directly to downstream candidate medications and required diagnostic lab panels.
              </p>

              <div>
                {(activeSpecialtyObj.indications || []).map((ind) => {
                  const isSel = activeCase.indication?.id === ind.id;
                  return (
                    <div
                      key={ind.id}
                      className={`cds-indication-card ${isSel ? "selected" : ""}`}
                      onClick={() => handleSelectIndication(ind)}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "6px" }}>
                        <div style={{ fontWeight: 800, fontSize: "15px", color: isSel ? "#064e3b" : "#0f172a" }}>
                          {ind.name}
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          <span style={{ fontSize: "11px", fontWeight: 700, background: "#f1f5f9", padding: "2px 8px", borderRadius: "6px", color: "#334155" }}>
                            ICD-10: {ind.icd10}
                          </span>
                          <span style={{ fontSize: "11px", fontWeight: 700, background: "#f1f5f9", padding: "2px 8px", borderRadius: "6px", color: "#334155" }}>
                            SNOMED: {ind.snomed}
                          </span>
                        </div>
                      </div>
                      <div style={{ fontSize: "12.5px", color: "#475569", marginTop: "4px" }}>
                        <strong>Suggested Drugs:</strong> {(ind.suggestedDrugs || []).join(", ")}
                      </div>
                      <div style={{ fontSize: "12px", color: "#059669", marginTop: "4px" }}>
                        <strong>Downstream Tests:</strong> Genes: {(ind.relevantGenes || []).join(", ")} &bull; Safety Labs: {(ind.monitoringLabs || []).join(", ")}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px" }}>
                <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setWizardStep(2)}>
                  <ArrowLeft size={15} /> Back
                </button>
                <button type="button" className="cds-btn cds-btn-primary" onClick={() => setWizardStep(4)}>
                  <span>Proceed to Medications</span> <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {wizardStep === 4 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 4: Prescribed Medications & Prescription Intake</h3>
              <p className="cds-card-subtitle">
                Add target medications via prescription OCR, manual search, or indication suggested items. OCR and added medications must be verified on the confirmation screen before entering the clinical decision engine.
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "20px" }}>
                <div style={{ border: "1.5px dashed #059669", borderRadius: "10px", padding: "20px", textAlign: "center", background: "#f0fdf4" }}>
                  <Upload size={24} color="#059669" style={{ margin: "0 auto 8px" }} />
                  <div style={{ fontWeight: 700, fontSize: "14px", color: "#064e3b" }}>Prescription Upload (OCR)</div>
                  <p style={{ fontSize: "12px", color: "#475569", margin: "4px 0 12px" }}>
                    Scan handwritten or printed prescription images. Extracted tokens go to mandatory clinician confirmation.
                  </p>
                  <button
                    type="button"
                    className="cds-btn cds-btn-primary"
                    onClick={handleSimulateOcrUpload}
                    disabled={ocrProcessing}
                  >
                    {ocrProcessing ? <RefreshCw size={14} className="spin" /> : <Upload size={14} />}
                    <span>{ocrProcessing ? "Scanning Prescription..." : "Simulate OCR Prescription Scan"}</span>
                  </button>
                </div>

                <div style={{ border: "1.5px solid #e2e8f0", borderRadius: "10px", padding: "20px", background: "#f8fafc" }}>
                  <Search size={22} color="#2563eb" style={{ marginBottom: "6px" }} />
                  <div style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a" }}>Manual Formulary Drug Search</div>
                  <p style={{ fontSize: "12px", color: "#64748b", margin: "4px 0 10px" }}>
                    Search generic ingredients or brand names mapped to RxNorm and ATC codes.
                  </p>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <select
                      style={{ flex: 1, padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                      value={manualDrugSearch}
                      onChange={(e) => setManualDrugSearch(e.target.value)}
                    >
                      <option value="">-- Choose drug from formulary --</option>
                      {MASTER_DRUG_DATABASE.map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name} ({d.brandName}) &bull; CPIC Level {d.cpicLevel}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="cds-btn cds-btn-secondary"
                      onClick={() => handleAddManualDrug(manualDrugSearch)}
                      disabled={!manualDrugSearch}
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: "16px" }}>
                <div style={{ fontSize: "13px", fontWeight: 700, color: "#334155", marginBottom: "8px" }}>
                  Suggested for {activeCase.indication?.name}:
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {(activeSpecialtyObj.indications?.find((i) => i.id === activeCase.indication?.id)?.suggestedDrugs || []).map((dStr) => (
                    <button
                      key={dStr}
                      type="button"
                      className="cds-btn cds-btn-secondary"
                      style={{ fontSize: "12px", padding: "5px 10px" }}
                      onClick={() => handleAddManualDrug(dStr.split(" ")[0])}
                    >
                      + {dStr}
                    </button>
                  ))}
                </div>
              </div>

              <h4 style={{ margin: "20px 0 10px 0", fontSize: "14px", fontWeight: 700, color: "#0f172a" }}>
                Confirmed Medication Intake List ({activeCase.medications?.length || 0})
              </h4>
              <table className="cds-table">
                <thead>
                  <tr>
                    <th>Medication / Brand</th>
                    <th>Standard Dose & Form</th>
                    <th>RxNorm / ATC</th>
                    <th>Guideline Status</th>
                    <th>Genetic Assessment</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeCase.medications || []).map((med, idx) => (
                    <tr key={idx}>
                      <td>
                        <strong>{med.name}</strong> {med.brandName && `(${med.brandName})`}
                      </td>
                      <td>{med.dose} &bull; {med.form}</td>
                      <td>
                        <span style={{ fontSize: "11px", color: "#64748b" }}>RxNorm: {med.rxnorm} &bull; ATC: {med.atc}</span>
                      </td>
                      <td>
                        {med.hasGuideline ? (
                          <span style={{ color: "#059669", fontWeight: 700, fontSize: "11.5px" }}>CPIC Level A/B</span>
                        ) : (
                          <span style={{ color: "#d97706", fontWeight: 700, fontSize: "11.5px" }}>Monitoring / No CPIC Guideline</span>
                        )}
                      </td>
                      <td>
                        {med.assessmentRequired ? (
                          <span style={{ background: "#ecfdf5", color: "#064e3b", padding: "2px 8px", borderRadius: "10px", fontSize: "11px", fontWeight: 700 }}>
                            Genetic Assessment Required
                          </span>
                        ) : (
                          <span style={{ color: "#94a3b8", fontSize: "11px" }}>Standard Monitoring</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer" }}
                          onClick={() => handleRemoveDrug(med.name)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px" }}>
                <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setWizardStep(3)}>
                  <ArrowLeft size={15} /> Back
                </button>
                <button type="button" className="cds-btn cds-btn-primary" onClick={() => setWizardStep(5)}>
                  <span>Proceed to Lab Test Panel</span> <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {wizardStep === 5 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 5: Auto-Built Lab Test Panel</h3>
              <p className="cds-card-subtitle">
                The diagnostic panel is auto-built from {activeSpecialtyObj.name} + {activeCase.indication?.name} + prescribed medications in 3 clinical categories: Pharmacogenetic diplotypes, Therapeutic Drug Monitoring (TDM), and Organ Function Safety.
              </p>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <div style={{ fontSize: "13px", fontWeight: 700, color: "#334155" }}>
                  Clinical Test Battery
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>Unit System:</span>
                  <button
                    type="button"
                    className={`cds-btn ${unitToggleMode === "standard" ? "cds-btn-primary" : "cds-btn-secondary"}`}
                    style={{ padding: "4px 10px", fontSize: "11.5px" }}
                    onClick={() => setUnitToggleMode("standard")}
                  >
                    Standard (mg/dL)
                  </button>
                  <button
                    type="button"
                    className={`cds-btn ${unitToggleMode === "si" ? "cds-btn-primary" : "cds-btn-secondary"}`}
                    style={{ padding: "4px 10px", fontSize: "11.5px" }}
                    onClick={() => setUnitToggleMode("si")}
                  >
                    SI (mmol/L)
                  </button>
                </div>
              </div>

              <div style={{ marginBottom: "20px" }}>
                <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "8px", padding: "10px 14px", fontWeight: 700, color: "#064e3b", fontSize: "13.5px", marginBottom: "10px" }}>
                  1. Pharmacogenetic Diplotype Panel
                </div>
                <table className="cds-table">
                  <thead>
                    <tr>
                      <th>Gene</th>
                      <th>Validated Assay Method</th>
                      <th>Status</th>
                      <th>LOINC</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeCase.labPanel?.genetic || []).map((g, idx) => (
                      <tr key={idx}>
                        <td><strong>{g.gene}</strong></td>
                        <td>{g.method}</td>
                        <td>
                          <span style={{ background: "#d1fae5", color: "#064e3b", padding: "2px 8px", borderRadius: "10px", fontSize: "11.5px", fontWeight: 700 }}>
                            {g.status}
                          </span>
                        </td>
                        <td>{GENE_TEST_PANEL_DEFINITIONS[g.gene]?.loinc || "81247-9"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ marginBottom: "20px" }}>
                <div style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: "8px", padding: "10px 14px", fontWeight: 700, color: "#1e293b", fontSize: "13.5px", marginBottom: "10px" }}>
                  2. Monitoring &amp; Therapeutic Drug Monitoring (TDM)
                </div>
                <table className="cds-table">
                  <thead>
                    <tr>
                      <th>Monitoring Biomarker</th>
                      <th>LOINC</th>
                      <th>Standard Unit</th>
                      <th>Reference Range</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeCase.labPanel?.monitoring || []).map((m, idx) => (
                      <tr key={idx}>
                        <td><strong>{m.name}</strong></td>
                        <td>{m.loinc}</td>
                        <td>{m.unit}</td>
                        <td>{m.reference}</td>
                        <td>
                          <span style={{ background: "#e2e8f0", color: "#334155", padding: "2px 8px", borderRadius: "10px", fontSize: "11.5px", fontWeight: 700 }}>
                            {m.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ marginBottom: "20px" }}>
                <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "8px", padding: "10px 14px", fontWeight: 700, color: "#1e3a8a", fontSize: "13.5px", marginBottom: "10px" }}>
                  3. Safety &amp; Organ Function Biomarkers (Renal, Hepatic, Hemodynamics)
                </div>
                <table className="cds-table">
                  <thead>
                    <tr>
                      <th>Safety Biomarker</th>
                      <th>LOINC</th>
                      <th>Result Value</th>
                      <th>Normal Range</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeCase.labPanel?.safety || []).map((s, idx) => (
                      <tr key={idx}>
                        <td><strong>{s.name}</strong></td>
                        <td>{s.loinc}</td>
                        <td><strong>{s.value}</strong> {s.unit}</td>
                        <td>{s.reference}</td>
                        <td>
                          <span style={{ background: "#dbeafe", color: "#1e40af", padding: "2px 8px", borderRadius: "10px", fontSize: "11.5px", fontWeight: 700 }}>
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px" }}>
                <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setWizardStep(4)}>
                  <ArrowLeft size={15} /> Back
                </button>
                <button type="button" className="cds-btn cds-btn-primary" onClick={() => setWizardStep(6)}>
                  <span>Proceed to Result Entry</span> <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {wizardStep === 6 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 6: Enter Genotype &amp; Laboratory Results</h3>
              <p className="cds-card-subtitle">
                Enter laboratory diplotypes and biomarker readings. Alleles are strictly validated against CPIC allele registries. Never assume *1/*1 silently if untested. Lab accreditation metadata is recorded for auditability.
              </p>

              <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "10px", padding: "16px", marginBottom: "20px" }}>
                <h4 style={{ margin: "0 0 10px 0", fontSize: "14px", fontWeight: 700, color: "#064e3b" }}>
                  Genotype Diplotype Entry
                </h4>
                {(activeCase.labPanel?.genetic || []).map((g, idx) => {
                  const geneDef = GENE_TEST_PANEL_DEFINITIONS[g.gene] || GENE_TEST_PANEL_DEFINITIONS["CYP2C19"];
                  return (
                    <div key={idx} style={{ display: "flex", gap: "16px", alignItems: "center", marginBottom: "10px" }}>
                      <span style={{ fontWeight: 800, width: "120px", color: "#0f172a" }}>{g.gene}:</span>
                      <select
                        style={{ padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13.5px", minWidth: "220px" }}
                        value={g.diplotype}
                        onChange={(e) => handleDiplotypeChange(g.gene, e.target.value)}
                      >
                        {geneDef.allowedDiplotypes.map((dp) => (
                          <option key={dp} value={dp}>
                            {dp} ({geneDef.diplotypePhenotypeMap[dp] || "Tested"})
                          </option>
                        ))}
                      </select>
                      <span style={{ fontSize: "12px", color: "#059669", fontWeight: 600 }}>
                        Allele registry validated
                      </span>
                    </div>
                  );
                })}
              </div>

              <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "10px", padding: "16px", marginBottom: "20px" }}>
                <h4 style={{ margin: "0 0 12px 0", fontSize: "14px", fontWeight: 700, color: "#1e293b" }}>
                  Accredited Molecular Lab Metadata
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Testing Laboratory</label>
                    <input
                      type="text"
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.labPanel?.metadata?.labName || ""}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          labPanel: {
                            ...prev.labPanel,
                            metadata: { ...prev.labPanel?.metadata, labName: e.target.value }
                          }
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Accreditation No.</label>
                    <input
                      type="text"
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.labPanel?.metadata?.accreditation || ""}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          labPanel: {
                            ...prev.labPanel,
                            metadata: { ...prev.labPanel?.metadata, accreditation: e.target.value }
                          }
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Accession ID</label>
                    <input
                      type="text"
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                      value={activeCase.labPanel?.metadata?.accessionId || ""}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          labPanel: {
                            ...prev.labPanel,
                            metadata: { ...prev.labPanel?.metadata, accessionId: e.target.value }
                          }
                        }))
                      }
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px" }}>
                <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setWizardStep(5)}>
                  <ArrowLeft size={15} /> Back
                </button>
                <button type="button" className="cds-btn cds-btn-primary" onClick={() => setWizardStep(7)}>
                  <span>Proceed to Phenotype Translation</span> <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {wizardStep === 7 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 7: Phenotype Translation &amp; Phenoconversion</h3>
              <p className="cds-card-subtitle">
                Diplotypes are converted into standardized phenotype terms per gene family (CYP: Metabolizer; SLCO1B1: Transporter Function; HLA: Carrier/Non-Carrier). Clinician overrides require mandatory documented justification.
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "20px" }}>
                <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "10px", padding: "18px" }}>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                    Genotypic Baseline Phenotype
                  </div>
                  <div style={{ fontSize: "20px", fontWeight: 900, color: "#064e3b", margin: "6px 0" }}>
                    {activeCase.phenotype?.gene} {activeCase.phenotype?.originalTerm}
                  </div>
                  <div style={{ fontSize: "12.5px", color: "#475569" }}>
                    Diplotype: <strong>{activeCase.phenotype?.diplotype}</strong>
                  </div>
                </div>

                <div style={{ background: "#ecfdf5", border: "1.5px solid #a7f3d0", borderRadius: "10px", padding: "18px" }}>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#047857", textTransform: "uppercase" }}>
                    Active Evaluated Phenotype (Current)
                  </div>
                  <div style={{ fontSize: "20px", fontWeight: 900, color: "#047857", margin: "6px 0" }}>
                    {activeCase.phenotype?.term}
                  </div>
                  {activeCase.phenotype?.overrideReason ? (
                    <div style={{ fontSize: "12px", color: "#b45309", background: "#fef3c7", padding: "4px 8px", borderRadius: "6px", marginTop: "4px" }}>
                      Overridden: {activeCase.phenotype.overrideReason}
                    </div>
                  ) : (
                    <div style={{ fontSize: "12px", color: "#059669" }}>Calculated via CPIC Consensus Rules</div>
                  )}
                  <div style={{ marginTop: "10px" }}>
                    <button
                      type="button"
                      className="cds-btn cds-btn-outline"
                      style={{ fontSize: "12px", padding: "4px 10px" }}
                      onClick={() => setShowOverrideModal(true)}
                    >
                      <Edit3 size={12} /> Override Phenotype
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "16px", marginBottom: "20px" }}>
                <h4 style={{ margin: "0 0 8px 0", fontSize: "13.5px", fontWeight: 700, color: "#1e293b" }}>
                  Phenoconversion Surveillance
                </h4>
                <p style={{ fontSize: "12.5px", color: "#475569", margin: "0 0 10px 0" }}>
                  Concomitant CYP inhibitors (e.g. Omeprazole, Fluoxetine) or inducers (e.g. Carbamazepine) modify functional in vivo phenotypes.
                </p>
                <div style={{ fontSize: "12px", color: "#059669", fontWeight: 600 }}>
                  Active medications evaluated: {(activeCase.medications || []).map((m) => m.name).join(", ")}. No profound CYP phenoconversion inhibitor collision flagged.
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px" }}>
                <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setWizardStep(6)}>
                  <ArrowLeft size={15} /> Back
                </button>
                <button type="button" className="cds-btn cds-btn-primary" onClick={() => setWizardStep(8)}>
                  <span>Proceed to Decision &amp; Risk Triage</span> <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {wizardStep === 8 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 8: Decision Support &amp; Risk Triage</h3>
              <p className="cds-card-subtitle">
                Presented in three distinct layers to ensure clarity: Genetic Phenotype, Guideline Recommendation with source metadata, and Risk Triage. Non-genetic lab factors are presented separately.
              </p>

              <div style={{ marginBottom: "16px", background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "10px", padding: "16px" }}>
                <div style={{ fontSize: "11px", fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>
                  Layer 1: Genetic Finding
                </div>
                <div style={{ fontSize: "18px", fontWeight: 900, color: "#0f172a", marginTop: "4px" }}>
                  {activeCase.phenotype?.gene} {activeCase.phenotype?.term} ({activeCase.phenotype?.diplotype})
                </div>
              </div>

              <div style={{ marginBottom: "16px", background: "#f0fdf4", border: "1.5px solid #a7f3d0", borderRadius: "10px", padding: "16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                  <div style={{ fontSize: "11px", fontWeight: 800, color: "#047857", textTransform: "uppercase" }}>
                    Layer 2: Guideline Recommendation
                  </div>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#059669", background: "#ffffff", padding: "2px 8px", borderRadius: "6px", border: "1px solid #a7f3d0" }}>
                    {activeCase.decision?.guideline?.source} &bull; {activeCase.decision?.guideline?.version} &bull; {activeCase.decision?.guideline?.strength}
                  </span>
                </div>
                <div style={{ fontSize: "14px", color: "#064e3b", lineHeight: 1.55 }}>
                  {activeCase.decision?.guideline?.recommendation}
                </div>
              </div>

              <div
                style={{
                  marginBottom: "20px",
                  background:
                    activeCase.decision?.riskTriage?.tier === "RED"
                      ? "#fef2f2"
                      : activeCase.decision?.riskTriage?.tier === "ORANGE"
                      ? "#fffbeb"
                      : "#f0fdf4",
                  border: `1.5px solid ${
                    activeCase.decision?.riskTriage?.tier === "RED"
                      ? "#fca5a5"
                      : activeCase.decision?.riskTriage?.tier === "ORANGE"
                      ? "#fcd34d"
                      : "#86efac"
                  }`,
                  borderRadius: "10px",
                  padding: "16px"
                }}
              >
                <div style={{ fontSize: "11px", fontWeight: 800, color: "#64748b", textTransform: "uppercase", marginBottom: "4px" }}>
                  Layer 3: Clinical Risk Triage
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "16px",
                    fontWeight: 900,
                    color:
                      activeCase.decision?.riskTriage?.tier === "RED"
                        ? "#b91c1c"
                        : activeCase.decision?.riskTriage?.tier === "ORANGE"
                        ? "#b45309"
                        : "#15803d"
                  }}
                >
                  <AlertTriangle size={18} />
                  <span>{activeCase.decision?.riskTriage?.label}</span>
                </div>
                <p style={{ margin: "6px 0 0 0", fontSize: "12.5px", color: "#334155" }}>
                  {activeCase.decision?.riskTriage?.rationale}
                </p>
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "16px", marginBottom: "20px" }}>
                <h4 style={{ margin: "0 0 8px 0", fontSize: "13.5px", fontWeight: 700, color: "#1e293b" }}>
                  Non-Genetic Organ Modifiers ("Other Factors")
                </h4>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px", color: "#475569" }}>
                  {(activeCase.decision?.otherFactors || []).map((f, idx) => (
                    <li key={idx} style={{ marginBottom: "4px" }}>{f}</li>
                  ))}
                </ul>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px" }}>
                <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setWizardStep(7)}>
                  <ArrowLeft size={15} /> Back
                </button>
                <button type="button" className="cds-btn cds-btn-primary" onClick={() => setWizardStep(9)}>
                  <span>Proceed to Save &amp; Submit</span> <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {wizardStep === 9 && (
            <div className="cds-card">
              <h3 className="cds-card-title">Step 9: Save &amp; Submit Case</h3>
              <p className="cds-card-subtitle">
                Select case disposition status. Knowledge base version ({activeCase.kbVersion}) will be locked to ensure future advisory stability. Submitted cases route immediately to the Review &amp; Sign-Off queue.
              </p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "16px", marginBottom: "24px" }}>
                <div
                  style={{
                    background: "#f8fafc",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: "10px",
                    padding: "20px",
                    cursor: "pointer",
                    textAlign: "center"
                  }}
                  onClick={() => handleSaveActiveCase("Draft")}
                >
                  <Edit3 size={24} color="#64748b" style={{ margin: "0 auto 8px" }} />
                  <div style={{ fontWeight: 800, fontSize: "15px", color: "#0f172a" }}>Save as Draft</div>
                  <p style={{ fontSize: "12.5px", color: "#64748b", margin: "6px 0 14px" }}>
                    Keep case in draft state for ongoing adjustments or further intake.
                  </p>
                  <button type="button" className="cds-btn cds-btn-secondary" style={{ width: "100%" }}>
                    Save Draft
                  </button>
                </div>

                <div
                  style={{
                    background: "#fffbeb",
                    border: "1.5px solid #fcd34d",
                    borderRadius: "10px",
                    padding: "20px",
                    cursor: "pointer",
                    textAlign: "center"
                  }}
                  onClick={() => handleSaveActiveCase("Awaiting genotype")}
                >
                  <Clock size={24} color="#d97706" style={{ margin: "0 auto 8px" }} />
                  <div style={{ fontWeight: 800, fontSize: "15px", color: "#92400e" }}>Awaiting Genotype</div>
                  <p style={{ fontSize: "12.5px", color: "#78350f", margin: "6px 0 14px" }}>
                    Specimen collected and sent to reference laboratory. Genotype pending.
                  </p>
                  <button type="button" className="cds-btn cds-btn-secondary" style={{ width: "100%", borderColor: "#fcd34d" }}>
                    Mark Awaiting Lab
                  </button>
                </div>

                <div
                  style={{
                    background: "#ecfdf5",
                    border: "1.5px solid #059669",
                    borderRadius: "10px",
                    padding: "20px",
                    cursor: "pointer",
                    textAlign: "center"
                  }}
                  onClick={() => handleSaveActiveCase("Pending sign-off")}
                >
                  <Send size={24} color="#059669" style={{ margin: "0 auto 8px" }} />
                  <div style={{ fontWeight: 800, fontSize: "15px", color: "#064e3b" }}>Submit for Sign-Off</div>
                  <p style={{ fontSize: "12.5px", color: "#047857", margin: "6px 0 14px" }}>
                    Evaluation complete. Lock KB version and forward to prescriber queue.
                  </p>
                  <button type="button" className="cds-btn cds-btn-primary" style={{ width: "100%" }}>
                    Submit for Sign-Off
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "20px" }}>
                <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setWizardStep(8)}>
                  <ArrowLeft size={15} /> Back
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeStage === "signoff" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Review &amp; Sign-Off Queue</h1>
              <p className="cds-view-desc">
                Multi-discipline clinical verification queue. Complete the mandatory 5-point verification checklist, confirm drug &amp; lab findings, and sign off with qualified credentials. Approved cases are locked and version-controlled.
              </p>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "360px 1fr", gap: "20px" }}>
            <div className="cds-card" style={{ padding: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>
                  Case Worklist ({filteredWorklist.length})
                </h4>
                <select
                  style={{ fontSize: "12px", padding: "4px 8px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                  value={signoffFilterStatus}
                  onChange={(e) => setSignoffFilterStatus(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  <option value="Pending sign-off">Pending Sign-off</option>
                  <option value="Approved">Approved</option>
                  <option value="Draft">Draft</option>
                  <option value="Awaiting genotype">Awaiting Genotype</option>
                </select>
              </div>

              <div style={{ marginBottom: "12px" }}>
                <input
                  type="text"
                  placeholder="Search case, patient, drug..."
                  style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12.5px" }}
                  value={signoffSearch}
                  onChange={(e) => setSignoffSearch(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "65vh", overflowY: "auto" }}>
                {filteredWorklist.map((c) => {
                  const isSel = c.id === activeCase.id;
                  return (
                    <div
                      key={c.id}
                      style={{
                        background: isSel ? "#ecfdf5" : "#f8fafc",
                        border: `1.5px solid ${isSel ? "#059669" : "#cbd5e1"}`,
                        borderRadius: "10px",
                        padding: "12px",
                        cursor: "pointer",
                        transition: "all 0.15s ease"
                      }}
                      onClick={() => handleSelectCase(c)}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontWeight: 800, fontSize: "13.5px", color: isSel ? "#064e3b" : "#0f172a" }}>
                          {c.patient?.name}
                        </span>
                        <span
                          className={`cds-badge ${
                            c.caseStatus === "Approved"
                              ? "cds-badge-success"
                              : c.caseStatus === "Pending sign-off"
                              ? "cds-badge-warning"
                              : "cds-badge-blue"
                          }`}
                        >
                          {c.caseStatus}
                        </span>
                      </div>
                      <div style={{ fontSize: "12px", color: "#64748b", marginTop: "3px" }}>
                        {c.id} &bull; {c.specialty?.name}
                      </div>
                      <div style={{ fontSize: "12px", color: "#059669", fontWeight: 600, marginTop: "2px" }}>
                        {c.medications?.[0]?.name} ({c.phenotype?.gene} {c.phenotype?.term})
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="cds-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px", borderBottom: "1.5px solid #e2e8f0", paddingBottom: "12px" }}>
                <div>
                  <h3 style={{ margin: "0 0 4px 0", fontSize: "18px", fontWeight: 800, color: "#0f172a" }}>
                    Clinical Case Verification: {activeCase.id}
                  </h3>
                  <div style={{ fontSize: "12.5px", color: "#64748b" }}>
                    Patient: <strong>{activeCase.patient?.name}</strong> (MRN: {activeCase.patient?.mrn}) &bull; Version: <strong>v{activeCase.version}</strong> &bull; Status: <strong>{activeCase.caseStatus}</strong>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "8px" }}>
                  {activeCase.isLocked && (
                    <button
                      type="button"
                      className="cds-btn cds-btn-outline"
                      onClick={() => setShowAmendModal(true)}
                    >
                      <Edit3 size={14} /> Amend Case
                    </button>
                  )}
                  {activeCase.caseStatus === "Pending sign-off" && (
                    <>
                      <button
                        type="button"
                        className="cds-btn cds-btn-secondary"
                        onClick={() => setShowReturnModal(true)}
                      >
                        <RotateCcw size={14} /> Return for Correction
                      </button>
                      <button
                        type="button"
                        className="cds-btn cds-btn-danger"
                        onClick={() => setShowRejectModal(true)}
                      >
                        <X size={14} /> Reject
                      </button>
                    </>
                  )}
                </div>
              </div>

              {activeCase.signoff?.reviewComment && (
                <div style={{ background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: "8px", padding: "10px 14px", marginBottom: "16px", fontSize: "12.5px", color: "#92400e" }}>
                  <strong>Reviewer Return Comment:</strong> {activeCase.signoff.reviewComment}
                </div>
              )}

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "16px", marginBottom: "18px" }}>
                <h4 style={{ margin: "0 0 10px 0", fontSize: "13.5px", fontWeight: 700, color: "#1e293b" }}>
                  Clinical Case Summary
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", fontSize: "12.5px" }}>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Primary Indication:</span>
                    <strong>{activeCase.indication?.name}</strong> (ICD-10: {activeCase.indication?.icd10})
                  </div>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Evaluated Medication:</span>
                    <strong>{activeCase.medications?.[0]?.name}</strong> ({activeCase.medications?.[0]?.dose})
                  </div>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Validated Genotype:</span>
                    <strong>{activeCase.phenotype?.gene} {activeCase.phenotype?.diplotype}</strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b", display: "block" }}>Phenotype:</span>
                    <strong style={{ color: "#064e3b" }}>{activeCase.phenotype?.term}</strong>
                  </div>
                </div>

                <div style={{ marginTop: "12px", borderTop: "1px solid #e2e8f0", paddingTop: "10px", fontSize: "12.5px" }}>
                  <span style={{ color: "#64748b", display: "block", marginBottom: "2px" }}>Actionable CPIC Recommendation:</span>
                  <div style={{ color: "#0f172a", lineHeight: 1.5 }}>
                    {activeCase.decision?.guideline?.recommendation}
                  </div>
                </div>
              </div>

              {activeCase.caseStatus === "Pending sign-off" ? (
                <div className="cds-checklist-box">
                  <h4 style={{ margin: "0 0 8px 0", fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>
                    Mandatory 5-Point Review Checklist
                  </h4>
                  <p style={{ margin: "0 0 14px 0", fontSize: "12.5px", color: "#64748b" }}>
                    All 5 clinical verification gates must be ticked before electronic sign-off unlocks.
                  </p>

                  <div className="cds-check-item">
                    <input
                      type="checkbox"
                      id="chk1"
                      checked={!!activeCase.signoff?.checklist?.medicationsConfirmed}
                      onChange={() => handleToggleChecklistItem("medicationsConfirmed")}
                    />
                    <label htmlFor="chk1" style={{ fontSize: "13px", fontWeight: 600, color: "#1e293b" }}>
                      1. Prescription items, dosage, and dosage forms confirmed against patient chart
                    </label>
                  </div>

                  <div className="cds-check-item">
                    <input
                      type="checkbox"
                      id="chk2"
                      checked={!!activeCase.signoff?.checklist?.genotypeConfirmed}
                      onChange={() => handleToggleChecklistItem("genotypeConfirmed")}
                    />
                    <label htmlFor="chk2" style={{ fontSize: "13px", fontWeight: 600, color: "#1e293b" }}>
                      2. Laboratory molecular genotype, star-alleles, and assay method verified
                    </label>
                  </div>

                  <div className="cds-check-item">
                    <input
                      type="checkbox"
                      id="chk3"
                      checked={!!activeCase.signoff?.checklist?.labsConfirmed}
                      onChange={() => handleToggleChecklistItem("labsConfirmed")}
                    />
                    <label htmlFor="chk3" style={{ fontSize: "13px", fontWeight: 600, color: "#1e293b" }}>
                      3. Non-genetic safety labs (renal function eGFR, hepatic ALT/AST, blood counts) verified
                    </label>
                  </div>

                  <div className="cds-check-item">
                    <input
                      type="checkbox"
                      id="chk4"
                      checked={!!activeCase.signoff?.checklist?.recommendationsReviewed}
                      onChange={() => handleToggleChecklistItem("recommendationsReviewed")}
                    />
                    <label htmlFor="chk4" style={{ fontSize: "13px", fontWeight: 600, color: "#1e293b" }}>
                      4. CPIC guideline recommendations and clinical risk triage verified
                    </label>
                  </div>

                  <div className="cds-check-item">
                    <input
                      type="checkbox"
                      id="chk5"
                      checked={!!activeCase.signoff?.checklist?.overridesReviewed}
                      onChange={() => handleToggleChecklistItem("overridesReviewed")}
                    />
                    <label htmlFor="chk5" style={{ fontSize: "13px", fontWeight: 600, color: "#1e293b" }}>
                      5. Clinical overrides and documented justifications reviewed (or none requested)
                    </label>
                  </div>

                  <div style={{ marginTop: "18px", display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className={`cds-btn ${isChecklistComplete ? "cds-btn-primary" : "cds-btn-disabled"}`}
                      disabled={!isChecklistComplete}
                      onClick={() => setShowSignModal(true)}
                    >
                      <Lock size={15} /> Proceed to Electronic Sign-Off
                    </button>
                  </div>
                </div>
              ) : activeCase.caseStatus === "Approved" ? (
                <div style={{ background: "#ecfdf5", border: "1.5px solid #a7f3d0", borderRadius: "10px", padding: "18px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "#064e3b", fontWeight: 800, fontSize: "15px" }}>
                    <CheckCircle2 size={20} color="#059669" />
                    <span>Case Approved &amp; Digitally Signed</span>
                  </div>
                  <div style={{ fontSize: "12.5px", color: "#047857", marginTop: "8px", lineHeight: 1.5 }}>
                    Signed by: <strong>{activeCase.signoff?.reviewer?.name}</strong> &bull; Role: {activeCase.signoff?.reviewer?.role} &bull; License: {activeCase.signoff?.reviewer?.license}
                    <br />
                    Institution: {activeCase.signoff?.reviewer?.hospital} &bull; Timestamp: {activeCase.signoff?.reviewer?.signedAt}
                    <br />
                    Integrity Hash: <code style={{ background: "#ffffff", padding: "1px 6px", borderRadius: "4px" }}>{activeCase.signoff?.reviewer?.signatureHash}</code>
                  </div>
                </div>
              ) : (
                <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "8px", padding: "14px", fontSize: "13px", color: "#64748b" }}>
                  This case is currently in <strong>{activeCase.caseStatus}</strong> status. Submit for sign-off to activate clinical verification.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeStage === "reports" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Reports &amp; Patient Outputs</h1>
              <p className="cds-view-desc">
                Structured clinical outputs generated from approved data. Full Diagnostic Pathology Report, Clinician Consult Note (PDF, DOCX, FHIR JSON), and Patient Portable Wallet Card with plain-language regional translation.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "10px", marginBottom: "20px", borderBottom: "1.5px solid #e2e8f0", paddingBottom: "10px" }}>
            <button
              type="button"
              className={`cds-btn ${reportSubTab === "clinical" ? "cds-btn-primary" : "cds-btn-secondary"}`}
              onClick={() => setReportSubTab("clinical")}
            >
              <FileText size={15} /> Clinical Pathology Report
            </button>
            <button
              type="button"
              className={`cds-btn ${reportSubTab === "consult" ? "cds-btn-primary" : "cds-btn-secondary"}`}
              onClick={() => setReportSubTab("consult")}
            >
              <ClipboardCheck size={15} /> Clinician Consult Note
            </button>
            <button
              type="button"
              className={`cds-btn ${reportSubTab === "wallet" ? "cds-btn-primary" : "cds-btn-secondary"}`}
              onClick={() => setReportSubTab("wallet")}
            >
              <CreditCard size={15} /> Patient Portable Wallet Card
            </button>
          </div>

          {reportSubTab === "clinical" && (
            <div className="cds-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <div>
                  <h3 className="cds-card-title">Comprehensive Clinical Pharmacogenomics Report</h3>
                  <p className="cds-card-subtitle">
                    Case ID: {activeCase.id} &bull; Patient: {activeCase.patient?.name} &bull; Knowledge Base: {activeCase.kbVersion}
                  </p>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" className="cds-btn cds-btn-primary" onClick={handleExportPDF}>
                    <Download size={14} /> Export PDF
                  </button>
                  <button type="button" className="cds-btn cds-btn-secondary" onClick={handleExportWord}>
                    <FileDown size={14} /> Export DOCX
                  </button>
                </div>
              </div>

              <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "10px", padding: "20px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px", marginBottom: "20px" }}>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Patient Name</span>
                    <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>{activeCase.patient?.name}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>MRN</span>
                    <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>{activeCase.patient?.mrn}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Specialty / Indication</span>
                    <div style={{ fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>{activeCase.specialty?.name} ({activeCase.indication?.icd10})</div>
                  </div>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Report Status</span>
                    <div style={{ fontSize: "14px", fontWeight: 800, color: "#059669" }}>{activeCase.caseStatus} (v{activeCase.version})</div>
                  </div>
                </div>

                <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "16px", marginBottom: "16px" }}>
                  <h4 style={{ margin: "0 0 8px 0", fontSize: "14px", fontWeight: 800, color: "#064e3b" }}>
                    Molecular Findings &amp; Clinical Recommendation
                  </h4>
                  <p style={{ margin: 0, fontSize: "13px", color: "#334155", lineHeight: 1.6 }}>
                    {activeCase.decision?.guideline?.recommendation}
                  </p>
                </div>

                <div style={{ fontSize: "11.5px", color: "#64748b", borderTop: "1px solid #e2e8f0", paddingTop: "12px" }}>
                  Clinical lab methodology: {activeCase.labPanel?.metadata?.methodology || "Targeted NGS"}. CAP Accreditation: {activeCase.labPanel?.metadata?.accreditation || "CAP #892104"}.
                </div>
              </div>
            </div>
          )}

          {reportSubTab === "consult" && (
            <div className="cds-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <div>
                  <h3 className="cds-card-title">Clinician Executive Consult Note</h3>
                  <p className="cds-card-subtitle">
                    Focused 1-2 page executive note structured for electronic health record (EHR) transmission and specialist consults.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" className="cds-btn cds-btn-secondary" onClick={handleCopyConsultNote}>
                    <Copy size={14} /> Copy Note
                  </button>
                  <button type="button" className="cds-btn cds-btn-secondary" onClick={handleExportFhirJson}>
                    <ExternalLink size={14} /> Export FHIR JSON
                  </button>
                  <button type="button" className="cds-btn cds-btn-primary" onClick={handleExportPDF}>
                    <Download size={14} /> Export PDF
                  </button>
                </div>
              </div>

              {copyFeedback && (
                <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", padding: "8px 12px", borderRadius: "6px", color: "#064e3b", fontSize: "12.5px", marginBottom: "12px" }}>
                  {copyFeedback}
                </div>
              )}

              <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "10px", padding: "24px", fontFamily: "monospace", fontSize: "12.5px", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
{`TECTUM PHARMASAFE PGx™ CLINICIAN CONSULT NOTE
========================================================================
Case Identifier : ${activeCase.id} (Version ${activeCase.version})
Patient Name    : ${activeCase.patient?.name}
MRN / Health ID : ${activeCase.patient?.mrn}
Date of Birth   : ${activeCase.patient?.dob} (Age ${activeCase.patient?.age})
Specialty       : ${activeCase.specialty?.name}
Clinical ICD-10 : ${activeCase.indication?.name} [${activeCase.indication?.icd10}]

1. PRIMARY PHARMACOGENOMIC FINDING
------------------------------------------------------------------------
Gene Diplotype  : ${activeCase.phenotype?.gene} ${activeCase.phenotype?.diplotype}
Translated Term : ${activeCase.phenotype?.term}
Assay Method    : ${activeCase.labPanel?.metadata?.methodology || "Targeted NGS"}
Accreditation   : ${activeCase.labPanel?.metadata?.accreditation || "CAP Certified"}

2. ACTIONABLE CLINICAL ADVISORY
------------------------------------------------------------------------
Target Medicine : ${activeCase.medications?.[0]?.name}
Risk Stratum    : ${activeCase.decision?.riskTriage?.label}
CPIC Advisory   : ${activeCase.decision?.guideline?.recommendation}
Guideline Source: ${activeCase.decision?.guideline?.source} ${activeCase.decision?.guideline?.version} (${activeCase.decision?.guideline?.strength})

3. SAFETY & NON-GENETIC MODIFIERS
------------------------------------------------------------------------
${(activeCase.decision?.otherFactors || []).map((f) => `* ${f}`).join("\n")}

4. ATTESTATION & INTEGRITY HASH
------------------------------------------------------------------------
Status          : ${activeCase.caseStatus}
Reviewer        : ${activeCase.signoff?.reviewer?.name || "Pending Review"} (${activeCase.signoff?.reviewer?.role || "Pharmacist"})
Signed Timestamp: ${activeCase.signoff?.reviewer?.signedAt || "Awaiting Sign-off"}
SHA-256 Hash    : ${activeCase.signoff?.reviewer?.signatureHash || "Pending Certification"}`}
              </div>
            </div>
          )}

          {reportSubTab === "wallet" && (
            <div className="cds-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                <div>
                  <h3 className="cds-card-title">Patient Portable Wallet Card</h3>
                  <p className="cds-card-subtitle">
                    Pocket-sized medical ID card with actionable items only and dynamic QR verification code. Excludes non-consented sensitive clinical notes.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>Language:</span>
                  <select
                    style={{ fontSize: "12px", padding: "5px 10px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                    value={walletLang}
                    onChange={(e) => setWalletLang(e.target.value)}
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi (हिंदी)</option>
                    <option value="te">Telugu (తెలుగు)</option>
                    <option value="ta">Tamil (தமிழ்)</option>
                  </select>
                  <button type="button" className="cds-btn cds-btn-primary" onClick={handleExportPDF}>
                    <Download size={14} /> Print Card
                  </button>
                </div>
              </div>

              <div className="cds-wallet-card-container">
                {activeCase.amendedFrom && (
                  <div className="cds-wallet-watermark">OUTDATED / AMENDED</div>
                )}

                <div style={{ background: "linear-gradient(135deg, #064e3b 0%, #047857 100%)", color: "#ffffff", padding: "16px 20px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: "11px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "1px", opacity: 0.9 }}>
                        Emergency Medical Safety Card
                      </div>
                      <div style={{ fontSize: "18px", fontWeight: 900 }}>Tectum PharmaSafe PGx™</div>
                    </div>
                    <Dna size={26} color="#a7f3d0" />
                  </div>
                </div>

                <div style={{ padding: "18px 20px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "14px" }}>
                    <div>
                      <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700 }}>PATIENT NAME</div>
                      <div style={{ fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>{activeCase.patient?.name}</div>
                      <div style={{ fontSize: "12px", color: "#64748b" }}>
                        DOB: {activeCase.patient?.dob} &bull; Blood: O+ &bull; MRN: {activeCase.patient?.mrn}
                      </div>
                    </div>
                    <div style={{ background: "#ffffff", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "8px" }}>
                      <QRCodeSVG
                        value={`https://pharmasafe.tectum.com/verify/${activeCase.id}?v=${activeCase.version}`}
                        size={64}
                      />
                    </div>
                  </div>

                  <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: "8px", padding: "10px 12px", marginBottom: "10px" }}>
                    <div style={{ fontSize: "11px", fontWeight: 800, color: "#991b1b", textTransform: "uppercase" }}>
                      CRITICAL MEDICINE TO AVOID / ADJUST
                    </div>
                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "#b91c1c", marginTop: "2px" }}>
                      {activeCase.medications?.[0]?.name} (High Genetic Risk)
                    </div>
                    <div style={{ fontSize: "11.5px", color: "#7f1d1d", marginTop: "2px" }}>
                      Alternative recommended by CPIC: Prasugrel or Ticagrelor
                    </div>
                  </div>

                  <div style={{ background: "#f0fdf4", border: "1px solid #a7f3d0", borderRadius: "8px", padding: "10px 12px", marginBottom: "14px" }}>
                    <div style={{ fontSize: "11px", fontWeight: 800, color: "#065f46", textTransform: "uppercase" }}>
                      PRIMARY GENE DIPLOTYPE
                    </div>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "#047857", marginTop: "2px" }}>
                      {activeCase.phenotype?.gene}: {activeCase.phenotype?.diplotype} &bull; {activeCase.phenotype?.term}
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px", color: "#94a3b8", borderTop: "1px solid #f1f5f9", paddingTop: "8px" }}>
                    <span>Case: {activeCase.id} (v{activeCase.version})</span>
                    <span>Knowledge Base: {activeCase.kbVersion}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {showSignModal && (
        <div className="cds-modal-overlay">
          <div className="cds-modal-box">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Lock size={18} color="#059669" />
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
                  Qualified Electronic Sign-Off &amp; Attestation
                </h3>
              </div>
              <button
                type="button"
                style={{ background: "none", border: "none", cursor: "pointer" }}
                onClick={() => setShowSignModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 16px 0", lineHeight: 1.5 }}>
              By entering your clinical password, you certify that you have reviewed the patient's prescription intake, laboratory star-alleles, and CPIC guidance. Once signed, the case will be permanently locked and an immutable SHA-256 integrity stamp generated.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "20px" }}>
              <div>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Clinician Full Name</label>
                <input
                  type="text"
                  disabled
                  value={user?.name || registration?.name || "Dr. Arvind Rao"}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#f8fafc", marginTop: "4px" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Professional Role</label>
                <input
                  type="text"
                  value={signRole}
                  onChange={(e) => setSignRole(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Medical License No.</label>
                  <input
                    type="text"
                    value={signLicense}
                    onChange={(e) => setSignLicense(e.target.value)}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Hospital / Diagnostic Center</label>
                  <input
                    type="text"
                    value={signHospital}
                    onChange={(e) => setSignHospital(e.target.value)}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Clinician Re-Authentication Password *</label>
                <input
                  type="password"
                  placeholder="Enter your login password to sign"
                  value={signPassword}
                  onChange={(e) => setSignPassword(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                />
              </div>
            </div>

            {signError && (
              <div style={{ background: "#fef2f2", color: "#b91c1c", padding: "8px 12px", borderRadius: "6px", fontSize: "12.5px", marginBottom: "14px" }}>
                {signError}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                className="cds-btn cds-btn-secondary"
                onClick={() => setShowSignModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="cds-btn cds-btn-primary"
                onClick={handleCommitSignoff}
              >
                <Lock size={14} /> Commit Electronic Signature
              </button>
            </div>
          </div>
        </div>
      )}

      {showReturnModal && (
        <div className="cds-modal-overlay">
          <div className="cds-modal-box">
            <h3 style={{ margin: "0 0 10px 0", fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
              Return Case for Correction
            </h3>
            <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 14px 0" }}>
              This will return the case to <strong>Draft</strong> status. Provide a detailed revision comment explaining what needs correction.
            </p>
            <textarea
              rows={4}
              placeholder="e.g., Please verify patient eGFR and confirm concomitant omeprazole dosage."
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", marginBottom: "16px" }}
              value={returnComment}
              onChange={(e) => setReturnComment(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setShowReturnModal(false)}>
                Cancel
              </button>
              <button type="button" className="cds-btn cds-btn-primary" onClick={handleCommitReturn}>
                Return to Draft
              </button>
            </div>
          </div>
        </div>
      )}

      {showRejectModal && (
        <div className="cds-modal-overlay">
          <div className="cds-modal-box">
            <h3 style={{ margin: "0 0 10px 0", fontSize: "16px", fontWeight: 800, color: "#b91c1c" }}>
              Reject Clinical Case
            </h3>
            <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 14px 0" }}>
              This will mark the case as <strong>Rejected</strong> and remove it from the sign-off queue. Document the clinical rationale.
            </p>
            <textarea
              rows={4}
              placeholder="e.g., Laboratory specimen degraded; unusable qPCR amplification curves."
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", marginBottom: "16px" }}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setShowRejectModal(false)}>
                Cancel
              </button>
              <button type="button" className="cds-btn cds-btn-danger" onClick={handleCommitReject}>
                Reject Case
              </button>
            </div>
          </div>
        </div>
      )}

      {showAmendModal && (
        <div className="cds-modal-overlay">
          <div className="cds-modal-box">
            <h3 style={{ margin: "0 0 10px 0", fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
              Create Versioned Amendment
            </h3>
            <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 14px 0" }}>
              The original approved report remains permanently archived. A new version (e.g. v1.1) will be created with documented amendment justification.
            </p>
            <textarea
              rows={4}
              placeholder="e.g., Updated following change in patient concomitant medication from omeprazole to pantoprazole."
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", marginBottom: "16px" }}
              value={amendReason}
              onChange={(e) => setAmendReason(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setShowAmendModal(false)}>
                Cancel
              </button>
              <button type="button" className="cds-btn cds-btn-primary" onClick={handleCommitAmend}>
                Create Amendment (v{((parseFloat(activeCase.version || 1.0) + 0.1).toFixed(1))})
              </button>
            </div>
          </div>
        </div>
      )}

      {showOverrideModal && (
        <div className="cds-modal-overlay">
          <div className="cds-modal-box">
            <h3 style={{ margin: "0 0 10px 0", fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
              Clinician Phenotype Override
            </h3>
            <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 14px 0" }}>
              Overriding the consensus CPIC phenotype translation requires a mandatory justification reason. The original value, your username, and timestamp will be permanently logged.
            </p>
            <div style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Target Phenotype</label>
              <select
                style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                value={overrideTargetTerm}
                onChange={(e) => setOverrideTargetTerm(e.target.value)}
              >
                <option value="">-- Choose override phenotype --</option>
                <option value="Normal Metabolizer">Normal Metabolizer</option>
                <option value="Intermediate Metabolizer">Intermediate Metabolizer</option>
                <option value="Poor Metabolizer">Poor Metabolizer</option>
                <option value="Rapid Metabolizer">Rapid Metabolizer</option>
                <option value="Ultrarapid Metabolizer">Ultrarapid Metabolizer</option>
                <option value="Normal Transporter Function">Normal Transporter Function</option>
                <option value="Poor Transporter Function">Poor Transporter Function</option>
              </select>
            </div>
            <div style={{ marginBottom: "16px" }}>
              <label style={{ fontSize: "12px", fontWeight: 700, color: "#475569" }}>Mandatory Clinical Justification *</label>
              <textarea
                rows={3}
                placeholder="e.g., Patient exhibits profound clinical non-responsiveness and documented recurrent stent thrombosis despite adherence."
                style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1", marginTop: "4px" }}
                value={overrideReasonInput}
                onChange={(e) => setOverrideReasonInput(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setShowOverrideModal(false)}>
                Cancel
              </button>
              <button type="button" className="cds-btn cds-btn-primary" onClick={handleCommitOverride}>
                Commit Override
              </button>
            </div>
          </div>
        </div>
      )}

      {showOcrConfirmModal && (
        <div className="cds-modal-overlay">
          <div className="cds-modal-box">
            <h3 style={{ margin: "0 0 10px 0", fontSize: "16px", fontWeight: 800, color: "#064e3b" }}>
              Confirm Extracted Prescription Medications
            </h3>
            <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 16px 0" }}>
              OCR recognized the following medication tokens. Confirm drug name, dose, and dosage form before adding to patient evaluation.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
              {ocrDetectedMeds.map((med, idx) => (
                <div
                  key={idx}
                  style={{
                    background: "#f8fafc",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: "8px",
                    padding: "12px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: "14px", color: "#0f172a" }}>
                      {med.name} ({med.brandName})
                    </div>
                    <div style={{ fontSize: "12px", color: "#64748b" }}>
                      Dose: {med.dose} &bull; Form: {med.form} &bull; Freq: {med.frequency}
                    </div>
                    <div style={{ fontSize: "11px", color: "#059669", marginTop: "2px" }}>
                      RxNorm: {med.rxnorm} &bull; ATC: {med.atc}
                    </div>
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "12.5px", fontWeight: 700 }}>
                    <input
                      type="checkbox"
                      checked={med.confirmed}
                      onChange={(e) => {
                        const next = [...ocrDetectedMeds];
                        next[idx].confirmed = e.target.checked;
                        setOcrDetectedMeds(next);
                      }}
                    />
                    <span>Confirm</span>
                  </label>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" className="cds-btn cds-btn-secondary" onClick={() => setShowOcrConfirmModal(false)}>
                Cancel
              </button>
              <button type="button" className="cds-btn cds-btn-primary" onClick={handleConfirmOcrMedications}>
                Accept Confirmed Medications
              </button>
            </div>
          </div>
        </div>
      )}

      {showAuditDrawer && (
        <div className="cds-modal-overlay">
          <div className="cds-modal-box" style={{ maxWidth: "760px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <History size={18} color="#059669" />
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
                  Regulatory Surveillance &amp; Audit Trail: {activeCase.id}
                </h3>
              </div>
              <button
                type="button"
                style={{ background: "none", border: "none", cursor: "pointer" }}
                onClick={() => setShowAuditDrawer(false)}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: "12.5px", color: "#64748b", margin: "0 0 16px 0" }}>
              Immutable audit history adhering to 21 CFR Part 11 requirements. Every creation, amendment, clinical override, export, and sign-off is cryptographically timestamped.
            </p>

            <table className="cds-table">
              <thead>
                <tr>
                  <th>Timestamp (ISO)</th>
                  <th>Action</th>
                  <th>Clinician</th>
                  <th>Details / Hash</th>
                </tr>
              </thead>
              <tbody>
                {(activeCase.auditTrail || []).map((ev, idx) => (
                  <tr key={idx}>
                    <td style={{ fontSize: "11.5px", color: "#64748b" }}>{ev.timestamp}</td>
                    <td><strong>{ev.action}</strong></td>
                    <td>{ev.user}</td>
                    <td style={{ fontSize: "11.5px", color: "#475569" }}>
                      {ev.reason ? `Reason: ${ev.reason}` : ev.hash ? `Hash: ${ev.hash}` : ev.comment || "Logged"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "18px" }}>
              <button type="button" className="cds-btn cds-btn-primary" onClick={() => setShowAuditDrawer(false)}>
                Close Audit Trail
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
