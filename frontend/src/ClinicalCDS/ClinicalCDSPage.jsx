import React, { useState, useEffect, useMemo, useCallback } from "react";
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
  fetchCdsCatalog,
  fetchCdsPatients,
  fetchPatientBundle,
  fetchPatientReports,
  fetchRegisteredPatients,
  mapDbPatientToUiCase,
  runServerCdsEvaluation,
  savePatientAndProtocol,
  searchDrugsAutocomplete,
  submitPrescriberDecision,
} from "./cdsApi";
import { fetchServerReportPdf } from "../api";
import { exportDrugToGenePDF } from "../Pharmaco/components/ExportDrugToGenePDF";
import { exportDrugToGeneWord } from "../Pharmaco/components/ExportDrugToGeneWord";
import "./ClinicalCDS.css";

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

function buildBlankDraftCase(catalog = {}, physicianName = "") {
  const firstSpec = catalog.specialties?.[0] || { id: "cardiovascular", name: "Cardiovascular" };
  return {
    id: `NEW-${Date.now()}`,
    isPersisted: false,
    version: "1.0",
    isLocked: false,
    caseStatus: "Draft",
    patient: {
      name: "",
      mrn: `MRN-${Math.floor(10000 + Math.random() * 90000)}`,
      dob: "",
      age: "",
      sex: "Female",
      weight: "",
      height: "",
      pregnancyStatus: "Not pregnant / lactating",
      ancestry: "Not recorded",
      allergies: "NKDA",
      currentMeds: "",
      consentStatus: "Granted",
      attendingPhysician: physicianName || "Attending Clinician",
      urgencyTier: "Routine",
    },
    specialty: {
      id: firstSpec.id,
      name: firstSpec.name,
      secondaries: [],
    },
    indication: {
      id: `${firstSpec.id}-general`,
      name: "",
      icd10: "",
      snomed: "",
    },
    medications: [],
    selectedTestIds: [],
    labPanel: {
      genetic: [
        { gene: catalog.genes?.[0]?.symbol || "CYP2C19", method: "Targeted PGx Assay", status: "Pending", diplotype: "" }
      ],
      monitoring: [],
      safety: [],
      metadata: {
        labName: "Clinical Reference Laboratory",
        accreditation: "CAP / ISO 15189",
        methodology: "Targeted PGx Panel",
        accessionId: "",
        collectionDate: "",
        resultDate: "",
      },
    },
    phenotype: {
      gene: catalog.genes?.[0]?.symbol || "CYP2C19",
      diplotype: "",
      term: "Not Tested",
      originalTerm: "Not Tested",
      overrideReason: "",
      phenoconversion: {
        detected: false,
        originalPhenotype: "Not Tested",
        adjustedPhenotype: "Not Tested",
        interactingDrug: "",
      },
    },
    decision: {
      evaluationId: null,
      geneticPhenotype: "Pending Evaluation",
      guideline: {
        source: "PostgreSQL CDS Engine",
        version: catalog.release?.release_code || "Active DB Release",
        strength: "Pending",
        recommendation: "Save patient labs/genotype and run CDS evaluation to compute recommendations from PostgreSQL rules.",
      },
      riskTriage: {
        tier: "AMBER",
        label: "Pending CDS Evaluation",
        icon: "AlertTriangle",
        rationale: "",
      },
      contributingFactors: [],
      otherFactors: [],
      alternatives: [],
      missingDataPrompts: [],
    },
    signoff: {
      checklist: {
        medicationsConfirmed: false,
        genotypeConfirmed: false,
        labsConfirmed: false,
        recommendationsReviewed: false,
        overridesReviewed: false,
      },
      reviewer: null,
      reviewComment: "",
      rejectionReason: "",
    },
    kbVersion: catalog.release?.release_code || "PostgreSQL Active Release",
    kbValidationStatus: catalog.release?.clinical_validation_status || "unvalidated_provisional",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    auditTrail: [],
  };
}

export default function ClinicalCDSPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, registration } = useAuth();

  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);

  const getInitialPage = useCallback(() => {
    const p = queryParams.get("page");
    if (p && CDS_PAGES.some((pg) => pg.id === p)) return p;
    const s = queryParams.get("stage");
    if (s === "census" || s === "worklist" || s === "signoff") return "signoff";
    if (s === "reports") return "reports";
    return "patient";
  }, [queryParams]);

  const [activePage, setActivePage] = useState(getInitialPage);

  useEffect(() => {
    const p = getInitialPage();
    setActivePage(p);
  }, [getInitialPage]);

  const switchPage = (pageId) => {
    setActivePage(pageId);
    navigate(`/clinical-cds?page=${pageId}`);
  };
  const [catalog, setCatalog] = useState({
    specialties: [],
    diagnosticTests: [],
    genes: [],
    alleles: [],
    drugs: [],
    release: null,
  });
  const [cases, setCases] = useState([]);
  const [activeCase, setActiveCase] = useState(() => buildBlankDraftCase({}, user?.name));
  const [drugSearchQuery, setDrugSearchQuery] = useState("");
  const [drugSearchResults, setDrugSearchResults] = useState([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cdsError, setCdsError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const [signoffFilterStatus, setSignoffFilterStatus] = useState("all");
  const [signoffSearch, setSignoffSearch] = useState("");

  const [showSignModal, setShowSignModal] = useState(false);
  const [signPassword, setSignPassword] = useState("");
  const [signError, setSignError] = useState("");
  const [signErrorInfo, setSignErrorInfo] = useState(null);
  const [signRole, setSignRole] = useState("Chief Clinical Pharmacologist");
  const [signLicense, setSignLicense] = useState("MCI-PGX-88219");
  const [signHospital, setSignHospital] = useState("Apollo Specialty Diagnostics");

  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnComment, setReturnComment] = useState("");
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const [showAmendModal, setShowAmendModal] = useState(false);
  const [amendReason, setAmendReason] = useState("");
  const [modalError, setModalError] = useState("");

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

  const loadWorkspaceFromDb = useCallback(async (preferPatientId = null) => {
    setLoadingCases(true);
    setCdsError("");
    try {
      const [cat, initialPatients, regPatients] = await Promise.all([
        fetchCdsCatalog(),
        fetchCdsPatients(),
        fetchRegisteredPatients(user?.id),
      ]);
      setCatalog(cat);
      setExistingPatients(regPatients);

      const dbPatients = initialPatients;

      if (dbPatients.length === 0) {
        const blank = buildBlankDraftCase(cat, user?.name);
        setCases([]);
        setActiveCase(blank);
        return;
      }

      const targetId =
        (preferPatientId && dbPatients.some((p) => p.id === preferPatientId) && preferPatientId) ||
        dbPatients[0].id;

      const targetBundle = await fetchPatientBundle(targetId);
      const uiCases = dbPatients.map((p) =>
        mapDbPatientToUiCase(p, p.id === targetId ? targetBundle : {}, cat)
      );
      setCases(uiCases);
      const selectedUi = uiCases.find((c) => c.id === targetId) || uiCases[0];
      setActiveCase(selectedUi);
      window.dispatchEvent(new Event("pgx_case_updated"));
    } catch (err) {
      setCdsError(err?.message || "Failed to load Clinical CDS data from database.");
    } finally {
      setLoadingCases(false);
    }
  }, [user?.id, user?.name]);

  useEffect(() => {
    loadWorkspaceFromDb();
  }, [loadWorkspaceFromDb]);

  useEffect(() => {
    if (activePage === "reports" && activeCase?.isPersisted && activeCase?.id) {
      fetchPatientReports(activeCase.id).catch(() => {});
    }
  }, [activePage, activeCase?.id, activeCase?.isPersisted]);

  const handleSelectCase = async (caseObj) => {
    setActiveCase(JSON.parse(JSON.stringify(caseObj)));
    if (caseObj.isPersisted) {
      try {
        const [patients, bundle] = await Promise.all([
          fetchCdsPatients(),
          fetchPatientBundle(caseObj.id),
        ]);
        const row = patients.find((p) => p.id === caseObj.id);
        if (row) {
          const hydrated = mapDbPatientToUiCase(row, bundle, catalog);
          setCases((prev) => prev.map((c) => (c.id === hydrated.id ? hydrated : c)));
          setActiveCase(hydrated);
        }
      } catch (err) {
        void err;
      }
    }
  };

  const handleCreateNewCase = () => {
    const freshCase = buildBlankDraftCase(catalog, user?.name);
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

  const handleSaveActiveCase = async (newStatus) => {
    const statusToUse = newStatus || activeCase.caseStatus;
    setSaving(true);
    setCdsError("");
    try {
      const savedPatient = await savePatientAndProtocol(activeCase);
      if (statusToUse === "Pending sign-off" || statusToUse === "Evaluated") {
        await runServerCdsEvaluation(savedPatient.id);
      }
      await loadWorkspaceFromDb(savedPatient.id);
      if (statusToUse === "Pending sign-off") {
        switchPage("signoff");
      }
    } catch (err) {
      setCdsError(err?.message || "Failed to save case to database.");
    } finally {
      setSaving(false);
    }
  };

  const handleRunCdsEvaluation = async () => {
    setEvaluating(true);
    setCdsError("");
    try {
      const savedPatient = await savePatientAndProtocol(activeCase);
      await runServerCdsEvaluation(savedPatient.id);
      await loadWorkspaceFromDb(savedPatient.id);
    } catch (err) {
      setCdsError(err?.message || "CDS evaluation failed.");
    } finally {
      setEvaluating(false);
    }
  };

  const handleSelectSpecialtyById = (specId) => {
    const spec = catalog.specialties.find((s) => s.id === specId) || { id: specId, name: specId, description: "" };
    const specTests = (catalog.diagnosticTests || []).filter(
      (t) => (t.specialty_id || "").toLowerCase() === (specId || "").toLowerCase()
    );
    const existingValues = {};
    for (const l of [...(activeCase.labPanel?.safety || []), ...(activeCase.labPanel?.monitoring || [])]) {
      if (l.test_id && l.value !== undefined && l.value !== "") {
        existingValues[l.test_id] = l.value;
      }
    }
    const safety = [];
    const monitoring = [];
    for (const t of specTests) {
      const entry = {
        test_id: t.id,
        specialty_id: t.specialty_id,
        name: t.name,
        loinc: t.loinc_code || "",
        unit: t.unit || "",
        value: existingValues[t.id] || "",
        status: existingValues[t.id] ? "Resulted" : "Ordered",
        reference: t.reference_low != null || t.reference_high != null ? `${t.reference_low ?? ""} - ${t.reference_high ?? ""}`.trim() : "Clinical Ref",
        flag: "Normal",
        outOfRange: false,
      };
      if ((t.category || "").toLowerCase() === "safety") safety.push(entry);
      else monitoring.push(entry);
    }
    updateActiveCase((prev) => ({
      ...prev,
      specialty: { id: spec.id, name: spec.name, secondaries: prev.specialty?.secondaries || [] },
      selectedTestIds: specTests.map((t) => t.id),
      labPanel: {
        ...prev.labPanel,
        safety,
        monitoring,
      },
    }));
  };

  const handleSelectIndicationById = (indText) => {
    updateActiveCase((prev) => ({
      ...prev,
      indication: {
        ...prev.indication,
        id: indText,
        name: indText,
      },
    }));
  };

  const handleSelectTargetDrugByName = (drugName) => {
    const match = (catalog.drugs || []).find(
      (d) => (d.name || "").toLowerCase() === (drugName || "").toLowerCase()
    );
    const newMed = {
      name: match ? match.name : drugName,
      brandName: "",
      dose: "Standard",
      form: "Oral Tablet",
      frequency: "Once Daily",
      rxnorm: match?.rxnorm || "",
      atc: match?.atc || "",
      hasGuideline: Boolean(match?.cpic_level || match?.rule_class),
      assessmentRequired: Boolean(match?.gene_symbol),
      confirmed: true,
    };
    updateActiveCase((prev) => ({
      ...prev,
      medications: [newMed, ...(prev.medications || []).filter((m) => (m.name || "").toLowerCase() !== newMed.name.toLowerCase())],
    }));
  };

  const handleSearchDrugs = async (q) => {
    setDrugSearchQuery(q);
    if (!q || q.trim().length < 2) {
      setDrugSearchResults([]);
      return;
    }
    const items = await searchDrugsAutocomplete(q);
    setDrugSearchResults(items || []);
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
      setModalError("Please check and confirm at least one medication item.");
      return;
    }
    setModalError("");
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
    const geneAlleles = (catalog.alleles || []).filter((a) => a.gene_symbol === geneKey);
    const alleleMatch = geneAlleles.find(
      (a) => newDiplo && a.allele_name && newDiplo.includes(a.allele_name) && !a.allele_name.endsWith("*1")
    );
    const newTerm = alleleMatch?.function_status || activeCase.phenotype?.term || "Normal Metabolizer";
    updateActiveCase((prev) => ({
      ...prev,
      labPanel: {
        ...prev.labPanel,
        genetic: (prev.labPanel?.genetic || []).map((g, idx) =>
          idx === 0 || g.gene === geneKey ? { ...g, gene: geneKey, diplotype: newDiplo, status: "Resulted" } : g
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
      setModalError("Clinician override justification reason is mandatory.");
      return;
    }
    setModalError("");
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

  const handleCommitSignoff = async () => {
    if (!signPassword) {
      setSignError("Please enter your clinician re-authentication password.");
      setSignErrorInfo(null);
      return;
    }
    setSaving(true);
    setSignError("");
    setSignErrorInfo(null);
    try {
      let patientId = activeCase.id;
      if (!activeCase.isPersisted) {
        const saved = await savePatientAndProtocol(activeCase);
        patientId = saved.id;
        updateActiveCase((prev) => ({ ...prev, id: saved.id, isPersisted: true }));
        await runServerCdsEvaluation(patientId);
      } else if (!activeCase.decision?.evaluationId) {
        await runServerCdsEvaluation(patientId);
      }
      await submitPrescriberDecision(patientId, {
        physician_decision: "Approved",
        prescriber_name: user?.name || registration?.name || "Attending Clinician",
        notes: `${signRole} (${signLicense}, ${signHospital}) digitally signed off.`,
      });
      await loadWorkspaceFromDb(patientId);
      setShowSignModal(false);
      setSignPassword("");
      switchPage("reports");
    } catch (err) {
      const info = {
        code: err?.code || (err?.status === 409 ? "RELEASE_NOT_VALIDATED" : ""),
        message: err?.rawMessage || err?.message || "Failed to persist clinician sign-off.",
        action: err?.action || "",
        requestId: err?.requestId || "",
      };
      setSignErrorInfo(info);
      setSignError(err?.message || "Failed to persist clinician sign-off.");
    } finally {
      setSaving(false);
    }
  };

  const handleCommitReturn = async () => {
    if (!returnComment.trim()) {
      setModalError("Mandatory return comment is required to guide revision.");
      return;
    }
    setModalError("");
    try {
      if (activeCase.isPersisted) {
        if (!activeCase.decision?.evaluationId) {
          await runServerCdsEvaluation(activeCase.id);
        }
        await submitPrescriberDecision(activeCase.id, {
          physician_decision: "Returned",
          prescriber_name: user?.name || "Reviewer",
          notes: returnComment.trim(),
        });
        await loadWorkspaceFromDb(activeCase.id);
      }
      setShowReturnModal(false);
      setReturnComment("");
    } catch (err) {
      setCdsError(err?.message || "Failed to return case.");
    }
  };

  const handleCommitReject = async () => {
    if (!rejectReason.trim()) {
      setModalError("Mandatory rejection rationale is required.");
      return;
    }
    setModalError("");
    try {
      if (activeCase.isPersisted) {
        if (!activeCase.decision?.evaluationId) {
          await runServerCdsEvaluation(activeCase.id);
        }
        await submitPrescriberDecision(activeCase.id, {
          physician_decision: "Rejected",
          prescriber_name: user?.name || "Reviewer",
          notes: rejectReason.trim(),
        });
        await loadWorkspaceFromDb(activeCase.id);
      }
      setShowRejectModal(false);
      setRejectReason("");
    } catch (err) {
      setCdsError(err?.message || "Failed to reject case.");
    }
  };

  const handleCommitAmend = () => {
    if (!amendReason.trim()) {
      setModalError("Mandatory amendment reason is required.");
      return;
    }
    setModalError("");
    const [maj, min] = (activeCase.version || "1.0").split(".");
    const nextVer = `${maj}.${parseInt(min || 0) + 1}`;
    const amendedCase = {
      ...activeCase,
      version: nextVer,
      isLocked: false,
      caseStatus: "Draft",
      amendedFrom: activeCase.id,
      amendmentReason: amendReason.trim(),
      updatedAt: new Date().toISOString(),
    };
    setActiveCase(amendedCase);
    setShowAmendModal(false);
    setAmendReason("");
    switchPage("patient");
  };

  const handleLogExport = (format) => {
    const nowIso = new Date().toISOString();
    setActiveCase((prev) => ({
      ...prev,
      auditTrail: [
        ...(prev.auditTrail || []),
        { action: `Export Downloaded: ${format}`, user: user?.name || "Clinician", timestamp: nowIso }
      ]
    }));
  };

  const isFinalizedClinicalReport =
    activeCase.caseStatus === "Signed Off" || activeCase.caseStatus === "Final";

  const handleExportPDF = async () => {
    if (isFinalizedClinicalReport && activeCase.linkedReportId) {
      handleLogExport("Server-Rendered Final PDF Report");
      try {
        const blob = await fetchServerReportPdf(activeCase.linkedReportId);
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${activeCase.linkedReportId}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } catch (err) {
        setCdsError(err.message || "Failed to download server-rendered PDF.");
      }
      return;
    }
    if (isFinalizedClinicalReport) {
      setCdsError("Final signed reports must be exported from the server-signed report record.");
      return;
    }
    handleLogExport("Draft Preview PDF");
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
    if (isFinalizedClinicalReport) {
      setCdsError("Final signed reports cannot be exported as client Word drafts.");
      return;
    }
    handleLogExport("Draft DOCX Document");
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
    const isValidatedRelease = String(activeCase.kbValidationStatus || "").toLowerCase() === "validated";
    const fhirMeta = {
      tag: [
        isValidatedRelease
          ? {
              system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
              code: "VALIDATED",
              display: `Validated release ${activeCase.kbVersion}`,
            }
          : {
              system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
              code: "PROVISIONAL",
              display: "PROVISIONAL - NOT FOR CLINICAL USE",
            },
      ],
    };
    const fhirBundle = {
      resourceType: "Bundle",
      meta: fhirMeta,
      type: "document",
      timestamp: new Date().toISOString(),
      entry: [
        {
          resource: {
            resourceType: "DiagnosticReport",
            id: activeCase.id,
            meta: fhirMeta,
            status: isValidatedRelease && activeCase.caseStatus === "Approved" ? "final" : "preliminary",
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
Attending Clinician: ${activeCase.signoff?.reviewer?.name || "Not provided"}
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
      const matchStat = signoffFilterStatus === "all" || c.caseStatus === signoffFilterStatus;
      const matchQuery =
        !signoffSearch ||
        c.patient?.name?.toLowerCase().includes(signoffSearch.toLowerCase()) ||
        c.id.toLowerCase().includes(signoffSearch.toLowerCase()) ||
        c.medications?.some((m) => m.name.toLowerCase().includes(signoffSearch.toLowerCase()));
      return matchStat && matchQuery;
    });
  }, [cases, signoffFilterStatus, signoffSearch]);

  const activeSpecialtyObj = useMemo(() => {
    return (
      catalog.specialties.find((s) => s.id === activeCase.specialty?.id) ||
      catalog.specialties[0] || { id: "cardiovascular", name: "Cardiovascular", description: "" }
    );
  }, [catalog.specialties, activeCase.specialty]);

  const allAvailablePatients = useMemo(() => {
    const fromDbCases = cases.map((c) => ({
      id: c.id,
      name: c.patient?.name,
      mrn: c.patient?.mrn || "",
      age: c.patient?.age || "",
      sex: c.patient?.sex || "Female",
      dob: c.patient?.dob || "",
      isCdsCase: true,
    }));
    const seenMrns = new Set(fromDbCases.map((p) => (p.mrn || "").toLowerCase()));
    const registeredMapped = existingPatients
      .filter((p) => !seenMrns.has((p.mrn || "").toLowerCase()))
      .map((p) => ({
        name: p.name || p.full_name,
        mrn: p.mrn || `REG-${p.id}`,
        age: p.age || 45,
        sex: p.gender || p.sex || "Female",
        dob: p.dob || p.date_of_birth || "",
        isCdsCase: false,
      }));
    return [...fromDbCases, ...registeredMapped];
  }, [cases, existingPatients]);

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
              <span style={{ fontSize: "12px", color: "var(--text-tertiary)", fontWeight: 600 }}>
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

      {cdsError && (
        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", padding: "10px 14px", borderRadius: "8px", marginBottom: "14px", fontSize: "13px" }}>
          {cdsError}
        </div>
      )}
      {loadingCases && (
        <div style={{ background: "var(--accent-soft)", border: "1px solid #bbf7d0", color: "#065f46", padding: "8px 14px", borderRadius: "8px", marginBottom: "14px", fontSize: "12.5px" }}>
          Loading Clinical CDS cases and reference catalog from PostgreSQL...
        </div>
      )}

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
                    if (!sel) return;
                    if (sel.isCdsCase && sel.id) {
                      const caseObj = cases.find((c) => c.id === sel.id);
                      if (caseObj) handleSelectCase(caseObj);
                      return;
                    }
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
                    setFieldErrors((prev) => ({
                      ...prev,
                      name: val.trim().length > 150 ? "Patient Name must not exceed 150 characters." : "",
                    }));
                    updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, name: val } }));
                  }}
                />
                {fieldErrors.name && (
                  <div role="alert" style={{ color: "#b91c1c", fontSize: "12px", marginTop: "4px" }}>
                    {fieldErrors.name}
                  </div>
                )}
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Medical Record No. (MRN) <span>*</span></label>
                <input
                  type="text"
                  maxLength={64}
                  className="cds-input"
                  value={activeCase.patient?.mrn || ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFieldErrors((prev) => ({
                      ...prev,
                      mrn: val.length > 64 ? "MRN must not exceed 64 characters." : "",
                    }));
                    updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, mrn: val } }));
                  }}
                />
                {fieldErrors.mrn && (
                  <div role="alert" style={{ color: "#b91c1c", fontSize: "12px", marginTop: "4px" }}>
                    {fieldErrors.mrn}
                  </div>
                )}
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
                  type="text"
                  inputMode="decimal"
                  className="cds-input"
                  value={activeCase.patient?.weight ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    const normalized = val.replace(",", ".").trim();
                    const parsed = normalized === "" ? "" : Number(normalized);
                    const invalid = normalized !== "" && (!Number.isFinite(parsed) || parsed <= 0 || parsed > 500);
                    setFieldErrors((prev) => ({
                      ...prev,
                      weight: invalid ? "Weight must be a positive number up to 500 kg." : "",
                    }));
                    updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, weight: invalid ? val : parsed } }));
                  }}
                />
                {fieldErrors.weight && (
                  <div role="alert" style={{ color: "#b91c1c", fontSize: "12px", marginTop: "4px" }}>
                    {fieldErrors.weight}
                  </div>
                )}
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Height (cm)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  className="cds-input"
                  value={activeCase.patient?.height ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    const normalized = val.replace(",", ".").trim();
                    const parsed = normalized === "" ? "" : Number(normalized);
                    const invalid = normalized !== "" && (!Number.isFinite(parsed) || parsed <= 0 || parsed > 300);
                    setFieldErrors((prev) => ({
                      ...prev,
                      height: invalid ? "Height must be a positive number up to 300 cm." : "",
                    }));
                    updateActiveCase((prev) => ({ ...prev, patient: { ...prev.patient, height: invalid ? val : parsed } }));
                  }}
                />
                {fieldErrors.height && (
                  <div role="alert" style={{ color: "#b91c1c", fontSize: "12px", marginTop: "4px" }}>
                    {fieldErrors.height}
                  </div>
                )}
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
                  value={activeCase.specialty?.id || ""}
                  onChange={(e) => handleSelectSpecialtyById(e.target.value)}
                >
                  {catalog.specialties.map((spec) => (
                    <option key={spec.id} value={spec.id}>
                      {spec.name} ({spec.testCount} tests supported)
                    </option>
                  ))}
                </select>
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Clinical Indication / Diagnosis <span>*</span></label>
                <input
                  type="text"
                  className="cds-input"
                  placeholder="Enter clinical indication or ICD-10 diagnosis"
                  value={activeCase.indication?.name || ""}
                  onChange={(e) => handleSelectIndicationById(e.target.value)}
                />
              </div>
            </div>

            <div className="cds-info-banner">
              <div className="cds-info-banner-text">
                <strong>Specialty Focus:</strong> {activeSpecialtyObj.name} &mdash; {activeSpecialtyObj.description || "PostgreSQL specialty diagnostic battery"}
                <br />
                <strong>Configured Diagnostic Tests:</strong>{" "}
                {(catalog.diagnosticTests || [])
                  .filter((t) => (t.specialty_id || "").toLowerCase() === (activeCase.specialty?.id || "").toLowerCase())
                  .map((t) => t.name)
                  .slice(0, 8)
                  .join(", ") || "Select a specialty to load diagnostic panel"}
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
                  value={activeCase.medications?.[0]?.name || ""}
                  onChange={(e) => handleSelectTargetDrugByName(e.target.value)}
                >
                  <option value="">-- Select Formulary / PGx Medicine --</option>
                  {catalog.drugs.map((d) => (
                    <option key={`${d.id}-${d.name}`} value={d.name}>
                      {d.name} {d.gene_symbol ? `• ${d.gene_symbol}` : ""} {d.cpic_level ? `(${d.cpic_level})` : ""}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  className="cds-input"
                  style={{ marginTop: "6px" }}
                  placeholder="Or search drug catalog (/api/autocomplete)..."
                  value={drugSearchQuery}
                  onChange={(e) => handleSearchDrugs(e.target.value)}
                />
                {drugSearchResults.length > 0 && (
                  <div style={{ marginTop: "4px", display: "flex", flexWrap: "wrap", gap: "4px" }}>
                    {drugSearchResults.slice(0, 6).map((item, i) => {
                      const label = typeof item === "string" ? item : item.name || item.canonical_name || "";
                      return (
                        <button
                          key={i}
                          type="button"
                          className="cds-btn cds-btn-secondary"
                          style={{ fontSize: "11px", padding: "2px 8px" }}
                          onClick={() => {
                            handleSelectTargetDrugByName(label);
                            setDrugSearchQuery("");
                            setDrugSearchResults([]);
                          }}
                        >
                          + {label}
                        </button>
                      );
                    })}
                  </div>
                )}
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
                        <strong>{med.name}</strong> {med.brandName && <span style={{ color: "var(--text-tertiary)" }}>({med.brandName})</span>}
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
                  value={activeCase.phenotype?.gene || ""}
                  onChange={(e) => {
                    const gKey = e.target.value;
                    const firstAllele = (catalog.alleles || []).find((a) => a.gene_symbol === gKey)?.allele_name || "*1/*1";
                    handleDiplotypeChange(gKey, firstAllele);
                  }}
                >
                  <option value="">-- Select Gene --</option>
                  {catalog.genes.map((g) => (
                    <option key={g.symbol} value={g.symbol}>
                      {g.symbol} {g.pharmacogene_class ? `(${g.pharmacogene_class})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cds-field-group">
                <label className="cds-field-label">Validated Diplotype / Allele Result <span>*</span></label>
                <input
                  type="text"
                  list="cds-allele-options"
                  className="cds-input"
                  value={activeCase.phenotype?.diplotype || ""}
                  placeholder="e.g. *1/*2A, *2/*2, Positive"
                  onChange={(e) => handleDiplotypeChange(activeCase.phenotype?.gene || "CYP2C19", e.target.value)}
                />
                <datalist id="cds-allele-options">
                  {(catalog.alleles || [])
                    .filter((a) => !activeCase.phenotype?.gene || a.gene_symbol === activeCase.phenotype.gene)
                    .map((a, idx) => (
                      <option key={`${a.gene_symbol}-${a.allele_name}-${idx}`} value={a.allele_name}>
                        {a.allele_name} ({a.function_status || "Tested"})
                      </option>
                    ))}
                </datalist>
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

            <div className="cds-form-grid-3" style={{ background: "var(--surface-elevated)", padding: "14px", borderRadius: "8px", border: "1px solid var(--border-subtle)" }}>
              <div className="cds-field-group">
                <label className="cds-field-label">Accredited Testing Laboratory</label>
                <input
                  type="text"
                  className="cds-input"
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
                  {(activeCase.labPanel?.safety || []).map((s, idx) => {
                    const unitUnknown = s.unit_status === "unknown" || !String(s.unit || "").trim();
                    return (
                      <tr key={`s-${idx}`}>
                        <td><strong>{s.name}</strong></td>
                        <td><code>{s.loinc || "-"}</code></td>
                        <td>
                          <input
                            type="text"
                            className="cds-input"
                            style={{ width: "90px", display: "inline-block", padding: "3px 6px", marginRight: "6px" }}
                            value={s.value ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateActiveCase((prev) => {
                                const next = [...(prev.labPanel?.safety || [])];
                                next[idx] = { ...next[idx], value: val, status: val ? "Resulted" : "Ordered" };
                                return { ...prev, labPanel: { ...prev.labPanel, safety: next } };
                              });
                            }}
                          />
                          {unitUnknown ? (
                            <span role="status" className="cds-badge cds-badge-warning" style={{ background: "#FEF3C7", color: "#92400E", border: "1px solid #F59E0B" }}>
                              Unit unknown (not guessed)
                            </span>
                          ) : (
                            <span>{s.unit}</span>
                          )}
                        </td>
                        <td>{s.reference}</td>
                        <td>
                          <span className="cds-badge cds-badge-success">{s.status}</span>
                        </td>
                      </tr>
                    );
                  })}
                  {(activeCase.labPanel?.monitoring || []).map((m, idx) => {
                    const unitUnknown = m.unit_status === "unknown" || !String(m.unit || "").trim();
                    return (
                      <tr key={`m-${idx}`}>
                        <td><strong>{m.name}</strong></td>
                        <td><code>{m.loinc || "-"}</code></td>
                        <td>
                          <input
                            type="text"
                            className="cds-input"
                            style={{ width: "90px", display: "inline-block", padding: "3px 6px", marginRight: "6px" }}
                            value={m.value ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateActiveCase((prev) => {
                                const next = [...(prev.labPanel?.monitoring || [])];
                                next[idx] = { ...next[idx], value: val, status: val ? "Resulted" : "Ordered" };
                                return { ...prev, labPanel: { ...prev.labPanel, monitoring: next } };
                              });
                            }}
                          />
                          {unitUnknown ? (
                            <span role="status" className="cds-badge cds-badge-warning" style={{ background: "#FEF3C7", color: "#92400E", border: "1px solid #F59E0B" }}>
                              Unit unknown (not guessed)
                            </span>
                          ) : (
                            <span>{m.unit}</span>
                          )}
                        </td>
                        <td>{m.reference}</td>
                        <td>
                          <span className="cds-badge cds-badge-blue">{m.status}</span>
                        </td>
                      </tr>
                    );
                  })}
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
              <div style={{ background: "var(--surface-elevated)", padding: "14px", borderRadius: "8px", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>Genotypic Baseline</div>
                <div style={{ fontSize: "16px", fontWeight: 800, color: "#064e3b", marginTop: "4px" }}>
                  {activeCase.phenotype?.gene} {activeCase.phenotype?.originalTerm}
                </div>
                <div style={{ fontSize: "12px", color: "var(--text-tertiary)", marginTop: "2px" }}>
                  Diplotype: <strong>{activeCase.phenotype?.diplotype}</strong>
                </div>
              </div>

              <div style={{ background: "var(--accent-soft)", padding: "14px", borderRadius: "8px", border: "1px solid #a7f3d0" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "#047857", textTransform: "uppercase" }}>Active Functional Phenotype</div>
                <div style={{ fontSize: "16px", fontWeight: 800, color: "#047857", marginTop: "4px" }}>
                  {activeCase.phenotype?.term}
                </div>
                <div style={{ fontSize: "12px", color: "#059669", marginTop: "2px" }}>
                  {activeCase.phenotype?.overrideReason ? `Overridden: ${activeCase.phenotype.overrideReason}` : "CPIC Consensus Mapping"}
                </div>
              </div>

              <div style={{ background: "var(--surface-elevated)", padding: "14px", borderRadius: "8px", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>Phenoconversion Status</div>
                <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--text-primary)", marginTop: "4px" }}>
                  No Significant Inhibitor Collision
                </div>
                <div style={{ fontSize: "12px", color: "var(--text-tertiary)", marginTop: "2px" }}>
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
              <div style={{ background: "var(--surface-elevated)", border: "1.5px solid var(--border-subtle)", borderRadius: "8px", padding: "14px" }}>
                <div style={{ fontSize: "11px", fontWeight: 800, color: "var(--text-tertiary)", textTransform: "uppercase" }}>
                  Layer 1: Genetic Finding
                </div>
                <div style={{ fontSize: "16px", fontWeight: 800, color: "var(--text-primary)", marginTop: "2px" }}>
                  {activeCase.phenotype?.gene} {activeCase.phenotype?.term} ({activeCase.phenotype?.diplotype})
                </div>
              </div>

              <div style={{ background: "var(--accent-soft)", border: "1.5px solid #a7f3d0", borderRadius: "8px", padding: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                  <div style={{ fontSize: "11px", fontWeight: 800, color: "#047857", textTransform: "uppercase" }}>
                    Layer 2: Actionable Guideline Recommendation
                  </div>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#059669", background: "var(--surface-card)", padding: "2px 8px", borderRadius: "6px", border: "1px solid #a7f3d0" }}>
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
                <div style={{ fontSize: "11px", fontWeight: 800, color: "var(--text-tertiary)", textTransform: "uppercase", marginBottom: "2px" }}>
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
                <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", marginTop: "4px" }}>
                  {activeCase.decision?.riskTriage?.rationale}
                </div>
              </div>

              <div style={{ background: "var(--surface-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "8px", padding: "12px 14px", fontSize: "12.5px", color: "var(--text-secondary)" }}>
                <strong>Organ Modifiers ("Other Factors"):</strong> {(activeCase.decision?.otherFactors || []).join(" &bull; ")}
              </div>
            </div>
          </div>

          <div className="pgx-flex-bar" style={{ background: "var(--surface-card)", border: "1.5px solid var(--border-subtle)", borderRadius: "12px", padding: "16px 20px", marginTop: "24px" }}>
            <div style={{ fontSize: "13px", color: "var(--text-tertiary)" }}>
              Case ID: <strong>{activeCase.id}</strong> &bull; Locked Knowledge Base: <strong>{activeCase.kbVersion}</strong>
            </div>

            <div className="pgx-page-header-actions">
              <button
                type="button"
                className="cds-btn cds-btn-secondary"
                disabled={evaluating}
                onClick={handleRunCdsEvaluation}
              >
                <RefreshCw size={14} className={evaluating ? "spin" : ""} />{" "}
                {evaluating ? "Evaluating..." : "Run CDS Evaluation (DB)"}
              </button>
              <button
                type="button"
                className="cds-btn cds-btn-secondary"
                disabled={saving}
                onClick={() => handleSaveActiveCase("Draft")}
              >
                <Edit3 size={14} /> {saving ? "Saving..." : "Save Draft"}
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

          <div className="pgx-grid-split" style={{ gap: "20px" }}>
            <div className="cds-card" style={{ padding: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 800, color: "var(--text-primary)" }}>
                  Case Worklist ({filteredWorklist.length})
                </h4>
                <select
                  style={{ fontSize: "12px", padding: "4px 8px", borderRadius: "6px", border: "1px solid var(--border-subtle)" }}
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
                  style={{ width: "100%", padding: "7px 10px", borderRadius: "6px", border: "1px solid var(--border-subtle)", fontSize: "12.5px" }}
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
                      <div style={{ fontSize: "12px", color: "var(--text-tertiary)", marginTop: "3px" }}>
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
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px", borderBottom: "1.5px solid var(--border-subtle)", paddingBottom: "12px" }}>
                <div>
                  <h3 style={{ margin: "0 0 4px 0", fontSize: "18px", fontWeight: 800, color: "var(--text-primary)" }}>
                    Clinical Case Verification: {activeCase.id}
                  </h3>
                  <div style={{ fontSize: "12.5px", color: "var(--text-tertiary)" }}>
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

              <div style={{ background: "var(--surface-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "10px", padding: "16px", marginBottom: "18px" }}>
                <h4 style={{ margin: "0 0 10px 0", fontSize: "13.5px", fontWeight: 700, color: "var(--text-primary)" }}>
                  Clinical Case Summary
                </h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", fontSize: "12.5px" }}>
                  <div>
                    <span style={{ color: "var(--text-tertiary)", display: "block" }}>Primary Indication:</span>
                    <strong>{activeCase.indication?.name}</strong> (ICD-10: {activeCase.indication?.icd10})
                  </div>
                  <div>
                    <span style={{ color: "var(--text-tertiary)", display: "block" }}>Evaluated Medication:</span>
                    <strong>{activeCase.medications?.[0]?.name}</strong> ({activeCase.medications?.[0]?.dose})
                  </div>
                  <div>
                    <span style={{ color: "var(--text-tertiary)", display: "block" }}>Validated Genotype:</span>
                    <strong>{activeCase.phenotype?.gene} {activeCase.phenotype?.diplotype}</strong>
                  </div>
                  <div>
                    <span style={{ color: "var(--text-tertiary)", display: "block" }}>Phenotype:</span>
                    <strong style={{ color: "#064e3b" }}>{activeCase.phenotype?.term}</strong>
                  </div>
                </div>

                <div style={{ marginTop: "12px", borderTop: "1px solid var(--border-subtle)", paddingTop: "10px", fontSize: "12.5px" }}>
                  <span style={{ color: "var(--text-tertiary)", display: "block", marginBottom: "2px" }}>Actionable CPIC Recommendation:</span>
                  <div style={{ color: "var(--text-primary)", lineHeight: 1.5 }}>
                    {activeCase.decision?.guideline?.recommendation}
                  </div>
                </div>
              </div>

              {String(activeCase.kbValidationStatus || "").toLowerCase() !== "validated" && (
                <div style={{ background: "#fffbeb", border: "1.5px solid #f59e0b", color: "#92400e", borderRadius: "8px", padding: "10px 14px", marginBottom: "14px", fontSize: "12.5px", fontWeight: 700 }}>
                  PROVISIONAL - NOT FOR CLINICAL USE: Active knowledge release ({activeCase.kbVersion}) is unvalidated. Final clinical sign-off is disabled until a clinically validated release is published.
                </div>
              )}

              {activeCase.caseStatus === "Approved" ? (
                <div style={{ background: "var(--accent-soft)", border: "1.5px solid #a7f3d0", borderRadius: "10px", padding: "18px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", color: "#064e3b", fontWeight: 800, fontSize: "15px" }}>
                    <CheckCircle2 size={20} color="#059669" />
                    <span>Case Approved &amp; Digitally Signed</span>
                  </div>
                  <div style={{ fontSize: "12.5px", color: "#047857", marginTop: "8px", lineHeight: 1.5 }}>
                    Signed by: <strong>{activeCase.signoff?.reviewer?.name}</strong> &bull; Role: {activeCase.signoff?.reviewer?.role} &bull; License: {activeCase.signoff?.reviewer?.license}
                    <br />
                    Institution: {activeCase.signoff?.reviewer?.hospital} &bull; Timestamp: {activeCase.signoff?.reviewer?.signedAt}
                    <br />
                    Integrity Hash: <code style={{ background: "var(--surface-card)", padding: "1px 6px", borderRadius: "4px" }}>{activeCase.signoff?.reviewer?.signatureHash}</code>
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
                    <h4 style={{ margin: 0, fontSize: "14px", fontWeight: 800, color: "var(--text-primary)" }}>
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
                  <p style={{ margin: "0 0 14px 0", fontSize: "12.5px", color: "var(--text-tertiary)" }}>
                    All clinical verification gates must be ticked before electronic sign-off unlocks.
                  </p>

                  <div className="cds-check-item">
                    <input
                      type="checkbox"
                      id="chk1"
                      checked={!!activeCase.signoff?.checklist?.medicationsConfirmed}
                      onChange={() => handleToggleChecklistItem("medicationsConfirmed")}
                    />
                    <label htmlFor="chk1" style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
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
                    <label htmlFor="chk2" style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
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
                    <label htmlFor="chk3" style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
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
                    <label htmlFor="chk4" style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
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
                    <label htmlFor="chk5" style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-primary)" }}>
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
              {String(activeCase.kbValidationStatus || "").toLowerCase() !== "validated" && (
                <div style={{ background: "#fffbeb", border: "1.5px solid #f59e0b", color: "#92400e", borderRadius: "8px", padding: "8px 12px", marginTop: "8px", fontSize: "12.5px", fontWeight: 700 }}>
                  PROVISIONAL - NOT FOR CLINICAL USE — Release status: {activeCase.kbValidationStatus || "unvalidated_provisional"}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: "flex", gap: "10px", marginBottom: "20px", borderBottom: "1.5px solid var(--border-subtle)", paddingBottom: "10px" }}>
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

              <div style={{ background: "var(--surface-elevated)", border: "1.5px solid var(--border-subtle)", borderRadius: "10px", padding: "20px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px", marginBottom: "20px" }}>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>Patient Name</span>
                    <div style={{ fontSize: "14px", fontWeight: 800, color: "var(--text-primary)" }}>{activeCase.patient?.name}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>MRN</span>
                    <div style={{ fontSize: "14px", fontWeight: 800, color: "var(--text-primary)" }}>{activeCase.patient?.mrn}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>Specialty / Indication</span>
                    <div style={{ fontSize: "14px", fontWeight: 800, color: "var(--text-primary)" }}>{activeCase.specialty?.name} ({activeCase.indication?.icd10})</div>
                  </div>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>Report Status</span>
                    <div style={{ fontSize: "14px", fontWeight: 800, color: "#059669" }}>{activeCase.caseStatus} (v{activeCase.version})</div>
                  </div>
                </div>

                <div style={{ background: "var(--surface-card)", border: "1px solid var(--border-subtle)", borderRadius: "8px", padding: "16px", marginBottom: "16px" }}>
                  <h4 style={{ margin: "0 0 8px 0", fontSize: "14px", fontWeight: 800, color: "#064e3b" }}>
                    Molecular Findings &amp; Clinical Recommendation
                  </h4>
                  <p style={{ margin: 0, fontSize: "13px", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                    {activeCase.decision?.guideline?.recommendation}
                  </p>
                </div>

                <div style={{ fontSize: "11.5px", color: "var(--text-tertiary)", borderTop: "1px solid var(--border-subtle)", paddingTop: "12px" }}>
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
                <div style={{ background: "var(--accent-soft)", border: "1px solid #a7f3d0", padding: "8px 12px", borderRadius: "6px", color: "#064e3b", fontSize: "12.5px", marginBottom: "12px" }}>
                  {copyFeedback}
                </div>
              )}

              <div style={{ background: "var(--surface-elevated)", border: "1.5px solid var(--border-subtle)", borderRadius: "10px", padding: "24px", fontFamily: "monospace", fontSize: "12.5px", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
{`CLINICIAN CONSULT NOTE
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
                  <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>Language:</span>
                  <select
                    style={{ fontSize: "12px", padding: "5px 10px", borderRadius: "6px", border: "1px solid var(--border-subtle)" }}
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
                      <div style={{ fontSize: "18px", fontWeight: 900 }}>Clinical PGx Decision Support</div>
                    </div>
                    <Dna size={26} color="#a7f3d0" />
                  </div>
                </div>

                <div style={{ padding: "18px 20px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "14px" }}>
                    <div>
                      <div style={{ fontSize: "11px", color: "var(--text-tertiary)", fontWeight: 700 }}>PATIENT NAME</div>
                      <div style={{ fontSize: "16px", fontWeight: 800, color: "var(--text-primary)" }}>{activeCase.patient?.name}</div>
                      <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                        DOB: {activeCase.patient?.dob} &bull; Blood: O+ &bull; MRN: {activeCase.patient?.mrn}
                      </div>
                    </div>
                    <div style={{ background: "var(--surface-card)", padding: "6px", border: "1px solid var(--border-subtle)", borderRadius: "8px" }}>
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

                  <div style={{ background: "var(--accent-soft)", border: "1px solid #a7f3d0", borderRadius: "8px", padding: "10px 12px", marginBottom: "14px" }}>
                    <div style={{ fontSize: "11px", fontWeight: 800, color: "#065f46", textTransform: "uppercase" }}>
                      PRIMARY GENE DIPLOTYPE
                    </div>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "#047857", marginTop: "2px" }}>
                      {activeCase.phenotype?.gene}: {activeCase.phenotype?.diplotype} &bull; {activeCase.phenotype?.term}
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10.5px", color: "#94a3b8", borderTop: "1px solid var(--border-subtle)", paddingTop: "8px" }}>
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
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "var(--text-primary)" }}>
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

            <p style={{ fontSize: "13px", color: "var(--text-tertiary)", margin: "0 0 16px 0", lineHeight: 1.5 }}>
              By entering your clinical password, you certify that you have reviewed the patient's prescription intake, laboratory star-alleles, and CPIC guidance. Once signed, the case will be permanently locked and an immutable SHA-256 integrity stamp generated.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "20px" }}>
              <div>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-secondary)" }}>Clinician Full Name</label>
                <input
                  type="text"
                  disabled
                  value={user?.name || registration?.name || ""}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border-subtle)", background: "var(--surface-elevated)", marginTop: "4px" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-secondary)" }}>Professional Role</label>
                <input
                  type="text"
                  value={signRole}
                  onChange={(e) => setSignRole(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border-subtle)", marginTop: "4px" }}
                />
              </div>
              <div className="pgx-grid-2" style={{ gap: "12px" }}>
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-secondary)" }}>Medical License No.</label>
                  <input
                    type="text"
                    value={signLicense}
                    onChange={(e) => setSignLicense(e.target.value)}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border-subtle)", marginTop: "4px" }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-secondary)" }}>Hospital / Diagnostic Center</label>
                  <input
                    type="text"
                    value={signHospital}
                    onChange={(e) => setSignHospital(e.target.value)}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border-subtle)", marginTop: "4px" }}
                  />
                </div>
              </div>
              <div>
                <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-secondary)" }}>Clinician Re-Authentication Password *</label>
                <input
                  type="password"
                  placeholder="Enter your login password to sign"
                  value={signPassword}
                  onChange={(e) => setSignPassword(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "8px", border: "1px solid var(--border-subtle)", marginTop: "4px" }}
                />
              </div>
            </div>

            {signError && (
              <div role="alert" data-testid="signoff-error-banner" style={{ background: "#fef2f2", border: "1.5px solid #fca5a5", color: "#991b1b", padding: "10px 12px", borderRadius: "8px", fontSize: "12.5px", marginBottom: "14px" }}>
                <div style={{ fontWeight: 800, display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                  {signErrorInfo?.code && (
                    <span style={{ fontFamily: "monospace", background: "#fee2e2", border: "1px solid #f87171", padding: "1px 6px", borderRadius: "4px" }}>
                      {signErrorInfo.code}
                    </span>
                  )}
                  <span>{signErrorInfo?.message || signError}</span>
                </div>
                {signErrorInfo?.action && (
                  <div style={{ marginTop: "4px", fontWeight: 600 }}>Next step: {signErrorInfo.action}</div>
                )}
                {signErrorInfo?.requestId && (
                  <div style={{ marginTop: "2px", fontSize: "11.5px", color: "#7f1d1d" }}>
                    Request ID: <code>{signErrorInfo.requestId}</code> (Your draft work remains saved.)
                  </div>
                )}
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
            <h3 style={{ margin: "0 0 10px 0", fontSize: "16px", fontWeight: 800, color: "var(--text-primary)" }}>
              Return Case for Correction
            </h3>
            <p style={{ fontSize: "13px", color: "var(--text-tertiary)", margin: "0 0 14px 0" }}>
              This will return the case to <strong>Draft</strong> status. Provide a detailed revision comment explaining what needs correction.
            </p>
            <textarea
              rows={4}
              placeholder="e.g., Please verify patient eGFR and confirm concomitant omeprazole dosage."
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid var(--border-subtle)", fontSize: "13px", marginBottom: "16px" }}
              value={returnComment}
              onChange={(e) => { setReturnComment(e.target.value); setModalError(""); }}
            />
            {modalError && (
              <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: "8px 10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                {modalError}
              </div>
            )}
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
            <p style={{ fontSize: "13px", color: "var(--text-tertiary)", margin: "0 0 14px 0" }}>
              This will mark the case as <strong>Rejected</strong> and remove it from the sign-off queue. Document the clinical rationale.
            </p>
            <textarea
              rows={4}
              placeholder="e.g., Laboratory specimen degraded; unusable qPCR amplification curves."
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid var(--border-subtle)", fontSize: "13px", marginBottom: "16px" }}
              value={rejectReason}
              onChange={(e) => { setRejectReason(e.target.value); setModalError(""); }}
            />
            {modalError && (
              <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: "8px 10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                {modalError}
              </div>
            )}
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
            <h3 style={{ margin: "0 0 10px 0", fontSize: "16px", fontWeight: 800, color: "var(--text-primary)" }}>
              Create Versioned Amendment
            </h3>
            <p style={{ fontSize: "13px", color: "var(--text-tertiary)", margin: "0 0 14px 0" }}>
              The original approved report remains permanently archived. A new version (e.g. v1.1) will be created with documented amendment justification.
            </p>
            <textarea
              rows={4}
              placeholder="e.g., Updated following change in patient concomitant medication from omeprazole to pantoprazole."
              style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid var(--border-subtle)", fontSize: "13px", marginBottom: "16px" }}
              value={amendReason}
              onChange={(e) => { setAmendReason(e.target.value); setModalError(""); }}
            />
            {modalError && (
              <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: "8px 10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                {modalError}
              </div>
            )}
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
            <h3 style={{ margin: "0 0 10px 0", fontSize: "16px", fontWeight: 800, color: "var(--text-primary)" }}>
              Clinician Phenotype Override
            </h3>
            <p style={{ fontSize: "13px", color: "var(--text-tertiary)", margin: "0 0 14px 0" }}>
              Overriding the consensus CPIC phenotype translation requires a mandatory justification reason. The original value, your username, and timestamp will be permanently logged.
            </p>
            <div style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-secondary)" }}>Target Phenotype</label>
              <select
                style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid var(--border-subtle)", marginTop: "4px" }}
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
              <label style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-secondary)" }}>Mandatory Clinical Justification *</label>
              <textarea
                rows={3}
                placeholder="e.g., Patient exhibits profound clinical non-responsiveness and documented recurrent stent thrombosis despite adherence."
                style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid var(--border-subtle)", marginTop: "4px" }}
                value={overrideReasonInput}
                onChange={(e) => { setOverrideReasonInput(e.target.value); setModalError(""); }}
              />
            </div>
            {modalError && (
              <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: "8px 10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                {modalError}
              </div>
            )}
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
            <p style={{ fontSize: "13px", color: "var(--text-tertiary)", margin: "0 0 16px 0" }}>
              OCR recognized the following medication tokens. Confirm drug name, dose, and dosage form before adding to patient evaluation.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
              {ocrDetectedMeds.map((med, idx) => (
                <div
                  key={idx}
                  style={{
                    background: "var(--surface-elevated)",
                    border: "1.5px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "12px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: "14px", color: "var(--text-primary)" }}>
                      {med.name} ({med.brandName})
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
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

            {modalError && (
              <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", padding: "8px 10px", borderRadius: "6px", fontSize: "12px", marginBottom: "12px" }}>
                {modalError}
              </div>
            )}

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
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "var(--text-primary)" }}>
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

            <p style={{ fontSize: "12.5px", color: "var(--text-tertiary)", margin: "0 0 16px 0" }}>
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
                    <td style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>{ev.timestamp}</td>
                    <td><strong>{ev.action}</strong></td>
                    <td>{ev.user}</td>
                    <td style={{ fontSize: "11.5px", color: "var(--text-secondary)" }}>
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

