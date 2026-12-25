import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useAppConfig } from "../context/ConfigContext";
import ClinicalBadge from "./ClinicalBadge";
import { ExpandableDetail, SegmentedTabs } from "./motion";
import { t } from "../i18n";

/**
 * Responsive medication list driven strictly by DB report_badge_taxonomy:
 * - Desktop (>= 1024px): scannable table
 * - Mobile / Tablet (< 1024px): expandable stacked accordion cards
 */
export default function ResponsiveMedicationList({ items = [], showFilterTabs = true }) {
  const { badgeTaxonomy, badgeByCode } = useAppConfig();
  const [selectedBadge, setSelectedBadge] = useState("ALL");
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());

  const tabs = useMemo(() => {
    const counts = {};
    for (const item of items) {
      const code = String(item?.proposed_action || item?.badge_code || "NO_GUIDELINE_ON_FILE").toUpperCase();
      counts[code] = (counts[code] || 0) + 1;
    }
    const base = [{ key: "ALL", label: t("medications.allFilter"), count: items.length }];
    const sorted = [...badgeTaxonomy].sort((a, b) => (a.severity_rank ?? 99) - (b.severity_rank ?? 99));
    for (const b of sorted) {
      if (counts[b.badge_code]) {
        base.push({ key: b.badge_code, label: b.display_label, count: counts[b.badge_code] });
      }
    }
    return base;
  }, [items, badgeTaxonomy]);

  const filtered = useMemo(() => {
    if (selectedBadge === "ALL") return items;
    return items.filter(
      (item) => String(item?.proposed_action || item?.badge_code || "NO_GUIDELINE_ON_FILE").toUpperCase() === selectedBadge
    );
  }, [items, selectedBadge]);

  const toggleKey = (key) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (!items.length) {
    return (
      <div className="apple-surface" style={{ padding: "1.5rem", textAlign: "center", color: "var(--text-tertiary)" }}>
        {t("common.noResults")}
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      {showFilterTabs && tabs.length > 1 && (
        <SegmentedTabs
          tabs={tabs}
          activeKey={selectedBadge}
          onChange={setSelectedBadge}
          ariaLabel={t("medications.columnStatus")}
        />
      )}

      {/* Desktop Table (>= 1024px) */}
      <div className="pgx-med-table-wrap apple-surface">
        <table className="pgx-med-table">
          <thead>
            <tr>
              <th>{t("medications.columnDrug")}</th>
              <th>{t("medications.columnGenes")}</th>
              <th>{t("medications.columnStatus")}</th>
              <th>{t("medications.columnSource")}</th>
              <th>{t("medications.columnGuidance")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item, idx) => {
              const code = String(item?.proposed_action || item?.badge_code || "NO_GUIDELINE_ON_FILE").toUpperCase();
              const meta = item?.badge_meta || badgeByCode[code];
              const genes = Array.isArray(item?.related_genes) ? item.related_genes.join(", ") : String(item?.related_genes || "—");
              return (
                <tr key={item?.drug_name || idx}>
                  <td style={{ fontWeight: 600 }}>{item?.drug_name}</td>
                  <td className="tabular-nums" style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}>{genes}</td>
                  <td>
                    <ClinicalBadge badgeCode={code} token={meta?.semantic_token} label={meta?.display_label} />
                  </td>
                  <td style={{ whiteSpace: "nowrap", color: "var(--text-secondary)" }}>
                    {item?.guideline_source || item?.source_authority || "—"}
                  </td>
                  <td style={{ color: "var(--text-secondary)", lineHeight: 1.45 }}>
                    {item?.clinician_text || item?.guidance || "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile / Tablet Expandable Accordion Cards (< 1024px) */}
      <div className="pgx-med-cards-wrap">
        {filtered.map((item, idx) => {
          const rowKey = String(item?.drug_name || idx);
          const isOpen = expandedKeys.has(rowKey);
          const code = String(item?.proposed_action || item?.badge_code || "NO_GUIDELINE_ON_FILE").toUpperCase();
          const meta = item?.badge_meta || badgeByCode[code];
          const genes = Array.isArray(item?.related_genes) ? item.related_genes.join(", ") : String(item?.related_genes || "—");
          return (
            <div key={rowKey} className="apple-surface pgx-med-card" style={{ padding: "0.9rem 1rem" }}>
              <button
                type="button"
                className="touch-target"
                onClick={() => toggleKey(rowKey)}
                aria-expanded={isOpen}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                  border: "none",
                  background: "transparent",
                  padding: 0,
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "grid", gap: "0.35rem", minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--text-primary)" }}>
                    {item?.drug_name}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.4rem" }}>
                    <ClinicalBadge badgeCode={code} token={meta?.semantic_token} label={meta?.display_label} />
                    <span className="tabular-nums" style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--text-tertiary)" }}>
                      {genes}
                    </span>
                  </div>
                </div>
                <span aria-hidden="true" style={{ color: "var(--text-tertiary)", flexShrink: 0 }}>
                  {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </button>
              <ExpandableDetail isOpen={isOpen}>
                <div style={{ marginTop: "0.75rem", paddingTop: "0.75rem", borderTop: "1px solid var(--apple-hairline)", display: "grid", gap: "0.4rem", fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>
                  <div>
                    <strong style={{ color: "var(--text-primary)" }}>{t("medications.columnSource")}:</strong>{" "}
                    {item?.guideline_source || item?.source_authority || "—"}
                  </div>
                  <div>{item?.clinician_text || item?.guidance || "—"}</div>
                </div>
              </ExpandableDetail>
            </div>
          );
        })}
      </div>
    </div>
  );
}
