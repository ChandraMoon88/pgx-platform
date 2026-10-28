import React from "react";
import { Card } from "../../components/ui/Primitives";
import { Dna, ExternalLink } from "lucide-react";
import "./PgxList.css";

export default function PgxList({ items }) {
  if (!items || items.length === 0) return null;

  const clean = (val, fallback = "") => {
    if (val === null || val === undefined) return fallback;
    const s = String(val).trim().toLowerCase();
    if (s === "" || s === "null" || s === "none" || s === "undefined" || s === "nan") return fallback;
    return String(val).trim();
  };

  // Deduplicate
  const seen = new Set();
  const uniquePgx = [];

  for (const p of items) {
    const key = `${p.pmid}_${clean(p.gene_symbols)}_${clean(p.variation_name)}`.toLowerCase();
    if (!seen.has(key)) {
      uniquePgx.push(p);
      seen.add(key);
    }
  }

  const displayItems = uniquePgx.slice(0, 20);

  return (
    <div className="pgx-list">
      <div className="section-title-wrap">
        <h3 className="section-title">
          <Dna size={20} color="#059669" /> Pharmacogenomics (PGx) Info ({uniquePgx.length})
        </h3>
      </div>

      <div className="pgx-grid-single-col">
        {displayItems.map((p, i) => {
          const gene = clean(p.gene_symbols, "PGx Gene");
          const variation = clean(p.variation_name) || clean(p.variation_in_text) || "Genetic Variation";
          const journal = clean(p.journal, "Medical Journal");
          const sentence = clean(p.sentence || p.annotation_text || p.publication_text, "Clinical research sentence unavailable.");
          const drugName = clean(p.matched_drug, "Medication Component");

          return (
            <Card key={`${p.pmid}-${i}`} className="pgx-item-card">
              <div className="pgx-card-top">
                <span className="pgx-gene-tag">{gene}</span>
                {drugName && (
                  <span className="pgx-drug-badge">Related Drug: {drugName}</span>
                )}
              </div>

              <div className="pgx-variation-name">{variation}</div>

              <div className="pgx-sentence-box">
                <span className="pgx-source-journal">Source: {journal}</span>
                <p className="pgx-sentence-text">"{sentence}"</p>
              </div>

              <div className="pgx-card-footer">
                {p.pmid ? (
                  <a
                    className="pgx-pmid-link"
                    href={`https://pubmed.ncbi.nlm.nih.gov/${p.pmid}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    PMID: {p.pmid} <ExternalLink size={12} />
                  </a>
                ) : (
                  <span className="pgx-meta-item">PMID: N/A</span>
                )}
                {p.publication_year && (
                  <span className="pgx-meta-item">Year: {p.publication_year}</span>
                )}
              </div>
            </Card>
          );
        })}

        {uniquePgx.length > 20 && (
          <p className="pgx-more-note">
            … and {uniquePgx.length - 20} additional unique pharmacogenomic records found.
          </p>
        )}
      </div>
    </div>
  );
}
