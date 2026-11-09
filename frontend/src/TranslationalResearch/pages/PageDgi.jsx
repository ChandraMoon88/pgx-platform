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
  const [activeTab, setActiveTab] = useState("setup");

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

  const updateClinicalAssoc = (key, val) => {
    updateField("clinicalAssociation", { ...(dgiData.clinicalAssociation || {}), [key]: val });
  };

  const updateRecommendation = (key, val) => {
    updateField("recommendation", { ...(dgiData.recommendation || {}), [key]: val });
  };

  const updateTesting = (key, val) => {
    updateField("testingStrategy", { ...(dgiData.testingStrategy || {}), [key]: val });
  };

  const updateStratification = (key, val) => {
    updateField("trialStratification", { ...(dgiData.trialStratification || {}), [key]: val });
  };

  const updateLabeling = (key, val) => {
    updateField("regulatoryLabeling", { ...(dgiData.regulatoryLabeling || {}), [key]: val });
  };

  const addPlannedPgxStudy = () => {
    const list = [...(dgiData.plannedPgxStudies || [])];
    updateField("plannedPgxStudies", [
      ...list,
      { studyName: "", design: "", sampleSize: 36, timing: "Phase 1" }
    ]);
  };

  const updatePlannedPgxStudy = (idx, key, val) => {
    const list = [...(dgiData.plannedPgxStudies || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("plannedPgxStudies", list);
  };

  const removePlannedPgxStudy = (idx) => {
    updateField("plannedPgxStudies", (dgiData.plannedPgxStudies || []).filter((_, i) => i !== idx));
  };

  const tabs = [
    { id: "setup", label: "Setup" },
    { id: "variants", label: "Genes & Variants" },
    { id: "frequencies", label: "Population Frequency" },
    { id: "evidence", label: "Evidence & Recommendation" },
    { id: "testing", label: "Testing & Trial Design" },
    { id: "results", label: "Results" }
  ];

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Dna size={15} color="#059669" />
            <span>DRUG–GENE INTERACTION</span>
          </div>
          <h2 className="tr-page-title">{dossier.compoundName || "Apexiclib"} Pharmacogenomic Biomarkers & Stratification</h2>
          <p className="tr-page-desc">
            Candidate PGx genes, star-allele definitions, multi-ancestry population frequencies, CPIC/PharmGKB clinical evidence, and trial stratification.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Prioritized PGx Guidelines</span>
            <span className="tr-comp-val text-emerald">CPIC Level {dgiData.clinicalAssociation?.cpicLevel || "B"}</span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: "100%" }} />
          </div>
          <div className="tr-comp-sub">
            FDA Actionable PGx &bull; High Frequency in Key Ancestries
          </div>
        </div>
      </div>

      <div className="tr-tab-bar">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`tr-tab-btn ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="tr-page-body">
        {activeTab === "setup" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Pharmacogenomic Interaction Setup</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">Focus Population</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dgiData.focusPopulation || "Global / Admixed Cohort"}
                  onChange={(e) => updateField("focusPopulation", e.target.value)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Outcome of Interest</label>
                <select
                  className="tr-select"
                  value={dgiData.outcomeOfInterest || "Exposure (PK)"}
                  onChange={(e) => updateField("outcomeOfInterest", e.target.value)}
                >
                  <option value="Exposure (PK)">Exposure (PK)</option>
                  <option value="Efficacy">Efficacy / Target engagement</option>
                  <option value="Toxicity / Adverse reaction">Toxicity / Severe ADR</option>
                  <option value="Dose requirement">Dose requirement</option>
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Prioritized Knowledgebase Guideline</label>
                <select
                  className="tr-select"
                  value={dgiData.prioritizedGuideline || "CPIC"}
                  onChange={(e) => updateField("prioritizedGuideline", e.target.value)}
                >
                  <option value="CPIC">CPIC (Clinical Pharmacogenetics Implementation Consortium)</option>
                  <option value="DPWG">DPWG (Dutch Pharmacogenetics Working Group)</option>
                  <option value="FDA">FDA Table of Pharmacogenetic Associations</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === "variants" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Candidate Pharmacogenomic Genes &amp; Star-Allele Variants</div>
              <button type="button" className="tr-btn-xs" onClick={addGeneVariant}>
                <Plus size={12} /> Add Gene Variant
              </button>
            </div>
            {(dgiData.geneVariants || []).map((v, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Gene Symbol</label>
                    <select
                      className="tr-select"
                      value={v.gene}
                      onChange={(e) => updateGeneVariant(idx, "gene", e.target.value)}
                    >
                      {PGX_GENES.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Star Allele</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={v.starAllele}
                      onChange={(e) => updateGeneVariant(idx, "starAllele", e.target.value)}
                      placeholder="e.g. *3"
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">rsID (NCBI dbSNP)</label>
                    <input
                      type="text"
                      className="tr-input font-mono"
                      value={v.rsId}
                      onChange={(e) => updateGeneVariant(idx, "rsId", e.target.value)}
                      placeholder="e.g. rs776746"
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Assessed Diplotype</label>
                    <input
                      type="text"
                      className="tr-input font-mono"
                      value={v.diplotype}
                      onChange={(e) => updateGeneVariant(idx, "diplotype", e.target.value)}
                      placeholder="e.g. *3/*3"
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Predicted Functional Phenotype</label>
                    <select
                      className="tr-select"
                      value={v.predictedPhenotype}
                      onChange={(e) => updateGeneVariant(idx, "predictedPhenotype", e.target.value)}
                    >
                      <option value="Normal metaboliser">Normal metaboliser</option>
                      <option value="Intermediate metaboliser">Intermediate metaboliser</option>
                      <option value="Poor metaboliser">Poor metaboliser</option>
                      <option value="Rapid metaboliser">Rapid metaboliser</option>
                      <option value="Ultrarapid metaboliser">Ultrarapid metaboliser</option>
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Functional Consequence</label>
                    <select
                      className="tr-select"
                      value={v.alleleFunction}
                      onChange={(e) => updateGeneVariant(idx, "alleleFunction", e.target.value)}
                    >
                      <option value="Normal function">Normal function</option>
                      <option value="Decreased">Decreased function</option>
                      <option value="No function">No function</option>
                      <option value="Increased">Increased function</option>
                    </select>
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>Role: {v.role} &bull; Activity score: {v.activityScore}</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removeGeneVariant(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "frequencies" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Multi-Ancestry Population Allele Frequencies</div>
              <button type="button" className="tr-btn-xs" onClick={addPopFreq}>
                <Plus size={12} /> Add Population
              </button>
            </div>
            {(dgiData.populationFrequencies || []).map((pf, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Ancestry / Cohort</label>
                    <select
                      className="tr-select"
                      value={pf.ancestry}
                      onChange={(e) => updatePopFreq(idx, "ancestry", e.target.value)}
                    >
                      {ANCESTRY_GROUPS.map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Allele Frequency (0–1)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="tr-input"
                      value={pf.alleleFrequency}
                      onChange={(e) => updatePopFreq(idx, "alleleFrequency", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Sample Size (N)</label>
                    <input
                      type="number"
                      className="tr-input"
                      value={pf.sampleSize}
                      onChange={(e) => updatePopFreq(idx, "sampleSize", parseInt(e.target.value, 10) || 0)}
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>Source: {pf.source}</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removePopFreq(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "evidence" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Clinical Evidence & Guideline Recommendations</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">Clinical Effect Type</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dgiData.clinicalAssociation?.effectType || "Increased exposure"}
                  onChange={(e) => updateClinicalAssoc("effectType", e.target.value)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Effect Size (e.g. AUC Ratio)</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dgiData.clinicalAssociation?.effectSize || 1.45}
                  onChange={(e) => updateClinicalAssoc("effectSize", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">CPIC Evidence Level</label>
                <select
                  className="tr-select"
                  value={dgiData.clinicalAssociation?.cpicLevel || "B"}
                  onChange={(e) => updateClinicalAssoc("cpicLevel", e.target.value)}
                >
                  {["A", "B", "C", "D"].map((l) => (
                    <option key={l} value={l}>Level {l}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">PharmGKB Clinical Annotation Level</label>
                <select
                  className="tr-select"
                  value={dgiData.clinicalAssociation?.pharmGkbLevel || "2A"}
                  onChange={(e) => updateClinicalAssoc("pharmGkbLevel", e.target.value)}
                >
                  {["1A", "1B", "2A", "2B", "3", "4"].map((l) => (
                    <option key={l} value={l}>Level {l}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Clinical Recommendation Statement</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={dgiData.recommendation?.doseAdjustment || ""}
                  onChange={(e) => updateRecommendation("doseAdjustment", e.target.value)}
                  placeholder="Dosing recommendations for variant carriers..."
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "testing" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Diagnostic Testing & Clinical Trial PGx Stratification</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">Testing Requirement Tier</label>
                <select
                  className="tr-select"
                  value={dgiData.testingStrategy?.tier || "Recommended"}
                  onChange={(e) => updateTesting("tier", e.target.value)}
                >
                  <option value="Mandatory">Mandatory / Pre-treatment requirement</option>
                  <option value="Recommended">Recommended</option>
                  <option value="Actionable">Actionable</option>
                  <option value="Informational">Informational only</option>
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Recommended Assay Methodology</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dgiData.testingStrategy?.recommendedPanel || "Targeted CYP3A4/5 NGS PGx Panel"}
                  onChange={(e) => updateTesting("recommendedPanel", e.target.value)}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Clinical Trial Pharmacogenomic Stratification Strategy</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={dgiData.trialStratification?.stratificationPlan || ""}
                  onChange={(e) => updateStratification("stratificationPlan", e.target.value)}
                  placeholder="Pre-dose DNA collection and cohort enrichment..."
                />
              </div>
            </div>

            <div style={{ marginTop: "1.5rem" }}>
              <div className="tr-row-header">
                <div className="tr-section-title">Planned Pharmacogenomic Studies (Exported to Clinical Plan)</div>
                <button type="button" className="tr-btn-xs" onClick={addPlannedPgxStudy}>
                  <Plus size={12} /> Add PGx Sub-Study
                </button>
              </div>
              {(dgiData.plannedPgxStudies || []).map((std, idx) => (
                <div key={idx} className="tr-repeat-card" style={{ marginBottom: "0.75rem" }}>
                  <div className="tr-grid-3">
                    <div className="tr-field-group col-span-2">
                      <label className="tr-label">Sub-Study Name</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={std.studyName}
                        onChange={(e) => updatePlannedPgxStudy(idx, "studyName", e.target.value)}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Timing / Protocol Phase</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={std.timing}
                        onChange={(e) => updatePlannedPgxStudy(idx, "timing", e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="tr-repeat-footer">
                    <span style={{ fontSize: "11px", color: "#64748b" }}>Sample size: {std.sampleSize} subjects</span>
                    <button type="button" className="tr-btn-icon danger" onClick={() => removePlannedPgxStudy(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "results" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Regulatory Labeling & PGx Synthesis</div>
            <div className="tr-grid-2" style={{ marginBottom: "1.5rem" }}>
              <div className="tr-field-group col-span-2">
                <label className="tr-label">Draft Product Labeling: Pharmacogenomic Statement</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={dgiData.regulatoryLabeling?.pgxStatement || "Pharmacogenomics: CYP3A4/5 genotype influences systemic clearance. Close hematologic surveillance is recommended in patients carrying decreased function alleles."}
                  onChange={(e) => updateLabeling("pgxStatement", e.target.value)}
                />
              </div>
            </div>

            <div className="tr-outputs-panel" style={{ marginTop: 0 }}>
              <div className="tr-outputs-header">
                <div className="tr-outputs-title-group">
                  <Sparkles size={16} color="#059669" />
                  <span className="tr-outputs-title">Pharmacogenomic Exposure Profile</span>
                </div>
                <button
                  type="button"
                  className="tr-btn-primary"
                  onClick={onGenerateAnalysis}
                >
                  <Sparkles size={14} />
                  <span>Generate analysis</span>
                </button>
              </div>
              <div className="tr-outputs-content">
                <div className="tr-out-grid">
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Actionable PGx Gene</span>
                    <div className="tr-out-val">CYP3A5 (*3/*3 Non-expresser)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Exposure Shift (AUC)</span>
                    <div className="tr-out-val text-amber">+45% (AUC Ratio 1.45)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Testing Recommendation</span>
                    <div className="tr-out-val text-emerald">Recommended Pre-Dose PGx Testing</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Planned Clinical PGx Arms</span>
                    <div className="tr-out-val">{(dgiData.plannedPgxStudies || []).length} Studies Scheduled</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
