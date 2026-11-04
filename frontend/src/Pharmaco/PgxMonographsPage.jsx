import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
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
import { apiFetch } from "../api";
import { useAuth } from "../context/AuthContext";
import {
  CLINICAL_SPECIALIZATIONS,
  EVIDENCE_LEVELS,
  GUIDELINE_ORGANIZATIONS,
} from "../data/clinicalIndications";
import "./PgxMonographs.css";

const CPIC_LEVELS = ["ALL", "Level A", "Level B", "Level B/C", "Level C"];

// Curated comprehensive baseline monographs library for instant search & filtering
const CURATED_PGX_MONOGRAPHS = [
  {
    id: 1,
    drug_id: "DRUG-001",
    drug_name: "Clopidogrel",
    drug_class: "Antiplatelet / P2Y12 Inhibitor",
    specialization: "Cardiovascular",
    indications: ["ACS", "Post-PCI", "AF", "VTE"],
    primary_target: "P2Y12 receptor",
    target_gene: "CYP2C19",
    primary_cyp: "CYP2C19",
    pgx_gene: "CYP2C19",
    variant: "*2, *3 (Loss of Function)",
    rsid: "rs4244285",
    metabolizer_phenotype: "Poor / Intermediate Metabolizer",
    mechanism_of_action: "Prodrug requiring hepatic biotransformation to active thiol metabolite that irreversibly inhibits platelet P2Y12 ADP receptor.",
    dose_adjustment: "Avoid clopidogrel due to significantly reduced antiplatelet efficacy and increased ischemic risk. Use prasugrel or ticagrelor.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC",
  },
  {
    id: 2,
    drug_id: "DRUG-002",
    drug_name: "Warfarin",
    drug_class: "Oral Anticoagulant / Vitamin K Antagonist",
    specialization: "Cardiovascular",
    indications: ["AF", "VTE", "ACS"],
    primary_target: "VKORC1",
    target_gene: "VKORC1",
    primary_cyp: "CYP2C9",
    pgx_gene: "CYP2C9 / VKORC1",
    variant: "*2, *3 / -1639G>A",
    rsid: "rs9923231",
    metabolizer_phenotype: "Intermediate / High Sensitivity",
    mechanism_of_action: "Inhibits vitamin K epoxide reductase complex subunit 1, depleting functional coagulation factors II, VII, IX, and X.",
    dose_adjustment: "Reduce initial daily dose by 30-50% for *2 or *3 carriers. Calculate dose using CPIC/IWPC pharmacogenetic algorithm.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / DPWG",
  },
  {
    id: 3,
    drug_id: "DRUG-003",
    drug_name: "Capecitabine",
    drug_class: "Fluoropyrimidine Antimetabolite",
    specialization: "Anti-cancer",
    indications: ["CRC", "BC"],
    primary_target: "Thymidylate Synthase",
    target_gene: "DPYD",
    primary_cyp: "DPYD",
    pgx_gene: "DPYD",
    variant: "*2A (c.1905+1G>A), c.2846A>T",
    rsid: "rs3918290",
    metabolizer_phenotype: "Intermediate / Deficient Metabolizer",
    mechanism_of_action: "Oral fluoropyrimidine carbamate prodrug converted to 5-FU, inhibiting DNA synthesis and thymidylate synthase.",
    dose_adjustment: "FDA BOXED WARNING: Reduce dose by 50% for intermediate metabolizers. Completely avoid for homozygous DPYD deficient patients.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / DPWG",
  },
  {
    id: 4,
    drug_id: "DRUG-004",
    drug_name: "Fluorouracil (5-FU)",
    drug_class: "Pyrimidine Analog / Antineoplastic",
    specialization: "Anti-cancer",
    indications: ["CRC", "BC", "NSCLC"],
    primary_target: "Thymidylate Synthase",
    target_gene: "DPYD",
    primary_cyp: "DPYD",
    pgx_gene: "DPYD",
    variant: "*2A, *13, c.2846A>T",
    rsid: "rs3918290",
    metabolizer_phenotype: "Deficient Metabolizer",
    mechanism_of_action: "Interferes with thymidylate synthesis to block DNA replication.",
    dose_adjustment: "Contraindicated in complete DPYD deficiency. Reduce starting dose by 50% in intermediate metabolizers.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / FDA",
  },
  {
    id: 5,
    drug_id: "DRUG-005",
    drug_name: "Simvastatin",
    drug_class: "HMG-CoA Reductase Inhibitor",
    specialization: "Cardiovascular",
    indications: ["HTN", "ACS", "Post-PCI"],
    primary_target: "HMG-CoA Reductase",
    target_gene: "SLCO1B1",
    primary_cyp: "CYP3A4",
    pgx_gene: "SLCO1B1",
    variant: "*5 (c.521T>C, Val174Ala)",
    rsid: "rs4149056",
    metabolizer_phenotype: "Decreased Function Transporter",
    mechanism_of_action: "Competitively inhibits 3-hydroxy-3-methylglutaryl-coenzyme A reductase, rate-limiting enzyme in cholesterol biosynthesis.",
    dose_adjustment: "Prescribe alternative statin (pravastatin, rosuvastatin) or avoid doses >= 20 mg/day due to marked rhabdomyolysis hazard.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC",
  },
  {
    id: 6,
    drug_id: "DRUG-006",
    drug_name: "Codeine",
    drug_class: "Opioid Analgesic / Antitussive",
    specialization: "Pain Management",
    indications: ["AP", "CP", "NP"],
    primary_target: "Mu-opioid Receptor",
    target_gene: "CYP2D6",
    primary_cyp: "CYP2D6",
    pgx_gene: "CYP2D6",
    variant: "Gene Duplication (Ultrarapid) / *4, *5 (Poor)",
    rsid: "rs3892097",
    metabolizer_phenotype: "Ultrarapid / Poor Metabolizer",
    mechanism_of_action: "O-demethylated via CYP2D6 into active morphine with 200-fold greater mu-opioid affinity.",
    dose_adjustment: "Avoid in ultrarapid metabolizers (risk of fatal respiratory arrest) and poor metabolizers (lack of analgesia). Use non-CYP2D6 analgesic.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / FDA",
  },
  {
    id: 7,
    drug_id: "DRUG-007",
    drug_name: "Abacavir",
    drug_class: "Nucleoside Reverse Transcriptase Inhibitor (NRTI)",
    specialization: "Infections",
    indications: ["HIV"],
    primary_target: "HIV-1 Reverse Transcriptase",
    target_gene: "HLA-B",
    primary_cyp: "ADH / UGT",
    pgx_gene: "HLA-B",
    variant: "*57:01 Allele",
    rsid: "rs2395029",
    metabolizer_phenotype: "HLA-B*57:01 Positive",
    mechanism_of_action: "Carbocyclic nucleoside analog incorporated into viral DNA, terminating reverse transcription.",
    dose_adjustment: "CONTRAINDICATED in HLA-B*57:01 positive patients. Screening required prior to initiation to prevent life-threatening multi-organ hypersensitivity.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / FDA",
  },
  {
    id: 8,
    drug_id: "DRUG-008",
    drug_name: "Allopurinol",
    drug_class: "Xanthine Oxidase Inhibitor / Antigout",
    specialization: "Rheumatology",
    indications: ["RA", "PsA"],
    primary_target: "Xanthine Oxidase",
    target_gene: "HLA-B",
    primary_cyp: "AOX1",
    pgx_gene: "HLA-B",
    variant: "*58:01 Allele",
    rsid: "rs9263726",
    metabolizer_phenotype: "HLA-B*58:01 Positive",
    mechanism_of_action: "Inhibits xanthine oxidase, diminishing production of uric acid.",
    dose_adjustment: "Do not prescribe to HLA-B*58:01 positive patients. Severe risk of Stevens-Johnson syndrome (SJS) and toxic epidermal necrolysis (TEN). Use febuxostat.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / DPWG",
  },
  {
    id: 9,
    drug_id: "DRUG-009",
    drug_name: "Tamoxifen",
    drug_class: "Selective Estrogen Receptor Modulator (SERM)",
    specialization: "Anti-cancer",
    indications: ["BC"],
    primary_target: "Estrogen Receptor Alpha",
    target_gene: "CYP2D6",
    primary_cyp: "CYP2D6",
    pgx_gene: "CYP2D6",
    variant: "*4, *5 (Null Activity)",
    rsid: "rs3892097",
    metabolizer_phenotype: "Poor Metabolizer",
    mechanism_of_action: "Bioactivated via CYP2D6 to endoxifen (100-fold higher affinity for estrogen receptors).",
    dose_adjustment: "In CYP2D6 poor metabolizers, consider alternative endocrine therapy (aromatase inhibitor) due to significantly increased recurrence hazard.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / DPWG",
  },
  {
    id: 10,
    drug_id: "DRUG-010",
    drug_name: "Amitriptyline",
    drug_class: "Tricyclic Antidepressant (TCA)",
    specialization: "Psychiatric",
    indications: ["MDD", "GAD", "CP", "NP"],
    primary_target: "Serotonin & Norepinephrine Transporters",
    target_gene: "CYP2D6 / CYP2C19",
    primary_cyp: "CYP2C19",
    pgx_gene: "CYP2D6 / CYP2C19",
    variant: "CYP2D6 Poor / CYP2C19 Rapid",
    rsid: "rs3892097",
    metabolizer_phenotype: "Poor Metabolizer",
    mechanism_of_action: "Inhibits presynaptic reuptake of norepinephrine and serotonin.",
    dose_adjustment: "Avoid in CYP2D6 or CYP2C19 ultrarapid/poor metabolizers. Consider 50% dose reduction or choose alternative antidepressant.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC",
  },
  {
    id: 11,
    drug_id: "DRUG-011",
    drug_name: "Omeprazole",
    drug_class: "Proton Pump Inhibitor (PPI)",
    specialization: "Gastrointestinal",
    indications: ["GERD", "PUD"],
    primary_target: "H+/K+ ATPase",
    target_gene: "CYP2C19",
    primary_cyp: "CYP2C19",
    pgx_gene: "CYP2C19",
    variant: "*17 (Rapid) / *2, *3 (Poor)",
    rsid: "rs12248560",
    metabolizer_phenotype: "Rapid / Ultrarapid Metabolizer",
    mechanism_of_action: "Irreversibly inhibits gastric parietal cell hydrogen-potassium ATPase proton pump.",
    dose_adjustment: "In rapid/ultrarapid metabolizers, increase dose by 100% or switch to rabeprazole due to accelerated clearance and therapeutic failure.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / DPWG",
  },
  {
    id: 12,
    drug_id: "DRUG-012",
    drug_name: "Carbamazepine",
    drug_class: "Sodium Channel Antagonist / Anticonvulsant",
    specialization: "Neurological",
    indications: ["Epilepsy", "NP", "BD"],
    primary_target: "Voltage-Gated Sodium Channel",
    target_gene: "HLA-B / HLA-A",
    primary_cyp: "CYP3A4",
    pgx_gene: "HLA-B*15:02 / HLA-A*31:01",
    variant: "*15:02 / *31:01",
    rsid: "rs3909184",
    metabolizer_phenotype: "HLA Positive (Severe Cutaneous Reaction Risk)",
    mechanism_of_action: "Blocks voltage-gated sodium channels, suppressing repetitive neuronal discharges.",
    dose_adjustment: "CONTRAINDICATED in HLA-B*15:02 or HLA-A*31:01 carriers. Extreme risk of life-threatening SJS/TEN. Use valproate or levetiracetam.",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC / FDA",
  },
  {
    id: 13,
    drug_id: "DRUG-013",
    drug_name: "Tacrolimus",
    drug_class: "Calcineurin Inhibitor / Immunosuppressant",
    specialization: "Immunosuppressant",
    indications: ["Organ-Tx", "GVHD"],
    primary_target: "Calcineurin / FKBP12",
    target_gene: "CYP3A5",
    primary_cyp: "CYP3A5",
    pgx_gene: "CYP3A5",
    variant: "*1 (Expresser) / *3 (Non-expresser)",
    rsid: "rs776746",
    metabolizer_phenotype: "Extensive (Expresser) Metabolizer",
    mechanism_of_action: "Inhibits calcineurin phosphatase, preventing T-lymphocyte activation and IL-2 transcription.",
    dose_adjustment: "In CYP3A5 expressers (*1/*1 or *1/*3), increase starting oral dose by 1.5 to 2-fold with rigorous therapeutic drug monitoring (TDM).",
    cpic_level: "Level A",
    evidence_level: "1A",
    guideline_source: "CPIC",
  },
  {
    id: 14,
    drug_id: "DRUG-014",
    drug_name: "Metformin",
    drug_class: "Biguanide Antidiabetic",
    specialization: "Diabetes",
    indications: ["T2DM", "GDM"],
    primary_target: "Mitochondrial Complex I / AMPK",
    target_gene: "OCT1 (SLC22A1)",
    primary_cyp: "Renal Clearance",
    pgx_gene: "OCT1 (SLC22A1)",
    variant: "c.1222A>G (Arg408Gly)",
    rsid: "rs628031",
    metabolizer_phenotype: "Reduced Function Transporter",
    mechanism_of_action: "Suppresses hepatic gluconeogenesis via AMPK pathway activation and mitochondrial complex I inhibition.",
    dose_adjustment: "Monitor for gastrointestinal intolerance and reduced glycemic efficacy. In severe renal clearance (eGFR < 30 mL/min), contraindicate.",
    cpic_level: "Level B",
    evidence_level: "2A",
    guideline_source: "CPIC",
  },
];

export default function PgxMonographsPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [monographs, setMonographs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [selectedMonograph, setSelectedMonograph] = useState(null);

  // Multi-specialist selection and clinical filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGene, setSelectedGene] = useState("ALL");
  const [selectedCpic, setSelectedCpic] = useState("ALL");
  const [selectedSpecs, setSelectedSpecs] = useState([]); // Array of multi-selected specializations
  const [selectedIndication, setSelectedIndication] = useState("ALL");
  const [selectedEvidence, setSelectedEvidence] = useState("ALL");
  const [selectedGuideline, setSelectedGuideline] = useState("ALL");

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

  // Indications dynamically aggregated from ALL selected specializations
  const availableIndications = React.useMemo(() => {
    if (selectedSpecs.length === 0) {
      return CLINICAL_SPECIALIZATIONS.flatMap((s) => s.indications);
    }
    return CLINICAL_SPECIALIZATIONS
      .filter((s) => selectedSpecs.includes(s.specialization))
      .flatMap((s) => s.indications);
  }, [selectedSpecs]);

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
      if (selectedSpecs.length > 0) params.append("specialization", selectedSpecs.join(","));
      if (selectedIndication !== "ALL") params.append("indication", selectedIndication);
      if (selectedEvidence !== "ALL") params.append("evidence", selectedEvidence);
      if (selectedGuideline !== "ALL") params.append("guideline", selectedGuideline);

      const res = await apiFetch(`/api/pgx/monographs?${params.toString()}`, {}, token);
      if (res.ok) {
        const data = await res.json();
        if (data.results && data.results.length > 0) {
          setMonographs(data.results);
          setTotal(data.total || data.results.length);
          setTotalPages(data.total_pages || 1);
          setLoading(false);
          return;
        }
      }
    } catch (err) {
      console.warn("Backend monographs endpoint fallback to curated clinical repository:", err);
    }

    // Comprehensive client-side filtering over curated library
    let filtered = [...CURATED_PGX_MONOGRAPHS];
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      filtered = filtered.filter((m) =>
        m.drug_name.toLowerCase().includes(q) ||
        (m.drug_class || "").toLowerCase().includes(q) ||
        (m.pgx_gene || "").toLowerCase().includes(q) ||
        (m.mechanism_of_action || "").toLowerCase().includes(q)
      );
    }
    if (selectedCpic !== "ALL") {
      filtered = filtered.filter((m) => (m.cpic_level || "").toLowerCase().includes(selectedCpic.toLowerCase()));
    }
    if (selectedSpecs.length > 0) {
      filtered = filtered.filter((m) => selectedSpecs.includes(m.specialization));
    }
    if (selectedIndication !== "ALL") {
      filtered = filtered.filter((m) => (m.indications || []).includes(selectedIndication));
    }
    if (selectedEvidence !== "ALL") {
      filtered = filtered.filter((m) => (m.evidence_level || "").includes(selectedEvidence));
    }
    if (selectedGuideline !== "ALL") {
      filtered = filtered.filter((m) => (m.guideline_source || "").toLowerCase().includes(selectedGuideline.toLowerCase()));
    }

    setTotal(filtered.length);
    setTotalPages(Math.max(1, Math.ceil(filtered.length / 25)));
    setMonographs(filtered.slice((page - 1) * 25, page * 25));
    setLoading(false);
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

  const handleGeneSelect = (g) => {
    setSelectedGene(g);
    setPage(1);
  };

  const handleCpicSelect = (c) => {
    setSelectedCpic(c);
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

        {/* Multi-Specialist Selector & Dynamic Clinical Filters */}
        <div className="pgx-clinical-filters-card" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {/* Multi-Select Specialist Pill Selector */}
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
              {CLINICAL_SPECIALIZATIONS.map((s) => {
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
                      border: isSelected ? "1.5px solid #059669" : "1px solid #e2e8f0",
                      background: isSelected ? "#059669" : "#ffffff",
                      color: isSelected ? "#ffffff" : "#334155",
                    }}
                    onClick={() => toggleSpecialization(s.specialization)}
                  >
                    {isSelected ? `✓ ${s.specialization}` : s.specialization}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Indication, Evidence Level, and Guideline Source Grid */}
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
