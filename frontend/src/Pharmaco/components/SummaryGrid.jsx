import React, { useMemo } from "react";
import { Plus } from "lucide-react";

const LEVEL_CLASS = {
  Actionable: "row-actionable",
  "Level 1A": "row-level1a",
  "Level 2A": "row-level2a",
  "Level 3": "row-level3",
  Informative: "row-informative",
};

function isCurrentMedication(drug, currentMedications) {
  if (!currentMedications?.length) return false;
  const drugLower = drug.toLowerCase();
  return currentMedications.some((med) => {
    const medLower = med.toLowerCase();
    return medLower.includes(drugLower) || drugLower.includes(medLower);
  });
}

function SummaryGrid({
  summaryGrid,
  evidenceLevels,
  recommendationTypes,
  recommendationNotes,
  currentMedications,
  onAddToChart,
}) {
  const levels = evidenceLevels?.length
    ? evidenceLevels
    : ["Actionable", "Level 1A", "Level 2A", "Level 3", "Informative"];
  const columns = recommendationTypes?.length
    ? recommendationTypes
    : ["Lack of Efficacy", "Lack of Safety", "Increased Dose", "Reduced Dose"];

  // level -> type -> drug -> source, so each drug chip can show where its
  // recommendation actually comes from (CPIC / DPWG / PharmGKB / FDA Label)
  // rather than presenting every entry as if it carried the same weight.
  const sourceLookup = useMemo(() => {
    const lookup = {};
    for (const note of recommendationNotes || []) {
      lookup[note.evidence_level] ??= {};
      lookup[note.evidence_level][note.recommendation_type] ??= {};
      lookup[note.evidence_level][note.recommendation_type][note.drug] = note.source;
    }
    return lookup;
  }, [recommendationNotes]);

  const totalDrugs = levels.reduce(
    (sum, lvl) => sum + columns.reduce((s2, col) => s2 + (summaryGrid?.[lvl]?.[col]?.length || 0), 0),
    0
  );

  return (
    <section className="pgx-section">
      <h2 className="pgx-section-title">Summary of contraindicated medications</h2>
      <p className="pgx-section-sub">
        Drug recommendations arising from your detected variants, organized by evidence level and
        recommendation type. The small label under each drug shows the source guideline —
        <strong> CPIC/DPWG</strong> pairs have a published, formal dosing guideline; <strong>PharmGKB</strong> and
        <strong> FDA Label</strong> entries are real associations with weaker or narrower backing.
        {currentMedications?.length > 0 && (
          <> Drugs highlighted in teal are already on your chart.</>
        )}
        {onAddToChart && (
          <> Use <Plus size={11} className="pgx-inline-icon" /> next to any drug to add it to your chart for
          interaction or food checks.</>
        )}
      </p>

      <div className="pgx-legend">
        {levels.map((lvl) => (
          <span key={lvl} className={`pgx-legend-chip ${LEVEL_CLASS[lvl] || ""}`}>
            {lvl}
          </span>
        ))}
      </div>

      <div className="pgx-grid-scroll">
        <table className="pgx-summary-table">
          <thead>
            <tr>
              <th className="pgx-grid-corner">Evidence Level</th>
              {columns.map((col) => (
                <th key={col}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {levels.map((lvl) => (
              <tr key={lvl}>
                <td className={`pgx-grid-level ${LEVEL_CLASS[lvl] || ""}`}>{lvl}</td>
                {columns.map((col) => {
                  const drugs = summaryGrid?.[lvl]?.[col] || [];
                  return (
                    <td key={col} className="pgx-grid-cell">
                      {drugs.length === 0 ? (
                        <span className="pgx-grid-empty">—</span>
                      ) : (
                        <ul className="pgx-drug-list">
                          {drugs.map((d) => {
                            const source = sourceLookup[lvl]?.[col]?.[d];
                            const isCurrent = isCurrentMedication(d, currentMedications);
                            return (
                              <li key={d} className={isCurrent ? "pgx-drug-current" : ""}>
                                <span>{d}</span>
                                {source && <span className="pgx-drug-source">{source}</span>}
                                {onAddToChart && !isCurrent && (
                                  <button
                                    type="button"
                                    className="pgx-drug-add"
                                    onClick={() => onAddToChart(d)}
                                    aria-label={`Add ${d} to your chart`}
                                    title={`Add ${d} to your chart`}
                                  >
                                    <Plus size={12} />
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalDrugs === 0 && (
        <p className="pgx-grid-none">
          No actionable medication findings from the variants detected in your file. This does not mean every
          drug is safe for you — only that none of the SNPs in this tool's panel were found in a form that
          triggers a specific recommendation.
        </p>
      )}
    </section>
  );
}

export default SummaryGrid;
