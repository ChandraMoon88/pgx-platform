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
  Activity
} from "lucide-react";
import TripleControl from "../components/TripleControl";
import { DEVELOPMENT_STAGES } from "../data/constants";

export default function PageTargetPathway({ targetData, dossier, onChangeTargetData, onGenerateAnalysis }) {
  const [activeBlock, setActiveBlock] = useState("all");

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
    updateField("competitors", targetData.competitors.filter((_, i) => i !== idx));
  };

  const validationScore = useMemo(() => {
    let score = 0;
    const ev = targetData.validationEvidence || [];
    if (ev.some((e) => e.type.includes("Human") || e.type.includes("Somatic"))) score += 1.5;
    if (ev.some((e) => e.type.includes("Clinical precedent"))) score += 1.5;
    if (ev.some((e) => e.type.includes("Animal") || e.type.includes("Cell"))) score += 1.0;
    if (targetData.tractability === "Clinical precedence" || targetData.tractability === "Discovery precedence") score += 1.0;
    return Math.min(5.0, Number(score.toFixed(1)));
  }, [targetData.validationEvidence, targetData.tractability]);

  const targetRiskFlags = useMemo(() => {
    const flags = [];
    if (targetData.tractability === "Not tractable" || targetData.tractability === "Unknown") {
      flags.push({ level: "HIGH", label: "Poor or unvalidated structural tractability" });
    }
    const hasHumanGenetics = (targetData.validationEvidence || []).some(
      (e) => e.type.includes("Human") || e.type.includes("Rare-variant")
    );
    if (!hasHumanGenetics) {
      flags.push({ level: "MEDIUM", label: "No direct human germline/somatic genetic linkage recorded" });
    }
    if ((targetData.tissueExpression || []).some((t) => t.level === "High" && t.tissue === "Heart")) {
      flags.push({ level: "HIGH", label: "High myocardial expression poses potential cardiotoxicity risk" });
    }
    if ((targetData.knockoutPhenotype || []).some((k) => k.severity === "Lethal")) {
      flags.push({ level: "HIGH", label: "Embryonic or postnatal lethal knockout in animal models" });
    }
    return flags;
  }, [targetData.tractability, targetData.validationEvidence, targetData.tissueExpression, targetData.knockoutPhenotype]);

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Target size={15} color="#059669" />
            <span>PAGE 2: TARGET & PATHWAY (01)</span>
          </div>
          <h2 className="tr-page-title">Biological Target Validation & Competitive Landscape</h2>
          <p className="tr-page-desc">
            Map target biology, human genetic disease evidence, pathway nodes, and competitor differentiation to de-risk the therapeutic mechanism.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Target Validation Score</span>
            <span className="tr-comp-val text-emerald">{validationScore} / 5.0</span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: `${(validationScore / 5) * 100}%` }} />
          </div>
          <div className="tr-comp-sub">
            {targetRiskFlags.length === 0 ? "No critical biological red flags" : `${targetRiskFlags.length} biological risk factor(s) flagged`}
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-section-title">Block 1.1: Disease & Clinical Indication Context</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label required">Disease / Indication (Prefilled from Dossier) *</label>
              <input
                type="text"
                className="tr-input font-bold"
                value={targetData.diseaseIndication || dossier.proposedIndication || ""}
                onChange={(e) => updateField("diseaseIndication", e.target.value)}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Disease Subtype / Patient Stratum</label>
              <input
                type="text"
                className="tr-input"
                value={targetData.diseaseSubtype || ""}
                onChange={(e) => updateField("diseaseSubtype", e.target.value)}
                placeholder="e.g. ER+/HER2- with PIK3CA wild-type or mutant"
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Disease Stage / Severity</label>
              <select
                className="tr-select"
                value={targetData.diseaseStage || "Advanced"}
                onChange={(e) => updateField("diseaseStage", e.target.value)}
              >
                {["Early", "Moderate", "Advanced", "Refractory", "Relapsed", "Not applicable"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Prevalence per 100,000</label>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={targetData.prevalencePer100k || ""}
                  onChange={(e) => updateField("prevalencePer100k", Number(e.target.value))}
                />
                <select
                  className="tr-select"
                  style={{ width: "160px" }}
                  value={targetData.prevalenceRegion || "US FDA"}
                  onChange={(e) => updateField("prevalenceRegion", e.target.value)}
                >
                  <option value="US FDA">US FDA</option>
                  <option value="EU / EMA">EU / EMA</option>
                  <option value="Global">Global</option>
                </select>
              </div>
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label">Unmet Medical Need</label>
              <select
                className="tr-select"
                value={targetData.unmetNeed || "Resistance to current therapy"}
                onChange={(e) => updateField("unmetNeed", e.target.value)}
              >
                {[
                  "No approved therapy",
                  "Partial response to current therapy",
                  "Resistance to current therapy",
                  "Safety or tolerability limits",
                  "Convenience or adherence"
                ].map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group col-span-2">
              <div className="tr-row-header">
                <label className="tr-label">Current Standard of Care (SOC)</label>
                <button type="button" className="tr-btn-xs" onClick={addSoc}>
                  <Plus size={12} /> Add SOC Agent
                </button>
              </div>
              {(targetData.standardOfCare || []).map((soc, idx) => (
                <div key={idx} className="tr-repeat-row">
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Drug (e.g. Palbociclib)"
                    value={soc.drug}
                    onChange={(e) => updateSoc(idx, "drug", e.target.value)}
                  />
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Class (e.g. CDK4/6 inhibitor)"
                    value={soc.drugClass}
                    onChange={(e) => updateSoc(idx, "drugClass", e.target.value)}
                  />
                  <select
                    className="tr-select"
                    value={soc.line}
                    onChange={(e) => updateSoc(idx, "line", e.target.value)}
                  >
                    <option value="First line">First line</option>
                    <option value="Second line">Second line</option>
                    <option value="Later line">Later line</option>
                  </select>
                  <button type="button" className="tr-del-btn" onClick={() => removeSoc(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 1.2: Biological Target Architecture</div>
          <div className="tr-grid-3">
            <div className="tr-field-group">
              <label className="tr-label required">HGNC Gene Symbol *</label>
              <input
                type="text"
                className="tr-input font-bold"
                value={targetData.geneSymbol || dossier.primaryTarget || ""}
                onChange={(e) => updateField("geneSymbol", e.target.value.toUpperCase())}
                placeholder="e.g. CDK4"
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Protein Name</label>
              <input
                type="text"
                className="tr-input"
                value={targetData.proteinName || ""}
                onChange={(e) => updateField("proteinName", e.target.value)}
                placeholder="e.g. Cyclin-dependent kinase 4"
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">UniProt ID</label>
              <input
                type="text"
                className="tr-input font-mono"
                value={targetData.uniprotId || ""}
                onChange={(e) => updateField("uniprotId", e.target.value)}
                placeholder="e.g. P11802"
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Ensembl Gene ID</label>
              <input
                type="text"
                className="tr-input font-mono"
                value={targetData.ensemblId || ""}
                onChange={(e) => updateField("ensemblId", e.target.value)}
                placeholder="e.g. ENSG00000135446"
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Target Species</label>
              <select
                className="tr-select"
                value={targetData.targetSpecies || "Human"}
                onChange={(e) => updateField("targetSpecies", e.target.value)}
              >
                {["Human", "Mouse", "Rat", "Dog", "Cynomolgus monkey", "Other"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label required">Target Class *</label>
              <select
                className="tr-select"
                value={targetData.targetClass || "Kinase"}
                onChange={(e) => updateField("targetClass", e.target.value)}
              >
                {[
                  "GPCR",
                  "Kinase",
                  "Ion channel",
                  "Nuclear receptor",
                  "Protease",
                  "Transporter",
                  "Epigenetic regulator",
                  "Enzyme (other)",
                  "Cytokine or receptor",
                  "Structural or scaffold protein",
                  "RNA target",
                  "Other"
                ].map((tc) => (
                  <option key={tc} value={tc}>{tc}</option>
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
                {[
                  "Inhibition",
                  "Activation",
                  "Degradation",
                  "Knock-down",
                  "Replacement",
                  "Allosteric modulation"
                ].map((m) => (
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
                {[
                  "Cell surface",
                  "Secreted",
                  "Cytosol",
                  "Nucleus",
                  "Mitochondria",
                  "Membrane-embedded",
                  "Extracellular matrix"
                ].map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Structural Tractability</label>
              <select
                className="tr-select"
                value={targetData.tractability || "Clinical precedence"}
                onChange={(e) => updateField("tractability", e.target.value)}
              >
                {[
                  "Clinical precedence",
                  "Discovery precedence",
                  "Predicted tractable",
                  "Not tractable",
                  "Unknown"
                ].map((tr) => (
                  <option key={tr} value={tr}>{tr}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group col-span-3">
              <label className="tr-label">Target-Engagement Assay</label>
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

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 1.3: Target Validation Evidence Matrix</div>
            <button type="button" className="tr-btn-xs primary" onClick={addEvidence}>
              <Plus size={12} /> Add Evidence Record
            </button>
          </div>
          <p className="tr-hint" style={{ marginBottom: "0.8rem" }}>
            Record human genetics, GWAS, rare variant loss-of-function, clinical trial precedent, and animal knockouts supporting biological causality.
          </p>

          {(targetData.validationEvidence || []).map((ev, idx) => (
            <div key={idx} className="tr-repeat-row-multi">
              <select
                className="tr-select"
                value={ev.type}
                onChange={(e) => updateEvidence(idx, "type", e.target.value)}
              >
                {[
                  "Human GWAS",
                  "Rare-variant or Mendelian",
                  "Mendelian randomisation",
                  "Somatic mutation",
                  "Clinical precedent",
                  "Animal knockout",
                  "Animal pharmacology",
                  "Cell model",
                  "Expression only",
                  "Literature review"
                ].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>

              <select
                className="tr-select"
                value={ev.strength}
                onChange={(e) => updateEvidence(idx, "strength", e.target.value)}
              >
                <option value="High">Strength: High</option>
                <option value="Moderate">Strength: Moderate</option>
                <option value="Low">Strength: Low</option>
              </select>

              <select
                className="tr-select"
                value={ev.direction}
                onChange={(e) => updateEvidence(idx, "direction", e.target.value)}
              >
                <option value="Loss of function lowers risk">Loss of function lowers risk</option>
                <option value="Loss of function raises risk">Loss of function raises risk</option>
                <option value="Gain of function raises risk">Gain of function raises risk</option>
                <option value="Unknown">Unknown</option>
              </select>

              <input
                type="text"
                className="tr-input"
                placeholder="Effect size / Phenotype observation"
                value={ev.effectSize}
                onChange={(e) => updateEvidence(idx, "effectSize", e.target.value)}
              />

              <TripleControl
                compact
                source={ev.dataSource}
                confidence={ev.confidence}
                reference={ev.source}
                onChangeSource={(v) => updateEvidence(idx, "dataSource", v)}
                onChangeConfidence={(v) => updateEvidence(idx, "confidence", v)}
                onChangeReference={(v) => updateEvidence(idx, "source", v)}
              />

              <div className="tr-row-btns">
                <button type="button" className="tr-dup-btn" onClick={() => duplicateEvidence(idx)} title="Duplicate">
                  <Copy size={13} />
                </button>
                <button type="button" className="tr-del-btn" onClick={() => removeEvidence(idx)} title="Delete">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 1.4: Biological Pathway & Tissue Expression</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label">Pathway (Reactome / KEGG Identifier)</label>
              <input
                type="text"
                className="tr-input font-bold"
                value={targetData.pathway || ""}
                onChange={(e) => updateField("pathway", e.target.value)}
                placeholder="e.g. Cell cycle G1/S transition (Reactome: R-HSA-69278)"
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Node Role within Pathway</label>
              <select
                className="tr-select"
                value={targetData.nodeRole || "Target node"}
                onChange={(e) => updateField("nodeRole", e.target.value)}
              >
                <option value="Upstream">Upstream</option>
                <option value="Target node">Target node</option>
                <option value="Downstream">Downstream</option>
                <option value="Feedback loop">Feedback loop</option>
                <option value="Parallel or bypass">Parallel or bypass</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Expression in Disease vs Normal Tissue</label>
              <select
                className="tr-select"
                value={targetData.expressionInDisease || "Up"}
                onChange={(e) => updateField("expressionInDisease", e.target.value)}
              >
                <option value="Up">Overexpressed (Up)</option>
                <option value="Down">Downregulated (Down)</option>
                <option value="No change">No change</option>
                <option value="Unknown">Unknown</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Genetic Constraint (gnomAD pLI or LOEUF)</label>
              <input
                type="number"
                step="0.01"
                className="tr-input"
                value={targetData.geneticConstraintPli || ""}
                onChange={(e) => updateField("geneticConstraintPli", Number(e.target.value))}
                placeholder="pLI score (e.g. 0.88)"
              />
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 1.5: Competitor Landscape & Clinical Benchmarks</div>
            <button type="button" className="tr-btn-xs" onClick={addCompetitor}>
              <Plus size={12} /> Add Competitor
            </button>
          </div>

          {(targetData.competitors || []).map((comp, idx) => (
            <div key={idx} className="tr-repeat-card">
              <div className="tr-grid-3">
                <input
                  type="text"
                  className="tr-input font-bold"
                  placeholder="Compound (e.g. Palbociclib)"
                  value={comp.compound}
                  onChange={(e) => updateCompetitor(idx, "compound", e.target.value)}
                />
                <input
                  type="text"
                  className="tr-input"
                  placeholder="Sponsor (e.g. Pfizer)"
                  value={comp.sponsor}
                  onChange={(e) => updateCompetitor(idx, "sponsor", e.target.value)}
                />
                <select
                  className="tr-select"
                  value={comp.stage}
                  onChange={(e) => updateCompetitor(idx, "stage", e.target.value)}
                >
                  {DEVELOPMENT_STAGES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                <input
                  type="text"
                  className="tr-input"
                  placeholder="Mechanism of Action"
                  value={comp.mechanism}
                  onChange={(e) => updateCompetitor(idx, "mechanism", e.target.value)}
                />
                <input
                  type="text"
                  className="tr-input font-mono"
                  placeholder="NCT ID (e.g. NCT01740427)"
                  value={comp.nctId}
                  onChange={(e) => updateCompetitor(idx, "nctId", e.target.value)}
                />
                <input
                  type="text"
                  className="tr-input"
                  placeholder="Key safety signal (e.g. Neutropenia)"
                  value={comp.safetySignal}
                  onChange={(e) => updateCompetitor(idx, "safetySignal", e.target.value)}
                />
              </div>
              <div style={{ marginTop: "6px", display: "flex", gap: "8px", alignItems: "center" }}>
                <input
                  type="text"
                  className="tr-input"
                  placeholder="Clinical differentiation notes..."
                  value={comp.diffNotes}
                  onChange={(e) => updateCompetitor(idx, "diffNotes", e.target.value)}
                />
                <button type="button" className="tr-del-btn" onClick={() => removeCompetitor(idx)}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 1.6 & 1.7: Resistance Mechanisms & Analysis Focus</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label">Known or Predicted Resistance Mechanisms</label>
              <div className="tr-checkbox-pill-grid">
                {[
                  "Target mutation",
                  "Pathway bypass",
                  "Drug efflux",
                  "Metabolic inactivation",
                  "Phenotype switch",
                  "Unknown"
                ].map((rm) => {
                  const checked = (targetData.resistanceMechanisms || []).includes(rm);
                  return (
                    <label key={rm} className={`tr-pill-checkbox ${checked ? "checked" : ""}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const list = [...(targetData.resistanceMechanisms || [])];
                          if (e.target.checked) {
                            updateField("resistanceMechanisms", [...list, rm]);
                          } else {
                            updateField("resistanceMechanisms", list.filter((x) => x !== rm));
                          }
                        }}
                      />
                      <span>{rm}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Analysis Focus</label>
              <select
                className="tr-select"
                value={targetData.analysisFocus || "General landscape"}
                onChange={(e) => updateField("analysisFocus", e.target.value)}
              >
                {[
                  "General landscape",
                  "Genetic validation",
                  "Competitors and pipeline",
                  "Biomarkers",
                  "Resistance mechanisms",
                  "Repurposing",
                  "Safety read-through"
                ].map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label">Specific Programme Question</label>
              <input
                type="text"
                className="tr-input"
                value={targetData.specificQuestion || ""}
                onChange={(e) => updateField("specificQuestion", e.target.value)}
                placeholder="Key biological or translational question to resolve..."
              />
            </div>
          </div>
        </div>
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>Target Validation & Competitor Outputs</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Target Validation Score</div>
            <div className="tr-out-val text-emerald">{validationScore} / 5.0</div>
            <div className="tr-out-sub">
              {(targetData.validationEvidence || []).length} independent evidence lines indexed
            </div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Biological Risk Flags</div>
            <div className={`tr-out-val ${targetRiskFlags.length === 0 ? "text-emerald" : "text-amber"}`}>
              {targetRiskFlags.length === 0 ? "0 Risk Flags" : `${targetRiskFlags.length} Risk Flag(s)`}
            </div>
            <div className="tr-out-sub">
              {targetRiskFlags.length > 0 ? targetRiskFlags.map((f) => f.label).join("; ") : "Clear genetic tractability"}
            </div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Competitor Pipeline Depth</div>
            <div className="tr-out-val">{(targetData.competitors || []).length} Benchmarked</div>
            <div className="tr-out-sub">
              Lead SOC: {targetData.competitors?.[0]?.compound || "Palbociclib"}
            </div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Target Engagement Assay</div>
            <div className="tr-out-val">{targetData.geneSymbol || "CDK4"} Verified</div>
            <div className="tr-out-sub">
              {targetData.targetEngagementAssay || "Cellular NanoBRET"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
