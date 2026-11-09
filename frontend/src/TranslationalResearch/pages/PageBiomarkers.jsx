import React, { useState } from "react";
import {
  BookmarkCheck,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  ChevronRight,
  ExternalLink,
  Layers,
  Activity
} from "lucide-react";

export default function PageBiomarkers({ biomarkers, onChangeBiomarkers, onGenerateAnalysis }) {
  const addBiomarker = () => {
    onChangeBiomarkers([
      ...(biomarkers || []),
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
    const list = [...(biomarkers || [])];
    list[idx] = { ...list[idx], [key]: val };
    onChangeBiomarkers(list);
  };

  const removeBiomarker = (idx) => {
    onChangeBiomarkers(biomarkers.filter((_, i) => i !== idx));
  };

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <BookmarkCheck size={15} color="#059669" />
            <span>PAGE 8: BIOMARKERS (B)</span>
          </div>
          <h2 className="tr-page-title">Translational Biomarker Strategy & Assays</h2>
          <p className="tr-page-desc">
            Central repository of target-engagement, proximal pharmacodynamic, distal efficacy, and patient selection biomarkers referenced throughout the programme.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Indexed Biomarkers</span>
            <span className="tr-comp-val text-emerald">{(biomarkers || []).length} Biomarkers</span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className="tr-comp-bar-fill full" style={{ width: "100%" }} />
          </div>
          <div className="tr-comp-sub">
            Integrated across Target & Pathway (01) and PK/PD (04)
          </div>
        </div>
      </div>

      <div className="tr-page-body">
        <div className="tr-form-card">
          <div className="tr-row-header">
            <div className="tr-section-title">Translational Biomarker Catalog</div>
            <button type="button" className="tr-btn-xs primary" onClick={addBiomarker}>
              <Plus size={12} /> Add Biomarker
            </button>
          </div>

          <div className="tr-table-wrap">
            <table className="tr-table">
              <thead>
                <tr>
                  <th>Biomarker Name</th>
                  <th>Category</th>
                  <th>Biological Matrix</th>
                  <th>Assay Method</th>
                  <th>Dynamic Range / Threshold</th>
                  <th>Validation Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(biomarkers || []).map((bm, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        type="text"
                        className="tr-input font-bold"
                        value={bm.name}
                        onChange={(e) => updateBiomarker(idx, "name", e.target.value)}
                        placeholder="e.g. Phospho-Rb (Ser780)"
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={bm.category}
                        onChange={(e) => updateBiomarker(idx, "category", e.target.value)}
                      >
                        {[
                          "Target engagement",
                          "Proximal PD",
                          "Distal PD / Efficacy",
                          "Predictive (Selection)",
                          "Predictive (Resistance)",
                          "Safety / Toxicity",
                          "Surrogate endpoint"
                        ].map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={bm.matrix}
                        onChange={(e) => updateBiomarker(idx, "matrix", e.target.value)}
                        placeholder="e.g. PBMCs / ctDNA"
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={bm.assayMethod}
                        onChange={(e) => updateBiomarker(idx, "assayMethod", e.target.value)}
                        placeholder="e.g. MSD / NGS"
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="tr-input"
                        value={bm.cutoff}
                        onChange={(e) => updateBiomarker(idx, "cutoff", e.target.value)}
                        placeholder="Cut-off rule..."
                      />
                    </td>
                    <td>
                      <select
                        className="tr-select"
                        value={bm.status}
                        onChange={(e) => updateBiomarker(idx, "status", e.target.value)}
                      >
                        <option value="Validated">Validated</option>
                        <option value="Fit-for-purpose">Fit-for-purpose</option>
                        <option value="Exploratory">Exploratory</option>
                      </select>
                    </td>
                    <td>
                      <button type="button" className="tr-del-btn" onClick={() => removeBiomarker(idx)}>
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
            <span>Biomarker Strategy Outputs</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Target Engagement Marker</div>
            <div className="tr-out-val">p-Rb (Ser780) in PBMCs</div>
            <div className="tr-out-sub">Meso Scale Discovery assay validated with &gt;75% suppression cutoff</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Early Efficacy Biomarker</div>
            <div className="tr-out-val">Serum TK1 Activity</div>
            <div className="tr-out-sub">50% decline at Day 14 correlates with progression-free survival</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Resistance Biomarker</div>
            <div className="tr-out-val text-amber">RB1 Loss / Mutation</div>
            <div className="tr-out-sub">ctDNA detection provides early indication of pathway bypass</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Clinical Implementation</div>
            <div className="tr-out-val text-emerald">Phase 1 / 2 Ready</div>
            <div className="tr-out-sub">Integrated into serial blood draw schedule</div>
          </div>
        </div>
      </div>
    </div>
  );
}
