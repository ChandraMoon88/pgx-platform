import React, { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Info, ShieldAlert } from "lucide-react";

export function SharedSummariesAndNotices({ vm }) {
  const { patient, clinicianSummary, howToRead } = vm;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem", marginBottom: "1.5rem" }}>
      {patient.pediatricNotice && (
        <div
          data-testid="pgx-pediatric-notice"
          style={{
            background: "#FFFBEB",
            border: "1.5px solid #D97706",
            borderRadius: "8px",
            padding: "0.85rem 1.1rem",
            color: "#78350F",
            fontSize: "0.84rem",
            display: "flex",
            gap: "0.65rem",
            alignItems: "flex-start",
          }}
        >
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
          <div>
            <strong>Pediatric Patient Notice (Age &lt; 18 years): </strong>
            {patient.pediatricNotice}
          </div>
        </div>
      )}

      {patient.anthropometricWarnings.length > 0 && (
        <div
          data-testid="pgx-anthropometric-warnings"
          style={{
            background: "#FEF2F2",
            border: "1.5px solid #DC2626",
            borderRadius: "8px",
            padding: "0.85rem 1.1rem",
            color: "#991B1B",
            fontSize: "0.83rem",
          }}
        >
          <strong>Input Measurement Validation Warning:</strong>
          <ul style={{ margin: "0.35rem 0 0 0", paddingLeft: "1.2rem" }}>
            {patient.anthropometricWarnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div
        data-testid="pgx-clinician-summary"
        style={{
          background: "#F8FAFC",
          border: "1.5px solid #CBD5E1",
          borderRadius: "8px",
          padding: "0.95rem 1.15rem",
        }}
      >
        <div style={{ fontWeight: 900, fontSize: "0.92rem", color: "#5638B7", marginBottom: "0.45rem" }}>
          {clinicianSummary.title}
        </div>
        <div style={{ fontSize: "0.82rem", color: "#1E293B", lineHeight: 1.55 }}>
          <div>
            <strong>Actionable Findings:</strong>{" "}
            {clinicianSummary.actionableHighlights.length
              ? clinicianSummary.actionableHighlights
                  .map((h) => `${h.medicine} (${h.key} · ${h.severity} · Driver: ${h.driverGene})`)
                  .join("; ")
              : "None detected within complete panel coverage."}
          </div>
          <div style={{ marginTop: "0.25rem" }}>
            <strong>Coverage &amp; Assay Gaps:</strong>{" "}
            {clinicianSummary.coverageGapsCount > 0
              ? `${clinicianSummary.coverageGapsCount} targets require completion or targeted testing (${clinicianSummary.coverageGapGenes.join(", ")}).`
              : "All core targets complete."}
          </div>
          <div style={{ marginTop: "0.25rem" }}>
            <strong>Assumptions:</strong> {vm.inputAndAssumptions.assumptionImpactText}
          </div>
          {clinicianSummary.branchNotes.length > 0 && (
            <div style={{ marginTop: "0.25rem" }}>
              <strong>Condition / Branch Notes:</strong> {clinicianSummary.branchNotes.join(" ")}
            </div>
          )}
        </div>
      </div>

      <div
        data-testid="pgx-how-to-read"
        style={{
          background: "#F5F3FF",
          border: "1px solid #C4B5FD",
          borderRadius: "8px",
          padding: "0.9rem 1.15rem",
        }}
      >
        <div style={{ fontWeight: 800, fontSize: "0.88rem", color: "#4A2DA3", marginBottom: "0.35rem" }}>
          {howToRead.title} (For Patients &amp; Caregivers)
        </div>
        <ul style={{ margin: 0, paddingLeft: "1.2rem", fontSize: "0.8rem", color: "#1E1B4B", lineHeight: 1.5 }}>
          {howToRead.points.map((pt, i) => (
            <li key={i}>{pt}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function SharedInputAndAssumptionsBlock({ vm }) {
  const { inputAndAssumptions, provenance } = vm;
  return (
    <div
      data-testid="pgx-input-assumptions-block"
      style={{
        border: "1.5px solid #CBD5E1",
        borderRadius: "8px",
        padding: "0.9rem 1.1rem",
        marginBottom: "1.5rem",
        background: "#F8FAFC",
        fontSize: "0.79rem",
        color: "#334155",
      }}
    >
      <div style={{ fontWeight: 900, color: "#0F172A", marginBottom: "0.45rem", textTransform: "uppercase" }}>
        Input, Assumptions &amp; Knowledge Provenance
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.4rem 1rem" }}>
        <div><strong>File Type:</strong> {inputAndAssumptions.formatPlain}</div>
        <div>
          <strong>Variants Read / Matched Panel:</strong> {inputAndAssumptions.variantsRead} read ·{" "}
          {inputAndAssumptions.variantsMatchedPanel} core panel calls
        </div>
        <div><strong>Genome Build:</strong> {inputAndAssumptions.genomeBuild}</div>
        <div>
          <strong>Counted Allele:</strong> {inputAndAssumptions.countedAllele}{" "}
          {inputAndAssumptions.dosageConventionAssumed ? "(Assumed numeric 0/1/2 convention)" : "(Verified / nucleotide calls)"}
        </div>
        <div>
          <strong>CPIC Snapshot SHA-256:</strong>{" "}
          {provenance.cpicSnapshotSha256 ? `${provenance.cpicSnapshotSha256.slice(0, 16)}...` : "Unavailable"}
        </div>
        <div><strong>Snapshot Retrieved (UTC):</strong> {provenance.cpicRetrievedAtUtc}</div>
      </div>

      <div style={{ marginTop: "0.55rem", color: "#475569", lineHeight: 1.45 }}>
        <strong>What this assumption affects:</strong> {inputAndAssumptions.assumptionImpactText}
      </div>

      {inputAndAssumptions.dosageConventionAssumed && (
        <div
          data-testid="pgx-dosage-convention-banner"
          style={{
            marginTop: "0.6rem",
            padding: "0.65rem 0.9rem",
            background: "#FFFBEB",
            border: "1.5px solid #F59E0B",
            borderRadius: "6px",
            color: "#78350F",
            fontSize: "0.8rem",
          }}
        >
          <strong>Provisional Numeric Dosage Convention Banner: </strong>
          All clinical recommendations derived from assumed numeric 0/1/2 inputs (including Standard rows) carry a{" "}
          <strong>PROVISIONAL</strong> badge until laboratory allele orientation is confirmed.
        </div>
      )}

      {inputAndAssumptions.palindromicNotice && (
        <div
          data-testid="pgx-palindromic-notice"
          style={{
            marginTop: "0.55rem",
            padding: "0.6rem 0.9rem",
            background: "#FEF2F2",
            border: "1px solid #FCA5A5",
            borderRadius: "6px",
            color: "#991B1B",
            fontSize: "0.8rem",
          }}
        >
          <strong>Palindromic Strand Protection: </strong>
          {inputAndAssumptions.palindromicNotice}
        </div>
      )}
    </div>
  );
}

export function SharedGeneResultsTable({ vm }) {
  return (
    <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflowX: "auto", marginBottom: "1.5rem" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.81rem", tableLayout: "fixed", wordBreak: "break-word" }}>
        <thead>
          <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
            <th style={{ padding: "0.65rem 0.75rem", textAlign: "left", color: "#5638B7", fontWeight: 800, width: "13%" }}>GENE</th>
            <th style={{ padding: "0.65rem 0.75rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "16%" }}>DIPLOTYPE / CALL</th>
            <th style={{ padding: "0.65rem 0.75rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "24%" }}>PHENOTYPE / MODIFIER</th>
            <th style={{ padding: "0.65rem 0.75rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "18%" }}>COVERAGE / CPIC AS</th>
            <th style={{ padding: "0.65rem 0.75rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "29%" }}>CATEGORY &amp; CLINICAL NOTE</th>
          </tr>
        </thead>
        <tbody>
          {vm.genes.rows.map((row, idx) => (
            <tr key={row.gene || idx} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
              <td style={{ padding: "0.6rem 0.75rem", fontWeight: 800, color: "#5638B7" }}>{row.gene}</td>
              <td style={{ padding: "0.6rem 0.75rem", fontWeight: 700, color: "#0F172A" }}>{row.diplotype}</td>
              <td style={{ padding: "0.6rem 0.75rem", color: "#334155" }}>
                <div>{row.phenotype}</div>
                {row.phaseStatus === "Phase required" && row.candidateDiplotypes.length > 0 && (
                  <div style={{ marginTop: "4px", fontSize: "0.73rem", color: "#92400E", background: "#FEF3C7", padding: "3px 6px", borderRadius: "4px" }}>
                    <strong>Candidates:</strong> {row.candidateDiplotypes.join(" or ")} ({row.candidatePhenotypes.join(" / ")}) ·{" "}
                    <strong>Most cautious:</strong> {row.mostCautiousPhenotype}
                  </div>
                )}
              </td>
              <td style={{ padding: "0.6rem 0.75rem", fontWeight: 700, color: "#0F172A" }}>{row.coverageDisplay}</td>
              <td style={{ padding: "0.6rem 0.75rem", color: "#475569", fontSize: "0.77rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap", marginBottom: "2px" }}>
                  <span style={{ fontWeight: 700, color: row.reviewRequired ? "#991B1B" : "#334155" }}>
                    {row.actionCategory}
                  </span>
                  {row.reviewRequired && (
                    <span
                      style={{
                        fontSize: "0.66rem",
                        fontWeight: 800,
                        padding: "1px 5px",
                        borderRadius: "4px",
                        background: "#FEE2E2",
                        color: "#991B1B",
                        border: "1px solid #DC2626",
                      }}
                    >
                      REVIEW REQUIRED
                    </span>
                  )}
                </div>
                <div>{row.plainNote}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SharedWhatWouldCompleteBlock({ vm }) {
  if (!vm.whatWouldComplete.length) return null;
  return (
    <div
      data-testid="pgx-what-would-complete"
      style={{
        border: "1px solid #CBD5E1",
        borderRadius: "8px",
        padding: "0.95rem 1.15rem",
        marginBottom: "1.5rem",
        background: "#FFFFFF",
      }}
    >
      <div style={{ fontWeight: 900, fontSize: "0.95rem", color: "#0F172A", marginBottom: "0.5rem" }}>
        What Would Complete This Report ({vm.whatWouldComplete.length} targets)
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.79rem", tableLayout: "fixed", wordBreak: "break-word" }}>
        <thead>
          <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #CBD5E1" }}>
            <th style={{ padding: "0.5rem 0.65rem", textAlign: "left", width: "14%" }}>GENE / TARGET</th>
            <th style={{ padding: "0.5rem 0.65rem", textAlign: "left", width: "28%" }}>MISSING OR UNRESOLVED LOCI</th>
            <th style={{ padding: "0.5rem 0.65rem", textAlign: "left", width: "28%" }}>DRUGS CURRENTLY WITHHELD</th>
            <th style={{ padding: "0.5rem 0.65rem", textAlign: "left", width: "30%" }}>NEXT STEP TO COMPLETE</th>
          </tr>
        </thead>
        <tbody>
          {vm.whatWouldComplete.map((item, idx) => (
            <tr key={item.gene + idx} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
              <td style={{ padding: "0.5rem 0.65rem", fontWeight: 700, color: "#5638B7" }}>
                <div>{item.gene}</div>
                {item.unblocksCount > 0 && (
                  <div style={{ fontSize: "0.7rem", color: "#334155", fontWeight: 600 }}>
                    Unblocks {item.unblocksCount} drug{item.unblocksCount === 1 ? "" : "s"}
                  </div>
                )}
              </td>
              <td style={{ padding: "0.5rem 0.65rem", color: "#334155" }}>{item.missingOrUnresolvedPlain}</td>
              <td style={{ padding: "0.5rem 0.65rem", color: "#475569" }}>
                {item.blockedDrugs.length ? item.blockedDrugs.slice(0, 8).join(", ") + (item.blockedDrugs.length > 8 ? ` (+${item.blockedDrugs.length - 8} more)` : "") : "Target panel documentation"}
              </td>
              <td style={{ padding: "0.5rem 0.65rem", color: "#0F172A" }}>{item.actionNeeded}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SharedTechnicalAppendix({ vm }) {
  const [open, setOpen] = useState(false);
  const { technicalAppendix, provenance } = vm;
  return (
    <div
      data-testid="pgx-technical-appendix"
      style={{
        marginTop: "1.5rem",
        border: "1px solid #CBD5E1",
        borderRadius: "8px",
        background: "#F8FAFC",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0.75rem 1rem",
          background: "#F1F5F9",
          border: "none",
          cursor: "pointer",
          fontWeight: 800,
          fontSize: "0.84rem",
          color: "#334155",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          Technical Appendix (Raw Reason Codes, Parser Format ID &amp; Full Withheld Catalog)
        </span>
        <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#64748B" }}>
          {technicalAppendix.rawWithheldRows.length} withheld · {technicalAppendix.rawFormatLabel}
        </span>
      </button>
      {open && (
        <div style={{ padding: "0.95rem 1.1rem", fontSize: "0.77rem", color: "#334155", background: "#FFFFFF" }}>
          <div style={{ marginBottom: "0.6rem" }}>
            <strong>Raw Parser Format:</strong> {technicalAppendix.rawFormatLabel} ·{" "}
            <strong>Input SHA-256:</strong> {provenance.inputFileSha256 || "n/a"} ·{" "}
            <strong>CPIC Snapshot SHA-256:</strong> {provenance.cpicSnapshotSha256 || "n/a"}
          </div>
          {Object.keys(technicalAppendix.countsByReason || {}).length > 0 && (
            <div style={{ marginBottom: "0.6rem" }}>
              <strong>Raw QC Reason Counts:</strong>{" "}
              {Object.entries(technicalAppendix.countsByReason)
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ")}
            </div>
          )}
          {technicalAppendix.rawGeneCodes.length > 0 && (
            <div style={{ marginBottom: "0.6rem" }}>
              <strong>Per-Gene Raw Locus Codes:</strong>{" "}
              {technicalAppendix.rawGeneCodes
                .map(
                  (g) =>
                    `${g.gene} [${Object.entries(g.locusReasons)
                      .filter(([, v]) => v && v !== "CALLED")
                      .map(([rs, c]) => `${rs}=${c}`)
                      .join(", ")}]`
                )
                .join(" ; ")}
            </div>
          )}
          <div>
            <strong>Full Withheld Drugs ({technicalAppendix.rawWithheldRows.length}):</strong>{" "}
            {technicalAppendix.rawWithheldRows
              .map((r) => `${r.medicine} (${r.status} · ${r.driverGene})`)
              .join(", ")}
          </div>
        </div>
      )}
    </div>
  );
}
