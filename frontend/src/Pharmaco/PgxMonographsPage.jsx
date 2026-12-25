import React, { useState, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Search,
  Dna,
  Filter,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Activity,
  AlertCircle,
  ExternalLink,
  Sparkles,
  RefreshCw,
  X,
  FileText
} from "lucide-react";
import { apiFetch, parseApiError } from "../api";
import { useAuth } from "../context/AuthContext";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/Primitives";
import {
  fetchCatalogMetadata,
} from "../data/catalogApi";
import "./PgxMonographs.css";

const CPIC_LEVELS = ["ALL", "A", "B", "B/C", "C"];

export default function PgxMonographsPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [monographs, setMonographs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [emptyReasonCode, setEmptyReasonCode] = useState("DATA_NOT_LOADED");
  const [emptyReasonText, setEmptyReasonText] = useState("");
  const [sourceMode, setSourceMode] = useState("master_pgx_rules");
  const [selectedMonograph, setSelectedMonograph] = useState(null);

  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") || "");
  const [selectedGene, setSelectedGene] = useState(() => searchParams.get("gene") || "ALL");
  const [geneOverview, setGeneOverview] = useState(null);
  const [loadingGeneOverview, setLoadingGeneOverview] = useState(false);
  const [selectedCpic, setSelectedCpic] = useState("ALL");
  const [selectedSpecs, setSelectedSpecs] = useState([]); 
  const [selectedIndication, setSelectedIndication] = useState("ALL");
  const [selectedEvidence, setSelectedEvidence] = useState("ALL");
  const [selectedGuideline, setSelectedGuideline] = useState("ALL");
  const [clinicalSpecializations, setClinicalSpecializations] = useState([]);
  const [evidenceLevels, setEvidenceLevels] = useState([]);
  const [guidelineOrganizations, setGuidelineOrganizations] = useState([]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    fetchCatalogMetadata(
      ["clinical_specializations", "evidence_levels", "guideline_organizations"],
      token
    )
      .then((data) => {
        if (!active) return;
        setClinicalSpecializations(data.clinical_specializations || []);
        setEvidenceLevels(data.evidence_levels || []);
        setGuidelineOrganizations(data.guideline_organizations || []);
      })
      .catch((err) => {
        if (active) setError(err?.message || "Failed to load catalog metadata");
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    const qParam = searchParams.get("q");
    const gParam = searchParams.get("gene");
    if (qParam != null) setSearchQuery(qParam);
    if (gParam != null) setSelectedGene(gParam || "ALL");
  }, [searchParams]);

  useEffect(() => {
    if (!selectedGene || selectedGene === "ALL" || !token) {
      setGeneOverview(null);
      return undefined;
    }
    let active = true;
    setLoadingGeneOverview(true);
    apiFetch(`/api/pgx/gene/${encodeURIComponent(selectedGene)}/drugs`, {}, token)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active) setGeneOverview(data);
      })
      .catch(() => {
        if (active) setGeneOverview(null);
      })
      .finally(() => {
        if (active) setLoadingGeneOverview(false);
      });
    return () => {
      active = false;
    };
  }, [selectedGene, token]);

  const toggleSpecialization = (spec) => {
    setPage(1);
    if (spec === "ALL") {
      setSelectedSpecs([]);
      setSelectedIndication("ALL");
      return;
    }
    setSelectedSpecs((prev) => {
      const exists = prev.includes(spec);
      return exists ? prev.filter((s) => s !== spec) : [...prev, spec];
    });
  };

  const availableIndications = React.useMemo(() => {
    if (selectedSpecs.length === 0) {
      return clinicalSpecializations.flatMap((s) => s.indications);
    }
    return clinicalSpecializations
      .filter((s) => selectedSpecs.includes(s.specialization))
      .flatMap((s) => s.indications);
  }, [selectedSpecs, clinicalSpecializations]);

  const fetchMonographs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: "25",
      });
      if (searchQuery.trim()) params.append("q", searchQuery.trim());
      if (selectedGene !== "ALL") params.append("gene", selectedGene);
      if (selectedCpic !== "ALL") params.append("cpic_level", selectedCpic);
      if (selectedSpecs.length > 0) params.append("specialization", selectedSpecs.join(","));
      if (selectedIndication !== "ALL") params.append("indication", selectedIndication);
      if (selectedEvidence !== "ALL") params.append("evidence", selectedEvidence);
      if (selectedGuideline !== "ALL") params.append("guideline", selectedGuideline);

      const res = await apiFetch(`/api/pgx/monographs?${params.toString()}`, {}, token);
      if (!res.ok) {
        const errInfo = await parseApiError(res, "Unable to load pharmacogenomic monographs.");
        setError(errInfo);
        setMonographs([]);
        setTotal(0);
        return;
      }
      const data = await res.json();
      const rows = Array.isArray(data.results) ? data.results : [];
      setMonographs(rows);
      setTotal(data.total || 0);
      setTotalPages(data.total_pages || 1);
      setSourceMode(data.source_mode || "master_pgx_rules");
      setEmptyReasonCode(
        data.reason_code || (data.clinpgx_content_enabled === false ? "CLINPGX_CONTENT_DISABLED" : "DATA_NOT_LOADED")
      );
      setEmptyReasonText(
        data.reason_text || "No curated monograph records are loaded for this query; absence is not evidence of safety."
      );
    } catch (err) {
      setError({ rawMessage: err.message || "Network error loading monographs.", action: "Retry or verify backend API status." });
      setMonographs([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, selectedGene, selectedCpic, selectedSpecs, selectedIndication, selectedEvidence, selectedGuideline, token]);

  useEffect(() => {
    const handler = setTimeout(() => {
      fetchMonographs();
    }, 250);
    return () => clearTimeout(handler);
  }, [fetchMonographs]);

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setPage(1);
  };

  const handleCpicSelect = (c) => {
    setSelectedCpic(c);
    setPage(1);
  };



  const getCpicBadgeClass = (level) => {
    if (!level) return "cpic-badge cpic-c";
    const l = level.toUpperCase().replace(/^LEVEL\s+/, "").trim();
    if (l === "A" || l === "A/B") return "cpic-badge cpic-a";
    if (l === "B" || l === "B/C") return "cpic-badge cpic-b";
    return "cpic-badge cpic-c";
  };

  return (
    <div className="pgx-monographs-page">
      <div className="pgx-mono-header">
        <div className="pgx-mono-title-row">
          <div className="pgx-mono-title-wrap">
            <span className="pgx-mono-badge">
              <BookOpen size={14} />{" "}
              {sourceMode === "pgx_drug_monographs"
                ? "PostgreSQL PGx Drug Monographs"
                : "PostgreSQL Curated PGx Rules & Guidelines"}
            </span>
            <h1 className="pgx-mono-title">Pharmacogenomic Drug Monographs</h1>
            <p className="pgx-mono-subtitle">
              Browse <strong>{total.toLocaleString()}</strong> peer-reviewed gene-drug associations, CPIC dosing rules, and therapeutic action guidelines.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => navigate("/drug-to-gene-report")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "10px 18px",
                background: "#2563eb",
                color: "#ffffff",
                fontWeight: "700",
                fontSize: "0.88rem",
                borderRadius: "8px",
                border: "none",
                cursor: "pointer",
                boxShadow: "0 2px 8px rgba(37,99,235,0.25)",
              }}
            >
              <FileText size={16} />
              Generate Drug–Gene CDS Report
            </button>
            <div className="pgx-mono-stats-card">
            <div className="mono-stat-item">
              <span className="mono-stat-val">{total.toLocaleString()}</span>
              <span className="mono-stat-lbl">Active Monographs</span>
            </div>
            <div className="mono-stat-divider" />
            <div className="mono-stat-item">
              <span className="mono-stat-val">17</span>
              <span className="mono-stat-lbl">Core Pharmacogenes</span>
            </div>
          </div>
        </div>
      </div>

        <div className="pgx-mono-toolbar">
          <div className="pgx-mono-search-box">
            <Search size={18} className="search-icon" />
            <input
              type="text"
              placeholder="Search by drug name (e.g. Clopidogrel, Capecitabine, Warfarin)..."
              value={searchQuery}
              onChange={handleSearchChange}
              className="pgx-mono-search-input"
            />
            {searchQuery && (
              <button className="clear-btn" onClick={() => setSearchQuery("")}>
                <X size={15} />
              </button>
            )}
          </div>

          <div className="pgx-mono-filter-group">
            <label className="filter-label">
              <Filter size={14} /> CPIC Level:
            </label>
            <div className="cpic-pills">
              {CPIC_LEVELS.map((c) => (
                <button
                  key={c}
                  className={`cpic-pill ${selectedCpic === c ? "active" : ""}`}
                  onClick={() => handleCpicSelect(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div style={{ background: "var(--surface-card, #ffffff)", border: "1px solid var(--border-subtle, #e2e8f0)", borderRadius: "14px", padding: "14px 18px", marginBottom: "14px", boxShadow: "0 1px 3px rgba(15,23,42,0.04)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
            <div style={{ fontSize: "0.78rem", fontWeight: 800, color: "var(--text-primary, #0f172a)", textTransform: "uppercase", letterSpacing: "0.05em", display: "flex", alignItems: "center", gap: "6px" }}>
              <Dna size={14} color="var(--editorial-accent, #059669)" />
              <span>Bidirectional Gene-to-Drug Explorer</span>
            </div>
            {selectedGene !== "ALL" && (
              <button type="button" onClick={() => { setSelectedGene("ALL"); setPage(1); }} style={{ background: "none", border: "none", color: "#1967d2", fontSize: "0.76rem", fontWeight: 700, cursor: "pointer" }}>
                Clear Gene Filter
              </button>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {["ALL", "CYP2C19", "CYP2D6", "CYP2C9", "SLCO1B1", "DPYD", "TPMT", "NUDT15", "UGT1A1", "CYP3A5", "CYP2B6", "G6PD", "HLA-B*57:01"].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => { setSelectedGene(g); setPage(1); }}
                style={{
                  padding: "5px 12px",
                  borderRadius: "9999px",
                  fontSize: "0.76rem",
                  fontWeight: 700,
                  fontFamily: g === "ALL" ? "inherit" : "var(--font-mono)",
                  border: selectedGene === g ? "1.5px solid var(--editorial-accent)" : "1px solid var(--border-subtle)",
                  background: selectedGene === g ? "var(--accent-soft)" : "var(--surface-elevated)",
                  color: selectedGene === g ? "var(--editorial-accent)" : "var(--text-primary)",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {g === "ALL" ? "All Genes" : g}
              </button>
            ))}
          </div>

          {selectedGene !== "ALL" && (
            <div style={{ marginTop: "12px", paddingTop: "12px", borderTop: "1px solid var(--border-subtle, #e2e8f0)" }}>
              {loadingGeneOverview ? (
                <div style={{ fontSize: "0.82rem", color: "var(--text-secondary, #64748b)" }}>Loading impacted drugs for {selectedGene}…</div>
              ) : geneOverview?.drugs?.length > 0 ? (
                <>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-secondary, #334155)", marginBottom: "8px" }}>
                    <strong style={{ fontFamily: "var(--font-mono)" }}>{geneOverview.gene?.symbol || selectedGene}</strong>
                    {geneOverview.gene?.full_name && geneOverview.gene.full_name !== geneOverview.gene.symbol ? ` — ${geneOverview.gene.full_name}` : ""}
                    {" · "}<strong>{geneOverview.drug_count}</strong> impacted medication(s) across <strong>{geneOverview.rule_count}</strong> curated entries.
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(185px, 1fr))", gap: "8px" }}>
                    {geneOverview.drugs.slice(0, 12).map((d) => {
                      const sev = String(d.highest_severity || "").toLowerCase();
                      const bg = sev === "critical" || sev === "major" ? "#fce8e6" : sev === "moderate" ? "#fef7e0" : "#e6f4ea";
                      const color = sev === "critical" || sev === "major" ? "#c5221f" : sev === "moderate" ? "#b06000" : "#137333";
                      return (
                        <button
                          key={d.drug_name}
                          type="button"
                          onClick={() => navigate(`/drug-to-gene-report?med=${encodeURIComponent(d.drug_name)}&view=flow`)}
                          style={{
                            textAlign: "left",
                            padding: "8px 10px",
                            borderRadius: "10px",
                            border: "1px solid var(--border-subtle, #e2e8f0)",
                            background: "var(--surface-elevated, #f8fafc)",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: "4px",
                          }}
                        >
                          <div style={{ fontWeight: 700, fontSize: "0.84rem", color: "var(--text-primary, #0f172a)" }}>{d.drug_name}</div>
                          <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", alignItems: "center" }}>
                            {d.highest_severity && (
                              <span style={{ fontSize: "0.66rem", fontWeight: 800, padding: "1px 6px", borderRadius: "9999px", background: bg, color }}>
                                {d.highest_severity}
                              </span>
                            )}
                            {d.approved_count > 0 && (
                              <span style={{ fontSize: "0.66rem", fontWeight: 800, padding: "1px 6px", borderRadius: "9999px", background: "#ecfdf5", color: "#047857" }}>
                                {d.approved_count} Approved
                              </span>
                            )}
                            {d.fda_label && (
                              <span style={{ fontSize: "0.66rem", fontWeight: 800, padding: "1px 6px", borderRadius: "9999px", background: "#e8f0fe", color: "#1967d2" }}>
                                FDA
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: "0.82rem", color: "#64748b" }}>No curated medication links loaded for {selectedGene}.</div>
              )}
            </div>
          )}
        </div>

        <div className="pgx-clinical-filters-card" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
              <label style={{ fontSize: "0.85rem", fontWeight: 700, color: "#1e293b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Therapeutic Specializations (Select One or Multiple):
              </label>
              {selectedSpecs.length > 0 && (
                <span style={{ fontSize: "0.8rem", color: "#059669", fontWeight: 700 }}>
                  {selectedSpecs.length} Selected
                </span>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
              <button
                type="button"
                className={`quick-chip ${selectedSpecs.length === 0 ? "active" : ""}`}
                style={{
                  padding: "0.35rem 0.75rem",
                  borderRadius: "20px",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
                onClick={() => toggleSpecialization("ALL")}
              >
                All Specializations (12)
              </button>
              {clinicalSpecializations.map((s) => {
                const isSelected = selectedSpecs.includes(s.specialization);
                return (
                  <button
                    key={s.specialization}
                    type="button"
                    className={`quick-chip ${isSelected ? "active" : ""}`}
                    style={{
                      padding: "0.35rem 0.75rem",
                      borderRadius: "20px",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: isSelected ? "1.5px solid #047857" : "1px solid var(--border-subtle, #e2e8f0)",
                      background: isSelected ? "#047857" : "var(--surface-elevated, #ffffff)",
                      color: isSelected ? "#ffffff" : "var(--text-primary, #334155)",
                    }}
                    onClick={() => toggleSpecialization(s.specialization)}
                  >
                    {isSelected ? `✓ ${s.specialization}` : s.specialization}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
            <div className="clinical-filter-item">
              <label>Indication ({availableIndications.length} available)</label>
              <select
                value={selectedIndication}
                onChange={(e) => {
                  setSelectedIndication(e.target.value);
                  setPage(1);
                }}
                className="clinical-filter-select"
              >
                <option value="ALL">All Indications ({availableIndications.length})</option>
                {availableIndications.map((ind) => (
                  <option key={ind.code} value={ind.code}>
                    {ind.code} — {ind.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="clinical-filter-item">
              <label>Evidence Level</label>
              <select
                value={selectedEvidence}
                onChange={(e) => {
                  setSelectedEvidence(e.target.value);
                  setPage(1);
                }}
                className="clinical-filter-select"
              >
                <option value="ALL">All Evidence Levels</option>
                {evidenceLevels.map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="clinical-filter-item">
              <label>Guideline Source</label>
              <select
                value={selectedGuideline}
                onChange={(e) => {
                  setSelectedGuideline(e.target.value);
                  setPage(1);
                }}
                className="clinical-filter-select"
              >
                <option value="ALL">All Guidelines</option>
                {guidelineOrganizations.map((g) => (
                  <option key={g.abbreviation} value={g.abbreviation}>
                    {g.abbreviation} ({g.name})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="pgx-mono-body">
        {loading ? (
          <LoadingState label="Querying curated clinical PGx monographs from PostgreSQL..." />
        ) : error ? (
          <ErrorState error={error} onRetry={fetchMonographs} />
        ) : monographs.length === 0 ? (
          <div className="pgx-mono-empty" data-testid="monographs-empty-state">
            <EmptyState
              icon={<AlertCircle size={36} color="#94a3b8" />}
              reasonCode={emptyReasonCode}
              title="No monographs available"
              description={emptyReasonText}
              action={
                <button
                  type="button"
                  className="reset-btn"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedGene("ALL");
                    setSelectedCpic("ALL");
                    setSelectedSpecs([]);
                    setSelectedIndication("ALL");
                    setSelectedEvidence("ALL");
                    setSelectedGuideline("ALL");
                  }}
                >
                  Reset All Filters
                </button>
              }
            />
          </div>
        ) : (
          <div className="pgx-mono-table-wrap">
            <table className="pgx-mono-table">
              <thead>
                <tr>
                  <th>Drug Name & Class</th>
                  <th>PGx Gene</th>
                  <th>Variant / Diplotype</th>
                  <th>Metabolizer Phenotype</th>
                  <th>Clinical Dose Adjustment</th>
                  <th>CPIC Level</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {monographs.map((m) => (
                  <tr key={m.id} className="mono-row" onClick={() => setSelectedMonograph(m)}>
                    <td className="mono-drug-col">
                      <div className="mono-drug-name">{m.drug_name}</div>
                      <div className="mono-drug-class">{m.drug_class || m.primary_target || "Small Molecule"}</div>
                    </td>
                    <td>
                      <span className="mono-gene-tag">
                        <Dna size={13} /> {m.pgx_gene || m.target_gene || "N/A"}
                      </span>
                    </td>
                    <td className="mono-variant-cell">
                      {m.variant || "Standard Reference"}
                      {m.rsid && <div className="mono-rsid">{m.rsid}</div>}
                    </td>
                    <td>
                      <span className="mono-pheno-pill">
                        {m.metabolizer_phenotype || "Actionable"}
                      </span>
                    </td>
                    <td className="mono-rec-cell">
                      <div className="mono-rec-text">{m.dose_adjustment || m.mechanism_of_action || "Standard protocol"}</div>
                    </td>
                    <td>
                      <span className={getCpicBadgeClass(m.cpic_level)}>
                        {m.cpic_level ? `CPIC ${m.cpic_level}` : "CPIC Guidelines"}
                      </span>
                      {m.approval_status && (
                        <div style={{ fontSize: "0.7rem", marginTop: "4px", color: m.approval_status === "approved" ? "#059669" : "#b45309", fontWeight: 700, textTransform: "uppercase" }}>
                          {m.approval_status}
                          {m.source_authority ? ` · ${m.source_authority}` : ""}
                        </div>
                      )}
                    </td>
                    <td>
                      <button
                        className="mono-view-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedMonograph(m);
                        }}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pgx-mono-pagination">
          <div className="pgx-page-info">
            Showing <strong>{monographs.length}</strong> of <strong>{total.toLocaleString()}</strong> clinical monographs (Page {page} of {totalPages})
          </div>
          <div className="pgx-page-btns">
            <button
              className="pgx-page-btn"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={16} /> Previous
            </button>
            <span className="pgx-current-page">{page}</span>
            <button
              className="pgx-page-btn"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {selectedMonograph && (
        <div className="mono-modal-overlay" onClick={() => setSelectedMonograph(null)}>
          <div className="mono-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="mono-modal-header">
              <div className="mono-modal-title-group">
                <span className={getCpicBadgeClass(selectedMonograph.cpic_level)}>
                  {selectedMonograph.cpic_level ? `CPIC ${selectedMonograph.cpic_level}` : "CPIC"}
                </span>
                <h2>{selectedMonograph.drug_name}</h2>
                <span className="mono-modal-class">{selectedMonograph.drug_class}</span>
              </div>
              <button className="mono-close-btn" onClick={() => setSelectedMonograph(null)}>
                <X size={20} />
              </button>
            </div>

            <div className="mono-modal-body">
              <div className="mono-genomic-banner">
                <div className="banner-item">
                  <span className="banner-lbl">Pharmacogene</span>
                  <span className="banner-val"><Dna size={15} /> {selectedMonograph.pgx_gene || selectedMonograph.target_gene}</span>
                </div>
                <div className="banner-item">
                  <span className="banner-lbl">Variant / Star Allele</span>
                  <span className="banner-val">{selectedMonograph.variant || "Allele Reference"}</span>
                </div>
                <div className="banner-item">
                  <span className="banner-lbl">Metabolic Phenotype</span>
                  <span className="banner-val">{selectedMonograph.metabolizer_phenotype || "Actionable"}</span>
                </div>
                <div className="banner-item">
                  <span className="banner-lbl">Primary CYP</span>
                  <span className="banner-val">{selectedMonograph.primary_cyp || "N/A"}</span>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "16px" }}>
                <button
                  type="button"
                  onClick={() => navigate(`/drug-to-gene-report?drug=${encodeURIComponent(selectedMonograph.drug_name)}`)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "9px 16px",
                    background: "#2563eb",
                    color: "#ffffff",
                    fontWeight: "700",
                    fontSize: "0.85rem",
                    borderRadius: "8px",
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  <FileText size={15} />
                  Generate Drug–Gene CDS Report for {selectedMonograph.drug_name}
                </button>
              </div>

              <div className="mono-action-box">
                <div className="action-box-head">
                  <ShieldAlert size={18} color="#dc2626" />
                  <h3>Clinical Dosing & Individualized Management</h3>
                </div>
                <p className="action-box-body">
                  {selectedMonograph.dose_adjustment || "Follow standard CPIC / DPWG guidelines for this patient diplotype."}
                </p>
              </div>

              <div className="mono-section">
                <h4>Mechanism of Action</h4>
                <p>{selectedMonograph.mechanism_of_action || "Pharmacodynamic and pharmacokinetic pathways mediated by hepatic cytochrome P450 enzymes."}</p>
              </div>

              <div className="mono-pk-grid">
                <div className="pk-cell">
                  <span className="pk-label">Half-Life</span>
                  <span className="pk-val">{selectedMonograph.half_life || "Variable"}</span>
                </div>
                <div className="pk-cell">
                  <span className="pk-label">Bioavailability</span>
                  <span className="pk-val">{selectedMonograph.bioavailability || "Standard"}</span>
                </div>
                <div className="pk-cell">
                  <span className="pk-label">Protein Binding</span>
                  <span className="pk-val">{selectedMonograph.protein_value || "High"}</span>
                </div>
                <div className="pk-cell">
                  <span className="pk-label">Clearance</span>
                  <span className="pk-val">{selectedMonograph.clearance || "Hepatic/Renal"}</span>
                </div>
                <div className="pk-cell">
                  <span className="pk-label">Route</span>
                  <span className="pk-val">{selectedMonograph.route || "Oral / IV"}</span>
                </div>
                <div className="pk-cell">
                  <span className="pk-label">Renal Excretion</span>
                  <span className="pk-val">{selectedMonograph.renal_ex || "Standard"}</span>
                </div>
              </div>

              {selectedMonograph.common_adr && (
                <div className="mono-section">
                  <h4>Common Adverse Drug Reactions (ADRs)</h4>
                  <div className="adr-chips">
                    {selectedMonograph.common_adr.split(",").map((adr, i) => (
                      <span key={i} className="adr-chip">{adr.trim()}</span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mono-refs">
                {selectedMonograph.pharmgkb_id && (
                  <a
                    href={`https://www.pharmgkb.org/chemical/${selectedMonograph.pharmgkb_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="pharmgkb-link"
                  >
                    View on PharmGKB ({selectedMonograph.pharmgkb_id}) <ExternalLink size={14} />
                  </a>
                )}
                {selectedMonograph.drug_id && (
                  <span className="mono-db-id">Monograph ID: {selectedMonograph.drug_id}</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
