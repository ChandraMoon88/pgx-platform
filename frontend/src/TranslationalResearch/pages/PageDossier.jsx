import React from "react";
import {
  FileText,
  Save,
  Trash2,
  ArrowRight,
  CheckCircle,
  Clock,
  Sparkles,
  Layers,
  Dna,
  ShieldAlert,
  Activity,
  Award
} from "lucide-react";
import { DOSSIER_PRESETS } from "../data/translationalData";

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

const MODULE_STATUS_ITEMS = [
  { id: "target", no: "01", title: "Target & pathway", icon: Layers },
  { id: "ddi", no: "02", title: "Drug–drug interaction", icon: FileText },
  { id: "dgi", no: "03", title: "Drug–gene interaction", icon: Dna },
  { id: "pkpd", no: "04", title: "PK / PD", icon: Activity },
  { id: "safety", no: "05", title: "Safety & toxicity", icon: ShieldAlert },
  { id: "report", no: "06", title: "Integrated research report", icon: Award }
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

  const handleApplyPreset = (preset) => {
    onChangeDossier(preset.values);
  };

  return (
    <div className="tr-dossier-layout">
      <div className="tr-dossier-main">
        <div className="tr-page-kicker">Compound Dossier · Module 00</div>
        <h1 className="tr-page-title">The compound dossier</h1>
        <p className="tr-page-lede">
          The anchor record for your programme. What you capture here seeds the target, DDI, DGI, PK/PD and safety analyses.
        </p>

        <div className="tr-presets-bar">
          <span className="tr-presets-label">
            <Sparkles size={14} color="#059669" />
            <span>Load reference preset:</span>
          </span>
          <div className="tr-presets-buttons">
            {DOSSIER_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={`tr-preset-btn ${current.name === p.values.name ? "active" : ""}`}
                onClick={() => handleApplyPreset(p)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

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
                onNavigateStep("ddi");
              }}
            >
              <span>Save &amp; open DDI</span>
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

      <aside className="tr-dossier-sidebar">
        <div className="tr-card tr-status-card">
          <div className="tr-card-header">
            <h4>Analysis Status</h4>
            <span className="tr-status-count">
              {Object.keys(results).length} of 6 ready
            </span>
          </div>
          <div className="tr-status-list">
            {MODULE_STATUS_ITEMS.map((item) => {
              const res = results[item.id];
              const Icon = item.icon;
              return (
                <div
                  key={item.id}
                  className={`tr-status-item ${res ? "completed" : "pending"}`}
                  onClick={() => onNavigateStep(item.id)}
                >
                  <div className="tr-status-item-left">
                    <span className="tr-status-num">{item.no}</span>
                    <Icon size={14} className="tr-status-icon" />
                    <span className="tr-status-name">{item.title}</span>
                  </div>
                  <div className="tr-status-item-right">
                    {res ? (
                      <span className="tr-status-done-badge">
                        <CheckCircle size={12} />
                        <span>Ready</span>
                      </span>
                    ) : (
                      <span className="tr-status-pending-badge">
                        <Clock size={12} />
                        <span>Pending</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="tr-card tr-connect-card">
          <div className="tr-card-header">
            <h4>How This Platform Connects</h4>
          </div>
          <div className="tr-connect-body">
            <p>
              TECTUM integrates disease biology, in vitro metabolism, clinical pharmacogenomics, and toxicity into a coherent research dossier:
            </p>
            <ul className="tr-connect-list">
              <li>
                <strong>Target (01):</strong> Indication ontology &amp; competitive landscape.
              </li>
              <li>
                <strong>DDI (02):</strong> Cytochrome liability &amp; pairwise co-medication exposure shifts.
              </li>
              <li>
                <strong>DGI (03):</strong> CPIC/DPWG guideline matching &amp; allele frequencies.
              </li>
              <li>
                <strong>PK/PD (04):</strong> 1-compartment oral absorption and accumulation modeling.
              </li>
              <li>
                <strong>Safety (05):</strong> Multi-organ risk meters &amp; adverse signal profiling.
              </li>
              <li>
                <strong>Report (06):</strong> 3×3 risk register, evidence map &amp; next steps.
              </li>
            </ul>
          </div>
        </div>
      </aside>
    </div>
  );
}
