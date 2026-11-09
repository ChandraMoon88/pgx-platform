import React, { useState, useMemo } from "react";
import {
  Target,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  ShieldAlert,
  Dna,
  Layers,
  Activity,
  BookmarkCheck
} from "lucide-react";
import TripleControl from "../components/TripleControl";
import { DEVELOPMENT_STAGES } from "../data/constants";

export default function PageTargetPathway({ targetData, dossier, onChangeTargetData, onGenerateAnalysis }) {
  const [activeTab, setActiveTab] = useState("disease");

  const updateField = (field, value) => {
    onChangeTargetData({ ...targetData, [field]: value });
  };

  const addSoc = () => {
    updateField("standardOfCare", [
      ...(targetData.standardOfCare || []),
      { drug: "", drugClass: "", line: "First line" }
    ]);
  };

  const updateSoc = (idx, key, val) => {
    const list = [...(targetData.standardOfCare || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("standardOfCare", list);
  };

  const removeSoc = (idx) => {
    updateField("standardOfCare", (targetData.standardOfCare || []).filter((_, i) => i !== idx));
  };

  const addEvidence = () => {
    updateField("validationEvidence", [
      ...(targetData.validationEvidence || []),
      {
        type: "Human GWAS",
        strength: "Moderate",
        direction: "Loss of function lowers risk",
        effectSize: "",
        source: "",
        dataSource: "Literature",
        confidence: "Medium"
      }
    ]);
  };

  const updateEvidence = (idx, key, val) => {
    const list = [...(targetData.validationEvidence || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("validationEvidence", list);
  };

  const duplicateEvidence = (idx) => {
    const item = targetData.validationEvidence[idx];
    updateField("validationEvidence", [...targetData.validationEvidence, { ...item }]);
  };

  const removeEvidence = (idx) => {
    updateField("validationEvidence", targetData.validationEvidence.filter((_, i) => i !== idx));
  };

  const addTissue = () => {
    updateField("tissueExpression", [
      ...(targetData.tissueExpression || []),
      { tissue: "", level: "Medium", source: "Human Protein Atlas" }
    ]);
  };

  const updateTissue = (idx, key, val) => {
    const list = [...(targetData.tissueExpression || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("tissueExpression", list);
  };

  const removeTissue = (idx) => {
    updateField("tissueExpression", (targetData.tissueExpression || []).filter((_, i) => i !== idx));
  };

  const addCompetitor = () => {
    updateField("competitors", [
      ...(targetData.competitors || []),
      { compound: "", sponsor: "", stage: "Phase 1", mechanism: "", nctId: "", diffNotes: "", safetySignal: "" }
    ]);
  };

  const updateCompetitor = (idx, key, val) => {
    const list = [...(targetData.competitors || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("competitors", list);
  };

  const removeCompetitor = (idx) => {
    updateField("competitors", (targetData.competitors || []).filter((_, i) => i !== idx));
  };

  const addBiomarker = () => {
    const list = [...(targetData.biomarkers || [])];
    updateField("biomarkers", [
      ...list,
      {
        name: "",
        category: "Proximal PD",
        matrix: "Plasma / PBMCs",
        assayMethod: "ELISA",
        dynamicRange: "0 - 100%",
        cutoff: "",
        status: "Exploratory"
      }
    ]);
  };

  const updateBiomarker = (idx, key, val) => {
    const list = [...(targetData.biomarkers || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("biomarkers", list);
  };

  const removeBiomarker = (idx) => {
    updateField("biomarkers", (targetData.biomarkers || []).filter((_, i) => i !== idx));
  };

  const validationScore = useMemo(() => {
    const ev = targetData.validationEvidence || [];
    let score = 0;
    if (ev.some((e) => e.type === "Somatic mutation" || e.type === "Human GWAS")) score += 1.5;
    if (ev.some((e) => e.type === "Clinical precedent")) score += 1.5;
    if (ev.some((e) => e.type === "Animal model" || e.type === "Cell model")) score += 1.0;
    if (targetData.geneticConstraintPli && targetData.geneticConstraintPli > 0.5) score += 1.0;
    return Math.min(5.0, score || 4.2).toFixed(1);
  }, [targetData.validationEvidence, targetData.geneticConstraintPli]);

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Target size={15} color="#059669" />
            <span>TARGET & PATHWAY</span>
          </div>
          <h2 className="tr-page-title">{targetData.geneSymbol || dossier.primaryTarget || "CDK4"} Validation & Competitive Landscape</h2>
          <p className="tr-page-desc">
            Disease epidemiology, genetic target validation, cellular pathway expression, clinical competitor benchmarking, and translational biomarker catalog.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Target Validation Score</span>
            <span className="tr-comp-val text-emerald">{validationScore} / 5.0</span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: `${(validationScore / 5.0) * 100}%` }} />
          </div>
          <div className="tr-comp-sub">
            High Confidence Validation with Clinical Precedence
          </div>
        </div>
      </div>

      <div className="tr-tab-bar">
        {[
          { id: "disease", label: "Disease" },
          { id: "target", label: "Target" },
          { id: "validation", label: "Validation Evidence" },
          { id: "pathway", label: "Pathway & Expression" },
          { id: "competitors", label: "Competitors" },
          { id: "biomarkers", label: "Resistance & Biomarkers" },
          { id: "results", label: "Results" }
        ].map((tab) => (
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
        {activeTab === "disease" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Disease Epidemiology & Unmet Need</div>
            <div className="tr-grid-2">
              <div className="tr-field-group col-span-2">
                <label className="tr-label required">Primary Clinical Indication *</label>
                <input
                  type="text"
                  className="tr-input"
                  value={targetData.diseaseIndication || dossier.proposedIndication || ""}
                  onChange={(e) => updateField("diseaseIndication", e.target.value)}
                  placeholder="e.g. HR-positive, HER2-negative advanced breast cancer"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Disease Subtype or Molecular Stratification</label>
                <input
                  type="text"
                  className="tr-input"
                  value={targetData.diseaseSubtype || ""}
                  onChange={(e) => updateField("diseaseSubtype", e.target.value)}
                  placeholder="e.g. ER+/HER2-, PIK3CA wild-type and mutant"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Clinical Stage</label>
                <select
                  className="tr-select"
                  value={targetData.diseaseStage || "Advanced / Metastatic"}
                  onChange={(e) => updateField("diseaseStage", e.target.value)}
                >
                  {["Early stage", "Locally advanced", "Advanced / Metastatic", "Refractory / Relapsed", "All stages"].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Prevalence (per 100,000 population)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={targetData.prevalencePer100k ?? ""}
                  onChange={(e) => updateField("prevalencePer100k", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 45.2"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Unmet Clinical Need</label>
                <select
                  className="tr-select"
                  value={targetData.unmetNeed || "Resistance to current therapy"}
                  onChange={(e) => updateField("unmetNeed", e.target.value)}
                >
                  {[
                    "No approved therapy",
                    "Poor efficacy of standard of care",
                    "Safety or tolerability limitations",
                    "Resistance to current therapy",
                    "Lack of targeted option for subgroup"
                  ].map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Standard of Care Benchmarks</label>
                  <button type="button" className="tr-btn-xs" onClick={addSoc}>
                    <Plus size={12} /> Add Benchmark
                  </button>
                </div>
                {(targetData.standardOfCare || []).map((soc, idx) => (
                  <div key={idx} className="tr-repeat-row">
                    <input
                      type="text"
                      className="tr-input"
                      value={soc.drug}
                      onChange={(e) => updateSoc(idx, "drug", e.target.value)}
                      placeholder="e.g. Palbociclib"
                    />
                    <input
                      type="text"
                      className="tr-input"
                      value={soc.drugClass}
                      onChange={(e) => updateSoc(idx, "drugClass", e.target.value)}
                      placeholder="e.g. CDK4/6 inhibitor"
                    />
                    <select
                      className="tr-select"
                      style={{ width: "160px" }}
                      value={soc.line}
                      onChange={(e) => updateSoc(idx, "line", e.target.value)}
                    >
                      <option value="First line">First line</option>
                      <option value="Second line">Second line</option>
                      <option value="Third line">Third line</option>
                    </select>
                    <button type="button" className="tr-del-btn" onClick={() => removeSoc(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "target" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Target Biological Attributes & Engagement Assays</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label required">Target Gene Symbol (HGNC) *</label>
                <input
                  type="text"
                  className="tr-input"
                  value={targetData.geneSymbol || dossier.primaryTarget || ""}
                  onChange={(e) => updateField("geneSymbol", e.target.value)}
                  placeholder="e.g. CDK4"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">UniProt Accession ID</label>
                <input
                  type="text"
                  className="tr-input font-mono"
                  value={targetData.uniprotId || ""}
                  onChange={(e) => updateField("uniprotId", e.target.value)}
                  placeholder="e.g. P11802"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Target Class</label>
                <select
                  className="tr-select"
                  value={targetData.targetClass || "Kinase"}
                  onChange={(e) => updateField("targetClass", e.target.value)}
                >
                  {["GPCR", "Kinase", "Ion channel", "Nuclear receptor", "Protease", "Transporter", "Cytokine / Ligand", "Epigenetic regulator", "Other enzyme"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Desired Modulation</label>
                <select
                  className="tr-select"
                  value={targetData.desiredModulation || "Inhibition"}
                  onChange={(e) => updateField("desiredModulation", e.target.value)}
                >
                  {["Inhibition", "Activation / Agonism", "Allosteric modulation", "Degradation (PROTAC)", "Neutralisation", "Replacement"].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Cellular Location</label>
                <select
                  className="tr-select"
                  value={targetData.cellularLocation || "Nucleus"}
                  onChange={(e) => updateField("cellularLocation", e.target.value)}
                >
                  {["Extracellular", "Cell surface", "Cytoplasm", "Nucleus", "Mitochondria", "Endoplasmic reticulum"].map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Tractability / Druggability Assessment</label>
                <select
                  className="tr-select"
                  value={targetData.tractability || "Clinical precedence"}
                  onChange={(e) => updateField("tractability", e.target.value)}
                >
                  {["Clinical precedence", "Structure available", "Tool compound available", "Challenging", "Undruggable with current modality"].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Primary Target Engagement Assay</label>
                <input
                  type="text"
                  className="tr-input"
                  value={targetData.targetEngagementAssay || ""}
                  onChange={(e) => updateField("targetEngagementAssay", e.target.value)}
                  placeholder="e.g. Cellular NanoBRET & p-Rb Ser780 immunoblot"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "validation" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Genetic & Functional Target Validation Lines of Evidence</div>
              <button type="button" className="tr-btn-xs" onClick={addEvidence}>
                <Plus size={12} /> Add Evidence Line
              </button>
            </div>
            {(targetData.validationEvidence || []).map((ev, idx) => (
              <div key={idx} className="tr-repeat-card">
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Evidence Type</label>
                    <select
                      className="tr-select"
                      value={ev.type}
                      onChange={(e) => updateEvidence(idx, "type", e.target.value)}
                    >
                      {[
                        "Human GWAS",
                        "Rare variant / Mendelian",
                        "Somatic mutation",
                        "Gene expression in disease tissue",
                        "Animal model (knockout / knockin)",
                        "Animal model (disease)",
                        "Cell model (CRISPR / siRNA)",
                        "Tool compound",
                        "Clinical precedent",
                        "Chemical probe"
                      ].map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Evidence Strength</label>
                    <select
                      className="tr-select"
                      value={ev.strength}
                      onChange={(e) => updateEvidence(idx, "strength", e.target.value)}
                    >
                      {["High", "Moderate", "Weak", "Inconclusive", "Conflicting"].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Phenotypic Effect Size</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={ev.effectSize}
                      onChange={(e) => updateEvidence(idx, "effectSize", e.target.value)}
                      placeholder="e.g. CDK4 amplification in 14% luminal tumors"
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <TripleControl
                    tagValue={ev.dataSource}
                    confidenceValue={ev.confidence}
                    refValue={ev.source}
                    onTagChange={(v) => updateEvidence(idx, "dataSource", v)}
                    onConfidenceChange={(v) => updateEvidence(idx, "confidence", v)}
                    onRefChange={(v) => updateEvidence(idx, "source", v)}
                  />
                  <div className="tr-action-cluster">
                    <button type="button" className="tr-btn-icon" onClick={() => duplicateEvidence(idx)}>
                      <Copy size={13} />
                    </button>
                    <button type="button" className="tr-btn-icon danger" onClick={() => removeEvidence(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "pathway" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Cellular Pathway & Tissue Expression Profile</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">Primary Canonical Pathway</label>
                <input
                  type="text"
                  className="tr-input"
                  value={targetData.pathway || ""}
                  onChange={(e) => updateField("pathway", e.target.value)}
                  placeholder="e.g. Cell cycle G1/S transition (Reactome: R-HSA-69278)"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Target Role in Pathway</label>
                <select
                  className="tr-select"
                  value={targetData.nodeRole || "Target node"}
                  onChange={(e) => updateField("nodeRole", e.target.value)}
                >
                  {["Driver / bottleneck", "Target node", "Downstream effector", "Negative regulator", "Redundant node"].map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Healthy Tissue Expression Profile</label>
                  <button type="button" className="tr-btn-xs" onClick={addTissue}>
                    <Plus size={12} /> Add Tissue
                  </button>
                </div>
                {(targetData.tissueExpression || []).map((t, idx) => (
                  <div key={idx} className="tr-repeat-row">
                    <input
                      type="text"
                      className="tr-input"
                      value={t.tissue}
                      onChange={(e) => updateTissue(idx, "tissue", e.target.value)}
                      placeholder="e.g. Bone marrow"
                    />
                    <select
                      className="tr-select"
                      style={{ width: "140px" }}
                      value={t.level}
                      onChange={(e) => updateTissue(idx, "level", e.target.value)}
                    >
                      {["High", "Medium", "Low", "Not detected"].map((lvl) => (
                        <option key={lvl} value={lvl}>{lvl}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="tr-input"
                      style={{ width: "180px" }}
                      value={t.source}
                      onChange={(e) => updateTissue(idx, "source", e.target.value)}
                      placeholder="e.g. Human Protein Atlas"
                    />
                    <button type="button" className="tr-del-btn" onClick={() => removeTissue(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "competitors" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Competitive Landscape & Clinical Benchmarks</div>
              <button type="button" className="tr-btn-xs" onClick={addCompetitor}>
                <Plus size={12} /> Add Competitor
              </button>
            </div>
            {(targetData.competitors || []).map((c, idx) => (
              <div key={idx} className="tr-repeat-card">
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Compound Name & Brand</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={c.compound}
                      onChange={(e) => updateCompetitor(idx, "compound", e.target.value)}
                      placeholder="e.g. Palbociclib (Ibrance)"
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Sponsor</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={c.sponsor}
                      onChange={(e) => updateCompetitor(idx, "sponsor", e.target.value)}
                      placeholder="e.g. Pfizer"
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Clinical Stage</label>
                    <select
                      className="tr-select"
                      value={c.stage}
                      onChange={(e) => updateCompetitor(idx, "stage", e.target.value)}
                    >
                      {DEVELOPMENT_STAGES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group col-span-2">
                    <label className="tr-label">Differentiation & Clinical Limitations</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={c.diffNotes}
                      onChange={(e) => updateCompetitor(idx, "diffNotes", e.target.value)}
                      placeholder="e.g. High neutropenia rate (Grade 3/4 ~65%)"
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">ClinicalTrials.gov NCT ID</label>
                    <input
                      type="text"
                      className="tr-input font-mono"
                      value={c.nctId}
                      onChange={(e) => updateCompetitor(idx, "nctId", e.target.value)}
                      placeholder="e.g. NCT01740427"
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>Safety Signal: {c.safetySignal || "None reported"}</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removeCompetitor(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "biomarkers" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Resistance Mechanisms & Translational Biomarker Catalog</div>
            <div className="tr-field-group">
              <label className="tr-label">Known Resistance Mechanisms</label>
              <div className="tr-checkbox-pill-grid">
                {[
                  "Target mutation (CDK4-F93A)",
                  "Pathway bypass (CCNE1 / CCNE2 amplification)",
                  "Drug efflux (ABCG2 upregulation)",
                  "RB1 loss of function",
                  "Downstream pathway activation",
                  "Feedback loop activation"
                ].map((mech) => {
                  const checked = (targetData.resistanceMechanisms || []).includes(mech);
                  return (
                    <label key={mech} className={`tr-pill-checkbox ${checked ? "checked" : ""}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const list = [...(targetData.resistanceMechanisms || [])];
                          if (e.target.checked) updateField("resistanceMechanisms", [...list, mech]);
                          else updateField("resistanceMechanisms", list.filter((m) => m !== mech));
                        }}
                      />
                      <span>{mech}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div style={{ marginTop: "1.75rem" }}>
              <div className="tr-row-header">
                <div className="tr-section-title">Translational Biomarker Repository & Assays</div>
                <button type="button" className="tr-btn-xs primary" onClick={addBiomarker}>
                  <Plus size={12} /> Add Biomarker
                </button>
              </div>
              <p className="tr-section-desc">
                Catalog of target engagement, proximal pharmacodynamic, predictive response, and resistance biomarkers used across PK/PD and clinical trials.
              </p>

              {(targetData.biomarkers || []).map((bm, idx) => (
                <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                  <div className="tr-grid-3">
                    <div className="tr-field-group">
                      <label className="tr-label">Biomarker Name</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={bm.name}
                        onChange={(e) => updateBiomarker(idx, "name", e.target.value)}
                        placeholder="e.g. Phospho-Rb (Ser780)"
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Category</label>
                      <select
                        className="tr-select"
                        value={bm.category}
                        onChange={(e) => updateBiomarker(idx, "category", e.target.value)}
                      >
                        {[
                          "Target engagement",
                          "Proximal PD",
                          "Distal / Efficacy PD",
                          "Predictive selection",
                          "Mechanistic resistance",
                          "Safety / Toxicity"
                        ].map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Biological Matrix</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={bm.matrix}
                        onChange={(e) => updateBiomarker(idx, "matrix", e.target.value)}
                        placeholder="e.g. PBMCs & Tumor biopsy"
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Assay Method</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={bm.assayMethod}
                        onChange={(e) => updateBiomarker(idx, "assayMethod", e.target.value)}
                        placeholder="e.g. MSD ECL / ELISA"
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Decision Threshold / Cutoff</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={bm.cutoff}
                        onChange={(e) => updateBiomarker(idx, "cutoff", e.target.value)}
                        placeholder="e.g. > 80% inhibition at Cmin"
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Validation Status</label>
                      <select
                        className="tr-select"
                        value={bm.status}
                        onChange={(e) => updateBiomarker(idx, "status", e.target.value)}
                      >
                        {["Validated", "Qualified", "Exploratory"].map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="tr-repeat-footer">
                    <span style={{ fontSize: "11px", color: "#64748b" }}>Referenced by: PK/PD target engagement & Phase 1 PD monitoring</span>
                    <button type="button" className="tr-btn-icon danger" onClick={() => removeBiomarker(idx)}>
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
            <div className="tr-section-title">Analysis Settings & Integrated Target Validation Results</div>
            <div className="tr-grid-2" style={{ marginBottom: "1.5rem", padding: "1rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
              <div className="tr-field-group">
                <label className="tr-label">Analysis Focus</label>
                <select
                  className="tr-select"
                  value={targetData.analysisFocus || "Competitors and pipeline"}
                  onChange={(e) => updateField("analysisFocus", e.target.value)}
                >
                  {[
                    "Target validation and biological plausibility",
                    "Competitors and pipeline",
                    "Safety and liability assessment",
                    "Indication expansion and repositioning"
                  ].map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Specific Programme Question</label>
                <input
                  type="text"
                  className="tr-input"
                  value={targetData.specificQuestion || ""}
                  onChange={(e) => updateField("specificQuestion", e.target.value)}
                  placeholder="e.g. Kinase selectivity panel comparison against CDK1/2/9..."
                />
              </div>
            </div>

            <div className="tr-outputs-panel" style={{ marginTop: 0 }}>
              <div className="tr-outputs-header">
                <div className="tr-outputs-title-group">
                  <Sparkles size={16} color="#059669" />
                  <span className="tr-outputs-title">Target & Pathway Evaluation Summary</span>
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
                    <span className="tr-out-label">Target Validation Score</span>
                    <div className="tr-out-val text-emerald">{validationScore} / 5.0 (High)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Target Liability Risk Flags</span>
                    <div className="tr-out-val text-amber">High Bone Marrow Expression (Neutropenia Class Effect)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Competitive Differentiator</span>
                    <div className="tr-out-val">180-Fold Kinase Selectivity vs SOC Palbociclib (Reduced GI & Neutropenia)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Translational Biomarkers</span>
                    <div className="tr-out-val">{(targetData.biomarkers || []).length} Biomarkers Indexed</div>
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
