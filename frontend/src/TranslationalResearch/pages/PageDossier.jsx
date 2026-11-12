import React from "react";
import {
  Save,
  Trash2,
  ArrowRight
} from "lucide-react";

const MODALITY_OPTIONS = [
  "Small molecule",
  "Monoclonal antibody",
  "Antibody–drug conjugate",
  "Peptide",
  "Oligonucleotide",
  "Cell / gene therapy",
  "Other"
];

const STAGE_OPTIONS = [
  "Discovery",
  "Preclinical",
  "Phase 1",
  "Phase 2",
  "Phase 3",
  "Registration",
  "Marketed"
];

export default function PageDossier({
  dossier,
  results = {},
  onChangeDossier,
  onSaveDossier,
  onNavigateStep,
  onClearDossier
}) {
  const current = dossier || {};

  const handleFieldChange = (key, val) => {
    onChangeDossier({ ...current, [key]: val });
  };

  return (
    <div className="tr-dossier-layout">
      <div className="tr-dossier-main">
        <div className="tr-page-kicker">Compound Dossier · Module 00</div>
        <h1 className="tr-page-title">The compound dossier</h1>
        <p className="tr-page-lede">
          The anchor record for your programme. What you capture here seeds the target, DDI, DGI, PK/PD and safety analyses.
        </p>

        <div className="tr-card tr-form-card">
          <div className="tr-card-header">
            <h3>Compound Specifications</h3>
            <span className="tr-required-hint">* Indicates mandatory field</span>
          </div>

          <div className="tr-form-grid">
            <div className="tr-form-group col-span-3">
              <label htmlFor="dossier-name">
                Compound name <span className="tr-required-star">*</span>
              </label>
              <input
                id="dossier-name"
                type="text"
                className="tr-input"
                placeholder="e.g. Clopidogrel or TCT-2291"
                value={current.name || ""}
                onChange={(e) => handleFieldChange("name", e.target.value)}
                required
              />
            </div>

            <div className="tr-form-group col-span-3">
              <label htmlFor="dossier-code">Internal code</label>
              <input
                id="dossier-code"
                type="text"
                className="tr-input"
                placeholder="optional (e.g. TCT-482)"
                value={current.code || ""}
                onChange={(e) => handleFieldChange("code", e.target.value)}
              />
            </div>

            <div className="tr-form-group col-span-2">
              <label htmlFor="dossier-modality">Modality</label>
              <select
                id="dossier-modality"
                className="tr-select"
                value={current.modality || "Small molecule"}
                onChange={(e) => handleFieldChange("modality", e.target.value)}
              >
                {MODALITY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="tr-form-group col-span-2">
              <label htmlFor="dossier-stage">Development stage</label>
              <select
                id="dossier-stage"
                className="tr-select"
                value={current.stage || "Discovery"}
                onChange={(e) => handleFieldChange("stage", e.target.value)}
              >
                {STAGE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="tr-form-group col-span-2">
              <label htmlFor="dossier-class">Pharmacological class</label>
              <input
                id="dossier-class"
                type="text"
                className="tr-input"
                placeholder="e.g. P2Y12 inhibitor, CDK4/6 inhibitor"
                value={current.drugClass || ""}
                onChange={(e) => handleFieldChange("drugClass", e.target.value)}
              />
            </div>

            <div className="tr-form-group col-span-3">
              <label htmlFor="dossier-indication">Proposed indication</label>
              <input
                id="dossier-indication"
                type="text"
                className="tr-input"
                placeholder="e.g. Acute coronary syndrome; HR+/HER2− breast cancer"
                value={current.indication || ""}
                onChange={(e) => handleFieldChange("indication", e.target.value)}
              />
            </div>

            <div className="tr-form-group col-span-3">
              <label htmlFor="dossier-mechanism">Mechanism / target</label>
              <input
                id="dossier-mechanism"
                type="text"
                className="tr-input"
                placeholder="e.g. Irreversible P2Y12 ADP-receptor antagonist"
                value={current.mechanism || ""}
                onChange={(e) => handleFieldChange("mechanism", e.target.value)}
              />
            </div>

            <div className="tr-form-group col-span-6">
              <label htmlFor="dossier-metabolism">Known metabolism &amp; disposition</label>
              <textarea
                id="dossier-metabolism"
                rows={3}
                className="tr-textarea"
                placeholder="In vitro or clinical data you already have — enzymes, transporters, fm, inhibition signals…"
                value={current.metabolism || ""}
                onChange={(e) => handleFieldChange("metabolism", e.target.value)}
              />
            </div>

            <div className="tr-form-group col-span-6">
              <label htmlFor="dossier-notes">Programme notes</label>
              <textarea
                id="dossier-notes"
                rows={3}
                className="tr-textarea"
                placeholder="Planned combinations, target populations, open regulatory questions…"
                value={current.notes || ""}
                onChange={(e) => handleFieldChange("notes", e.target.value)}
              />
            </div>
          </div>

          <div className="tr-form-actions">
            <button
              type="button"
              className="tr-btn-primary"
              onClick={onSaveDossier}
            >
              <Save size={15} />
              <span>Save dossier</span>
            </button>

            <button
              type="button"
              className="tr-btn-secondary"
              onClick={() => {
                onSaveDossier();
                onNavigateStep("target");
              }}
            >
              <span>Save &amp; open Target &amp; Pathway</span>
              <ArrowRight size={15} />
            </button>

            <button
              type="button"
              className="tr-btn-outline danger"
              onClick={onClearDossier}
            >
              <Trash2 size={14} />
              <span>Clear everything</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
