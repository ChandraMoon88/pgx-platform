import React, { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Save,
  AlertCircle,
  AlertTriangle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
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
  FileText,
  Filter,
  History,
  Info,
  Layers,
  Lock,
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

const STORAGE_KEY = "pgx_cds_cases_v2";

const CDS_PAGES = [
  { id: "patient", label: "Patient Profile", icon: User },
  { id: "specialty", label: "Specialty & Indication", icon: Stethoscope },
  { id: "medications", label: "Medication Intake", icon: Pill },
  { id: "labs", label: "Diagnostic Labs", icon: Dna },
  { id: "phenotype", label: "Phenotype Translation", icon: Microscope },
  { id: "advisory", label: "Clinical Advisory", icon: ShieldAlert },
  { id: "signoff", label: "Review & Sign-Off", icon: FileCheck2 },
  { id: "reports", label: "Reports & Outputs", icon: FileText }
];

const INITIAL_SEED_CASES = [
  {
    id: "CDS-2026-0811",
    version: "1.0",
    isLocked: true,
    caseStatus: "Approved",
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
        signedAt: "2026-11-03T10:45:00Z",
        signatureHash: "0x4b7c891f2e903a11b7d52a8819ef376c"
      },
      reviewComment: "Verified CYP2C19 *2/*2 loss-of-function diplotype against CAP molecular standards. Antiplatelet switch from clopidogrel to ticagrelor 90mg BID approved.",
      rejectionReason: ""
    },
    kbVersion: "CPIC KB v2024.3-LOCKED",
    createdAt: "2026-11-03T10:00:00Z",
    updatedAt: "2026-11-03T10:45:00Z",
    auditTrail: [
      { action: "Case Created & Evaluated", user: "Dr. Arvind Rao", timestamp: "2026-11-03T10:00:00Z" },
      { action: "Checklist Verified", user: "Dr. Arvind Rao", timestamp: "2026-11-03T10:30:00Z" },
      { action: "Approved & Digitally Signed", user: "Dr. Arvind Rao", timestamp: "2026-11-03T10:45:00Z" }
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

  const getInitialPage = () => {
    const p = queryParams.get("page");
    if (p && CDS_PAGES.some((pg) => pg.id === p)) return p;
    const s = queryParams.get("stage");
    if (s === "census" || s === "worklist" || s === "signoff") return "signoff";
    if (s === "reports") return "reports";
    return "patient";
  };

  const [activePage, setActivePage] = useState(getInitialPage);

  useEffect(() => {
    const p = getInitialPage();
    setActivePage(p);
  }, [location.search]);

  const switchPage = (pageId) => {
    setActivePage(pageId);
    navigate(`/clinical-cds?page=${pageId}`);
  };
  const [cases, setCases] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("pgx_cds_cases_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const upgraded = parsed.map((c) => {
            if (c.id === "CDS-2026-0811" && c.caseStatus === "Pending sign-off") {
              return INITIAL_SEED_CASES[0];
            }
            return c;
          });
          localStorage.setItem(STORAGE_KEY, JSON.stringify(upgraded));
          return upgraded;
        }
      }
    } catch {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_SEED_CASES));
    return INITIAL_SEED_CASES;
  });

  const [activeCaseId, setActiveCaseId] = useState(() => {
    return INITIAL_SEED_CASES[0]?.id || "";
  });

  const [activeCase, setActiveCase] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("pgx_cds_cases_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const first = parsed[0];
          if (first.id === "CDS-2026-0811" && first.caseStatus === "Pending sign-off") {
            return INITIAL_SEED_CASES[0];
          }
          return first;
        }
      }
    } catch {}
    return INITIAL_SEED_CASES[0];
  });

  const [signoffFilterSpecialty, setSignoffFilterSpecialty] = useState("all");
  const [signoffFilterStatus, setSignoffFilterStatus] = useState("all");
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

  const [existingPatients, setExistingPatients] = useState([]);
  const [showOcrConfirmModal, setShowOcrConfirmModal] = useState(false);
  const [ocrDetectedMeds, setOcrDetectedMeds] = useState([]);
  const [ocrProcessing, setOcrProcessing] = useState(false);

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

  const handleCreateNewCase = () => {
    const newId = `CDS-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const baseCase = JSON.parse(JSON.stringify(INITIAL_SEED_CASES[0]));
    const freshCase = {
      ...baseCase,
      id: newId,
      version: "1.0",
      caseStatus: "Draft",
      isLocked: false,
      patient: {
        name: "",
        mrn: `MRN-${Math.floor(10000 + Math.random() * 90000)}`,
        dob: "1985-01-01",
        age: 40,
        sex: "Female",
        weight: 65,
        height: 165,
        pregnancyStatus: "Not pregnant / lactating",
        ancestry: "South Asian",
        allergies: "None reported",
        currentMeds: ""
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      auditTrail: [
        { action: `New Case initialized (${newId})`, user: user?.name || "Attending Physician", timestamp: new Date().toISOString() }
      ]
    };
    const updated = [freshCase, ...cases];
    saveCasesToStorage(updated);
    setActiveCaseId(newId);
    setActiveCase(freshCase);
    switchPage("patient");
  };

  const renderPageFooter = (pageId) => {
    const idx = CDS_PAGES.findIndex((p) => p.id === pageId);
    const prev = idx > 0 ? CDS_PAGES[idx - 1] : null;
    const next = idx < CDS_PAGES.length - 1 ? CDS_PAGES[idx + 1] : null;

    return (
      <div className="cds-page-footer-nav">
        <div>
          {prev ? (
            <button
              type="button"
              className="cds-btn cds-btn-secondary"
              onClick={() => switchPage(prev.id)}
            >
              <ArrowLeft size={15} />
              <span>Back: {prev.label}</span>
            </button>
          ) : (
            <div />
          )}
        </div>
        <div className="cds-page-footer-right">
          <button
            type="button"
            className="cds-btn cds-btn-secondary"
            onClick={() => handleSaveActiveCase("Draft")}
          >
            <Save size={15} />
            <span>Save Draft</span>
          </button>
          {pageId === "advisory" && (
            <button
              type="button"
              className="cds-btn cds-btn-primary"
              onClick={() => {
                handleSaveActiveCase("Pending sign-off");
                switchPage("signoff");
              }}
            >
              <Send size={15} />
              <span>Submit &amp; Proceed to Sign-Off</span>
              <ArrowRight size={15} />
            </button>
          )}
          {pageId === "reports" && (
            <button
              type="button"
              className="cds-btn cds-btn-primary"
              onClick={handleCreateNewCase}
            >
              <Plus size={15} />
              <span>New Evaluation Case</span>
            </button>
          )}
          {pageId !== "advisory" && pageId !== "reports" && next && (
            <button
              type="button"
              className="cds-btn cds-btn-primary"
              onClick={() => switchPage(next.id)}
            >
              <span>Continue to {next.label}</span>
              <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
    );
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
      switchPage("signoff");
    }
  };

  const handleSelectSpecialtyById = (specId) => {
    const spec = CLINICAL_SPECIALTIES.find((s) => s.id === specId) || CLINICAL_SPECIALTIES[0];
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

  const handleSelectIndicationById = (indId) => {
    const spec = CLINICAL_SPECIALTIES.find((s) => s.id === activeCase.specialty?.id) || CLINICAL_SPECIALTIES[0];
    const ind = spec.indications?.find((i) => i.id === indId);
    if (!ind) return;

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

  const handleSelectTargetDrugByName = (drugName) => {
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
      medications: [newMed, ...(prev.medications || []).filter((m) => m.name !== match.name)]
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
    }, 1000);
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

  const handleRemoveDrug = (drugName) => {
    updateActiveCase((prev) => ({
      ...prev,
      medications: (prev.medications || []).filter((m) => m.name !== drugName)
    }));
  };

  const handleDiplotypeChange = (geneKey, newDiplo) => {
    const geneDef = GENE_TEST_PANEL_DEFINITIONS[geneKey];
    const newTerm = geneDef?.phenotypeMap?.[newDiplo] || geneDef?.diplotypePhenotypeMap?.[newDiplo] || "Normal Metabolizer";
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
    switchPage("reports");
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
    switchPage("patient");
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

  const activeSpecialtyObj = useMemo(() => {
    return (
      CLINICAL_SPECIALTIES.find((s) => s.id === activeCase.specialty?.id) ||
      CLINICAL_SPECIALTIES[0]
    );
  }, [activeCase.specialty]);

  const allAvailablePatients = useMemo(() => {
    const defaultList = [
      { name: "S Ashvika", mrn: "MRN-90214", age: 58, sex: "Female", dob: "1968-04-12" },
      { name: "Robert MacIntyre", mrn: "MRN-84022", age: 64, sex: "Male", dob: "1962-09-15" },
      { name: "Elena Rostova", mrn: "MRN-78912", age: 52, sex: "Female", dob: "1974-06-20" }
    ];
    const registeredMapped = existingPatients.map((p) => ({
      name: p.name || p.full_name,
      mrn: p.mrn || "MRN-EXT",
      age: p.age || 45,
      sex: p.gender || p.sex || "Female",
      dob: p.dob || p.date_of_birth || "1980-01-01"
    }));
    return [...defaultList, ...registeredMapped];
  }, [existingPatients]);

  if (!activeCase) {
    return (
      <div className="cds-suite-container">
        <div style={{ padding: "40px", textAlign: "center" }}>
          <h2>Clinical Decision Support</h2>
          <p>Initializing case workspace...</p>
        </div>
      </div>
    );
  }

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
              {activeCase.patient?.sex || "Female"} &bull; Specialization: {activeCase.specialty?.name || "Cardiovascular"}
            </p>
          </div>
        </div>

        <div className="cds-top-actions">
          <button
            type="button"
            className="cds-btn cds-btn-secondary"
            onClick={handleCreateNewCase}
          >
            <Plus size={15} />
            <span>New Case</span>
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

      <div className="cds-stepper-bar">
        {CDS_PAGES.map((pg, idx) => {
          const Icon = pg.icon;
          const isActive = activePage === pg.id;
          return (
            <button
              key={pg.id}
              type="button"
              className={`cds-step-tab ${isActive ? "active" : ""}`}
              onClick={() => switchPage(pg.id)}
            >
              <div className="cds-step-num-badge">0{idx + 1}</div>
              <div className="cds-step-text-wrap">
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <Icon size={13} style={{ color: isActive ? "#059669" : "#64748b" }} />
                  <span className="cds-step-label">{pg.label}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {activePage === "patient" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Patient Profile &amp; Demographics</h1>
              <p className="cds-view-desc">
                Baseline patient demographics, electronic medical record context, and clinical parameters.
              </p>
            </div>
          </div>
          <div className="cds-card">
            <div className="cds-card-header-row">
              <div className="cds-card-title-group">
                <User size={18} color="#059669" />
                <div>
                  <h3 className="cds-card-title">Patient Profile &amp; Demographics</h3>
                  <p className="cds-card-subtitle">Select a saved patient profile or enter clinical baseline parameters</p>
                </div>
              </div>
              <div style={{ width: "300px" }}>
                <select
                  className="cds-select"
                  value={activeCase.patient?.name || ""}
                  onChange={(e) => {
                    const sel = allAvailablePatients.find((p) => p.name === e.target.value);
                    if (sel) {
                      updateActiveCase((prev) => ({
                        ...prev,
                        patient: {
                          ...prev.patient,
                          name: sel.name,
                          mrn: sel.mrn,
                          age: sel.age,
                          sex: sel.sex,
                          dob: sel.dob
                        }
                      }));
                    }
                  }}
                >
                  <option value="">-- Choose Existing Patient --</option>
                  {allAvailablePatients.map((p, idx) => (
                    <option key={idx} value={p.name}>
                      {p.name} ({p.mrn} &bull; {p.sex})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cds-form-grid-4">
              <div className="cds-field-group">
                <label className="cds-field-label">Patient Full Name <span>*</span></label>
                <input
                  type="text"
                  className="cds-input"
                  value={activeCase.patient?.name || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/\d/.test(val)) {
                      alert("Patient Name must contain only alphabets. Numeric digits are not allowed.");
                      const cleaned = val.replace(/\d/g, "");
                      updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, name: cleaned } }));
                    } else {
                      updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, name: val } }));
                    }
                  }}
                />
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Medical Record No. (MRN) <span>*</span></label>
                <input
                  type="text"
                  className="cds-input"
                  value={activeCase.patient?.mrn || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/[^A-Za-z0-9\-_\s#./]/.test(val)) {
                      alert("MRN must contain only letters, numbers, and hyphens/slashes.");
                      const cleaned = val.replace(/[^A-Za-z0-9\-_\s#./]/g, "");
                      updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, mrn: cleaned } }));
                    } else {
                      updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, mrn: val } }));
                    }
                  }}
                />
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Date of Birth</label>
                <input
                  type="date"
                  className="cds-input"
                  value={activeCase.patient?.dob || "1970-01-01"}
                  onChange={(e) =>
                    updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, dob: e.target.value } }))
                  }
                />
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Sex at Birth</label>
                <select
                  className="cds-select"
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

            <div className="cds-form-grid-4">
              <div className="cds-field-group">
                <label className="cds-field-label">Weight (kg)</label>
                <input
                  type="number"
                  className="cds-input"
                  value={activeCase.patient?.weight || 72}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/[^\d.]/.test(val)) {
                      alert("Weight must contain only numbers. Alphabets and symbols are not allowed.");
                      const cleaned = val.replace(/[^\d.]/g, "");
                      updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, weight: cleaned ? Number(cleaned) : "" } }));
                    } else {
                      updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, weight: val ? Number(val) : "" } }));
                    }
                  }}
                />
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Height (cm)</label>
                <input
                  type="number"
                  className="cds-input"
                  value={activeCase.patient?.height || 168}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/[^\d.]/.test(val)) {
                      alert("Height must contain only numbers. Alphabets and symbols are not allowed.");
                      const cleaned = val.replace(/[^\d.]/g, "");
                      updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, height: cleaned ? Number(cleaned) : "" } }));
                    } else {
                      updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, height: val ? Number(val) : "" } }));
                    }
                  }}
                />
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Pregnancy / Lactation Status</label>
                <select
                  className="cds-select"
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

              <div className="cds-field-group">
                <label className="cds-field-label">Ancestry (Genetic Screening Hints)</label>
                <select
                  className="cds-select"
                  value={activeCase.patient?.ancestry || "South Asian"}
                  onChange={(e) =>
                    updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, ancestry: e.target.value } }))
                  }
                >
                  <option value="South Asian">South Asian</option>
                  <option value="East Asian">East Asian (CYP2C19 *2 / *3, HLA-B*58:01)</option>
                  <option value="European">European</option>
                  <option value="African / African-American">African / African-American</option>
                  <option value="Indigenous / Native">Indigenous / Native</option>
                  <option value="Mixed / Other">Mixed / Other</option>
                </select>
              </div>
            </div>

            <div className="cds-form-grid-2">
              <div className="cds-field-group">
                <label className="cds-field-label">Known Drug Allergies</label>
                <input
                  type="text"
                  className="cds-input"
                  placeholder="e.g. Penicillin, Sulfa, NKDA"
                  value={activeCase.patient?.allergies || ""}
                  onChange={(e) =>
                    updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, allergies: e.target.value } }))
                  }
                />
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Current Concomitant Medications</label>
                <input
                  type="text"
                  className="cds-input"
                  placeholder="e.g. Omeprazole 20mg, Metoprolol 50mg"
                  value={activeCase.patient?.currentMeds || ""}
                  onChange={(e) =>
                    updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, currentMeds: e.target.value } }))
                  }
                />
              </div>
            </div>
          </div>


          {renderPageFooter("patient")}
        </div>
      )}

      {activePage === "specialty" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Therapeutic Specialization &amp; Indication</h1>
              <p className="cds-view-desc">
                Select clinical specialty and medical indication mapped with ICD-10 and SNOMED CT terminology.
              </p>
            </div>
          </div>
          <div className="cds-card">
            <div className="cds-card-header-row">
              <div className="cds-card-title-group">
                <Stethoscope size={18} color="#059669" />
                <div>
                  <h3 className="cds-card-title">Clinical Specialization &amp; Indication</h3>
                  <p className="cds-card-subtitle">Select therapeutic specialty and clinical indication linked with ICD-10 and SNOMED CT codes</p>
                </div>
              </div>
            </div>

            <div className="cds-form-grid-2">
              <div className="cds-field-group">
                <label className="cds-field-label">Therapeutic Specialization <span>*</span></label>
                <select
                  className="cds-select"
                  value={activeCase.specialty?.id || "cardiovascular"}
                  onChange={(e) => handleSelectSpecialtyById(e.target.value)}
                >
                  {CLINICAL_SPECIALTIES.map((spec) => (
                    <option key={spec.id} value={spec.id}>
                      {spec.name} ({spec.testCount} tests supported)
                    </option>
                  ))}
                </select>
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Clinical Indication / Diagnosis <span>*</span></label>
                <select
                  className="cds-select"
                  value={activeCase.indication?.id || ""}
                  onChange={(e) => handleSelectIndicationById(e.target.value)}
                >
                  {(activeSpecialtyObj.indications || []).map((ind) => (
                    <option key={ind.id} value={ind.id}>
                      {ind.name} (ICD-10: {ind.icd10} &bull; SNOMED: {ind.snomed})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cds-info-banner">
              <div className="cds-info-banner-text">
                <strong>Linked Indication Metadata:</strong> ICD-10 Code: <code>{activeCase.indication?.icd10}</code> &bull; SNOMED CT: <code>{activeCase.indication?.snomed}</code>
                <br />
                <strong>Downstream Diagnostic Focus:</strong> Pharmacogenes: {(activeSpecialtyObj.indications?.find((i) => i.id === activeCase.indication?.id)?.relevantGenes || ["CYP2C19"]).join(", ")} &bull; Suggested: {(activeSpecialtyObj.indications?.find((i) => i.id === activeCase.indication?.id)?.suggestedDrugs || []).join(", ")}
              </div>
            </div>
          </div>


          {renderPageFooter("specialty")}
        </div>
      )}

      {activePage === "medications" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Medication Intake &amp; Prescription Screening</h1>
              <p className="cds-view-desc">
                Screen candidate therapies, upload prescription documents with OCR verification, and review formulary medicines.
              </p>
            </div>
          </div>
          <div className="cds-card">
            <div className="cds-card-header-row">
              <div className="cds-card-title-group">
                <Pill size={18} color="#059669" />
                <div>
                  <h3 className="cds-card-title">Medication Intake &amp; Prescription Screening</h3>
                  <p className="cds-card-subtitle">Select primary drug under evaluation, upload prescriptions, or review confirmed formulary items</p>
                </div>
              </div>
              <button
                type="button"
                className="cds-btn cds-btn-secondary"
                onClick={handleSimulateOcrUpload}
                disabled={ocrProcessing}
              >
                {ocrProcessing ? <RefreshCw size={14} className="spin" /> : <Upload size={14} />}
                <span>{ocrProcessing ? "Scanning..." : "Prescription OCR Intake"}</span>
              </button>
            </div>

            <div className="cds-form-grid-3">
              <div className="cds-field-group">
                <label className="cds-field-label">Primary Medicine Under Evaluation <span>*</span></label>
                <select
                  className="cds-select"
                  value={activeCase.medications?.[0]?.name || "Clopidogrel"}
                  onChange={(e) => handleSelectTargetDrugByName(e.target.value)}
                >
                  {MASTER_DRUG_DATABASE.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name} {d.brandName ? `(${d.brandName})` : ""} &bull; CPIC Level {d.cpicLevel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Dosage &amp; Administration Schedule</label>
                <input
                  type="text"
                  className="cds-input"
                  value={activeCase.medications?.[0]?.dose ? `${activeCase.medications[0].dose} ${activeCase.medications[0].form || "Oral Tablet"}` : "75mg Oral Tablet"}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateActiveCase((prev) => {
                      const nextMeds = [...(prev.medications || [])];
                      if (nextMeds[0]) nextMeds[0] = { ...nextMeds[0], dose: val };
                      return { ...prev, medications: nextMeds };
                    });
                  }}
                />
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Frequency &amp; Regimen</label>
                <select
                  className="cds-select"
                  value={activeCase.medications?.[0]?.frequency || "Once Daily"}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateActiveCase((prev) => {
                      const nextMeds = [...(prev.medications || [])];
                      if (nextMeds[0]) nextMeds[0] = { ...nextMeds[0], frequency: val };
                      return { ...prev, medications: nextMeds };
                    });
                  }}
                >
                  <option value="Once Daily">Once Daily</option>
                  <option value="BID (Twice Daily)">BID (Twice Daily)</option>
                  <option value="TID (Three Times Daily)">TID (Three Times Daily)</option>
                  <option value="QID (Four Times Daily)">QID (Four Times Daily)</option>
                  <option value="Once Daily at Bedtime">Once Daily at Bedtime</option>
                  <option value="PRN (As Needed)">PRN (As Needed)</option>
                </select>
              </div>
            </div>

            <div style={{ marginTop: "16px" }}>
              <label className="cds-field-label">Confirmed Medicines Under Pharmacogenomic Evaluation ({activeCase.medications?.length || 0})</label>
              <table className="cds-table">
                <thead>
                  <tr>
                    <th>Medication / Brand</th>
                    <th>Dose &amp; Form</th>
                    <th>RxNorm &bull; ATC</th>
                    <th>Guideline Tier</th>
                    <th>Assessment Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeCase.medications || []).map((med, idx) => (
                    <tr key={idx}>
                      <td>
                        <strong>{med.name}</strong> {med.brandName && <span style={{ color: "#64748b" }}>({med.brandName})</span>}
                      </td>
                      <td>{med.dose} &bull; {med.form || "Tablet"}</td>
                      <td>
                        <code>RxNorm: {med.rxnorm}</code> &bull; <code>ATC: {med.atc}</code>
                      </td>
                      <td>
                        {med.hasGuideline ? (
                          <span style={{ color: "#059669", fontWeight: 700 }}>CPIC Level A/B</span>
                        ) : (
                          <span style={{ color: "#d97706", fontWeight: 700 }}>Monitoring Only</span>
                        )}
                      </td>
                      <td>
                        {med.assessmentRequired ? (
                          <span className="cds-badge cds-badge-success">Genetic Assessment Required</span>
                        ) : (
                          <span style={{ color: "#94a3b8", fontSize: "11px" }}>Standard Monitoring</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", padding: "4px" }}
                          onClick={() => handleRemoveDrug(med.name)}
                          title="Remove from evaluation"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>


          {renderPageFooter("medications")}
        </div>
      )}

      {activePage === "labs" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Diagnostic Labs &amp; Biomarkers</h1>
              <p className="cds-view-desc">
                Molecular star-allele genotyping panel, accredited lab accession metadata, and non-genetic safety labs.
              </p>
            </div>
          </div>
          <div className="cds-card">
            <div className="cds-card-header-row">
              <div className="cds-card-title-group">
                <Dna size={18} color="#059669" />
                <div>
                  <h3 className="cds-card-title">Diagnostic Lab Battery &amp; Molecular Results</h3>
                  <p className="cds-card-subtitle">Pharmacogenetic diplotypes, therapeutic drug monitoring, and accredited laboratory metadata</p>
                </div>
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  type="button"
                  className={`cds-btn ${unitToggleMode === "standard" ? "cds-btn-primary" : "cds-btn-secondary"}`}
                  style={{ height: "32px", padding: "0 10px", fontSize: "11.5px" }}
                  onClick={() => setUnitToggleMode("standard")}
                >
                  Standard (mg/dL)
                </button>
                <button
                  type="button"
                  className={`cds-btn ${unitToggleMode === "si" ? "cds-btn-primary" : "cds-btn-secondary"}`}
                  style={{ height: "32px", padding: "0 10px", fontSize: "11.5px" }}
                  onClick={() => setUnitToggleMode("si")}
                >
                  SI (mmol/L)
                </button>
              </div>
            </div>

            <div className="cds-form-grid-3">
              <div className="cds-field-group">
                <label className="cds-field-label">Target Pharmacogene <span>*</span></label>
                <select
                  className="cds-select"
                  value={activeCase.phenotype?.gene || "CYP2C19"}
                  onChange={(e) => {
                    const gKey = e.target.value;
                    const def = GENE_TEST_PANEL_DEFINITIONS[gKey] || GENE_TEST_PANEL_DEFINITIONS["CYP2C19"];
                    handleDiplotypeChange(gKey, def.allowedDiplotypes[0]);
                  }}
                >
                  {Object.keys(GENE_TEST_PANEL_DEFINITIONS).map((g) => (
                    <option key={g} value={g}>
                      {g} ({GENE_TEST_PANEL_DEFINITIONS[g].category})
                    </option>
                  ))}
                </select>
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Validated Diplotype Result <span>*</span></label>
                <select
                  className="cds-select"
                  value={activeCase.phenotype?.diplotype || "*2/*2"}
                  onChange={(e) => handleDiplotypeChange(activeCase.phenotype?.gene || "CYP2C19", e.target.value)}
                >
                  {(GENE_TEST_PANEL_DEFINITIONS[activeCase.phenotype?.gene || "CYP2C19"]?.allowedDiplotypes || []).map((dp) => (
                    <option key={dp} value={dp}>
                      {dp} &bull; {GENE_TEST_PANEL_DEFINITIONS[activeCase.phenotype?.gene || "CYP2C19"]?.phenotypeMap?.[dp] || GENE_TEST_PANEL_DEFINITIONS[activeCase.phenotype?.gene || "CYP2C19"]?.diplotypePhenotypeMap?.[dp] || "Tested"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Validated Assay Methodology</label>
                <select
                  className="cds-select"
                  value={activeCase.labPanel?.genetic?.[0]?.method || "TaqMan Allelic Discrimination"}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateActiveCase((prev) => {
                      const nextGen = [...(prev.labPanel?.genetic || [])];
                      if (nextGen[0]) nextGen[0] = { ...nextGen[0], method: val };
                      return { ...prev, labPanel: { ...prev.labPanel, genetic: nextGen } };
                    });
                  }}
                >
                  <option value="TaqMan Allelic Discrimination">TaqMan Allelic Discrimination</option>
                  <option value="Targeted NGS Panel">Targeted NGS Panel</option>
                  <option value="Targeted Real-Time qPCR">Targeted Real-Time qPCR</option>
                  <option value="High-Density Microarray">High-Density Microarray</option>
                </select>
              </div>
            </div>

            <div className="cds-form-grid-3" style={{ background: "#f8fafc", padding: "14px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
              <div className="cds-field-group">
                <label className="cds-field-label">Accredited Testing Laboratory</label>
                <input
                  type="text"
                  className="cds-input"
                  value={activeCase.labPanel?.metadata?.labName || "Tectum Genomic Reference Laboratory"}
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

              <div className="cds-field-group">
                <label className="cds-field-label">Lab Accreditation Certification</label>
                <input
                  type="text"
                  className="cds-input"
                  value={activeCase.labPanel?.metadata?.accreditation || "CAP #892104 / ISO 15189 Certified"}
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

              <div className="cds-field-group">
                <label className="cds-field-label">Specimen Accession ID</label>
                <input
                  type="text"
                  className="cds-input"
                  value={activeCase.labPanel?.metadata?.accessionId || "ACC-2026-9812"}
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

            <div style={{ marginTop: "16px" }}>
              <label className="cds-field-label">Safety &amp; Organ Function Biomarkers (Renal, Liver, Blood Counts)</label>
              <table className="cds-table">
                <thead>
                  <tr>
                    <th>Biomarker Test</th>
                    <th>LOINC Code</th>
                    <th>Result Value</th>
                    <th>Reference Range</th>
                    <th>Clinical Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeCase.labPanel?.safety || []).map((s, idx) => (
                    <tr key={idx}>
                      <td><strong>{s.name}</strong></td>
                      <td><code>{s.loinc}</code></td>
                      <td><strong>{s.value}</strong> {s.unit}</td>
                      <td>{s.reference}</td>
                      <td>
                        <span className="cds-badge cds-badge-success">{s.status}</span>
                      </td>
                    </tr>
                  ))}
                  {(activeCase.labPanel?.monitoring || []).map((m, idx) => (
                    <tr key={idx}>
                      <td><strong>{m.name}</strong></td>
                      <td><code>{m.loinc}</code></td>
                      <td><strong>{m.value}</strong> {m.unit}</td>
                      <td>{m.reference}</td>
                      <td>
                        <span className="cds-badge cds-badge-blue">{m.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>


          {renderPageFooter("labs")}
        </div>
      )}

      {activePage === "phenotype" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Phenotype Translation &amp; Phenoconversion</h1>
              <p className="cds-view-desc">
                CPIC standardized metabolizer and function terms, co-medication phenoconversion, and clinical overrides.
              </p>
            </div>
          </div>
          <div className="cds-card">
            <div className="cds-card-header-row">
              <div className="cds-card-title-group">
                <Microscope size={18} color="#059669" />
                <div>
                  <h3 className="cds-card-title">Phenotype Translation &amp; Phenoconversion</h3>
                  <p className="cds-card-subtitle">Standardized functional terminology and in vivo phenoconversion monitoring</p>
                </div>
              </div>
              <button
                type="button"
                className="cds-btn cds-btn-outline"
                style={{ height: "32px", fontSize: "12px", padding: "0 10px" }}
                onClick={() => setShowOverrideModal(true)}
              >
                <Edit3 size={13} /> Override Phenotype
              </button>
            </div>

            <div className="cds-form-grid-3">
              <div style={{ background: "#f8fafc", padding: "14px", borderRadius: "8px", border: "1px solid #cbd5e1" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Genotypic Baseline</div>
                <div style={{ fontSize: "16px", fontWeight: 800, color: "#064e3b", marginTop: "4px" }}>
                  {activeCase.phenotype?.gene} {activeCase.phenotype?.originalTerm}
                </div>
                <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                  Diplotype: <strong>{activeCase.phenotype?.diplotype}</strong>
                </div>
              </div>

              <div style={{ background: "#ecfdf5", padding: "14px", borderRadius: "8px", border: "1px solid #a7f3d0" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#047857", textTransform: "uppercase" }}>Active Functional Phenotype</div>
                <div style={{ fontSize: "16px", fontWeight: 800, color: "#047857", marginTop: "4px" }}>
                  {activeCase.phenotype?.term}
                </div>
                <div style={{ fontSize: "12px", color: "#059669", marginTop: "2px" }}>
                  {activeCase.phenotype?.overrideReason ? `Overridden: ${activeCase.phenotype.overrideReason}` : "CPIC Consensus Mapping"}
                </div>
              </div>

              <div style={{ background: "#f8fafc", padding: "14px", borderRadius: "8px", border: "1px solid #cbd5e1" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Phenoconversion Status</div>
                <div style={{ fontSize: "14px", fontWeight: 700, color: "#0f172a", marginTop: "4px" }}>
                  No Significant Inhibitor Collision
                </div>
                <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                  In vivo metabolic status concordant with genotype
                </div>
              </div>
            </div>
          </div>


          {renderPageFooter("phenotype")}
        </div>
      )}

      {activePage === "advisory" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Clinical Decision Advisory &amp; Risk Stratification</h1>
              <p className="cds-view-desc">
                Evidence-based CPIC/DPWG guideline recommendations and stratified genetic toxicity risk triage.
              </p>
            </div>
          </div>
          <div className="cds-card">
            <div className="cds-card-header-row">
              <div className="cds-card-title-group">
                <ShieldAlert size={18} color="#059669" />
                <div>
                  <h3 className="cds-card-title">Clinical Decision Advisory &amp; Risk Stratification</h3>
                  <p className="cds-card-subtitle">Multi-tier clinical guidance, CPIC evidence guidelines, and risk triage</p>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "8px", padding: "14px" }}>
                <div style={{ fontSize: "11px", fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>
                  Layer 1: Genetic Finding
                </div>
                <div style={{ fontSize: "16px", fontWeight: 800, color: "#0f172a", marginTop: "2px" }}>
                  {activeCase.phenotype?.gene} {activeCase.phenotype?.term} ({activeCase.phenotype?.diplotype})
                </div>
              </div>

              <div style={{ background: "#f0fdf4", border: "1.5px solid #a7f3d0", borderRadius: "8px", padding: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                  <div style={{ fontSize: "11px", fontWeight: 800, color: "#047857", textTransform: "uppercase" }}>
                    Layer 2: Actionable Guideline Recommendation
                  </div>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#059669", background: "#ffffff", padding: "2px 8px", borderRadius: "6px", border: "1px solid #a7f3d0" }}>
                    {activeCase.decision?.guideline?.source} &bull; {activeCase.decision?.guideline?.version} &bull; {activeCase.decision?.guideline?.strength}
                  </span>
                </div>
                <div style={{ fontSize: "13.5px", color: "#064e3b", lineHeight: 1.55 }}>
                  {activeCase.decision?.guideline?.recommendation}
                </div>
              </div>

              <div
                style={{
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
                  borderRadius: "8px",
                  padding: "14px"
                }}
              >
                <div style={{ fontSize: "11px", fontWeight: 800, color: "#64748b", textTransform: "uppercase", marginBottom: "2px" }}>
                  Layer 3: Clinical Risk Stratification
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "15px",
                    fontWeight: 800,
                    color:
                      activeCase.decision?.riskTriage?.tier === "RED"
                        ? "#b91c1c"
                        : activeCase.decision?.riskTriage?.tier === "ORANGE"
                        ? "#b45309"
                        : "#15803d"
                  }}
                >
                  <AlertTriangle size={17} />
                  <span>{activeCase.decision?.riskTriage?.label}</span>
                </div>
                <div style={{ fontSize: "12.5px", color: "#334155", marginTop: "4px" }}>
                  {activeCase.decision?.riskTriage?.rationale}
                </div>
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px 14px", fontSize: "12.5px", color: "#475569" }}>
                <strong>Organ Modifiers ("Other Factors"):</strong> {(activeCase.decision?.otherFactors || []).join(" &bull; ")}
              </div>
            </div>
          </div>

          <div style={{ background: "#ffffff", border: "1.5px solid #cbd5e1", borderRadius: "12px", padding: "16px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "24px" }}>
            <div style={{ fontSize: "13px", color: "#64748b" }}>
              Case ID: <strong>{activeCase.id}</strong> &bull; Locked Knowledge Base: <strong>{activeCase.kbVersion}</strong>
            </div>

            <div style={{ display: "flex", gap: "10px" }}>
              <button
                type="button"
                className="cds-btn cds-btn-secondary"
                onClick={() => handleSaveActiveCase("Draft")}
              >
                <Edit3 size={14} /> Save Draft
              </button>
              <button
                type="button"
                className="cds-btn cds-btn-primary"
                onClick={() => switchPage("signoff")}
              >
                <ClipboardCheck size={14} /> Proceed to Review &amp; Sign-Off
              </button>
            </div>
          </div>

          {renderPageFooter("advisory")}
        </div>
      )}

      {activePage === "signoff" && (
        <div>
          <div className="cds-active-view-header">
            <div className="cds-view-header-left">
              <h1 className="cds-view-title">Review &amp; Sign-Off Queue</h1>
              <p className="cds-view-desc">
                Multi-discipline clinical verification queue. Complete the mandatory clinical review checklist, verify findings, and sign off with qualified credentials. Approved cases are locked and version-controlled.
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

              {activeCase.caseStatus === "Approved" ? (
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
                  <div style={{ marginTop: "14px", display: "flex", gap: "10px" }}>
                    <button
                      type="button"
                      className="cds-btn cds-btn-primary"
                      onClick={() => switchPage("reports")}
                    >
                      <FileText size={15} /> View Signed Consult Note &amp; Reports
                    </button>
                  </div>
                </div>
              ) : (
                <div className="cds-checklist-box">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 800, color: "#0f172a" }}>
                      Clinical Review Checklist
                    </h4>
                    <button
                      type="button"
                      className="cds-btn cds-btn-secondary"
                      style={{ fontSize: "11.5px", padding: "3px 8px" }}
                      onClick={() => {
                        updateActiveCase((prev) => ({
                          ...prev,
                          signoff: {
                            ...prev.signoff,
                            checklist: {
                              medicationsConfirmed: true,
                              genotypeConfirmed: true,
                              labsConfirmed: true,
                              recommendationsReviewed: true,
                              overridesReviewed: true
                            }
                          }
                        }));
                      }}
                    >
                      <Check size={12} /> Check All
                    </button>
                  </div>
                  <p style={{ margin: "0 0 14px 0", fontSize: "12.5px", color: "#64748b" }}>
                    All clinical verification gates must be ticked before electronic sign-off unlocks.
                  </p>

                  <div className="cds-check-item">
                    <input
                      type="checkbox"
                      id="chk1"
                      checked={!!activeCase.signoff?.checklist?.medicationsConfirmed}
                      onChange={() => handleToggleChecklistItem("medicationsConfirmed")}
                    />
                    <label htmlFor="chk1" style={{ fontSize: "13px", fontWeight: 600, color: "#1e293b" }}>
                      Prescription items, dosage, and dosage forms confirmed against patient chart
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
                      Laboratory molecular genotype, star-alleles, and assay method verified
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
                      Non-genetic safety labs (renal function eGFR, hepatic ALT/AST, blood counts) verified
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
                      CPIC guideline recommendations and clinical risk triage verified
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
                      Clinical overrides and documented justifications reviewed (or none requested)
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
              )}
            </div>
          </div>
          {renderPageFooter("signoff")}
        </div>
      )}

      {activePage === "reports" && (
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
                    <option value="hi">Hindi</option>
                    <option value="te">Telugu</option>
                    <option value="ta">Tamil</option>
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
          {renderPageFooter("reports")}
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
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/\d/.test(val)) {
                      alert("Professional Role must contain only alphabets and spaces. Numeric digits are not allowed.");
                      setSignRole(val.replace(/\d/g, ""));
                    } else {
                      setSignRole(val);
                    }
                  }}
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

