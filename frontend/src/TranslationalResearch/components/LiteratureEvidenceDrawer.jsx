import React, { useState } from "react";
import { BookOpen, Search, X, ExternalLink, Copy, Check, FileText, BookmarkPlus } from "lucide-react";

const INITIAL_EVIDENCE_DB = [
  {
    id: "PMID:34218902",
    type: "PubMed Citation",
    title: "Structural basis of potent and selective CDK4/6 inhibition in HR+ breast cancer",
    authors: "Chen Y, Patel R, et al.",
    journal: "Nature Cancer (2023) 4:812-826",
    doi: "10.1038/s43018-023-00572-1",
    relevance: "Target validation & co-crystal binding in ATP pocket (CDK4/6)",
    abstract: "Characterizes the molecular binding kinetics, selectivity index over CDK1/2, and in vitro growth inhibition in ER+/HER2- resistant patient-derived organoid xenografts."
  },
  {
    id: "NCT04829371",
    type: "ClinicalTrials.gov",
    title: "A Phase 1/2 Open-label, Multicenter SAD/MAD Trial of Novel Inhibitor in Advanced Solid Tumors",
    sponsor: "PharmaSafe Translational Oncology Consortium",
    status: "Active, recruiting",
    phase: "Phase 1 / Phase 2a",
    relevance: "FIH starting dose escalation, pharmacokinetic PK/PD sampling, safety monitoring"
  },
  {
    id: "PMID:28753443",
    type: "PubMed Citation",
    title: "Clinical Pharmacokinetics and In Vitro ADME Properties of Oral Targeted Kinase Inhibitors",
    authors: "Hulshof EC, de Vries Schultink AH, et al.",
    journal: "Clin Pharmacokinet (2018) 57:903-925",
    doi: "10.1007/s40262-017-0618-9",
    relevance: "CYP3A4 victim clearance, gut extraction Fg, and food effect bioequivalence"
  },
  {
    id: "PMID:31808605",
    type: "CPIC Guideline",
    title: "CPIC Guideline for CYP2D6 and CYP2C19 Genotypes and Response to Selective Pharmacotherapies",
    authors: "Caudle KE, Sangkuhl K, et al.",
    journal: "Clin Pharmacol Ther (2020) 107:706-718",
    doi: "10.1002/cpt.1706",
    relevance: "Drug-gene interaction guidance, intermediate and poor metabolizer dose reductions"
  },
  {
    id: "DOC:ICH-M12-2024",
    type: "Regulatory Guidance",
    title: "ICH Harmonised Guideline M12: Drug Interaction Studies",
    authors: "International Council for Harmonisation",
    journal: "Adopted May 2024 (US FDA, EMA, PMDA)",
    doi: "ICH-M12-STEP4",
    relevance: "Mechanistic cut-off values for R1 (≥ 1.02), R2, and in vitro transporter inhibition"
  }
];

export default function LiteratureEvidenceDrawer({ isOpen, onClose, onSelectReference }) {
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState("");

  if (!isOpen) return null;

  const filtered = INITIAL_EVIDENCE_DB.filter((item) => {
    const q = query.toLowerCase();
    return (
      item.id.toLowerCase().includes(q) ||
      item.title.toLowerCase().includes(q) ||
      item.relevance.toLowerCase().includes(q) ||
      (item.authors && item.authors.toLowerCase().includes(q))
    );
  });

  const handleCopy = (refId) => {
    navigator.clipboard.writeText(refId);
    setCopiedId(refId);
    setTimeout(() => setCopiedId(""), 2000);
  };

  return (
    <div className="tr-drawer-overlay" onClick={onClose}>
      <div className="tr-drawer-content" onClick={(e) => e.stopPropagation()}>
        <div className="tr-drawer-header">
          <div className="tr-drawer-title-row">
            <BookOpen size={20} color="#059669" />
            <h3>Literature & Evidence Explorer (E)</h3>
          </div>
          <button className="tr-drawer-close" onClick={onClose} title="Close drawer">
            <X size={18} />
          </button>
        </div>

        <p className="tr-drawer-desc">
          Search indexed literature, PMIDs, NCT trial registries, and ICH regulatory guidelines. Quick-attach citations to any measured or predicted variable across the programme.
        </p>

        <div className="tr-drawer-search">
          <Search size={16} color="#64748b" />
          <input
            type="text"
            placeholder="Search by PMID, DOI, NCT ID, Gene, or Keyword..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="tr-drawer-list">
          {filtered.length === 0 ? (
            <div className="tr-drawer-empty">
              No matching citations found. You can enter arbitrary PMIDs or NCT IDs directly into the reference fields.
            </div>
          ) : (
            filtered.map((item) => (
              <div key={item.id} className="tr-drawer-item">
                <div className="tr-drawer-item-top">
                  <span className="tr-drawer-badge">{item.type}</span>
                  <span className="tr-drawer-id">{item.id}</span>
                </div>
                <h4 className="tr-drawer-item-title">{item.title}</h4>
                {item.authors && <div className="tr-drawer-item-meta">{item.authors} &bull; {item.journal}</div>}
                {item.phase && <div className="tr-drawer-item-meta">Sponsor: {item.sponsor} &bull; {item.phase} ({item.status})</div>}
                <div className="tr-drawer-item-relevance">
                  <strong>Relevance:</strong> {item.relevance}
                </div>
                {item.abstract && <p className="tr-drawer-item-abs">{item.abstract}</p>}

                <div className="tr-drawer-item-actions">
                  <button
                    type="button"
                    className="tr-btn-xs"
                    onClick={() => handleCopy(item.id)}
                  >
                    {copiedId === item.id ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                    <span>{copiedId === item.id ? "Copied" : "Copy ID"}</span>
                  </button>
                  {onSelectReference && (
                    <button
                      type="button"
                      className="tr-btn-xs primary"
                      onClick={() => {
                        onSelectReference(item.id);
                        onClose();
                      }}
                    >
                      <BookmarkPlus size={12} />
                      <span>Use Reference</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

