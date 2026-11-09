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
  const updateField = (field, value) => {
    onChangePkpdData({ ...pkpdData, [field]: value });
  };

  const addSpecialPop = () => {
    updateField("specialPopulations", [
      ...(pkpdData.specialPopulations || []),
      {
        population: "Renal impairment",
        degree: "Moderate",
        studyNeed: "Modelling is enough",
        approach: "Population PK covariate analysis",
        rationale: "Negligible renal clearance."
      }
    ]);
  };

  const updateSpecialPop = (idx, key, val) => {
    const list = [...(pkpdData.specialPopulations || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("specialPopulations", list);
  };

  const removeSpecialPop = (idx) => {
    updateField("specialPopulations", (pkpdData.specialPopulations || []).filter((_, i) => i !== idx));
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

  const selectedDose = pkpdData.fihDose?.selectedStartingDoseMg || 25;
  const isDoseAboveMrsd = fihCalc && selectedDose > fihCalc.finalStartingDoseMg;

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Activity size={15} color="#059669" />
            <span>PAGE 6: PHARMACOKINETICS & PHARMACODYNAMICS (04)</span>
          </div>
          <h2 className="tr-page-title">Nonclinical PK/PD, E-R Modelling & FIH Starting Dose</h2>
          <p className="tr-page-desc">
            Translate animal exposure profiles, special population clearance impacts, and target engagement into human equivalent doses (HED) and maximum recommended starting doses (MRSD).
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Calculated FIH Starting Dose</span>
            <span className={`tr-comp-val ${isDoseAboveMrsd ? "text-amber" : "text-emerald"}`}>
              {fihCalc?.finalStartingDoseMg || 29.2} mg
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className={`tr-comp-bar-fill ${isDoseAboveMrsd ? "warn" : "full"}`} style={{ width: "90%" }} />
          </div>
          <div className="tr-comp-sub">
            {isDoseAboveMrsd
              ? "Warning: Selected dose exceeds conservative MRSD / MABEL threshold!"
              : "HED / 10x safety factor compliant with FDA FIH Guidance"}
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-section-title">Block 4.1 & 4.2: Study Context, Dose Levels & Formulation</div>
          <div className="tr-grid-3">
            <div className="tr-field-group">
              <label className="tr-label required">Study Type *</label>
              <select
                className="tr-select"
                value={pkpdData.studyContext?.studyType || "Single-dose PK"}
                onChange={(e) =>
                  updateField("studyContext", {
                    ...pkpdData.studyContext,
                    studyType: e.target.value
                  })
                }
              >
                {[
                  "Single-dose PK",
                  "Multiple-dose PK",
                  "Dose proportionality",
                  "Food effect",
                  "Bioavailability or bioequivalence",
                  "Mass balance",
                  "Drug–drug interaction",
                  "Special population",
                  "Concentration–QTc",
                  "Population PK"
                ].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label required">Animal Species *</label>
              <select
                className="tr-select font-bold"
                value={pkpdData.studyContext?.species || "Rat (Sprague-Dawley / Wistar)"}
                onChange={(e) =>
                  updateField("studyContext", {
                    ...pkpdData.studyContext,
                    species: e.target.value
                  })
                }
              >
                {SPECIES_LIST.map((sp) => (
                  <option key={sp.name} value={sp.name}>{sp.name} (Km = {sp.km})</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Biological Matrix</label>
              <select
                className="tr-select"
                value={pkpdData.studyContext?.matrix || "Plasma"}
                onChange={(e) =>
                  updateField("studyContext", {
                    ...pkpdData.studyContext,
                    matrix: e.target.value
                  })
                }
              >
                {["Plasma", "Serum", "Whole blood", "Urine", "Faeces", "Bile", "Tissue", "CSF"].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Administered Dose (mg/kg)</label>
              <input
                type="number"
                step="0.1"
                className="tr-input font-bold"
                value={pkpdData.doseRegimen?.dose || 10}
                onChange={(e) =>
                  updateField("doseRegimen", {
                    ...pkpdData.doseRegimen,
                    dose: Number(e.target.value)
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Route of Administration</label>
              <select
                className="tr-select"
                value={pkpdData.doseRegimen?.route || "Oral (PO)"}
                onChange={(e) =>
                  updateField("doseRegimen", {
                    ...pkpdData.doseRegimen,
                    route: e.target.value
                  })
                }
              >
                {ROUTES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Fed State</label>
              <select
                className="tr-select"
                value={pkpdData.doseRegimen?.fedState || "Fasted"}
                onChange={(e) =>
                  updateField("doseRegimen", {
                    ...pkpdData.doseRegimen,
                    fedState: e.target.value
                  })
                }
              >
                <option value="Fasted">Fasted</option>
                <option value="Fed (high-fat meal)">Fed (high-fat meal)</option>
                <option value="Fed (low-fat meal)">Fed (low-fat meal)</option>
                <option value="Not controlled">Not controlled</option>
              </select>
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 4.3: Observed In Vivo PK Parameters</div>
          <div className="tr-grid-4">
            <div className="tr-field-group">
              <label className="tr-label">Cmax (ng/mL)</label>
              <input
                type="number"
                className="tr-input font-bold"
                value={pkpdData.pkParameters?.[0]?.cmax || 485}
                onChange={(e) => {
                  const list = [...(pkpdData.pkParameters || [{}])];
                  list[0] = { ...list[0], cmax: Number(e.target.value) };
                  updateField("pkParameters", list);
                }}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Tmax (hours)</label>
              <input
                type="number"
                step="0.1"
                className="tr-input"
                value={pkpdData.pkParameters?.[0]?.tmax || 2.5}
                onChange={(e) => {
                  const list = [...(pkpdData.pkParameters || [{}])];
                  list[0] = { ...list[0], tmax: Number(e.target.value) };
                  updateField("pkParameters", list);
                }}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">AUC0–t (h·ng/mL)</label>
              <input
                type="number"
                className="tr-input font-bold"
                value={pkpdData.pkParameters?.[0]?.auc0t || 4620}
                onChange={(e) => {
                  const list = [...(pkpdData.pkParameters || [{}])];
                  list[0] = { ...list[0], auc0t: Number(e.target.value) };
                  updateField("pkParameters", list);
                }}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Terminal Half-Life (t½ hours)</label>
              <input
                type="number"
                step="0.1"
                className="tr-input"
                value={pkpdData.pkParameters?.[0]?.halfLife || 8.4}
                onChange={(e) => {
                  const list = [...(pkpdData.pkParameters || [{}])];
                  list[0] = { ...list[0], halfLife: Number(e.target.value) };
                  updateField("pkParameters", list);
                }}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Total Clearance (L/h/kg)</label>
              <input
                type="number"
                step="0.01"
                className="tr-input"
                value={pkpdData.pkParameters?.[0]?.clearance || 2.06}
                onChange={(e) => {
                  const list = [...(pkpdData.pkParameters || [{}])];
                  list[0] = { ...list[0], clearance: Number(e.target.value) };
                  updateField("pkParameters", list);
                }}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Volume of Distribution (Vz L/kg)</label>
              <input
                type="number"
                step="0.1"
                className="tr-input"
                value={pkpdData.pkParameters?.[0]?.volume || 24.8}
                onChange={(e) => {
                  const list = [...(pkpdData.pkParameters || [{}])];
                  list[0] = { ...list[0], volume: Number(e.target.value) };
                  updateField("pkParameters", list);
                }}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Oral Bioavailability (F %)</label>
              <input
                type="number"
                step="0.1"
                className="tr-input font-bold"
                value={pkpdData.pkParameters?.[0]?.bioavailability || 68.5}
                onChange={(e) => {
                  const list = [...(pkpdData.pkParameters || [{}])];
                  list[0] = { ...list[0], bioavailability: Number(e.target.value) };
                  updateField("pkParameters", list);
                }}
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Inter-Subject CV %</label>
              <input
                type="number"
                step="0.1"
                className="tr-input"
                value={pkpdData.pkParameters?.[0]?.cvPercent || 22.4}
                onChange={(e) => {
                  const list = [...(pkpdData.pkParameters || [{}])];
                  list[0] = { ...list[0], cvPercent: Number(e.target.value) };
                  updateField("pkParameters", list);
                }}
              />
            </div>
          </div>

          <div className="tr-calc-banner" style={{ marginTop: "1rem" }}>
            <div className="tr-calc-title">
              <Clock size={18} color="#059669" />
              <span>Steady-State Kinetic Projections (Human t½ = {dossier.terminalHalfLifeHours || 26.5} h)</span>
            </div>
            <div style={{ display: "flex", gap: "20px", marginTop: "6px", fontSize: "0.85rem" }}>
              <span>Projected Accumulation Ratio (QD): <strong>{accumRatio || 2.15}</strong></span>
              <span>Time to Steady State (4 to 5 half-lives): <strong>~{Math.round((dossier.terminalHalfLifeHours || 26.5) * 4.5)} hours (4–5 days)</strong></span>
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Block 4.4: Special Populations Clearance Evaluation</div>
            <button type="button" className="tr-btn-xs" onClick={addSpecialPop}>
              <Plus size={12} /> Add Special Population
            </button>
          </div>

          {(pkpdData.specialPopulations || []).map((sp, idx) => (
            <div key={idx} className="tr-repeat-row-multi">
              <select
                className="tr-select"
                value={sp.population}
                onChange={(e) => updateSpecialPop(idx, "population", e.target.value)}
              >
                {[
                  "Renal impairment",
                  "Hepatic impairment",
                  "Paediatric",
                  "Geriatric",
                  "Pregnancy",
                  "Lactation",
                  "Obesity",
                  "Ancestry or ethnic group",
                  "Sex",
                  "Genotype subgroup"
                ].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>

              <input
                type="text"
                className="tr-input"
                placeholder="Degree (e.g. Child-Pugh B / Moderate)"
                value={sp.degree}
                onChange={(e) => updateSpecialPop(idx, "degree", e.target.value)}
              />

              <select
                className="tr-select"
                value={sp.studyNeed}
                onChange={(e) => updateSpecialPop(idx, "studyNeed", e.target.value)}
              >
                <option value="Dedicated study required">Dedicated study required</option>
                <option value="Study recommended">Study recommended</option>
                <option value="Modelling is enough">Modelling is enough</option>
                <option value="Not needed">Not needed</option>
              </select>

              <select
                className="tr-select"
                value={sp.approach}
                onChange={(e) => updateSpecialPop(idx, "approach", e.target.value)}
              >
                <option value="Dedicated clinical study">Dedicated clinical study</option>
                <option value="Population PK covariate analysis">PopPK covariate analysis</option>
                <option value="PBPK extrapolation">PBPK extrapolation</option>
                <option value="Label statement only">Label statement only</option>
              </select>

              <input
                type="text"
                className="tr-input"
                placeholder="Rationale..."
                value={sp.rationale}
                onChange={(e) => updateSpecialPop(idx, "rationale", e.target.value)}
              />

              <button type="button" className="tr-del-btn" onClick={() => removeSpecialPop(idx)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Block 4.8: First-in-Human (FIH) Starting Dose Calculation</div>
          <div className="tr-grid-3">
            <div className="tr-field-group">
              <label className="tr-label required">Toxicology Species *</label>
              <select
                className="tr-select font-bold"
                value={pkpdData.fihDose?.species || "Rat (Sprague-Dawley / Wistar)"}
                onChange={(e) =>
                  updateField("fihDose", {
                    ...pkpdData.fihDose,
                    species: e.target.value
                  })
                }
              >
                {SPECIES_LIST.filter((s) => s.name !== "Human").map((s) => (
                  <option key={s.name} value={s.name}>{s.name} (Km = {s.km})</option>
                ))}
              </select>
            </div>

            <div className="tr-field-group">
              <label className="tr-label required">Animal NOAEL (mg/kg) *</label>
              <input
                type="number"
                step="1"
                className="tr-input font-bold"
                value={pkpdData.fihDose?.noaelMgKg || 30}
                onChange={(e) =>
                  updateField("fihDose", {
                    ...pkpdData.fihDose,
                    noaelMgKg: Number(e.target.value)
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Safety Factor (Default = 10)</label>
              <input
                type="number"
                step="1"
                className="tr-input"
                value={pkpdData.fihDose?.safetyFactor || 10}
                onChange={(e) =>
                  updateField("fihDose", {
                    ...pkpdData.fihDose,
                    safetyFactor: Number(e.target.value)
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">MABEL (mg/kg, for high-risk mechanisms)</label>
              <input
                type="number"
                step="0.01"
                className="tr-input"
                value={pkpdData.fihDose?.mabelMgKg || 0.1}
                onChange={(e) =>
                  updateField("fihDose", {
                    ...pkpdData.fihDose,
                    mabelMgKg: Number(e.target.value)
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label required">Selected Starting Dose (mg) *</label>
              <input
                type="number"
                className={`tr-input font-bold ${isDoseAboveMrsd ? "border-amber" : ""}`}
                value={pkpdData.fihDose?.selectedStartingDoseMg || 25}
                onChange={(e) =>
                  updateField("fihDose", {
                    ...pkpdData.fihDose,
                    selectedStartingDoseMg: Number(e.target.value)
                  })
                }
              />
            </div>

            <div className="tr-field-group">
              <label className="tr-label">Dose-Escalation Plan</label>
              <select
                className="tr-select"
                value={pkpdData.fihDose?.escalationPlan || "Modified Fibonacci"}
                onChange={(e) =>
                  updateField("fihDose", {
                    ...pkpdData.fihDose,
                    escalationPlan: e.target.value
                  })
                }
              >
                <option value="Modified Fibonacci">Modified Fibonacci (100%, 67%, 50%, 33%)</option>
                <option value="Doubling then smaller steps">Doubling then smaller steps</option>
                <option value="Model-based (BOIN or CRM)">Model-based (BOIN or CRM)</option>
                <option value="Exposure-capped">Exposure-capped</option>
              </select>
            </div>
          </div>

          <div className="tr-calc-banner" style={{ marginTop: "1rem" }}>
            <div className="tr-calc-title">
              <Scale size={18} color="#059669" />
              <span>Dose Allometry & Safety Margins (Human 60 kg Standard)</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "10px", marginTop: "8px", fontSize: "0.86rem" }}>
              <div>Human Equivalent Dose (HED): <strong>{fihCalc?.hedMgKg} mg/kg</strong> (~{Math.round((fihCalc?.hedMgKg || 0) * 60)} mg total)</div>
              <div>Maximum Recommended Starting Dose (MRSD): <strong>{fihCalc?.mrsdMgKg} mg/kg</strong> ({fihCalc?.recommendedTotalMg} mg)</div>
              <div>MABEL Total Dose: <strong>{fihCalc?.mabelTotalMg || "—"} mg</strong></div>
              <div>Safe Starting Upper Bound: <strong className="text-emerald">{fihCalc?.finalStartingDoseMg} mg</strong></div>
            </div>
          </div>

          {isDoseAboveMrsd && (
            <div className="tr-warning-box" style={{ marginTop: "0.8rem" }}>
              <AlertTriangle size={18} color="#b45309" />
              <div>
                <strong>Warning:</strong> Selected dose ({selectedDose} mg) is higher than the conservative MRSD limit ({fihCalc?.finalStartingDoseMg} mg). Please adjust dose or provide clinical justification in the protocol notes.
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>PK/PD & FIH Dose Outputs</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Recommended Starting Dose</div>
            <div className="tr-out-val text-emerald">{fihCalc?.finalStartingDoseMg || 25} mg PO QD</div>
            <div className="tr-out-sub">Allometric conversion from rat NOAEL (30 mg/kg)</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Human Accumulation Ratio</div>
            <div className="tr-out-val">{accumRatio || 2.15}-fold</div>
            <div className="tr-out-sub">t½ = {dossier.terminalHalfLifeHours || 26.5} h; steady state reached by Day 5</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Special Population Mandate</div>
            <div className="tr-out-val">Child-Pugh B Clinical Study</div>
            <div className="tr-out-sub">Hepatic clearance represents primary elimination organ</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Dose Escalation Scheme</div>
            <div className="tr-out-val">Modified Fibonacci</div>
            <div className="tr-out-sub">25 mg &rarr; 50 mg &rarr; 85 mg &rarr; 125 mg (Projected RP2D)</div>
          </div>
        </div>
      </div>
    </div>
  );
}
