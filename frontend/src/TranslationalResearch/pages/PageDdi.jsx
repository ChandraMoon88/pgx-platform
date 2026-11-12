import React, { useState, useEffect } from "react";
import { Play, Sparkles, AlertTriangle, ShieldCheck } from "lucide-react";
import RunLogProgress from "../components/RunLogProgress";
import ResultToolbar from "../components/ResultToolbar";
import { MODULES_METADATA } from "../data/translationalData";
import { analyzeModule } from "../services/translationalApi";

const STRENGTH_PERCENT = {
  strong: 100,
  major: 100,
  moderate: 66,
  medium: 66,
  weak: 33,
  minor: 33,
  minimal: 10,
  none: 0,
  no: 0,
  unknown: 0
};

function LiabilityBar({ value, kind = "substrate" }) {
  const v = String(value || "").toLowerCase().trim();
  const width = STRENGTH_PERCENT[v] ?? 0;
  const isUnknown = !v || v === "unknown" || v === "none" || v === "no";

  return (
    <div className="tr-liability-cell">
      <div className={`tr-liability-bar ${kind} ${isUnknown ? "empty" : ""}`}>
        <div className="tr-liability-fill" style={{ width: `${width}%` }} />
      </div>
      <span className="tr-liability-text">{value || "—"}</span>
    </div>
  );
}

export default function PageDdi({
  dossier,
  result,
  onSaveResult,
  onDiscardResult
}) {
  const meta = MODULES_METADATA.ddi;
  const [subject, setSubject] = useState(() => dossier?.name || "Clopidogrel");
  const [comeds, setComeds] = useState(
    "omeprazole, pantoprazole, esomeprazole, atorvastatin, rosuvastatin, repaglinide, fluconazole, rifampicin"
  );
  const [question, setQuestion] = useState("");
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    if (dossier?.name && !subject) {
      setSubject(dossier.name);
    }
  }, [dossier?.name]);

  const handleApplyPreset = (p) => {
    setSubject(p.values.subject);
    setComeds(p.values.comeds);
  };

  const handleRunAnalysis = async () => {
    setIsRunning(true);
    const res = await analyzeModule("ddi", { subject, comeds, question }, dossier);
    onSaveResult("ddi", res);
    setIsRunning(false);
  };

  const data = result?.data;

  return (
    <div className="tr-module-page">
      <div className="tr-page-kicker">{meta.kicker}</div>
      <h1 className="tr-page-title">{meta.title}</h1>
      <p className="tr-page-lede">{meta.lede}</p>

      <div className="tr-presets-bar">
        <span className="tr-presets-label">
          <Sparkles size={14} color="#059669" />
          <span>Presets:</span>
        </span>
        <div className="tr-presets-buttons">
          {(meta.presets || []).map((p) => (
            <button
              key={p.label}
              type="button"
              className="tr-preset-btn"
              onClick={() => handleApplyPreset(p)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tr-card tr-form-card">
        <div className="tr-card-header">
          <h3>DDI Assessment Parameters</h3>
          <span className="tr-required-hint">* Indicates mandatory field</span>
        </div>

        <div className="tr-form-grid">
          <div className="tr-form-group col-span-3">
            <label htmlFor="ddi-subject">
              Subject compound <span className="tr-required-star">*</span>
            </label>
            <input
              id="ddi-subject"
              type="text"
              className="tr-input"
              placeholder="e.g. Clopidogrel"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />
          </div>

          <div className="tr-form-group col-span-3">
            <label htmlFor="ddi-comeds">Concomitant medicines</label>
            <input
              id="ddi-comeds"
              type="text"
              className="tr-input"
              placeholder="e.g. omeprazole, atorvastatin, rifampicin"
              value={comeds}
              onChange={(e) => setComeds(e.target.value)}
            />
            <span className="tr-field-hint">Comma-separated list of co-prescribed agents.</span>
          </div>

          <div className="tr-form-group col-span-6">
            <label htmlFor="ddi-question">Specific question (optional)</label>
            <textarea
              id="ddi-question"
              rows={2}
              className="tr-textarea"
              placeholder="e.g. Is a dedicated clinical DDI study with a strong CYP3A4 inhibitor required prior to Phase 2?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </div>
        </div>

        <div className="tr-form-actions">
          <button
            type="button"
            className="tr-btn-primary"
            disabled={isRunning || !subject.trim()}
            onClick={handleRunAnalysis}
          >
            <Play size={15} />
            <span>{isRunning ? "Running DDI Engine..." : "Run DDI assessment"}</span>
          </button>
        </div>
      </div>

      <RunLogProgress steps={meta.steps} isRunning={isRunning} model="gemini-1.5-pro" />

      {data && !isRunning && (
        <div className="tr-results-container">
          <ResultToolbar
            result={result}
            title="Drug–Drug Interaction Assessment"
            onExportJson={() => {
              const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `ddi_${subject.toLowerCase()}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onDiscard={() => onDiscardResult("ddi")}
          />

          {data.summary && (
            <div className="tr-abstract-card">
              <span className="tr-abstract-label">EXECUTIVE SUMMARY</span>
              <p>{data.summary}</p>
            </div>
          )}

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">2.1</span> Enzyme &amp; Transporter Liability Matrix
              </h2>
              <p className="tr-section-sub">
                Substrate, inhibition and induction profiles across major cytochrome P450 enzymes and membrane transporters.
              </p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Enzyme / Transporter</th>
                    <th>Substrate</th>
                    <th>Inhibitor</th>
                    <th>Inducer</th>
                    <th>Evidence Class</th>
                    <th>Mechanistic Note</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.enzyme_profile || []).map((row, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{row.enzyme}</td>
                      <td>
                        <LiabilityBar value={row.substrate} kind="substrate" />
                      </td>
                      <td>
                        <LiabilityBar value={row.inhibitor} kind="inhibitor" />
                      </td>
                      <td>
                        <LiabilityBar value={row.inducer} kind="inducer" />
                      </td>
                      <td>
                        <span className="tr-badge neutral">{row.evidence || "In vitro"}</span>
                      </td>
                      <td className="text-slate-600">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">2.2</span> Pairwise Interactions
              </h2>
              <p className="tr-section-sub">Exposure shift simulations and clinical recommendations with co-medications.</p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Co-medication</th>
                    <th>Expected Effect on Exposure</th>
                    <th>Mechanism</th>
                    <th>Severity</th>
                    <th>Clinical Recommendation</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.interactions || []).map((row, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{row.comed}</td>
                      <td>{row.effect}</td>
                      <td className="text-slate-600">{row.mechanism}</td>
                      <td>
                        <span className={`tr-level-badge ${String(row.severity).toLowerCase()}`}>
                          {row.severity}
                        </span>
                      </td>
                      <td>
                        <span className="tr-rec-text">{row.recommendation}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">2.3</span> Toxicity Risk in Combination
              </h2>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Risk Area</th>
                    <th>Combined Severity</th>
                    <th>Mechanism of Combined Toxicity</th>
                    <th>Clinical Risk Management</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.toxicity_risks || []).map((r, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{r.risk}</td>
                      <td>
                        <span className={`tr-level-badge ${String(r.severity).toLowerCase()}`}>
                          {r.severity}
                        </span>
                      </td>
                      <td className="text-slate-600">{r.mechanism}</td>
                      <td>{r.management}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">2.4</span> Combination Therapy Opportunities
              </h2>
              <p className="tr-section-sub">Synergistic combinations and oncology/cardiovascular combination partners.</p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Partner Drug</th>
                    <th>Indication</th>
                    <th>Mechanistic Rationale</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.combination_opportunities || []).map((c, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{c.partner}</td>
                      <td>{c.indication}</td>
                      <td>{c.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">2.5</span> Clinical Study Design &amp; Regulatory Notes
              </h2>
            </div>
            <div className="tr-cols-2">
              <div className="tr-notes-block">
                <h4>Study Recommendation</h4>
                <p className="tr-prose-text">{data.clinical_study_design || "Dedicated midazolam/strong CYP3A4 study recommended prior to Phase 3."}</p>
              </div>
              <div className="tr-notes-block">
                <h4>Regulatory Precedent</h4>
                <p className="tr-prose-text">{data.regulatory_notes || "Adheres to FDA Clinical Drug Interaction Guidance (2020) and EMA DDI Guidelines."}</p>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
