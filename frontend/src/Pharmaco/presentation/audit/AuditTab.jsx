import React, { useState } from "react";
import SourceTraceTab from "../sourceTrace/SourceTraceTab";

// Audit view (clinician/admin only): raw internal states, rule IDs and reason
// codes live here and nowhere else in the clinical presentation.
export default function AuditTab({ reportPayload, reportId, token = "" }) {
  const [subTab, setSubTab] = useState("audit");
  const exec = reportPayload?.executive_metrics || {};
  const stateCounts = exec.state_counts || {};
  const drugTally = reportPayload?.drug_reason_code_counts || exec.drug_reason_code_counts || {};
  const geneTally = reportPayload?.gene_reason_code_counts || exec.gene_reason_code_counts || {};
  const verification =
    reportPayload?.audit?.conversion?.counted_allele_verification || {};
  const decisionDrugs = (reportPayload?.drug_results || []).filter((d) => d.tier);
  const row = (label, value) => (
    <div>
      <strong>{label}:</strong> {value || "—"}
    </div>
  );
  return (
    <section aria-label="Audit" style={{ border: "1px solid #CBD5E1", borderRadius: "4px", background: "#FFFFFF", marginBottom: "1rem", overflow: "hidden" }}>
      <div style={{ background: "#0F2438", color: "#FFFFFF", padding: "0.55rem 0.9rem", fontWeight: 800, fontSize: "0.85rem", display: "flex", gap: "0.6rem", alignItems: "center" }}>
        <span>Audit</span>
        <button type="button" data-testid="audit-subtab-audit" onClick={() => setSubTab("audit")} style={{ background: subTab === "audit" ? "#FFFFFF" : "transparent", color: subTab === "audit" ? "#0F2438" : "#FFFFFF", border: "1px solid #FFFFFF", borderRadius: "9999px", padding: "0.15rem 0.7rem", fontWeight: 700, cursor: "pointer" }}>
          Audit
        </button>
        <button type="button" data-testid="audit-subtab-trace" onClick={() => setSubTab("trace")} style={{ background: subTab === "trace" ? "#FFFFFF" : "transparent", color: subTab === "trace" ? "#0F2438" : "#FFFFFF", border: "1px solid #FFFFFF", borderRadius: "9999px", padding: "0.15rem 0.7rem", fontWeight: 700, cursor: "pointer" }}>
          Source trace
        </button>
      </div>
      {subTab === "trace" ? (
        <SourceTraceTab reportPayload={reportPayload} reportId={reportId} token={token} />
      ) : (
      <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem", fontSize: "0.8rem", color: "#334155", padding: "0.75rem 0.9rem" }}>
        {row("Raw drug states", Object.entries(stateCounts).map(([k, v]) => `${k}: ${v}`).join(" · "))}
        {row("Drug reason-code tally", Object.entries(drugTally).map(([k, v]) => `${k}: ${v}`).join(" · "))}
        {row("Gene reason-code tally", Object.entries(geneTally).map(([k, v]) => `${k}: ${v}`).join(" · "))}
        {row("Counted-allele unverified rsIDs", (verification.unverified_rsids || []).join(", "))}
        {row(
          "Matched rule IDs by drug",
          decisionDrugs.length
            ? decisionDrugs
                .map((d) => `${d.drug_name} [${(d.matched_rules || []).map((m) => m.rule_id).join(", ")}]`)
                .join("; ")
            : ""
        )}
        {row("Operating state", reportPayload?.operating_state || exec.operating_state || "")}
        {row("Engine", reportPayload?.engine_version || "")}
      </div>
      )}
    </section>
  );
}
