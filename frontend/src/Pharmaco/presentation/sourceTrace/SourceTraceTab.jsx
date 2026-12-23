import React, { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../../api";

// Audit-only source trace (Round 6 Part A): renders ONLY the trace stored in
// the report payload at generation time. Clicking a medicine shows the raw
// cited database rows exactly as stored in the trace.
function RawBlock({ title, value }) {
  if (value == null) return null;
  return (
    <div style={{ marginTop: "0.5rem" }}>
      <div style={{ fontWeight: 800, fontSize: "0.74rem", color: "#0F2438" }}>{title}</div>
      <pre style={{ margin: "0.25rem 0 0", padding: "0.5rem", background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "6px", fontSize: "0.68rem", overflowX: "auto", whiteSpace: "pre-wrap" }}>
        {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

export default function SourceTraceTab({ reportPayload, reportId, token = "" }) {
  const [fetchedTrace, setFetchedTrace] = useState(null);
  const [fetchError, setFetchError] = useState("");
  const [selectedKey, setSelectedKey] = useState(null);
  const [specFilter, setSpecFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const storedTrace = reportPayload?.source_trace || null;

  useEffect(() => {
    if (storedTrace || !reportId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/api/reports/${encodeURIComponent(reportId)}/source-trace`, {}, token);
        if (!res.ok) throw new Error("Source trace endpoint returned " + res.status);
        const data = await res.json();
        if (!cancelled) setFetchedTrace(data?.source_trace || null);
      } catch (err) {
        if (!cancelled) setFetchError(String(err?.message || err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storedTrace, reportId, token]);

  const trace = storedTrace || fetchedTrace;
  const medicines = useMemo(() => trace?.medicines || [], [trace]);
  const specs = useMemo(
    () => Array.from(new Set(medicines.map((m) => m.specialty?.specialty_name).filter(Boolean))).sort(),
    [medicines]
  );
  const visible = useMemo(
    () =>
      medicines.filter(
        (m) =>
          (specFilter === "ALL" || m.specialty?.specialty_name === specFilter) &&
          (!search || String(m.drug_name || "").toLowerCase().includes(search.toLowerCase()))
      ),
    [medicines, specFilter, search]
  );
  const selected = medicines.find((m) => `${m.canonical_drug_id}:${m.drug_name}` === selectedKey) || null;

  if (!trace) {
    return (
      <div style={{ padding: "0.75rem 0.9rem", fontSize: "0.8rem", color: "#334155" }}>
        {fetchError ? `Source trace unavailable: ${fetchError}` : "No source trace was stored with this report (generated before Round 6)."}
      </div>
    );
  }

  return (
    <div style={{ padding: "0.75rem 0.9rem", fontSize: "0.8rem", color: "#334155" }}>
      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", marginBottom: "0.6rem" }}>
        <label>
          Specialty{" "}
          <select value={specFilter} onChange={(e) => setSpecFilter(e.target.value)} data-testid="source-trace-spec-filter">
            <option value="ALL">ALL</option>
            {specs.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Search{" "}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Drug name"
            data-testid="source-trace-search"
          />
        </label>
        <span>
          {(trace.specialty_summary || []).map((s) => `${s.specialty_name}: ${s.screened} screened, ${s.with_decision} with a decision`).join(" · ")}
        </span>
      </div>
      <div style={{ maxHeight: "320px", overflowY: "auto", border: "1px solid #CBD5E1", borderRadius: "6px" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.76rem" }}>
          <thead>
            <tr style={{ background: "#F1F5F9", textAlign: "left" }}>
              <th style={{ padding: "0.4rem 0.6rem" }}>Drug</th>
              <th style={{ padding: "0.4rem 0.6rem" }}>Specialty</th>
              <th style={{ padding: "0.4rem 0.6rem" }}>Decision</th>
              <th style={{ padding: "0.4rem 0.6rem" }}>Provenance</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((m) => (
              <tr
                key={`${m.canonical_drug_id}:${m.drug_name}`}
                onClick={() => setSelectedKey(`${m.canonical_drug_id}:${m.drug_name}`)}
                style={{ cursor: "pointer", borderTop: "1px solid #E2E8F0", background: selectedKey === `${m.canonical_drug_id}:${m.drug_name}` ? "#E0F2FE" : "transparent" }}
                data-testid="source-trace-row"
              >
                <td style={{ padding: "0.4rem 0.6rem", fontWeight: 700 }}>{m.drug_name}</td>
                <td style={{ padding: "0.4rem 0.6rem" }}>{m.specialty?.specialty_name}</td>
                <td style={{ padding: "0.4rem 0.6rem" }}>{m.decision_key}</td>
                <td style={{ padding: "0.4rem 0.6rem" }}>{m.provenance}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {selected ? (
        <div data-testid="source-trace-detail" style={{ marginTop: "0.7rem" }}>
          <div style={{ fontWeight: 900, fontSize: "0.85rem" }}>
            {selected.drug_name} — {selected.decision_key} — {selected.provenance}{selected.provenance_note ? ` (${selected.provenance_note})` : ""}
          </div>
          <RawBlock title="Drug class source (canonical_drugs)" value={selected.drug_class_source} />
          <RawBlock title="Specialty source (canonical_drug_specialties)" value={selected.specialty_source} />
          <RawBlock title="Cited rule rows (master_pgx_rules, verbatim)" value={selected.rules} />
          <RawBlock title="Driving genes" value={selected.driving_genes} />
          <RawBlock title="No-decision chain" value={selected.no_decision_chain} />
          <RawBlock title="Evidence-only annotations (display only, not used for the decision)" value={selected.evidence_only_annotations} />
          <RawBlock title="AI" value={selected.ai} />
          <RawBlock title="Ready-to-run lookup SQL" value={(selected.lookup_sqls || []).join("\n")} />
        </div>
      ) : (
        <div style={{ marginTop: "0.6rem", color: "#64748B" }}>Select a medicine row to view the raw cited database rows.</div>
      )}
      <RawBlock title="AI usage for this report" value={trace.ai} />
    </div>
  );
}
