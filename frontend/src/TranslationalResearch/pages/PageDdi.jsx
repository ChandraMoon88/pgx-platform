import React, { useState, useMemo } from "react";
import {
  Layers,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ShieldAlert,
  ExternalLink,
  Activity,
  FileCheck2
} from "lucide-react";
import TripleControl from "../components/TripleControl";
import { ENZYMES, TRANSPORTERS, calculateDdiR1, calculateDdiIgut } from "../data/constants";

export default function PageDdi({ ddiData, dossier, onChangeDdiData, onGenerateAnalysis }) {
  const updateField = (field, value) => {
    onChangeDdiData({ ...ddiData, [field]: value });
  };

  const addConcomitant = () => {
    updateField("concomitantMeds", [
      ...(ddiData.concomitantMeds || []),
      { drug: "", medClass: "", dose: "", role: "Substrate", strength: "Moderate" }
    ]);
  };

  const updateConcomitant = (idx, key, val) => {
    const list = [...(ddiData.concomitantMeds || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("concomitantMeds", list);
  };

  const removeConcomitant = (idx) => {
    updateField("concomitantMeds", (ddiData.concomitantMeds || []).filter((_, i) => i !== idx));
  };

  const addVictim = () => {
    updateField("victimData", [
      ...(ddiData.victimData || []),
      {
        enzyme: "CYP3A4",
        fm: 0.5,
        method: "Recombinant enzymes",
        clInt: 10,
        fg: 0.8,
        fh: 0.7,
        sensitivity: "Sensitive",
        source: "Measured at CRO",
        confidence: "High",
        ref: ""
      }
    ]);
  };

  const updateVictim = (idx, key, val) => {
    const list = [...(ddiData.victimData || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("victimData", list);
  };

  const removeVictim = (idx) => {
    updateField("victimData", (ddiData.victimData || []).filter((_, i) => i !== idx));
  };

  const addPerpEnzyme = () => {
    updateField("perpetratorEnzymes", [
      ...(ddiData.perpetratorEnzymes || []),
      {
        enzyme: "CYP3A4",
        mechanism: "Reversible inhibition",
        ki: 5.0,
        ic50: 15.0,
        ic50Shift: 1.0,
        kI: null,
        kinact: null,
        eMax: 1.0,
        ec50: null,
        testSystem: "Human liver microsomes",
        fuInc: 0.7
      }
    ]);
  };

  const updatePerpEnzyme = (idx, key, val) => {
    const list = [...(ddiData.perpetratorEnzymes || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("perpetratorEnzymes", list);
  };

  const removePerpEnzyme = (idx) => {
    updateField("perpetratorEnzymes", (ddiData.perpetratorEnzymes || []).filter((_, i) => i !== idx));
  };

  const addPdInteraction = () => {
    updateField("pdInteractions", [
      ...(ddiData.pdInteractions || []),
      { type: "Additive QT prolongation", partnerClass: "", severity: "Moderate" }
    ]);
  };

  const updatePdInteraction = (idx, key, val) => {
    const list = [...(ddiData.pdInteractions || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("pdInteractions", list);
  };

  const removePdInteraction = (idx) => {
    updateField("pdInteractions", (ddiData.pdInteractions || []).filter((_, i) => i !== idx));
  };

  const dose = ddiData.exposureDoseMg || 125;
  const cmaxTotal = ddiData.totalCmaxuM || 1.25;
  const fup = ddiData.fractionUnboundPlasma || 0.115;
  const cmaxUnbound = Number((cmaxTotal * fup).toFixed(4));
  const iGut = calculateDdiIgut(dose);

  const cyp3a4Perp = (ddiData.perpetratorEnzymes || []).find((e) => e.enzyme === "CYP3A4");
  const cyp3a4Ki = cyp3a4Perp?.ki || 4.8;
  const r1Value = calculateDdiR1(cmaxUnbound, cyp3a4Ki);
  const isR1Flagged = r1Value && r1Value >= 1.02;

  const showVictim = (ddiData.interactionRole || "Both").includes("Victim") || ddiData.interactionRole === "Both";
  const showPerp = (ddiData.interactionRole || "Both").includes("Perpetrator") || ddiData.interactionRole === "Both";

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Layers size={15} color="#059669" />
            <span>PAGE 4: DRUG–DRUG INTERACTION (02)</span>
          </div>
          <h2 className="tr-page-title">Mechanistic DDI Evaluation (ICH M12 / FDA)</h2>
          <p className="tr-page-desc">
            Quantify victim susceptibility (fm, Fg, Fh) and perpetrator potency (reversible, time-dependent, transporter inhibition) against regulatory cut-offs.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">ICH M12 R1 Ratio (CYP3A4)</span>
            <span className={`tr-comp-val ${isR1Flagged ? "text-amber" : "text-emerald"}`}>
              {r1Value || "1.030"} {isR1Flagged ? "(≥ 1.02 Flag)" : "(Safe)"}
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div
              className={`tr-comp-bar-fill ${isR1Flagged ? "warn" : "full"}`}
              style={{ width: `${Math.min(100, ((r1Value || 1.02) - 1) * 2000)}%` }}
            />
          </div>
          <div className="tr-comp-sub">
            {isR1Flagged
              ? "Clinical DDI study or PBPK simulation required before Phase 3"
              : "No perpetrator alert for systemic reversible inhibition"}
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-section-title">Block 2.1: Interaction Role & Concomitant Medications</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label required">Subject Compound (from Dossier)</label>
              <input
                type="text"
                className="tr-input font-bold"
                readOnly
                value={ddiData.subjectCompound || dossier.compoundName || "Apexiclib"}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label required">Interaction Role Under Evaluation *</label>
              <select
                className="tr-select font-bold"
                value={ddiData.interactionRole || "Both"}
                onChange={(e) => updateField("interactionRole", e.target.value)}
              >
                <option value="Victim">Victim (Affected by other drugs)</option>
                <option value="Perpetrator">Perpetrator (Affects other drugs)</option>
                <option value="Both">Both (Victim and Perpetrator)</option>
              </select>
            </div>

            <div className="tr-field-group col-span-2">
              <div className="tr-row-header">
                <label className="tr-label">Concomitant Medications in Target Population</label>
                <button type="button" className="tr-btn-xs" onClick={addConcomitant}>
                  <Plus size={12} /> Add Co-Medication
                </button>
              </div>
              {(ddiData.concomitantMeds || []).map((med, idx) => (
                <div key={idx} className="tr-repeat-row">
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Drug name (e.g. Itraconazole)"
                    value={med.drug}
                    onChange={(e) => updateConcomitant(idx, "drug", e.target.value)}
                  />
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Class (e.g. Strong CYP3A4 inhibitor)"
                    value={med.medClass}
                    onChange={(e) => updateConcomitant(idx, "medClass", e.target.value)}
                  />
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Dose (e.g. 200 mg QD)"
                    value={med.dose}
                    onChange={(e) => updateConcomitant(idx, "dose", e.target.value)}
                  />
                  <select
                    className="tr-select"
                    value={med.role}
                    onChange={(e) => updateConcomitant(idx, "role", e.target.value)}
                  >
                    <option value="Inhibitor">Inhibitor</option>
                    <option value="Inducer">Inducer</option>
                    <option value="Substrate">Substrate</option>
                    <option value="Substrate and inhibitor">Substrate & inhibitor</option>
                  </select>
                  <select
                    className="tr-select"
                    value={med.strength}
                    onChange={(e) => updateConcomitant(idx, "strength", e.target.value)}
                  >
                    <option value="Strong">Strong</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Weak">Weak</option>
                    <option value="None">None</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                  <button type="button" className="tr-del-btn" onClick={() => removeConcomitant(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {showVictim && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Block 2.2: Victim Clearance Data (fm, Fg, Fh)</div>
              <button type="button" className="tr-btn-xs primary" onClick={addVictim}>
                <Plus size={12} /> Add Clearance Pathway
              </button>
            </div>
            <p className="tr-hint" style={{ marginBottom: "0.8rem" }}>
              Quantify the contribution of individual CYP and non-CYP enzymes to overall systemic clearance.
            </p>

            {(ddiData.victimData || []).map((vic, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-4">
                  <div className="tr-field-group">
                    <label className="tr-label">Enzyme</label>
                    <select
                      className="tr-select"
                      value={vic.enzyme}
                      onChange={(e) => updateVictim(idx, "enzyme", e.target.value)}
                    >
                      {ENZYMES.map((item) => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </select>
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Fraction Metabolized (fm, 0-1)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="1"
                      className="tr-input font-bold"
                      value={vic.fm}
                      onChange={(e) => updateVictim(idx, "fm", Number(e.target.value))}
                    />
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Gut Extraction (Fg)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="1"
                      className="tr-input"
                      value={vic.fg}
                      onChange={(e) => updateVictim(idx, "fg", Number(e.target.value))}
                    />
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Hepatic Extraction (Fh)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="1"
                      className="tr-input"
                      value={vic.fh}
                      onChange={(e) => updateVictim(idx, "fh", Number(e.target.value))}
                    />
                  </div>
                </div>

                <div style={{ marginTop: "8px", display: "flex", gap: "8px", alignItems: "center" }}>
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Method (e.g. Recombinant enzymes & Ketoconazole inhibition)"
                    value={vic.method}
                    onChange={(e) => updateVictim(idx, "method", e.target.value)}
                  />
                  <select
                    className="tr-select"
                    style={{ width: "180px" }}
                    value={vic.sensitivity}
                    onChange={(e) => updateVictim(idx, "sensitivity", e.target.value)}
                  >
                    <option value="Sensitive">Sensitive substrate</option>
                    <option value="Moderately sensitive">Moderately sensitive</option>
                    <option value="Not sensitive">Not sensitive</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                  <button type="button" className="tr-del-btn" onClick={() => removeVictim(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {showPerp && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Block 2.3: Perpetrator Data (CYP & UGT Inhibition / Induction)</div>
              <button type="button" className="tr-btn-xs primary" onClick={addPerpEnzyme}>
                <Plus size={12} /> Add Perpetrator Test
              </button>
            </div>

            {(ddiData.perpetratorEnzymes || []).map((perp, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-4">
                  <div className="tr-field-group">
                    <label className="tr-label">Target Enzyme</label>
                    <select
                      className="tr-select font-bold"
                      value={perp.enzyme}
                      onChange={(e) => updatePerpEnzyme(idx, "enzyme", e.target.value)}
                    >
                      {ENZYMES.map((item) => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </select>
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Mechanism</label>
                    <select
                      className="tr-select"
                      value={perp.mechanism}
                      onChange={(e) => updatePerpEnzyme(idx, "mechanism", e.target.value)}
                    >
                      <option value="Reversible inhibition">Reversible inhibition</option>
                      <option value="Time-dependent inhibition">Time-dependent inhibition (TDI)</option>
                      <option value="Induction (mRNA)">Induction (mRNA)</option>
                      <option value="Induction (enzyme activity)">Induction (enzyme activity)</option>
                    </select>
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Ki (µM)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="tr-input font-bold"
                      value={perp.ki || ""}
                      onChange={(e) => updatePerpEnzyme(idx, "ki", Number(e.target.value))}
                    />
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">IC50 (µM) & Shift Ratio</label>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="number"
                        step="0.1"
                        className="tr-input"
                        placeholder="IC50"
                        value={perp.ic50 || ""}
                        onChange={(e) => updatePerpEnzyme(idx, "ic50", Number(e.target.value))}
                      />
                      <input
                        type="number"
                        step="0.1"
                        className="tr-input"
                        placeholder="Shift"
                        value={perp.ic50Shift || ""}
                        onChange={(e) => updatePerpEnzyme(idx, "ic50Shift", Number(e.target.value))}
                      />
                    </div>
                  </div>
                </div>

                {perp.mechanism.includes("Time-dependent") && (
                  <div className="tr-grid-3" style={{ marginTop: "6px" }}>
                    <div className="tr-field-group">
                      <label className="tr-label">KI (µM)</label>
                      <input
                        type="number"
                        step="0.1"
                        className="tr-input"
                        value={perp.kI || ""}
                        onChange={(e) => updatePerpEnzyme(idx, "kI", Number(e.target.value))}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">kinact (1/min)</label>
                      <input
                        type="number"
                        step="0.001"
                        className="tr-input"
                        value={perp.kinact || ""}
                        onChange={(e) => updatePerpEnzyme(idx, "kinact", Number(e.target.value))}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">fu,inc (Unbound in Incubation)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="1"
                        className="tr-input"
                        value={perp.fuInc || 0.7}
                        onChange={(e) => updatePerpEnzyme(idx, "fuInc", Number(e.target.value))}
                      />
                    </div>
                  </div>
                )}

                <div style={{ marginTop: "6px", display: "flex", justifyContent: "flex-end" }}>
                  <button type="button" className="tr-del-btn" onClick={() => removePerpEnzyme(idx)}>
                    <Trash2 size={13} /> Remove Enzyme
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="tr-form-card">
          <div className="tr-section-title">Block 2.4: Exposure Inputs & Calculated Mechanistic Ratios</div>
          <div className="tr-grid-3">
            <div className="tr-field-group">
              <label className="tr-label">Clinical Dose (mg)</label>
              <input
                type="number"
                className="tr-input font-bold"
                value={dose}
                onChange={(e) => updateField("exposureDoseMg", Number(e.target.value))}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Total Cmax at Steady State (µM)</label>
              <input
                type="number"
                step="0.01"
                className="tr-input font-bold"
                value={cmaxTotal}
                onChange={(e) => updateField("totalCmaxuM", Number(e.target.value))}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Fraction Unbound in Plasma (fu,p)</label>
              <input
                type="number"
                step="0.001"
                min="0"
                max="1"
                className="tr-input font-bold"
                value={fup}
                onChange={(e) => updateField("fractionUnboundPlasma", Number(e.target.value))}
              />
            </div>
          </div>

          <div className="tr-calc-banner" style={{ marginTop: "1rem" }}>
            <div className="tr-calc-title">
              <Activity size={18} color="#059669" />
              <span>Calculated Mechanistic Concentrations (Read-Only)</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "10px", marginTop: "8px", fontSize: "0.86rem" }}>
              <div>Unbound Cmax (Imax,u): <strong>{cmaxUnbound} µM</strong></div>
              <div>Estimated Igut (Dose ÷ 250 mL): <strong>{iGut} mM</strong></div>
              <div>ICH M12 R1 Ratio: <strong>{r1Value || "1.030"}</strong></div>
              <div>R1 Regulatory Status: <strong className={isR1Flagged ? "text-amber" : "text-emerald"}>{isR1Flagged ? "Alert (≥ 1.02)" : "Below Cut-off"}</strong></div>
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 2.6: Other Interaction Types & Pharmacodynamic Synergies</div>
          <div className="tr-grid-2">
            <div className="tr-field-group">
              <label className="tr-label">pH-Dependent Solubility Interaction</label>
              <select
                className="tr-select"
                value={ddiData.pHDependentSolubility || "No"}
                onChange={(e) => updateField("pHDependentSolubility", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Yes (weak base)">Yes (weak base) — PPI / H2RA study needed</option>
                <option value="Yes (weak acid)">Yes (weak acid)</option>
                <option value="Unknown">Unknown</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Phenoconversion Risk</label>
              <select
                className="tr-select"
                value={ddiData.phenoconversionRisk || "None"}
                onChange={(e) => updateField("phenoconversionRisk", e.target.value)}
              >
                <option value="None">None</option>
                <option value="A strong inhibitor can shift a genotype-defined phenotype">
                  A strong inhibitor can shift a genotype-defined phenotype (Links to DGI)
                </option>
                <option value="Unknown">Unknown</option>
              </select>
            </div>

            <div className="tr-field-group col-span-2">
              <div className="tr-row-header">
                <label className="tr-label">Pharmacodynamic (PD) Drug Interactions</label>
                <button type="button" className="tr-btn-xs" onClick={addPdInteraction}>
                  <Plus size={12} /> Add PD Interaction
                </button>
              </div>
              {(ddiData.pdInteractions || []).map((pd, idx) => (
                <div key={idx} className="tr-repeat-row">
                  <select
                    className="tr-select"
                    value={pd.type}
                    onChange={(e) => updatePdInteraction(idx, "type", e.target.value)}
                  >
                    {[
                      "Additive QT prolongation",
                      "CNS depression",
                      "Serotonin syndrome",
                      "Bleeding risk",
                      "Hypotension",
                      "Hyperkalaemia",
                      "Nephrotoxicity",
                      "Hepatotoxicity",
                      "Other"
                    ].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Partner Drug Class (e.g. Antiarrhythmics)"
                    value={pd.partnerClass}
                    onChange={(e) => updatePdInteraction(idx, "partnerClass", e.target.value)}
                  />
                  <select
                    className="tr-select"
                    value={pd.severity}
                    onChange={(e) => updatePdInteraction(idx, "severity", e.target.value)}
                  >
                    <option value="Minor">Minor</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Major">Major</option>
                    <option value="Contraindicated">Contraindicated</option>
                  </select>
                  <button type="button" className="tr-del-btn" onClick={() => removePdInteraction(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 2.7: Clinical DDI Study Design Under Consideration</div>
          <div className="tr-grid-3">
            <div className="tr-field-group col-span-2">
              <label className="tr-label">Proposed Clinical Study Type</label>
              <select
                className="tr-select font-bold"
                value={ddiData.studyDesignType || "Clinical study with a strong inhibitor"}
                onChange={(e) => updateField("studyDesignType", e.target.value)}
              >
                {[
                  "Not decided",
                  "Clinical study with a strong inhibitor",
                  "Clinical study with a strong inducer",
                  "Clinical study with a moderate inhibitor",
                  "Probe-substrate cocktail",
                  "Acid-reducing agent study",
                  "Transporter probe study",
                  "PBPK model only",
                  "Static mechanistic model only",
                  "Population PK covariate analysis"
                ].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Probe or Perpetrator Drug</label>
              <input
                type="text"
                className="tr-input"
                value={ddiData.probeDrug || ""}
                onChange={(e) => updateField("probeDrug", e.target.value)}
                placeholder="e.g. Itraconazole 200 mg QD"
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Trial Design</label>
              <select
                className="tr-select"
                value={ddiData.trialDesign || "Fixed-sequence"}
                onChange={(e) => updateField("trialDesign", e.target.value)}
              >
                {["Fixed-sequence", "Two-way crossover", "Parallel groups", "Staggered start"].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Trial Population</label>
              <select
                className="tr-select"
                value={ddiData.studyPopulation || "Healthy volunteers"}
                onChange={(e) => updateField("studyPopulation", e.target.value)}
              >
                {["Healthy volunteers", "Patients on stable therapy", "Special population"].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">No-Effect Boundary (90% CI)</label>
              <div style={{ display: "flex", gap: "6px" }}>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={ddiData.noEffectLower || 0.8}
                  onChange={(e) => updateField("noEffectLower", Number(e.target.value))}
                />
                <span style={{ alignSelf: "center" }}>to</span>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={ddiData.noEffectUpper || 1.25}
                  onChange={(e) => updateField("noEffectUpper", Number(e.target.value))}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>DDI Evaluation Outputs & Regulatory Labelling</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Victim Classification</div>
            <div className="tr-out-val">Sensitive CYP3A4 Substrate</div>
            <div className="tr-out-sub">fm = 0.82; strong inhibitor may elevate AUC &gt;3-fold</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Perpetrator Risk (R1)</div>
            <div className={`tr-out-val ${isR1Flagged ? "text-amber" : "text-emerald"}`}>
              R1 = {r1Value || "1.030"} {isR1Flagged ? "Alert" : "Low"}
            </div>
            <div className="tr-out-sub">TDI kinact/KI = 0.042 min⁻¹ / 6.2 µM</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Clinical Study Mandate</div>
            <div className="tr-out-val">Phase 1 Itraconazole Study</div>
            <div className="tr-out-sub">Fixed-sequence crossover in healthy volunteers</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Draft Label Language</div>
            <div className="tr-out-val text-amber">Dose Reduction (50%)</div>
            <div className="tr-out-sub">"Reduce Apexiclib dose to 75 mg QD with strong CYP3A inhibitors"</div>
          </div>
        </div>
      </div>
    </div>
  );
}
