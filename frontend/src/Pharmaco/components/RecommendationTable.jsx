import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search, AlertCircle, CheckCircle2, Info } from "lucide-react";
import {
  WITHHELD_NEUTRAL_STYLE,
  formatWithheldRecommendationLabel,
  getAccurateSeverityForKeyRow,
  getDisplaySeverityForRow,
  getNonKeyClinicalStatus,
  getRecommendationDetails,
  isActionableRecommendation,
  isRecommendedKeyRow,
  isVerifiedStandardRecommendation,
  sortRowsByClinicalSeverity,
  summarizeExcludedRows,
} from "./reportContent";

function SpecialtyGroup({ index, specialty, rows, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen);
  const totalDrugs = rows.length;
  const verifiedRows = rows.filter(isRecommendedKeyRow);
  const majorCount = verifiedRows.filter((r) => ["Critical", "Major"].includes(getAccurateSeverityForKeyRow(r))).length;
  const moderateCount = verifiedRows.filter((r) => getAccurateSeverityForKeyRow(r) === "Moderate").length;
  const verifiedStandardCount = verifiedRows.filter((r) => isVerifiedStandardRecommendation(r)).length;

  return (
    <div
      className="pgx-rec-specialty-card"
      style={{
        border: "1px solid #E2E8F0",
        borderRadius: "10px",
        marginBottom: "1.25rem",
        background: "#fff",
        overflow: "hidden",
        boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
      }}
    >
      <button
        type="button"
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0.75rem 1.15rem",
          background: "#5638B7",
          border: "none",
          borderBottom: open ? "1px solid #4A2DA3" : "none",
          cursor: "pointer",
          textAlign: "left",
          color: "#FFFFFF",
        }}
        onClick={() => setOpen((o) => !o)}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          {open ? <ChevronDown size={18} color="#FFFFFF" /> : <ChevronRight size={18} color="#FFFFFF" />}
          <span style={{ fontWeight: 800, fontSize: "1.15rem", color: "#FFFFFF", letterSpacing: "0.01em" }}>
            {index}. {specialty}
          </span>
          <span style={{ fontSize: "0.85rem", color: "rgba(255, 255, 255, 0.85)" }}>
            — {totalDrugs} medicine{totalDrugs === 1 ? "" : "s"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          {majorCount > 0 ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "9999px",
                fontSize: "0.78rem",
                fontWeight: 800,
                background: "#FEE2E2",
                color: "#991B1B",
                border: "1.5px solid #DC2626",
              }}
            >
              <AlertCircle size={13} />
              {majorCount} major{moderateCount > 0 ? ` · ${moderateCount} moderate` : ""}
            </span>
          ) : moderateCount > 0 ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "9999px",
                fontSize: "0.78rem",
                fontWeight: 800,
                background: "#FFEDD5",
                color: "#9A3412",
                border: "1.5px solid #EA580C",
              }}
            >
              <AlertCircle size={13} color="#9A3412" />
              {moderateCount} moderate
            </span>
          ) : verifiedStandardCount > 0 && verifiedStandardCount === totalDrugs ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "9999px",
                fontSize: "0.78rem",
                fontWeight: 800,
                background: "#DCFCE7",
                color: "#14532D",
                border: "1.5px solid #16A34A",
              }}
            >
              <CheckCircle2 size={13} color="#14532D" />
              All Standard ★
            </span>
          ) : (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "9999px",
                fontSize: "0.78rem",
                fontWeight: 700,
                background: WITHHELD_NEUTRAL_STYLE.bgColor,
                color: WITHHELD_NEUTRAL_STYLE.textColor,
                border: `1.5px solid ${WITHHELD_NEUTRAL_STYLE.borderColor}`,
              }}
            >
              <Info size={13} color={WITHHELD_NEUTRAL_STYLE.textColor} />
              {verifiedRows.length > 0
                ? `${verifiedRows.length} assessed · ${totalDrugs - verifiedRows.length} withheld`
                : "Coverage Review Required"}
            </span>
          )}
        </div>
      </button>

      {open && (
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "0.88rem",
            }}
          >
            <thead>
              <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #E2E8F0" }}>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>
                  MEDICINE
                </th>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>
                  DRUG CLASS &amp; GENE
                </th>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>
                  SEVERITY
                </th>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>
                  RECOMMENDATION
                </th>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>
                  STATUS / TIER
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: "0.85rem 1rem", color: "#64748B" }}>
                    No medication assessment is mapped to this specialty in the current panel. This does not imply a normal result.
                  </td>
                </tr>
              ) : rows.map((row, i) => {
                const isVerifiedKey = isRecommendedKeyRow(row);
                const recDetails = getRecommendationDetails(row.recommendation_key || row.recommendation);
                const sevText = isVerifiedKey ? getDisplaySeverityForRow(row) : "n/a";
                const withheldRecText = !isVerifiedKey ? formatWithheldRecommendationLabel(row) : null;
                const sevTooltip =
                  row.severityWhyText ||
                  (!isVerifiedKey
                    ? `Severity is n/a because clinical guidance is withheld (${withheldRecText}). Severity is assigned only when complete, validated coverage yields a clinical key.`
                    : "");
                const isCritical = isVerifiedKey && sevText === "Critical";
                const isMajor = isVerifiedKey && (sevText === "Major" || isCritical);
                const isModerate = isVerifiedKey && sevText === "Moderate";
                const isMinor = isVerifiedKey && sevText === "Minor";
                const isVerifiedStd = isVerifiedStandardRecommendation(row);
                const sevStyle = isCritical
                  ? { color: "#7F1D1D", background: "#FCA5A5", weight: 800 }
                  : isMajor
                  ? { color: "#DC2626", background: "#FEE2E2", weight: 700 }
                  : isModerate
                  ? { color: "#EA580C", background: "#FFEDD5", weight: 700 }
                  : isMinor
                  ? { color: "#1E3A8A", background: "#DBEAFE", weight: 600 }
                  : isVerifiedKey
                  ? { color: "#14532D", background: "#DCFCE7", weight: 600 }
                  : { color: WITHHELD_NEUTRAL_STYLE.textColor, background: WITHHELD_NEUTRAL_STYLE.bgColor, weight: 600 };

                const tierText = isVerifiedKey
                  ? row.tier || (isVerifiedStd ? "Standard Precautions" : "Clinical Action")
                  : (row.source_authority && row.source_authority !== "None"
                      ? `${row.source_authority} (${row.source_version || "n/a"})`
                      : row.tier || "Not Assessed");
                const tierColor = isMajor
                  ? "#991B1B"
                  : isModerate
                  ? "#9A3412"
                  : isVerifiedKey
                  ? "#14532D"
                  : "#475569";

                return (
                  <tr
                    key={`${row.medicine}-${i}`}
                    style={{
                      borderBottom: "1px solid #F1F5F9",
                      background: isMajor ? "#FFFBFB" : isModerate ? "#FFFDF9" : isVerifiedKey ? "#FFFFFF" : "#F8FAFC",
                    }}
                  >
                    <td style={{ padding: "0.65rem 1rem", fontWeight: 700, color: "#0F172A" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                        <span>{row.medicine}</span>
                        {row.provisional && (
                          <span
                            style={{
                              fontSize: "0.66rem",
                              fontWeight: 800,
                              padding: "0.1rem 0.4rem",
                              borderRadius: "4px",
                              background: "#FEF3C7",
                              color: "#92400E",
                              border: "1px solid #F59E0B",
                            }}
                          >
                            PROVISIONAL
                          </span>
                        )}
                      </div>
                      {(row.displayBasis || row.whyWithheldPlain || row.why_withheld || row.actionability_basis) && (
                        <div style={{ fontSize: "0.73rem", color: "#64748B", fontWeight: 500, marginTop: "2px" }}>
                          {isVerifiedKey
                            ? (row.displayBasis || row.actionability_basis)
                            : (row.whyWithheldPlain || row.displayBasis || row.why_withheld || row.actionability_basis)}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "0.65rem 1rem", color: "#475569" }}>
                      <div>{row.drug_class}</div>
                      {(row.driverGene || row.primary_gene) && (
                        <div style={{ fontSize: "0.73rem", color: "#5638B7", fontWeight: 600, marginTop: "2px" }}>
                          Driver: {row.driverGene || row.primary_gene}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "0.65rem 1rem" }}>
                      <span
                        title={sevTooltip || undefined}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "0.15rem 0.55rem",
                          borderRadius: "4px",
                          fontSize: "0.78rem",
                          fontWeight: sevStyle.weight,
                          color: sevStyle.color,
                          background: sevStyle.background,
                          cursor: sevTooltip ? "help" : "default",
                        }}
                      >
                        <span>{sevText}</span>
                        {!isVerifiedKey && <Info size={11} color={WITHHELD_NEUTRAL_STYLE.textColor} />}
                      </span>
                      {!isVerifiedKey && (
                        <div style={{ fontSize: "0.69rem", color: "#64748B", marginTop: "2px" }}>
                          Withheld (no severity assigned)
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "0.65rem 1rem" }}>
                      {isVerifiedKey ? (
                        <div>
                          <span
                            style={{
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
                              boxShadow: "0 1px 2px rgba(0,0,0,0.03)",
                            }}
                          >
                            <span>{recDetails.label}</span>
                            <span
                              style={{
                                fontWeight: 900,
                                fontSize: "0.95rem",
                                lineHeight: 1,
                                display: "inline-block",
                              }}
                            >
                              {recDetails.symbol}
                            </span>
                          </span>
                          {recDetails.key === "STANDARD" &&
                            row.actionability_basis &&
                            /myopathy|caution|aware|monitoring|adjustments needed/i.test(row.actionability_basis) && (
                              <span
                                style={{
                                  display: "inline-block",
                                  marginLeft: "0.45rem",
                                  fontSize: "0.72rem",
                                  color: "#9A3412",
                                  fontWeight: 600,
                                  verticalAlign: "middle",
                                }}
                              >
                                Caution: {row.actionability_basis}
                              </span>
                            )}
                        </div>
                      ) : (
                        <span
                          data-testid="withheld-recommendation-badge"
                          style={{
                            display: "inline-block",
                            padding: "0.28rem 0.6rem",
                            borderRadius: "6px",
                            fontSize: "0.76rem",
                            fontWeight: 700,
                            lineHeight: 1.35,
                            color: WITHHELD_NEUTRAL_STYLE.textColor,
                            background: WITHHELD_NEUTRAL_STYLE.bgColor,
                            border: `1px solid ${WITHHELD_NEUTRAL_STYLE.borderColor}`,
                          }}
                        >
                          {withheldRecText}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "0.65rem 1rem" }}>
                      <div
                        style={{
                          display: "inline-block",
                          padding: "0.15rem 0.55rem",
                          borderRadius: "4px",
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          color: tierColor,
                        }}
                      >
                        {tierText}
                      </div>
                      {isVerifiedKey && row.assessment_status && (
                        <div style={{ fontSize: "0.72rem", color: "#64748B", marginTop: "2px" }}>
                          {row.assessment_status}
                        </div>
                      )}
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

function RecommendationTable({
  rows = [],
  specialtyCatalog = [],
  whatWouldComplete = [],
  withheldSummaryLine = "",
}) {
  const [query, setQuery] = useState("");
  const [showExcluded, setShowExcluded] = useState(false);

  const verifiedKeyRows = useMemo(() => {
    return sortRowsByClinicalSeverity(rows.filter(isRecommendedKeyRow));
  }, [rows]);

  const excludedSummary = useMemo(() => summarizeExcludedRows(rows), [rows]);

  const outcomeCounts = useMemo(() => {
    const keyCounts = [
      { key: "TOXICITY", label: "Toxicity Risk", bg: "#FEE2E2", text: "#991B1B", border: "#DC2626", count: 0 },
      { key: "LACK OF EFFICACY", label: "Lack of Efficacy", bg: "#FEE2E2", text: "#991B1B", border: "#DC2626", count: 0 },
      { key: "INCREASE", label: "Increase", bg: "#FFEDD5", text: "#9A3412", border: "#EA580C", count: 0 },
      { key: "REDUCE", label: "Reduce", bg: "#FFEDD5", text: "#9A3412", border: "#EA580C", count: 0 },
      { key: "STANDARD", label: "Standard", bg: "#DCFCE7", text: "#14532D", border: "#16A34A", count: 0 },
    ];
    verifiedKeyRows.forEach((r) => {
      const k = String(r.recommendation_key || r.recommendation || "").toUpperCase();
      const target = keyCounts.find((item) => item.key === k);
      if (target) target.count += 1;
    });
    return {
      clinical: keyCounts.filter((c) => c.count > 0),
      withheld: excludedSummary.countsByStatus,
    };
  }, [verifiedKeyRows, excludedSummary]);

  const computedCompletionList = useMemo(() => {
    if (Array.isArray(whatWouldComplete) && whatWouldComplete.length > 0) {
      return [...whatWouldComplete].sort((a, b) => (b.unblocksCount || 0) - (a.unblocksCount || 0));
    }
    const byGene = new Map();
    rows.forEach((r) => {
      if (isRecommendedKeyRow(r)) return;
      const k = String(r.recommendation_key || r.recommendation || "").toUpperCase();
      if (k === "NOT ASSESSED" || k === "INFORMATIONAL") return;
      const gs = Array.isArray(r.genes_involved) && r.genes_involved.length
        ? r.genes_involved
        : [r.primary_gene].filter(Boolean);
      gs.forEach((g) => {
        if (!byGene.has(g)) {
          byGene.set(g, {
            gene: g,
            unblocksCount: 0,
            missingOrUnresolvedPlain: r.whyWithheldPlain || r.why_withheld || getNonKeyClinicalStatus(r),
          });
        }
        byGene.get(g).unblocksCount += 1;
      });
    });
    return Array.from(byGene.values()).sort((a, b) => b.unblocksCount - a.unblocksCount || a.gene.localeCompare(b.gene));
  }, [whatWouldComplete, rows]);

  const sortedPendingRows = useMemo(
    () => sortRowsByClinicalSeverity(excludedSummary.excludedRows),
    [excludedSummary]
  );

  const matchesSearch = (r, q) =>
    r.medicine.toLowerCase().includes(q) ||
    r.drug_class.toLowerCase().includes(q) ||
    r.specialty.toLowerCase().includes(q) ||
    (r.primary_gene || "").toLowerCase().includes(q) ||
    (r.assessment_status || "").toLowerCase().includes(q) ||
    (r.whyWithheldPlain || r.why_withheld || "").toLowerCase().includes(q) ||
    getDisplaySeverityForRow(r).toLowerCase().includes(q) ||
    getNonKeyClinicalStatus(r).toLowerCase().includes(q) ||
    r.recommendation.toLowerCase().includes(q);

  const filtered = useMemo(() => {
    if (!query.trim()) return rows;
    const q = query.trim().toLowerCase();
    return rows.filter((r) => matchesSearch(r, q));
  }, [rows, query]);

  const specialtyNames = useMemo(() => {
    const databaseNames = specialtyCatalog
      .map((specialty) => (typeof specialty === "string" ? specialty : specialty?.name))
      .filter(Boolean);
    return Array.from(new Set(databaseNames));
  }, [specialtyCatalog]);

  const filteredPending = useMemo(() => {
    if (!query.trim()) return sortedPendingRows;
    const q = query.trim().toLowerCase();
    return sortedPendingRows.filter((r) => matchesSearch(r, q));
  }, [sortedPendingRows, query]);

  const groupedBySpecialty = useMemo(() => {
    const map = new Map();
    specialtyNames.forEach((spec) => map.set(spec, []));

    filtered.forEach((r) => {
      const spec = r.specialty || "Unassigned specialty";
      if (!map.has(spec)) map.set(spec, []);
      map.get(spec).push(r);
    });

    map.forEach((specRows, spec) => {
      map.set(spec, sortRowsByClinicalSeverity(specRows));
    });

    return map;
  }, [filtered, specialtyNames]);

  const activeSpecialties = useMemo(() => {
    const allSpecialties = Array.from(groupedBySpecialty.keys());
    if (query.trim()) {
      return allSpecialties.filter((specialty) => groupedBySpecialty.get(specialty)?.length > 0);
    }
    return allSpecialties;
  }, [groupedBySpecialty, query]);

  const actionableTotal = verifiedKeyRows.filter((r) => isActionableRecommendation(r.recommendation)).length;
  const standardTotal = verifiedKeyRows.filter((r) => isVerifiedStandardRecommendation(r)).length;
  const unassessedTotal = excludedSummary.totalExcluded;
  const pendingDrawerOpen = showExcluded || (Boolean(query.trim()) && filteredPending.length > 0 && filtered.length === 0);

  const plainSummaryLine =
    withheldSummaryLine ||
    (unassessedTotal > 0
      ? `${verifiedKeyRows.length} of ${rows.length} drugs have a recommendation; the rest are withheld because: ${excludedSummary.countsByStatus.map((item) => `${item.count} ${item.status}`).join(", ")}.`
      : `${verifiedKeyRows.length} of ${rows.length} drugs have a clinical recommendation.`);

  if (!rows?.length) return null;

  return (
    <section className="pgx-section" style={{ marginTop: "2rem" }}>
      <div style={{ marginBottom: "1.1rem" }}>
        <h2 style={{ fontSize: "1.75rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.45rem 0", letterSpacing: "-0.01em" }}>
          Pharmacogenomics Medication Table
        </h2>
        <p data-testid="table-outcome-summary-line" style={{ fontSize: "0.92rem", color: "#334155", margin: "0 0 0.75rem 0", lineHeight: 1.5 }}>
          <strong>{plainSummaryLine}</strong>{" "}
          <span style={{ color: "#64748B" }}>
            ({verifiedKeyRows.length} assessed across {activeSpecialties.length} sections: {actionableTotal} actionable, {standardTotal} standard; {unassessedTotal} withheld)
          </span>
        </p>

        <div data-testid="table-outcome-counts" style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginBottom: "0.9rem" }}>
          {outcomeCounts.clinical.map((c) => (
            <span
              key={c.key}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "0.24rem 0.6rem",
                borderRadius: "6px",
                fontSize: "0.76rem",
                fontWeight: 800,
                background: c.bg,
                color: c.text,
                border: `1.5px solid ${c.border}`,
              }}
            >
              <span>{c.label}: </span>
              <span>{c.count}</span>
            </span>
          ))}
          {outcomeCounts.withheld.map((w) => (
            <span
              key={w.status}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "0.24rem 0.6rem",
                borderRadius: "6px",
                fontSize: "0.76rem",
                fontWeight: 700,
                background: WITHHELD_NEUTRAL_STYLE.bgColor,
                color: WITHHELD_NEUTRAL_STYLE.textColor,
                border: `1px solid ${WITHHELD_NEUTRAL_STYLE.borderColor}`,
              }}
            >
              <span>{w.status}: </span>
              <span>{w.count}</span>
            </span>
          ))}
        </div>

        {computedCompletionList.length > 0 && (
          <div
            data-testid="table-what-would-complete"
            style={{
              background: "#F8FAFC",
              border: "1px solid #CBD5E1",
              borderRadius: "8px",
              padding: "0.75rem 0.95rem",
              marginBottom: "0.9rem",
            }}
          >
            <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "#0F172A", marginBottom: "0.4rem" }}>
              What would complete this report (sorted by most drugs unblocked):
            </div>
            <ul style={{ margin: 0, paddingLeft: "1.15rem", fontSize: "0.78rem", color: "#334155", lineHeight: 1.45 }}>
              {computedCompletionList.slice(0, 6).map((item) => (
                <li key={item.gene}>
                  <strong>{item.gene}</strong> ({item.unblocksCount || 0} drug{item.unblocksCount === 1 ? "" : "s"} unblocked):{" "}
                  {item.missingOrUnresolvedPlain}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.6rem",
          background: "#fff",
          border: "1px solid #CBD5E1",
          borderRadius: "8px",
          padding: "0.6rem 0.9rem",
          marginBottom: "1.5rem",
          boxShadow: "0 1px 2px rgba(0,0,0,0.03)",
        }}
      >
        <Search size={16} color="#64748B" />
        <input
          type="text"
          placeholder="Search by medicine (e.g. warfarin, clopidogrel), gene, status, or specialty…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{
            border: "none",
            outline: "none",
            width: "100%",
            fontSize: "0.9rem",
            color: "#0F172A",
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            style={{ border: "none", background: "none", color: "#64748B", cursor: "pointer", fontSize: "0.8rem" }}
          >
            Clear
          </button>
        )}
      </div>

      <div className="pgx-rec-groups">
        {activeSpecialties.map((specialty, idx) => (
          <SpecialtyGroup
            key={specialty}
            index={idx + 1}
            specialty={specialty}
            rows={groupedBySpecialty.get(specialty)}
            defaultOpen={!!query.trim() || idx < 3}
          />
        ))}
        {activeSpecialties.length === 0 && (
          <div style={{ padding: "2rem", textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: "8px" }}>
            {query.trim()
              ? `No pharmacogenomic recommendations match "${query}".`
              : "No PGx-specific recommendation is available for this medication list."}
          </div>
        )}
      </div>

      {excludedSummary.totalExcluded > 0 && (
        <div
          data-testid="pending-coverage-drawer"
          style={{
            marginTop: "1.25rem",
            border: "1px solid #CBD5E1",
            borderRadius: "10px",
            background: "#F8FAFC",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              flexWrap: "wrap",
              padding: "0.9rem 1.15rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.86rem", color: "#334155" }}>
              <Info size={16} color="#475569" />
              <span>
                <strong>Pending Coverage &amp; Uncurated Targets ({excludedSummary.totalExcluded}):</strong>{" "}
                {excludedSummary.countsByStatus.map((item) => `${item.count} ${item.status}`).join(" • ")}.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowExcluded((prev) => !prev)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                border: "1px solid #CBD5E1",
                background: "#FFFFFF",
                color: "#334155",
                borderRadius: "6px",
                padding: "0.35rem 0.75rem",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {pendingDrawerOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              {pendingDrawerOpen
                ? "Hide Pending Targets"
                : `View Pending Targets (${filteredPending.length})`}
            </button>
          </div>
          {pendingDrawerOpen && (
            <div style={{ borderTop: "1px solid #E2E8F0", background: "#FFFFFF", overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.83rem" }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #E2E8F0" }}>
                    <th style={{ padding: "0.55rem 0.9rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.75rem" }}>SPECIALTY</th>
                    <th style={{ padding: "0.55rem 0.9rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.75rem" }}>MEDICINE &amp; TARGET GENE</th>
                    <th style={{ padding: "0.55rem 0.9rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.75rem" }}>COVERAGE STATUS</th>
                    <th style={{ padding: "0.55rem 0.9rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.75rem" }}>CLINICAL REVIEW NOTE</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPending.map((r, idx) => (
                    <tr key={`pending-${r.medicine}-${idx}`} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                      <td style={{ padding: "0.55rem 0.9rem", fontWeight: 600, color: "#334155" }}>{r.specialty || "Other"}</td>
                      <td style={{ padding: "0.55rem 0.9rem" }}>
                        <div style={{ fontWeight: 700, color: "#0F172A" }}>{r.medicine}</div>
                        <div style={{ fontSize: "0.73rem", color: "#5638B7", fontWeight: 600 }}>{r.primary_gene || r.drug_class || "—"}</div>
                      </td>
                      <td style={{ padding: "0.55rem 0.9rem" }}>
                        <span style={{ display: "inline-block", padding: "0.15rem 0.5rem", borderRadius: "4px", fontSize: "0.75rem", fontWeight: 600, color: "#475569", background: "#F1F5F9" }}>
                          {getDisplaySeverityForRow(r)}
                        </span>
                      </td>
                      <td style={{ padding: "0.55rem 0.9rem", color: "#475569" }}>
                        <div style={{ fontWeight: 600, color: "#334155" }}>{getNonKeyClinicalStatus(r)}</div>
                        {(r.whyWithheldPlain || r.why_withheld) && (
                          <div style={{ fontSize: "0.73rem", color: "#64748B", marginTop: "2px" }}>{r.whyWithheldPlain || r.why_withheld}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredPending.length === 0 && (
                    <tr>
                      <td colSpan={4} style={{ padding: "0.9rem", textAlign: "center", color: "#64748B" }}>
                        No pending targets match &quot;{query}&quot;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default RecommendationTable;
