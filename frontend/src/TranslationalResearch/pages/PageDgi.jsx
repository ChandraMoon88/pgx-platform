import React, { useState } from "react";
import {
  Dna,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ShieldAlert,
  ExternalLink,
  Users
} from "lucide-react";
import TripleControl from "../components/TripleControl";
import { ANCESTRY_GROUPS, PGX_GENES } from "../data/constants";

export default function PageDgi({ dgiData, dossier, onChangeDgiData, onGenerateAnalysis }) {
  const updateField = (field, value) => {
    onChangeDgiData({ ...dgiData, [field]: value });
  };

  const addGeneVariant = () => {
    updateField("geneVariants", [
      ...(dgiData.geneVariants || []),
      {
        gene: "CYP3A5",
        role: "Phase I enzyme",
        starAllele: "*3",
        rsId: "rs776746",
        hgvs: "c.219-237A>G",
        diplotype: "*3/*3",
        zygosity: "Homozygous variant",
        alleleFunction: "No function",
        activityScore: 0,
        predictedPhenotype: "Poor metaboliser",
        phenoconversionDrivers: []
      }
    ]);
  };

  const updateGeneVariant = (idx, key, val) => {
    const list = [...(dgiData.geneVariants || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("geneVariants", list);
  };

  const removeGeneVariant = (idx) => {
    updateField("geneVariants", (dgiData.geneVariants || []).filter((_, i) => i !== idx));
  };

  const addPopFreq = () => {
    updateField("populationFrequencies", [
      ...(dgiData.populationFrequencies || []),
      {
        ancestry: "European / Caucasian",
        alleleFrequency: 0.5,
        source: "CPIC frequency tables",
        sampleSize: 5000
      }
    ]);
  };

  const updatePopFreq = (idx, key, val) => {
    const list = [...(dgiData.populationFrequencies || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("populationFrequencies", list);
  };

  const removePopFreq = (idx) => {
    updateField("populationFrequencies", (dgiData.populationFrequencies || []).filter((_, i) => i !== idx));
  };

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Dna size={15} color="#059669" />
            <span>PAGE 5: DRUG–GENE INTERACTION (03)</span>
          </div>
          <h2 className="tr-page-title">Pharmacogenomic Interactions & Allelic Risk Stratification</h2>
          <p className="tr-page-desc">
            Define gene-variant impacts on exposure, efficacy, and adverse reaction risk across global ancestry cohorts; formulate genotype-guided dosing guidelines.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Actionable PGx Evidence</span>
            <span className="tr-comp-val text-emerald">
              CPIC Level {dgiData.clinicalAssociation?.cpicLevel || "B"}
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: "85%" }} />
          </div>
          <div className="tr-comp-sub">
            FDA Category: <strong>{dgiData.clinicalAssociation?.fdaCategory || "Actionable PGx"}</strong>
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-section-title">Block 3.1: Pharmacogenomics Setup & Prioritized Framework</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label required">Drug Name (from Dossier)</label>
              <input
                type="text"
                className="tr-input font-bold"
                readOnly
                value={dgiData.drugName || dossier.compoundName || "Apexiclib"}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Ancestry Population of Focus</label>
              <select
                className="tr-select"
                value={dgiData.focusPopulation || "Global / Admixed Cohort"}
                onChange={(e) => updateField("focusPopulation", e.target.value)}
              >
                {ANCESTRY_GROUPS.map((anc) => (
                  <option key={anc} value={anc}>{anc}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Clinical Outcome of Primary Interest</label>
              <select
                className="tr-select"
                value={dgiData.outcomeOfInterest || "Exposure (PK)"}
                onChange={(e) => updateField("outcomeOfInterest", e.target.value)}
              >
                <option value="Exposure (PK)">Exposure (PK)</option>
                <option value="Efficacy">Efficacy</option>
                <option value="Adverse-reaction risk">Adverse-reaction risk</option>
                <option value="Dose requirement">Dose requirement</option>
                <option value="All">All outcomes</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Guideline Source to Prioritize</label>
              <select
                className="tr-select"
                value={dgiData.prioritizedGuideline || "CPIC"}
                onChange={(e) => updateField("prioritizedGuideline", e.target.value)}
              >
                <option value="CPIC">CPIC (Clinical Pharmacogenetics Implementation Consortium)</option>
                <option value="DPWG">DPWG (Dutch Pharmacogenetics Working Group)</option>
                <option value="FDA Table">FDA Table of Pharmacogenetic Associations</option>
                <option value="PharmGKB">PharmGKB Clinical Annotations</option>
                <option value="EMA">EMA Summary of Product Characteristics</option>
                <option value="All">All consensus sources</option>
              </select>
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 3.2: Candidate PGx Genes & Star-Allele Variants</div>
            <button type="button" className="tr-btn-xs primary" onClick={addGeneVariant}>
              <Plus size={12} /> Add Gene Variant
            </button>
          </div>

          {(dgiData.geneVariants || []).map((gv, idx) => (
            <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
              <div className="tr-grid-4">
                <div className="tr-field-group">
                  <label className="tr-label">Gene</label>
                  <select
                    className="tr-select font-bold"
                    value={gv.gene}
                    onChange={(e) => updateGeneVariant(idx, "gene", e.target.value)}
                  >
                    {PGX_GENES.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Gene Role</label>
                  <select
                    className="tr-select"
                    value={gv.role}
                    onChange={(e) => updateGeneVariant(idx, "role", e.target.value)}
                  >
                    {[
                      "Phase I enzyme",
                      "Phase II enzyme",
                      "Uptake transporter",
                      "Efflux transporter",
                      "Drug target or receptor",
                      "Pharmacodynamic pathway gene",
                      "HLA or hypersensitivity gene",
                      "Disease-risk modifier"
                    ].map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Star Allele & Diplotype</label>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <input
                      type="text"
                      className="tr-input"
                      placeholder="e.g. *3"
                      value={gv.starAllele}
                      onChange={(e) => updateGeneVariant(idx, "starAllele", e.target.value)}
                    />
                    <input
                      type="text"
                      className="tr-input font-bold"
                      placeholder="e.g. *3/*3"
                      value={gv.diplotype}
                      onChange={(e) => updateGeneVariant(idx, "diplotype", e.target.value)}
                    />
                  </div>
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">rsID / HGVS</label>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <input
                      type="text"
                      className="tr-input font-mono"
                      placeholder="rs776746"
                      value={gv.rsId}
                      onChange={(e) => updateGeneVariant(idx, "rsId", e.target.value)}
                    />
                    <input
                      type="text"
                      className="tr-input font-mono"
                      placeholder="c.219-237A>G"
                      value={gv.hgvs}
                      onChange={(e) => updateGeneVariant(idx, "hgvs", e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="tr-grid-3" style={{ marginTop: "6px" }}>
                <div className="tr-field-group">
                  <label className="tr-label">Zygosity</label>
                  <select
                    className="tr-select"
                    value={gv.zygosity}
                    onChange={(e) => updateGeneVariant(idx, "zygosity", e.target.value)}
                  >
                    {[
                      "Homozygous reference",
                      "Heterozygous",
                      "Homozygous variant",
                      "Hemizygous",
                      "Copy-number gain",
                      "Copy-number loss"
                    ].map((z) => (
                      <option key={z} value={z}>{z}</option>
                    ))}
                  </select>
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Allele Function</label>
                  <select
                    className="tr-select"
                    value={gv.alleleFunction}
                    onChange={(e) => updateGeneVariant(idx, "alleleFunction", e.target.value)}
                  >
                    <option value="Normal">Normal function</option>
                    <option value="Decreased">Decreased function</option>
                    <option value="No function">No function</option>
                    <option value="Increased">Increased function</option>
                    <option value="Uncertain">Uncertain</option>
                  </select>
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Predicted Metabolizer Phenotype</label>
                  <select
                    className="tr-select font-bold"
                    value={gv.predictedPhenotype}
                    onChange={(e) => updateGeneVariant(idx, "predictedPhenotype", e.target.value)}
                  >
                    {[
                      "Ultrarapid metaboliser",
                      "Rapid metaboliser",
                      "Normal metaboliser",
                      "Intermediate metaboliser",
                      "Poor metaboliser",
                      "Increased function",
                      "Normal function",
                      "Decreased function",
                      "Poor function",
                      "Allele present",
                      "Allele absent",
                      "Indeterminate"
                    ].map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginTop: "6px", display: "flex", justifyContent: "flex-end" }}>
                <button type="button" className="tr-del-btn" onClick={() => removeGeneVariant(idx)}>
                  <Trash2 size={13} /> Remove Variant
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 3.3: Global Ancestry Allele & Phenotype Frequencies</div>
            <button type="button" className="tr-btn-xs" onClick={addPopFreq}>
              <Plus size={12} /> Add Ancestry Frequency
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Ancestry Population</th>
                  <th>Allele / Phenotype Frequency (0 - 1)</th>
                  <th>Database Source</th>
                  <th>Sample Size (n)</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(dgiData.populationFrequencies || []).map((pf, idx) => (
                  <tr key={idx}>
                    <td>
                      <select
                        className="tr-select"
                        value={pf.ancestry}
                        onChange={(e) => updatePopFreq(idx, "ancestry", e.target.value)}
                      >
                        {ANCESTRY_GROUPS.map((a) => (
                          <option key={a} value={a}>{a}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="1"
                        className="tr-input font-bold"
                        value={pf.alleleFrequency}
                        onChange={(e) => updatePopFreq(idx, "alleleFrequency", Number(e.target.value))}
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={pf.source}
                        onChange={(e) => updatePopFreq(idx, "source", e.target.value)}
                      >
                        {["gnomAD", "1000 Genomes", "PharmGKB", "CPIC frequency tables", "Published cohort", "In-house"].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        className="tr-input"
                        value={pf.sampleSize}
                        onChange={(e) => updatePopFreq(idx, "sampleSize", Number(e.target.value))}
                      />
                    </td>
                    <td>
                      <button type="button" className="tr-del-btn" onClick={() => removePopFreq(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 3.4 & 3.5: Clinical Association & Consensus Recommendations</div>
          <div className="tr-grid-3">
            <div className="tr-field-group">
              <label className="tr-label">Effect Type</label>
              <select
                className="tr-select"
                value={dgiData.clinicalAssociation?.effectType || "Increased exposure"}
                onChange={(e) =>
                  updateField("clinicalAssociation", {
                    ...dgiData.clinicalAssociation,
                    effectType: e.target.value
                  })
                }
              >
                {[
                  "Increased exposure",
                  "Decreased exposure",
                  "Reduced prodrug activation",
                  "Reduced efficacy",
                  "Increased efficacy",
                  "Increased toxicity",
                  "Hypersensitivity",
                  "Change in dose requirement"
                ].map((eff) => (
                  <option key={eff} value={eff}>{eff}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Effect Size & Metric</label>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input font-bold"
                  placeholder="e.g. 1.45"
                  value={dgiData.clinicalAssociation?.effectSize || ""}
                  onChange={(e) =>
                    updateField("clinicalAssociation", {
                      ...dgiData.clinicalAssociation,
                      effectSize: Number(e.target.value)
                    })
                  }
                />
                <select
                  className="tr-select"
                  style={{ width: "140px" }}
                  value={dgiData.clinicalAssociation?.metric || "AUC ratio"}
                  onChange={(e) =>
                    updateField("clinicalAssociation", {
                      ...dgiData.clinicalAssociation,
                      metric: e.target.value
                    })
                  }
                >
                  <option value="AUC ratio">AUC ratio</option>
                  <option value="Cmax ratio">Cmax ratio</option>
                  <option value="Odds ratio">Odds ratio</option>
                  <option value="Hazard ratio">Hazard ratio</option>
                  <option value="Percent dose change">% dose change</option>
                </select>
              </div>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">95% Confidence Interval</label>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  placeholder="Lower"
                  value={dgiData.clinicalAssociation?.ciLower || 1.22}
                  onChange={(e) =>
                    updateField("clinicalAssociation", {
                      ...dgiData.clinicalAssociation,
                      ciLower: Number(e.target.value)
                    })
                  }
                />
                <span style={{ alignSelf: "center" }}>to</span>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  placeholder="Upper"
                  value={dgiData.clinicalAssociation?.ciUpper || 1.72}
                  onChange={(e) =>
                    updateField("clinicalAssociation", {
                      ...dgiData.clinicalAssociation,
                      ciUpper: Number(e.target.value)
                    })
                  }
                />
              </div>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">CPIC Evidence Level</label>
              <select
                className="tr-select"
                value={dgiData.clinicalAssociation?.cpicLevel || "B"}
                onChange={(e) =>
                  updateField("clinicalAssociation", {
                    ...dgiData.clinicalAssociation,
                    cpicLevel: e.target.value
                  })
                }
              >
                <option value="A">Level A (High quality evidence)</option>
                <option value="B">Level B (Moderate quality)</option>
                <option value="C">Level C (Low quality)</option>
                <option value="D">Level D (Preliminary)</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">FDA Table PGx Category</label>
              <select
                className="tr-select font-bold"
                value={dgiData.clinicalAssociation?.fdaCategory || "Actionable PGx"}
                onChange={(e) =>
                  updateField("clinicalAssociation", {
                    ...dgiData.clinicalAssociation,
                    fdaCategory: e.target.value
                  })
                }
              >
                <option value="Testing required">Testing required (Boxed Warning / Contraindicated)</option>
                <option value="Testing recommended">Testing recommended</option>
                <option value="Actionable PGx">Actionable PGx</option>
                <option value="Informative PGx">Informative PGx</option>
                <option value="Not listed">Not listed</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Study Type & Reference</label>
              <input
                type="text"
                className="tr-input"
                placeholder="Reference PMID / DOI"
                value={dgiData.clinicalAssociation?.reference || ""}
                onChange={(e) =>
                  updateField("clinicalAssociation", {
                    ...dgiData.clinicalAssociation,
                    reference: e.target.value
                  })
                }
              />
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label required">Consensus Clinical Action *</label>
              <select
                className="tr-select font-bold"
                value={dgiData.recommendation?.action || "Titrate with monitoring"}
                onChange={(e) =>
                  updateField("recommendation", {
                    ...dgiData.recommendation,
                    action: e.target.value
                  })
                }
              >
                {[
                  "No change",
                  "Reduce dose",
                  "Increase dose",
                  "Choose an alternative drug",
                  "Avoid or contraindicated",
                  "Test before treatment",
                  "Titrate with monitoring"
                ].map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Dose Adjustment (%)</label>
              <input
                type="number"
                step="5"
                className="tr-input font-bold"
                value={dgiData.recommendation?.doseAdjustmentPercent || 25}
                onChange={(e) =>
                  updateField("recommendation", {
                    ...dgiData.recommendation,
                    doseAdjustmentPercent: Number(e.target.value)
                  })
                }
              />
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 3.6 & 3.7: Diagnostic Assay & Clinical Trial PGx Stratification</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label">Genotyping Method</label>
              <select
                className="tr-select"
                value={dgiData.testing?.method || "Targeted PCR or TaqMan"}
                onChange={(e) =>
                  updateField("testing", {
                    ...dgiData.testing,
                    method: e.target.value
                  })
                }
              >
                {[
                  "Targeted PCR or TaqMan",
                  "Genotyping array",
                  "Targeted NGS panel",
                  "Exome or genome sequencing",
                  "Long-read sequencing",
                  "Copy-number assay (MLPA or ddPCR)",
                  "Clinical laboratory test"
                ].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Test Regulatory Status</label>
              <select
                className="tr-select"
                value={dgiData.testing?.regulatoryStatus || "Laboratory-developed test"}
                onChange={(e) =>
                  updateField("testing", {
                    ...dgiData.testing,
                    regulatoryStatus: e.target.value
                  })
                }
              >
                {[
                  "FDA-cleared",
                  "CE-IVD",
                  "Laboratory-developed test",
                  "Research use only"
                ].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Trial PGx Sampling Strategy</label>
              <select
                className="tr-select font-bold"
                value={dgiData.trialDesign?.pgxSampling || "All participants (mandatory)"}
                onChange={(e) =>
                  updateField("trialDesign", {
                    ...dgiData.trialDesign,
                    pgxSampling: e.target.value
                  })
                }
              >
                <option value="All participants (mandatory)">All participants (mandatory)</option>
                <option value="Optional with consent">Optional with consent</option>
                <option value="Not planned">Not planned</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Trial Patient Stratification</label>
              <select
                className="tr-select"
                value={dgiData.trialDesign?.stratification || "Stratified randomisation"}
                onChange={(e) =>
                  updateField("trialDesign", {
                    ...dgiData.trialDesign,
                    stratification: e.target.value
                  })
                }
              >
                <option value="None">None</option>
                <option value="Enrichment">Enrichment (Exclude poor metabolizers)</option>
                <option value="Stratified randomisation">Stratified randomisation</option>
                <option value="Exclusion of carriers">Exclusion of carriers</option>
              </select>
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label">Primary Genetic Pharmacodynamic Hypothesis</label>
              <textarea
                className="tr-textarea"
                rows={2}
                value={dgiData.trialDesign?.hypothesis || ""}
                onChange={(e) =>
                  updateField("trialDesign", {
                    ...dgiData.trialDesign,
                    hypothesis: e.target.value
                  })
                }
              />
            </div>
          </div>
        </div>
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>Drug–Gene Interaction Outputs</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Primary Actionable Gene</div>
            <div className="tr-out-val">CYP3A5 (*3/*3 Non-expresser)</div>
            <div className="tr-out-sub">92% European, 35% African allele frequency</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Exposure Alteration</div>
            <div className="tr-out-val text-amber">+45% AUC (1.45-fold)</div>
            <div className="tr-out-sub">95% CI: 1.22 to 1.72 (Prospective cohort)</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Clinical Recommendation</div>
            <div className="tr-out-val">Titrate with Monitoring</div>
            <div className="tr-out-sub">Consider 25% dose reduction or bi-weekly ANC checks</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Clinical Trial Protocol Rule</div>
            <div className="tr-out-val text-emerald">Mandatory PGx Sampling</div>
            <div className="tr-out-sub">Stratified randomization (min 48 carriers)</div>
          </div>
        </div>
      </div>
    </div>
  );
}
