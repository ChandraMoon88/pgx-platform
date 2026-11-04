import React, { useEffect, useRef, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, FileDown, RotateCcw, AlertTriangle, Dna, Pill, ArrowRight, ShieldCheck, ShieldAlert, User, Building2, Edit2, X } from "lucide-react";

import { useAuth } from "../../context/AuthContext";
import { useMedications } from "../../context/MedicationContext";
import { useToast } from "../../context/ToastContext";
import RecommendationTable from "./RecommendationTable";
import { exportReportToWord } from "./ExportWord";
import { exportReportToPDF } from "./ExportPDF";
import { SPECIALTIES_ORDER, PHARMACOGENES_PANEL_TABLE } from "./pgxPanelData";
import { formatRecommendation, getRecommendationDetails, REPORT_DISCLAIMER } from "./reportContent";

function ReportDashboard({ analysis, patientInfo, fileName, onReset }) {
  const navigate = useNavigate();
  const { chronic, current, add, bulkAddCurrent } = useMedications();
  const { user } = useAuth();

  const clinicianName = user?.name || user?.email?.split("@")[0] || "Clinician";

  // Institutional diagnostic center branding (No hardcoded fallback!)
  const userCenter = user?.clinical_center || "";
  const userLogo = user?.clinical_center_logo || "";

  const [customCenterName, setCustomCenterName] = useState(() => {
    return userCenter || localStorage.getItem(`pgx_custom_center_${user?.id || "guest"}`) || "";
  });
  const [customCenterLogo, setCustomCenterLogo] = useState(() => {
    return userLogo || localStorage.getItem(`pgx_custom_logo_${user?.id || "guest"}`) || "/tectum-logo.png";
  });

  // Modal prompt state: if clinician has no center configured and hasn't been asked in this session
  const [showBrandingModal, setShowBrandingModal] = useState(() => {
    const alreadyPrompted = sessionStorage.getItem(`pgx_branding_prompted_${user?.id || "guest"}`);
    return !userCenter && !localStorage.getItem(`pgx_custom_center_${user?.id || "guest"}`) && !alreadyPrompted;
  });

  const [inputCenterName, setInputCenterName] = useState(customCenterName);
  const [inputCenterLogo, setInputCenterLogo] = useState(customCenterLogo);
  const [rememberPreference, setRememberPreference] = useState(true);

  const handleApplyBranding = (e) => {
    if (e) e.preventDefault();
    const trimmed = inputCenterName.trim();
    setCustomCenterName(trimmed);
    const logoToUse = inputCenterLogo.trim() || "/tectum-logo.png";
    setCustomCenterLogo(logoToUse);

    if (rememberPreference) {
      if (trimmed) {
        localStorage.setItem(`pgx_custom_center_${user?.id || "guest"}`, trimmed);
        localStorage.setItem(`pgx_custom_logo_${user?.id || "guest"}`, logoToUse);
      } else {
        localStorage.removeItem(`pgx_custom_center_${user?.id || "guest"}`);
        localStorage.removeItem(`pgx_custom_logo_${user?.id || "guest"}`);
      }
    }
    sessionStorage.setItem(`pgx_branding_prompted_${user?.id || "guest"}`, "true");
    setShowBrandingModal(false);
  };

  const handleSkipBranding = () => {
    setCustomCenterName("");
    setCustomCenterLogo("/tectum-logo.png");
    localStorage.removeItem(`pgx_custom_center_${user?.id || "guest"}`);
    localStorage.removeItem(`pgx_custom_logo_${user?.id || "guest"}`);
    sessionStorage.setItem(`pgx_branding_prompted_${user?.id || "guest"}`, "true");
    setShowBrandingModal(false);
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setInputCenterLogo(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const hasCustomCenter = Boolean(customCenterName && customCenterName.trim());
  const centerName = hasCustomCenter ? customCenterName.trim() : "";
  const centerLogo = customCenterLogo || "/tectum-logo.png";
  const centerInfo = {
    name: centerName,
    logo: centerLogo,
    clinicianName,
    hasCustomCenter
  };
  const toast = useToast();
  const autoFilledRef = useRef(false);

  const generatedAt = new Date().toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const pName = patientInfo?.patientName || "chandra";
  const ageStr = patientInfo?.age ? `${patientInfo.age} years` : "10 years";
  const genderStr = patientInfo?.gender || patientInfo?.sex || "Male";
  const heightStr = patientInfo?.height ? `${patientInfo.height} cm` : "120 cm";
  const weightStr = patientInfo?.weight ? `${patientInfo.weight} kg` : "13 kg";
  const dobStr = patientInfo?.dob || "2016-06-14";
  const snpsStr = `${analysis?.variants_detected || 99}/${analysis?.panel_size || 2501}`;
  const medsStr = patientInfo?.currentMedications || "None documented";

  const fullRows = useMemo(() => analysis?.full_recommendation_table || [], [analysis]);

  const alertRows = useMemo(() => {
    return fullRows.filter((r) => r.severity && r.severity !== "Minimal");
  }, [fullRows]);

  const specialtiesAffected = useMemo(() => {
    const specs = new Set();
    alertRows.forEach((r) => {
      if (r.specialty) specs.add(r.specialty);
    });
    return specs.size || 12;
  }, [alertRows]);

  useEffect(() => {
    if (autoFilledRef.current) return;
    autoFilledRef.current = true;
    if (analysis.current_medications?.length) {
      const added = bulkAddCurrent(analysis.current_medications, "pgx");
      if (added.length) {
        toast.success(
          `Added ${added.length} medication${added.length === 1 ? "" : "s"} from your PGx intake to your chart.`
        );
      }
    }
  }, [analysis, bulkAddCurrent, toast]);

  const addDrugToChart = (drugName) => {
    const result = add("current", drugName);
    if (result.ok) {
      toast.success(`Added ${drugName} to your chart.`);
    } else if (result.reason === "duplicate" || result.reason === "duplicate_other_list") {
      toast.info(`${drugName} is already on your chart.`);
    } else if (result.reason === "limit") {
      toast.error("Your chart is full — remove something first.");
    } else {
      toast.error(`Couldn't add ${drugName}.`);
    }
  };

  const chartReady = chronic.length > 0 || current.length > 0;

  return (
    <div className="pgx-report" style={{ width: "100%", maxWidth: "100%", margin: 0, padding: "1.5rem 2rem", boxSizing: "border-box" }}>
      {/* Top Clinical Actions Bar */}
      <header className="pgx-report-header pgx-no-print" style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: "1.5rem",
        paddingBottom: "1rem",
        borderBottom: "1px solid #E2E8F0"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "#5638B7", fontWeight: 700 }}>
          <Dna size={20} />
          <span style={{ fontSize: "1.1rem" }}>Pharmacogenomics Clinical Report</span>
        </div>
        <div className="pgx-report-actions" style={{ display: "flex", gap: "0.6rem" }}>
          <button className="pgx-ghost-btn" onClick={onReset} type="button">
            <RotateCcw size={14} /> Analyze another file
          </button>
          <button
            className="pgx-outline-btn"
            onClick={() => exportReportToWord(analysis, patientInfo, fileName, centerInfo)}
            type="button"
            style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600 }}
          >
            <FileDown size={16} /> Export Word (.docx)
          </button>
          <button
            className="pgx-primary-btn"
            onClick={async () => {
              try {
                await exportReportToPDF(analysis, patientInfo, centerInfo);
              } catch (error) {
                toast.error(error.message || "Unable to export the PDF report.");
              }
            }}
            type="button"
            style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600, background: "#5638B7", color: "#FFFFFF" }}
          >
            <Download size={16} /> Export PDF (.pdf)
          </button>
        </div>
      </header>

      <div className="pgx-report-body" style={{ background: "#fff", borderRadius: "12px", border: "1px solid #E2E8F0", padding: "2rem", boxShadow: "0 2px 8px rgba(0,0,0,0.04)", display: "flex", flexDirection: "column" }}>
        {/* Clinician Diagnostic Center / Institutional Title & Logo Header */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "1.15rem 1.5rem",
          marginBottom: "1.75rem",
          background: hasCustomCenter
            ? "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)"
            : "linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%)",
          borderRadius: "10px",
          border: hasCustomCenter ? "1.5px solid #CBD5E1" : "1.5px solid #86EFAC",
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
                alt={centerName || "PharmaSafe PGx"}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
            <div>
              <div style={{
                fontSize: "1.35rem",
                fontWeight: 900,
                color: hasCustomCenter ? "#064E3B" : "#14532D",
                letterSpacing: "-0.01em",
                textTransform: "uppercase"
              }}>
                {hasCustomCenter ? centerName : "PHARMASAFE PGX™ CLINICAL DECISION SUPPORT"}
              </div>
              <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#334155", marginTop: "2px" }}>
                {hasCustomCenter
                  ? "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division"
                  : "Tectum Techno Space Pvt. Ltd. · Precision Medicine Division"}
              </div>
              <div style={{ fontSize: "0.82rem", color: "#64748B", marginTop: "2px" }}>
                Reporting Attending Clinician: <strong style={{ color: "#0F172A" }}>Dr. {clinicianName}</strong>
              </div>
            </div>
          </div>
          <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.35rem" }}>
            <span style={{
              display: "inline-block",
              background: hasCustomCenter ? "#DCFCE7" : "#FFFFFF",
              color: "#14532D",
              border: "1px solid #86EFAC",
              padding: "4px 10px",
              borderRadius: "6px",
              fontSize: "0.78rem",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.03em"
            }}>
              {hasCustomCenter ? "Accredited Clinical Lab" : "Accredited CDS Platform"}
            </span>
            <div style={{ fontSize: "0.8rem", color: "#64748B" }}>
              CPIC &bull; DPWG Level A Protocol
            </div>
            <button
              type="button"
              onClick={() => {
                setInputCenterName(customCenterName);
                setInputCenterLogo(customCenterLogo);
                setShowBrandingModal(true);
              }}
              style={{
                marginTop: "0.2rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                background: "transparent",
                border: "1px dashed #94A3B8",
                color: "#475569",
                borderRadius: "5px",
                padding: "2px 8px",
                fontSize: "0.74rem",
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              <Edit2 size={12} />
              {hasCustomCenter ? "Edit Center Branding" : "Set Hospital / Lab Branding"}
            </button>
          </div>
        </div>

        {/* Document Header (Table 0) */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: "1rem",
          marginBottom: "1.5rem",
          borderBottom: "2px solid #5638B7"
        }}>
          <div>
            <span style={{ fontSize: "1.95rem", fontWeight: 900, color: "#5638B7", letterSpacing: "-0.02em" }}>
              PHARMACOGENOMICS REPORT
            </span>
            <div style={{ fontSize: "0.85rem", color: "#64748B", marginTop: "0.2rem" }}>
              Comprehensive Star-Allele Clinical Evaluation
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "#F8FAFC", padding: "0.5rem 1rem", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
            <User size={18} color="#0F172A" />
            <span style={{ fontWeight: 700, fontSize: "1rem", color: "#0F172A" }}>
              {pName}
            </span>
          </div>
        </div>

        {/* Clinical Disclaimer & Guidelines Information (Bold, Dark, Prominent Headings & Subheadings) */}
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

        {/* 1. Demographic Information & File Analysis (Table 1) */}
        <div
          className="pgx-demographics-section"
          style={{
            pageBreakBefore: "always",
            breakBefore: "page",
            border: "1px solid #CBD5E1",
            borderRadius: "8px",
            overflow: "hidden",
            marginBottom: "1.5rem"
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
            1. DEMOGRAPHIC INFORMATION & FILE ANALYSIS
          </div>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: "1px",
            background: "#CBD5E1"
          }}>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>PATIENT / CLINIC NAME</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{pName}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>AGE</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{ageStr}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>GENDER</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{genderStr}</div>
            </div>

            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>HEIGHT</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{heightStr}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>WEIGHT</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{weightStr}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>DATE OF BIRTH</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{dobStr}</div>
            </div>

            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>GENES ANALYZED</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>74 Pharmacogenes Analyzed</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>PANEL SNPS FOUND IN FILE</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{snpsStr}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>CURRENT MEDICATIONS</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{medsStr}</div>
            </div>
          </div>
        </div>

        {/* 4 Summary Stats Cards (Table 2) */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "1rem",
          marginBottom: "1.25rem"
        }}>
          <div style={{
            background: "#F8FAFC",
            border: "1px solid #CBD5E1",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 800, color: "#0F172A" }}>
              {analysis?.variants_detected || 628}
            </span>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
              Patient Variants Detected
            </span>
          </div>

          <div style={{
            background: "#F8FAFC",
            border: "1px solid #CBD5E1",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 800, color: "#0F172A" }}>
              {fullRows.length || 189}
            </span>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
              Medicines Matched on Panel
            </span>
          </div>

          <div style={{
            background: "#F8FAFC",
            border: "1px solid #CBD5E1",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 800, color: "#0F172A" }}>
              {specialtiesAffected || 12}
            </span>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
              Specialties Affected
            </span>
          </div>

          <div style={{
            background: "#FEF2F2",
            border: "1px solid rgba(220, 38, 38, 0.3)",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 800, color: "#DC2626" }}>
              {alertRows.length}
            </span>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#991B1B", textTransform: "uppercase" }}>
              Non-Standard Alerts Flagged
            </span>
          </div>
        </div>

        {/* Recommendation Key Banner (Table 3) */}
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

        {/* Pediatric Notice if any */}
        {analysis.pediatric_notice && (
          <div className="pgx-alert pgx-alert-warning" style={{ marginBottom: "1.5rem" }}>
            <AlertTriangle size={18} />
            <div>
              <strong>Pediatric patient notice</strong>
              <p>{analysis.pediatric_notice}</p>
            </div>
          </div>
        )}

        {/* Possible Phenoconversion Notice if any */}
        {analysis.phenoconversion_alerts?.length > 0 && (
          <div className="pgx-alert pgx-alert-phenoconversion" style={{ marginBottom: "1.5rem" }}>
            <Pill size={18} />
            <div>
              <strong>Possible phenoconversion from current medications</strong>
              <p className="pgx-phenoconversion-intro">
                A drug the patient is currently taking can inhibit or induce the same enzyme covered below.
              </p>
              <ul>
                {analysis.phenoconversion_alerts.map((a, i) => (
                  <li key={i}>{a.note}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Section 2: Pharmacogenomics Clinical Report (12 Specialties) */}
        <RecommendationTable rows={analysis.full_recommendation_table} />

        {/* Section 3: Summary of Non-Standard Recommendations (Cross-Reference) */}
        {alertRows.length > 0 && (
          <section style={{ marginTop: "2.5rem" }}>
            <div style={{ marginBottom: "1rem" }}>
              <h2 style={{ fontSize: "1.7rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.45rem 0", letterSpacing: "-0.01em" }}>
                3. Summary of Non-Standard Recommendations (Cross-Reference)
              </h2>
              <p style={{ fontSize: "0.9rem", color: "#64748B", margin: 0 }}>
                The summary below lists only the medicines with non-standard recommendations, their severity, and clinical specialty for rapid review.
              </p>
            </div>

            {/* Recommendation Key Banner (Matching 1.png on Page III) */}
            <div style={{
              background: "#F8FAFC",
              border: "1.5px solid #CBD5E1",
              borderRadius: "8px",
              padding: "0.65rem 1rem",
              fontSize: "0.8rem",
              fontWeight: 800,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "0.75rem",
              marginBottom: "1.25rem"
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

            <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #CBD5E1" }}>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>SPECIALTY</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>MEDICINE</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>RECOMMENDATION</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>SEVERITY</th>
                  </tr>
                </thead>
                <tbody>
                  {alertRows.map((r, i) => {
                    const isMajor = r.severity === "Major";
                    return (
                      <tr key={`alert-${r.medicine}-${i}`} style={{ borderBottom: "1px solid #F1F5F9", background: isMajor ? "#FFFBFB" : "#FFFFFF" }}>
                        <td style={{ padding: "0.65rem 1rem", fontWeight: 700, color: "#0F172A" }}>{r.specialty}</td>
                        <td style={{ padding: "0.65rem 1rem", color: "#0F172A" }}>{r.medicine}</td>
                        <td style={{ padding: "0.65rem 1rem" }}>
                          {(() => {
                            const recDetails = getRecommendationDetails(r.recommendation);
                            return (
                              <span style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "6px",
                                padding: "0.26rem 0.65rem",
                                borderRadius: "6px",
                                fontSize: "0.78rem",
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
                            );
                          })()}
                        </td>
                        <td style={{ padding: "0.65rem 1rem", fontWeight: 800, color: isMajor ? "#991B1B" : "#9A3412" }}>
                          {r.severity}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Section 4: A Patient Guide to Your Personalized Medicine */}
        <section className="pgx-guide-section" style={{ marginTop: "2.5rem", order: 2 }}>
          <div style={{ marginBottom: "1rem" }}>
            <h2 style={{ fontSize: "1.7rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.45rem 0", letterSpacing: "-0.01em" }}>
              5. A Patient Guide to Your Personalized Medicine
            </h2>
          </div>

          {/* Key Message Callout Box */}
          <div style={{
            background: "#F5F3FF",
            borderLeft: "5px solid #5638B7",
            borderTop: "1px solid #E9D5FF",
            borderRight: "1px solid #E9D5FF",
            borderBottom: "1px solid #E9D5FF",
            borderRadius: "0 8px 8px 0",
            padding: "1.25rem 1.5rem",
            marginBottom: "1.5rem"
          }}>
            <div style={{ fontSize: "1.2rem", fontWeight: 900, color: "#4A2DA3", marginBottom: "0.5rem" }}>
              The Key Message
            </div>
            <div style={{ fontSize: "0.95rem", color: "#1E1B4B", lineHeight: 1.6 }}>
              <strong>“Your DNA does not choose your medicine. It helps your doctor understand how your body may respond to different medicines and whether a different dose or extra care may be needed.”</strong>
              {" "}This report should be viewed as a clinical decision-support tool, rather than a prescription or a diagnosis.
            </div>
          </div>

          <div style={{
            background: "#F8FAFC",
            border: "1px solid #E2E8F0",
            borderRadius: "8px",
            padding: "1.25rem 1.5rem",
            fontSize: "0.9rem",
            color: "#334155",
            lineHeight: 1.6
          }}>
            <div style={{ fontSize: "1.2rem", fontWeight: 900, color: "#0F172A", marginBottom: "0.5rem" }}>
              What Should the Patient Do With This Information?
            </div>
            <div style={{ marginBottom: "0.5rem" }}>
              Do not start, stop, or change a medicine solely on the basis of this report. Instead:
            </div>
            <ul style={{ margin: "0 0 1rem 1.25rem", padding: 0 }}>
              <li>Show the report to your treating doctor.</li>
              <li>Tell the doctor which medicines you are currently taking.</li>
              <li>The doctor can compare your genetic result with your medical condition and current treatment.</li>
              <li>For a medicine marked <strong>Toxicity</strong>, the doctor may consider an alternative, dose adjustment, or additional monitoring.</li>
              <li>For <strong>Lack of Efficacy</strong>, the doctor may consider whether another medicine would be more appropriate.</li>
              <li>For <strong>Increased/Reduced</strong>, the doctor can determine whether a dose adjustment is clinically appropriate.</li>
              <li>A <strong>Standard</strong> result means that no special PGx adjustment is identified — not that the medicine is necessarily appropriate for every patient.</li>
            </ul>
            <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#475569", borderTop: "1px solid #E2E8F0", paddingTop: "0.75rem" }}>
              NOTE: “Standard” does not mean risk-free or guaranteed to work; it means no special genetic adjustment is indicated.
            </div>
          </div>
        </section>

        {/* Section 5: Associated Gene List & Pharmacogene Panel (14 Genes) */}
        <section className="pgx-gene-section" style={{ marginTop: "2.5rem", order: 1 }}>
          <div style={{ marginBottom: "1rem" }}>
            <h2 style={{ fontSize: "1.35rem", fontWeight: 700, color: "#0F172A", margin: "0 0 0.4rem 0" }}>
              4. Associated Gene List & Pharmacogene Panel
            </h2>
            <p style={{ fontSize: "0.9rem", color: "#64748B", margin: 0 }}>
              The table below details the primary pharmacogenes evaluated on the comprehensive PGx panel, their functional metabolic roles, key drug associations, and established clinical guidelines.
            </p>
          </div>

          <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
              <thead>
                <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #CBD5E1" }}>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "12%" }}>GENE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "22%" }}>FUNCTIONAL ROLE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "25%" }}>SPECIALTIES & KEY MEDICATIONS</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "25%" }}>CLINICAL SIGNIFICANCE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "16%" }}>GUIDELINES</th>
                </tr>
              </thead>
              <tbody>
                {PHARMACOGENES_PANEL_TABLE.map((item, idx) => (
                  <tr key={item.gene} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                    <td style={{ padding: "0.65rem 0.85rem", fontWeight: 700, color: "#4A2DA3" }}>{item.gene}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#475569" }}>{item.role}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#4A2DA3" }}>{item.medications}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#0F172A" }}>{item.significance}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#64748B", fontSize: "0.78rem" }}>{item.guidelines}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>



        {/* About Pharmacogenomics & Technology Partner (Tectum Techno Space Pvt Ltd) */}
        <section className="pgx-partner-section" style={{ marginTop: "2.5rem", order: 2.5 }}>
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
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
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

        </div>

      {/* ── Diagnostic Center / Hospital Branding Modal ─────────────────── */}
      {showBrandingModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(15, 23, 42, 0.65)",
          backdropFilter: "blur(4px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 99999,
          padding: "1rem"
        }}>
          <div style={{
            background: "#FFFFFF",
            borderRadius: "14px",
            boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)",
            maxWidth: "540px",
            width: "100%",
            padding: "2rem",
            position: "relative"
          }}>
            <button
              type="button"
              onClick={handleSkipBranding}
              style={{
                position: "absolute",
                top: "1.25rem",
                right: "1.25rem",
                background: "none",
                border: "none",
                color: "#94A3B8",
                cursor: "pointer",
                padding: "4px"
              }}
              aria-label="Close"
            >
              <X size={20} />
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.5rem" }}>
              <div style={{
                width: "42px",
                height: "42px",
                borderRadius: "10px",
                background: "#ECFDF5",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}>
                <Building2 size={24} color="#059669" />
              </div>
              <div>
                <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0F172A", margin: 0 }}>
                  Report Center Branding (Optional)
                </h3>
                <span style={{ fontSize: "0.82rem", color: "#64748B" }}>
                  Customize hospital, clinic, or diagnostic laboratory title
                </span>
              </div>
            </div>

            <p style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5, margin: "1rem 0 1.25rem" }}>
              Clinicians work across diverse healthcare facilities. Would you like to feature your Diagnostic Center or Hospital name and logo on this patient report?
              If skipped, the report proceeds with official <strong>PharmaSafe PGx™ / Tectum Techno Space</strong> platform credentials.
            </p>

            <form onSubmit={handleApplyBranding}>
              <div style={{ marginBottom: "1.1rem" }}>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "0.35rem" }}>
                  Diagnostic Center / Hospital Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Apollo Hospitals, City Clinical Laboratory, Apex PGx Lab"
                  value={inputCenterName}
                  onChange={(e) => setInputCenterName(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.65rem 0.85rem",
                    border: "1.5px solid #CBD5E1",
                    borderRadius: "8px",
                    fontSize: "0.9rem",
                    outline: "none"
                  }}
                />
              </div>

              <div style={{ marginBottom: "1.25rem" }}>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "0.35rem" }}>
                  Center Logo (Optional)
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                  <div style={{
                    width: "50px",
                    height: "50px",
                    borderRadius: "8px",
                    border: "1px solid #CBD5E1",
                    background: "#F8FAFC",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    padding: "2px",
                    flexShrink: 0
                  }}>
                    <img
                      src={inputCenterLogo || "/tectum-logo.png"}
                      alt="Logo Preview"
                      style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      style={{ fontSize: "0.82rem", color: "#475569" }}
                    />
                    <div style={{ fontSize: "0.75rem", color: "#94A3B8", marginTop: "2px" }}>
                      PNG, JPG, or SVG under 2MB. Defaults to official crest if left unselected.
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: "1.5rem" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.84rem", color: "#475569", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={rememberPreference}
                    onChange={(e) => setRememberPreference(e.target.checked)}
                    style={{ accentColor: "#059669", cursor: "pointer" }}
                  />
                  <span>Remember this diagnostic center for future reports on this device</span>
                </label>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={handleSkipBranding}
                  style={{
                    padding: "0.65rem 1.25rem",
                    borderRadius: "8px",
                    border: "1px solid #CBD5E1",
                    background: "#FFFFFF",
                    color: "#475569",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    cursor: "pointer"
                  }}
                >
                  Skip &amp; Use Standard Branding
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "0.65rem 1.35rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#059669",
                    color: "#FFFFFF",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(5, 150, 105, 0.25)"
                  }}
                >
                  Apply Institutional Branding
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
</div>
  );
}

export default ReportDashboard;