import React, { useMemo, useState } from "react";
import {
  User,
  Edit2,
  AlertTriangle,
  Pill,
  Search,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";

function getSymbolStyle(symbol) {
  switch (symbol) {
    case "TOXICITY":
      return { label: "TOXICITY", icon: "⚠", bg: "#FEE2E2", border: "#DC2626", text: "#991B1B" };
    case "INEFFICACY":
      return { label: "LACK OF EFFICACY", icon: "Ø", bg: "#FEE2E2", border: "#B91C1C", text: "#7F1D1D" };
    case "REDUCE":
      return { label: "REDUCE DOSE", icon: "↓", bg: "#FFEDD5", border: "#EA580C", text: "#9A3412" };
    case "INCREASE":
      return { label: "INCREASE DOSE", icon: "↑", bg: "#FEF3C7", border: "#D97706", text: "#92400E" };
    case "REFLEX":
      return { label: "REFLEX TEST", icon: "?", bg: "#F1F5F9", border: "#64748B", text: "#334155" };
    default:
      return { label: "STANDARD", icon: "★", bg: "#DCFCE7", border: "#16A34A", text: "#14532D" };
  }
}

function getActionToneStyle(tone) {
  if (tone === "high") {
    return { bg: "#FEE2E2", color: "#991B1B", border: "#FCA5A5" };
  }
  if (tone === "moderate") {
    return { bg: "#FFEDD5", color: "#9A3412", border: "#FDBA74" };
  }
  return { bg: "#DCFCE7", color: "#14532D", border: "#86EFAC" };
}

function getGuideCategoryStyle(tone) {
  if (tone === "avoid") return { bg: "#FEE2E2", color: "#991B1B", border: "#DC2626", icon: "!" };
  if (tone === "reduce") return { bg: "#FFEDD5", color: "#9A3412", border: "#EA580C", icon: "↓" };
  if (tone === "increase") return { bg: "#FEF3C7", color: "#92400E", border: "#D97706", icon: "↑" };
  if (tone === "reflex") return { bg: "#F1F5F9", color: "#475569", border: "#94A3B8", icon: "?" };
  return { bg: "#DCFCE7", color: "#14532D", border: "#16A34A", icon: "★" };
}

function DirectorySpecialtyAccordion({ index, specialty, defaultOpen, forceOpen }) {
  const [open, setOpen] = useState(defaultOpen);
  const isExpanded = forceOpen !== null ? forceOpen : open;

  return (
    <div style={{
      border: "1px solid #CBD5E1",
      borderRadius: "10px",
      marginBottom: "1rem",
      overflow: "hidden",
      background: "#FFFFFF",
      boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
    }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0.75rem 1.15rem",
          background: "#5638B7",
          color: "#FFFFFF",
          border: "none",
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          {isExpanded ? <ChevronDown size={18} color="#FFFFFF" /> : <ChevronRight size={18} color="#FFFFFF" />}
          <span style={{ fontWeight: 800, fontSize: "1.02rem", letterSpacing: "0.02em" }}>
            {index}. {specialty.name}
          </span>
          <span style={{ fontSize: "0.82rem", color: "rgba(255,255,255,0.85)", fontWeight: 600 }}>
            ({specialty.items.length} Medications Screened)
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          {specialty.alertCount > 0 && (
            <span style={{
              background: "#FEE2E2",
              color: "#991B1B",
              border: "1px solid #FCA5A5",
              borderRadius: "9999px",
              padding: "2px 10px",
              fontSize: "0.74rem",
              fontWeight: 800,
            }}>
              {specialty.alertCount} Actionable
            </span>
          )}
          {specialty.reflexCount > 0 && (
            <span style={{
              background: "#F1F5F9",
              color: "#334155",
              border: "1px solid #CBD5E1",
              borderRadius: "9999px",
              padding: "2px 10px",
              fontSize: "0.74rem",
              fontWeight: 800,
            }}>
              {specialty.reflexCount} Reflex
            </span>
          )}
        </div>
      </button>

      {isExpanded && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
            <thead>
              <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                <th style={{ padding: "0.6rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "22%" }}>
                  MEDICATION &amp; BIOMARKER
                </th>
                <th style={{ padding: "0.6rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "24%" }}>
                  DRUG CLASS &amp; DECISION SYMBOL
                </th>
                <th style={{ padding: "0.6rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "28%" }}>
                  DOSE DIRECTIVE
                </th>
                <th style={{ padding: "0.6rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "26%" }}>
                  ACTIONABILITY &amp; ALTERNATIVE
                </th>
              </tr>
            </thead>
            <tbody>
              {specialty.items.map((item, idx) => {
                const sym = getSymbolStyle(item.symbol);
                return (
                  <tr key={`${specialty.id}-${item.drug}-${idx}`} style={{
                    borderBottom: "1px solid #F1F5F9",
                    background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC",
                  }}>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 800, color: "#0F172A", fontSize: "0.86rem" }}>{item.drug}</div>
                      <div style={{ fontSize: "0.74rem", color: "#5638B7", fontWeight: 700, marginTop: "2px" }}>
                        {item.geneLine}
                      </div>
                      <div style={{ fontSize: "0.72rem", color: "#64748B", marginTop: "1px" }}>
                        {item.subLine}
                      </div>
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap", marginBottom: "3px" }}>
                        <span style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "2px 8px",
                          borderRadius: "5px",
                          fontSize: "0.72rem",
                          fontWeight: 800,
                          background: sym.bg,
                          color: sym.text,
                          border: `1.5px solid ${sym.border}`,
                        }}>
                          <span>{sym.icon}</span>
                          <span>{sym.label}</span>
                        </span>
                        <span style={{ fontSize: "0.72rem", fontWeight: 800, color: "#475569" }}>{item.strength}</span>
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "#334155", fontWeight: 600 }}>Class: {item.drugClass}</div>
                      <div style={{ fontSize: "0.71rem", color: "#64748B" }}>{item.evidenceNote}</div>
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top", color: "#1E293B", lineHeight: 1.45 }}>
                      {item.dose}
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top", color: "#475569", lineHeight: 1.45 }}>
                      {item.alt}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function TranslationalReportView({
  model,
  centerInfo,
  onOpenBrandingModal,
}) {
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [forceAllOpen, setForceAllOpen] = useState(null);
  const [guideFilter, setGuideFilter] = useState("all");

  const {
    patientMeta,
    metrics,
    mrs,
    activeRxBanner,
    priorityDirectives,
    phenoconversionAlerts,
    pediatricNotice,
    molecularGenes,
    testedTargets,
    untestedTargets,
    actionGuideRows,
    specialties,
    methodology,
    references,
    glossary,
  } = model;

  const hasCustomCenter = Boolean(centerInfo?.hasCustomCenter);
  const centerName = centerInfo?.name || "";
  const centerLogo = centerInfo?.logo || "/tectum-logo.png";
  const clinicianName = centerInfo?.clinicianName || patientMeta.physician || "Clinician";

  const filteredSpecialties = useMemo(() => {
    const q = directoryQuery.trim().toLowerCase();
    if (!q) return specialties;
    return specialties
      .map((spec) => {
        const specMatches = spec.name.toLowerCase().includes(q);
        const filteredItems = specMatches
          ? spec.items
          : spec.items.filter(
              (it) =>
                it.drug.toLowerCase().includes(q) ||
                it.geneLine.toLowerCase().includes(q) ||
                it.drugClass.toLowerCase().includes(q) ||
                it.symbol.toLowerCase().includes(q)
            );
        return {
          ...spec,
          items: filteredItems,
        };
      })
      .filter((spec) => spec.items.length > 0);
  }, [specialties, directoryQuery]);

  const filteredGuideRows = useMemo(() => {
    if (guideFilter === "all") return actionGuideRows;
    return actionGuideRows.filter((row) => row.categoryTone === guideFilter);
  }, [actionGuideRows, guideFilter]);

  const totalDist = Math.max(
    1,
    metrics.toxicityCount + metrics.inefficacyCount + metrics.reducedCount + metrics.increasedCount + metrics.standardCount
  );

  return (
    <div className="pgx-report-body" style={{ background: "#FFFFFF", borderRadius: "12px", border: "1px solid #E2E8F0", padding: "2.25rem 2.75rem" }}>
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
        boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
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
            overflow: "hidden",
            flexShrink: 0,
          }}>
            <img
              src={centerLogo}
              alt={centerName || "PharmaSafe PGx"}
              style={{ width: "100%", height: "100%", objectFit: "contain" }}
            />
          </div>
          <div>
            <div style={{
              fontSize: "1.32rem",
              fontWeight: 900,
              color: hasCustomCenter ? "#064E3B" : "#14532D",
              letterSpacing: "-0.01em",
              textTransform: "uppercase",
            }}>
              {hasCustomCenter ? centerName : "PHARMASAFE PGX™ PRECISION CONSULTATION LAB"}
            </div>
            <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#334155", marginTop: "2px" }}>
              {hasCustomCenter
                ? "Translational Pharmacogenomics Division · Clinical Decision Support"
                : "Tectum Techno Space Pvt. Ltd. · Translational Genomics & Biomarker Core"}
            </div>
            <div style={{ fontSize: "0.8rem", color: "#64748B", marginTop: "2px" }}>
              Ordering / Reporting Clinician: <strong style={{ color: "#0F172A" }}>{clinicianName}</strong>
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
            fontSize: "0.76rem",
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: "0.03em",
          }}>
            ISO 15189 / CAP · CLIA COMPLIANT
          </span>
          <div style={{ fontSize: "0.78rem", color: "#64748B" }}>
            CPIC / DPWG / FDA Biomarker Standard
          </div>
          <button
            type="button"
            onClick={onOpenBrandingModal}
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
              cursor: "pointer",
            }}
          >
            <Edit2 size={12} />
            {hasCustomCenter ? "Edit Center Branding" : "Set Hospital / Lab Branding"}
          </button>
        </div>
      </div>

      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "1rem",
        paddingBottom: "1rem",
        marginBottom: "1.5rem",
        borderBottom: "2px solid #5638B7",
      }}>
        <div>
          <span style={{ fontSize: "1.82rem", fontWeight: 900, color: "#5638B7", letterSpacing: "-0.02em" }}>
            PRECISION PHARMACOGENOMIC CONSULTATION REPORT
          </span>
          <div style={{ fontSize: "0.85rem", color: "#64748B", marginTop: "0.25rem", fontWeight: 600 }}>
            TRANSLATIONAL PHARMACOGENOMICS (PGx) CLINICAL DECISION SUPPORT · CPIC / DPWG / FDA · Report ID: {patientMeta.reportId}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", background: "#F8FAFC", padding: "0.55rem 1rem", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
          <User size={18} color="#5638B7" />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontWeight: 800, fontSize: "0.95rem", color: "#0F172A" }}>
              PATIENT: {patientMeta.patientName.toUpperCase()}
            </span>
            <span style={{ fontSize: "0.74rem", color: "#64748B", fontWeight: 700 }}>
              Date: {patientMeta.reportDate}
            </span>
          </div>
        </div>
      </div>

      <div style={{
        border: "1px solid #CBD5E1",
        borderRadius: "8px",
        overflow: "hidden",
        marginBottom: "1.5rem",
      }}>
        <div style={{
          background: "#F1F5F9",
          padding: "0.65rem 1.25rem",
          fontWeight: 800,
          fontSize: "0.88rem",
          color: "#0F172A",
          borderBottom: "1px solid #CBD5E1",
          textTransform: "uppercase",
          letterSpacing: "0.03em",
        }}>
          Clinical Requisition, Organ Clearance &amp; Patient Pharmacogenomic Profile
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "1px", background: "#CBD5E1" }}>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>PATIENT NAME</div>
            <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "#0F172A", marginTop: "2px" }}>{patientMeta.patientName}</div>
          </div>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>MRN / ACCESSION ID</div>
            <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "#5638B7", marginTop: "2px" }}>{patientMeta.mrn}</div>
          </div>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>AGE / SEX</div>
            <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{patientMeta.ageSex}</div>
          </div>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>ORDERING PHYSICIAN</div>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{patientMeta.physician}</div>
          </div>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>SPECIMEN &amp; FILE INPUT</div>
            <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>
              {patientMeta.specimen} · {patientMeta.variantsDetected} Calls
            </div>
          </div>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>ANCESTRY / CLINICAL CONTEXT</div>
            <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{patientMeta.ancestry}</div>
          </div>
          <div style={{ background: "#F8FAFC", padding: "0.7rem 1rem", gridColumn: "span 2" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#0F766E" }}>ORGAN CLEARANCE &amp; CLINICAL MODULATORS</div>
            <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#064E3B", marginTop: "2px" }}>{patientMeta.organModulators}</div>
          </div>
          <div style={{ background: "#F8FAFC", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>ACTIVE RX / CURRENT MEDICATIONS</div>
            <div style={{ fontSize: "0.86rem", fontWeight: 800, color: "#0F172A", marginTop: "2px" }}>{patientMeta.activeRxText}</div>
          </div>
        </div>
      </div>

      <div style={{
        background: "#F8FAFC",
        border: "1.5px solid #CBD5E1",
        borderRadius: "8px",
        padding: "0.85rem 1.25rem",
        display: "flex",
        alignItems: "center",
        gap: "1.25rem",
        marginBottom: "1.75rem",
      }}>
        <div style={{ background: "#FFFFFF", padding: "5px", borderRadius: "6px", border: "1px solid #CBD5E1" }}>
          <QRCodeCanvas
            value={`https://test.geneaccount.com/verify?id=${encodeURIComponent(patientMeta.reportId)}&pin=9697`}
            size={72}
          />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "2px" }}>
            <span style={{ fontSize: "0.84rem", fontWeight: 900, color: "#0F172A", textTransform: "uppercase" }}>
              Digital Verification &amp; Real-Time CPIC Re-Annotation Portal
            </span>
            <span style={{ background: "#DCFCE7", color: "#166534", fontSize: "0.68rem", fontWeight: 800, padding: "2px 6px", borderRadius: "4px" }}>
              VERIFIED
            </span>
          </div>
          <p style={{ fontSize: "0.79rem", color: "#475569", margin: "0 0 5px 0" }}>
            Germline PGx results remain constant across your lifetime. Clinicians may access real-time CPIC/DPWG rule updates via verification ID.
          </p>
          <div style={{ display: "flex", gap: "0.9rem", flexWrap: "wrap", fontSize: "0.76rem", fontWeight: 800, color: "#0F172A" }}>
            <span style={{ background: "#EEF2FF", color: "#4338CA", padding: "2px 8px", borderRadius: "4px" }}>Accession PIN: 9697</span>
            <span>Report ID: {patientMeta.reportId}</span>
            <span style={{ color: "#5638B7" }}>test.geneaccount.com/verify</span>
          </div>
        </div>
      </div>

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            1. Executive Action Metrics &amp; 5-Tier Decision Distribution ({metrics.totalEvaluated} Medications Evaluated)
          </h2>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "0.85rem", marginBottom: "0.85rem" }}>
          <div style={{ background: "#FEF2F2", border: "1.5px solid #FCA5A5", borderRadius: "8px", padding: "0.9rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "#DC2626" }}>{metrics.toxicityCount}</div>
            <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#991B1B", marginTop: "2px" }}>Toxicity ⚠</div>
          </div>
          <div style={{ background: "#FFF1F2", border: "1.5px solid #FDA4AF", borderRadius: "8px", padding: "0.9rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "#B91C1C" }}>{metrics.inefficacyCount}</div>
            <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#7F1D1D", marginTop: "2px" }}>Inefficacy Ø</div>
          </div>
          <div style={{ background: "#FFF7ED", border: "1.5px solid #FDBA74", borderRadius: "8px", padding: "0.9rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "#EA580C" }}>{metrics.reducedCount}</div>
            <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#9A3412", marginTop: "2px" }}>Reduced Dose ↓</div>
          </div>
          <div style={{ background: "#FFFBEB", border: "1.5px solid #FCD34D", borderRadius: "8px", padding: "0.9rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "#D97706" }}>{metrics.increasedCount}</div>
            <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#92400E", marginTop: "2px" }}>Increased Dose ↑</div>
          </div>
          <div style={{ background: "#F0FDF4", border: "1.5px solid #86EFAC", borderRadius: "8px", padding: "0.9rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "#16A34A" }}>{metrics.standardCount}</div>
            <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "#14532D", marginTop: "2px" }}>Standard ★</div>
          </div>
        </div>

        <div style={{ display: "flex", height: "12px", borderRadius: "6px", overflow: "hidden", marginBottom: "1rem", border: "1px solid #CBD5E1" }}>
          <div style={{ width: `${(metrics.toxicityCount / totalDist) * 100}%`, background: "#DC2626" }} title={`Toxicity: ${metrics.toxicityCount}`} />
          <div style={{ width: `${(metrics.inefficacyCount / totalDist) * 100}%`, background: "#B91C1C" }} title={`Inefficacy: ${metrics.inefficacyCount}`} />
          <div style={{ width: `${(metrics.reducedCount / totalDist) * 100}%`, background: "#EA580C" }} title={`Reduced Dose: ${metrics.reducedCount}`} />
          <div style={{ width: `${(metrics.increasedCount / totalDist) * 100}%`, background: "#D97706" }} title={`Increased Dose: ${metrics.increasedCount}`} />
          <div style={{ width: `${(metrics.standardCount / totalDist) * 100}%`, background: "#16A34A" }} title={`Standard: ${metrics.standardCount}`} />
        </div>

        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
          background: mrs.score >= 60 ? "#FEF2F2" : mrs.score >= 25 ? "#FFF7ED" : "#F0FDF4",
          border: `1.5px solid ${mrs.score >= 60 ? "#FCA5A5" : mrs.score >= 25 ? "#FDBA74" : "#86EFAC"}`,
          borderRadius: "8px",
          padding: "0.85rem 1.15rem",
        }}>
          <div>
            <div style={{ fontSize: "0.86rem", fontWeight: 900, color: mrs.score >= 60 ? "#991B1B" : mrs.score >= 25 ? "#9A3412" : "#14532D" }}>
              MEDICATION RISK SCORE (MRS™): {mrs.score} / 100 ({mrs.riskLevel})
            </div>
            <div style={{ fontSize: "0.76rem", color: "#475569", marginTop: "2px", fontWeight: 600 }}>
              Genomic Collisions (+{mrs.genomicCollisionPts}) · Phenoconversion Index (+{mrs.phenoconversionPts}) · High-Alert Therapeutic Burden (+{mrs.antithromboticPts})
            </div>
          </div>
          <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#0369A1", background: "#E0F2FE", padding: "5px 10px", borderRadius: "6px", border: "1px solid #BAE6FD" }}>
            LIFETIME PGx UTILITY: Germline DNA remains constant. Retain permanently in EHR.
          </div>
        </div>
      </section>

      {pediatricNotice && (
        <div className="pgx-alert pgx-alert-warning" style={{ marginBottom: "1.5rem" }}>
          <AlertTriangle size={18} />
          <div>
            <strong>Pediatric patient notice</strong>
            <p>{pediatricNotice}</p>
          </div>
        </div>
      )}

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            2. Priority Clinical Directives &amp; Active Prescription Alerts
          </h2>
        </div>

        <div style={{
          background: activeRxBanner.hasConflicts ? "#FEF2F2" : "#F0FDF4",
          border: `1.5px solid ${activeRxBanner.hasConflicts ? "#DC2626" : "#86EFAC"}`,
          color: activeRxBanner.hasConflicts ? "#991B1B" : "#14532D",
          borderRadius: "8px",
          padding: "0.85rem 1.15rem",
          fontWeight: 800,
          fontSize: "0.88rem",
          marginBottom: "1.25rem",
          display: "flex",
          alignItems: "center",
          gap: "0.6rem",
        }}>
          {activeRxBanner.hasConflicts ? <ShieldAlert size={18} /> : <CheckCircle2 size={18} />}
          <span>{activeRxBanner.text}</span>
        </div>

        {priorityDirectives.length > 0 && (
          <div style={{ marginBottom: "1.25rem" }}>
            <div style={{ fontSize: "0.95rem", fontWeight: 900, color: "#0F172A", marginBottom: "0.75rem", textTransform: "uppercase" }}>
              {activeRxBanner.hasConflicts
                ? `Immediate Clinical Action Plan — ${priorityDirectives.length} Active Prescription Conflict(s)`
                : `Immediate Clinical Action Plan — Top ${priorityDirectives.length} Genotype-Driven Clinical Directives`}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {priorityDirectives.map((card, idx) => {
                const sym = getSymbolStyle(card.symbol);
                return (
                  <div key={idx} style={{
                    border: `1.5px solid ${sym.border}`,
                    borderRadius: "10px",
                    overflow: "hidden",
                    background: "#FFFFFF",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                  }}>
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                      padding: "0.65rem 1rem",
                      background: sym.bg,
                      borderBottom: `1px solid ${sym.border}`,
                    }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <span style={{
                          background: sym.text,
                          color: "#FFFFFF",
                          padding: "2px 8px",
                          borderRadius: "4px",
                          fontSize: "0.74rem",
                          fontWeight: 900,
                        }}>
                          PRIORITY {card.priorityNumber} · {sym.icon}
                        </span>
                        <span style={{ fontWeight: 900, fontSize: "0.94rem", color: "#0F172A" }}>{card.drugLabel}</span>
                      </div>
                      <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "#5638B7" }}>{card.geneCallLabel}</span>
                    </div>

                    <div style={{ padding: "0.9rem 1.05rem", display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "1rem" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                        <div style={{ fontSize: "0.82rem", color: "#0F172A", lineHeight: 1.45 }}>
                          <strong style={{ color: sym.text }}>ACTION: </strong>{card.action}
                        </div>
                        <div style={{ fontSize: "0.8rem", color: "#334155", lineHeight: 1.45 }}>
                          <strong>Key monitoring: </strong>{card.keyMonitoring}
                        </div>
                        <div style={{ fontSize: "0.79rem", color: "#475569", lineHeight: 1.45 }}>
                          <strong>Rationale: </strong>{card.rationale}
                        </div>
                      </div>
                      <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "6px", padding: "0.65rem 0.85rem" }}>
                        <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#064E3B", marginBottom: "0.35rem" }}>
                          Recommended Alternative / Approach:
                        </div>
                        <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.78rem", color: "#1E293B", lineHeight: 1.45 }}>
                          {card.alternatives.map((alt, aIdx) => (
                            <li key={aIdx}>{alt}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div style={{ padding: "0 1.05rem 0.9rem 1.05rem", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                      <div style={{ background: "#ECFDF5", border: "1px solid #A7F3D0", borderRadius: "6px", padding: "0.5rem 0.75rem", fontSize: "0.79rem", color: "#065F46" }}>
                        <strong>Patient message: </strong>{card.patientMessage}
                      </div>
                      {card.ddiNote && (
                        <div style={{ background: "#FEF3C7", border: "1px solid #FDE68A", borderRadius: "6px", padding: "0.45rem 0.75rem", fontSize: "0.78rem", color: "#92400E" }}>
                          <strong>DDI / Phenoconversion note: </strong>{card.ddiNote}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {phenoconversionAlerts.length > 0 && (
          <div style={{
            background: "#FFF7ED",
            border: "1.5px solid #FB923C",
            borderRadius: "8px",
            padding: "0.85rem 1.1rem",
            marginBottom: "1rem",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontWeight: 900, fontSize: "0.86rem", color: "#9A3412", marginBottom: "0.35rem" }}>
              <Pill size={16} /> CONCOMITANT PHENOCONVERSION ALERT ({phenoconversionAlerts.length})
            </div>
            <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.8rem", color: "#7C2D12", lineHeight: 1.5 }}>
              {phenoconversionAlerts.map((a, idx) => (
                <li key={idx}>{a.note}</li>
              ))}
            </ul>
          </div>
        )}

        {priorityDirectives.length > 0 && (
          <div style={{
            background: "#F5F3FF",
            border: "1.5px solid #C4B5FD",
            borderRadius: "8px",
            padding: "0.85rem 1.1rem",
          }}>
            <div style={{ fontSize: "0.82rem", fontWeight: 900, color: "#4A2DA3", marginBottom: "0.4rem", textTransform: "uppercase" }}>
              Clinical Transition Pathway
            </div>
            <ul style={{ margin: 0, paddingLeft: "1.15rem", fontSize: "0.8rem", color: "#1E1B4B", lineHeight: 1.55 }}>
              {priorityDirectives.slice(0, 3).map((d, idx) => (
                <li key={idx}>{d.transitionStep}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            3. Patient Molecular Genotype &amp; Phenotype Translation (PK/PD Classification)
          </h2>
        </div>

        <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden", marginBottom: "1.25rem" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
            <thead>
              <tr style={{ background: "#5638B7", color: "#FFFFFF" }}>
                <th style={{ padding: "0.65rem 0.9rem", textAlign: "left", fontWeight: 800 }}>Gene Symbol &amp; Mechanism (PK/PD)</th>
                <th style={{ padding: "0.65rem 0.9rem", textAlign: "left", fontWeight: 800 }}>Diplotype Call</th>
                <th style={{ padding: "0.65rem 0.9rem", textAlign: "left", fontWeight: 800 }}>Predicted Phenotypic Status</th>
                <th style={{ padding: "0.65rem 0.9rem", textAlign: "left", fontWeight: 800 }}>CPIC Tier</th>
                <th style={{ padding: "0.65rem 0.9rem", textAlign: "left", fontWeight: 800 }}>Clinical Action Level</th>
              </tr>
            </thead>
            <tbody>
              {molecularGenes.map((g, idx) => {
                const act = getActionToneStyle(g.actionTone);
                return (
                  <tr key={g.gene} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                    <td style={{ padding: "0.6rem 0.9rem", fontWeight: 800, color: "#0F172A" }}>
                      {g.gene} <span style={{ color: "#5638B7", fontWeight: 700, fontSize: "0.75rem", marginLeft: "4px" }}>{g.mechanism}</span>
                    </td>
                    <td style={{ padding: "0.6rem 0.9rem", fontWeight: 700, color: "#0F172A" }}>{g.diplotype}</td>
                    <td style={{ padding: "0.6rem 0.9rem", color: "#334155" }}>{g.phenotype}</td>
                    <td style={{ padding: "0.6rem 0.9rem", color: "#475569", fontWeight: 700 }}>{g.tier}</td>
                    <td style={{ padding: "0.6rem 0.9rem" }}>
                      <span style={{
                        display: "inline-block",
                        background: act.bg,
                        color: act.color,
                        border: `1px solid ${act.border}`,
                        padding: "2px 8px",
                        borderRadius: "5px",
                        fontSize: "0.74rem",
                        fontWeight: 800,
                      }}>
                        {g.actionLevel}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ border: "1.5px solid #475569", borderRadius: "8px", overflow: "hidden" }}>
          <div style={{ background: "#334155", color: "#FFFFFF", padding: "0.55rem 1rem", fontSize: "0.82rem", fontWeight: 800, textTransform: "uppercase" }}>
            Genomic Panel Transparency: Interrogated Targets vs. High-Impact Untested Genes
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1px", background: "#CBD5E1" }}>
            <div style={{ background: "#F0FDF4", padding: "0.9rem 1rem" }}>
              <div style={{ fontSize: "0.76rem", fontWeight: 900, color: "#14532D", marginBottom: "0.45rem", textTransform: "uppercase" }}>
                Tested Genes &amp; Specific Alleles Interrogated [In Panel]
              </div>
              {testedTargets.length === 0 ? (
                <div style={{ fontSize: "0.78rem", color: "#475569" }}>
                  Reference baseline file loaded without explicit variant alleles called.
                </div>
              ) : (
                <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.76rem", color: "#1E293B", lineHeight: 1.5 }}>
                  {testedTargets.map((t, i) => (
                    <li key={i}>
                      <strong>{t.gene}</strong>: {t.alleles} → {t.status}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div style={{ background: "#FEF2F2", padding: "0.9rem 1rem" }}>
              <div style={{ fontSize: "0.76rem", fontWeight: 900, color: "#991B1B", marginBottom: "0.45rem", textTransform: "uppercase" }}>
                High-Impact Genes Not Tested / Uncalled in This File
              </div>
              <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.76rem", color: "#7F1D1D", lineHeight: 1.5 }}>
                {untestedTargets.map((u, i) => (
                  <li key={i}>
                    <strong>{u.gene}</strong>: {u.alleles} ({u.risk})
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div style={{ background: "#FEFCE8", borderTop: "1px solid #FDE68A", padding: "0.6rem 1rem", fontSize: "0.76rem", color: "#854D0E", fontWeight: 700 }}>
            CLINICAL ADVISORY: Absence of variant calls in non-tested genes does NOT imply wild-type/normal function. Reflex targeted PGx is mandatory prior to fluoropyrimidines, thiopurines, irinotecan, abacavir, or carbamazepine.
          </div>
        </div>
      </section>

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            4. Clinical Decision Support Summary Across Actionability Categories (Patient &amp; Care-Team Action Guide)
          </h2>
          <p style={{ fontSize: "0.84rem", color: "#64748B", margin: "0.25rem 0 0 0" }}>
            Plain-language summary of DNA findings, clinician directives, safer alternatives, and untested panel reflex advisories.
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem", alignItems: "center" }}>
          {[
            { id: "all", label: `All (${actionGuideRows.length})` },
            { id: "avoid", label: "1. AVOID (!)" },
            { id: "reduce", label: "2. REDUCE DOSE (↓)" },
            { id: "increase", label: "3. INCREASE DOSE (↑)" },
            { id: "standard", label: "4. TESTED NORMAL (★)" },
            { id: "reflex", label: "5. NOT TESTED (?)" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGuideFilter(tab.id)}
              style={{
                padding: "0.35rem 0.75rem",
                borderRadius: "6px",
                fontSize: "0.76rem",
                fontWeight: 800,
                cursor: "pointer",
                border: guideFilter === tab.id ? "1.5px solid #5638B7" : "1px solid #CBD5E1",
                background: guideFilter === tab.id ? "#5638B7" : "#F8FAFC",
                color: guideFilter === tab.id ? "#FFFFFF" : "#334155",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
            <thead>
              <tr style={{ background: "#5638B7", color: "#FFFFFF" }}>
                <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", width: "24%" }}>Medication &amp; What It Treats</th>
                <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", width: "30%" }}>What Your DNA Shows (Plain English)</th>
                <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", width: "28%" }}>Action for You &amp; Your Doctor</th>
                <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", width: "18%" }}>Safety Category</th>
              </tr>
            </thead>
            <tbody>
              {filteredGuideRows.map((row, idx) => {
                const cat = getGuideCategoryStyle(row.categoryTone);
                return (
                  <tr key={idx} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 800, color: "#0F172A", fontSize: "0.85rem" }}>{row.drug}</div>
                      <div style={{ fontSize: "0.74rem", color: "#475569", marginTop: "2px" }}>Use: {row.use}</div>
                      <div style={{ fontSize: "0.73rem", fontWeight: 700, color: "#5638B7", marginTop: "2px" }}>{row.geneStatus}</div>
                      <div style={{ fontSize: "0.7rem", color: "#64748B", marginTop: "1px" }}>{row.tag}</div>
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 800, color: "#0F172A", marginBottom: "2px" }}>{row.plainTitle}</div>
                      <div style={{ color: "#334155", lineHeight: 1.45 }}>{row.plainDesc}</div>
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 800, color: cat.color, marginBottom: "3px" }}>{row.action}</div>
                      <div style={{ color: "#334155", lineHeight: 1.45 }}>
                        <strong>Safer Option:</strong> {row.saferOption}
                      </div>
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top" }}>
                      <div style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "5px",
                        padding: "3px 8px",
                        borderRadius: "5px",
                        background: cat.bg,
                        color: cat.color,
                        border: `1.5px solid ${cat.border}`,
                        fontWeight: 800,
                        fontSize: "0.73rem",
                        marginBottom: "4px",
                      }}>
                        <span>{cat.icon}</span>
                        <span>{row.strength}</span>
                      </div>
                      <div style={{ fontSize: "0.72rem", color: "#475569", fontWeight: 600 }}>{row.categoryCode}</div>
                      <div style={{ fontSize: "0.7rem", color: "#64748B" }}>Evidence: {row.evidence}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            5. Appendix A: Comprehensive Medication Directory ({metrics.totalEvaluated} Medications Across {specialties.length} Specialties)
          </h2>
          <p style={{ fontSize: "0.84rem", color: "#64748B", margin: "0.25rem 0 0 0" }}>
            Tabular clinical decision compendium organized by clinical specialty &amp; drug class with patient-tailored pharmacogenomic dosing directives.
          </p>
        </div>

        <div style={{
          background: "#F8FAFC",
          border: "1.5px solid #CBD5E1",
          borderRadius: "8px",
          padding: "0.75rem 1rem",
          marginBottom: "1rem",
          display: "flex",
          flexWrap: "wrap",
          gap: "0.65rem",
          alignItems: "center",
          fontSize: "0.76rem",
          fontWeight: 800,
        }}>
          <span style={{ color: "#0F172A" }}>THERAPEUTIC DECISION SYMBOLS:</span>
          {["STANDARD", "INCREASE", "REDUCE", "INEFFICACY", "TOXICITY", "REFLEX"].map((k) => {
            const s = getSymbolStyle(k);
            return (
              <span key={k} style={{
                background: s.bg,
                color: s.text,
                border: `1.5px solid ${s.border}`,
                padding: "2px 8px",
                borderRadius: "5px",
              }}>
                {s.icon} {s.label}
              </span>
            );
          })}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", marginBottom: "1rem" }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            background: "#FFFFFF",
            border: "1.5px solid #CBD5E1",
            borderRadius: "8px",
            padding: "0.45rem 0.85rem",
            flex: 1,
            minWidth: "260px",
          }}>
            <Search size={16} color="#64748B" />
            <input
              type="text"
              placeholder="Search medication directory by drug name, gene, class, or specialty..."
              value={directoryQuery}
              onChange={(e) => {
                setDirectoryQuery(e.target.value);
                if (e.target.value.trim()) setForceAllOpen(true);
                else setForceAllOpen(null);
              }}
              style={{ border: "none", outline: "none", width: "100%", fontSize: "0.86rem", color: "#0F172A" }}
            />
            {directoryQuery && (
              <button
                type="button"
                onClick={() => {
                  setDirectoryQuery("");
                  setForceAllOpen(null);
                }}
                style={{ border: "none", background: "none", color: "#64748B", fontSize: "0.76rem", cursor: "pointer", fontWeight: 700 }}
              >
                Clear
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: "0.45rem" }}>
            <button
              type="button"
              onClick={() => setForceAllOpen(true)}
              style={{
                padding: "0.45rem 0.85rem",
                borderRadius: "6px",
                border: "1px solid #CBD5E1",
                background: "#F8FAFC",
                color: "#334155",
                fontWeight: 700,
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={() => setForceAllOpen(false)}
              style={{
                padding: "0.45rem 0.85rem",
                borderRadius: "6px",
                border: "1px solid #CBD5E1",
                background: "#F8FAFC",
                color: "#334155",
                fontWeight: 700,
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              Collapse All
            </button>
          </div>
        </div>

        {filteredSpecialties.map((spec, idx) => (
          <DirectorySpecialtyAccordion
            key={spec.id}
            index={idx + 1}
            specialty={spec}
            defaultOpen={idx < 2 || spec.alertCount > 0}
            forceOpen={forceAllOpen}
          />
        ))}
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            6. Clinical Test Methodology, Limitations &amp; Regulatory Scope
          </h2>
        </div>

        <p style={{ fontSize: "0.84rem", color: "#334155", lineHeight: 1.55, marginBottom: "0.85rem" }}>
          {methodology.intro}
        </p>

        <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "0.9rem 1.15rem", marginBottom: "1rem" }}>
          <div style={{ fontSize: "0.78rem", fontWeight: 900, color: "#0F172A", marginBottom: "0.45rem", textTransform: "uppercase" }}>
            Regulatory &amp; Clinical Limitations
          </div>
          <ul style={{ margin: 0, paddingLeft: "1.15rem", fontSize: "0.8rem", color: "#334155", lineHeight: 1.55 }}>
            {methodology.limitations.map((lim, i) => (
              <li key={i} style={{ marginBottom: "0.3rem" }}>
                <strong>{lim.title}:</strong> {lim.text}
              </li>
            ))}
          </ul>
        </div>

        <div style={{ background: "#F5F3FF", border: "1.5px solid #C4B5FD", borderRadius: "8px", padding: "0.8rem 1.1rem" }}>
          {methodology.cpicLevels.map((lvl, i) => (
            <div key={i} style={{ fontSize: "0.8rem", color: "#1E1B4B", marginBottom: i < methodology.cpicLevels.length - 1 ? "0.25rem" : 0 }}>
              <strong>{lvl.level}:</strong> {lvl.desc}
            </div>
          ))}
        </div>
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            7. Key Peer-Reviewed References &amp; Guidelines
          </h2>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", fontSize: "0.8rem", color: "#334155", lineHeight: 1.5 }}>
          {references.map((ref) => (
            <div key={ref.id} style={{ display: "flex", gap: "0.6rem" }}>
              <span style={{ fontWeight: 800, color: "#5638B7", flexShrink: 0 }}>{ref.id}</span>
              <span>{ref.citation}</span>
            </div>
          ))}
        </div>
      </section>

      <section style={{ marginBottom: "2rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            8. Terminology &amp; Classification Glossary
          </h2>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
          {glossary.map((g, i) => (
            <div key={i} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "6px", padding: "0.7rem 0.95rem" }}>
              <div style={{ fontWeight: 800, fontSize: "0.84rem", color: "#0F172A", marginBottom: "0.2rem" }}>
                • {g.term}
              </div>
              <div style={{ fontSize: "0.79rem", color: "#475569", lineHeight: 1.5 }}>{g.definition}</div>
            </div>
          ))}
        </div>
      </section>

      <div style={{
        background: "#F8FAFC",
        border: "1.5px solid #CBD5E1",
        borderRadius: "8px",
        padding: "1rem 1.25rem",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "1rem",
      }}>
        <div style={{ flex: 1, minWidth: "280px" }}>
          <div style={{ fontWeight: 900, fontSize: "0.84rem", color: "#064E3B", marginBottom: "4px" }}>
            {hasCustomCenter ? centerName.toUpperCase() : "PHARMASAFE PGX™ REFERENCE LABORATORY · TECTUM TECHNO SPACE"} — ISO 15189 / CAP / CLIA ACCREDITED
          </div>
          <div style={{ fontSize: "0.74rem", color: "#475569", lineHeight: 1.45 }}>
            REGULATORY NOTICE: This pharmacogenomic consultation provides genotype-guided decision support only and does not replace independent clinical judgment. Detects targeted star (*) alleles only; rare variants, uncharacterized CNVs, and phenoconversion remain uncharacterized without targeted reflex testing.
          </div>
        </div>
        <div style={{ textAlign: "right", minWidth: "240px", borderLeft: "1px solid #CBD5E1", paddingLeft: "1rem" }}>
          <div style={{ fontWeight: 800, fontSize: "0.84rem", color: "#0F172A" }}>{clinicianName}</div>
          <div style={{ fontSize: "0.74rem", color: "#475569" }}>Reporting Clinician &amp; Molecular PGx Review</div>
          <div style={{ fontSize: "0.72rem", color: "#5638B7", fontWeight: 700, marginTop: "3px" }}>
            Electronically Verified · Report ID: {patientMeta.reportId}
          </div>
        </div>
      </div>
    </div>
  );
}
