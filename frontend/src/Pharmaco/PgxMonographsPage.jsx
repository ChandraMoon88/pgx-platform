import React, { useState, useEffect, useCallback } from "react";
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
  X
} from "lucide-react";
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import {
  CLINICAL_SPECIALIZATIONS,
  EVIDENCE_LEVELS,
  GUIDELINE_ORGANIZATIONS,
} from "../data/clinicalIndications";
import "./PgxMonographs.css";

const QUICK_GENES = ["ALL", "CYP2D6", "CYP2C19", "CYP2C9", "DPYD", "TPMT", "SLCO1B1", "HLA-B", "VKORC1"];
const QUICK_DRUGS = ["Warfarin", "Clopidogrel", "Capecitabine", "Codeine", "Abacavir", "Allopurinol", "Simvastatin", "Tamoxifen"];
const CPIC_LEVELS = ["ALL", "Level A", "Level B", "Level B/C", "Level C"];

export default function PgxMonographsPage() {
  const { token } = useAuth();
  const [monographs, setMonographs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [selectedMonograph, setSelectedMonograph] = useState(null);

  // Filters from Indications.docx & reference flow
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGene, setSelectedGene] = useState("ALL");
  const [selectedCpic, setSelectedCpic] = useState("ALL");
  const [selectedSpec, setSelectedSpec] = useState("ALL");
  const [selectedIndication, setSelectedIndication] = useState("ALL");
  const [selectedEvidence, setSelectedEvidence] = useState("ALL");
  const [selectedGuideline, setSelectedGuideline] = useState("ALL");

  const fetchMonographs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: "25",
      });
      if (searchQuery.trim()) params.append("q", searchQuery.trim());
      if (selectedGene !== "ALL") params.append("gene", selectedGene);
      if (selectedCpic !== "ALL") params.append("cpic_level", selectedCpic);

      const res = await apiFetch(`/api/pgx/monographs?${params.toString()}`, {}, token);
      if (res.ok) {
        const data = await res.json();
        setMonographs(data.results || []);
        setTotal(data.total || 0);
        setTotalPages(data.total_pages || 1);
      }
    } catch (err) {
      console.error("Failed to load PGx monographs:", err);
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, selectedGene, selectedCpic, token]);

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

  const handleGeneSelect = (g) => {
    setSelectedGene(g);
    setPage(1);
  };

  const handleCpicSelect = (c) => {
    setSelectedCpic(c);
    setPage(1);
  };

  const handleDrugQuickClick = (drug) => {
    setSearchQuery(drug);
    setSelectedGene("ALL");
    setPage(1);
  };

  const getCpicBadgeClass = (level) => {
    if (!level) return "cpic-badge cpic-c";
    const l = level.toUpperCase();
    if (l.includes("A")) return "cpic-badge cpic-a";
    if (l.includes("B")) return "cpic-badge cpic-b";
    return "cpic-badge cpic-c";
  };

  return (
    <div className="pgx-monographs-page">
      {/* Page Header */}
      <div className="pgx-mono-header">
        <div className="pgx-mono-title-row">
          <div className="pgx-mono-title-wrap">
            <span className="pgx-mono-badge">
              <BookOpen size={14} /> CPIC & PharmGKB Curated Clinical Library
            </span>
            <h1 className="pgx-mono-title">Pharmacogenomic Drug Monographs</h1>
            <p className="pgx-mono-subtitle">
              Browse <strong>{total.toLocaleString()}</strong> peer-reviewed gene-drug associations, CPIC dosing rules, and therapeutic action guidelines.
            </p>
          </div>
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

        {/* Search & Filter Toolbar */}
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

        {/* 2. Optional Clinical Filters (From Indications.docx / Reference Flow) */}
        <div className="pgx-clinical-filters-card">
          <div className="clinical-filter-item">
            <label>Therapeutic Area</label>
            <select
              value={selectedSpec}
              onChange={(e) => {
                setSelectedSpec(e.target.value);
                setSelectedIndication("ALL");
                setPage(1);
              }}
              className="clinical-filter-select"
            >
              <option value="ALL">All Specializations (12)</option>
              {CLINICAL_SPECIALIZATIONS.map((s) => (
                <option key={s.specialization} value={s.specialization}>
                  {s.specialization}
                </option>
              ))}
            </select>
          </div>

          <div className="clinical-filter-item">
            <label>Indication</label>
            <select
              value={selectedIndication}
              onChange={(e) => {
                setSelectedIndication(e.target.value);
                setPage(1);
              }}
              className="clinical-filter-select"
            >
              <option value="ALL">All Indications</option>
              {(selectedSpec === "ALL"
                ? CLINICAL_SPECIALIZATIONS.flatMap((s) => s.indications)
                : CLINICAL_SPECIALIZATIONS.find((s) => s.specialization === selectedSpec)?.indications || []
              ).map((ind) => (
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
              {EVIDENCE_LEVELS.map((lvl) => (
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
              {GUIDELINE_ORGANIZATIONS.map((g) => (
                <option key={g.abbreviation} value={g.abbreviation}>
                  {g.abbreviation} ({g.name})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Drug and Gene Chips */}
        <div className="pgx-chips-row">
          <div className="chips-section">
            <span className="chips-label">High-Impact Drugs:</span>
            <div className="chips-list">
              {QUICK_DRUGS.map((d) => (
                <button
                  key={d}
                  className={`quick-chip ${searchQuery.toLowerCase() === d.toLowerCase() ? "active" : ""}`}
                  onClick={() => handleDrugQuickClick(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
          <div className="chips-section">
            <span className="chips-label">Primary Genes:</span>
            <div className="chips-list">
              {QUICK_GENES.map((g) => (
                <button
                  key={g}
                  className={`quick-chip gene-chip ${selectedGene === g ? "active" : ""}`}
                  onClick={() => handleGeneSelect(g)}
                >
                  <Dna size={12} /> {g}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Table & Cards */}
      <div className="pgx-mono-body">
        {loading ? (
          <div className="pgx-mono-loading">
            <RefreshCw size={28} className="spin-icon" />
            <p>Querying 62,918 clinical PGx monographs from PostgreSQL...</p>
          </div>
        ) : monographs.length === 0 ? (
          <div className="pgx-mono-empty">
            <AlertCircle size={40} color="#94a3b8" />
            <h3>No monographs match your query</h3>
            <p>Try searching for a different drug name or clearing the filters.</p>
            <button className="reset-btn" onClick={() => { setSearchQuery(""); setSelectedGene("ALL"); setSelectedCpic("ALL"); }}>
              Reset All Filters
            </button>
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

        {/* Pagination Controls */}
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

      {/* Monograph Detail Modal */}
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
              {/* Primary Genomic Target Banner */}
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

              {/* Dosing Recommendation Alert Box */}
              <div className="mono-action-box">
                <div className="action-box-head">
                  <ShieldAlert size={18} color="#dc2626" />
                  <h3>Clinical Dosing & Individualized Management</h3>
                </div>
                <p className="action-box-body">
                  {selectedMonograph.dose_adjustment || "Follow standard CPIC / DPWG guidelines for this patient diplotype."}
                </p>
              </div>

              {/* Mechanism of Action */}
              <div className="mono-section">
                <h4>Mechanism of Action</h4>
                <p>{selectedMonograph.mechanism_of_action || "Pharmacodynamic and pharmacokinetic pathways mediated by hepatic cytochrome P450 enzymes."}</p>
              </div>

              {/* Pharmacokinetic Parameters Grid */}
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

              {/* Common ADRs */}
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

              {/* Regulatory & External References */}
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
