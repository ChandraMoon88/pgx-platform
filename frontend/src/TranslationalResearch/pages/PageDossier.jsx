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
  UploadCloud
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
  calculateLipinskiViolations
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

  const addComboPartner = () => {
    updateField("combinationPartners", [
      ...(dossier.combinationPartners || []),
      { drugName: "", role: "Backbone" }
    ]);
  };

  const updateComboPartner = (index, key, val) => {
    const list = [...(dossier.combinationPartners || [])];
    list[index] = { ...list[index], [key]: val };
    updateField("combinationPartners", list);
  };

  const removeComboPartner = (index) => {
    updateField("combinationPartners", (dossier.combinationPartners || []).filter((_, i) => i !== index));
  };

  const addEnzyme = () => {
    updateField("metabolizingEnzymes", [
      ...(dossier.metabolizingEnzymes || []),
      { enzyme: ENZYMES[0], fm: 0.5, method: "Recombinant enzymes", source: "Measured at CRO", confidence: "High", ref: "" }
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
      { transporter: TRANSPORTERS[0], role: "Substrate", source: "Measured at CRO", confidence: "High", ref: "" }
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
      { name: "", formingEnzyme: "CYP3A4", activity: "Active", percentExposure: 5 }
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

  const isSmallMolecule = (dossier.modality || "").toLowerCase().includes("small molecule");
  const isBiologicOrOligo = ["antibody", "peptide", "oligonucleotide", "sirna", "mrna"].some((k) =>
    (dossier.modality || "").toLowerCase().includes(k)
  );

  return (
    <div className="tr-page-wrap">
      <div className="tr-page-header">
        <div className="tr-page-header-info">
          <div className="tr-page-badge">
            <FileText size={15} color="#059669" />
            <span>PAGE 1: COMPOUND DOSSIER (00)</span>
          </div>
          <h2 className="tr-page-title">Candidate & Compound Dossier</h2>
          <p className="tr-page-desc">
            Define primary identity, classification, physicochemical attributes, intended clinical use, and disposition summary once. Downstream analysis modules read directly from this dossier.
          </p>
        </div>

        <div className="tr-completeness-card">
          <div className="tr-comp-top">
            <span className="tr-comp-title">Dossier Completeness</span>
            <span className={`tr-comp-val ${completenessPercent === 100 ? "full" : ""}`}>
              {completenessPercent}%
            </span>
          </div>
          <div className="tr-comp-bar-bg">
            <div
              className={`tr-comp-bar-fill ${completenessPercent === 100 ? "full" : ""}`}
              style={{ width: `${completenessPercent}%` }}
            />
          </div>
          <div className="tr-comp-sub">
            {completedCount} of {requiredFields.length} mandatory core fields specified
          </div>
        </div>
      </div>

      <div className="tr-tab-bar">
        {[
          { id: "0.1", label: "0.1 Identity" },
          { id: "0.2", label: "0.2 Classification" },
          { id: "0.3", label: "0.3 Physicochemical" },
          { id: "0.4", label: "0.4 Intended Use" },
          { id: "0.5", label: "0.5 Disposition" },
          { id: "0.6", label: "0.6 Regulatory Status" },
          { id: "0.7", label: "0.7 Notes & Files" }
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
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="tr-field-group">
                <label className="tr-label">CAS Number (Pattern: XXXXXXX-XX-X)</label>
                <input
                  type="text"
                  className="tr-input"
                  value={dossier.casNumber || ""}
                  onChange={(e) => updateField("casNumber", e.target.value)}
                  placeholder="e.g. 1234567-89-0"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">InChIKey (27 characters)</label>
                <input
                  type="text"
                  className="tr-input font-mono"
                  value={dossier.inchiKey || ""}
                  maxLength={27}
                  onChange={(e) => updateField("inchiKey", e.target.value)}
                  placeholder="e.g. YNAVUWVOSKDBBP-UHFFFAOYSA-N"
                />
              </div>

              {isSmallMolecule && (
                <div className="tr-field-group col-span-2">
                  <label className="tr-label">SMILES (Validated small-molecule structure)</label>
                  <input
                    type="text"
                    className="tr-input font-mono"
                    value={dossier.smiles || ""}
                    onChange={(e) => updateField("smiles", e.target.value)}
                    placeholder="e.g. CC1=NC2=C(C=C(C=C2)N3CCN(CC3)C)N=C1..."
                  />
                </div>
              )}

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
                  onChange={(e) => updateField("molecularWeight", e.target.value ? Number(e.target.value) : "")}
                  placeholder="e.g. 472.63"
                />
              </div>

              {isBiologicOrOligo && (
                <div className="tr-field-group col-span-2">
                  <label className="tr-label">Sequence (Peptide / Antibody / Oligo)</label>
                  <textarea
                    className="tr-textarea font-mono"
                    rows={3}
                    value={dossier.sequence || ""}
                    onChange={(e) => updateField("sequence", e.target.value)}
                    placeholder="e.g. EVQLVESGGGLVKPGGSLRLSCAASGFTFSDY..."
                  />
                </div>
              )}

              <div className="tr-field-group">
                <label className="tr-label">Salt or Formulation Form</label>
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
                  ].map((s) => (
                    <option key={s} value={s}>{s}</option>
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
                  {[
                    "Achiral",
                    "Single enantiomer",
                    "Racemate",
                    "Diastereomer mixture",
                    "Unknown"
                  ].map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === "0.2" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Biological & Pharmacological Classification</div>
            <div className="tr-grid-2">
              <div className="tr-field-group">
                <label className="tr-label required">Therapeutic Modality *</label>
                <select
                  className="tr-select"
                  value={dossier.modality || ""}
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
                  value={dossier.developmentStage || ""}
                  onChange={(e) => updateField("developmentStage", e.target.value)}
                >
                  {DEVELOPMENT_STAGES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Therapeutic Area *</label>
                <select
                  className="tr-select"
                  value={dossier.therapeuticArea || ""}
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
                <label className="tr-label">ATC Code (Pattern: e.g. L01EF02)</label>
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
                  value={dossier.modeOfAction || ""}
                  onChange={(e) => updateField("modeOfAction", e.target.value)}
                >
                  {MODES_OF_ACTION.map((moa) => (
                    <option key={moa} value={moa}>{moa}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Primary Target (HGNC Gene Symbol) *</label>
                <input
                  type="text"
                  className="tr-input font-bold"
                  value={dossier.primaryTarget || ""}
                  onChange={(e) => updateField("primaryTarget", e.target.value.toUpperCase())}
                  placeholder="e.g. CDK4"
                />
                <span className="tr-hint">Linking target symbol feeds directly into Page 2 (Target & Pathway).</span>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Prodrug Classification</label>
                <select
                  className="tr-select"
                  value={dossier.isProdrug || "No"}
                  onChange={(e) => updateField("isProdrug", e.target.value)}
                >
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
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
                    placeholder="e.g. M1 Active Hydrolytic Ester"
                  />
                </div>
              )}

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Development Novelty</label>
                <select
                  className="tr-select"
                  value={dossier.novelty || "New chemical entity"}
                  onChange={(e) => updateField("novelty", e.target.value)}
                >
                  {[
                    "New chemical entity",
                    "New biological entity",
                    "New formulation",
                    "New indication for a known drug",
                    "Generic",
                    "Biosimilar"
                  ].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Secondary and Off-Targets</label>
                  <button type="button" className="tr-btn-xs" onClick={addSecondaryTarget}>
                    <Plus size={12} /> Add Off-Target
                  </button>
                </div>
                {(dossier.secondaryTargets || []).map((sec, idx) => (
                  <div key={idx} className="tr-repeat-row-multi">
                    <input
                      type="text"
                      className="tr-input"
                      placeholder="Gene Symbol (e.g. CDK6)"
                      value={sec.gene}
                      onChange={(e) => updateSecondaryTarget(idx, "gene", e.target.value)}
                    />
                    <input
                      type="text"
                      className="tr-input"
                      placeholder="Activity (e.g. 1.2)"
                      value={sec.activity}
                      onChange={(e) => updateSecondaryTarget(idx, "activity", e.target.value)}
                    />
                    <select
                      className="tr-select"
                      value={sec.unit}
                      onChange={(e) => updateSecondaryTarget(idx, "unit", e.target.value)}
                    >
                      <option value="nM">nM</option>
                      <option value="µM">µM</option>
                      <option value="% inh">% inh</option>
                    </select>
                    <TripleControl
                      compact
                      source={sec.source}
                      confidence={sec.confidence}
                      reference={sec.ref}
                      onChangeSource={(v) => updateSecondaryTarget(idx, "source", v)}
                      onChangeConfidence={(v) => updateSecondaryTarget(idx, "confidence", v)}
                      onChangeReference={(v) => updateSecondaryTarget(idx, "ref", v)}
                    />
                    <div className="tr-row-btns">
                      <button type="button" className="tr-dup-btn" onClick={() => duplicateSecondaryTarget(idx)} title="Duplicate">
                        <Copy size={13} />
                      </button>
                      <button type="button" className="tr-del-btn" onClick={() => removeSecondaryTarget(idx)} title="Delete">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "0.3" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Physicochemical Properties & Lipinski Profile</div>
            <div className="tr-grid-3">
              <div className="tr-field-group">
                <label className="tr-label">Calculated logP</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dossier.logP !== undefined ? dossier.logP : ""}
                  onChange={(e) => updateField("logP", e.target.value ? Number(e.target.value) : "")}
                  placeholder="e.g. 2.85"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">logD at pH 7.4</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dossier.logD74 !== undefined ? dossier.logD74 : ""}
                  onChange={(e) => updateField("logD74", e.target.value ? Number(e.target.value) : "")}
                  placeholder="e.g. 2.15"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">TPSA (Å²)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={dossier.tpsa !== undefined ? dossier.tpsa : ""}
                  onChange={(e) => updateField("tpsa", e.target.value ? Number(e.target.value) : "")}
                  placeholder="e.g. 68.4"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">H-Bond Donors (HBD)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={dossier.hbd !== undefined ? dossier.hbd : ""}
                  onChange={(e) => updateField("hbd", e.target.value ? Number(e.target.value) : "")}
                  placeholder="e.g. 2"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">H-Bond Acceptors (HBA)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={dossier.hba !== undefined ? dossier.hba : ""}
                  onChange={(e) => updateField("hba", e.target.value ? Number(e.target.value) : "")}
                  placeholder="e.g. 6"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Rotatable Bonds</label>
                <input
                  type="number"
                  className="tr-input"
                  value={dossier.rotatableBonds !== undefined ? dossier.rotatableBonds : ""}
                  onChange={(e) => updateField("rotatableBonds", e.target.value ? Number(e.target.value) : "")}
                  placeholder="e.g. 5"
                />
              </div>
            </div>

            <div className="tr-calc-banner">
              <div className="tr-calc-title">
                <Scale size={18} color={lipinski.complies ? "#059669" : "#dc2626"} />
                <span>Lipinski Rule of Five Compliance: {lipinski.complies ? "COMPLIANT (Oral Drug-like)" : "VIOLATIONS FLAGGED"}</span>
              </div>
              <div className="tr-calc-detail">
                Calculated violations: <strong>{lipinski.violations}</strong>.
                {lipinski.reasons.length > 0 ? ` (${lipinski.reasons.join(", ")})` : " Meets all four criteria (MW ≤ 500, logP ≤ 5, HBD ≤ 5, HBA ≤ 10)."}
              </div>
            </div>

            <div className="tr-sub-block">
              <div className="tr-row-header">
                <label className="tr-label">Ionization Constants (pKa)</label>
                <button type="button" className="tr-btn-xs" onClick={addPka}>
                  <Plus size={12} /> Add pKa
                </button>
              </div>
              {(dossier.pKaRows || []).map((p, idx) => (
                <div key={idx} className="tr-repeat-row-multi">
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="pKa value (e.g. 7.8)"
                    value={p.value}
                    onChange={(e) => updatePka(idx, "value", e.target.value)}
                  />
                  <select
                    className="tr-select"
                    value={p.type}
                    onChange={(e) => updatePka(idx, "type", e.target.value)}
                  >
                    <option value="Basic">Basic</option>
                    <option value="Acidic">Acidic</option>
                  </select>
                  <TripleControl
                    compact
                    source={p.source}
                    confidence={p.confidence}
                    reference={p.ref}
                    onChangeSource={(v) => updatePka(idx, "source", v)}
                    onChangeConfidence={(v) => updatePka(idx, "confidence", v)}
                    onChangeReference={(v) => updatePka(idx, "ref", v)}
                  />
                  <button type="button" className="tr-del-btn" onClick={() => removePka(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="tr-grid-2" style={{ marginTop: "1rem" }}>
              <div className="tr-field-group">
                <label className="tr-label">Aqueous Solubility (µg/mL)</label>
                <input
                  type="number"
                  className="tr-input"
                  value={dossier.solubilityUgmLEntry?.value || ""}
                  onChange={(e) =>
                    updateField("solubilityUgmLEntry", {
                      ...dossier.solubilityUgmLEntry,
                      value: Number(e.target.value)
                    })
                  }
                  placeholder="e.g. 145"
                />
                <div style={{ marginTop: "0.5rem" }}>
                  <TripleControl
                    compact
                    source={dossier.solubilityUgmLEntry?.source}
                    confidence={dossier.solubilityUgmLEntry?.confidence}
                    reference={dossier.solubilityUgmLEntry?.ref}
                    onChangeSource={(v) =>
                      updateField("solubilityUgmLEntry", { ...dossier.solubilityUgmLEntry, source: v })
                    }
                    onChangeConfidence={(v) =>
                      updateField("solubilityUgmLEntry", { ...dossier.solubilityUgmLEntry, confidence: v })
                    }
                    onChangeReference={(v) =>
                      updateField("solubilityUgmLEntry", { ...dossier.solubilityUgmLEntry, ref: v })
                    }
                  />
                </div>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Permeability (×10⁻⁶ cm/s)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={dossier.permeabilityEntry?.value || ""}
                  onChange={(e) =>
                    updateField("permeabilityEntry", {
                      ...dossier.permeabilityEntry,
                      value: Number(e.target.value)
                    })
                  }
                  placeholder="e.g. 14.5"
                />
                <div style={{ marginTop: "0.5rem" }}>
                  <TripleControl
                    compact
                    source={dossier.permeabilityEntry?.source}
                    confidence={dossier.permeabilityEntry?.confidence}
                    reference={dossier.permeabilityEntry?.ref}
                    onChangeSource={(v) =>
                      updateField("permeabilityEntry", { ...dossier.permeabilityEntry, source: v })
                    }
                    onChangeConfidence={(v) =>
                      updateField("permeabilityEntry", { ...dossier.permeabilityEntry, confidence: v })
                    }
                    onChangeReference={(v) =>
                      updateField("permeabilityEntry", { ...dossier.permeabilityEntry, ref: v })
                    }
                  />
                </div>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Efflux Ratio (P-gp / BCRP)</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dossier.effluxRatio || ""}
                  onChange={(e) => updateField("effluxRatio", e.target.value ? Number(e.target.value) : "")}
                  placeholder="e.g. 1.25"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">BCS Classification</label>
                <select
                  className="tr-select"
                  value={dossier.bcsClass || "II"}
                  onChange={(e) => updateField("bcsClass", e.target.value)}
                >
                  <option value="I">Class I (High Permeability, High Solubility)</option>
                  <option value="II">Class II (High Permeability, Low Solubility)</option>
                  <option value="III">Class III (Low Permeability, High Solubility)</option>
                  <option value="IV">Class IV (Low Permeability, Low Solubility)</option>
                  <option value="Not applicable (biologic)">Not applicable (biologic)</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === "0.4" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Intended Clinical Use & Therapeutic Context</div>
            <div className="tr-grid-2">
              <div className="tr-field-group col-span-2">
                <label className="tr-label required">Proposed Indication (MeSH / MONDO / ICD-11) *</label>
                <input
                  type="text"
                  className="tr-input font-bold"
                  value={dossier.proposedIndication || ""}
                  onChange={(e) => updateField("proposedIndication", e.target.value)}
                  placeholder="e.g. HR-positive, HER2-negative advanced or metastatic breast cancer"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Line of Therapy</label>
                <select
                  className="tr-select"
                  value={dossier.lineOfTherapy || "First line"}
                  onChange={(e) => updateField("lineOfTherapy", e.target.value)}
                >
                  {[
                    "Prevention",
                    "First line",
                    "Second line",
                    "Later line",
                    "Adjuvant",
                    "Maintenance",
                    "Rescue",
                    "Diagnostic"
                  ].map((l) => (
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
                  {[
                    "Single dose",
                    "Acute (days)",
                    "Short course (weeks)",
                    "Chronic (months to years)"
                  ].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label required">Route of Administration *</label>
                <select
                  className="tr-select"
                  value={dossier.route || ""}
                  onChange={(e) => updateField("route", e.target.value)}
                >
                  {ROUTES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Dosage Form</label>
                <select
                  className="tr-select"
                  value={dossier.dosageForm || ""}
                  onChange={(e) => updateField("dosageForm", e.target.value)}
                >
                  {DOSAGE_FORMS.map((df) => (
                    <option key={df} value={df}>{df}</option>
                  ))}
                </select>
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Planned Regimen & Projected Dosing</label>
                  <button type="button" className="tr-btn-xs" onClick={addRegimen}>
                    <Plus size={12} /> Add Regimen
                  </button>
                </div>
                {(dossier.plannedRegimen || []).map((reg, idx) => (
                  <div key={idx} className="tr-repeat-row-multi">
                    <input
                      type="text"
                      className="tr-input"
                      placeholder="Dose (e.g. 125)"
                      value={reg.doseNumber}
                      onChange={(e) => updateRegimen(idx, "doseNumber", e.target.value)}
                    />
                    <select
                      className="tr-select"
                      value={reg.unit}
                      onChange={(e) => updateRegimen(idx, "unit", e.target.value)}
                    >
                      <option value="mg">mg</option>
                      <option value="mg/kg">mg/kg</option>
                      <option value="mg/m²">mg/m²</option>
                      <option value="µg">µg</option>
                      <option value="IU">IU</option>
                    </select>
                    <select
                      className="tr-select"
                      value={reg.frequency}
                      onChange={(e) => updateRegimen(idx, "frequency", e.target.value)}
                    >
                      {FREQUENCIES.map((freq) => (
                        <option key={freq} value={freq}>{freq}</option>
                      ))}
                    </select>
                    <TripleControl
                      compact
                      source={reg.source}
                      confidence={reg.confidence}
                      reference={reg.ref}
                      onChangeSource={(v) => updateRegimen(idx, "source", v)}
                      onChangeConfidence={(v) => updateRegimen(idx, "confidence", v)}
                      onChangeReference={(v) => updateRegimen(idx, "ref", v)}
                    />
                    <button type="button" className="tr-del-btn" onClick={() => removeRegimen(idx)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="tr-field-group col-span-2">
                <div className="tr-row-header">
                  <label className="tr-label">Combination Partners</label>
                  <button type="button" className="tr-btn-xs" onClick={addComboPartner}>
                    <Plus size={12} /> Add Partner
                  </button>
                </div>
                {(dossier.combinationPartners || []).map((cp, idx) => (
                  <div key={idx} className="tr-repeat-row">
                    <input
                      type="text"
                      className="tr-input"
                      placeholder="Drug name (e.g. Letrozole)"
                      value={cp.drugName}
                      onChange={(e) => updateComboPartner(idx, "drugName", e.target.value)}
                    />
                    <select
                      className="tr-select"
                      value={cp.role}
                      onChange={(e) => updateComboPartner(idx, "role", e.target.value)}
                    >
                      <option value="Backbone">Backbone</option>
                      <option value="Add-on">Add-on</option>
                    </select>
                    <button type="button" className="tr-del-btn" onClick={() => removeComboPartner(idx)}>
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
            <div className="tr-section-title">Disposition & Preclinical Pharmacokinetics Summary</div>
            <div className="tr-grid-3">
              <div className="tr-field-group">
                <label className="tr-label">Plasma Protein Binding (%, 0-100)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  className="tr-input"
                  value={dossier.plasmaProteinBinding || ""}
                  onChange={(e) => updateField("plasmaProteinBinding", Number(e.target.value))}
                  placeholder="e.g. 88.5"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Blood-to-Plasma Ratio (&gt; 0)</label>
                <input
                  type="number"
                  step="0.01"
                  className="tr-input"
                  value={dossier.bloodToPlasmaRatio || ""}
                  onChange={(e) => updateField("bloodToPlasmaRatio", Number(e.target.value))}
                  placeholder="e.g. 0.95"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Terminal Half-life (h, &gt; 0)</label>
                <input
                  type="number"
                  step="0.1"
                  className="tr-input"
                  value={dossier.terminalHalfLifeHours || ""}
                  onChange={(e) => updateField("terminalHalfLifeHours", Number(e.target.value))}
                  placeholder="e.g. 26.5"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Systemic Clearance</label>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    type="number"
                    step="0.1"
                    className="tr-input"
                    value={dossier.clearanceValue || ""}
                    onChange={(e) => updateField("clearanceValue", Number(e.target.value))}
                    placeholder="e.g. 18.2"
                  />
                  <select
                    className="tr-select"
                    style={{ width: "110px" }}
                    value={dossier.clearanceUnit || "L/h"}
                    onChange={(e) => updateField("clearanceUnit", e.target.value)}
                  >
                    <option value="L/h">L/h</option>
                    <option value="mL/min">mL/min</option>
                    <option value="mL/min/kg">mL/min/kg</option>
                  </select>
                </div>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Volume of Distribution</label>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    type="number"
                    step="1"
                    className="tr-input"
                    value={dossier.volumeOfDistribution || ""}
                    onChange={(e) => updateField("volumeOfDistribution", Number(e.target.value))}
                    placeholder="e.g. 650"
                  />
                  <select
                    className="tr-select"
                    style={{ width: "90px" }}
                    value={dossier.volumeUnit || "L"}
                    onChange={(e) => updateField("volumeUnit", e.target.value)}
                  >
                    <option value="L">L</option>
                    <option value="L/kg">L/kg</option>
                  </select>
                </div>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Oral Bioavailability (%, 0-100)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  className="tr-input"
                  value={dossier.oralBioavailability || ""}
                  onChange={(e) => updateField("oralBioavailability", Number(e.target.value))}
                  placeholder="e.g. 64"
                />
              </div>

              <div className="tr-field-group">
                <label className="tr-label">Fraction Excreted Unchanged in Urine (fe %)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  className="tr-input"
                  value={dossier.fractionExcretedUrine || ""}
                  onChange={(e) => updateField("fractionExcretedUrine", Number(e.target.value))}
                  placeholder="e.g. 6.5"
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Perpetrator Potential Classification</label>
                <select
                  className="tr-select"
                  value={dossier.perpetratorPotential || "Not yet assessed"}
                  onChange={(e) => updateField("perpetratorPotential", e.target.value)}
                >
                  <option value="Not yet assessed">Not yet assessed</option>
                  <option value="None known">None known</option>
                  <option value="Inhibitor">Inhibitor (CYP/Transporter)</option>
                  <option value="Inducer">Inducer (PXR/CAR mRNA)</option>
                  <option value="Inhibitor and inducer">Inhibitor and inducer</option>
                </select>
              </div>
            </div>

            <div className="tr-sub-block">
              <div className="tr-row-header">
                <label className="tr-label">Metabolizing Enzymes & Fraction Metabolized (fm)</label>
                <button type="button" className="tr-btn-xs" onClick={addEnzyme}>
                  <Plus size={12} /> Add Enzyme
                </button>
              </div>
              {(dossier.metabolizingEnzymes || []).map((enz, idx) => (
                <div key={idx} className="tr-repeat-row-multi">
                  <select
                    className="tr-select"
                    value={enz.enzyme}
                    onChange={(e) => updateEnzyme(idx, "enzyme", e.target.value)}
                  >
                    {ENZYMES.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    className="tr-input"
                    placeholder="fm (0 - 1)"
                    value={enz.fm}
                    onChange={(e) => updateEnzyme(idx, "fm", Number(e.target.value))}
                  />
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Method / Study"
                    value={enz.method}
                    onChange={(e) => updateEnzyme(idx, "method", e.target.value)}
                  />
                  <TripleControl
                    compact
                    source={enz.source}
                    confidence={enz.confidence}
                    reference={enz.ref}
                    onChangeSource={(v) => updateEnzyme(idx, "source", v)}
                    onChangeConfidence={(v) => updateEnzyme(idx, "confidence", v)}
                    onChangeReference={(v) => updateEnzyme(idx, "ref", v)}
                  />
                  <button type="button" className="tr-del-btn" onClick={() => removeEnzyme(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="tr-sub-block">
              <div className="tr-row-header">
                <label className="tr-label">Transporters (Substrate / Inhibitor / Inducer)</label>
                <button type="button" className="tr-btn-xs" onClick={addTransporter}>
                  <Plus size={12} /> Add Transporter
                </button>
              </div>
              {(dossier.transporters || []).map((trans, idx) => (
                <div key={idx} className="tr-repeat-row-multi">
                  <select
                    className="tr-select"
                    value={trans.transporter}
                    onChange={(e) => updateTransporter(idx, "transporter", e.target.value)}
                  >
                    {TRANSPORTERS.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                  <select
                    className="tr-select"
                    value={trans.role}
                    onChange={(e) => updateTransporter(idx, "role", e.target.value)}
                  >
                    <option value="Substrate">Substrate</option>
                    <option value="Inhibitor">Inhibitor</option>
                    <option value="Inducer">Inducer</option>
                  </select>
                  <TripleControl
                    compact
                    source={trans.source}
                    confidence={trans.confidence}
                    reference={trans.ref}
                    onChangeSource={(v) => updateTransporter(idx, "source", v)}
                    onChangeConfidence={(v) => updateTransporter(idx, "confidence", v)}
                    onChangeReference={(v) => updateTransporter(idx, "ref", v)}
                  />
                  <button type="button" className="tr-del-btn" onClick={() => removeTransporter(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="tr-sub-block">
              <div className="tr-row-header">
                <label className="tr-label">Active & Circulating Metabolites</label>
                <button type="button" className="tr-btn-xs" onClick={addMetabolite}>
                  <Plus size={12} /> Add Metabolite
                </button>
              </div>
              {(dossier.activeMetabolites || []).map((m, idx) => (
                <div key={idx} className="tr-repeat-row">
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Name (e.g. M1)"
                    value={m.name}
                    onChange={(e) => updateMetabolite(idx, "name", e.target.value)}
                  />
                  <input
                    type="text"
                    className="tr-input"
                    placeholder="Forming Enzyme"
                    value={m.formingEnzyme}
                    onChange={(e) => updateMetabolite(idx, "formingEnzyme", e.target.value)}
                  />
                  <select
                    className="tr-select"
                    value={m.activity}
                    onChange={(e) => updateMetabolite(idx, "activity", e.target.value)}
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                    <option value="Toxic">Toxic</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                  <input
                    type="number"
                    step="0.1"
                    className="tr-input"
                    placeholder="% Exposure"
                    value={m.percentExposure}
                    onChange={(e) => updateMetabolite(idx, "percentExposure", Number(e.target.value))}
                  />
                  <button type="button" className="tr-del-btn" onClick={() => removeMetabolite(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "0.6" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Regulatory Designations & Target Authorities</div>
            <div className="tr-grid-2">
              <div className="tr-field-group col-span-2">
                <label className="tr-label">Regulatory Designations Granted or Sought</label>
                <div className="tr-checkbox-pill-grid">
                  {[
                    "Orphan",
                    "Fast track",
                    "Breakthrough",
                    "Priority review",
                    "Accelerated approval",
                    "PRIME",
                    "Conditional marketing authorisation",
                    "Paediatric designation",
                    "None"
                  ].map((des) => {
                    const checked = (dossier.designations || []).includes(des);
                    return (
                      <label key={des} className={`tr-pill-checkbox ${checked ? "checked" : ""}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const list = [...(dossier.designations || [])];
                            if (e.target.checked) {
                              updateField("designations", [...list, des]);
                            } else {
                              updateField("designations", list.filter((x) => x !== des));
                            }
                          }}
                        />
                        <span>{des}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="tr-field-group">
                <label className="tr-label">IND / CTA Filing Status</label>
                <select
                  className="tr-select"
                  value={dossier.indCtaStatus || "Not filed"}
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
                  value={dossier.patentExpiry || ""}
                  onChange={(e) => updateField("patentExpiry", e.target.value)}
                />
              </div>

              <div className="tr-field-group col-span-2">
                <label className="tr-label">Target Registration Regions</label>
                <div className="tr-checkbox-pill-grid">
                  {REGULATORY_AUTHORITIES.map((reg) => {
                    const checked = (dossier.targetRegions || []).includes(reg);
                    return (
                      <label key={reg} className={`tr-pill-checkbox ${checked ? "checked" : ""}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const list = [...(dossier.targetRegions || [])];
                            if (e.target.checked) {
                              updateField("targetRegions", [...list, reg]);
                            } else {
                              updateField("targetRegions", list.filter((x) => x !== reg));
                            }
                          }}
                        />
                        <span>{reg}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "0.7" && (
          <div className="tr-form-card">
            <div className="tr-section-title">Programme Notes, Strategic Hypotheses & Attachments</div>
            <div className="tr-field-group">
              <label className="tr-label">Programme Notes & Biological Rationale</label>
              <textarea
                className="tr-textarea"
                rows={3}
                value={dossier.programmeNotes || ""}
                onChange={(e) => updateField("programmeNotes", e.target.value)}
                placeholder="Core translational mechanism, differentiation, and rationale..."
              />
            </div>

            <div className="tr-field-group" style={{ marginTop: "1rem" }}>
              <label className="tr-label">Planned Combinations & Regimen Design</label>
              <textarea
                className="tr-textarea"
                rows={2}
                value={dossier.plannedCombinations || ""}
                onChange={(e) => updateField("plannedCombinations", e.target.value)}
                placeholder="Endocrine therapy, chemotherapy or immunotherapy synergy..."
              />
            </div>

            <div className="tr-field-group" style={{ marginTop: "1rem" }}>
              <label className="tr-label">Open Critical Questions & Gaps</label>
              <textarea
                className="tr-textarea"
                rows={2}
                value={dossier.openQuestions || ""}
                onChange={(e) => updateField("openQuestions", e.target.value)}
                placeholder="Preclinical questions that block candidate nomination or FIH protocol clearance..."
              />
            </div>

            <div className="tr-sub-block" style={{ marginTop: "1.2rem" }}>
              <div className="tr-row-header">
                <label className="tr-label">Attached Study Files & Reports</label>
                <span className="tr-hint">Accepted formats: PDF, DOCX, XLSX, CSV</span>
              </div>
              <div className="tr-upload-zone">
                <UploadCloud size={28} color="#059669" />
                <div style={{ fontWeight: 600, marginTop: "6px" }}>Attach Dossier Evidence Documents</div>
                <div style={{ fontSize: "0.8rem", color: "#64748b" }}>Drop files here or click to browse</div>
              </div>
              {(dossier.attachments || []).map((att, i) => (
                <div key={i} className="tr-att-row">
                  <FileText size={16} color="#059669" />
                  <span className="tr-att-name">{att.name}</span>
                  <span className="tr-att-meta">{att.size} &bull; {att.uploadDate}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="tr-outputs-panel">
        <div className="tr-outputs-header">
          <div className="tr-outputs-title">
            <Sparkles size={18} color="#059669" />
            <span>Dossier Outputs & Integration Summary</span>
          </div>
          <button
            type="button"
            className="tr-btn-primary"
            onClick={onGenerateAnalysis}
            disabled={completenessPercent < 75}
          >
            <span>Generate Analysis</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="tr-outputs-grid">
          <div className="tr-out-card">
            <div className="tr-out-lbl">Core Status</div>
            <div className="tr-out-val">
              {completenessPercent === 100 ? "Ready for Nonclinical Modelling" : "Pending Core Fields"}
            </div>
            <div className="tr-out-sub">
              {completedCount} / {requiredFields.length} mandatory variables locked
            </div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Lipinski Oral Drug-Likeness</div>
            <div className={`tr-out-val ${lipinski.complies ? "text-emerald" : "text-amber"}`}>
              {lipinski.complies ? "Pass (Ro5 Compliant)" : "Fail / Borderline"}
            </div>
            <div className="tr-out-sub">
              MW: {dossier.molecularWeight || "—"} Da | logP: {dossier.logP || "—"}
            </div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">BCS Classification</div>
            <div className="tr-out-val">Class {dossier.bcsClass || "II"}</div>
            <div className="tr-out-sub">
              Permeability: {dossier.permeabilityEntry?.value || "—"} | Sol: {dossier.solubilityUgmLEntry?.value || "—"} µg/mL
            </div>
          </div>

          <div className="tr-out-card">
            <div className="tr-out-lbl">Primary Clearance Route</div>
            <div className="tr-out-val">
              {dossier.metabolizingEnzymes?.[0]?.enzyme || "CYP3A4"} (fm {dossier.metabolizingEnzymes?.[0]?.fm || 0.82})
            </div>
            <div className="tr-out-sub">
              CL: {dossier.clearanceValue || "—"} {dossier.clearanceUnit || "L/h"} | t½: {dossier.terminalHalfLifeHours || "—"} h
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
