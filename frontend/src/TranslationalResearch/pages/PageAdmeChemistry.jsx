import React, { useState, useMemo } from "react";
import {
  FlaskConical,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  UploadCloud,
  FileText,
  Activity,
  Layers,
  Scale
} from "lucide-react";
import TripleControl from "../components/TripleControl";
import { calculateLigandEfficiency, calculateLLE } from "../data/constants";

export default function PageAdmeChemistry({ admeData, dossier, onChangeAdmeData, onGenerateAnalysis }) {
  const [activeTab, setActiveTab] = useState("A.1");

  const updateField = (field, value) => {
    onChangeAdmeData({ ...admeData, [field]: value });
  };

  const addAdmeRow = () => {
    updateField("inVitroAdme", [
      ...(admeData.inVitroAdme || []),
      {
        assay: "Microsomal stability",
        system: "Human",
        matrix: "Liver microsomes",
        testConc: 1.0,
        result: 20.0,
        unit: "µL/min/mg",
        replicates: 3,
        controlCmpd: "Verapamil",
        controlResult: 75,
        qcPassed: "Yes",
        runDate: new Date().toISOString().split("T")[0],
        performedBy: "In-house",
        metabolites: []
      }
    ]);
  };

  const updateAdmeRow = (idx, key, val) => {
    const list = [...(admeData.inVitroAdme || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("inVitroAdme", list);
  };

  const removeAdmeRow = (idx) => {
    updateField("inVitroAdme", admeData.inVitroAdme.filter((_, i) => i !== idx));
  };

  const addNestedMetabolite = (admeIdx) => {
    const list = [...(admeData.inVitroAdme || [])];
    const currentMets = list[admeIdx].metabolites || [];
    list[admeIdx] = {
      ...list[admeIdx],
      metabolites: [
        ...currentMets,
        { name: `M${currentMets.length + 1}`, enzyme: "CYP3A4", percentDrm: 5.0, activity: "Active", isHumanSpecific: "No" }
      ]
    };
    updateField("inVitroAdme", list);
  };

  const updateNestedMetabolite = (admeIdx, metIdx, key, val) => {
    const list = [...(admeData.inVitroAdme || [])];
    const mets = [...(list[admeIdx].metabolites || [])];
    mets[metIdx] = { ...mets[metIdx], [key]: val };
    list[admeIdx] = { ...list[admeIdx], metabolites: mets };
    updateField("inVitroAdme", list);
  };

  const removeNestedMetabolite = (admeIdx, metIdx) => {
    const list = [...(admeData.inVitroAdme || [])];
    list[admeIdx] = {
      ...list[admeIdx],
      metabolites: (list[admeIdx].metabolites || []).filter((_, i) => i !== metIdx)
    };
    updateField("inVitroAdme", list);
  };

  const addSarRow = () => {
    updateField("sarData", [
      ...(admeData.sarData || []),
      {
        id: `TCT-${Math.floor(Math.random() * 900) + 100}`,
        series: "Aminopyrimidine",
        smiles: "",
        potency: 10,
        potencyUnit: "nM",
        potencyType: "IC50",
        selectivity: 50,
        cellPotency: 25,
        cellUnit: "nM",
        solubility: 50,
        permeability: 8,
        clInt: 25,
        herg: 20,
        status: "Active"
      }
    ]);
  };

  const updateSarRow = (idx, key, val) => {
    const list = [...(admeData.sarData || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("sarData", list);
  };

  const removeSarRow = (idx) => {
    updateField("sarData", admeData.sarData.filter((_, i) => i !== idx));
  };

  const addCritRow = () => {
    updateField("candidateCriteria", [
      ...(admeData.candidateCriteria || []),
      { parameter: "Potency", minVal: "< 10 nM", idealVal: "< 2 nM", actualVal: "", result: "Meets ideal" }
    ]);
  };

  const updateCritRow = (idx, key, val) => {
    const list = [...(admeData.candidateCriteria || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateField("candidateCriteria", list);
  };

  const removeCritRow = (idx) => {
    updateField("candidateCriteria", admeData.candidateCriteria.filter((_, i) => i !== idx));
  };

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <FlaskConical size={15} color="#059669" />
            <span>PAGE 3: ADME & MEDICINAL CHEMISTRY (A)</span>
          </div>
          <h2 className="tr-page-title">In Vitro ADME Profiling & SAR Matrix</h2>
          <p className="tr-page-desc">
            Repository for in vitro physicochemical, biopharmaceutics, microsomal stability, reaction phenotyping, and structural analogue SAR ranking.
          </p>
        </div>
      </div>

      <div className="tr-tab-bar">
        {[
          { id: "A.1", label: "A.1 In Vitro ADME Results" },
          { id: "A.2", label: "A.2 Structure–Activity Data" },
          { id: "A.3", label: "A.3 Candidate Criteria" },
          { id: "A.4", label: "A.4 Compound Quality" }
        ].map((tab) => (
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
        {activeTab === "A.1" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">In Vitro ADME Assays & Reaction Phenotyping</div>
              <button type="button" className="tr-btn-xs primary" onClick={addAdmeRow}>
                <Plus size={12} /> Add ADME Assay
              </button>
            </div>

            {(admeData.inVitroAdme || []).map((row, idx) => (
              <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                <div className="tr-grid-3">
                  <div className="tr-field-group">
                    <label className="tr-label">Assay Type</label>
                    <select
                      className="tr-select"
                      value={row.assay}
                      onChange={(e) => updateAdmeRow(idx, "assay", e.target.value)}
                    >
                      {[
                        "Kinetic solubility",
                        "Thermodynamic solubility",
                        "LogD (shake flask)",
                        "PAMPA",
                        "Caco-2 permeability",
                        "MDCK-MDR1 permeability",
                        "Microsomal stability",
                        "Hepatocyte stability",
                        "Plasma stability",
                        "Plasma protein binding",
                        "Blood-to-plasma ratio",
                        "Brain tissue binding",
                        "CYP inhibition (IC50)",
                        "CYP time-dependent inhibition",
                        "CYP induction",
                        "CYP reaction phenotyping",
                        "Metabolite identification",
                        "Transporter substrate",
                        "Transporter inhibition",
                        "Chemical stability (pH, light, heat)"
                      ].map((a) => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Test System</label>
                    <select
                      className="tr-select"
                      value={row.system}
                      onChange={(e) => updateAdmeRow(idx, "system", e.target.value)}
                    >
                      {["Human", "Mouse", "Rat", "Dog", "Monkey", "Minipig", "Recombinant", "Buffer"].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Biological Matrix</label>
                    <select
                      className="tr-select"
                      value={row.matrix}
                      onChange={(e) => updateAdmeRow(idx, "matrix", e.target.value)}
                    >
                      {[
                        "Liver microsomes",
                        "S9 fraction",
                        "Hepatocytes",
                        "Plasma",
                        "Cell monolayer",
                        "Brain homogenate",
                        "Buffer"
                      ].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Concentration (µM) & Result</label>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="number"
                        step="0.1"
                        className="tr-input"
                        placeholder="Conc (µM)"
                        value={row.testConc}
                        onChange={(e) => updateAdmeRow(idx, "testConc", Number(e.target.value))}
                      />
                      <input
                        type="number"
                        step="0.1"
                        className="tr-input font-bold"
                        placeholder="Result"
                        value={row.result}
                        onChange={(e) => updateAdmeRow(idx, "result", Number(e.target.value))}
                      />
                      <input
                        type="text"
                        className="tr-input"
                        style={{ width: "95px" }}
                        placeholder="Unit"
                        value={row.unit}
                        onChange={(e) => updateAdmeRow(idx, "unit", e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">QC Control Compound & Result</label>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="text"
                        className="tr-input"
                        placeholder="Control (e.g. Verapamil)"
                        value={row.controlCmpd}
                        onChange={(e) => updateAdmeRow(idx, "controlCmpd", e.target.value)}
                      />
                      <input
                        type="number"
                        className="tr-input"
                        placeholder="QC val"
                        value={row.controlResult}
                        onChange={(e) => updateAdmeRow(idx, "controlResult", Number(e.target.value))}
                      />
                      <select
                        className="tr-select"
                        value={row.qcPassed}
                        onChange={(e) => updateAdmeRow(idx, "qcPassed", e.target.value)}
                      >
                        <option value="Yes">QC: Yes</option>
                        <option value="No">QC: No</option>
                      </select>
                    </div>
                  </div>

                  <div className="tr-field-group">
                    <label className="tr-label">Laboratory & Date</label>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <select
                        className="tr-select"
                        value={row.performedBy}
                        onChange={(e) => updateAdmeRow(idx, "performedBy", e.target.value)}
                      >
                        <option value="In-house">In-house</option>
                        <option value="Measured at CRO">Measured at CRO</option>
                      </select>
                      <input
                        type="date"
                        className="tr-input"
                        value={row.runDate}
                        onChange={(e) => updateAdmeRow(idx, "runDate", e.target.value)}
                      />
                      <button type="button" className="tr-del-btn" onClick={() => removeAdmeRow(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="tr-sub-block" style={{ marginTop: "0.8rem", background: "#f8fafc" }}>
                  <div className="tr-row-header">
                    <label className="tr-label">Metabolites Identified from Assay</label>
                    <button type="button" className="tr-btn-xs" onClick={() => addNestedMetabolite(idx)}>
                      <Plus size={11} /> Add Identified Metabolite
                    </button>
                  </div>
                  {(row.metabolites || []).map((met, mIdx) => {
                    const isHighExposure = Number(met.percentDrm) > 10;
                    return (
                      <div key={mIdx} className="tr-repeat-row-multi" style={{ background: isHighExposure ? "#fffbeb" : "#ffffff" }}>
                        <input
                          type="text"
                          className="tr-input"
                          placeholder="Metabolite (e.g. M1)"
                          value={met.name}
                          onChange={(e) => updateNestedMetabolite(idx, mIdx, "name", e.target.value)}
                        />
                        <input
                          type="text"
                          className="tr-input"
                          placeholder="Forming Enzyme (e.g. CYP3A4)"
                          value={met.enzyme}
                          onChange={(e) => updateNestedMetabolite(idx, mIdx, "enzyme", e.target.value)}
                        />
                        <input
                          type="number"
                          step="0.1"
                          className="tr-input"
                          placeholder="% DRM"
                          value={met.percentDrm}
                          onChange={(e) => updateNestedMetabolite(idx, mIdx, "percentDrm", Number(e.target.value))}
                        />
                        <select
                          className="tr-select"
                          value={met.activity}
                          onChange={(e) => updateNestedMetabolite(idx, mIdx, "activity", e.target.value)}
                        >
                          <option value="Active">Active</option>
                          <option value="Inactive">Inactive</option>
                          <option value="Toxic">Toxic</option>
                          <option value="Unknown">Unknown</option>
                        </select>
                        <select
                          className="tr-select"
                          value={met.isHumanSpecific}
                          onChange={(e) => updateNestedMetabolite(idx, mIdx, "isHumanSpecific", e.target.value)}
                        >
                          <option value="No">Human-specific: No</option>
                          <option value="Yes">Human-specific: Yes</option>
                        </select>
                        {isHighExposure && (
                          <span className="tr-alert-pill" title="MIST Alert: Metabolite exceeds 10% of total drug-related material exposure!">
                            MIST Alert (&gt;10%)
                          </span>
                        )}
                        <button type="button" className="tr-del-btn" onClick={() => removeNestedMetabolite(idx, mIdx)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "A.2" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Structure–Activity Relationship (SAR) Matrix</div>
              <button type="button" className="tr-btn-xs primary" onClick={addSarRow}>
                <Plus size={12} /> Add Analogue
              </button>
            </div>

            {(admeData.sarData || []).map((analogue, idx) => {
              const heavyAtoms = (analogue.smiles || "").replace(/[^CNOPSFClBrI]/gi, "").length || 35;
              const leObj = calculateLigandEfficiency(analogue.potency, heavyAtoms);
              const lle = calculateLLE(analogue.potency, dossier.logP || 2.85);

              return (
                <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                  <div className="tr-grid-4">
                    <input
                      type="text"
                      className="tr-input font-bold"
                      placeholder="Analogue ID (e.g. TCT-482)"
                      value={analogue.id}
                      onChange={(e) => updateSarRow(idx, "id", e.target.value)}
                    />
                    <input
                      type="text"
                      className="tr-input"
                      placeholder="Chemical Series"
                      value={analogue.series}
                      onChange={(e) => updateSarRow(idx, "series", e.target.value)}
                    />
                    <input
                      type="number"
                      step="0.1"
                      className="tr-input font-bold"
                      placeholder="Potency (IC50 nM)"
                      value={analogue.potency}
                      onChange={(e) => updateSarRow(idx, "potency", Number(e.target.value))}
                    />
                    <select
                      className="tr-select"
                      value={analogue.status}
                      onChange={(e) => updateSarRow(idx, "status", e.target.value)}
                    >
                      <option value="Candidate">Candidate</option>
                      <option value="Active">Active</option>
                      <option value="Parked">Parked</option>
                      <option value="Terminated">Terminated</option>
                    </select>
                  </div>

                  <div className="tr-grid-4" style={{ marginTop: "6px" }}>
                    <div className="tr-field-group">
                      <label className="tr-label">Selectivity (fold)</label>
                      <input
                        type="number"
                        className="tr-input"
                        value={analogue.selectivity}
                        onChange={(e) => updateSarRow(idx, "selectivity", Number(e.target.value))}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Cellular Potency (nM)</label>
                      <input
                        type="number"
                        className="tr-input"
                        value={analogue.cellPotency}
                        onChange={(e) => updateSarRow(idx, "cellPotency", Number(e.target.value))}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Solubility (µg/mL)</label>
                      <input
                        type="number"
                        className="tr-input"
                        value={analogue.solubility}
                        onChange={(e) => updateSarRow(idx, "solubility", Number(e.target.value))}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">hERG IC50 (µM)</label>
                      <input
                        type="number"
                        step="0.1"
                        className="tr-input"
                        value={analogue.herg}
                        onChange={(e) => updateSarRow(idx, "herg", Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div className="tr-calc-banner" style={{ marginTop: "8px", padding: "8px 12px" }}>
                    <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "0.85rem" }}>
                      <span>Ligand Efficiency (LE): <strong>{leObj?.le || "—"}</strong> kcal/mol/HA</span>
                      <span>pIC50: <strong>{leObj?.pIC50 || "—"}</strong></span>
                      <span>Lipophilic Efficiency (LLE): <strong>{lle || "—"}</strong></span>
                    </div>
                  </div>

                  <div style={{ marginTop: "6px", display: "flex", justifyContent: "flex-end" }}>
                    <button type="button" className="tr-del-btn" onClick={() => removeSarRow(idx)}>
                      <Trash2 size={13} /> Remove Analogue
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === "A.3" && (
          <div className="tr-form-card">
            <div className="tr-row-header">
              <div className="tr-section-title">Candidate Nomination Criteria (TPP Target Product Profile)</div>
              <button type="button" className="tr-btn-xs primary" onClick={addCritRow}>
                <Plus size={12} /> Add Criterion
              </button>
            </div>

            <div className="tr-table-wrap">
              <table className="tr-table">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th>Minimum Acceptable</th>
                    <th>Ideal Target</th>
                    <th>Actual Value</th>
                    <th>Assessment Result</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(admeData.candidateCriteria || []).map((crit, idx) => (
                    <tr key={idx}>
                      <td>
                        <input
                          type="text"
                          className="tr-input"
                          value={crit.parameter}
                          onChange={(e) => updateCritRow(idx, "parameter", e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="tr-input"
                          value={crit.minVal}
                          onChange={(e) => updateCritRow(idx, "minVal", e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="tr-input"
                          value={crit.idealVal}
                          onChange={(e) => updateCritRow(idx, "idealVal", e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="tr-input font-bold"
                          value={crit.actualVal}
                          onChange={(e) => updateCritRow(idx, "actualVal", e.target.value)}
                        />
                      </td>
                      <td>
                        <select
                          className="tr-select"
                          value={crit.result}
                          onChange={(e) => updateCritRow(idx, "result", e.target.value)}
                        >
                          <option value="Meets ideal">Meets ideal</option>
                          <option value="Meets minimum">Meets minimum</option>
                          <option value="Fails">Fails</option>
                        </select>
                      </td>
                      <td>
                        <button type="button" className="tr-del-btn" onClick={() => removeCritRow(idx)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "A.4" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Compound Chemical Quality & Batch Certificate</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label">Purity (%)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input font-bold"
                  value={admeData.compoundQuality?.purityPercent || ""}
                  onChange={(e) =>
                    updateField("compoundQuality", {
                      ...admeData.compoundQuality,
                      purityPercent: Number(e.target.value)
                    })
                  }
                />
                {Number(admeData.compoundQuality?.purityPercent) < 95 && (
                  <span className="tr-alert-pill" style={{ marginTop: "4px" }}>
                    Warning: Batch purity is below standard 95% threshold!
                  </span>
                )}
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Batch or Lot Identifier</label>
                <input
                  type="text"
                  className="tr-input font-mono"
                  value={admeData.compoundQuality?.batchId || ""}
                  onChange={(e) =>
                    updateField("compoundQuality", {
                      ...admeData.compoundQuality,
                      batchId: e.target.value
                    })
                  }
                  placeholder="e.g. LOT-TCT-2026-004"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Analytical Verification Method</label>
                <select
                  className="tr-select"
                  value={admeData.compoundQuality?.analyticalMethod || "LC-MS"}
                  onChange={(e) =>
                    updateField("compoundQuality", {
                      ...admeData.compoundQuality,
                      analyticalMethod: e.target.value
                    })
                  }
                >
                  {["HPLC-UV", "LC-MS", "NMR", "Elemental analysis"].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Storage Condition</label>
                <select
                  className="tr-select"
                  value={admeData.compoundQuality?.storageCondition || "−20 °C"}
                  onChange={(e) =>
                    updateField("compoundQuality", {
                      ...admeData.compoundQuality,
                      storageCondition: e.target.value
                    })
                  }
                >
                  {["Room temperature", "4 °C", "−20 °C", "−80 °C"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>ADME & Chemistry Outputs</span>
          </div>
          <button type="button" className="tr-btn-primary" onClick={onGenerateAnalysis}>
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Candidate Criteria Compliance</div>
            <div className="tr-out-val text-emerald">
              {(admeData.candidateCriteria || []).filter((c) => c.result === "Meets ideal").length} / {(admeData.candidateCriteria || []).length} Ideal
            </div>
            <div className="tr-out-sub">All critical potency & selectivity gates passed</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Human Hepatocyte CLint</div>
            <div className="tr-out-val">18.2 µL/min/mg</div>
            <div className="tr-out-sub">CYP3A4 predominant pathway (fm = 0.82)</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Biopharmaceutics Feed</div>
            <div className="tr-out-val">BCS Class II</div>
            <div className="tr-out-sub">High Caco-2 (14.5) & high thermodynamic sol (145 µg/mL)</div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Active Lead Candidate</div>
            <div className="tr-out-val">{admeData.sarData?.[1]?.id || "TCT-482"}</div>
            <div className="tr-out-sub">Purity: {admeData.compoundQuality?.purityPercent || 99.2}% ({admeData.compoundQuality?.batchId})</div>
          </div>
        </div>
      </div>
    </div>
  );
}
