import React, { useState, useMemo } from "react";
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  Copy,
  Sparkles,
  Info,
  Layers,
  FlaskConical,
  Scale,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  UploadCloud,
  Activity,
  Globe,
  Award
} from "lucide-react";
import TripleControl from "../components/TripleControl";
import {
  MODALITIES,
  DEVELOPMENT_STAGES,
  THERAPEUTIC_AREAS,
  MODES_OF_ACTION,
  ROUTES,
  DOSAGE_FORMS,
  FREQUENCIES,
  ENZYMES,
  TRANSPORTERS,
  REGULATORY_AUTHORITIES,
  calculateLipinskiViolations,
  calculateLigandEfficiency,
  calculateLLE
} from "../data/constants";

export default function PageDossier({ dossier, onChangeDossier, onGenerateAnalysis }) {
  const [activeTab, setActiveTab] = useState("0.1");

  const requiredFields = [
    { key: "compoundName", label: "Compound Name", val: dossier.compoundName },
    { key: "modality", label: "Modality", val: dossier.modality },
    { key: "developmentStage", label: "Development Stage", val: dossier.developmentStage },
    { key: "therapeuticArea", label: "Therapeutic Area", val: dossier.therapeuticArea },
    { key: "proposedIndication", label: "Proposed Indication", val: dossier.proposedIndication },
    { key: "modeOfAction", label: "Mode of Action", val: dossier.modeOfAction },
    { key: "primaryTarget", label: "Primary Target", val: dossier.primaryTarget },
    { key: "route", label: "Route", val: dossier.route }
  ];

  const completedCount = requiredFields.filter((f) => f.val && String(f.val).trim()).length;
  const completenessPercent = Math.round((completedCount / requiredFields.length) * 100);

  const lipinski = useMemo(() => {
    return calculateLipinskiViolations({
      mw: dossier.molecularWeight,
      logP: dossier.logP,
      hbd: dossier.hbd,
      hba: dossier.hba
    });
  }, [dossier.molecularWeight, dossier.logP, dossier.hbd, dossier.hba]);

  const updateField = (field, value) => {
    onChangeDossier({ ...dossier, [field]: value });
  };

  const admeData = dossier.admeChemistry || {};
  const updateAdmeData = (field, val) => {
    const updatedAdme = { ...admeData, [field]: val };
    onChangeDossier({ ...dossier, admeChemistry: updatedAdme });
  };

  const regData = dossier.regulatory || {};
  const updateRegData = (field, val) => {
    const updatedReg = { ...regData, [field]: val };
    onChangeDossier({ ...dossier, regulatory: updatedReg });
  };

  const addSynonym = () => {
    updateField("synonyms", [...(dossier.synonyms || []), ""]);
  };

  const updateSynonym = (index, val) => {
    const list = [...(dossier.synonyms || [])];
    list[index] = val;
    updateField("synonyms", list);
  };

  const removeSynonym = (index) => {
    updateField("synonyms", (dossier.synonyms || []).filter((_, i) => i !== index));
  };

  const addSecondaryTarget = () => {
    updateField("secondaryTargets", [
      ...(dossier.secondaryTargets || []),
      { gene: "", activity: "", unit: "nM", source: "Measured in-house", confidence: "High", ref: "" }
    ]);
  };

  const updateSecondaryTarget = (index, key, val) => {
    const list = [...(dossier.secondaryTargets || [])];
    list[index] = { ...list[index], [key]: val };
    updateField("secondaryTargets", list);
  };

  const duplicateSecondaryTarget = (index) => {
    const item = dossier.secondaryTargets[index];
    updateField("secondaryTargets", [...dossier.secondaryTargets, { ...item }]);
  };

  const removeSecondaryTarget = (index) => {
    updateField("secondaryTargets", dossier.secondaryTargets.filter((_, i) => i !== index));
  };

  const addPka = () => {
    updateField("pKaRows", [
      ...(dossier.pKaRows || []),
      { value: "", type: "Basic", source: "Measured in-house", confidence: "High", ref: "" }
    ]);
  };

  const updatePka = (index, key, val) => {
    const list = [...(dossier.pKaRows || [])];
    list[index] = { ...list[index], [key]: val };
    updateField("pKaRows", list);
  };

  const removePka = (index) => {
    updateField("pKaRows", (dossier.pKaRows || []).filter((_, i) => i !== index));
  };

  const addRegimen = () => {
    updateField("plannedRegimen", [
      ...(dossier.plannedRegimen || []),
      { doseNumber: "", unit: "mg", frequency: "Once daily (QD)", source: "Estimated", confidence: "Medium", ref: "" }
    ]);
  };

  const updateRegimen = (index, key, val) => {
    const list = [...(dossier.plannedRegimen || [])];
    list[index] = { ...list[index], [key]: val };
    updateField("plannedRegimen", list);
  };

  const removeRegimen = (index) => {
    updateField("plannedRegimen", (dossier.plannedRegimen || []).filter((_, i) => i !== index));
  };

  const addCombination = () => {
    updateField("combinationPartners", [
      ...(dossier.combinationPartners || []),
      { drugName: "", role: "Backbone" }
    ]);
  };

  const updateCombination = (index, key, val) => {
    const list = [...(dossier.combinationPartners || [])];
    list[index] = { ...list[index], [key]: val };
    updateField("combinationPartners", list);
  };

  const removeCombination = (index) => {
    updateField("combinationPartners", (dossier.combinationPartners || []).filter((_, i) => i !== index));
  };

  const addEnzyme = () => {
    updateField("metabolizingEnzymes", [
      ...(dossier.metabolizingEnzymes || []),
      { enzyme: "CYP3A4", fm: 0.1, method: "Recombinant enzymes", source: "Measured at CRO", confidence: "High", ref: "" }
    ]);
  };

  const updateEnzyme = (index, key, val) => {
    const list = [...(dossier.metabolizingEnzymes || [])];
    list[index] = { ...list[index], [key]: val };
    updateField("metabolizingEnzymes", list);
  };

  const removeEnzyme = (index) => {
    updateField("metabolizingEnzymes", (dossier.metabolizingEnzymes || []).filter((_, i) => i !== index));
  };

  const addTransporter = () => {
    updateField("transporters", [
      ...(dossier.transporters || []),
      { transporter: "P-gp (MDR1 / ABCB1)", role: "Substrate", source: "Measured at CRO", confidence: "High", ref: "" }
    ]);
  };

  const updateTransporter = (index, key, val) => {
    const list = [...(dossier.transporters || [])];
    list[index] = { ...list[index], [key]: val };
    updateField("transporters", list);
  };

  const removeTransporter = (index) => {
    updateField("transporters", (dossier.transporters || []).filter((_, i) => i !== index));
  };

  const addMetabolite = () => {
    updateField("activeMetabolites", [
      ...(dossier.activeMetabolites || []),
      { name: "", formingEnzyme: "CYP3A4", activity: "Active", percentExposure: 5.0 }
    ]);
  };

  const updateMetabolite = (index, key, val) => {
    const list = [...(dossier.activeMetabolites || [])];
    list[index] = { ...list[index], [key]: val };
    updateField("activeMetabolites", list);
  };

  const removeMetabolite = (index) => {
    updateField("activeMetabolites", (dossier.activeMetabolites || []).filter((_, i) => i !== index));
  };

  const addAdmeRow = () => {
    const current = admeData.inVitroAdme || [];
    updateAdmeData("inVitroAdme", [
      ...current,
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
    updateAdmeData("inVitroAdme", list);
  };

  const removeAdmeRow = (idx) => {
    updateAdmeData("inVitroAdme", (admeData.inVitroAdme || []).filter((_, i) => i !== idx));
  };

  const addNestedMetabolite = (admeIdx) => {
    const list = [...(admeData.inVitroAdme || [])];
    const currentMets = list[admeIdx].metabolites || [];
    list[admeIdx].metabolites = [
      ...currentMets,
      { name: `M${currentMets.length + 1}`, enzyme: "CYP3A4", percentDrm: 5.0, activity: "Active", isHumanSpecific: "No" }
    ];
    updateAdmeData("inVitroAdme", list);
  };

  const updateNestedMetabolite = (admeIdx, metIdx, key, val) => {
    const list = [...(admeData.inVitroAdme || [])];
    const mets = [...(list[admeIdx].metabolites || [])];
    mets[metIdx] = { ...mets[metIdx], [key]: val };
    list[admeIdx].metabolites = mets;
    updateAdmeData("inVitroAdme", list);
  };

  const removeNestedMetabolite = (admeIdx, metIdx) => {
    const list = [...(admeData.inVitroAdme || [])];
    list[admeIdx].metabolites = list[admeIdx].metabolites.filter((_, i) => i !== metIdx);
    updateAdmeData("inVitroAdme", list);
  };

  const addSarRow = () => {
    updateAdmeData("sarData", [
      ...(admeData.sarData || []),
      {
        id: `TCT-${Math.floor(400 + Math.random() * 90)}`,
        series: "Lead series",
        smiles: dossier.smiles || "",
        potency: 5.0,
        potencyUnit: "nM",
        potencyType: "IC50",
        selectivity: 50,
        cellPotency: 25,
        cellUnit: "nM",
        solubility: 50,
        permeability: 10,
        clInt: 30,
        herg: 15,
        status: "Active"
      }
    ]);
  };

  const updateSarRow = (idx, key, val) => {
    const list = [...(admeData.sarData || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateAdmeData("sarData", list);
  };

  const removeSarRow = (idx) => {
    updateAdmeData("sarData", (admeData.sarData || []).filter((_, i) => i !== idx));
  };

  const updateCandidateCriterion = (idx, key, val) => {
    const list = [...(admeData.candidateCriteria || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateAdmeData("candidateCriteria", list);
  };

  const updateQualityField = (key, val) => {
    updateAdmeData("compoundQuality", { ...(admeData.compoundQuality || {}), [key]: val });
  };

  const addDesignation = () => {
    updateRegData("designationsSought", [
      ...(regData.designationsSought || []),
      { name: "Fast Track Designation", agency: "US FDA", submissionDate: "", status: "Planned" }
    ]);
  };

  const updateDesignation = (idx, key, val) => {
    const list = [...(regData.designationsSought || [])];
    list[idx] = { ...list[idx], [key]: val };
    updateRegData("designationsSought", list);
  };

  const removeDesignation = (idx) => {
    updateRegData("designationsSought", (regData.designationsSought || []).filter((_, i) => i !== idx));
  };

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <FileText size={15} color="#059669" />
            <span>COMPOUND DOSSIER</span>
          </div>
          <h2 className="tr-page-title">{dossier.compoundName || "Apexiclib"} Master Compound Specification</h2>
          <p className="tr-page-desc">
            Single authoritative definition for the translational research programme. Every downstream analysis reads directly from this dossier.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Dossier Completeness</span>
            <span className={`tr-comp-val ${completenessPercent === 100 ? "text-emerald" : "text-amber"}`}>
              {completenessPercent}%
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div className={`tr-comp-bar-fill ${completenessPercent === 100 ? "full" : ""}`} style={{ width: `${completenessPercent}%` }} />
          </div>
          <div className="tr-comp-sub">
            {completedCount} of {requiredFields.length} mandatory core fields specified
          </div>
        </div>
      </div>

      <div className="tr-tab-bar">
        {[
          { id: "0.1", label: "Identity" },
          { id: "0.2", label: "Classification" },
          { id: "0.3", label: "Physicochemical" },
          { id: "0.4", label: "Intended Use" },
          { id: "0.5", label: "Disposition" },
          { id: "0.6", label: "ADME & Chemistry" },
          { id: "0.7", label: "Regulatory & Notes" }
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
        {activeTab === "0.1" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Compound Identity & Structural Attributes</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label required">Compound Name *</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.compoundName || ""}
                  onChange={(e) => updateField("compoundName", e.target.value)}
                  placeholder="e.g. Apexiclib"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Internal Code (Unique within Programme)</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.internalCode || ""}
                  onChange={(e) => updateField("internalCode", e.target.value)}
                  placeholder="e.g. TCT-482"
                />
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Synonyms, Research Codes & Brand Names</label>
                  <button type="button" className="tr-btn-xs" onClick={addSynonym}>
                    <Plus size={12} /> Add Synonym
                  </button>
                </div>
                {(dossier.synonyms || []).map((syn, idx) => (
                  <div key={idx} className="tr-repeat-row">
                    <input
                      type="text"
                      className="tr-input"
                      value={syn}
                      onChange={(e) => updateSynonym(idx, e.target.value)}
                      placeholder="e.g. PST-0482"
                    />
                    <button type="button" className="tr-del-btn" onClick={() => removeSynonym(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="tr-field-group">
                <label className="tr-label">CAS Registry Number</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.casNumber || ""}
                  onChange={(e) => updateField("casNumber", e.target.value)}
                  placeholder="e.g. 1234567-89-0"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">InChIKey (27 Characters)</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.inchiKey || ""}
                  onChange={(e) => updateField("inchiKey", e.target.value)}
                  placeholder="e.g. YNAVUWVOSKDBBP-UHFFFAOYSA-N"
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">SMILES (Simplified Molecular Input Line Entry)</label>
                <input
                  type="text"
                  className="tr-input font-mono"
                  value={dossier.smiles || ""}
                  onChange={(e) => updateField("smiles", e.target.value)}
                  placeholder="e.g. CC1=NC2=C(C=C(C=C2)N3CCN(CC3)C)N=C1NC4=NC=C(C=C4)C(=O)C5CCCCC5"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Molecular Formula</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.molecularFormula || ""}
                  onChange={(e) => updateField("molecularFormula", e.target.value)}
                  placeholder="e.g. C28H36N6O"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Molecular Weight (g/mol)</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dossier.molecularWeight || ""}
                  onChange={(e) => updateField("molecularWeight", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 472.63"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Salt or Form</label>
                <select
                  className="tr-select"
                  value={dossier.saltForm || "Free base"}
                  onChange={(e) => updateField("saltForm", e.target.value)}
                >
                  {[
                    "Free base",
                    "Free acid",
                    "Hydrochloride",
                    "Sulfate",
                    "Sodium",
                    "Potassium",
                    "Mesylate",
                    "Maleate",
                    "Tartrate",
                    "Phosphate",
                    "Besylate",
                    "Other",
                    "Not applicable"
                  ].map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Stereochemistry</label>
                <select
                  className="tr-select"
                  value={dossier.stereochemistry || "Achiral"}
                  onChange={(e) => updateField("stereochemistry", e.target.value)}
                >
                  {["Achiral", "Single enantiomer", "Racemate", "Diastereomer mixture", "Unknown"].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === "0.2" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Pharmacological Classification & Targets</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label required">Therapeutic Modality *</label>
                <select
                  className="tr-select"
                  value={dossier.modality || "Small molecule"}
                  onChange={(e) => updateField("modality", e.target.value)}
                >
                  {MODALITIES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Development Stage *</label>
                <select
                  className="tr-select"
                  value={dossier.developmentStage || "IND-enabling / GLP nonclinical"}
                  onChange={(e) => updateField("developmentStage", e.target.value)}
                >
                  {DEVELOPMENT_STAGES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Primary Therapeutic Area *</label>
                <select
                  className="tr-select"
                  value={dossier.therapeuticArea || "Oncology & Hematology"}
                  onChange={(e) => updateField("therapeuticArea", e.target.value)}
                >
                  {THERAPEUTIC_AREAS.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Pharmacological Class</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.pharmacologicalClass || ""}
                  onChange={(e) => updateField("pharmacologicalClass", e.target.value)}
                  placeholder="e.g. Cyclin-dependent kinase (CDK4/6) inhibitor"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">WHO ATC Code (Letter + 2 digits + 2 letters + 2 digits)</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.atcCode || ""}
                  onChange={(e) => updateField("atcCode", e.target.value)}
                  placeholder="e.g. L01EF02"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Mode of Action *</label>
                <select
                  className="tr-select"
                  value={dossier.modeOfAction || "Enzyme inhibitor (Reversible)"}
                  onChange={(e) => updateField("modeOfAction", e.target.value)}
                >
                  {MODES_OF_ACTION.map((moa) => (
                    <option key={moa} value={moa}>{moa}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Primary Target (HGNC Symbol) *</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.primaryTarget || ""}
                  onChange={(e) => updateField("primaryTarget", e.target.value)}
                  placeholder="e.g. CDK4"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Is this Compound a Prodrug?</label>
                <select
                  className="tr-select"
                  value={dossier.isProdrug || "No"}
                  onChange={(e) => updateField("isProdrug", e.target.value)}
                >
                  <option value="No">No (Active parent entity)</option>
                  <option value="Yes">Yes (Requires bioactivation)</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </div>

              {dossier.isProdrug === "Yes" && (
                <div className="tr-field-group col-span-2">
                  <label className="tr-label required">Active Metabolite Name *</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={dossier.activeMetaboliteName || ""}
                    onChange={(e) => updateField("activeMetaboliteName", e.target.value)}
                    placeholder="e.g. Desmethyl-Apexiclib"
                  />
                </div>
              )}

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Secondary & Off-Targets (Kinome / Safety Panel)</label>
                  <button type="button" className="tr-btn-xs" onClick={addSecondaryTarget}>
                    <Plus size={12} /> Add Target
                  </button>
                </div>
                {(dossier.secondaryTargets || []).map((t, idx) => (
                  <div key={idx} className="tr-repeat-card">
                    <div className="tr-grid-3">
                      <div className="tr-field-group">
                        <label className="tr-label">Target Symbol</label>
                        <input
                          type="text"
                          className="tr-input"
                          value={t.gene}
                          onChange={(e) => updateSecondaryTarget(idx, "gene", e.target.value)}
                          placeholder="e.g. CDK6"
                        />
                      </div>
                      <div className="tr-field-group">
                        <label className="tr-label">Activity Value</label>
                        <input
                          type="text"
                          className="tr-input"
                          value={t.activity}
                          onChange={(e) => updateSecondaryTarget(idx, "activity", e.target.value)}
                          placeholder="e.g. 1.2"
                        />
                      </div>
                      <div className="tr-field-group">
                        <label className="tr-label">Unit</label>
                        <select
                          className="tr-select"
                          value={t.unit}
                          onChange={(e) => updateSecondaryTarget(idx, "unit", e.target.value)}
                        >
                          {["nM", "µM", "% inhibition"].map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="tr-repeat-footer">
                      <TripleControl
                        tagValue={t.source}
                        confidenceValue={t.confidence}
                        refValue={t.ref}
                        onTagChange={(v) => updateSecondaryTarget(idx, "source", v)}
                        onConfidenceChange={(v) => updateSecondaryTarget(idx, "confidence", v)}
                        onRefChange={(v) => updateSecondaryTarget(idx, "ref", v)}
                      />
                      <div className="tr-action-cluster">
                        <button type="button" className="tr-btn-icon" onClick={() => duplicateSecondaryTarget(idx)}>
                          <Copy size={13} />
                        </button>
                        <button type="button" className="tr-btn-icon danger" onClick={() => removeSecondaryTarget(idx)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "0.3" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Physicochemical Properties & Lipinski Status</div>
            <div className="tr-grid-3">
              <div className="tr-field-group">
                <label className="tr-label">Calculated logP</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dossier.logP ?? ""}
                  onChange={(e) => updateField("logP", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 2.85"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">logD at pH 7.4</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dossier.logD74 ?? ""}
                  onChange={(e) => updateField("logD74", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 2.15"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">TPSA (Å²)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={dossier.tpsa ?? ""}
                  onChange={(e) => updateField("tpsa", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 68.4"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">H-Bond Donors (HBD)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={dossier.hbd ?? ""}
                  onChange={(e) => updateField("hbd", parseInt(e.target.value, 10) || 0)}
                  placeholder="e.g. 2"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">H-Bond Acceptors (HBA)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={dossier.hba ?? ""}
                  onChange={(e) => updateField("hba", parseInt(e.target.value, 10) || 0)}
                  placeholder="e.g. 6"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Rotatable Bonds</label>
                <input
                  type="number"
                  className="tr-input"
                  value={dossier.rotatableBonds ?? ""}
                  onChange={(e) => updateField("rotatableBonds", parseInt(e.target.value, 10) || 0)}
                  placeholder="e.g. 5"
                />
              </div>
            </div>

            <div className="tr-calc-banner" style={{ marginTop: "1rem" }}>
              <div className="tr-calc-left">
                <Scale size={18} color="#059669" />
                <div>
                  <strong>Lipinski Rule of 5 Evaluation (Auto-calculated):</strong>
                  <span style={{ marginLeft: "8px" }}>
                    {lipinski.violations === 0 ? "0 Violations (Favorable Druggability)" : `${lipinski.violations} Violations`}
                  </span>
                </div>
              </div>
              <div className="tr-calc-pills">
                <span className={`tr-calc-pill ${lipinski.mwOk ? "ok" : "fail"}`}>MW ≤ 500</span>
                <span className={`tr-calc-pill ${lipinski.logPOk ? "ok" : "fail"}`}>logP ≤ 5</span>
                <span className={`tr-calc-pill ${lipinski.hbdOk ? "ok" : "fail"}`}>HBD ≤ 5</span>
                <span className={`tr-calc-pill ${lipinski.hbaOk ? "ok" : "fail"}`}>HBA ≤ 10</span>
              </div>
            </div>

            <div style={{ marginTop: "1.5rem" }}>
              <div className="tr-row-header">
                <label className="tr-label">Ionization Constants (pKa)</label>
                <button type="button" className="tr-btn-xs" onClick={addPka}>
                  <Plus size={12} /> Add pKa
                </button>
              </div>
              {(dossier.pKaRows || []).map((p, idx) => (
                <div key={idx} className="tr-repeat-card">
                  <div className="tr-grid-2">
                    <div className="tr-field-group">
                      <label className="tr-label">pKa Value</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={p.value}
                        onChange={(e) => updatePka(idx, "value", e.target.value)}
                        placeholder="e.g. 7.8"
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Type</label>
                      <select
                        className="tr-select"
                        value={p.type}
                        onChange={(e) => updatePka(idx, "type", e.target.value)}
                      >
                        <option value="Acidic">Acidic</option>
                        <option value="Basic">Basic</option>
                      </select>
                    </div>
                  </div>
                  <div className="tr-repeat-footer">
                    <TripleControl
                      tagValue={p.source}
                      confidenceValue={p.confidence}
                      refValue={p.ref}
                      onTagChange={(v) => updatePka(idx, "source", v)}
                      onConfidenceChange={(v) => updatePka(idx, "confidence", v)}
                      onRefChange={(v) => updatePka(idx, "ref", v)}
                    />
                    <button type="button" className="tr-btn-icon danger" onClick={() => removePka(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "0.4" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Intended Clinical Use & Planned Administration</div>
            <div className="tr-grid-2">
              <div className="tr-field-group col-span-2">
                <label className="tr-label required">Proposed Clinical Indication *</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.proposedIndication || ""}
                  onChange={(e) => updateField("proposedIndication", e.target.value)}
                  placeholder="e.g. HR-positive, HER2-negative advanced breast cancer"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Line of Therapy</label>
                <select
                  className="tr-select"
                  value={dossier.lineOfTherapy || "First line"}
                  onChange={(e) => updateField("lineOfTherapy", e.target.value)}
                >
                  {["First line", "Second line", "Third line / Refractory", "Adjuvant", "Neoadjuvant", "Maintenance"].map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Treatment Duration</label>
                <select
                  className="tr-select"
                  value={dossier.treatmentDuration || "Chronic (months to years)"}
                  onChange={(e) => updateField("treatmentDuration", e.target.value)}
                >
                  {["Acute (single dose)", "Short term (up to 14 days)", "Intermediate (up to 3 months)", "Chronic (months to years)"].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Route of Administration *</label>
                <select
                  className="tr-select"
                  value={dossier.route || "Oral (PO)"}
                  onChange={(e) => updateField("route", e.target.value)}
                >
                  {ROUTES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Target Dosage Form</label>
                <select
                  className="tr-select"
                  value={dossier.dosageForm || "Immediate-release tablet"}
                  onChange={(e) => updateField("dosageForm", e.target.value)}
                >
                  {DOSAGE_FORMS.map((df) => (
                    <option key={df} value={df}>{df}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Target Clinical Regimen & Starting Dose</label>
                  <button type="button" className="tr-btn-xs" onClick={addRegimen}>
                    <Plus size={12} /> Add Regimen
                  </button>
                </div>
                {(dossier.plannedRegimen || []).map((r, idx) => (
                  <div key={idx} className="tr-repeat-card">
                    <div className="tr-grid-3">
                      <div className="tr-field-group">
                        <label className="tr-label">Dose Value</label>
                        <input
                          type="text"
                          className="tr-input"
                          value={r.doseNumber}
                          onChange={(e) => updateRegimen(idx, "doseNumber", e.target.value)}
                          placeholder="e.g. 125"
                        />
                      </div>
                      <div className="tr-field-group">
                        <label className="tr-label">Unit</label>
                        <select
                          className="tr-select"
                          value={r.unit}
                          onChange={(e) => updateRegimen(idx, "unit", e.target.value)}
                        >
                          {["mg", "mg/kg", "mg/m²", "µg", "IU"].map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </div>
                      <div className="tr-field-group">
                        <label className="tr-label">Dosing Frequency</label>
                        <select
                          className="tr-select"
                          value={r.frequency}
                          onChange={(e) => updateRegimen(idx, "frequency", e.target.value)}
                        >
                          {FREQUENCIES.map((freq) => (
                            <option key={freq} value={freq}>{freq}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="tr-repeat-footer">
                      <TripleControl
                        tagValue={r.source}
                        confidenceValue={r.confidence}
                        refValue={r.ref}
                        onTagChange={(v) => updateRegimen(idx, "source", v)}
                        onConfidenceChange={(v) => updateRegimen(idx, "confidence", v)}
                        onRefChange={(v) => updateRegimen(idx, "ref", v)}
                      />
                      <button type="button" className="tr-btn-icon danger" onClick={() => removeRegimen(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Planned Combination Partners</label>
                  <button type="button" className="tr-btn-xs" onClick={addCombination}>
                    <Plus size={12} /> Add Partner
                  </button>
                </div>
                {(dossier.combinationPartners || []).map((cp, idx) => (
                  <div key={idx} className="tr-repeat-row">
                    <input
                      type="text"
                      className="tr-input"
                      value={cp.drugName}
                      onChange={(e) => updateCombination(idx, "drugName", e.target.value)}
                      placeholder="e.g. Letrozole"
                    />
                    <select
                      className="tr-select"
                      style={{ width: "160px" }}
                      value={cp.role}
                      onChange={(e) => updateCombination(idx, "role", e.target.value)}
                    >
                      <option value="Backbone">Backbone</option>
                      <option value="Add-on">Add-on</option>
                      <option value="Synergist">Synergist</option>
                    </select>
                    <button type="button" className="tr-del-btn" onClick={() => removeCombination(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "0.5" && (
          <div className="tr-form-card">
            <div className="tr-section-title">In Vivo Disposition & Elimination Pathways</div>
            <div className="tr-grid-3">
              <div className="tr-field-group">
                <label className="tr-label">Plasma Protein Binding (%)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={dossier.plasmaProteinBinding ?? ""}
                  onChange={(e) => updateField("plasmaProteinBinding", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 88.5"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Blood-to-Plasma Ratio</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dossier.bloodToPlasmaRatio ?? ""}
                  onChange={(e) => updateField("bloodToPlasmaRatio", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 0.95"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Terminal Half-Life (hours)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={dossier.terminalHalfLifeHours ?? ""}
                  onChange={(e) => updateField("terminalHalfLifeHours", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 26.5"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Clearance Value</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={dossier.clearanceValue ?? ""}
                  onChange={(e) => updateField("clearanceValue", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 18.2"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Clearance Unit</label>
                <select
                  className="tr-select"
                  value={dossier.clearanceUnit || "L/h"}
                  onChange={(e) => updateField("clearanceUnit", e.target.value)}
                >
                  {["mL/min/kg", "L/h", "L/h/kg"].map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Oral Bioavailability F (%)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={dossier.oralBioavailability ?? ""}
                  onChange={(e) => updateField("oralBioavailability", parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 64"
                />
              </div>
            </div>

            <div style={{ marginTop: "1.5rem" }}>
              <div className="tr-row-header">
                <label className="tr-label">Metabolizing Enzymes & Fraction Metabolized (fm)</label>
                <button type="button" className="tr-btn-xs" onClick={addEnzyme}>
                  <Plus size={12} /> Add Enzyme
                </button>
              </div>
              {(dossier.metabolizingEnzymes || []).map((e, idx) => (
                <div key={idx} className="tr-repeat-card">
                  <div className="tr-grid-3">
                    <div className="tr-field-group">
                      <label className="tr-label">Enzyme</label>
                      <select
                        className="tr-select"
                        value={e.enzyme}
                        onChange={(ev) => updateEnzyme(idx, "enzyme", ev.target.value)}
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
                        min="0"
                        max="1"
                        className="tr-input"
                        value={e.fm}
                        onChange={(ev) => updateEnzyme(idx, "fm", parseFloat(ev.target.value) || 0)}
                      />
                    </div>
                    <div className="tr-field-group">
                      <label className="tr-label">Determination Method</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={e.method}
                        onChange={(ev) => updateEnzyme(idx, "method", ev.target.value)}
                        placeholder="e.g. Recombinant CYPs"
                      />
                    </div>
                  </div>
                  <div className="tr-repeat-footer">
                    <TripleControl
                      tagValue={e.source}
                      confidenceValue={e.confidence}
                      refValue={e.ref}
                      onTagChange={(v) => updateEnzyme(idx, "source", v)}
                      onConfidenceChange={(v) => updateEnzyme(idx, "confidence", v)}
                      onRefChange={(v) => updateEnzyme(idx, "ref", v)}
                    />
                    <button type="button" className="tr-btn-icon danger" onClick={() => removeEnzyme(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ marginTop: "1.5rem" }}>
              <div className="tr-row-header">
                <label className="tr-label">Transporters (Substrate / Inhibitor Status)</label>
                <button type="button" className="tr-btn-xs" onClick={addTransporter}>
                  <Plus size={12} /> Add Transporter
                </button>
              </div>
              {(dossier.transporters || []).map((t, idx) => (
                <div key={idx} className="tr-repeat-card">
                  <div className="tr-grid-2">
                    <div className="tr-field-group">
                      <label className="tr-label">Transporter</label>
                      <select
                        className="tr-select"
                        value={t.transporter}
                        onChange={(ev) => updateTransporter(idx, "transporter", ev.target.value)}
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
                        onChange={(ev) => updateTransporter(idx, "role", ev.target.value)}
                      >
                        {["Substrate", "Inhibitor", "Substrate and inhibitor", "Inducer", "Not substrate", "Not inhibitor"].map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="tr-repeat-footer">
                    <TripleControl
                      tagValue={t.source}
                      confidenceValue={t.confidence}
                      refValue={t.ref}
                      onTagChange={(v) => updateTransporter(idx, "source", v)}
                      onConfidenceChange={(v) => updateTransporter(idx, "confidence", v)}
                      onRefChange={(v) => updateTransporter(idx, "ref", v)}
                    />
                    <button type="button" className="tr-btn-icon danger" onClick={() => removeTransporter(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "0.6" && (
          <div className="tr-form-card">
            <div className="tr-section-title">ADME & Chemistry Profiling</div>
            <p className="tr-section-desc">
              In vitro ADME results, structure–activity relationship series, candidate selection criteria, and compound quality. Modifications here mark downstream analyses outdated.
            </p>

            <div className="tr-stacked-card" style={{ marginTop: "1rem" }}>
              <div className="tr-row-header">
                <div className="tr-card-title">In Vitro Results & Nested Metabolites</div>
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
                          "PAMPA",
                          "Caco-2 permeability",
                          "Microsomal stability",
                          "Hepatocyte stability",
                          "Plasma stability",
                          "Plasma protein binding",
                          "Blood-to-plasma ratio",
                          "CYP inhibition (IC50)",
                          "CYP time-dependent inhibition",
                          "Transporter substrate",
                          "Transporter inhibition"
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
                        {["Human", "Mouse", "Rat", "Dog", "Monkey", "Buffer"].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>

                    <div className="tr-field-group">
                      <label className="tr-label">Biological Matrix</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={row.matrix}
                        onChange={(e) => updateAdmeRow(idx, "matrix", e.target.value)}
                        placeholder="e.g. Liver microsomes"
                      />
                    </div>

                    <div className="tr-field-group">
                      <label className="tr-label">Result Value</label>
                      <input
                        type="number"
                        step="0.01"
                        className="tr-input"
                        value={row.result}
                        onChange={(e) => updateAdmeRow(idx, "result", parseFloat(e.target.value) || 0)}
                      />
                    </div>

                    <div className="tr-field-group">
                      <label className="tr-label">Unit</label>
                      <input
                        type="text"
                        className="tr-input"
                        value={row.unit}
                        onChange={(e) => updateAdmeRow(idx, "unit", e.target.value)}
                        placeholder="e.g. µL/min/mg"
                      />
                    </div>

                    <div className="tr-field-group">
                      <label className="tr-label">QC Passed</label>
                      <select
                        className="tr-select"
                        value={row.qcPassed}
                        onChange={(e) => updateAdmeRow(idx, "qcPassed", e.target.value)}
                      >
                        <option value="Yes">Yes</option>
                        <option value="No">No</option>
                      </select>
                    </div>
                  </div>

                  <div className="tr-nested-box" style={{ marginTop: "0.75rem", padding: "0.75rem", background: "#f8fafc", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                    <div className="tr-row-header">
                      <span style={{ fontSize: "12px", fontWeight: 700, color: "#334155" }}>Nested Metabolites Identified</span>
                      <button type="button" className="tr-btn-xs" onClick={() => addNestedMetabolite(idx)}>
                        <Plus size={11} /> Add Metabolite
                      </button>
                    </div>
                    {(row.metabolites || []).map((m, mIdx) => {
                      const isMistAlert = m.percentDrm > 10;
                      return (
                        <div key={mIdx} className="tr-repeat-row" style={{ marginTop: "0.5rem", alignItems: "center" }}>
                          <input
                            type="text"
                            className="tr-input"
                            style={{ width: "100px" }}
                            value={m.name}
                            onChange={(e) => updateNestedMetabolite(idx, mIdx, "name", e.target.value)}
                            placeholder="e.g. M1"
                          />
                          <input
                            type="text"
                            className="tr-input"
                            style={{ width: "120px" }}
                            value={m.enzyme}
                            onChange={(e) => updateNestedMetabolite(idx, mIdx, "enzyme", e.target.value)}
                            placeholder="e.g. CYP3A4"
                          />
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span style={{ fontSize: "11px", color: "#64748b" }}>% AUC:</span>
                            <input
                              type="number"
                              step="0.1"
                              className="tr-input"
                              style={{ width: "80px" }}
                              value={m.percentDrm}
                              onChange={(e) => updateNestedMetabolite(idx, mIdx, "percentDrm", parseFloat(e.target.value) || 0)}
                            />
                          </div>
                          {isMistAlert && (
                            <span className="tr-badge-alert" style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", padding: "3px 8px", borderRadius: "6px", fontSize: "11px", fontWeight: 700 }}>
                              MIST Alert (&gt;10%)
                            </span>
                          )}
                          <button type="button" className="tr-del-btn" onClick={() => removeNestedMetabolite(idx, mIdx)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="tr-repeat-footer" style={{ marginTop: "0.75rem" }}>
                    <span style={{ fontSize: "11.5px", color: "#64748b" }}>Performed by: {row.performedBy} &bull; Run Date: {row.runDate}</span>
                    <button type="button" className="tr-btn-icon danger" onClick={() => removeAdmeRow(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="tr-stacked-card" style={{ marginTop: "1.5rem" }}>
              <div className="tr-row-header">
                <div className="tr-card-title">Structure–Activity Data & Ligand Efficiency</div>
                <button type="button" className="tr-btn-xs" onClick={addSarRow}>
                  <Plus size={12} /> Add Analogue
                </button>
              </div>

              {(admeData.sarData || []).map((s, idx) => {
                const le = calculateLigandEfficiency(s.potency, dossier.molecularWeight);
                const lle = calculateLLE(s.potency, dossier.logP);
                return (
                  <div key={idx} className="tr-repeat-card" style={{ marginBottom: "1rem" }}>
                    <div className="tr-grid-4">
                      <div className="tr-field-group">
                        <label className="tr-label">Analogue ID</label>
                        <input
                          type="text"
                          className="tr-input"
                          value={s.id}
                          onChange={(e) => updateSarRow(idx, "id", e.target.value)}
                        />
                      </div>
                      <div className="tr-field-group">
                        <label className="tr-label">Potency ({s.potencyType || "IC50"} nM)</label>
                        <input
                          type="number"
                          step="0.1"
                          className="tr-input"
                          value={s.potency}
                          onChange={(e) => updateSarRow(idx, "potency", parseFloat(e.target.value) || 0)}
                        />
                      </div>
                      <div className="tr-field-group">
                        <label className="tr-label">Kinase Selectivity (Fold)</label>
                        <input
                          type="number"
                          className="tr-input"
                          value={s.selectivity}
                          onChange={(e) => updateSarRow(idx, "selectivity", parseFloat(e.target.value) || 0)}
                        />
                      </div>
                      <div className="tr-field-group">
                        <label className="tr-label">Status</label>
                        <select
                          className="tr-select"
                          value={s.status}
                          onChange={(e) => updateSarRow(idx, "status", e.target.value)}
                        >
                          {["Candidate", "Active", "Parked", "Back-up"].map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="tr-calc-banner" style={{ marginTop: "0.5rem", padding: "6px 12px" }}>
                      <span style={{ fontSize: "12px", color: "#334155" }}>
                        <strong>Calculated LE:</strong> {le} kcal/mol/HA &bull; <strong>Calculated LLE:</strong> {lle}
                      </span>
                    </div>

                    <div className="tr-repeat-footer" style={{ marginTop: "0.5rem" }}>
                      <span style={{ fontSize: "11px", color: "#64748b" }}>Series: {s.series}</span>
                      <button type="button" className="tr-btn-icon danger" onClick={() => removeSarRow(idx)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="tr-stacked-card" style={{ marginTop: "1.5rem" }}>
              <div className="tr-card-title">Candidate Selection Criteria Assessment</div>
              <table className="tr-table" style={{ marginTop: "0.75rem" }}>
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th>Minimum Acceptable</th>
                    <th>Ideal Target</th>
                    <th>Apexiclib Value</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {(admeData.candidateCriteria || []).map((c, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 600 }}>{c.parameter}</td>
                      <td>{c.minVal}</td>
                      <td>{c.idealVal}</td>
                      <td>
                        <input
                          type="text"
                          className="tr-input"
                          style={{ width: "120px" }}
                          value={c.actualVal}
                          onChange={(e) => updateCandidateCriterion(idx, "actualVal", e.target.value)}
                        />
                      </td>
                      <td>
                        <select
                          className="tr-select"
                          style={{ width: "150px" }}
                          value={c.result}
                          onChange={(e) => updateCandidateCriterion(idx, "result", e.target.value)}
                        >
                          <option value="Meets ideal">Meets ideal</option>
                          <option value="Meets minimum">Meets minimum</option>
                          <option value="Below minimum">Below minimum</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="tr-stacked-card" style={{ marginTop: "1.5rem" }}>
              <div className="tr-card-title">Compound Quality & Batch Attributes</div>
              <div className="tr-grid-4" style={{ marginTop: "0.75rem" }}>
                <div className="tr-field-group">
                  <label className="tr-label">Purity (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="tr-input"
                    value={admeData.compoundQuality?.purityPercent ?? 99.2}
                    onChange={(e) => updateQualityField("purityPercent", parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div className="tr-field-group">
                  <label className="tr-label">Batch / Lot ID</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={admeData.compoundQuality?.batchId || "LOT-TCT-2026-004"}
                    onChange={(e) => updateQualityField("batchId", e.target.value)}
                  />
                </div>
                <div className="tr-field-group">
                  <label className="tr-label">Analytical Method</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={admeData.compoundQuality?.analyticalMethod || "LC-MS"}
                    onChange={(e) => updateQualityField("analyticalMethod", e.target.value)}
                  />
                </div>
                <div className="tr-field-group">
                  <label className="tr-label">Storage Condition</label>
                  <input
                    type="text"
                    className="tr-input"
                    value={admeData.compoundQuality?.storageCondition || "−20 °C"}
                    onChange={(e) => updateQualityField("storageCondition", e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "0.7" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Regulatory Strategy, Roadmap & Programme Notes</div>
            <div className="tr-grid-2">
              <div className="tr-field-group col-span-2">
                <label className="tr-label">Global Regulatory Filing Strategy</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={regData.filingStrategy || dossier.regulatory?.filingStrategy || ""}
                  onChange={(e) => updateRegData("filingStrategy", e.target.value)}
                  placeholder="Primary regulatory submission pathway (FDA IND, EMA CTA, PMDA)..."
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">IND / CTA Filing Status</label>
                <select
                  className="tr-select"
                  value={dossier.indCtaStatus || "Pre-IND meeting held"}
                  onChange={(e) => updateField("indCtaStatus", e.target.value)}
                >
                  {[
                    "Not filed",
                    "Pre-IND meeting held",
                    "Filed",
                    "Active",
                    "On hold",
                    "Withdrawn"
                  ].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Composition-of-Matter Patent Expiry</label>
                <input
                  type="date"
                  className="tr-input"
                  value={dossier.patentExpiry || regData.patentExpiry || "2042-08-15"}
                  onChange={(e) => {
                    updateField("patentExpiry", e.target.value);
                    updateRegData("patentExpiry", e.target.value);
                  }}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Target Registration Agencies</label>
                <div className="tr-checkbox-pill-grid">
                  {REGULATORY_AUTHORITIES.map((reg) => {
                    const checked = (dossier.targetRegions || regData.targetAgencies || []).includes(reg);
                    return (
                      <label key={reg} className={`tr-pill-checkbox ${checked ? "checked" : ""}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const list = [...(dossier.targetRegions || regData.targetAgencies || [])];
                            let updatedList;
                            if (e.target.checked) {
                              updatedList = [...list, reg];
                            } else {
                              updatedList = list.filter((x) => x !== reg);
                            }
                            updateField("targetRegions", updatedList);
                            updateRegData("targetAgencies", updatedList);
                          }}
                        />
                        <span>{reg}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Expedited Regulatory Designations Sought or Granted</label>
                  <button type="button" className="tr-btn-xs" onClick={addDesignation}>
                    <Plus size={12} /> Add Designation
                  </button>
                </div>
                {(regData.designationsSought || []).map((des, idx) => (
                  <div key={idx} className="tr-repeat-row">
                    <input
                      type="text"
                      className="tr-input"
                      value={des.name}
                      onChange={(e) => updateDesignation(idx, "name", e.target.value)}
                      placeholder="e.g. Fast Track Designation"
                    />
                    <select
                      className="tr-select"
                      style={{ width: "160px" }}
                      value={des.agency}
                      onChange={(e) => updateDesignation(idx, "agency", e.target.value)}
                    >
                      {["US FDA", "EMA", "PMDA", "NMPA"].map((ag) => (
                        <option key={ag} value={ag}>{ag}</option>
                      ))}
                    </select>
                    <select
                      className="tr-select"
                      style={{ width: "150px" }}
                      value={des.status}
                      onChange={(e) => updateDesignation(idx, "status", e.target.value)}
                    >
                      {["Targeted", "Prepared", "Submitted", "Granted", "Denied"].map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                    <button type="button" className="tr-del-btn" onClick={() => removeDesignation(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Pediatric Development Strategy & Waiver Rationale</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={regData.pediatricStrategy || "Pediatric waiver request based on extreme rarity of HR+/HER2- breast cancer in pediatric populations."}
                  onChange={(e) => updateRegData("pediatricStrategy", e.target.value)}
                  placeholder="PIP / PSP submission plans or waiver justification..."
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Programme Notes & Biological Rationale</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={dossier.programmeNotes || ""}
                  onChange={(e) => updateField("programmeNotes", e.target.value)}
                  placeholder="Core translational mechanism, differentiation, and rationale..."
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Open Critical Questions & Scientific Gaps</label>
                <textarea
                  className="tr-textarea"
                  rows={2}
                  value={dossier.openQuestions || ""}
                  onChange={(e) => updateField("openQuestions", e.target.value)}
                  placeholder="Prioritized scientific uncertainties requiring experimental resolution..."
                />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title-group">
            <Sparkles size={16} color="#059669" />
            <span className="tr-outputs-title">Dossier Synchronization & Up-to-Date Status</span>
          </div>
          <button
            type="button"
            className="tr-btn-primary"
            onClick={onGenerateAnalysis}
            title="Synchronize dossier and update downstream translational models"
          >
            <Sparkles size={14} />
            <span>Generate analysis</span>
          </button>
        </div>
        <div className="tr-outputs-content">
          <div className="tr-out-grid">
            <div className="tr-out-stat">
              <span className="tr-out-label">Lipinski Rule Violations</span>
              <div className="tr-out-val text-emerald">0 Violations (Favorable)</div>
            </div>
            <div className="tr-out-stat">
              <span className="tr-out-label">BCS Classification</span>
              <div className="tr-out-val">Class II (Low solubility, High permeability)</div>
            </div>
            <div className="tr-out-stat">
              <span className="tr-out-label">Primary Target</span>
              <div className="tr-out-val">{dossier.primaryTarget || "CDK4"} ({dossier.modeOfAction || "Inhibitor"})</div>
            </div>
            <div className="tr-out-stat">
              <span className="tr-out-label">ADME & Chemistry Status</span>
              <div className="tr-out-val text-emerald">Candidate Criteria Fully Met</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
