import React, { useState, useEffect } from "react";
import { Play, Sparkles } from "lucide-react";
import RunLogProgress from "../components/RunLogProgress";
import ResultToolbar from "../components/ResultToolbar";
import { MODULES_METADATA } from "../data/translationalData";
import { analyzeModule } from "../services/translationalApi";

const FOCUS_OPTIONS = [
  "general landscape",
  "novel / under-explored targets",
  "competitive compound landscape",
  "genetic validation evidence",
  "biomarker strategy"
];

export default function PageTargetPathway({
  dossier,
  result,
  onSaveResult,
  onDiscardResult
}) {
  const meta = MODULES_METADATA.target;
  const [disease, setDisease] = useState(() => dossier?.indication || "");
  const [target, setTarget] = useState("");
  const [focus, setFocus] = useState("general landscape");
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    if (dossier?.indication && !disease) {
      setDisease(dossier.indication);
    }
  }, [dossier?.indication]);

  const handleRunAnalysis = async () => {
    if (!disease.trim()) {
      alert("Disease / therapeutic area is a mandatory field. Please enter an indication (e.g. Acute coronary syndrome).");
      return;
    }
    setIsRunning(true);
    const res = await analyzeModule("target", { disease, target, focus }, dossier);
    onSaveResult("target", res);
    setIsRunning(false);
  };

  const data = result?.data;

  return (
    <div className="tr-module-page">
      <div className="tr-page-kicker">{meta.kicker}</div>
      <h1 className="tr-page-title">{meta.title}</h1>
      <p className="tr-page-lede">{meta.lede}</p>

      <div className="tr-card tr-form-card">
        <div className="tr-card-header">
          <h3>Target Landscape Parameters</h3>
          <span className="tr-required-hint">* Indicates mandatory field</span>
        </div>

        <div className="tr-form-grid">
          <div className="tr-form-group col-span-3">
            <label htmlFor="target-disease">
              Disease / therapeutic area <span className="tr-required-star">*</span>
            </label>
            <input
              id="target-disease"
              type="text"
              className="tr-input"
              placeholder="e.g. Acute coronary syndrome"
              value={disease}
              onChange={(e) => setDisease(e.target.value)}
              required
            />
          </div>

          <div className="tr-form-group col-span-3">
            <label htmlFor="target-target">Target or gene (optional)</label>
            <input
              id="target-target"
              type="text"
              className="tr-input"
              placeholder="e.g. P2RY12"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </div>

          <div className="tr-form-group col-span-6">
            <label htmlFor="target-focus">Analytical focus</label>
            <select
              id="target-focus"
              className="tr-select"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
            >
              {FOCUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="tr-form-actions">
          <button
            type="button"
            className="tr-btn-primary"
            disabled={isRunning || !disease.trim()}
            onClick={handleRunAnalysis}
          >
            <Play size={15} />
            <span>{isRunning ? "Analysing Target Biology..." : "Run target landscape"}</span>
          </button>
        </div>
      </div>

      <RunLogProgress steps={meta.steps} isRunning={isRunning} />

      {data && !isRunning && (
        <div className="tr-results-container">
          <ResultToolbar
            result={result}
            title="Target & Pathway Landscape"
            onExportJson={() => {
              const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `target_pathway_${(dossier?.name || "compound").toLowerCase()}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onDiscard={() => onDiscardResult("target")}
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
                <span className="tr-section-num">1.1</span> Candidate Targets
              </h2>
              <p className="tr-section-sub">
                Validation reflects the strongest available evidence class; druggability is a qualitative tractability call.
              </p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Gene &amp; Protein</th>
                    <th>Role in Disease</th>
                    <th>Biological Pathway</th>
                    <th>Validation Level</th>
                    <th>Druggability</th>
                    <th>Clinical Note</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.targets || []).map((t, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">
                        {t.gene}
                        {t.protein && <span className="tr-sub-label">{t.protein}</span>}
                      </td>
                      <td>{t.role}</td>
                      <td className="text-slate-600">{t.pathway}</td>
                      <td>
                        <span className="tr-badge neutral">{t.validation}</span>
                      </td>
                      <td>
                        <span className={`tr-level-badge ${String(t.druggability).toLowerCase()}`}>
                          {t.druggability}
                        </span>
                      </td>
                      <td className="text-slate-600">{t.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">1.2</span> Biological Pathways
              </h2>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Pathway Name</th>
                    <th>Disease Relevance</th>
                    <th>Key Biological Nodes</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.pathways || []).map((p, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{p.name}</td>
                      <td>{p.relevance}</td>
                      <td className="font-mono text-xs text-slate-700">
                        {Array.isArray(p.nodes) ? p.nodes.join(" · ") : p.nodes}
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
                <span className="tr-section-num">1.3</span> Existing &amp; Investigational Compounds
              </h2>
              <p className="tr-section-sub">Competitive &amp; mechanistic landscape for indication.</p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Compound</th>
                    <th>Regulatory Status</th>
                    <th>Mechanism of Action</th>
                    <th>Development Note</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.compounds || []).map((c, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{c.name}</td>
                      <td>
                        <span className="tr-badge info">{c.status}</span>
                      </td>
                      <td>{c.mechanism}</td>
                      <td className="text-slate-600">{c.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">1.4</span> Unmet Need &amp; Open Questions
              </h2>
            </div>
            <div className="tr-cols-2">
              <div className="tr-notes-block">
                <h4>Unmet Needs</h4>
                <ul className="tr-bullet-list">
                  {(data.unmet_needs || []).map((un, idx) => (
                    <li key={idx}>{un}</li>
                  ))}
                </ul>
              </div>
              <div className="tr-notes-block">
                <h4>Open Questions</h4>
                <ul className="tr-bullet-list">
                  {(data.open_questions || []).map((oq, idx) => (
                    <li key={idx}>{oq}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
