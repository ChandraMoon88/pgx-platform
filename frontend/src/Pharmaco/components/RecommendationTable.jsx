import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search, AlertCircle, CheckCircle2 } from "lucide-react";
import { SPECIALTIES_ORDER } from "./pgxPanelData";
import { formatRecommendation, getRecommendationDetails } from "./reportContent";

function getSeverityBadgeClass(sev) {
  if (sev === "Major") return "rec-badge-major";
  if (sev === "Moderate") return "rec-badge-moderate";
  return "rec-badge-minimal";
}

function getRecBadgeClass(rec) {
  if (!rec) return "rec-badge-standard";
  if (rec.includes("TOXICITY") || rec.includes("LACK OF EFFICACY")) return "rec-badge-major";
  if (rec.includes("REDUCED") || rec.includes("INCREASED")) return "rec-badge-moderate";
  return "rec-badge-standard";
}

function getTierBadgeClass(tier) {
  if (tier === "Excluded") return "rec-badge-major";
  if (tier && tier.includes("dose adjustment")) return "rec-badge-moderate";
  return "rec-badge-standard";
}

function SpecialtyGroup({ index, specialty, rows, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen);
  const totalDrugs = rows.length;
  const alertCount = rows.filter((r) => r.severity && r.severity !== "Minimal").length;

  return (
    <div className="pgx-rec-specialty-card" style={{
      border: "1px solid #E2E8F0",
      borderRadius: "10px",
      marginBottom: "1.25rem",
      background: "#fff",
      overflow: "hidden",
      boxShadow: "0 1px 3px rgba(0,0,0,0.04)"
    }}>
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

        {alertCount > 0 ? (
          <span style={{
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
          }}>
            <AlertCircle size={13} />
            {alertCount} alert{alertCount > 1 ? "s" : ""}
          </span>
        ) : (
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "9999px",
            fontSize: "0.78rem",
            fontWeight: 800,
            background: "#DCFCE7",
            color: "#14532D",
            border: "1.5px solid #16A34A"
          }}>
            <CheckCircle2 size={13} color="#14532D" />
            Standard ★
          </span>
        )}
      </button>

      {open && (
        <div style={{ overflowX: "auto" }}>
          <table style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "0.88rem",
          }}>
            <thead>
              <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #E2E8F0" }}>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>MEDICINE</th>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>DRUG CLASS</th>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>SEVERITY</th>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>RECOMMENDATION</th>
                <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>TIER</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const isAlert = row.severity && row.severity !== "Minimal";
                const isMajor = row.severity === "Major";
                return (
                  <tr
                    key={`${row.medicine}-${i}`}
                    style={{
                      borderBottom: "1px solid #F1F5F9",
                      background: isMajor ? "#FFFBFB" : isAlert ? "#FFFDF9" : "#FFFFFF",
                    }}
                  >
                    <td style={{ padding: "0.65rem 1rem", fontWeight: 700, color: "#0F172A" }}>
                      {row.medicine}
                    </td>
                    <td style={{ padding: "0.65rem 1rem", color: "#475569" }}>
                      {row.drug_class}
                    </td>
                    <td style={{ padding: "0.65rem 1rem" }}>
                      <span style={{
                        display: "inline-block",
                        padding: "0.15rem 0.55rem",
                        borderRadius: "4px",
                        fontSize: "0.78rem",
                        fontWeight: isAlert ? 700 : 500,
                        color: isMajor ? "#DC2626" : isAlert ? "#EA580C" : "#64748B",
                        background: isMajor ? "#FEE2E2" : isAlert ? "#FFEDD5" : "#F1F5F9",
                      }}>
                        {row.severity || "Minimal"}
                      </span>
                    </td>
                    <td style={{ padding: "0.65rem 1rem" }}>
                      {(() => {
                        const recDetails = getRecommendationDetails(row.recommendation);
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
                    <td style={{ padding: "0.65rem 1rem" }}>
                      <span style={{
                        display: "inline-block",
                        padding: "0.15rem 0.55rem",
                        borderRadius: "4px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        color: row.tier === "Excluded" ? "#991B1B" : row.tier?.includes("dose adjustment") ? "#9A3412" : "#14532D",
                      }}>
                        {row.tier || "Preferred"}
                      </span>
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

function RecommendationTable({ rows = [] }) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    if (!query.trim()) return rows;
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        r.medicine.toLowerCase().includes(q) ||
        r.drug_class.toLowerCase().includes(q) ||
        r.specialty.toLowerCase().includes(q) ||
        r.recommendation.toLowerCase().includes(q)
    );
  }, [rows, query]);

  // Group by SPECIALTIES_ORDER
  const groupedBySpecialty = useMemo(() => {
    const map = new Map();
    SPECIALTIES_ORDER.forEach((spec) => map.set(spec, []));

    filtered.forEach((r) => {
      const spec = r.specialty || "Other";
      if (!map.has(spec)) map.set(spec, []);
      map.get(spec).push(r);
    });

    return map;
  }, [filtered]);

  const activeSpecialties = useMemo(() => {
    return SPECIALTIES_ORDER.filter((s) => (groupedBySpecialty.get(s) || []).length > 0);
  }, [groupedBySpecialty]);

  const flaggedTotal = rows.filter((r) => r.severity && r.severity !== "Minimal").length;

  if (!rows?.length) return null;

  return (
    <section className="pgx-section" style={{ marginTop: "2rem" }}>
      <div style={{ marginBottom: "1.25rem" }}>
        <h2 style={{ fontSize: "1.75rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.45rem 0", letterSpacing: "-0.01em" }}>
          2. Pharmacogenomics Clinical Report
        </h2>
        <p style={{ fontSize: "0.92rem", color: "#64748B", margin: 0, lineHeight: 1.5 }}>
          The pharmacogenomics clinical findings for all evaluated medications ({rows.length} medicines in total, {flaggedTotal} alerts flagged)
          are detailed below across 12 clinical specialties. Every evaluated medicine is presented with its associated gene, clinical severity,
          tier recommendation, actionable guidance, and genomic evidence.
        </p>
      </div>

      <div style={{
        display: "flex",
        alignItems: "center",
        gap: "0.6rem",
        background: "#fff",
        border: "1px solid #CBD5E1",
        borderRadius: "8px",
        padding: "0.6rem 0.9rem",
        marginBottom: "1.5rem",
        boxShadow: "0 1px 2px rgba(0,0,0,0.03)"
      }}>
        <Search size={16} color="#64748B" />
        <input
          type="text"
          placeholder="Search by medicine (e.g. warfarin, docetaxel), class, or specialty…"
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
            No evaluated medicines match "{query}".
          </div>
        )}
      </div>
    </section>
  );
}

export default RecommendationTable;
