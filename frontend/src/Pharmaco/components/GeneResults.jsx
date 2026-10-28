import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

const TIER_CLASS = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];

function GeneCard({ gene }) {
  const [open, setOpen] = useState(false);
  const tierClass = TIER_CLASS[gene.tier] ?? "tier-2";
  const hasDetail = true; // always expandable — even a clean "*1/*1" result should show what was actually tested

  return (
    <div className={`pgx-gene-card ${tierClass}`}>
      <div
        className="pgx-gene-card-head"
        onClick={() => hasDetail && setOpen((o) => !o)}
        role={hasDetail ? "button" : undefined}
        tabIndex={hasDetail ? 0 : undefined}
      >
        <div className="pgx-gene-name-row">
          <span className="pgx-gene-name">{gene.display_name}</span>
          {!gene.data_available && <span className="pgx-gene-nodata">no data in file</span>}
        </div>
        <div className="pgx-gene-diplotype mono">{gene.diplotype}</div>
        <div className="pgx-gene-phenotype-row">
          <span className={`pgx-phenotype-pill ${tierClass}`}>{gene.phenotype}</span>
          {gene.activity_score !== null && gene.activity_score !== undefined && (
            <span className="pgx-activity-score mono">AS {gene.activity_score.toFixed(1)}</span>
          )}
        </div>
        {hasDetail && (
          <button className="pgx-gene-expand" aria-label="Toggle details">
            {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </button>
        )}
      </div>

      {open && hasDetail && (
        <div className="pgx-gene-card-detail">
          {gene.detected_variants?.length > 0 && (
            <div className="pgx-variant-list">
              {gene.detected_variants.map((v) => (
                <div key={v.rsid} className="pgx-variant-row">
                  <span className="mono">{v.rsid}</span>
                  <span className="mono">{v.star_allele}</span>
                  <span>{v.zygosity}</span>
                  <span>{v.function}</span>
                  <span className="mono">{v.genotype_observed}</span>
                </div>
              ))}
            </div>
          )}
          {gene.extra_findings?.length > 0 && (
            <p className="pgx-gene-note">
              {gene.extra_findings.length} additional variant(s) detected beyond the primary diplotype call
              (unphased data — see methodology note).
            </p>
          )}
          {gene.note && <p className="pgx-gene-note">{gene.note}</p>}
          {gene.tested_alleles?.length > 0 && (
            <p className="pgx-gene-coverage">
              <strong>Tested for:</strong> {gene.tested_alleles.join(", ")}
              {gene.detected_variants?.length === 0 && " — none found, so the reference/default allele is assumed."}
            </p>
          )}
          {gene.drugs?.length > 0 && (
            <p className="pgx-gene-drugs">
              <strong>Drugs checked:</strong> {gene.drugs.join(", ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function GeneResults({ geneResults }) {
  if (!geneResults?.length) return null;

  return (
    <section className="pgx-section">
      <h2 className="pgx-section-title">Gene-by-gene results</h2>
      <p className="pgx-section-sub">
        Diplotype and phenotype for each of the {geneResults.length} pharmacogenes checked. Click a card with
        detected variants for the underlying SNP calls.
      </p>
      <div className="pgx-gene-grid">
        {geneResults.map((gene) => (
          <GeneCard key={gene.gene} gene={gene} />
        ))}
      </div>
    </section>
  );
}

export default GeneResults;
