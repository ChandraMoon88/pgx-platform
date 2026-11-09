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
  const [activeTab, setActiveTab] = useState("setup");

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

  const addPerpetrator = () => {
    updateField("perpetratorEnzymes", [
      ...(ddiData.perpetratorEnzymes || []),
      {
        enzyme: "CYP3A4",
        mechanism: "Reversible inhibition",
        ki: 10,
        ic50: 20,
        ic50Shift: 1.0,
        kI: null,
        kinact: null,
        eMax: null,
        ec50: null,
        testSystem: "Human liver microsomes",
        fuInc: 0.7
      }
    ]);
  };

  const updatePerpetrator = (idx, key, val) => {
    const list = [...(ddiData.perpetratorEnzymes || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("perpetratorEnzymes", list);
  };

  const removePerpetrator = (idx) => {
    updateField("perpetratorEnzymes", (ddiData.perpetratorEnzymes || []).filter((_, i) => i !== idx));
  };

  const addTransporterRow = () => {
    updateField("transporters", [
      ...(ddiData.transporters || []),
      {
        transporter: "P-gp (MDR1 / ABCB1)",
        role: "Inhibitor",
        testSystem: "Caco-2",
        effluxRatioPre: 1.2,
        effluxRatioPost: 1.1,
        km: 50,
        ic50: 25,
        ki: 18
      }
    ]);
  };

  const updateTransporterRow = (idx, key, val) => {
    const list = [...(ddiData.transporters || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("transporters", list);
  };

  const removeTransporterRow = (idx) => {
    updateField("transporters", (ddiData.transporters || []).filter((_, i) => i !== idx));
  };

  const addPlannedStudy = () => {
    const list = [...(ddiData.plannedDdiStudies || [])];
    updateField("plannedDdiStudies", [
      ...list,
      { studyName: "", design: "", sampleSize: 18, timing: "Phase 1" }
    ]);
  };

  const updatePlannedStudy = (idx, key, val) => {
    const list = [...(ddiData.plannedDdiStudies || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("plannedDdiStudies", list);
  };

  const removePlannedStudy = (idx) => {
    updateField("plannedDdiStudies", (ddiData.plannedDdiStudies || []).filter((_, i) => i !== idx));
  };

  const updateLabeling = (key, val) => {
    updateField("regulatoryLabeling", { ...(ddiData.regulatoryLabeling || {}), [key]: val });
  };

  const role = ddiData.interactionRole || "Both";
  const showVictim = role === "Victim" || role === "Both";
  const showPerp = role === "Perpetrator" || role === "Both";

  const exposureDose = ddiData.exposureDoseMg || 125;
  const cmaxTotal = ddiData.totalCmaxuM || 1.25;
  const fuPlasma = ddiData.fractionUnboundPlasma || 0.115;
  const imaxU = parseFloat((cmaxTotal * fuPlasma).toFixed(4));
  const mw = dossier.molecularWeight || 472.63;
  const iGut = calculateDdiIgut(exposureDose, mw);

  const perpCyp3a4 = (ddiData.perpetratorEnzymes || []).find((p) => p.enzyme === "CYP3A4");
  const kiCyp3a4 = perpCyp3a4 ? perpCyp3a4.ki : 4.8;
  const r1 = calculateDdiR1(imaxU, kiCyp3a4);
  const r1CutoffExceeded = parseFloat(r1) >= 1.02;

  const tabs = [
    { id: "setup", label: "Setup" },
    ...(showVictim ? [{ id: "victim", label: "Victim Data" }] : []),
    ...(showPerp ? [{ id: "perpetrator", label: "Perpetrator Data & Exposure" }] : []),
    { id: "transporters", label: "Transporters" },
    { id: "other", label: "Other Interactions" },
    { id: "study", label: "Study Design" },
    { id: "results", label: "Results" }
  ];

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Layers size={15} color="#059669" />
            <span>DRUG–DRUG INTERACTION</span>
          </div>
          <h2 className="tr-page-title">{dossier.compoundName || "Apexiclib"} DDI Liability & Exposure Shift Model</h2>
          <p className="tr-page-desc">
            Enzymatic reaction phenotyping, CYP inhibition kinetics, exposure-based R1 indices, transporter liabilities, and prospective clinical DDI study requirements.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Systemic R1 DDI Index</span>
            <span className={`tr-comp-val ${r1CutoffExceeded ? "text-amber" : "text-emerald"}`}>
              R1 = {r1}
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className={`tr-comp-bar-fill ${r1CutoffExceeded ? "amber" : "full"}`} style={{ width: "100%" }} />
          </div>
          <div className="tr-comp-sub">
            {r1CutoffExceeded ? "Exceeds 1.02 Regulatory Threshold (Clinical Study Needed)" : "Below Regulatory Trigger"}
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
            <div className="tr-section-title">Interaction Setup & Concomitant Medications</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label required">Compound Interaction Role *</label>
                <select
                  className="tr-select"
                  value={role}
                  onChange={(e) => updateField("interactionRole", e.target.value)}
                >
                  <option value="Victim">Victim only (Subject to alteration by comedications)</option>
                  <option value="Perpetrator">Perpetrator only (Affects co-administered drugs)</option>
                  <option value="Both">Both Victim &amp; Perpetrator (Bi-directional)</option>
                  <option value="Neither">Neither (Inert metabolic profile)</option>
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Phenoconversion Shift Risk</label>
                <input
                  type="text"
                  className="tr-input"
                  value={ddiData.phenoconversionRisk || ""}
                  onChange={(e) => updateField("phenoconversionRisk", e.target.value)}
                  placeholder="e.g. Strong inhibitor shifts extensive metaboliser to poor metaboliser"
                />
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Anticipated Concomitant Medications in Target Cohort</label>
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
                    </select>
                    <button type="button" className="tr-del-btn" onClick={() => removeConcomitant(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "victim" && showVictim && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Victim Clearance Pathways (fm, Fg, Fh)</div>
              <button type="button" className="tr-btn-xs primary" onClick={addVictim}>
                <Plus size={12} /> Add Clearance Pathway
              </button>
            </div>
            {(ddiData.victimData || []).map((v, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Enzyme / Clearance Pathway</label>
                    <select
                      className="tr-select"
                      value={v.enzyme}
                      onChange={(e) => updateVictim(idx, "enzyme", e.target.value)}
                    >
                      {ENZYMES.map((enz) => (
                        <option key={enz} value={enz}>{enz}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Fraction Metabolized (fm, 0–1)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="tr-input"
                      value={v.fm}
                      onChange={(e) => updateVictim(idx, "fm", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Intestinal Availability (Fg, 0–1)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="tr-input"
                      value={v.fg}
                      onChange={(e) => updateVictim(idx, "fg", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <TripleControl
                    tagValue={v.source}
                    confidenceValue={v.confidence}
                    refValue={v.ref}
                    onTagChange={(val) => updateVictim(idx, "source", val)}
                    onConfidenceChange={(val) => updateVictim(idx, "confidence", val)}
                    onRefChange={(val) => updateVictim(idx, "ref", val)}
                  />
                  <button type="button" className="tr-btn-icon danger" onClick={() => removeVictim(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "perpetrator" && showPerp && (
          <div className="tr-form-card">
            <div className="tr-section-title">Perpetrator Inhibition Kinetics & Exposure Indices</div>
            <div className="tr-grid-3" style={{ marginBottom: "1.25rem", padding: "1rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
              <div className="tr-field-group">
                <label className="tr-label">Clinical Dose (mg)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={exposureDose}
                  onChange={(e) => updateField("exposureDoseMg", parseFloat(e.target.value) || 0)}
                />
              </div>
              <div className="tr-field-group">
                <label className="tr-label">Total Cmax (µM)</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={cmaxTotal}
                  onChange={(e) => updateField("totalCmaxuM", parseFloat(e.target.value) || 0)}
                />
              </div>
              <div className="tr-field-group">
                <label className="tr-label">Fraction Unbound fu,plasma</label>
                <input
                  type="number"
                  step="0.001"
                  className="tr-input"
                  value={fuPlasma}
                  onChange={(e) => updateField("fractionUnboundPlasma", parseFloat(e.target.value) || 0)}
                />
              </div>
            </div>

            <div className="tr-calc-banner" style={{ marginBottom: "1.25rem" }}>
              <span style={{ fontSize: "12px", color: "#334155" }}>
                <strong>Calculated Unbound Cmax (Imax,u):</strong> {imaxU} µM &bull; <strong>Calculated Gut Conc (Igut):</strong> {iGut} µM &bull; <strong>R1 Ratio:</strong> {r1} {r1CutoffExceeded ? "(Clinical DDI Study Triggered)" : "(Below Trigger)"}
              </span>
            </div>

            <div className="tr-row-header">
              <label className="tr-label">CYP Inhibition Kinetics (Ki, IC50, Time-Dependent TDI)</label>
              <button type="button" className="tr-btn-xs" onClick={addPerpetrator}>
                <Plus size={12} /> Add Enzyme
              </button>
            </div>
            {(ddiData.perpetratorEnzymes || []).map((p, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Enzyme</label>
                    <select
                      className="tr-select"
                      value={p.enzyme}
                      onChange={(e) => updatePerpetrator(idx, "enzyme", e.target.value)}
                    >
                      {ENZYMES.map((enz) => (
                        <option key={enz} value={enz}>{enz}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Inhibition Mechanism</label>
                    <select
                      className="tr-select"
                      value={p.mechanism}
                      onChange={(e) => updatePerpetrator(idx, "mechanism", e.target.value)}
                    >
                      <option value="Reversible inhibition">Reversible</option>
                      <option value="Time-dependent inhibition">Time-dependent (TDI)</option>
                      <option value="Mechanism-based inactivation">Mechanism-based</option>
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Ki (µM)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="tr-input"
                      value={p.ki}
                      onChange={(e) => updatePerpetrator(idx, "ki", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>IC50: {p.ic50} µM &bull; Test system: {p.testSystem}</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removePerpetrator(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "transporters" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Transporter Substrate &amp; Inhibition Profiling</div>
              <button type="button" className="tr-btn-xs" onClick={addTransporterRow}>
                <Plus size={12} /> Add Transporter
              </button>
            </div>
            {(ddiData.transporters || []).map((t, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Transporter</label>
                    <select
                      className="tr-select"
                      value={t.transporter}
                      onChange={(e) => updateTransporterRow(idx, "transporter", e.target.value)}
                    >
                      {TRANSPORTERS.map((tr) => (
                        <option key={tr} value={tr}>{tr}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Role</label>
                    <select
                      className="tr-select"
                      value={t.role}
                      onChange={(e) => updateTransporterRow(idx, "role", e.target.value)}
                    >
                      <option value="Substrate">Substrate</option>
                      <option value="Inhibitor">Inhibitor</option>
                      <option value="Substrate and inhibitor">Substrate & inhibitor</option>
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">IC50 (µM)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="tr-input"
                      value={t.ic50}
                      onChange={(e) => updateTransporterRow(idx, "ic50", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>Test system: {t.testSystem} &bull; Ki: {t.ki || "N/A"} µM</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removeTransporterRow(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "other" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Physicochemical, Protein Binding & Pharmacodynamic Interactions</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">pH-Dependent Solubility & PPI Liability</label>
                <select
                  className="tr-select"
                  value={ddiData.pHDependentSolubility || "Yes (weak base)"}
                  onChange={(e) => updateField("pHDependentSolubility", e.target.value)}
                >
                  <option value="Yes (weak base)">Yes (Weak base; solubility drops with acid suppressants)</option>
                  <option value="No (pH-independent)">No (Solubility independent of gastric pH)</option>
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Specific Clinical Interaction Question</label>
                <input
                  type="text"
                  className="tr-input"
                  value={ddiData.specificQuestion || ""}
                  onChange={(e) => updateField("specificQuestion", e.target.value)}
                  placeholder="e.g. Dose reduction required when combining with Ketoconazole?"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "study" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Dedicated Clinical DDI Study Design & Probe Regimens</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">Recommended Clinical Study Type</label>
                <select
                  className="tr-select"
                  value={ddiData.studyDesignType || "Clinical study with a strong inhibitor"}
                  onChange={(e) => updateField("studyDesignType", e.target.value)}
                >
                  {[
                    "Clinical study with a strong inhibitor",
                    "Clinical study with a strong inducer",
                    "Clinical study as perpetrator with sensitive index substrate",
                    "PBPK-guided waiver request"
                  ].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Recommended Probe Drug &amp; Regimen</label>
                <input
                  type="text"
                  className="tr-input"
                  value={ddiData.probeDrug || ""}
                  onChange={(e) => updateField("probeDrug", e.target.value)}
                  placeholder="e.g. Itraconazole 200 mg QD (CYP3A4 strong inhibitor)"
                />
              </div>
            </div>

            <div style={{ marginTop: "1.5rem" }}>
              <div className="tr-row-header">
                <div className="tr-section-title">Planned Clinical DDI Studies (Exported to Clinical Plan)</div>
                <button type="button" className="tr-btn-xs" onClick={addPlannedStudy}>
                  <Plus size={12} /> Add DDI Study
                </button>
              </div>
              {(ddiData.plannedDdiStudies || []).map((std, idx) => (
                <div key={idx} className="tr-repeat-card" style={{ marginBottom: "0.75rem" }}>
                  <div className="tr-grid-3">
                    <div className="tr-field-group col-span-2">
                      <label className="tr-label">Study Name</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={std.studyName}
                        onChange={(e) => updatePlannedStudy(idx, "studyName", e.target.value)}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Timing / Milestone</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={std.timing}
                        onChange={(e) => updatePlannedStudy(idx, "timing", e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="tr-repeat-footer">
                    <span style={{ fontSize: "11px", color: "#64748b" }}>Sample size: {std.sampleSize} subjects</span>
                    <button type="button" className="tr-btn-icon danger" onClick={() => removePlannedStudy(idx)}>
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
            <div className="tr-section-title">Regulatory Labeling & DDI Synthesis</div>
            <div className="tr-grid-2" style={{ marginBottom: "1.5rem" }}>
              <div className="tr-field-group col-span-2">
                <label className="tr-label">Draft Labeling: Strong CYP3A4 Inhibitors</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={ddiData.regulatoryLabeling?.cyp3aInhibitors || "Avoid co-administration with strong CYP3A inhibitors. If unavoidable, reduce Apexiclib dose to 75 mg once daily."}
                  onChange={(e) => updateLabeling("cyp3aInhibitors", e.target.value)}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Draft Labeling: Strong CYP3A4 Inducers</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={ddiData.regulatoryLabeling?.cyp3aInducers || "Avoid co-administration with strong CYP3A inducers due to substantial reduction in efficacy."}
                  onChange={(e) => updateLabeling("cyp3aInducers", e.target.value)}
                />
              </div>
            </div>

            <div className="tr-outputs-panel" style={{ marginTop: 0 }}>
              <div className="tr-outputs-header">
                <div className="tr-outputs-title-group">
                  <Sparkles size={16} color="#059669" />
                  <span className="tr-outputs-title">DDI Quantitative Risk Profile</span>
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
                    <span className="tr-out-label">Victim Risk (CYP3A4 fm = 0.82)</span>
                    <div className="tr-out-val text-amber">High Sensitivity (Exposure &gt;3-Fold Shift)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Perpetrator Risk (R1 = {r1})</span>
                    <div className="tr-out-val text-amber">Clinical CYP3A4 Interaction Triggered</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Transporter Inhibition</span>
                    <div className="tr-out-val">P-gp &amp; BCRP Inhibitor (Caution with Digoxin)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Planned Clinical DDI Studies</span>
                    <div className="tr-out-val">{(ddiData.plannedDdiStudies || []).length} Studies Scheduled</div>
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
