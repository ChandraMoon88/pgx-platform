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
        timeToOnset: "1 day",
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

  const addMonitoring = () => {
    updateField("monitoringPlan", [
      ...(safetyData.monitoringPlan || []),
      {
        parameter: "ALT, AST, ALP, Total bilirubin",
        schedule: "Monthly",
        actionThreshold: "ALT > 3x ULN",
        action: "Hold dose"
      }
    ]);
  };

  const updateMonitoring = (idx, key, val) => {
    const list = [...(safetyData.monitoringPlan || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("monitoringPlan", list);
  };

  const removeMonitoring = (idx) => {
    updateField("monitoringPlan", (safetyData.monitoringPlan || []).filter((_, i) => i !== idx));
  };

  const hergIc50 = safetyData.inVitroSafety?.hergIc50 || 28.5;
  const freeCmax = safetyData.inVitroSafety?.freeCmaxClinicaluM || 0.144;
  const hergMargin = Number((hergIc50 / (freeCmax || 0.1)).toFixed(1));
  const hergBand = hergMargin > 30 ? "Above 30× (Low Risk)" : hergMargin >= 10 ? "10 to 30× (Moderate Risk)" : "Below 10× (High Risk)";

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <ShieldAlert size={15} color="#059669" />
            <span>PAGE 7: SAFETY & TOXICOLOGY (05)</span>
          </div>
          <h2 className="tr-page-title">Nonclinical GLP Safety, Organ Risk & Clinical Monitoring</h2>
          <p className="tr-page-desc">
            Synthesize repeat-dose animal toxicology, in vitro cardiac/hepatic safety assays, exposure margins, MedDRA adverse event surveillance, and stopping criteria.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Cardiac hERG Margin</span>
            <span className={`tr-comp-val ${hergMargin >= 30 ? "text-emerald" : hergMargin >= 10 ? "text-amber" : "text-rose"}`}>
              {hergMargin}× ({hergBand})
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div
              className={`tr-comp-bar-fill ${hergMargin >= 30 ? "full" : "warn"}`}
              style={{ width: `${Math.min(100, (hergMargin / 40) * 100)}%` }}
            />
          </div>
          <div className="tr-comp-sub">
            Free Cmax: {freeCmax} µM vs hERG IC50: {hergIc50} µM
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 5.1: Nonclinical Safety Battery (GLP Animal Studies)</div>
            <button type="button" className="tr-btn-xs primary" onClick={addNonclinicalStudy}>
              <Plus size={12} /> Add Toxicology Study
            </button>
          </div>

          {(safetyData.nonclinicalStudies || []).map((study, idx) => (
            <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
              <div className="tr-grid-4">
                <div className="tr-field-group">
                  <label className="tr-label">Study Type</label>
                  <select
                    className="tr-select"
                    value={study.studyType}
                    onChange={(e) => updateNonclinicalStudy(idx, "studyType", e.target.value)}
                  >
                    {[
                      "Repeat-dose toxicity",
                      "Safety pharmacology core battery (CNS, cardiovascular, respiratory)",
                      "Single-dose toxicity",
                      "Chronic toxicity",
                      "Bacterial mutation (Ames)",
                      "In vitro micronucleus or chromosome aberration",
                      "In vivo micronucleus",
                      "Carcinogenicity",
                      "Fertility",
                      "Embryo-fetal development",
                      "Pre- and postnatal development",
                      "Juvenile animal",
                      "Local tolerance",
                      "Phototoxicity",
                      "Immunotoxicity"
                    ].map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Species & GLP</label>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <select
                      className="tr-select"
                      value={study.species}
                      onChange={(e) => updateNonclinicalStudy(idx, "species", e.target.value)}
                    >
                      {SPECIES_LIST.map((sp) => (
                        <option key={sp.name} value={sp.name}>{sp.name}</option>
                      ))}
                    </select>
                    <select
                      className="tr-select"
                      style={{ width: "95px" }}
                      value={study.glpStatus}
                      onChange={(e) => updateNonclinicalStudy(idx, "glpStatus", e.target.value)}
                    >
                      <option value="GLP">GLP</option>
                      <option value="Non-GLP">Non-GLP</option>
                    </select>
                  </div>
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">NOAEL & Unit</label>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <input
                      type="number"
                      step="1"
                      className="tr-input font-bold"
                      value={study.noael}
                      onChange={(e) => updateNonclinicalStudy(idx, "noael", Number(e.target.value))}
                    />
                    <input
                      type="text"
                      className="tr-input"
                      style={{ width: "110px" }}
                      value={study.noaelUnit || "mg/kg/day"}
                      onChange={(e) => updateNonclinicalStudy(idx, "noaelUnit", e.target.value)}
                    />
                  </div>
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Exposure Margin (vs Human)</label>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    <input
                      type="number"
                      step="0.1"
                      className="tr-input font-bold text-emerald"
                      value={study.exposureMargin}
                      onChange={(e) => updateNonclinicalStudy(idx, "exposureMargin", Number(e.target.value))}
                    />
                    <select
                      className="tr-select"
                      value={study.reversibility}
                      onChange={(e) => updateNonclinicalStudy(idx, "reversibility", e.target.value)}
                    >
                      <option value="Fully reversible">Fully reversible</option>
                      <option value="Partly reversible">Partly reversible</option>
                      <option value="Not reversible">Not reversible</option>
                      <option value="Not assessed">Not assessed</option>
                    </select>
                  </div>
                </div>
              </div>

              <div style={{ marginTop: "6px", display: "flex", gap: "8px", alignItems: "center" }}>
                <input
                  type="text"
                  className="tr-input"
                  placeholder="Key histological / haematological findings..."
                  value={study.keyFindings}
                  onChange={(e) => updateNonclinicalStudy(idx, "keyFindings", e.target.value)}
                />
                <button type="button" className="tr-del-btn" onClick={() => removeNonclinicalStudy(idx)}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 5.2: In Vitro Safety Panels, Cardiac Channels & DILI</div>
          <div className="tr-grid-3">
            <div className="tr-field-group">
              <label className="tr-label">hERG IC50 (µM)</label>
              <input
                type="number"
                step="0.1"
                className="tr-input font-bold"
                value={safetyData.inVitroSafety?.hergIc50 || ""}
                onChange={(e) =>
                  updateField("inVitroSafety", {
                    ...safetyData.inVitroSafety,
                    hergIc50: Number(e.target.value)
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">hERG Assay Method</label>
              <select
                className="tr-select"
                value={safetyData.inVitroSafety?.hergMethod || "Automated patch clamp"}
                onChange={(e) =>
                  updateField("inVitroSafety", {
                    ...safetyData.inVitroSafety,
                    hergMethod: e.target.value
                  })
                }
              >
                <option value="Manual patch clamp">Manual patch clamp</option>
                <option value="Automated patch clamp">Automated patch clamp</option>
                <option value="Binding assay">Binding assay</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Calculated Safety Margin</label>
              <input
                type="text"
                className="tr-input font-bold"
                readOnly
                value={`${hergMargin}× (${hergBand})`}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Nav1.5 IC50 (µM)</label>
              <input
                type="text"
                className="tr-input"
                value={safetyData.inVitroSafety?.nav15Ic50 || ">100"}
                onChange={(e) =>
                  updateField("inVitroSafety", {
                    ...safetyData.inVitroSafety,
                    nav15Ic50: e.target.value
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Cav1.2 IC50 (µM)</label>
              <input
                type="text"
                className="tr-input"
                value={safetyData.inVitroSafety?.cav12Ic50 || "64"}
                onChange={(e) =>
                  updateField("inVitroSafety", {
                    ...safetyData.inVitroSafety,
                    cav12Ic50: e.target.value
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">HepG2 Cytotoxicity IC50 (µM)</label>
              <input
                type="number"
                className="tr-input"
                value={safetyData.inVitroSafety?.hepg2CytotoxIc50 || 82}
                onChange={(e) =>
                  updateField("inVitroSafety", {
                    ...safetyData.inVitroSafety,
                    hepg2CytotoxIc50: Number(e.target.value)
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Genotoxicity Summary</label>
              <select
                className="tr-select font-bold"
                value={safetyData.inVitroSafety?.genotoxicitySummary || "Negative"}
                onChange={(e) =>
                  updateField("inVitroSafety", {
                    ...safetyData.inVitroSafety,
                    genotoxicitySummary: e.target.value
                  })
                }
              >
                <option value="Negative">Negative (Ames & Micronucleus clean)</option>
                <option value="Positive">Positive</option>
                <option value="Equivocal">Equivocal</option>
                <option value="Not tested">Not tested</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">DILI Risk Level</label>
              <select
                className="tr-select"
                value={safetyData.inVitroSafety?.diliRisk || "Low"}
                onChange={(e) =>
                  updateField("inVitroSafety", {
                    ...safetyData.inVitroSafety,
                    diliRisk: e.target.value
                  })
                }
              >
                <option value="Low">Low</option>
                <option value="Moderate">Moderate</option>
                <option value="High">High</option>
                <option value="Unknown">Unknown</option>
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Reactive Metabolite Adducts</label>
              <select
                className="tr-select"
                value={safetyData.inVitroSafety?.reactiveMetabolites || "None detected"}
                onChange={(e) =>
                  updateField("inVitroSafety", {
                    ...safetyData.inVitroSafety,
                    reactiveMetabolites: e.target.value
                  })
                }
              >
                <option value="None detected">None detected</option>
                <option value="Glutathione adducts found">Glutathione adducts found</option>
                <option value="Not tested">Not tested</option>
              </select>
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 5.3: Clinical Safety & MedDRA Adverse Reactions</div>
            <button type="button" className="tr-btn-xs" onClick={addClinicalEvent}>
              <Plus size={12} /> Add Adverse Event
            </button>
          </div>

          {(safetyData.clinicalSafetyEvents || []).map((ae, idx) => (
            <div key={idx} className="tr-repeat-card" style={{ marginBottom: "0.8rem" }}>
              <div className="tr-grid-4">
                <input
                  type="text"
                  className="tr-input font-bold"
                  placeholder="MedDRA Preferred Term (e.g. Neutropenia)"
                  value={ae.term}
                  onChange={(e) => updateClinicalEvent(idx, "term", e.target.value)}
                />
                <input
                  type="text"
                  className="tr-input"
                  placeholder="System Organ Class (SOC)"
                  value={ae.soc}
                  onChange={(e) => updateClinicalEvent(idx, "soc", e.target.value)}
                />
                <select
                  className="tr-select"
                  value={ae.severity}
                  onChange={(e) => updateClinicalEvent(idx, "severity", e.target.value)}
                >
                  <option value="Grade 1 mild">Grade 1 (Mild)</option>
                  <option value="Grade 2 moderate">Grade 2 (Moderate)</option>
                  <option value="Grade 3 severe">Grade 3 (Severe)</option>
                  <option value="Grade 4 life-threatening">Grade 4 (Life-threatening)</option>
                  <option value="Grade 5 death">Grade 5 (Death)</option>
                </select>
                <select
                  className="tr-select"
                  value={ae.causality}
                  onChange={(e) => updateClinicalEvent(idx, "causality", e.target.value)}
                >
                  <option value="Unrelated">Unrelated</option>
                  <option value="Unlikely">Unlikely</option>
                  <option value="Possible">Possible</option>
                  <option value="Probable">Probable</option>
                  <option value="Definite">Definite</option>
                </select>
              </div>

              <div style={{ marginTop: "6px", display: "flex", gap: "8px", alignItems: "center" }}>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  style={{ width: "120px" }}
                  placeholder="Freq %"
                  value={ae.frequency}
                  onChange={(e) => updateClinicalEvent(idx, "frequency", Number(e.target.value))}
                />
                <input
                  type="text"
                  className="tr-input"
                  placeholder="Action Taken (e.g. Dose interrupted)"
                  value={ae.actionTaken}
                  onChange={(e) => updateClinicalEvent(idx, "actionTaken", e.target.value)}
                />
                <button type="button" className="tr-del-btn" onClick={() => removeClinicalEvent(idx)}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 5.6: Clinical Safety Monitoring Plan & Stopping Rules</div>
            <button type="button" className="tr-btn-xs primary" onClick={addMonitoring}>
              <Plus size={12} /> Add Monitoring Rule
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Biomarker / Clinical Parameter</th>
                  <th>Schedule</th>
                  <th>Action Threshold (Stopping Rule)</th>
                  <th>Prescriber Action Mandate</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(safetyData.monitoringPlan || []).map((mon, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="text"
                        className="tr-input font-bold"
                        value={mon.parameter}
                        onChange={(e) => updateMonitoring(idx, "parameter", e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={mon.schedule}
                        onChange={(e) => updateMonitoring(idx, "schedule", e.target.value)}
                      >
                        {[
                          "Baseline only",
                          "Every visit",
                          "Weekly",
                          "Every 2 weeks",
                          "Monthly",
                          "Every 3 months",
                          "As clinically indicated"
                        ].map((sch) => (
                          <option key={sch} value={sch}>{sch}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        placeholder="e.g. ANC < 1000 / µL"
                        value={mon.actionThreshold}
                        onChange={(e) => updateMonitoring(idx, "actionThreshold", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        placeholder="e.g. Hold dose until Grade ≤ 2"
                        value={mon.action}
                        onChange={(e) => updateMonitoring(idx, "action", e.target.value)}
                      />
                    </td>
                    <td>
                      <button type="button" className="tr-del-btn" onClick={() => removeMonitoring(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>Safety, Toxicology & Monitoring Outputs</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Target Organ Toxicology</div>
            <div className="tr-out-val text-amber">Hematologic / Bone Marrow</div>
            <div className="tr-out-sub">Reversible neutropenia (Exposure margin 8.5x in rats)</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Cardiac Margin (hERG)</div>
            <div className="tr-out-val text-emerald">{hergMargin}× Margin</div>
            <div className="tr-out-sub">Clean across Nav1.5 and Cav1.2 secondary channels</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Genotoxicity & DILI Battery</div>
            <div className="tr-out-val text-emerald">Negative / Low DILI</div>
            <div className="tr-out-sub">No reactive glutathione adducts; Ames clean</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Stopping Rule Enforced</div>
            <div className="tr-out-val">ANC &lt; 1000 / µL</div>
            <div className="tr-out-sub">Automatic dose hold & intermittent 21/7 regimen</div>
          </div>
        </div>
      </div>
    </div>
  );
}
