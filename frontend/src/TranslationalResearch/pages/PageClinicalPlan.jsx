import React, { useState } from "react";
import {
  Calendar,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  ChevronRight,
  Clock,
  Layers,
  Activity,
  CheckCircle2
} from "lucide-react";

export default function PageClinicalPlan({ clinicalPlan, onChangeClinicalPlan, onGenerateAnalysis }) {
  const updateField = (field, value) => {
    onChangeClinicalPlan({ ...clinicalPlan, [field]: value });
  };

  const addPhase = () => {
    updateField("phases", [
      ...(clinicalPlan.phases || []),
      {
        phase: "Phase 1 / 2",
        design: "Open-label dose escalation",
        population: "Advanced patients",
        sampleSize: 30,
        primaryEndpoint: "Safety & MTD",
        milestone: "2027"
      }
    ]);
  };

  const updatePhase = (idx, key, val) => {
    const list = [...(clinicalPlan.phases || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("phases", list);
  };

  const removePhase = (idx) => {
    updateField("phases", (clinicalPlan.phases || []).filter((_, i) => i !== idx));
  };

  const addMilestone = () => {
    updateField("milestones", [
      ...(clinicalPlan.milestones || []),
      { name: "New Clinical Milestone", targetDate: new Date().toISOString().split("T")[0], status: "Planned" }
    ]);
  };

  const updateMilestone = (idx, key, val) => {
    const list = [...(clinicalPlan.milestones || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("milestones", list);
  };

  const removeMilestone = (idx) => {
    updateField("milestones", (clinicalPlan.milestones || []).filter((_, i) => i !== idx));
  };

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <Calendar size={15} color="#059669" />
            <span>PAGE 9: CLINICAL DEVELOPMENT PLAN (C)</span>
          </div>
          <h2 className="tr-page-title">Clinical Development Roadmap & Phase Gating</h2>
          <p className="tr-page-desc">
            Orchestrate clinical phase transitions from FIH single-ascending dose through registration-enabling trials, patient cohorts, and primary regulatory endpoints.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Planned Clinical Programme</span>
            <span className="tr-comp-val text-emerald">{(clinicalPlan.phases || []).length} Phases</span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: "100%" }} />
          </div>
          <div className="tr-comp-sub">
            Total projected clinical cohort: {(clinicalPlan.phases || []).reduce((acc, p) => acc + (Number(p.sampleSize) || 0), 0)} patients
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-field-group">
            <label className="tr-label required">Programme Strategic Name</label>
            <input
              type="text"
              className="tr-input font-bold"
              value={clinicalPlan.programmeName || ""}
              onChange={(e) => updateField("programmeName", e.target.value)}
              placeholder="e.g. Apexiclib Global Oncology Development"
            />
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Clinical Trial Phases & Cohort Architecture</div>
            <button type="button" className="tr-btn-xs primary" onClick={addPhase}>
              <Plus size={12} /> Add Clinical Phase
            </button>
          </div>

          {(clinicalPlan.phases || []).map((ph, idx) => (
            <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
              <div className="tr-grid-3">
                <div className="tr-field-group">
                  <label className="tr-label">Phase Identifier</label>
                  <input
                    type="text"
                    className="tr-input font-bold"
                    value={ph.phase}
                    onChange={(e) => updatePhase(idx, "phase", e.target.value)}
                  />
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Study Design</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={ph.design}
                    onChange={(e) => updatePhase(idx, "design", e.target.value)}
                  />
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Sample Size (n)</label>
                  <input
                    type="number"
                    className="tr-input font-bold"
                    value={ph.sampleSize}
                    onChange={(e) => updatePhase(idx, "sampleSize", Number(e.target.value))}
                  />
                </div>

                <div className="tr-field-group col-span-2">
                  <label className="tr-label">Target Patient Population</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={ph.population}
                    onChange={(e) => updatePhase(idx, "population", e.target.value)}
                  />
                </div>

                <div className="tr-field-group">
                  <label className="tr-label">Milestone Timeline</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={ph.milestone}
                    onChange={(e) => updatePhase(idx, "milestone", e.target.value)}
                  />
                </div>

                <div className="tr-field-group col-span-3">
                  <label className="tr-label">Primary & Secondary Endpoints</label>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <input
                      type="text"
                      className="tr-input"
                      value={ph.primaryEndpoint}
                      onChange={(e) => updatePhase(idx, "primaryEndpoint", e.target.value)}
                    />
                    <button type="button" className="tr-del-btn" onClick={() => removePhase(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Critical Programme Milestones & Governance Gates</div>
            <button type="button" className="tr-btn-xs" onClick={addMilestone}>
              <Plus size={12} /> Add Milestone
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Milestone Name</th>
                  <th>Target Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(clinicalPlan.milestones || []).map((m, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="text"
                        className="tr-input font-bold"
                        value={m.name}
                        onChange={(e) => updateMilestone(idx, "name", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        className="tr-input"
                        value={m.targetDate}
                        onChange={(e) => updateMilestone(idx, "targetDate", e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={m.status}
                        onChange={(e) => updateMilestone(idx, "status", e.target.value)}
                      >
                        <option value="Planned">Planned</option>
                        <option value="In progress">In progress</option>
                        <option value="Achieved">Achieved</option>
                        <option value="Delayed">Delayed</option>
                      </select>
                    </td>
                    <td>
                      <button type="button" className="tr-del-btn" onClick={() => removeMilestone(idx)}>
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
            <span>Clinical Development Plan Outputs</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">First-in-Human FIH Phase</div>
            <div className="tr-out-val">Phase 1a SAD/MAD</div>
            <div className="tr-out-sub">BOIN design (n=36) in advanced refractory solid tumors</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Proof-of-Concept Gate</div>
            <div className="tr-out-val">Phase 1b Expansion</div>
            <div className="tr-out-sub">Apexiclib + Letrozole (n=45) in HR+/HER2- breast cancer</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Pivotal Registration Trial</div>
            <div className="tr-out-val text-emerald">Phase 3 Confirmatory</div>
            <div className="tr-out-sub">PFS primary endpoint (n=520) with active control</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Next Major Milestone</div>
            <div className="tr-out-val">IND Clearance (Q4 2026)</div>
            <div className="tr-out-sub">Pre-IND meeting completed with US FDA</div>
          </div>
        </div>
      </div>
    </div>
  );
}
