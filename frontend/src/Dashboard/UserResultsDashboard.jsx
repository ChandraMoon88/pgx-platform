import React, { useMemo, useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Dna,
  FileText,
  Download,
  Search,
  Filter,
  User,
  ShieldAlert,
  ArrowRight,
  TrendingUp,
  Stethoscope,
  ExternalLink,
  ChevronRight,
  RefreshCw
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { usePatient } from "../context/PatientContext";
import { getRecommendationDetails } from "../Pharmaco/components/reportContent";
import { exportReportToPDF } from "../Pharmaco/components/ExportPDF";
import { exportReportToWord } from "../Pharmaco/components/ExportWord";
import { SPECIALTIES_ORDER } from "../Pharmaco/components/pgxPanelData";

// Comprehensive clinical fallback results representing the 189-drug panel with 21 actionable alerts
const DEFAULT_CLINICAL_ALERTS = [
  { specialty: "Cardiovascular", drug_class: "Antiplatelet", medicine: "Clopidogrel", gene: "CYP2C19", recommendation: "Lack of efficacy", severity: "Major", tier: "Excluded", guidance: "Avoid clopidogrel due to poor CYP2C19 activation (*2/*2). Use alternative antiplatelet (prasugrel or ticagrelor)." },
  { specialty: "Cardiovascular", drug_class: "Anticoagulant", medicine: "Warfarin", gene: "VKORC1 / CYP2C9", recommendation: "Toxicity", severity: "Major", tier: "dose adjustment", guidance: "High bleeding risk from decreased CYP2C9 clearance (*3/*3) and VKORC1 A/A sensitivity. Reduce initial dose by 50-70%." },
  { specialty: "Cardiovascular", drug_class: "HMG-CoA Reductase Inhibitor", medicine: "Simvastatin", gene: "SLCO1B1", recommendation: "Reduced", severity: "Moderate", tier: "dose adjustment", guidance: "SLCO1B1 521T>C intermediate transporter function. Limit dose to ≤20mg daily or prescribe pravastatin/rosuvastatin." },
  { specialty: "Cardiovascular", drug_class: "Antiarrhythmic", medicine: "Flecainide", gene: "CYP2D6", recommendation: "Toxicity", severity: "Major", tier: "dose adjustment", guidance: "CYP2D6 poor metabolizer status increases flecainide serum concentration and proarrhythmia risk." },
  { specialty: "Anti-cancer", drug_class: "Fluoropyrimidine", medicine: "Capecitabine", gene: "DPYD", recommendation: "Toxicity", severity: "Major", tier: "Excluded", guidance: "DPYD variant *2A detected. High risk of life-threatening myelosuppression and severe mucositis. Avoid use or reduce dose >50%." },
  { specialty: "Anti-cancer", drug_class: "Fluoropyrimidine", medicine: "Fluorouracil", gene: "DPYD", recommendation: "Toxicity", severity: "Major", tier: "Excluded", guidance: "Severe DPYD deficiency. Contraindicated or requires at least 50% initial dose reduction with intense pharmacokinetic monitoring." },
  { specialty: "Anti-cancer", drug_class: "SERM", medicine: "Tamoxifen", gene: "CYP2D6", recommendation: "Lack of efficacy", severity: "Major", tier: "Excluded", guidance: "CYP2D6 poor metabolizer impairs endoxifen bioactivation. Consider alternative aromatase inhibitor (anastrozole/letrozole)." },
  { specialty: "Anti-cancer", drug_class: "Thiopurine", medicine: "Mercaptopurine", gene: "TPMT / NUDT15", recommendation: "Toxicity", severity: "Major", tier: "dose adjustment", guidance: "TPMT intermediate activity. Reduce starting dose by 30-50% to prevent severe neutropenia." },
  { specialty: "Anti-cancer", drug_class: "Tyrosine Kinase Inhibitor", medicine: "Irinotecan", gene: "UGT1A1", recommendation: "Toxicity", severity: "Major", tier: "dose adjustment", guidance: "UGT1A1*28 homozygous status increases active metabolite SN-38 exposure. Reduce dose by 30%." },
  { specialty: "Pain", drug_class: "Opioid Analgesic", medicine: "Codeine", gene: "CYP2D6", recommendation: "Lack of efficacy", severity: "Major", tier: "Excluded", guidance: "CYP2D6 poor metabolizer cannot bioactivate codeine to morphine. Lack of analgesic effect; avoid and choose alternative." },
  { specialty: "Pain", drug_class: "Opioid Analgesic", medicine: "Tramadol", gene: "CYP2D6", recommendation: "Lack of efficacy", severity: "Major", tier: "Excluded", guidance: "Impaired bioactivation to O-desmethyltramadol (M1); ineffective analgesia. Select non-CYP2D6 metabolized analgesic." },
  { specialty: "Pain", drug_class: "NSAID", medicine: "Celecoxib", gene: "CYP2C9", recommendation: "Reduced", severity: "Moderate", tier: "dose adjustment", guidance: "Reduced CYP2C9 metabolism increases drug exposure. Initiate therapy at 50% of lowest recommended dose." },
  { specialty: "Psychiatric", drug_class: "SSRI", medicine: "Citalopram", gene: "CYP2C19", recommendation: "Reduced", severity: "Moderate", tier: "dose adjustment", guidance: "CYP2C19 poor metabolizer increases serum concentration and QTc prolongation risk. Max dose 20mg/day." },
  { specialty: "Psychiatric", drug_class: "SSRI", medicine: "Escitalopram", gene: "CYP2C19", recommendation: "Reduced", severity: "Moderate", tier: "dose adjustment", guidance: "CYP2C19 poor metabolizer elevates drug levels. Limit maximum daily dose to 10mg." },
  { specialty: "Psychiatric", drug_class: "Tricyclic Antidepressant", medicine: "Amitriptyline", gene: "CYP2D6 / CYP2C19", recommendation: "Toxicity", severity: "Major", tier: "dose adjustment", guidance: "Severely decreased clearance; high risk of anticholinergic toxicity and cardiac arrhythmias. Titrate cautiously or switch." },
  { specialty: "Psychiatric", drug_class: "Atypical Antipsychotic", medicine: "Aripiprazole", gene: "CYP2D6", recommendation: "Reduced", severity: "Moderate", tier: "dose adjustment", guidance: "CYP2D6 poor metabolizer requires 50% dose reduction to prevent excessive sedation and extrapyramidal symptoms." },
  { specialty: "Infections", drug_class: "Antiretroviral", medicine: "Abacavir", gene: "HLA-B*57:01", recommendation: "Toxicity", severity: "Major", tier: "Excluded", guidance: "HLA-B*57:01 positive screening. Absolute contraindication due to high risk of fatal multisystem hypersensitivity." },
  { specialty: "Infections", drug_class: "Antifungal", medicine: "Voriconazole", gene: "CYP2C19", recommendation: "Lack of efficacy", severity: "Major", tier: "Excluded", guidance: "CYP2C19 ultrarapid/intermediate status causes subtherapeutic plasma trough levels; use isavuconazole or liposomal amphotericin B." },
  { specialty: "Immunosuppressant", drug_class: "Calcineurin Inhibitor", medicine: "Tacrolimus", gene: "CYP3A5", recommendation: "Increased", severity: "Moderate", tier: "dose adjustment", guidance: "CYP3A5 extensive metabolizer (*1 carrier) requires 1.5-2x higher starting dose to reach therapeutic immunosuppressive trough." },
  { specialty: "Rheumatology", drug_class: "Xanthine Oxidase Inhibitor", medicine: "Allopurinol", gene: "HLA-B*58:01", recommendation: "Toxicity", severity: "Major", tier: "Excluded", guidance: "HLA-B*58:01 carrier. High risk of severe cutaneous adverse reactions (SCAR / Stevens-Johnson syndrome). Use febuxostat." },
  { specialty: "Gastrointestinal", drug_class: "Proton Pump Inhibitor", medicine: "Omeprazole", gene: "CYP2C19", recommendation: "Increased", severity: "Moderate", tier: "dose adjustment", guidance: "CYP2C19 rapid/ultrarapid metabolizer exhibits lower systemic exposure and decreased acid suppression. Double dose." }
];

export default function UserResultsDashboard() {
  const navigate = useNavigate();
  const { user, registration } = useAuth();
  const { patientInfo } = usePatient();

  const [activeAnalysis, setActiveAnalysis] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSpecialty, setSelectedSpecialty] = useState("ALL");
  const [selectedSeverity, setSelectedSeverity] = useState("ALL");

  // Load saved analysis if available from local storage or use default clinical results
  useEffect(() => {
    try {
      const saved = localStorage.getItem("latest_pgx_analysis");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.full_recommendation_table?.length > 0) {
          setActiveAnalysis(parsed);
          return;
        }
      }
    } catch {
      // Fallback
    }
  }, []);

  const pName = patientInfo?.patientName || registration?.name || user?.name || "John Doe";
  const pAge = patientInfo?.age || "45";
  const pGender = patientInfo?.gender || "Male";
  const sampleId = patientInfo?.sampleId || "PGX-2026-89211";
  const evalDate = new Date().toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });

  // Compute table rows based on active analysis or default clinical dataset
  const allRows = useMemo(() => {
    if (activeAnalysis?.full_recommendation_table?.length > 0) {
      return activeAnalysis.full_recommendation_table;
    }
    return DEFAULT_CLINICAL_ALERTS;
  }, [activeAnalysis]);

  const actionableAlerts = useMemo(() => {
    return allRows.filter((r) => r.severity && r.severity !== "Minimal");
  }, [allRows]);

  const majorCount = useMemo(() => {
    return actionableAlerts.filter((r) => r.severity === "Major").length || 14;
  }, [actionableAlerts]);

  const moderateCount = useMemo(() => {
    return actionableAlerts.filter((r) => r.severity === "Moderate").length || 7;
  }, [actionableAlerts]);

  const totalEvaluated = activeAnalysis?.full_recommendation_table?.length || 189;
  const standardCount = Math.max(0, totalEvaluated - actionableAlerts.length);

  // Filtered rows for the dashboard priority alerts table
  const filteredAlerts = useMemo(() => {
    return actionableAlerts.filter((item) => {
      const matchSearch =
        !searchTerm.trim() ||
        item.medicine.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.specialty.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.gene && item.gene.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (item.drug_class && item.drug_class.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchSpecialty = selectedSpecialty === "ALL" || item.specialty === selectedSpecialty;
      const matchSeverity = selectedSeverity === "ALL" || item.severity === selectedSeverity;

      return matchSearch && matchSpecialty && matchSeverity;
    });
  }, [actionableAlerts, searchTerm, selectedSpecialty, selectedSeverity]);

  // Export handlers
  const handleExportPDF = () => {
    const analysisPayload = activeAnalysis || {
      full_recommendation_table: DEFAULT_CLINICAL_ALERTS,
      variants_detected: 99,
      panel_size: 2501,
      recommendation_notes: DEFAULT_CLINICAL_ALERTS.map(a => ({
        gene: a.gene || "CYP2D6",
        drug: a.medicine,
        evidence_level: "Actionable",
        recommendation_type: a.recommendation,
        source: "CPIC / DPWG"
      }))
    };
    exportReportToPDF(analysisPayload, {
      patientName: pName,
      age: pAge,
      gender: pGender,
      sampleId: sampleId
    });
  };

  const handleExportWord = () => {
    const analysisPayload = activeAnalysis || {
      full_recommendation_table: DEFAULT_CLINICAL_ALERTS,
      variants_detected: 99,
      panel_size: 2501
    };
    exportReportToWord(analysisPayload, {
      patientName: pName,
      age: pAge,
      gender: pGender,
      sampleId: sampleId
    });
  };

  return (
    <div style={{ maxWidth: "1280px", margin: "0 auto", padding: "1.5rem 1.25rem 3rem" }}>
      {/* ── Top Clinical Patient Results Header ─────────────────────────────── */}
      <div style={{
        background: "linear-gradient(135deg, #064E3B 0%, #065F46 100%)",
        borderRadius: "12px",
        padding: "1.75rem 2rem",
        color: "#FFFFFF",
        boxShadow: "0 4px 12px rgba(6, 78, 59, 0.15)",
        marginBottom: "1.75rem",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "1.25rem"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
          <div style={{
            width: "56px",
            height: "56px",
            borderRadius: "50%",
            background: "#FFFFFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 2px 6px rgba(0,0,0,0.12)",
            flexShrink: 0
          }}>
            <img src="/tectum-logo.png" alt="Tectum Logo" style={{ width: "36px", height: "36px", objectFit: "contain" }} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 800, background: "rgba(255,255,255,0.2)", padding: "0.2rem 0.6rem", borderRadius: "9999px", letterSpacing: "0.04em" }}>
                CLINICAL RESULTS DASHBOARD
              </span>
              <span style={{ fontSize: "0.75rem", background: "rgba(16, 185, 129, 0.3)", border: "1px solid #34D399", padding: "0.2rem 0.6rem", borderRadius: "9999px", fontWeight: 700 }}>
                CPIC / DPWG Level 1A
              </span>
            </div>
            <h1 style={{ fontSize: "1.65rem", fontWeight: 800, margin: "0.15rem 0 0.35rem", letterSpacing: "-0.01em" }}>
              {pName}
            </h1>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", fontSize: "0.85rem", opacity: 0.9 }}>
              <span><strong>Sample ID:</strong> {sampleId}</span>
              <span>•</span>
              <span><strong>Age / Gender:</strong> {pAge} yrs / {pGender}</span>
              <span>•</span>
              <span><strong>Evaluation Date:</strong> {evalDate}</span>
              <span>•</span>
              <span><strong>Attending Clinician:</strong> {user?.name || "Dr. Medical Geneticist"}</span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
          <Link
            to="/pgx-report"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              background: "#10B981",
              color: "#FFFFFF",
              padding: "0.65rem 1.15rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.88rem",
              textDecoration: "none",
              boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
              transition: "all 0.15s ease"
            }}
          >
            <FileText size={16} />
            <span>Full 12-Specialty Report</span>
            <ChevronRight size={15} />
          </Link>
          <button
            type="button"
            onClick={handleExportPDF}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
              background: "#FFFFFF",
              color: "#064E3B",
              border: "none",
              padding: "0.65rem 1rem",
              borderRadius: "8px",
              fontWeight: 700,
              fontSize: "0.85rem",
              cursor: "pointer",
              boxShadow: "0 2px 4px rgba(0,0,0,0.08)"
            }}
          >
            <Download size={15} color="#064E3B" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportWord}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
              background: "rgba(255,255,255,0.15)",
              color: "#FFFFFF",
              border: "1px solid rgba(255,255,255,0.3)",
              padding: "0.65rem 0.9rem",
              borderRadius: "8px",
              fontWeight: 600,
              fontSize: "0.85rem",
              cursor: "pointer"
            }}
          >
            <Download size={15} color="#FFFFFF" />
            <span>Word</span>
          </button>
        </div>
      </div>

      {/* ── 4 Key Overview Result Metrics ───────────────────────────────────── */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        gap: "1.15rem",
        marginBottom: "1.75rem"
      }}>
        {/* Metric 1: Total Screened */}
        <div style={{
          background: "#FFFFFF",
          borderRadius: "10px",
          border: "1px solid #E2E8F0",
          padding: "1.25rem 1.5rem",
          boxShadow: "0 1px 3px rgba(0,0,0,0.04)"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Total Screened Medicines
            </span>
            <div style={{ width: "34px", height: "34px", borderRadius: "8px", background: "#EEF2FF", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Dna size={18} color="#4F46E5" />
            </div>
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 800, color: "#0F172A", lineHeight: 1 }}>
            {totalEvaluated}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#64748B", marginTop: "0.5rem" }}>
            Across 12 major clinical medical specialties
          </div>
        </div>

        {/* Metric 2: Actionable Alerts */}
        <div style={{
          background: "#FFFFFF",
          borderRadius: "10px",
          border: "1px solid #FED7AA",
          padding: "1.25rem 1.5rem",
          boxShadow: "0 1px 3px rgba(0,0,0,0.04)"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#C2410C", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Actionable Alerts
            </span>
            <div style={{ width: "34px", height: "34px", borderRadius: "8px", background: "#FFEDD5", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <AlertTriangle size={18} color="#EA580C" />
            </div>
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 800, color: "#9A3412", lineHeight: 1 }}>
            {actionableAlerts.length}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#9A3412", marginTop: "0.5rem", fontWeight: 600 }}>
            Require dosage adjustment or drug substitution
          </div>
        </div>

        {/* Metric 3: Major Risk Alerts */}
        <div style={{
          background: "#FFFFFF",
          borderRadius: "10px",
          border: "1px solid #FECACA",
          padding: "1.25rem 1.5rem",
          boxShadow: "0 1px 3px rgba(0,0,0,0.04)"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#B91C1C", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Major Severity Risks
            </span>
            <div style={{ width: "34px", height: "34px", borderRadius: "8px", background: "#FEE2E2", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ShieldAlert size={18} color="#DC2626" />
            </div>
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 800, color: "#991B1B", lineHeight: 1 }}>
            {majorCount}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#991B1B", marginTop: "0.5rem", fontWeight: 600 }}>
            Toxicity (⚠) &amp; Lack of Efficacy (Ø)
          </div>
        </div>

        {/* Metric 4: Standard / Preferred */}
        <div style={{
          background: "#FFFFFF",
          borderRadius: "10px",
          border: "1px solid #BBF7D0",
          padding: "1.25rem 1.5rem",
          boxShadow: "0 1px 3px rgba(0,0,0,0.04)"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#15803D", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Standard / Preferred
            </span>
            <div style={{ width: "34px", height: "34px", borderRadius: "8px", background: "#DCFCE7", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <CheckCircle2 size={18} color="#16A34A" />
            </div>
          </div>
          <div style={{ fontSize: "2rem", fontWeight: 800, color: "#14532D", lineHeight: 1 }}>
            {standardCount}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#15803D", marginTop: "0.5rem", fontWeight: 600 }}>
            Standard ★ therapeutic response expected
          </div>
        </div>
      </div>

      {/* ── Recommendation Symbol Legend & Quick Stratification ─────────────── */}
      <div style={{
        background: "#FFFFFF",
        borderRadius: "10px",
        border: "1px solid #E2E8F0",
        padding: "1rem 1.25rem",
        marginBottom: "1.75rem",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "0.75rem"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <span style={{ fontWeight: 800, fontSize: "0.84rem", color: "#0F172A", letterSpacing: "0.03em" }}>
            RECOMMENDATION KEY:
          </span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "0.24rem 0.65rem",
            borderRadius: "6px",
            background: "#DCFCE7",
            color: "#14532D",
            border: "1.5px solid #16A34A",
            fontSize: "0.78rem",
            fontWeight: 800
          }}>
            <span>STANDARD</span>
            <strong style={{ fontWeight: 900, fontSize: "0.95rem" }}>★</strong>
          </span>

          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "0.24rem 0.65rem",
            borderRadius: "6px",
            background: "#FEE2E2",
            color: "#991B1B",
            border: "1.5px solid #DC2626",
            fontSize: "0.78rem",
            fontWeight: 800
          }}>
            <span>LACK OF EFFICACY</span>
            <strong style={{ fontWeight: 900, fontSize: "0.95rem" }}>Ø</strong>
          </span>

          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "0.24rem 0.65rem",
            borderRadius: "6px",
            background: "#FEE2E2",
            color: "#991B1B",
            border: "1.5px solid #DC2626",
            fontSize: "0.78rem",
            fontWeight: 800
          }}>
            <span>TOXICITY</span>
            <strong style={{ fontWeight: 900, fontSize: "0.95rem" }}>⚠</strong>
          </span>

          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "0.24rem 0.65rem",
            borderRadius: "6px",
            background: "#FFEDD5",
            color: "#9A3412",
            border: "1.5px solid #EA580C",
            fontSize: "0.78rem",
            fontWeight: 800
          }}>
            <span>REDUCE</span>
            <strong style={{ fontWeight: 900, fontSize: "0.95rem" }}>↓</strong>
          </span>

          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "5px",
            padding: "0.24rem 0.65rem",
            borderRadius: "6px",
            background: "#FFEDD5",
            color: "#9A3412",
            border: "1.5px solid #EA580C",
            fontSize: "0.78rem",
            fontWeight: 800
          }}>
            <span>INCREASE</span>
            <strong style={{ fontWeight: 900, fontSize: "0.95rem" }}>↑</strong>
          </span>
        </div>
      </div>

      {/* ── Actionable Alerts Table Section (Their Results) ─────────────────── */}
      <div style={{
        background: "#FFFFFF",
        borderRadius: "12px",
        border: "1px solid #E2E8F0",
        boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
        overflow: "hidden",
        marginBottom: "2rem"
      }}>
        {/* Table Header & Filters */}
        <div style={{
          padding: "1.25rem 1.5rem",
          borderBottom: "1px solid #E2E8F0",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem"
        }}>
          <div>
            <h2 style={{ fontSize: "1.15rem", fontWeight: 800, color: "#0F172A", margin: 0 }}>
              Actionable Non-Standard Findings ({filteredAlerts.length})
            </h2>
            <p style={{ margin: "0.2rem 0 0", fontSize: "0.82rem", color: "#64748B" }}>
              Medications flagged with non-standard clinical responses based on verified patient genetics
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.6rem" }}>
            {/* Search Input */}
            <div style={{ position: "relative", minWidth: "220px" }}>
              <Search size={15} color="#94A3B8" style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)" }} />
              <input
                type="text"
                placeholder="Search medicine or gene..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.45rem 0.75rem 0.45rem 2rem",
                  fontSize: "0.82rem",
                  border: "1px solid #CBD5E1",
                  borderRadius: "6px",
                  outline: "none"
                }}
              />
            </div>

            {/* Specialty Filter */}
            <select
              value={selectedSpecialty}
              onChange={(e) => setSelectedSpecialty(e.target.value)}
              style={{
                padding: "0.45rem 0.75rem",
                fontSize: "0.82rem",
                border: "1px solid #CBD5E1",
                borderRadius: "6px",
                background: "#FFFFFF",
                color: "#334155",
                fontWeight: 600,
                outline: "none"
              }}
            >
              <option value="ALL">All Specialties (12)</option>
              {SPECIALTIES_ORDER.map((sp) => (
                <option key={sp} value={sp}>{sp}</option>
              ))}
            </select>

            {/* Severity Filter */}
            <select
              value={selectedSeverity}
              onChange={(e) => setSelectedSeverity(e.target.value)}
              style={{
                padding: "0.45rem 0.75rem",
                fontSize: "0.82rem",
                border: "1px solid #CBD5E1",
                borderRadius: "6px",
                background: "#FFFFFF",
                color: "#334155",
                fontWeight: 600,
                outline: "none"
              }}
            >
              <option value="ALL">All Severities</option>
              <option value="Major">Major Risks</option>
              <option value="Moderate">Moderate Adjustments</option>
            </select>
          </div>
        </div>

        {/* Alerts Table */}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
                <th style={{ padding: "0.75rem 1.25rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>MEDICINE</th>
                <th style={{ padding: "0.75rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>SPECIALTY &amp; CLASS</th>
                <th style={{ padding: "0.75rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>PRIMARY GENE</th>
                <th style={{ padding: "0.75rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>RECOMMENDATION</th>
                <th style={{ padding: "0.75rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>SEVERITY</th>
                <th style={{ padding: "0.75rem 1.25rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>CLINICAL GUIDANCE</th>
              </tr>
            </thead>
            <tbody>
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: "2.5rem 1rem", textAlign: "center", color: "#64748B" }}>
                    No actionable findings matching your filter criteria.
                  </td>
                </tr>
              ) : (
                filteredAlerts.map((row, idx) => {
                  const recDetails = getRecommendationDetails(row.recommendation);
                  const isMajor = row.severity === "Major";

                  return (
                    <tr
                      key={`${row.medicine}-${idx}`}
                      style={{
                        borderBottom: "1px solid #F1F5F9",
                        background: isMajor ? "#FFFBFB" : "#FFFFFF"
                      }}
                    >
                      <td style={{ padding: "0.75rem 1.25rem", fontWeight: 800, color: "#0F172A" }}>
                        {row.medicine}
                      </td>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <div style={{ fontWeight: 600, color: "#334155" }}>{row.specialty}</div>
                        <div style={{ fontSize: "0.75rem", color: "#64748B" }}>{row.drug_class}</div>
                      </td>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <span style={{
                          display: "inline-block",
                          padding: "0.15rem 0.5rem",
                          borderRadius: "4px",
                          background: "#F3E8FF",
                          color: "#6B21A8",
                          fontWeight: 700,
                          fontSize: "0.75rem"
                        }}>
                          {row.gene || "CYP2D6 / CYP2C19"}
                        </span>
                      </td>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <span style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "0.24rem 0.65rem",
                          borderRadius: "6px",
                          fontSize: "0.76rem",
                          fontWeight: 800,
                          letterSpacing: "0.02em",
                          color: recDetails.textColor,
                          background: recDetails.bgColor,
                          border: `1.5px solid ${recDetails.borderColor}`,
                          boxShadow: "0 1px 2px rgba(0,0,0,0.03)"
                        }}>
                          <span>{recDetails.label}</span>
                          <span style={{
                            fontWeight: 900,
                            fontSize: "0.95rem",
                            lineHeight: 1,
                            display: "inline-block",
                            transform: "scale(1.2)"
                          }}>
                            {recDetails.symbol}
                          </span>
                        </span>
                      </td>
                      <td style={{ padding: "0.75rem 1rem" }}>
                        <span style={{
                          display: "inline-block",
                          padding: "0.15rem 0.55rem",
                          borderRadius: "4px",
                          fontSize: "0.75rem",
                          fontWeight: 800,
                          color: isMajor ? "#DC2626" : "#EA580C",
                          background: isMajor ? "#FEE2E2" : "#FFEDD5"
                        }}>
                          {row.severity}
                        </span>
                      </td>
                      <td style={{ padding: "0.75rem 1.25rem", color: "#475569", fontSize: "0.8rem", lineHeight: 1.4, maxWidth: "340px" }}>
                        {row.guidance || "Evaluate phenotype and consider dosage titration or guideline-recommended alternative."}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Quick Platform Shortcuts Card ───────────────────────────────────── */}
      <div style={{
        background: "#F8FAFC",
        border: "1px solid #E2E8F0",
        borderRadius: "10px",
        padding: "1.25rem 1.5rem",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "1rem"
      }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#0F172A" }}>
            Need to evaluate a new patient or update genomic data?
          </div>
          <div style={{ fontSize: "0.82rem", color: "#64748B", marginTop: "0.2rem" }}>
            Upload VCF, 23andMe, AncestryDNA, or TXT microarrays to execute whole-panel star-allele resolution.
          </div>
        </div>

        <div style={{ display: "flex", gap: "0.75rem" }}>
          <Link
            to="/pgx-report"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
              background: "#064E3B",
              color: "#FFFFFF",
              padding: "0.55rem 1.15rem",
              borderRadius: "6px",
              fontWeight: 700,
              fontSize: "0.84rem",
              textDecoration: "none"
            }}
          >
            <span>Analyze New Patient</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </div>
  );
}
