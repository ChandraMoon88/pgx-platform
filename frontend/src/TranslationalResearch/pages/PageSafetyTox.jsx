import React, { useState, useEffect } from "react";
import { Play } from "lucide-react";
import RunLogProgress from "../components/RunLogProgress";
import ResultToolbar from "../components/ResultToolbar";
import { MODULES_METADATA } from "../data/translationalData";
import { analyzeModule } from "../services/translationalApi";

const RISK_LEVELS = {
  high: 3,
  moderate: 2,
  medium: 2,
  low: 1,
  minimal: 0,
  none: 0
};

export default function PageSafetyTox({
  dossier,
  result,
  onSaveResult,
  onDiscardResult
}) {
  const meta = MODULES_METADATA.safety;
  const [compound, setCompound] = useState(() => dossier?.name || "");
  const [concern, setConcern] = useState("");
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    if (dossier?.name && !compound) {
      setCompound(dossier.name);
    }
  }, [dossier?.name]);

  const handleRunAnalysis = async () => {
    if (!compound.trim()) {
      alert("Compound name is a mandatory field (e.g. Clopidogrel).");
      return;
    }
    setIsRunning(true);
    const res = await analyzeModule("safety", { compound, concern }, dossier);
    onSaveResult("safety", res);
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
          <h3>Toxicology &amp; Safety Parameters</h3>
          <span className="tr-required-hint">* Indicates mandatory field</span>
        </div>

        <div className="tr-form-grid">
          <div className="tr-form-group col-span-3">
            <label htmlFor="safety-compound">
              Compound <span className="tr-required-star">*</span>
            </label>
            <input
              id="safety-compound"
              type="text"
              className="tr-input"
              placeholder="e.g. Clopidogrel"
              value={compound}
              onChange={(e) => setCompound(e.target.value)}
              required
            />
          </div>

          <div className="tr-form-group col-span-3">
            <label htmlFor="safety-concern">Specific concern (optional)</label>
            <input
              id="safety-concern"
              type="text"
              className="tr-input"
              placeholder="e.g. Bleeding risk in elderly; hepatotoxicity"
              value={concern}
              onChange={(e) => setConcern(e.target.value)}
            />
          </div>
        </div>

        <div className="tr-form-actions">
          <button
            type="button"
            className="tr-btn-primary"
            disabled={isRunning || !compound.trim()}
            onClick={handleRunAnalysis}
          >
            <Play size={15} />
            <span>{isRunning ? "Screening Organ Systems..." : "Run safety screen"}</span>
          </button>
        </div>
      </div>

      <RunLogProgress steps={meta.steps} isRunning={isRunning} />

      {data && !isRunning && (
        <div className="tr-results-container">
          <ResultToolbar
            result={result}
            title="Safety Signals & Toxicity Screening"
            onExportJson={() => {
              const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `safety_${compound.toLowerCase()}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onDiscard={() => onDiscardResult("safety")}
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
                <span className="tr-section-num">5.1</span> Organ-System Risk
              </h2>
              <p className="tr-section-sub">Four-segment meter: minimal · low · moderate · high liability.</p>
            </div>
            <div className="tr-organs-grid">
              {(data.organ_risk || []).map((o, idx) => {
                const score = RISK_LEVELS[String(o.risk).toLowerCase()] ?? 0;
                return (
                  <div key={idx} className="tr-organ-card" data-risk={score}>
                    <div className="tr-organ-name">{o.organ}</div>
                    <div className="tr-organ-meter">
                      <span className={`tr-meter-segment ${score >= 0 ? "filled level-0" : ""}`} />
                      <span className={`tr-meter-segment ${score >= 1 ? "filled level-1" : ""}`} />
                      <span className={`tr-meter-segment ${score >= 2 ? "filled level-2" : ""}`} />
                      <span className={`tr-meter-segment ${score >= 3 ? "filled level-3" : ""}`} />
                    </div>
                    <div className={`tr-organ-risk-text level-${score}`}>{o.risk}</div>
                    <div className="tr-organ-rationale">{o.rationale}</div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">5.2</span> Adverse-Event Signals
              </h2>
              <p className="tr-section-sub">Documented clinical adverse events and toxicity signals.</p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Adverse Event &amp; SOC</th>
                    <th>Reported Frequency</th>
                    <th>Clinical Severity</th>
                    <th>Pathological Mechanism</th>
                    <th>Evidence Quality</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.signals || []).map((s, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">
                        {s.event}
                        {s.soc && <span className="tr-sub-label">{s.soc}</span>}
                      </td>
                      <td className="font-mono text-slate-700">{s.frequency}</td>
                      <td>
                        <span className={`tr-level-badge ${String(s.severity).toLowerCase()}`}>
                          {s.severity}
                        </span>
                      </td>
                      <td className="text-slate-600">{s.mechanism}</td>
                      <td>
                        <span className="tr-badge neutral">{s.evidence}</span>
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
                <span className="tr-section-num">5.3</span> Class Effects &amp; Warnings
              </h2>
            </div>
            <div className="tr-cols-2">
              <div className="tr-notes-block">
                <h4>Pharmacological Class Effects</h4>
                <ul className="tr-bullet-list">
                  {(Array.isArray(data.class_effects) ? data.class_effects : [data.class_effects]).filter(Boolean).map((ce, idx) => (
                    <li key={idx}>{ce}</li>
                  ))}
                </ul>
              </div>
              <div className="tr-notes-block">
                <h4>Boxed Warnings &amp; Precautions</h4>
                <ul className="tr-bullet-list">
                  {(Array.isArray(data.warnings) ? data.warnings : [data.warnings]).filter(Boolean).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">5.4</span> Clinical Monitoring
              </h2>
              <p className="tr-section-sub">Laboratory monitoring schedule and clinical action triggers.</p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Clinical Parameter</th>
                    <th>Monitoring Frequency</th>
                    <th>Action Trigger &amp; Threshold</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.monitoring || []).map((m, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{m.parameter}</td>
                      <td>{m.frequency}</td>
                      <td className="text-slate-700">{m.trigger}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">5.5</span> Recommended Nonclinical Work
              </h2>
            </div>
            <div className="tr-notes-block full">
              <ul className="tr-bullet-list">
                {(Array.isArray(data.nonclinical_studies)
                  ? data.nonclinical_studies
                  : [data.nonclinical_studies]
                ).filter(Boolean).map((ns, idx) => (
                  <li key={idx}>{ns}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
