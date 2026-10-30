import React, { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Dna,
  Download,
  FileText,
  Filter,
  History,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
  UserCheck,
  Stethoscope
} from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import { QRCodeSVG } from "qrcode.react";
import { MASTER_SPECIALTIES, MASTER_DIAGNOSTIC_TESTS } from "../data/masterDiagnosticTests";
import "./ClinicalCDS.css";

// Clinical Workflow Stepper definitions
const STAGES = [
  { id: "census", label: "Triage & Census", icon: Activity },
  { id: "intake", label: "Intake & Consent", icon: UserCheck },
  { id: "protocol", label: "Diagnostic Protocol", icon: ClipboardList },
  { id: "labs", label: "Laboratory Biomarkers", icon: Dna },
  { id: "cds", label: "CDS Phenoconversion", icon: ShieldAlert },
  { id: "signoff", label: "Clinician Sign-Off", icon: Lock },
  { id: "reports", label: "Consult & Wallet Card", icon: FileText },
  { id: "audit", label: "Surveillance & Audit", icon: History },
];

export default function ClinicalCDSPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { token } = useAuth();

  // State
  const [patients, setPatients] = useState([]);
  const [activePatientId, setActivePatientId] = useState("");
  const [activeStage, setActiveStage] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const st = params.get("stage");
    return st && STAGES.some((s) => s.id === st) ? st : "census";
  });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Filters
  const [specialtyFilter, setSpecialtyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Active Patient Details & Sub-states
  const [activePatient, setActivePatient] = useState(null);
  const [protocol, setProtocol] = useState({ selected_test_ids: [] });
  const [labResults, setLabResults] = useState([]);
  const [evaluation, setEvaluation] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [consultNoteText, setConsultNoteText] = useState("");
  const [walletCardData, setWalletCardData] = useState(null);
  const [protocolSpecialtyFilter, setProtocolSpecialtyFilter] = useState("all");
  const [protocolSearchQuery, setProtocolSearchQuery] = useState("");
  const [addTestSelectId, setAddTestSelectId] = useState("");

  // New Patient Form State
  const [newPatient, setNewPatient] = useState({
    name: "",
    mrn: "",
    age: 55,
    gender: "Male",
    date_of_birth: "1970-01-01",
    specialty_id: "diabetes",
    primary_diagnosis: "Type 2 Diabetes Mellitus with Microalbuminuria",
    indication: "Glycemic Optimization & Cardiorenal Protection",
    current_drug: "Metformin",
    current_dose: "1000 mg twice daily",
    frequency: "BID",
    duration: "18 months",
    adherence: "Good",
    allergies: "NKDA",
    weight_kg: 84.0,
    height_cm: 178.0,
    bp_systolic: 134,
    bp_diastolic: 82,
    heart_rate: 72,
    gene: "OCT1 (SLC22A1)",
    variant: "c.1222A>G (Arg408Gly)",
    genotype: "*1/*2",
    phenotype: "Reduced Function Transporter",
    clinical_implication: "Reduced hepatic uptake of metformin",
    urgency_tier: "Routine",
    consent_status: "Not recorded",
    consent_version: "genetic-consent-v1",
    medication_reconciliation_status: "not_recorded"
  });

  // Prescriber Sign-off State
  const [decisionPayload, setDecisionPayload] = useState({
    physician_decision: "Approved",
    prescriber_name: "Dr. Sarah Alistair, PharmD, BCPS",
    notes: "Clinical CDS recommendations reviewed. Cardiorenal and pharmacogenomic indications verified."
  });

  // Load initial patients
  useEffect(() => {
    fetchPatients();
  }, []);

  // Sync activeStage with URL parameter (?stage=...)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const stageParam = params.get("stage");
    if (stageParam && STAGES.some((s) => s.id === stageParam)) {
      setActiveStage(stageParam);
    }
  }, [location.search]);

  // Sync active patient when selected
  useEffect(() => {
    if (activePatientId) {
      loadPatientDetails(activePatientId);
    }
  }, [activePatientId]);

  const fetchPatients = async () => {
    try {
      setLoading(true);
      const res = await apiFetch("/api/cds/patients", {}, token);
      if (!res.ok) throw new Error("Failed to load clinical cases");
      const data = await res.json();
      setPatients(data);
      if (data.length > 0 && !activePatientId) {
        setActivePatientId(data[0].id);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadPatientDetails = async (patientId) => {
    try {
      setLoading(true);
      setErrorMsg("");

      // 1. Get Patient Details
      const pRes = await apiFetch(`/api/cds/patients/${patientId}`, {}, token);
      if (pRes.ok) {
        const pData = await pRes.json();
        setActivePatient(pData);
      }

      // 2. Get Protocol
      const protoRes = await apiFetch(`/api/cds/patients/${patientId}/protocol`, {}, token);
      if (protoRes.ok) {
        const protoData = await protoRes.json();
        setProtocol(protoData);
      }

      // 3. Get Labs
      const labsRes = await apiFetch(`/api/cds/patients/${patientId}/labs`, {}, token);
      if (labsRes.ok) {
        const labsData = await labsRes.json();
        if (labsData && labsData.length > 0) {
          setLabResults(labsData);
        } else {
          // Initialize lab list from protocol selected test IDs or patient's specialty tests
          const selectedIds = (protoRes.ok ? (await protoRes.clone().json()).selected_test_ids : []) || [];
          const patientSpec = pRes.ok ? (await pRes.clone().json()).specialty_id : "cardiovascular";
          const testsToLoad = MASTER_DIAGNOSTIC_TESTS.filter((t) =>
            selectedIds.length > 0 ? selectedIds.includes(t.id) : t.specialty_id === patientSpec
          ).slice(0, 15);

          const initialLabs = testsToLoad.map((t) => ({
            test_id: t.id,
            test_name: t.name,
            specialty_id: t.specialty_id,
            loinc: t.loinc_code || "N/A",
            value: t.id === "ac-anc" ? "1800" : t.id === "dm-hba1c" ? "7.2" : t.id === "cv-inr" ? "2.4" : "",
            unit: t.unit || "",
            flag: "Normal",
            baseline: t.reference_low != null && t.reference_high != null ? `${t.reference_low} - ${t.reference_high}` : "Normal",
            target: t.description || "Therapeutic Range",
            test_date: new Date().toISOString().slice(0, 10),
          }));
          setLabResults(initialLabs);
        }
      }

      // 4. Get Latest Evaluation
      const evalRes = await apiFetch(`/api/cds/patients/${patientId}/evaluations`, {}, token);
      if (evalRes.ok) {
        const evals = await evalRes.json();
        if (evals && evals.length > 0) {
          setEvaluation(evals[0]);
        } else {
          setEvaluation(null);
        }
      }

      // 5. Get Audit Logs
      if (token) {
        const auditRes = await apiFetch(`/api/cds/audit-logs?patient_id=${encodeURIComponent(patientId)}`, {}, token);
        if (auditRes.ok) {
          const logs = await auditRes.json();
          setAuditLogs(logs);
        } else if (auditRes.status === 403) {
          setAuditLogs([]);
        }
      }

      // 6. Get Wallet Card Data
      const walletRes = await apiFetch(`/api/cds/patients/${patientId}/wallet-card`, {}, token);
      if (walletRes.ok) {
        const wData = await walletRes.json();
        setWalletCardData(wData);
      }

      // 7. Get Consult Report Note Text
      const noteRes = await apiFetch(`/api/cds/patients/${patientId}/consult-report`, {}, token);
      if (noteRes.ok) {
        const noteData = await noteRes.json();
        setConsultNoteText(noteData.reportText);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Run CDS Evaluation (Stages 6 & 7)
  const handleRunCDSEvaluation = async () => {
    if (!activePatientId) return;
    try {
      setLoading(true);
      setErrorMsg("");
      setSuccessMsg("");

      const res = await apiFetch(`/api/cds/patients/${activePatientId}/evaluate-cds`, {
        method: "POST"
      }, token);

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "CDS Evaluation failed");
      }

      const evalData = await res.json();
      setEvaluation(evalData);
      setSuccessMsg("Clinical Decision Support evaluated successfully.");
      setActiveStage("cds");
      loadPatientDetails(activePatientId);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Handle Lab Changes with Auto-flag calculation
  const handleLabValueChange = (testId, field, value) => {
    setLabResults((prev) =>
      prev.map((item) => {
        if (item.test_id !== testId) return item;
        const updated = { ...item, [field]: value };
        if (field === "value") {
          const master = MASTER_DIAGNOSTIC_TESTS.find((t) => t.id === testId);
          if (master && value && !isNaN(parseFloat(value))) {
            const num = parseFloat(value);
            if (master.reference_low != null && num < master.reference_low) {
              updated.flag = "Low";
            } else if (master.reference_high != null && num > master.reference_high) {
              updated.flag = "High";
            } else {
              updated.flag = "Normal";
            }
          }
        }
        return updated;
      })
    );
  };

  const handleAddTestToLabs = (testId) => {
    if (!testId) return;
    const master = MASTER_DIAGNOSTIC_TESTS.find((t) => t.id === testId);
    if (!master) return;
    if (labResults.some((l) => l.test_id === testId)) {
      alert("This diagnostic test is already in the patient's lab sheet.");
      return;
    }
    const newLab = {
      test_id: master.id,
      test_name: master.name,
      specialty_id: master.specialty_id,
      loinc: master.loinc_code || "N/A",
      value: "",
      unit: master.unit || "",
      flag: "Normal",
      baseline: master.reference_low != null && master.reference_high != null ? `${master.reference_low} - ${master.reference_high}` : "Normal",
      target: master.description || "Therapeutic Target",
      test_date: new Date().toISOString().slice(0, 10),
    };
    setLabResults((prev) => [...prev, newLab]);
    setAddTestSelectId("");
  };

  const handleRemoveLabRow = (testId) => {
    setLabResults((prev) => prev.filter((l) => l.test_id !== testId));
  };

  // Save Labs
  const handleSaveLabs = async () => {
    if (!activePatientId) return;
    try {
      setLoading(true);
      setErrorMsg("");
      const payload = {
        labs: labResults.map((l) => ({
          test_id: l.test_id,
          test_name: l.test_name,
          specialty_id: l.specialty_id,
          value: l.value,
          unit: l.unit,
          flag: l.flag,
          baseline: l.baseline,
          target: l.target,
          hours_since_dose: l.hours_since_dose,
          test_date: l.test_date,
          loinc: l.loinc,
          notes: l.notes
        }))
      };

      const res = await apiFetch(`/api/cds/patients/${activePatientId}/labs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }, token);

      if (!res.ok) throw new Error("Failed to save lab biomarkers");
      const updated = await res.json();
      setLabResults(updated);
      setSuccessMsg("Laboratory results and genotypes saved successfully.");
      loadPatientDetails(activePatientId);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Toggle protocol tests
  const toggleProtocolTest = async (testId) => {
    if (!activePatientId) return;
    const currentList = protocol.selected_test_ids || [];
    const nextList = currentList.includes(testId)
      ? currentList.filter((id) => id !== testId)
      : [...currentList, testId];

    try {
      setLoading(true);
      const res = await apiFetch(`/api/cds/patients/${activePatientId}/protocol`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          specialty_id: activePatient?.specialty_id || "diabetes",
          selected_test_ids: nextList
        })
      }, token);
      if (!res.ok) throw new Error("Failed to update protocol");
      const updated = await res.json();
      setProtocol(updated);
      loadPatientDetails(activePatientId);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Clinician Sign-off
  const handleSignOff = async () => {
    if (!activePatientId) return;
    try {
      setLoading(true);
      setErrorMsg("");
      const res = await apiFetch(`/api/cds/patients/${activePatientId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(decisionPayload)
      }, token);

      if (!res.ok) throw new Error("Failed to record sign-off decision");
      const updated = await res.json();
      setEvaluation(updated);
      setSuccessMsg("Clinician decision and digital signature recorded.");
      setActiveStage("reports");
      loadPatientDetails(activePatientId);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleExportFHIR = async () => {
    const res = await apiFetch(`/api/cds/patients/${activePatientId}/fhir-report`, {}, token);
    if (!res.ok) return;
    const blob = new Blob([JSON.stringify(await res.json(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `fhir-pgx-${activePatientId}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  // Handle New Patient Creation with strict validation
  const handleCreatePatient = async (e) => {
    e.preventDefault();

    // Strict Data Validation
    if (!newPatient.name?.trim() || !/^[A-Za-z\s]+$/.test(newPatient.name.trim())) {
      alert("Validation Error: Patient Name must contain only alphabets and spaces (no numbers or special characters).");
      return;
    }
    if (newPatient.age == null || !/^\d+$/.test(String(newPatient.age).trim()) || Number(newPatient.age) < 1 || Number(newPatient.age) > 120) {
      alert("Validation Error: Age must contain only numbers between 1 and 120.");
      return;
    }
    if (newPatient.weight_kg != null && String(newPatient.weight_kg).trim() !== "" && (!/^\d+(\.\d+)?$/.test(String(newPatient.weight_kg).trim()) || Number(newPatient.weight_kg) <= 0)) {
      alert("Validation Error: Weight must contain only valid numbers (kg).");
      return;
    }
    if (newPatient.height_cm != null && String(newPatient.height_cm).trim() !== "" && (!/^\d+(\.\d+)?$/.test(String(newPatient.height_cm).trim()) || Number(newPatient.height_cm) <= 0)) {
      alert("Validation Error: Height must contain only valid numbers (cm).");
      return;
    }
    if (newPatient.bp_systolic != null && String(newPatient.bp_systolic).trim() !== "" && (!/^\d+$/.test(String(newPatient.bp_systolic).trim()) || Number(newPatient.bp_systolic) <= 0)) {
      alert("Validation Error: Systolic blood pressure must contain only numbers.");
      return;
    }
    if (newPatient.bp_diastolic != null && String(newPatient.bp_diastolic).trim() !== "" && (!/^\d+$/.test(String(newPatient.bp_diastolic).trim()) || Number(newPatient.bp_diastolic) <= 0)) {
      alert("Validation Error: Diastolic blood pressure must contain only numbers.");
      return;
    }

    try {
      setLoading(true);
      setErrorMsg("");
      if (newPatient.consent_status !== "Granted") {
        throw new Error("Explicit genetic-data consent is required before creating a clinical case.");
      }

      const res = await apiFetch("/api/cds/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newPatient)
      }, token);

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Failed to create patient");
      }

      const created = await res.json();
      setSuccessMsg(`Patient ${created.name} successfully registered.`);
      await fetchPatients();
      setActivePatientId(created.id);
      setActiveStage("protocol");
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCaseStatusChange = async (patientId, status) => {
    const reason = status === "Cancelled" ? window.prompt("Enter the cancellation reason:") : null;
    if (status === "Cancelled" && !reason?.trim()) return;
    try {
      const res = await apiFetch(`/api/cds/patients/${patientId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason: reason?.trim() || null }),
      }, token);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.detail || "Unable to update case status");
      }
      setPatients((current) => current.map((patient) =>
        patient.id === patientId ? { ...patient, status } : patient
      ));
      if (patientId === activePatientId) {
        setActivePatient((current) => current ? { ...current, status } : current);
      }
      setSuccessMsg(`Case status updated to ${status}.`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // Filtered patients list
  const filteredPatients = patients.filter((p) => {
    const matchesSpec = specialtyFilter === "all" || p.specialty_id === specialtyFilter;
    const matchesStatus = statusFilter === "all" || p.status === statusFilter;
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      (p.name || "").toLowerCase().includes(q) ||
      (p.mrn || "").toLowerCase().includes(q) ||
      (p.current_drug || "").toLowerCase().includes(q) ||
      (p.primary_diagnosis || "").toLowerCase().includes(q);
    return matchesSpec && matchesStatus && matchesSearch;
  });

  return (
    <div className="cds-suite-container">
      {/* ── Top Clinical Header Bar ── */}
      <div className="cds-top-bar">
        <div className="cds-patient-quick-badge">
          <div className="cds-patient-avatar">
            {activePatient?.name ? activePatient.name[0] : "P"}
          </div>
          <div className="cds-patient-info-block">
            <h3>
              {activePatient?.name || "Select Patient Case"}
              {activePatient?.urgency_tier === "STAT" && (
                <span className="cds-badge cds-badge-danger">STAT · CLASS A</span>
              )}
              {activePatient?.urgency_tier === "Expedited" && (
                <span className="cds-badge cds-badge-warning">EXPEDITED</span>
              )}
              {activePatient?.urgency_tier === "Routine" && (
                <span className="cds-badge cds-badge-blue">ROUTINE</span>
              )}
            </h3>
            <p className="cds-patient-meta-text">
              MRN: <strong>{activePatient?.mrn || "N/A"}</strong> · {activePatient?.age}yo{" "}
              {activePatient?.gender} · Speciality:{" "}
              <strong>{(activePatient?.specialty_id || "General").toUpperCase()}</strong> · Current Regimen:{" "}
              <strong>{activePatient?.current_drug || "None"}</strong>
            </p>
          </div>
        </div>

        <div className="cds-top-actions">
          {/* Patient Quick Selector */}
          <select
            className="cds-select"
            value={activePatientId}
            onChange={(e) => setActivePatientId(e.target.value)}
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.mrn}) - {p.specialty_id}
              </option>
            ))}
          </select>

          <button
            className="cds-btn cds-btn-primary"
            onClick={handleRunCDSEvaluation}
            disabled={loading || !activePatientId}
          >
            <ShieldAlert size={16} />
            Run CDS Safety Engine
          </button>

          <button
            className="cds-btn cds-btn-secondary"
            onClick={() => setActiveStage("intake")}
          >
            <Plus size={16} />
            Admit Patient
          </button>
        </div>
      </div>

      {/* ── Alert Messages ── */}
      {errorMsg && (
        <div className="cds-alert-hero danger" style={{ padding: "12px 18px", marginBottom: "16px" }}>
          <div className="cds-alert-icon">
            <AlertTriangle size={20} />
          </div>
          <div className="cds-alert-content">
            <h4>Clinical Warning</h4>
            <p>{errorMsg}</p>
          </div>
        </div>
      )}

      {successMsg && (
        <div className="cds-alert-hero success" style={{ padding: "12px 18px", marginBottom: "16px" }}>
          <div className="cds-alert-icon">
            <CheckCircle2 size={20} />
          </div>
          <div className="cds-alert-content">
            <h4>Workflow Notification</h4>
            <p>{successMsg}</p>
          </div>
        </div>
      )}

      {/* ── Active Module Header (Pure White & Clean Clinical Title) ── */}
      <div className="cds-active-view-header">
        <div className="cds-view-header-left">
          <h2 className="cds-view-title">
            {STAGES.find((s) => s.id === activeStage)?.label || "Clinical CDS Suite"}
          </h2>
          <p className="cds-view-desc">
            {activeStage === "census" && "Hospital Caseload Census & STAT Urgency Triage"}
            {activeStage === "intake" && "Patient Demographics, Clinical Indication & Consent"}
            {activeStage === "protocol" && "Diagnostic Testing Protocol & Target Gene Selection"}
            {activeStage === "labs" && "Laboratory Biomarkers & Organ Function Profiles"}
            {activeStage === "cds" && "Pharmacogenomic Decision Support & Phenoconversion Engine"}
            {activeStage === "signoff" && "Prescriber Electronic Sign-Off & Verification (21 CFR Part 11)"}
            {activeStage === "reports" && "Clinical Consult Note & Patient Portable Wallet Card"}
            {activeStage === "audit" && "Clinical Decision Surveillance & Immutable Audit Trail"}
          </p>
        </div>
      </div>

      {/* ── STAGE 1: TRIAGE & CENSUS ── */}
      {activeStage === "census" && (
        <div>
          {/* Quick Metrics Bar */}
          <div className="cds-metrics-grid">
            <div className="cds-metric-card">
              <span className="cds-metric-label">Hospital Caseload Census</span>
              <span className="cds-metric-val">{patients.length} Cases</span>
              <span className="cds-metric-sub">PostgreSQL pgx_platform</span>
            </div>

            <div className="cds-metric-card">
              <span className="cds-metric-label">Class A Hard Stop Alerts</span>
              <span className="cds-metric-val" style={{ color: "var(--cds-danger)" }}>
                {patients.filter((p) => p.urgency_tier === "STAT" || p.current_drug === "Capecitabine").length} Critical
              </span>
              <span className="cds-metric-sub">Black Box Contraindications</span>
            </div>

            <div className="cds-metric-card">
              <span className="cds-metric-label">Active Diagnostic Protocols</span>
              <span className="cds-metric-val" style={{ color: "var(--cds-primary-blue)" }}>
                {patients.filter((p) => (p.selected_test_ids || []).length > 0).length} Orders
              </span>
              <span className="cds-metric-sub">LOINC Standardized Panels</span>
            </div>

            <div className="cds-metric-card">
              <span className="cds-metric-label">Clinician Sign-off Status</span>
              <span className="cds-metric-val" style={{ color: "var(--cds-success)" }}>
                {patients.filter((p) => p.latest_evaluation_id).length} Completed
              </span>
              <span className="cds-metric-sub">Advisory Decision Recorded</span>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="cds-filter-bar">
            <div className="cds-pill-filters">
              <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--cds-text-muted)" }}>
                SPECIALTY:
              </span>
              {["all", "diabetes", "cardiology", "oncology", "nephrology", "psychiatry"].map(
                (spec) => (
                  <button
                    key={spec}
                    className={`cds-filter-pill ${specialtyFilter === spec ? "active" : ""}`}
                    onClick={() => setSpecialtyFilter(spec)}
                  >
                    {spec.toUpperCase()}
                  </button>
                )
              )}
            </div>

            <div style={{ display: "flex", gap: "10px" }}>
              <select
                className="cds-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter cases by status"
              >
                <option value="all">ALL STATUS</option>
                <option value="Active">ACTIVE</option>
                <option value="In progress">IN PROGRESS</option>
                <option value="Awaiting consent">AWAITING CONSENT</option>
                <option value="Awaiting results">AWAITING RESULTS</option>
                <option value="Ready for review">READY FOR REVIEW</option>
                <option value="Signed off">SIGNED OFF</option>
                <option value="Cancelled">CANCELLED</option>
              </select>
              <input
                type="text"
                className="cds-search-input"
                placeholder="Search patient name, MRN, drug, or gene..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Cases Grid */}
          <div className="cds-cases-grid">
            {filteredPatients.map((p) => {
              const isSelected = p.id === activePatientId;
              return (
                <div
                  key={p.id}
                  className={`cds-case-card ${isSelected ? "active-selected" : ""}`}
                  onClick={() => setActivePatientId(p.id)}
                >
                  <div className="cds-case-header">
                    <div>
                      <h4 className="cds-case-name">{p.name}</h4>
                      <p className="cds-case-sub">
                        MRN: {p.mrn} · {p.age}yo {p.gender}
                      </p>
                    </div>
                    {p.urgency_tier === "STAT" ? (
                      <span className="cds-badge cds-badge-danger">STAT</span>
                    ) : p.urgency_tier === "Expedited" ? (
                      <span className="cds-badge cds-badge-warning">EXPEDITED</span>
                    ) : (
                      <span className="cds-badge cds-badge-blue">ROUTINE</span>
                    )}
                  </div>

                  <div className="cds-case-body">
                    <div className="cds-case-row">
                      <span>Primary Indication:</span>
                      <strong>{p.specialty_id.toUpperCase()}</strong>
                    </div>
                    <div className="cds-case-row">
                      <span>Current Drug:</span>
                      <strong>{p.current_drug}</strong>
                    </div>
                    <div className="cds-case-row">
                      <span>Genomic Biomarker:</span>
                      <span style={{ color: "var(--cds-primary-blue)", fontWeight: 700 }}>
                        {p.gene} {p.genotype}
                      </span>
                    </div>
                    <div className="cds-case-row">
                      <span>Lab Biomarkers:</span>
                      <span>{p.lab_count || 0} values recorded</span>
                    </div>
                    <div className="cds-case-row">
                      <span>Case status:</span>
                      <select
                        className="cds-select"
                        value={p.status || "Active"}
                        onChange={(e) => {
                          e.stopPropagation();
                          handleCaseStatusChange(p.id, e.target.value);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Update status for ${p.name}`}
                      >
                        <option value="Active">Active</option>
                        <option value="In progress">In progress</option>
                        <option value="Awaiting consent">Awaiting consent</option>
                        <option value="Awaiting results">Awaiting results</option>
                        <option value="Ready for review">Ready for review</option>
                        <option value="Signed off">Signed off</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>
                  </div>

                  <div className="cds-case-actions">
                    <button
                      className="cds-btn cds-btn-primary cds-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePatientId(p.id);
                        handleRunCDSEvaluation();
                      }}
                    >
                      <ShieldAlert size={14} /> Evaluate CDS
                    </button>
                    <button
                      className="cds-btn cds-btn-secondary cds-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePatientId(p.id);
                        setActiveStage("labs");
                      }}
                    >
                      <Dna size={14} /> Labs ({p.lab_count || 0})
                    </button>
                    <button
                      className="cds-btn cds-btn-secondary cds-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePatientId(p.id);
                        setActiveStage("reports");
                      }}
                    >
                      <FileText size={14} /> Consult
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── STAGE 2: INTAKE & CONSENT ── */}
      {activeStage === "intake" && (
        <div className="cds-card">
          <div className="cds-card-title">
            <span>Stage 2 · Patient Demographics, Clinical Context & Consent</span>
            <span className="cds-badge cds-badge-blue">CLINICAL REGISTRATION</span>
          </div>

          <form onSubmit={handleCreatePatient}>
            <h5 style={{ margin: "16px 0 8px", color: "var(--cds-text-blue)" }}>
              1. Demographics & Attending Team
            </h5>
            <div className="cds-form-grid">
              <div className="cds-form-group">
                <label>Full Patient Name *</label>
                <input
                  type="text"
                  className="cds-input"
                  required
                  value={newPatient.name}
                  onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })}
                  placeholder="e.g. John Doe"
                />
              </div>

              <div className="cds-form-group">
                <label>Medical Record Number (MRN)</label>
                <input
                  type="text"
                  className="cds-input"
                  value={newPatient.mrn}
                  onChange={(e) => setNewPatient({ ...newPatient, mrn: e.target.value })}
                  placeholder="Leave empty for auto-generated"
                />
              </div>

              <div className="cds-form-group">
                <label>Age & Gender</label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    type="number"
                    className="cds-input"
                    style={{ width: "80px" }}
                    value={newPatient.age}
                    onChange={(e) => setNewPatient({ ...newPatient, age: parseInt(e.target.value) || 0 })}
                  />
                  <select
                    className="cds-select"
                    value={newPatient.gender}
                    onChange={(e) => setNewPatient({ ...newPatient, gender: e.target.value })}
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="cds-form-group">
                <label>Specialty Service</label>
                <select
                  className="cds-select"
                  value={newPatient.specialty_id}
                  onChange={(e) => setNewPatient({ ...newPatient, specialty_id: e.target.value })}
                >
                  <option value="diabetes">Diabetes & Endocrinology</option>
                  <option value="cardiology">Cardiology & Vascular</option>
                  <option value="oncology">Oncology (Fluoropyrimidines / DPYD)</option>
                  <option value="nephrology">Nephrology & Renal Medicine</option>
                  <option value="psychiatry">Psychiatry & Neurology</option>
                </select>
              </div>
            </div>

            <h5 style={{ margin: "20px 0 8px", color: "var(--cds-text-blue)" }}>
              2. Vitals & Organ Clearance Baselines
            </h5>
            <div className="cds-form-grid">
              <div className="cds-form-group">
                <label>Weight (kg) & Height (cm)</label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    type="number"
                    step="0.1"
                    className="cds-input"
                    placeholder="Weight kg"
                    value={newPatient.weight_kg}
                    onChange={(e) => setNewPatient({ ...newPatient, weight_kg: parseFloat(e.target.value) || 0 })}
                  />
                  <input
                    type="number"
                    className="cds-input"
                    placeholder="Height cm"
                    value={newPatient.height_cm}
                    onChange={(e) => setNewPatient({ ...newPatient, height_cm: parseFloat(e.target.value) || 0 })}
                  />
                </div>
              </div>

              <div className="cds-form-group">
                <label>Blood Pressure (Systolic / Diastolic)</label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    type="number"
                    className="cds-input"
                    placeholder="Sys"
                    value={newPatient.bp_systolic}
                    onChange={(e) => setNewPatient({ ...newPatient, bp_systolic: parseInt(e.target.value) || 0 })}
                  />
                  <input
                    type="number"
                    className="cds-input"
                    placeholder="Dia"
                    value={newPatient.bp_diastolic}
                    onChange={(e) => setNewPatient({ ...newPatient, bp_diastolic: parseInt(e.target.value) || 0 })}
                  />
                </div>
              </div>

              <div className="cds-form-group">
                <label>Urgency Tier</label>
                <select
                  className="cds-select"
                  value={newPatient.urgency_tier}
                  onChange={(e) => setNewPatient({ ...newPatient, urgency_tier: e.target.value })}
                >
                  <option value="Routine">Routine - Pre-emptive or Maintenance</option>
                  <option value="Expedited">Expedited - Dose Escalation / Interaction</option>
                  <option value="STAT">STAT - Class A Drug Waiting (e.g. Capecitabine/Abacavir)</option>
                </select>
              </div>
            </div>

            <h5 style={{ margin: "20px 0 8px", color: "var(--cds-text-blue)" }}>
              3. Current Medication & Pharmacogenomic Profile
            </h5>
            <div className="cds-form-group" style={{ marginBottom: "12px" }}>
              <label>Medication reconciliation status</label>
              <select
                className="cds-select"
                value={newPatient.medication_reconciliation_status}
                onChange={(e) => setNewPatient({
                  ...newPatient,
                  medication_reconciliation_status: e.target.value,
                })}
              >
                <option value="not_recorded">Not recorded / needs review</option>
                <option value="no_current">No current medications</option>
                <option value="recorded">Medication list reviewed</option>
              </select>
            </div>
            <div className="cds-form-grid">
              <div className="cds-form-group">
                <label>Current Prescribed Drug *</label>
                <input
                  type="text"
                  className="cds-input"
                  required
                  value={newPatient.current_drug}
                  onChange={(e) => setNewPatient({ ...newPatient, current_drug: e.target.value })}
                  placeholder="e.g. Metformin, Warfarin, Capecitabine, Lisinopril"
                />
              </div>

              <div className="cds-form-group">
                <label>Dose & Frequency</label>
                <input
                  type="text"
                  className="cds-input"
                  value={newPatient.current_dose}
                  onChange={(e) => setNewPatient({ ...newPatient, current_dose: e.target.value })}
                  placeholder="e.g. 1000 mg BID"
                />
              </div>

              <div className="cds-form-group">
                <label>Primary PGx Gene & Variant</label>
                <input
                  type="text"
                  className="cds-input"
                  value={newPatient.gene}
                  onChange={(e) => setNewPatient({ ...newPatient, gene: e.target.value })}
                  placeholder="e.g. DPYD, OCT1, CYP2C9, CYP2D6"
                />
              </div>

              <div className="cds-form-group">
                <label>Genotype & Predicted Phenotype</label>
                <input
                  type="text"
                  className="cds-input"
                  value={newPatient.genotype}
                  onChange={(e) => setNewPatient({ ...newPatient, genotype: e.target.value })}
                  placeholder="e.g. *1/*2A (Intermediate Metabolizer)"
                />
              </div>
            </div>

            <h5 style={{ margin: "20px 0 8px", color: "var(--cds-text-blue)" }}>
              4. Mandatory Consent Gates (Safety Principle 8)
            </h5>
            <div style={{ background: "var(--cds-bg-subtle-blue)", padding: "14px", borderRadius: "8px", marginBottom: "16px" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.85rem", marginBottom: "8px" }}>
                <input
                  type="checkbox"
                  checked={newPatient.consent_status === "Granted"}
                  onChange={(e) => setNewPatient({
                    ...newPatient,
                    consent_status: e.target.checked ? "Granted" : "Pending",
                  })}
                  required
                />
                <strong>Germline PGx Testing Consent:</strong> Patient has received pre-test counseling and agreed to pharmacogenomic profiling.
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.85rem", marginBottom: "8px" }}>
                <input type="checkbox" defaultChecked required />
                <strong>EHR Data Storage & Clinical Decision Support:</strong> Layered variant and phenoconversion records will be maintained in the unified database.
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.85rem" }}>
                <input type="checkbox" defaultChecked />
                <strong>Secondary Findings Policy:</strong> Analysis is restricted strictly to ordered pharmacogenomic genes per CPIC/DPWG guidelines.
              </label>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                className="cds-btn cds-btn-secondary"
                onClick={() => setActiveStage("census")}
              >
                Cancel
              </button>
              <button type="submit" className="cds-btn cds-btn-primary" disabled={loading}>
                <CheckCircle2 size={16} /> Admit Patient & Save to Database
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── STAGE 3 & 4: MULTI-SPECIALTY DIAGNOSTIC PROTOCOL ORDERING ── */}
      {activeStage === "protocol" && (
        <div className="cds-card">
          <div className="cds-card-title">
            <span>Stage 4 · Diagnostic Protocol & Multi-Specialty Panel Ordering</span>
            <span className="cds-badge cds-badge-blue">
              {activePatient?.name} ({activePatient?.mrn}) · {activePatient?.specialty_id?.toUpperCase()}
            </span>
          </div>

          <p style={{ fontSize: "0.85rem", color: "var(--cds-text-secondary)", marginBottom: "16px" }}>
            Select standardized laboratory biomarkers, organ clearance indicators, and pharmacogenomic
            alleles from the <strong>205 master clinical tests across 12 medical specialties</strong>.
            Ordered tests automatically populate the patient's lab sheet to record diagnostic values.
          </p>

          {activePatient?.current_drug === "Capecitabine" && (
            <div className="cds-alert-hero danger">
              <div className="cds-alert-icon">
                <AlertTriangle size={24} />
              </div>
              <div className="cds-alert-content">
                <h4>CLASS A PRE-TREATMENT CHECK REQUIRED</h4>
                <p>
                  Capecitabine is an FDA Boxed Warning fluoropyrimidine. DPYD genotype screening
                  (specifically <strong>DPYD*2A / c.1905+1G&gt;A</strong>) must be verified before first
                  dose administration to prevent lethal hematologic and gastrointestinal toxicities.
                </p>
              </div>
            </div>
          )}

          {/* Specialty Filter Navigation Pills & Search Bar */}
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "18px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
              <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--cds-text-main)", textTransform: "uppercase" }}>
                Select Medical Specialty ({MASTER_SPECIALTIES.length} Disciplines Available):
              </span>
              <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--cds-primary-blue)" }}>
                {(protocol.selected_test_ids || []).length} Diagnostic Tests Ordered
              </span>
            </div>

            {/* Specialty Pills */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              <button
                type="button"
                className={`quick-chip ${protocolSpecialtyFilter === "all" ? "active" : ""}`}
                style={{
                  padding: "6px 12px",
                  borderRadius: "20px",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
                onClick={() => setProtocolSpecialtyFilter("all")}
              >
                All Tests ({MASTER_DIAGNOSTIC_TESTS.length})
              </button>
              {MASTER_SPECIALTIES.map((spec) => {
                const count = MASTER_DIAGNOSTIC_TESTS.filter((t) => t.specialty_id === spec.id).length;
                const isCurrent = protocolSpecialtyFilter === spec.id;
                const isPatientSpec = (activePatient?.specialty_id || "").toLowerCase() === spec.id.toLowerCase();
                return (
                  <button
                    key={spec.id}
                    type="button"
                    className={`quick-chip ${isCurrent ? "active" : ""}`}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "20px",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: isCurrent ? "1.5px solid var(--cds-primary-blue)" : isPatientSpec ? "1.5px solid #059669" : "1px solid #e2e8f0",
                      background: isCurrent ? "var(--cds-primary-blue)" : isPatientSpec ? "#ecfdf5" : "#ffffff",
                      color: isCurrent ? "#ffffff" : isPatientSpec ? "#059669" : "#334155",
                    }}
                    onClick={() => setProtocolSpecialtyFilter(spec.id)}
                  >
                    {isPatientSpec ? `★ ${spec.name} (${count})` : `${spec.name} (${count})`}
                  </button>
                );
              })}
            </div>

            {/* Search and Quick Selection Actions */}
            <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", marginTop: "4px" }}>
              <div style={{ flex: "1 1 280px", position: "relative" }}>
                <Search size={16} style={{ position: "absolute", left: "10px", top: "10px", color: "#94a3b8" }} />
                <input
                  type="text"
                  className="cds-input"
                  style={{ paddingLeft: "32px", width: "100%" }}
                  placeholder="Filter tests by name, LOINC code, or clinical category..."
                  value={protocolSearchQuery}
                  onChange={(e) => setProtocolSearchQuery(e.target.value)}
                />
              </div>

              <button
                type="button"
                className="cds-btn cds-btn-secondary cds-btn-sm"
                onClick={() => {
                  const spec = activePatient?.specialty_id || "diabetes";
                  const specTests = MASTER_DIAGNOSTIC_TESTS.filter((t) => t.specialty_id === spec).map((t) => t.id);
                  const currentIds = protocol.selected_test_ids || [];
                  const combined = Array.from(new Set([...currentIds, ...specTests]));
                  toggleProtocolTest(combined[0]); // trigger update
                  setProtocol((prev) => ({ ...prev, selected_test_ids: combined }));
                }}
              >
                ⚡ Select Patient's Specialty Panel
              </button>

              {(protocol.selected_test_ids || []).length > 0 && (
                <button
                  type="button"
                  className="cds-btn cds-btn-secondary cds-btn-sm"
                  style={{ color: "#dc2626" }}
                  onClick={() => setProtocol((prev) => ({ ...prev, selected_test_ids: [] }))}
                >
                  Clear Selection
                </button>
              )}
            </div>
          </div>

          {/* Test Cards Grid */}
          <div className="cds-form-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", maxHeight: "560px", overflowY: "auto", padding: "4px" }}>
            {MASTER_DIAGNOSTIC_TESTS
              .filter((test) => {
                if (protocolSpecialtyFilter !== "all" && test.specialty_id !== protocolSpecialtyFilter) {
                  return false;
                }
                if (protocolSearchQuery.trim()) {
                  const q = protocolSearchQuery.trim().toLowerCase();
                  return (
                    test.name.toLowerCase().includes(q) ||
                    (test.loinc_code || "").toLowerCase().includes(q) ||
                    (test.description || "").toLowerCase().includes(q) ||
                    (test.specialty_id || "").toLowerCase().includes(q)
                  );
                }
                return true;
              })
              .map((test) => {
                const isSelected = (protocol.selected_test_ids || []).includes(test.id);
                return (
                  <div
                    key={test.id}
                    style={{
                      border: isSelected ? "2px solid var(--cds-primary-blue)" : "1px solid var(--cds-border-light)",
                      background: isSelected ? "var(--cds-bg-subtle-blue)" : "#ffffff",
                      borderRadius: "10px",
                      padding: "12px",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between"
                    }}
                    onClick={() => toggleProtocolTest(test.id)}
                  >
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "6px" }}>
                        <span className="cds-badge cds-badge-neutral">{test.loinc_code || "LOINC N/A"}</span>
                        <span className={`cds-badge ${isSelected ? "cds-badge-blue" : "cds-badge-neutral"}`}>
                          {test.specialty_id}
                        </span>
                      </div>
                      <strong style={{ fontSize: "0.88rem", color: "var(--cds-text-main)", display: "block", marginBottom: "4px" }}>
                        {test.name}
                      </strong>
                      <div style={{ fontSize: "0.76rem", color: "#64748b" }}>
                        Ref: {test.reference_low != null && test.reference_high != null ? `${test.reference_low} - ${test.reference_high} ${test.unit || ""}` : (test.unit ? `Unit: ${test.unit}` : "Standard Protocol")}
                      </div>
                      {test.description && (
                        <div style={{ fontSize: "0.75rem", color: "#475569", marginTop: "4px", fontStyle: "italic" }}>
                          {test.description}
                        </div>
                      )}
                    </div>
                    <div style={{ marginTop: "10px", display: "flex", justifyContent: "flex-end" }}>
                      <span style={{ fontSize: "0.78rem", fontWeight: 700, color: isSelected ? "var(--cds-primary-blue)" : "var(--cds-text-muted)" }}>
                        {isSelected ? "✓ INCLUDED IN PROTOCOL" : "+ CLICK TO ADD"}
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "20px", borderTop: "1px solid #e2e8f0", paddingTop: "14px" }}>
            <span style={{ fontSize: "0.85rem", color: "#475569" }}>
              Total Ordered: <strong>{(protocol.selected_test_ids || []).length}</strong> diagnostic biomarkers
            </span>
            <button
              className="cds-btn cds-btn-primary"
              onClick={() => {
                // Ensure ordered tests are reflected in labResults
                const currentTestIds = protocol.selected_test_ids || [];
                const existingLabIds = labResults.map((l) => l.test_id);
                const missingTests = MASTER_DIAGNOSTIC_TESTS.filter(
                  (t) => currentTestIds.includes(t.id) && !existingLabIds.includes(t.id)
                );
                if (missingTests.length > 0) {
                  const newLabs = missingTests.map((t) => ({
                    test_id: t.id,
                    test_name: t.name,
                    specialty_id: t.specialty_id,
                    loinc: t.loinc_code || "N/A",
                    value: "",
                    unit: t.unit || "",
                    flag: "Normal",
                    baseline: t.reference_low != null && t.reference_high != null ? `${t.reference_low} - ${t.reference_high}` : "Normal",
                    target: t.description || "Therapeutic Range",
                    test_date: new Date().toISOString().slice(0, 10),
                  }));
                  setLabResults((prev) => [...prev, ...newLabs]);
                }
                setActiveStage("labs");
              }}
            >
              Proceed to Stage 5: Enter Lab Biomarkers →
            </button>
          </div>
        </div>
      )}

      {/* ── STAGE 5: LAB ENTRY & BIOMARKERS ── */}
      {activeStage === "labs" && (
        <div className="cds-card">
          <div className="cds-card-title">
            <span>Stage 5 · Laboratory Values & Pharmacogenomics Genotype Entry</span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                className="cds-btn cds-btn-primary cds-btn-sm"
                onClick={handleSaveLabs}
                disabled={loading}
              >
                <CheckCircle2 size={14} /> Save Labs to Database
              </button>
            </div>
          </div>

          <p style={{ fontSize: "0.85rem", color: "var(--cds-text-secondary)", marginBottom: "16px" }}>
            Safety Principle 1: <strong>Missing is never normal.</strong> Enter objective quantitative values
            for ordered biomarkers. Automated flag computation triggers dynamically based on reference intervals.
          </p>

          {/* Quick Add Any Diagnostic Test Dropdown */}
          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", padding: "12px", borderRadius: "8px", marginBottom: "16px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#334155" }}>
              + Add Diagnostic Test from Catalog ({MASTER_DIAGNOSTIC_TESTS.length} available):
            </span>
            <select
              className="cds-select"
              style={{ flex: "1 1 300px", padding: "6px 10px" }}
              value={addTestSelectId}
              onChange={(e) => setAddTestSelectId(e.target.value)}
            >
              <option value="">Select test to add to patient lab sheet...</option>
              {MASTER_DIAGNOSTIC_TESTS.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.specialty_id}] {t.name} (LOINC: {t.loinc_code || "N/A"})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="cds-btn cds-btn-secondary cds-btn-sm"
              disabled={!addTestSelectId}
              onClick={() => handleAddTestToLabs(addTestSelectId)}
            >
              + Add Test to Lab Sheet
            </button>
          </div>

          <div className="cds-table-wrapper">
            <table className="cds-table">
              <thead>
                <tr>
                  <th>Test Name</th>
                  <th>Specialty</th>
                  <th>LOINC</th>
                  <th>Recorded Value *</th>
                  <th>Units</th>
                  <th>Flag (Auto-Computed)</th>
                  <th>Reference Interval</th>
                  <th>Collection Date</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {labResults.length === 0 ? (
                  <tr>
                    <td colSpan="9" style={{ textAlign: "center", padding: "24px" }}>
                      No laboratory results loaded. Select protocol tests in Stage 4 or use the dropdown above.
                    </td>
                  </tr>
                ) : (
                  labResults.map((lab) => (
                    <tr key={lab.test_id}>
                      <td>
                        <strong>{lab.test_name}</strong>
                      </td>
                      <td>
                        <span className="cds-badge cds-badge-neutral">{lab.specialty_id || "general"}</span>
                      </td>
                      <td>
                        <span className="cds-badge cds-badge-neutral">{lab.loinc || "N/A"}</span>
                      </td>
                      <td>
                        <input
                          type="text"
                          className="cds-input"
                          style={{
                            width: "120px",
                            padding: "4px 8px",
                            border: lab.flag === "High" || lab.flag === "Critical" ? "1.5px solid #dc2626" : lab.flag === "Low" ? "1.5px solid #0284c7" : "1px solid #cbd5e1",
                            background: lab.flag === "High" || lab.flag === "Critical" ? "#fff5f5" : "#ffffff",
                            fontWeight: 600,
                          }}
                          value={lab.value || ""}
                          onChange={(e) => handleLabValueChange(lab.test_id, "value", e.target.value)}
                          placeholder="e.g. 1.2"
                        />
                      </td>
                      <td>{lab.unit || "—"}</td>
                      <td>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "2px 8px",
                            borderRadius: "12px",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            background:
                              lab.flag === "Critical" ? "#fef2f2" :
                              lab.flag === "High" ? "#fff7ed" :
                              lab.flag === "Low" ? "#f0f9ff" :
                              lab.flag === "Positive" ? "#f5f3ff" : "#ecfdf5",
                            color:
                              lab.flag === "Critical" ? "#dc2626" :
                              lab.flag === "High" ? "#ea580c" :
                              lab.flag === "Low" ? "#0284c7" :
                              lab.flag === "Positive" ? "#7c3aed" : "#059669",
                          }}
                        >
                          {lab.flag || "Normal"}
                        </span>
                      </td>
                      <td style={{ fontSize: "0.8rem", color: "#64748b" }}>{lab.baseline || "—"}</td>
                      <td>{lab.test_date || "Today"}</td>
                      <td>
                        <button
                          type="button"
                          style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: "0.8rem" }}
                          onClick={() => handleRemoveLabRow(lab.test_id)}
                          title="Remove test"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "20px" }}>
            <button
              className="cds-btn cds-btn-secondary"
              onClick={() => setActiveStage("protocol")}
            >
              ← Back to Protocol Ordering
            </button>
            <div style={{ display: "flex", gap: "10px" }}>
              <button
                className="cds-btn cds-btn-primary"
                onClick={handleSaveLabs}
                disabled={loading}
              >
                Save Lab Values ({labResults.length})
              </button>
              <button
                className="cds-btn cds-btn-primary"
                onClick={handleRunCDSEvaluation}
                disabled={loading}
              >
                Execute CDS Decision Support →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── STAGE 6 & 7: CLINICAL DECISION SUPPORT & PHENOCONVERSION ── */}
      {activeStage === "cds" && (
        <div>
          {/* Primary Alert Banner */}
          {evaluation ? (
            <div
              className={`cds-alert-hero ${
                evaluation.current_drug_status === "Contraindicated"
                  ? "danger"
                  : evaluation.current_drug_status === "Modify"
                  ? "warning"
                  : "success"
              }`}
            >
              <div className="cds-alert-icon">
                {evaluation.current_drug_status === "Contraindicated" ? (
                  <ShieldAlert size={28} />
                ) : (
                  <AlertTriangle size={28} />
                )}
              </div>
              <div className="cds-alert-content">
                <span className="cds-badge cds-badge-danger" style={{ marginBottom: "6px" }}>
                  PRIMARY CDS FINDING · {evaluation.specialty_id.toUpperCase()}
                </span>
                <h4>{evaluation.primary_reason}</h4>
                <p>
                  Status: <strong>{evaluation.current_drug_status}</strong> · Action:{" "}
                  <strong>{evaluation.current_drug_action}</strong>
                </p>
                <p style={{ marginTop: "4px", fontSize: "0.82rem" }}>
                  Rationale: {evaluation.current_drug_rationale}
                </p>
              </div>
            </div>
          ) : (
            <div className="cds-alert-hero warning">
              <div className="cds-alert-icon">
                <AlertTriangle size={24} />
              </div>
              <div className="cds-alert-content">
                <h4>Awaiting Clinical Decision Support Evaluation</h4>
                <p>Click "Run CDS Safety Engine" to synthesize pharmacogenomics, phenoconversion, and organ clearance rules.</p>
                <button
                  className="cds-btn cds-btn-primary cds-btn-sm"
                  style={{ marginTop: "8px" }}
                  onClick={handleRunCDSEvaluation}
                >
                  Run CDS Safety Engine Now
                </button>
              </div>
            </div>
          )}

          {/* Layered Architecture: Genotype vs Phenoconversion (Safety Principle 3) */}
          <div className="cds-card">
            <div className="cds-card-title">
              <span>Dual-Layered Pharmacogenomic Translation (Safety Principle 3)</span>
              <span className="cds-badge cds-badge-blue">CPIC & PHENOCONVERSION</span>
            </div>

            <div className="cds-dual-layer-grid">
              <div className="cds-layer-box">
                <div className="cds-layer-tag">Layer 1: Genotype-Predicted Phenotype</div>
                <h4 style={{ margin: "0 0 6px 0", color: "var(--cds-text-main)" }}>
                  {activePatient?.gene} {activePatient?.genotype}
                </h4>
                <p style={{ fontSize: "0.82rem", margin: 0, color: "var(--cds-text-secondary)" }}>
                  Baseline Predicted Activity: <strong>{activePatient?.phenotype || "Extensive / Normal"}</strong>
                </p>
                <p style={{ fontSize: "0.78rem", color: "var(--cds-text-muted)", marginTop: "4px" }}>
                  Source: CPIC Allele Translation Table (ClinPGx 2026 Release). Never overwritten.
                </p>
              </div>

              <div className="cds-layer-box" style={{ background: "#fffdf5", borderColor: "#fde68a" }}>
                <div className="cds-layer-tag" style={{ color: "var(--cds-warning)" }}>
                  Layer 2: Advisory Phenoconversion (Drug-Drug-Gene & Organ Function)
                </div>
                <h4 style={{ margin: "0 0 6px 0", color: "var(--cds-text-main)" }}>
                  Functional Activity Shift: {activePatient?.phenoconversion_flag ? "PHENOCONVERTED" : "Direct Match"}
                </h4>
                <p style={{ fontSize: "0.82rem", margin: 0, color: "var(--cds-text-secondary)" }}>
                  {activePatient?.clinical_implication || "Standard metabolic clearance without enzyme inhibition."}
                </p>
                <p style={{ fontSize: "0.78rem", color: "var(--cds-text-muted)", marginTop: "4px" }}>
                  eGFR Renal Staging: {labResults.find((l) => l.test_id.includes("egfr"))?.value || "Documented"} mL/min/1.73m²
                </p>
              </div>
            </div>
          </div>

          {/* Contributing Clinical Factors */}
          {evaluation?.contributing_factors && evaluation.contributing_factors.length > 0 && (
            <div className="cds-card">
              <div className="cds-card-title">
                <span>Contributing Clinical Biomarkers & Risk Factors</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "12px" }}>
                {evaluation.contributing_factors.map((f, i) => (
                  <div
                    key={i}
                    style={{
                      border: "1px solid var(--cds-border-blue)",
                      background: "var(--cds-bg-subtle-blue)",
                      borderRadius: "8px",
                      padding: "12px"
                    }}
                  >
                    <strong style={{ fontSize: "0.85rem", color: "var(--cds-text-main)" }}>
                      {f.factor || f.title}
                    </strong>
                    <p style={{ fontSize: "0.78rem", color: "var(--cds-text-secondary)", margin: "4px 0 0" }}>
                      {f.detail || f.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Ranked Evidence-Based Alternatives (Stage 8 Preparation) */}
          <div className="cds-card">
            <div className="cds-card-title">
              <span>Ranked Therapeutic Alternatives & Dosage Adjustments</span>
              <span className="cds-badge cds-badge-neutral">STAGE 7 & 8 SYNTHESIS</span>
            </div>

            <div className="cds-table-wrapper">
              <table className="cds-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Alternative Drug</th>
                    <th>Mechanism & Rationale</th>
                    <th>Recommended Starting Dose</th>
                    <th>Evidence Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {!evaluation?.ranked_alternatives || evaluation.ranked_alternatives.length === 0 ? (
                    <tr>
                      <td colSpan="5" style={{ textAlign: "center", padding: "20px" }}>
                        Run CDS Safety Engine to generate ranked alternatives.
                      </td>
                    </tr>
                  ) : (
                    evaluation.ranked_alternatives.map((alt, idx) => (
                      <tr key={idx}>
                        <td>
                          <span className="cds-badge cds-badge-blue">#{alt.rank || idx + 1}</span>
                        </td>
                        <td>
                          <strong>{alt.drug}</strong>
                          <div style={{ fontSize: "0.75rem", color: "var(--cds-text-muted)" }}>
                            {alt.class || "Therapeutic Alternative"}
                          </div>
                        </td>
                        <td>
                          <div>{alt.rationale || alt.reason}</div>
                          {alt.benefit && (
                            <div style={{ fontSize: "0.75rem", color: "var(--cds-success)", marginTop: "2px" }}>
                              Benefit: {alt.benefit}
                            </div>
                          )}
                        </td>
                        <td>
                          <strong>{alt.dose || alt.starting_dose || "Standard Titration"}</strong>
                        </td>
                        <td>
                          <span className="cds-badge cds-badge-neutral">
                            {alt.evidence || "CPIC Level A / FDA"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "20px", gap: "10px" }}>
              <button
                className="cds-btn cds-btn-primary"
                onClick={() => setActiveStage("signoff")}
              >
                Proceed to Stage 8: Clinician Sign-off →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── STAGE 8: CLINICIAN REVIEW & SIGN-OFF ── */}
      {activeStage === "signoff" && (
        <div className="cds-card">
          <div className="cds-card-title">
            <span>Stage 8 · Prescriber Clinical Sign-Off & Verification (Safety Principle 2)</span>
            <span className="cds-badge cds-badge-warning">LEGAL ADVISORY GATE</span>
          </div>

          <div style={{ background: "var(--cds-bg-subtle-blue)", padding: "14px", borderRadius: "8px", marginBottom: "18px" }}>
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--cds-text-secondary)" }}>
              Authority: <strong>The workflow recommends; the prescriber decides.</strong> Per Safety
              Principle 2, automated CDS guidance is advisory. Prescribing decisions require the review
              and digital signature of a licensed prescriber.
            </p>
          </div>

          <div className="cds-form-grid">
            <div className="cds-form-group">
              <label>Prescriber Decision</label>
              <select
                className="cds-select"
                value={decisionPayload.physician_decision}
                onChange={(e) => setDecisionPayload({ ...decisionPayload, physician_decision: e.target.value })}
              >
                <option value="Approved">Accept CDS Recommendation (Adopt Alternative / Adjust Dose)</option>
                <option value="Modified">Modify Recommended Therapy (Documented Clinical Adjustment)</option>
                <option value="Overridden">Override Recommendation (Documented Clinical Justification)</option>
              </select>
            </div>

            <div className="cds-form-group">
              <label>Licensed Prescriber / Clinician Name *</label>
              <input
                type="text"
                className="cds-input"
                required
                value={decisionPayload.prescriber_name}
                onChange={(e) => setDecisionPayload({ ...decisionPayload, prescriber_name: e.target.value })}
              />
            </div>
          </div>

          <div className="cds-form-group" style={{ marginBottom: "16px" }}>
            <label>Prescriber Clinical Notes & Titration Schedule</label>
            <textarea
              className="cds-textarea"
              rows="4"
              value={decisionPayload.notes}
              onChange={(e) => setDecisionPayload({ ...decisionPayload, notes: e.target.value })}
              placeholder="Document reason for therapy switch, starting dose, electrolyte monitoring schedule, or override rationale..."
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--cds-text-muted)" }}>
              Digital timestamp will be permanently logged to clinical_audit_logs.
            </span>

            <div style={{ display: "flex", gap: "10px" }}>
              <button
                className="cds-btn cds-btn-secondary"
                onClick={() => setActiveStage("cds")}
              >
                ← Back to CDS
              </button>
              <button
                className="cds-btn cds-btn-primary"
                onClick={handleSignOff}
                disabled={loading}
              >
                <Lock size={14} /> Commit Digital Signature & Proceed to Reports
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── STAGE 9: EHR CONSULT REPORT & WALLET CARD ── */}
      {activeStage === "reports" && (
        <div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginBottom: "16px" }}>
            <button
              className="cds-btn cds-btn-primary"
              onClick={() => window.print()}
            >
              <Printer size={15} /> Print / Save PDF
            </button>
            <button
              className="cds-btn cds-btn-secondary"
              onClick={() => {
                navigator.clipboard.writeText(consultNoteText);
                setSuccessMsg("Consultation note copied to clipboard.");
              }}
            >
              <ClipboardList size={15} /> Copy Note Text
            </button>
            <button className="cds-action-btn" onClick={handleExportFHIR}>
              <Download size={15} />
              <span>Export FHIR Bundle</span>
            </button>
          </div>

          {/* Interactive Patient PGx Wallet Card */}
          <div className="cds-wallet-card-shell">
            <div className="cds-wallet-header">
              <div className="cds-wallet-title">MEDICATION SAFETY & GENOMICS CARD</div>
              <div className="cds-wallet-chip" />
            </div>

            <div className="cds-wallet-pt-name">{walletCardData?.patientName || activePatient?.name}</div>
            <div className="cds-wallet-row">
              <span>MRN: {walletCardData?.mrn || activePatient?.mrn}</span>
              <span>DOB: {walletCardData?.dob || activePatient?.date_of_birth}</span>
            </div>

            <div className="cds-wallet-row">
              <span>Allergies: {walletCardData?.bloodTypeAllergies || activePatient?.allergies}</span>
              <span>Gene: {activePatient?.gene} {activePatient?.genotype}</span>
            </div>

            {walletCardData?.primaryWarning && (
              <div className="cds-wallet-alert-box">
                <div className="cds-wallet-alert-title">CRITICAL PHARMACOGENOMIC WARNING:</div>
                <div className="cds-wallet-alert-desc">{walletCardData.primaryWarning}</div>
              </div>
            )}

            <div className="cds-wallet-qr-code">
              <span style={{ fontSize: "0.7rem", color: "#94a3b8" }}>
                Verification ID: <strong>{walletCardData?.verificationHash || "SEC-09827361"}</strong>
              </span>
              <div className="cds-qr-block">
                <QRCodeSVG value={walletCardData?.qrPayload || walletCardData?.verificationHash || "PHARMASAFE-PGX"} size={80} level="M" />
              </div>
            </div>
          </div>

          {/* Clinical Consult Note Document */}
          <div className="cds-doc-container">
            <div className="cds-doc-header">
              <div>
                <h3 style={{ margin: 0, fontSize: "1.25rem", color: "var(--cds-text-main)" }}>
                  PharmaSpec CDS™ Clinical Pharmacotherapy Consultation
                </h3>
                <span style={{ fontSize: "0.8rem", color: "var(--cds-text-muted)" }}>
                  Department of Precision Pharmacotherapy & Genomic Decision Support
                </span>
              </div>
              <span className="cds-badge cds-badge-blue">EHR CLINICAL RECORD</span>
            </div>

            <div className="cds-doc-body">
              <pre>{consultNoteText || "Generating formal EHR consultation document..."}</pre>
            </div>
          </div>
        </div>
      )}

      {/* ── STAGE 10: AUDIT LOG & COMPLIANCE HISTORY ── */}
      {activeStage === "audit" && (
        <div className="cds-card">
          <div className="cds-card-title">
            <span>Stage 10 · Regulatory Audit Trail & Continuous Surveillance</span>
            <span className="cds-badge cds-badge-neutral">21 CFR PART 11 / GDPR</span>
          </div>

          <p style={{ fontSize: "0.85rem", color: "var(--cds-text-secondary)", marginBottom: "16px" }}>
            Immutable chronological ledger documenting every clinical trigger, lab entry, CDS engine
            run, prescriber override, and consult generation.
          </p>

          <div className="cds-table-wrapper">
            <table className="cds-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Action</th>
                  <th>User / Prescriber</th>
                  <th>Clinical Details</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan="4" style={{ textAlign: "center", padding: "20px" }}>
                      No audit events recorded for this patient.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{log.timestamp}</td>
                      <td>
                        <span className="cds-badge cds-badge-blue">{log.action}</span>
                      </td>
                      <td>
                        <strong>{log.user_name || "System Orchestrator"}</strong>
                      </td>
                      <td>{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
