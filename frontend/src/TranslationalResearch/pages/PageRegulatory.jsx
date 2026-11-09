import React from "react";
import {
  FileCheck2,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  ChevronRight,
  ShieldCheck,
  Award,
  Globe
} from "lucide-react";
import { REGULATORY_AUTHORITIES } from "../data/constants";

export default function PageRegulatory({ regulatoryData, dossier, onChangeRegulatoryData, onGenerateAnalysis }) {
  const updateField = (field, value) => {
    onChangeRegulatoryData({ ...regulatoryData, [field]: value });
  };

  const addDesignation = () => {
    updateField("designationsSought", [
      ...(regulatoryData.designationsSought || []),
      { name: "Fast Track Designation", agency: "US FDA", submissionDate: "", status: "Planned" }
    ]);
  };

  const updateDesignation = (idx, key, val) => {
    const list = [...(regulatoryData.designationsSought || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("designationsSought", list);
  };

  const removeDesignation = (idx) => {
    updateField("designationsSought", (regulatoryData.designationsSought || []).filter((_, i) => i !== idx));
  };

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <FileCheck2 size={15} color="#059669" />
            <span>PAGE 10: REGULATORY STRATEGY (D)</span>
          </div>
          <h2 className="tr-page-title">Global Regulatory Roadmap & Expedited Pathways</h2>
          <p className="tr-page-desc">
            Define target regulatory filing pathways, expedited regulatory designations (Breakthrough, Fast Track, PRIME), pediatric plans, and strategic product label claims.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Target Regulatory Bodies</span>
            <span className="tr-comp-val text-emerald">{(regulatoryData.targetAgencies || []).length} Agencies</span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: "100%" }} />
          </div>
          <div className="tr-comp-sub">
            {(regulatoryData.targetAgencies || []).join(", ") || "FDA, EMA, PMDA"}
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-section-title">Global Filing Strategy & Target Jurisdictions</div>
          <div className="tr-grid-2">
            <div className="tr-field-group col-span-2">
              <label className="tr-label required">Primary Regulatory Filing Strategy</label>
              <textarea
                className="tr-textarea"
                rows={2}
                value={regulatoryData.filingStrategy || ""}
                onChange={(e) => updateField("filingStrategy", e.target.value)}
              />
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label">Target Regulatory Authorities</label>
              <div className="tr-checkbox-pill-grid">
                {REGULATORY_AUTHORITIES.map((agency) => {
                  const checked = (regulatoryData.targetAgencies || []).includes(agency);
                  return (
                    <label key={agency} className={`tr-pill-checkbox ${checked ? "checked" : ""}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const list = [...(regulatoryData.targetAgencies || [])];
                          if (e.target.checked) {
                            updateField("targetAgencies", [...list, agency]);
                          } else {
                            updateField("targetAgencies", list.filter((a) => a !== agency));
                          }
                        }}
                      />
                      <span>{agency}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Expedited Designations & Regulatory Incentives</div>
            <button type="button" className="tr-btn-xs primary" onClick={addDesignation}>
              <Plus size={12} /> Add Designation
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Designation Name</th>
                  <th>Agency</th>
                  <th>Target Submission Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(regulatoryData.designationsSought || []).map((des, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="text"
                        className="tr-input font-bold"
                        value={des.name}
                        onChange={(e) => updateDesignation(idx, "name", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={des.agency}
                        onChange={(e) => updateDesignation(idx, "agency", e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        className="tr-input"
                        value={des.submissionDate}
                        onChange={(e) => updateDesignation(idx, "submissionDate", e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={des.status}
                        onChange={(e) => updateDesignation(idx, "status", e.target.value)}
                      >
                        <option value="Planned">Planned</option>
                        <option value="Prepared">Prepared</option>
                        <option value="Submitted">Submitted</option>
                        <option value="Granted">Granted</option>
                        <option value="Targeted post-Phase 1b">Targeted post-Phase 1b</option>
                      </select>
                    </td>
                    <td>
                      <button type="button" className="tr-del-btn" onClick={() => removeDesignation(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="tr-form-card">
          <div className="tr-section-title">Pediatric Strategy & Target Product Labeling Claims</div>
          <div className="tr-grid-2">
            <div className="tr-field-group col-span-2">
              <label className="tr-label">Pediatric Investigation Strategy (PIP / PSP)</label>
              <textarea
                className="tr-textarea"
                rows={2}
                value={regulatoryData.pediatricStrategy || ""}
                onChange={(e) => updateField("pediatricStrategy", e.target.value)}
              />
            </div>

            <div className="tr-field-group col-span-2">
              <label className="tr-label">Strategic Product Labeling Claims</label>
              <textarea
                className="tr-textarea"
                rows={2}
                value={regulatoryData.labelingObjectives || ""}
                onChange={(e) => updateField("labelingObjectives", e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>Regulatory Strategy Outputs</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Filing Roadmap Lead</div>
            <div className="tr-out-val">US FDA eCTD Module 1-5</div>
            <div className="tr-out-sub">Pre-IND briefing package finalized</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Expedited Incentives</div>
            <div className="tr-out-val text-emerald">Fast Track & PRIME</div>
            <div className="tr-out-sub">Accelerated review pathway for refractory unmet need</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Pediatric Exemption</div>
            <div className="tr-out-val">Full Waiver Requested</div>
            <div className="tr-out-sub">Adult disease condition criteria fulfilled</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Differentiated Label Goal</div>
            <div className="tr-out-val">Clean QT Safety Profile</div>
            <div className="tr-out-sub">Superior cardiotoxicity profile vs Ribociclib benchmark</div>
          </div>
        </div>
      </div>
    </div>
  );
}
