import React, { useState, useMemo } from "react";
import {
  Activity,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  ShieldAlert,
  Scale,
  Clock,
  FlaskConical
} from "lucide-react";
import TripleControl from "../components/TripleControl";
import { SPECIES_LIST, ROUTES, FREQUENCIES, DOSAGE_FORMS, calculateFihDose, calculateAccumulationRatio } from "../data/constants";

export default function PagePkPd({ pkpdData, dossier, onChangePkpdData, onGenerateAnalysis }) {
  const [activeTab, setActiveTab] = useState("study");

  const updateField = (field, value) => {
    onChangePkpdData({ ...pkpdData, [field]: value });
  };

  const updatePkParams = (key, val) => {
    updateField("pkParameters", { ...(pkpdData.pkParameters || {}), [key]: val });
  };

  const updateSpecialPopulations = (key, val) => {
    updateField("specialPopulations", { ...(pkpdData.specialPopulations || {}), [key]: val });
  };

  const updatePharmacodynamics = (key, val) => {
    updateField("pharmacodynamics", { ...(pkpdData.pharmacodynamics || {}), [key]: val });
  };

  const updateExposureResponse = (key, val) => {
    updateField("exposureResponse", { ...(pkpdData.exposureResponse || {}), [key]: val });
  };

  const updateModelling = (key, val) => {
    updateField("modelling", { ...(pkpdData.modelling || {}), [key]: val });
  };

  const updateFihDose = (key, val) => {
    updateField("fihDose", { ...(pkpdData.fihDose || {}), [key]: val });
  };

  const addPlannedPkStudy = () => {
    const list = [...(pkpdData.plannedPkStudies || [])];
    updateField("plannedPkStudies", [
      ...list,
      { studyName: "", design: "", sampleSize: 24, timing: "Phase 1" }
    ]);
  };

  const updatePlannedPkStudy = (idx, key, val) => {
    const list = [...(pkpdData.plannedPkStudies || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("plannedPkStudies", list);
  };

  const removePlannedPkStudy = (idx) => {
    updateField("plannedPkStudies", (pkpdData.plannedPkStudies || []).filter((_, i) => i !== idx));
  };

  const fihCalc = useMemo(() => {
    const fih = pkpdData.fihDose || {};
    return calculateFihDose({
      animalNoaelMgKg: fih.noaelMgKg || 30,
      animalSpeciesName: fih.species || "Rat (Sprague-Dawley / Wistar)",
      safetyFactor: fih.safetyFactor || 10,
      mabelMgKg: fih.mabelMgKg || 0.1
    });
  }, [pkpdData.fihDose]);

  const accumRatio = useMemo(() => {
    const halfLife = dossier.terminalHalfLifeHours || 26.5;
    return calculateAccumulationRatio(halfLife, 24);
  }, [dossier.terminalHalfLifeHours]);

  const tabs = [
    { id: "study", label: "Study & Dose" },
    { id: "pk", label: "PK Parameters" },
    { id: "populations", label: "Special Populations" },
    { id: "pd", label: "PD & Exposure–Response" },
    { id: "fih", label: "Modelling & FIH Dose" },
    { id: "results", label: "Results" }
  ];

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Activity size={15} color="#059669" />
            <span>PK / PD</span>
          </div>
          <h2 className="tr-page-title">{dossier.compoundName || "Apexiclib"} Translational PK/PD & First-in-Human Sizing</h2>
          <p className="tr-page-desc">
            Systemic pharmacokinetics, target engagement pharmacodynamics, exposure–response Emax simulations, and allometrically scaled FIH starting dose.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">FIH Safe Starting Dose (MRSD)</span>
            <span className="tr-comp-val text-emerald">{fihCalc.mrsdTotalMg} mg PO QD</span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: "100%" }} />
          </div>
          <div className="tr-comp-sub">
            NOAEL {pkpdData.fihDose?.noaelMgKg || 30} mg/kg &bull; 10x Safety Factor &bull; HED {fihCalc.hedMgKg} mg/kg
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
        {activeTab === "study" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Study Context & Target Regimen</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">Study Subject Species</label>
                <select
                  className="tr-select"
                  value={pkpdData.species || "Human"}
                  onChange={(e) => updateField("species", e.target.value)}
                >
                  <option value="Human">Human (Clinical projection)</option>
                  <option value="Rat (Sprague-Dawley / Wistar)">Rat (Sprague-Dawley)</option>
                  <option value="Dog (Beagle)">Dog (Beagle)</option>
                  <option value="Monkey (Cynomolgus)">Monkey (Cynomolgus)</option>
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Route of Administration</label>
                <select
                  className="tr-select"
                  value={pkpdData.route || dossier.route || "Oral (PO)"}
                  onChange={(e) => updateField("route", e.target.value)}
                >
                  {ROUTES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Clinical Regimen</label>
                <input
                  type="text"
                  className="tr-input"
                  value={pkpdData.selectedRegimen || "125 mg QD (21 days on / 7 days off)"}
                  onChange={(e) => updateField("selectedRegimen", e.target.value)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Food Effect Context</label>
                <select
                  className="tr-select"
                  value={pkpdData.fastedFed || "Fasted"}
                  onChange={(e) => updateField("fastedFed", e.target.value)}
                >
                  <option value="Fasted">Fasted (Baseline)</option>
                  <option value="Fed (standard high-fat)">Fed (Standard high-fat meal)</option>
                  <option value="Either">Either (No clinically relevant food effect)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === "pk" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Steady-State Pharmacokinetic Parameters</div>
            <div className="tr-grid-3">
              <div className="tr-field-group">
                <label className="tr-label">Cmax (µM)</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={pkpdData.pkParameters?.cMax || 1.25}
                  onChange={(e) => updatePkParams("cMax", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">AUC0-24 (µM·h)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={pkpdData.pkParameters?.auc024 || 18.5}
                  onChange={(e) => updatePkParams("auc024", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Clearance (L/h)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={pkpdData.pkParameters?.clObserved || 18.2}
                  onChange={(e) => updatePkParams("clObserved", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Volume of Distribution (Vss, L)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={pkpdData.pkParameters?.vss || 650}
                  onChange={(e) => updatePkParams("vss", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Terminal Half-Life (hours)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={pkpdData.pkParameters?.halfLifeHours || 26.5}
                  onChange={(e) => updatePkParams("halfLifeHours", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Oral Bioavailability F (%)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={pkpdData.pkParameters?.bioavailabilityPercent || 64}
                  onChange={(e) => updatePkParams("bioavailabilityPercent", parseFloat(e.target.value) || 0)}
                />
              </div>
            </div>

            <div className="tr-calc-banner" style={{ marginTop: "1rem" }}>
              <span style={{ fontSize: "12px", color: "#334155" }}>
                <strong>Calculated Accumulation Ratio (QD):</strong> {accumRatio} &bull; Half-life of {dossier.terminalHalfLifeHours || 26.5} hours supports once-daily dosing with moderate steady-state accumulation.
              </span>
            </div>
          </div>
        )}

        {activeTab === "populations" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Special Populations & Organ Impairment Exposure Impact</div>
            <div className="tr-grid-2">
              <div className="tr-field-group col-span-2">
                <label className="tr-label">Renal Impairment Impact</label>
                <input
                  type="text"
                  className="tr-input"
                  value={pkpdData.specialPopulations?.renalImpairmentChange || ""}
                  onChange={(e) => updateSpecialPopulations("renalImpairmentChange", e.target.value)}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Hepatic Impairment Impact</label>
                <input
                  type="text"
                  className="tr-input"
                  value={pkpdData.specialPopulations?.hepaticImpairmentChange || ""}
                  onChange={(e) => updateSpecialPopulations("hepaticImpairmentChange", e.target.value)}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Elderly (65+) Covariate Effect</label>
                <input
                  type="text"
                  className="tr-input"
                  value={pkpdData.specialPopulations?.elderlyChange || ""}
                  onChange={(e) => updateSpecialPopulations("elderlyChange", e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "pd" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Pharmacodynamics & Exposure–Response Emax Simulations</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">Primary PD Biomarker Endpoint</label>
                <input
                  type="text"
                  className="tr-input"
                  value={pkpdData.pharmacodynamics?.primaryEndpoint || "Phospho-Rb (Ser780) in PBMCs & Tumor Biopsy"}
                  onChange={(e) => updatePharmacodynamics("primaryEndpoint", e.target.value)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">In Vivo In Situ EC50 (nM)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={pkpdData.pharmacodynamics?.ec50 || 4.8}
                  onChange={(e) => updatePharmacodynamics("ec50", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Maximal Target Engagement Emax (%)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={pkpdData.pharmacodynamics?.eMax || 94}
                  onChange={(e) => updatePharmacodynamics("eMax", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Trough Target Occupancy at Cmin (%)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={pkpdData.pharmacodynamics?.targetOccupancy || 85}
                  onChange={(e) => updatePharmacodynamics("targetOccupancy", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Exposure–Safety Response Relationship (ANC Nadir)</label>
                <input
                  type="text"
                  className="tr-input"
                  value="Sigmoidal Emax model demonstrates neutropenia nadir correlates with AUC; Grade 4 risk minimized by 21/7 schedule."
                  readOnly
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "fih" && (
          <div className="tr-form-card">
            <div className="tr-section-title">First-in-Human Starting Dose & Allometric Sizing (FDA Guidance)</div>
            <div className="tr-grid-3">
              <div className="tr-field-group">
                <label className="tr-label">Preclinical Pivotal Species</label>
                <select
                  className="tr-select"
                  value={pkpdData.fihDose?.species || "Rat (Sprague-Dawley / Wistar)"}
                  onChange={(e) => updateFihDose("species", e.target.value)}
                >
                  {SPECIES_LIST.map((sp) => (
                    <option key={sp.name} value={sp.name}>{sp.name} (Km = {sp.km})</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Animal NOAEL (mg/kg/day)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={pkpdData.fihDose?.noaelMgKg || 30}
                  onChange={(e) => updateFihDose("noaelMgKg", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Safety Factor</label>
                <input
                  type="number"
                  className="tr-input"
                  value={pkpdData.fihDose?.safetyFactor || 10}
                  onChange={(e) => updateFihDose("safetyFactor", parseFloat(e.target.value) || 0)}
                />
              </div>
            </div>

            <div className="tr-calc-banner" style={{ marginTop: "1rem" }}>
              <Scale size={18} color="#059669" />
              <div style={{ fontSize: "12.5px", color: "#334155" }}>
                <strong>Allometrically Scaled HED:</strong> {fihCalc.hedMgKg} mg/kg &bull; <strong>FDA Standard MRSD:</strong> {fihCalc.mrsdTotalMg} mg PO (Based on 60 kg adult)
              </div>
            </div>

            <div className="tr-grid-2" style={{ marginTop: "1rem" }}>
              <div className="tr-field-group">
                <label className="tr-label">Selected Starting Clinical Dose (mg PO QD)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={pkpdData.fihDose?.selectedStartingDoseMg || 25}
                  onChange={(e) => updateFihDose("selectedStartingDoseMg", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Escalation Methodology</label>
                <select
                  className="tr-select"
                  value={pkpdData.fihDose?.escalationPlan || "Modified Fibonacci"}
                  onChange={(e) => updateFihDose("escalationPlan", e.target.value)}
                >
                  <option value="Modified Fibonacci">Modified Fibonacci (100%, 67%, 50%, 33%)</option>
                  <option value="Bayesian BOIN design">Bayesian BOIN design (Adaptive)</option>
                  <option value="Accelerated titration">Accelerated titration</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === "results" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Planned PK/PD Studies (Exported to Clinical Plan)</div>
            <div className="tr-row-header" style={{ marginBottom: "1rem" }}>
              <span style={{ fontSize: "12px", color: "#64748b" }}>Dedicated Clinical Pharmacokinetic & Pharmacodynamic Protocols</span>
              <button type="button" className="tr-btn-xs" onClick={addPlannedPkStudy}>
                <Plus size={12} /> Add PK Study
              </button>
            </div>
            {(pkpdData.plannedPkStudies || []).map((std, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "0.75rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group col-span-2">
                    <label className="tr-label">Study Name</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={std.studyName}
                      onChange={(e) => updatePlannedPkStudy(idx, "studyName", e.target.value)}
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Timing / Target Window</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={std.timing}
                      onChange={(e) => updatePlannedPkStudy(idx, "timing", e.target.value)}
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>Sample size: {std.sampleSize} patients</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removePlannedPkStudy(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}

            <div className="tr-outputs-panel" style={{ marginTop: "1.5rem" }}>
              <div className="tr-outputs-header">
                <div className="tr-outputs-title-group">
                  <Sparkles size={16} color="#059669" />
                  <span className="tr-outputs-title">PK/PD & FIH Dose Output Summary</span>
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
                    <span className="tr-out-label">FDA Maximum Recommended Safe Starting Dose</span>
                    <div className="tr-out-val text-emerald">{fihCalc.mrsdTotalMg} mg PO (Starting at 25 mg QD)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Target Engagement at Steady State</span>
                    <div className="tr-out-val">&gt;85% Sustained Phospho-Rb Inhibition</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Accumulation Ratio</span>
                    <div className="tr-out-val">Rac = {accumRatio} (Moderate accumulation)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Planned Clinical PK/PD Studies</span>
                    <div className="tr-out-val">{(pkpdData.plannedPkStudies || []).length} Studies Scheduled</div>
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
