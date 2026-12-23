import React, { useMemo, useState } from "react";
import {
  Search,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import UnifiedFrontMatter from "./UnifiedFrontMatter";
import {
  SharedSummariesAndNotices,
  SharedInputAndAssumptionsBlock,
  SharedGeneResultsTable,
  SharedWhatWouldCompleteBlock,
  SharedTechnicalAppendix,
} from "./SharedReportBlocks";
import { sanitizeRawCodesForBody } from "./reportViewModel";
import CanonicalPgxReportViewer from "./CanonicalPgxReportViewer";

function getSymbolStyle(symbol) {
  switch (symbol) {
    case "INEFFICACY":
      return { label: "LACK OF EFFICACY", icon: "Ø", bg: "#FEE2E2", border: "#DC2626", text: "#991B1B" };
    case "TOXICITY":
      return { label: "TOXICITY", icon: "⚠", bg: "#FEE2E2", border: "#DC2626", text: "#991B1B" };
    case "INCREASE":
      return { label: "INCREASE", icon: "↑", bg: "#FFEDD5", border: "#EA580C", text: "#9A3412" };
    case "REDUCE":
      return { label: "REDUCE", icon: "↓", bg: "#FFEDD5", border: "#EA580C", text: "#9A3412" };
    case "PHASE_REQUIRED":
      return { label: "PHASE REQUIRED", icon: "?", bg: "#F1F5F9", border: "#CBD5E1", text: "#334155" };
    case "ORIENTATION_UNVERIFIED":
      return { label: "ORIENTATION UNVERIFIED", icon: "?", bg: "#F1F5F9", border: "#CBD5E1", text: "#334155" };
    case "INCOMPLETE":
      return { label: "INCOMPLETE", icon: "?", bg: "#F1F5F9", border: "#CBD5E1", text: "#334155" };
    case "INFORMATIONAL":
      return { label: "INFORMATIONAL", icon: "i", bg: "#F1F5F9", border: "#CBD5E1", text: "#334155" };
    case "TARGETED_TESTING_NEEDED":
      return { label: "TARGETED TESTING NEEDED", icon: "?", bg: "#F1F5F9", border: "#CBD5E1", text: "#334155" };
    case "NOT_ASSAYABLE_FROM_SNP_DOSAGE":
      return { label: "NOT ASSAYABLE FROM SNP DOSAGE", icon: "—", bg: "#F1F5F9", border: "#CBD5E1", text: "#334155" };
    case "STANDARD":
      return { label: "STANDARD", icon: "★", bg: "#DCFCE7", border: "#16A34A", text: "#14532D" };
    default:
      return { label: "NOT ASSESSED", icon: "—", bg: "#F1F5F9", border: "#CBD5E1", text: "#334155" };
  }
}

function getGuideCategoryStyle(tone) {
  if (tone === "avoid") {
    return { bg: "#FEE2E2", color: "#991B1B", border: "#DC2626", icon: "⚠" };
  }
  if (tone === "increase" || tone === "reduce") {
    return { bg: "#FFEDD5", color: "#9A3412", border: "#EA580C", icon: "↓" };
  }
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
            ({specialty.items.length} Assessed Medications)
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          {specialty.alertCount > 0 ? (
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
          ) : (
            <span style={{
              background: "#DCFCE7",
              color: "#14532D",
              border: "1px solid #86EFAC",
              borderRadius: "9999px",
              padding: "2px 10px",
              fontSize: "0.74rem",
              fontWeight: 800,
            }}>
              Standard (No Adjustment)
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
                  MEDICATION &amp; DRIVER
                </th>
                <th style={{ padding: "0.6rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "24%" }}>
                  KEY, SEVERITY &amp; CLASS
                </th>
                <th style={{ padding: "0.6rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "32%" }}>
                  CLINICAL BASIS &amp; PROVENANCE
                </th>
                <th style={{ padding: "0.6rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "22%" }}>
                  VERIFIED ALTERNATIVES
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
                        <span style={{ fontSize: "0.72rem", fontWeight: 800, color: "#475569" }}>{item.severity}</span>
                        {item.provisional && (
                          <span style={{ fontSize: "0.66rem", fontWeight: 800, padding: "1px 5px", borderRadius: "4px", background: "#FEF3C7", color: "#92400E" }}>
                            PROVISIONAL
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "#334155", fontWeight: 600 }}>Class: {item.drugClass}</div>
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top", color: "#1E293B", lineHeight: 1.45 }}>
                      <div>{sanitizeRawCodesForBody(item.basis)}</div>
                      {item.sourceLabel && (
                        <div style={{ fontSize: "0.7rem", color: "#64748B", marginTop: "3px" }}>
                          Source: {item.sourceLabel}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top", color: "#475569", lineHeight: 1.45 }}>
                      {item.alternativesList?.length
                        ? item.alternativesList.join(", ")
                        : "None listed in approved guidance"}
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
  reportPayload,
  reportId,
  reportMeta,
  token,
  onPayloadUpdated,
  onDownloadPdf,
  downloadingPdf,
  onStartOver,
}) {
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [forceAllOpen, setForceAllOpen] = useState(null);
  const [guideFilter, setGuideFilter] = useState("all");
  const [showPendingDirectory, setShowPendingDirectory] = useState(false);

  const safeModel = model || {};
  const specialties = useMemo(() => safeModel.specialties || [], [safeModel.specialties]);
  const withheldRows = useMemo(() => safeModel.withheldRows || [], [safeModel.withheldRows]);
  const actionGuideRows = useMemo(() => safeModel.actionGuideRows || [], [safeModel.actionGuideRows]);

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
                it.recommendationKey.toLowerCase().includes(q)
            );
        return {
          ...spec,
          items: filteredItems,
        };
      })
      .filter((spec) => spec.items.length > 0);
  }, [specialties, directoryQuery]);

  const filteredWithheldRows = useMemo(() => {
    const q = directoryQuery.trim().toLowerCase();
    if (!q) return withheldRows;
    return withheldRows.filter((it) =>
      [it.medicine, it.specialty, it.driverGene, it.drug_class, it.recommendation_key, it.whyWithheldPlain]
        .filter(Boolean)
        .some((f) => String(f).toLowerCase().includes(q))
    );
  }, [withheldRows, directoryQuery]);

  const filteredGuideRows = useMemo(() => {
    if (guideFilter === "all") return actionGuideRows;
    return actionGuideRows.filter((row) => row.categoryTone === guideFilter);
  }, [actionGuideRows, guideFilter]);

  if (reportPayload && reportPayload.executive_metrics) {
    return (
      <CanonicalPgxReportViewer
        reportId={reportId}
        reportMeta={reportMeta}
        reportPayload={reportPayload}
        token={token}
        onPayloadUpdated={onPayloadUpdated}
        onDownloadPdf={onDownloadPdf}
        downloadingPdf={downloadingPdf}
        onStartOver={onStartOver}
      />
    );
  }

  const {
    vm,
    patientMeta,
    metrics,
    mrs,
    activeRxBanner,
    priorityDirectives,
    phenoconversionAlerts,
    withheldGroups = [],
    references,
    glossary,
  } = safeModel;

  const hasCustomCenter = Boolean(centerInfo?.hasCustomCenter);
  const centerName = centerInfo?.name || "";
  const centerLogo = centerInfo?.logo || "/tectum-logo.png";
  const clinicianName = centerInfo?.clinicianName || patientMeta.physician || "Clinician";

  const pendingDirectoryOpen =
    showPendingDirectory ||
    (Boolean(directoryQuery.trim()) && filteredWithheldRows.length > 0 && filteredSpecialties.length === 0);

  const totalDist = Math.max(1, metrics.catalogTotal);

  const rxToneStyle =
    activeRxBanner.hasConflicts || activeRxBanner.tone === "danger"
      ? { bg: "#FEF2F2", border: "#DC2626", color: "#991B1B" }
      : activeRxBanner.tone === "caution"
        ? { bg: "#FFFBEB", border: "#D97706", color: "#92400E" }
        : activeRxBanner.tone === "ok"
          ? { bg: "#F0FDF4", border: "#86EFAC", color: "#14532D" }
          : { bg: "#F8FAFC", border: "#CBD5E1", color: "#334155" };

  return (
    <div className="pgx-report-body" style={{ background: "#FFFFFF", borderRadius: "12px", border: "1px solid #E2E8F0", padding: "2.25rem 2.75rem" }}>
      <UnifiedFrontMatter
        centerName={hasCustomCenter ? centerName : "Pharmacogenomics Precision Decision Support"}
        centerLogo={centerLogo}
        hasCustomCenter={hasCustomCenter}
        clinicianName={clinicianName}
        patientName={patientMeta.patientName}
        subtitle={`Translational Pharmacogenomics Consultation Report · Report ID: ${patientMeta.reportId} · Date: ${patientMeta.reportDate}`}
        onOpenBrandingModal={onOpenBrandingModal}
      />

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
          Patient &amp; Clinical Information
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1px", background: "#CBD5E1" }}>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>PATIENT NAME</div>
            <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "#0F172A", marginTop: "2px", wordBreak: "break-word" }}>{patientMeta.patientName}</div>
          </div>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>MRN / SAMPLE ID</div>
            <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "#5638B7", marginTop: "2px", wordBreak: "break-word" }}>{patientMeta.mrn}</div>
          </div>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>DOB / AGE / SEX</div>
            <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{patientMeta.dob} · {patientMeta.ageSex}</div>
          </div>
          <div style={{ background: "#FFFFFF", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>HEIGHT / WEIGHT</div>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{patientMeta.heightDisplay} · {patientMeta.weightDisplay}</div>
          </div>
          <div style={{ background: "#F8FAFC", padding: "0.7rem 1rem" }}>
            <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "#64748B" }}>ACTIVE RX / CURRENT MEDICATIONS</div>
            <div style={{ fontSize: "0.86rem", fontWeight: 800, color: "#0F172A", marginTop: "2px", wordBreak: "break-word" }}>{patientMeta.activeRxText}</div>
          </div>
        </div>
      </div>

      <SharedSummariesAndNotices vm={vm} />
      <SharedInputAndAssumptionsBlock vm={vm} />

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            1. Executive Action Metrics &amp; 5-Tier Decision Distribution ({metrics.countsSummaryLine})
          </h2>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: "0.75rem", marginBottom: "0.85rem" }}>
          <div style={{ background: "#FEE2E2", border: "1.5px solid #DC2626", borderRadius: "8px", padding: "0.85rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.55rem", fontWeight: 900, color: "#991B1B" }}>{metrics.inefficacyCount}</div>
            <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#991B1B", marginTop: "2px" }}>LACK OF EFFICACY Ø</div>
          </div>
          <div style={{ background: "#FEE2E2", border: "1.5px solid #DC2626", borderRadius: "8px", padding: "0.85rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.55rem", fontWeight: 900, color: "#991B1B" }}>{metrics.toxicityCount}</div>
            <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#991B1B", marginTop: "2px" }}>TOXICITY ⚠</div>
          </div>
          <div style={{ background: "#FFEDD5", border: "1.5px solid #EA580C", borderRadius: "8px", padding: "0.85rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.55rem", fontWeight: 900, color: "#9A3412" }}>{metrics.increasedCount}</div>
            <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#9A3412", marginTop: "2px" }}>INCREASE ↑</div>
          </div>
          <div style={{ background: "#FFEDD5", border: "1.5px solid #EA580C", borderRadius: "8px", padding: "0.85rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.55rem", fontWeight: 900, color: "#9A3412" }}>{metrics.reducedCount}</div>
            <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#9A3412", marginTop: "2px" }}>REDUCE ↓</div>
          </div>
          <div style={{ background: "#DCFCE7", border: "1.5px solid #16A34A", borderRadius: "8px", padding: "0.85rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.55rem", fontWeight: 900, color: "#14532D" }}>{metrics.standardCount}</div>
            <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#14532D", marginTop: "2px" }}>STANDARD ★</div>
          </div>
        </div>

        <div style={{ display: "flex", height: "12px", borderRadius: "6px", overflow: "hidden", marginBottom: "1rem", border: "1px solid #CBD5E1" }}>
          <div style={{ width: `${(metrics.inefficacyCount / totalDist) * 100}%`, background: "#B91C1C" }} title={`Lack of Efficacy: ${metrics.inefficacyCount}`} />
          <div style={{ width: `${(metrics.toxicityCount / totalDist) * 100}%`, background: "#DC2626" }} title={`Toxicity: ${metrics.toxicityCount}`} />
          <div style={{ width: `${(metrics.increasedCount / totalDist) * 100}%`, background: "#F97316" }} title={`Increased Dose: ${metrics.increasedCount}`} />
          <div style={{ width: `${(metrics.reducedCount / totalDist) * 100}%`, background: "#EA580C" }} title={`Decreased Dose: ${metrics.reducedCount}`} />
          <div style={{ width: `${(metrics.standardCount / totalDist) * 100}%`, background: "#16A34A" }} title={`Standard: ${metrics.standardCount}`} />
        </div>

        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
          background: mrs.applicable && mrs.score >= 60 ? "#FEF2F2" : mrs.applicable && mrs.score >= 25 ? "#FFF7ED" : "#F8FAFC",
          border: `1.5px solid ${mrs.applicable && mrs.score >= 60 ? "#FCA5A5" : mrs.applicable && mrs.score >= 25 ? "#FDBA74" : "#CBD5E1"}`,
          borderRadius: "8px",
          padding: "0.85rem 1.15rem",
        }}>
          <div>
            <div style={{ fontSize: "0.86rem", fontWeight: 900, color: "#0F172A" }}>
              MEDICATION RISK SCORE (MRS™):{" "}
              {mrs.applicable ? `${mrs.score} / 100 (${mrs.riskLevel})` : mrs.riskLevel}
            </div>
            <div style={{ fontSize: "0.76rem", color: "#475569", marginTop: "2px", fontWeight: 600 }}>
              {mrs.applicable ? mrs.componentsText : mrs.summary}
            </div>
          </div>
          <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#334155", background: "#E2E8F0", padding: "5px 10px", borderRadius: "6px", border: "1px solid #CBD5E1" }}>
            Standard means no genetic adjustment indicated by the genes assessed.
          </div>
        </div>
      </section>

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            2. Priority Clinical Directives &amp; Active Prescription Alerts
          </h2>
        </div>

        <div style={{
          background: rxToneStyle.bg,
          border: `1.5px solid ${rxToneStyle.border}`,
          color: rxToneStyle.color,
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
              Verified Actionable Findings ({priorityDirectives.length})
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
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        <span style={{
                          background: sym.text,
                          color: "#FFFFFF",
                          padding: "2px 8px",
                          borderRadius: "4px",
                          fontSize: "0.74rem",
                          fontWeight: 900,
                        }}>
                          {sym.label} · {card.severity}
                        </span>
                        {card.provisional && (
                          <span style={{ fontSize: "0.72rem", fontWeight: 800, padding: "2px 6px", borderRadius: "4px", background: "#FEF3C7", color: "#92400E" }}>
                            PROVISIONAL
                          </span>
                        )}
                        <span style={{ fontWeight: 900, fontSize: "0.94rem", color: "#0F172A" }}>{card.drugLabel}</span>
                      </div>
                      <span style={{ fontSize: "0.78rem", fontWeight: 800, color: "#5638B7" }}>{card.geneCallLabel}</span>
                    </div>

                    <div style={{ padding: "0.9rem 1.05rem", display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: "1rem" }}>
                      <div style={{ fontSize: "0.82rem", color: "#0F172A", lineHeight: 1.5 }}>
                        <strong style={{ color: sym.text }}>Guideline Directive: </strong>{card.rationale}
                      </div>
                      <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "6px", padding: "0.65rem 0.85rem" }}>
                        <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "#064E3B", marginBottom: "0.35rem" }}>
                          Verified In-Class Alternatives (Screened Against Patient Genes):
                        </div>
                        {card.alternatives.length ? (
                          <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.78rem", color: "#1E293B", lineHeight: 1.45 }}>
                            {card.alternatives.map((alt, aIdx) => (
                              <li key={aIdx}>{alt}</li>
                            ))}
                          </ul>
                        ) : (
                          <div style={{ fontSize: "0.77rem", color: "#64748B" }}>
                            No verified in-class alternative listed in the approved rule.
                          </div>
                        )}
                      </div>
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
            <div style={{ fontWeight: 900, fontSize: "0.86rem", color: "#9A3412", marginBottom: "0.35rem" }}>
              CONCOMITANT PHENOCONVERSION ALERT ({phenoconversionAlerts.length})
            </div>
            <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.8rem", color: "#7C2D12", lineHeight: 1.5 }}>
              {phenoconversionAlerts.map((a, idx) => (
                <li key={idx}>{a.note}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            3. Patient Molecular Genotype &amp; Phenotype Translation (Genomind PK/PD Classification)
          </h2>
        </div>
        <SharedGeneResultsTable vm={vm} />
      </section>

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            4. Clinical Decision Support Summary Across 4 Actionability Categories
          </h2>
        </div>

        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem", alignItems: "center" }}>
          {[
            { id: "all", label: `All Assessed (${actionGuideRows.length})` },
            { id: "avoid", label: "LACK OF EFFICACY Ø / TOXICITY ⚠" },
            { id: "increase", label: "INCREASE ↑" },
            { id: "reduce", label: "REDUCE ↓" },
            { id: "standard", label: "STANDARD ★" },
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
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem", tableLayout: "fixed", wordBreak: "break-word" }}>
            <thead>
              <tr style={{ background: "#5638B7", color: "#FFFFFF" }}>
                <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", width: "24%" }}>Medication &amp; Driver</th>
                <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", width: "36%" }}>Genotype Finding &amp; Rule Rationale</th>
                <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", width: "22%" }}>Verified Alternatives</th>
                <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", width: "18%" }}>Key &amp; Severity</th>
              </tr>
            </thead>
            <tbody>
              {filteredGuideRows.map((row, idx) => {
                const cat = getGuideCategoryStyle(row.categoryTone);
                return (
                  <tr key={idx} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 800, color: "#0F172A", fontSize: "0.85rem" }}>{row.drug}</div>
                      <div style={{ fontSize: "0.74rem", color: "#475569", marginTop: "2px" }}>Class: {row.use}</div>
                      <div style={{ fontSize: "0.73rem", fontWeight: 700, color: "#5638B7", marginTop: "2px" }}>{row.geneStatus}</div>
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top" }}>
                      <div style={{ fontWeight: 800, color: "#0F172A", marginBottom: "2px" }}>{row.plainTitle}</div>
                      <div style={{ color: "#334155", lineHeight: 1.45 }}>{row.plainDesc}</div>
                      {row.sourceLabel && (
                        <div style={{ fontSize: "0.7rem", color: "#64748B", marginTop: "3px" }}>
                          Source: {row.sourceLabel}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "0.65rem 0.85rem", verticalAlign: "top", color: "#334155", lineHeight: 1.45 }}>
                      {row.alternativesList?.length
                        ? row.alternativesList.join(", ")
                        : "None listed in approved guidance"}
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
                        <span>{row.action}</span>
                      </div>
                      <div style={{ fontSize: "0.72rem", color: "#0F172A", fontWeight: 700 }}>Severity: {row.severity}</div>
                      {row.provisional && (
                        <div style={{ marginTop: "3px", display: "inline-block", fontSize: "0.68rem", fontWeight: 800, padding: "1px 6px", borderRadius: "4px", background: "#FEF3C7", color: "#92400E" }}>
                          PROVISIONAL
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredGuideRows.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: "0.95rem", textAlign: "center", color: "#64748B" }}>
                    No assessed PGx recommendations match the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ marginBottom: "2.25rem" }}>
        <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.45rem" }}>
          <h2 style={{ fontSize: "1.38rem", fontWeight: 900, color: "#5638B7", margin: 0 }}>
            5. Appendix A: Comprehensive Medication Directory ({metrics.countsSummaryLine})
          </h2>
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
        {filteredSpecialties.length === 0 && (
          <div style={{ padding: "1.5rem", textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
            No assessed PGx recommendation matches the current filter.
          </div>
        )}

        {withheldGroups.length > 0 && (
          <div data-testid="translational-pending-drawer" style={{ marginTop: "1rem", background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "10px", overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap", padding: "0.85rem 1rem", fontSize: "0.8rem", color: "#475569" }}>
              <div>
                <strong>Withheld Medications Summary ({metrics.withheldCount} of {metrics.catalogTotal} in catalog):</strong>{" "}
                {withheldGroups.map((g) => `${g.count} ${g.statusKey}`).join(" • ")}.
              </div>
              <button
                type="button"
                onClick={() => setShowPendingDirectory((prev) => !prev)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  border: "1px solid #CBD5E1",
                  background: "#FFFFFF",
                  color: "#334155",
                  borderRadius: "6px",
                  padding: "0.3rem 0.75rem",
                  fontSize: "0.76rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {pendingDirectoryOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {pendingDirectoryOpen
                  ? "Hide Withheld Catalog"
                  : `View Withheld Catalog (${filteredWithheldRows.length})`}
              </button>
            </div>
            {pendingDirectoryOpen && (
              <div style={{ borderTop: "1px solid #E2E8F0", background: "#FFFFFF", overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.79rem" }}>
                  <thead>
                    <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #E2E8F0" }}>
                      <th style={{ padding: "0.55rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700 }}>SPECIALTY</th>
                      <th style={{ padding: "0.55rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700 }}>MEDICINE &amp; DRIVER</th>
                      <th style={{ padding: "0.55rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700 }}>STATUS &amp; SEVERITY</th>
                      <th style={{ padding: "0.55rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700 }}>PLAIN-LANGUAGE REASON</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWithheldRows.map((item, idx) => (
                      <tr key={`pending-dir-${item.medicine}-${idx}`} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                        <td style={{ padding: "0.55rem 0.85rem", fontWeight: 600, color: "#334155" }}>{item.specialty}</td>
                        <td style={{ padding: "0.55rem 0.85rem" }}>
                          <div style={{ fontWeight: 700, color: "#0F172A" }}>{item.medicine}</div>
                          <div style={{ fontSize: "0.72rem", color: "#5638B7", fontWeight: 600 }}>Driver: {item.driverGene}</div>
                        </td>
                        <td style={{ padding: "0.55rem 0.85rem" }}>
                          <span style={{ display: "inline-block", padding: "0.15rem 0.5rem", borderRadius: "4px", fontSize: "0.73rem", fontWeight: 700, color: "#475569", background: "#F1F5F9" }}>
                            {item.recommendation_key} · {item.severity}
                          </span>
                        </td>
                        <td style={{ padding: "0.55rem 0.85rem", color: "#475569" }}>
                          {sanitizeRawCodesForBody(item.whyWithheldPlain)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <SharedWhatWouldCompleteBlock vm={vm} />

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

      <SharedTechnicalAppendix vm={vm} />
      <div data-testid="pgx-attribution-footer" style={{ fontSize: "0.75rem", color: "#475569", borderTop: "1px solid #CBD5E1", paddingTop: "0.65rem", marginTop: "0.75rem" }}>
        {vm.provenance.attributionFooterText}
      </div>
    </div>
  );
}
