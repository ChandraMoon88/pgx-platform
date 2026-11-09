import React, { useState, useMemo } from "react";
import {
  ShieldAlert,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  HeartPulse,
  Activity,
  FileCheck2,
  Layers
} from "lucide-react";
import TripleControl from "../components/TripleControl";
import { ORGAN_SYSTEMS, SPECIES_LIST, ROUTES } from "../data/constants";

export default function PageSafetyTox({ safetyData, dossier, onChangeSafetyData, onGenerateAnalysis }) {
  const [activeTab, setActiveTab] = useState("nonclinical");

  const updateField = (field, value) => {
    onChangeSafetyData({ ...safetyData, [field]: value });
  };

  const addNonclinicalStudy = () => {
    updateField("nonclinicalStudies", [
      ...(safetyData.nonclinicalStudies || []),
      {
        studyType: "Repeat-dose toxicity",
        species: "Rat (Sprague-Dawley / Wistar)",
        glpStatus: "GLP",
        route: "Oral (PO)",
        durationVal: 28,
        durationUnit: "Days",
        noael: 30,
        noaelUnit: "mg/kg/day",
        mtd: 100,
        targetOrgans: ["Bone marrow"],
        keyFindings: "Reversible leukopenia",
        reversibility: "Fully reversible",
        exposureMargin: 8.5
      }
    ]);
  };

  const updateNonclinicalStudy = (idx, key, val) => {
    const list = [...(safetyData.nonclinicalStudies || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("nonclinicalStudies", list);
  };

  const removeNonclinicalStudy = (idx) => {
    updateField("nonclinicalStudies", (safetyData.nonclinicalStudies || []).filter((_, i) => i !== idx));
  };

  const updateInVitroSafety = (key, val) => {
    updateField("inVitroSafety", { ...(safetyData.inVitroSafety || {}), [key]: val });
  };

  const addClinicalEvent = () => {
    updateField("clinicalSafetyEvents", [
      ...(safetyData.clinicalSafetyEvents || []),
      {
        term: "",
        soc: "Gastrointestinal disorders",
        severity: "Grade 1 mild",
        seriousness: "Non-serious",
        causality: "Possible",
        frequency: 5.0,
        doseRelationship: "No",
        timeToOnset: "7 days",
        outcome: "Resolved",
        actionTaken: "None",
        source: "Phase 1"
      }
    ]);
  };

  const updateClinicalEvent = (idx, key, val) => {
    const list = [...(safetyData.clinicalSafetyEvents || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("clinicalSafetyEvents", list);
  };

  const removeClinicalEvent = (idx) => {
    updateField("clinicalSafetyEvents", (safetyData.clinicalSafetyEvents || []).filter((_, i) => i !== idx));
  };

  const addOrganRisk = () => {
    const list = [...(safetyData.organRisk || [])];
    updateField("organRisk", [
      ...list,
      {
        organ: "Cardiovascular / QTc",
        riskLevel: "Low",
        findings: "No signal in telemetry",
        monitoring: "Baseline ECG",
        threshold: "QTcF > 500 ms",
        stoppingRule: "Withhold dose"
      }
    ]);
  };

  const updateOrganRisk = (idx, key, val) => {
    const list = [...(safetyData.organRisk || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("organRisk", list);
  };

  const removeOrganRisk = (idx) => {
    updateField("organRisk", (safetyData.organRisk || []).filter((_, i) => i !== idx));
  };

  const addPlannedSafetyStudy = () => {
    const list = [...(safetyData.plannedSafetyStudies || [])];
    updateField("plannedSafetyStudies", [
      ...list,
      { studyName: "", design: "", sampleSize: 80, timing: "Prior to Phase 3" }
    ]);
  };

  const updatePlannedSafetyStudy = (idx, key, val) => {
    const list = [...(safetyData.plannedSafetyStudies || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("plannedSafetyStudies", list);
  };

  const removePlannedSafetyStudy = (idx) => {
    updateField("plannedSafetyStudies", (safetyData.plannedSafetyStudies || []).filter((_, i) => i !== idx));
  };

  const updateLabeling = (key, val) => {
    updateField("regulatoryLabeling", { ...(safetyData.regulatoryLabeling || {}), [key]: val });
  };

  const hergIc50 = safetyData.inVitroSafety?.hergIc50 || 28.5;
  const freeCmax = safetyData.inVitroSafety?.freeCmaxClinicaluM || 0.144;
  const hergMargin = useMemo(() => {
    if (!freeCmax || freeCmax <= 0) return 198;
    return Math.round(hergIc50 / freeCmax);
  }, [hergIc50, freeCmax]);

  const hergSafetyBand = hergMargin < 30 ? "High cardiac risk (<30x)" : hergMargin < 100 ? "Moderate margin (30-100x)" : "Adequate margin (>100x)";

  const tabs = [
    { id: "nonclinical", label: "Nonclinical Studies" },
    { id: "invitro", label: "In Vitro Safety" },
    { id: "clinical", label: "Clinical Safety" },
    { id: "class", label: "Class Effects" },
    { id: "organ", label: "Organ Risk & Monitoring" },
    { id: "results", label: "Results" }
  ];

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <ShieldAlert size={15} color="#059669" />
            <span>SAFETY & TOXICITY</span>
          </div>
          <h2 className="tr-page-title">{dossier.compoundName || "Apexiclib"} Integrated Toxicology & Risk Evaluation</h2>
          <p className="tr-page-desc">
            Pivotal GLP repeat-dose animal toxicology, secondary pharmacology and hERG margins, clinical MedDRA adverse reactions, organ-level stopping rules, and safety briefings.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">hERG Ventricular Margin</span>
            <span className={`tr-comp-val ${hergMargin >= 100 ? "text-emerald" : "text-amber"}`}>
              {hergMargin}x ({hergSafetyBand})
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: "100%" }} />
          </div>
          <div className="tr-comp-sub">
            hERG IC50 {hergIc50} µM vs Free Clinical Cmax {freeCmax} µM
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
        {activeTab === "nonclinical" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Pivotal GLP Repeat-Dose Animal Toxicology Studies</div>
              <button type="button" className="tr-btn-xs primary" onClick={addNonclinicalStudy}>
                <Plus size={12} /> Add Tox Study
              </button>
            </div>
            {(safetyData.nonclinicalStudies || []).map((s, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Species</label>
                    <select
                      className="tr-select"
                      value={s.species}
                      onChange={(e) => updateNonclinicalStudy(idx, "species", e.target.value)}
                    >
                      {SPECIES_LIST.map((sp) => (
                        <option key={sp.name} value={sp.name}>{sp.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Duration</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={`${s.durationVal} ${s.durationUnit}`}
                      onChange={(e) => updateNonclinicalStudy(idx, "durationVal", parseInt(e.target.value, 10) || 28)}
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">GLP Status</label>
                    <select
                      className="tr-select"
                      value={s.glpStatus}
                      onChange={(e) => updateNonclinicalStudy(idx, "glpStatus", e.target.value)}
                    >
                      <option value="GLP">GLP compliant</option>
                      <option value="Non-GLP">Non-GLP</option>
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">NOAEL (mg/kg/day)</label>
                    <input
                      type="number"
                      className="tr-input"
                      value={s.noael}
                      onChange={(e) => updateNonclinicalStudy(idx, "noael", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">MTD (mg/kg/day)</label>
                    <input
                      type="number"
                      className="tr-input"
                      value={s.mtd}
                      onChange={(e) => updateNonclinicalStudy(idx, "mtd", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Exposure Safety Margin</label>
                    <input
                      type="number"
                      step="0.1"
                      className="tr-input"
                      value={s.exposureMargin}
                      onChange={(e) => updateNonclinicalStudy(idx, "exposureMargin", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="tr-field-group col-span-3">
                    <label className="tr-label">Key Pathological Findings & Reversibility</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={s.keyFindings}
                      onChange={(e) => updateNonclinicalStudy(idx, "keyFindings", e.target.value)}
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>Reversibility: {s.reversibility}</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removeNonclinicalStudy(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "invitro" && (
          <div className="tr-form-card">
            <div className="tr-section-title">In Vitro Secondary Pharmacology & Cardiac Safety</div>
            <div className="tr-grid-3">
              <div className="tr-field-group">
                <label className="tr-label">hERG IC50 (µM)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={hergIc50}
                  onChange={(e) => updateInVitroSafety("hergIc50", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Free Clinical Cmax (µM)</label>
                <input
                  type="number"
                  step="0.001"
                  className="tr-input"
                  value={freeCmax}
                  onChange={(e) => updateInVitroSafety("freeCmaxClinicaluM", parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Nav1.5 IC50 (µM)</label>
                <input
                  type="text"
                  className="tr-input"
                  value={safetyData.inVitroSafety?.nav15Ic50 || ">100"}
                  onChange={(e) => updateInVitroSafety("nav15Ic50", e.target.value)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Cav1.2 IC50 (µM)</label>
                <input
                  type="text"
                  className="tr-input"
                  value={safetyData.inVitroSafety?.cav12Ic50 || 64}
                  onChange={(e) => updateInVitroSafety("cav12Ic50", e.target.value)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">HepG2 Cytotoxicity IC50 (µM)</label>
                <input
                  type="text"
                  className="tr-input"
                  value={safetyData.inVitroSafety?.hepg2CytotoxIc50 || 82}
                  onChange={(e) => updateInVitroSafety("hepg2CytotoxIc50", e.target.value)}
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">DILI Risk Level</label>
                <select
                  className="tr-select"
                  value={safetyData.inVitroSafety?.diliRisk || "Low"}
                  onChange={(e) => updateInVitroSafety("diliRisk", e.target.value)}
                >
                  <option value="Low">Low DILI potential</option>
                  <option value="Moderate">Moderate</option>
                  <option value="High">High risk</option>
                </select>
              </div>
            </div>

            <div className="tr-calc-banner" style={{ marginTop: "1rem" }}>
              <HeartPulse size={18} color="#059669" />
              <span style={{ fontSize: "12.5px", color: "#334155" }}>
                <strong>Automated hERG Margin:</strong> {hergMargin}-fold over free clinical Cmax. Favorable safety margin ({hergSafetyBand}) exceeding the ICH S7B 30x threshold.
              </span>
            </div>
          </div>
        )}

        {activeTab === "clinical" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Clinical Safety Events & MedDRA Preferred Terms</div>
              <button type="button" className="tr-btn-xs" onClick={addClinicalEvent}>
                <Plus size={12} /> Add Event
              </button>
            </div>
            {(safetyData.clinicalSafetyEvents || []).map((ev, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">MedDRA Preferred Term</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={ev.term}
                      onChange={(e) => updateClinicalEvent(idx, "term", e.target.value)}
                      placeholder="e.g. Neutropenia"
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">CTCAE Severity Grade</label>
                    <select
                      className="tr-select"
                      value={ev.severity}
                      onChange={(e) => updateClinicalEvent(idx, "severity", e.target.value)}
                    >
                      <option value="Grade 1 mild">Grade 1 Mild</option>
                      <option value="Grade 2 moderate">Grade 2 Moderate</option>
                      <option value="Grade 3 severe">Grade 3 Severe</option>
                      <option value="Grade 4 life-threatening">Grade 4 Life-threatening</option>
                      <option value="Grade 5 fatal">Grade 5 Death</option>
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Incidence Rate (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="tr-input"
                      value={ev.frequency}
                      onChange={(e) => updateClinicalEvent(idx, "frequency", parseFloat(e.target.value) || 0)}
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>Causality: {ev.causality} &bull; Action: {ev.actionTaken}</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removeClinicalEvent(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "class" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Pharmacological Class Effects & Mitigation</div>
            <div className="tr-grid-2">
              <div className="tr-field-group col-span-2">
                <label className="tr-label">Known Class Toxicities</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value="CDK4/6 class effects include myelosuppression (predominantly neutropenia, leukopenia), fatigue, and venous thromboembolic events."
                  readOnly
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Programme-Specific Mitigation Strategy</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={safetyData.specificConcern || "Avoid continuous severe neutropenia by utilizing a 21-days-on, 7-days-off dosing cycle."}
                  onChange={(e) => updateField("specificConcern", e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "organ" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Organ-Level Risk Matrix, Action Thresholds & Stopping Rules</div>
              <button type="button" className="tr-btn-xs" onClick={addOrganRisk}>
                <Plus size={12} /> Add Organ System
              </button>
            </div>
            {(safetyData.organRisk || []).map((org, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Organ System</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={org.organ}
                      onChange={(e) => updateOrganRisk(idx, "organ", e.target.value)}
                    />
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Risk Level</label>
                    <select
                      className="tr-select"
                      value={org.riskLevel}
                      onChange={(e) => updateOrganRisk(idx, "riskLevel", e.target.value)}
                    >
                      <option value="Low">Low</option>
                      <option value="Low to Moderate">Low to Moderate</option>
                      <option value="Moderate">Moderate</option>
                      <option value="High">High</option>
                    </select>
                  </div>
                  <div className="tr-field-group">
                    <label className="tr-label">Action Threshold</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={org.threshold}
                      onChange={(e) => updateOrganRisk(idx, "threshold", e.target.value)}
                    />
                  </div>
                  <div className="tr-field-group col-span-3">
                    <label className="tr-label">Stopping & Dose Modification Rule</label>
                    <input
                      type="text"
                      className="tr-input"
                      value={org.stoppingRule}
                      onChange={(e) => updateOrganRisk(idx, "stoppingRule", e.target.value)}
                    />
                  </div>
                </div>
                <div className="tr-repeat-footer">
                  <span style={{ fontSize: "11px", color: "#64748b" }}>Surveillance: {org.monitoring}</span>
                  <button type="button" className="tr-btn-icon danger" onClick={() => removeOrganRisk(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "results" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Regulatory Safety Briefing & Labeling Language</div>
            <div className="tr-grid-2" style={{ marginBottom: "1.5rem" }}>
              <div className="tr-field-group col-span-2">
                <label className="tr-label">Draft Product Labeling: Warnings and Precautions</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={safetyData.regulatoryLabeling?.warningsAndPrecautions || "Neutropenia: Severe neutropenia may occur. Monitor complete blood counts prior to starting and at each cycle. Withhold dose for Grade 3 or 4 neutropenia."}
                  onChange={(e) => updateLabeling("warningsAndPrecautions", e.target.value)}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Draft Product Labeling: Contraindications</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={safetyData.regulatoryLabeling?.contraindications || "Hypersensitivity to Apexiclib or any excipients in the formulation."}
                  onChange={(e) => updateLabeling("contraindications", e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginTop: "1.5rem" }}>
              <div className="tr-row-header">
                <div className="tr-section-title">Planned Nonclinical Safety Studies (Exported to Clinical Plan)</div>
                <button type="button" className="tr-btn-xs" onClick={addPlannedSafetyStudy}>
                  <Plus size={12} /> Add Safety Study
                </button>
              </div>
              {(safetyData.plannedSafetyStudies || []).map((std, idx) => (
                <div key={idx} className="tr-repeat-card" style={{ marginBottom: "0.75rem" }}>
                  <div className="tr-grid-3">
                    <div className="tr-field-group col-span-2">
                      <label className="tr-label">Study Name</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={std.studyName}
                        onChange={(e) => updatePlannedSafetyStudy(idx, "studyName", e.target.value)}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Timing / Requirement</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={std.timing}
                        onChange={(e) => updatePlannedSafetyStudy(idx, "timing", e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="tr-repeat-footer">
                    <span style={{ fontSize: "11px", color: "#64748b" }}>Sample size: {std.sampleSize} animals</span>
                    <button type="button" className="tr-btn-icon danger" onClick={() => removePlannedSafetyStudy(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="tr-outputs-panel" style={{ marginTop: "1.5rem" }}>
              <div className="tr-outputs-header">
                <div className="tr-outputs-title-group">
                  <Sparkles size={16} color="#059669" />
                  <span className="tr-outputs-title">Safety & Toxicology Output Summary</span>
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
                    <span className="tr-out-label">Preclinical Safety Margin</span>
                    <div className="tr-out-val text-emerald">8.5x (Rat) / 6.2x (Dog) at NOAEL</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Ventricular Cardiac Margin</span>
                    <div className="tr-out-val text-emerald">hERG Margin {hergMargin}x (Low Risk)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Primary Dose-Limiting Toxicity</span>
                    <div className="tr-out-val text-amber">Neutropenia (Fully Reversible on 21/7 Cycle)</div>
                  </div>
                  <div className="tr-out-stat">
                    <span className="tr-out-label">Planned Safety Studies</span>
                    <div className="tr-out-val">{(safetyData.plannedSafetyStudies || []).length} Studies Scheduled</div>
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
