import React, { useState, useEffect } from "react";
import { Play, Sparkles, Dna, ArrowRight } from "lucide-react";
import RunLogProgress from "../components/RunLogProgress";
import ResultToolbar from "../components/ResultToolbar";
import { MODULES_METADATA } from "../data/translationalData";
import { analyzeModule } from "../services/translationalApi";

const POPULATION_OPTIONS = [
  "global",
  "South Asian",
  "East Asian",
  "European",
  "African / African American",
  "Latin American",
  "Middle Eastern",
  "Oceanian"
];

const parsePct = (v) => {
  const m = String(v || "").match(/([\d.]+)\s*%/);
  if (m) return Math.min(100, parseFloat(m[1]));
  const f = parseFloat(v);
  return isFinite(f) ? (f <= 1 ? f * 100 : Math.min(100, f)) : 0;
};

export default function PageDgi({
  dossier,
  result,
  onSaveResult,
  onDiscardResult
}) {
  const meta = MODULES_METADATA.dgi;
  const [drug, setDrug] = useState(() => dossier?.name || "Clopidogrel");
  const [genes, setGenes] = useState("CYP2C19");
  const [population, setPopulation] = useState("global");
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    if (dossier?.name && !drug) {
      setDrug(dossier.name);
    }
  }, [dossier?.name]);

  const handleApplyPreset = (p) => {
    setDrug(p.values.drug);
    setGenes(p.values.genes);
    setPopulation(p.values.population || "global");
  };

  const handleRunAnalysis = async () => {
    setIsRunning(true);
    const res = await analyzeModule("dgi", { drug, genes, population }, dossier);
    onSaveResult("dgi", res);
    setIsRunning(false);
  };

  const data = result?.data;
  const lead = (data?.associations || [])[0];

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
          <h3>Pharmacogenomic Parameters</h3>
          <span className="tr-required-hint">* Indicates mandatory field</span>
        </div>

        <div className="tr-form-grid">
          <div className="tr-form-group col-span-2">
            <label htmlFor="dgi-drug">
              Drug / Compound <span className="tr-required-star">*</span>
            </label>
            <input
              id="dgi-drug"
              type="text"
              className="tr-input"
              placeholder="e.g. Clopidogrel"
              value={drug}
              onChange={(e) => setDrug(e.target.value)}
              required
            />
          </div>

          <div className="tr-form-group col-span-2">
            <label htmlFor="dgi-genes">Gene(s) of focus (optional)</label>
            <input
              id="dgi-genes"
              type="text"
              className="tr-input"
              placeholder="e.g. CYP2C19, CYP2C9, VKORC1"
              value={genes}
              onChange={(e) => setGenes(e.target.value)}
            />
          </div>

          <div className="tr-form-group col-span-2">
            <label htmlFor="dgi-pop">Focus population</label>
            <select
              id="dgi-pop"
              className="tr-select"
              value={population}
              onChange={(e) => setPopulation(e.target.value)}
            >
              {POPULATION_OPTIONS.map((opt) => (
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
            disabled={isRunning || !drug.trim()}
            onClick={handleRunAnalysis}
          >
            <Play size={15} />
            <span>{isRunning ? "Interrogating PGx Evidence..." : "Run DGI assessment"}</span>
          </button>
        </div>
      </div>

      <RunLogProgress steps={meta.steps} isRunning={isRunning} model="gemini-1.5-pro" />

      {data && !isRunning && (
        <div className="tr-results-container">
          <ResultToolbar
            result={result}
            title="Drug–Gene Interaction Assessment"
            onExportJson={() => {
              const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `dgi_${drug.toLowerCase()}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onDiscard={() => onDiscardResult("dgi")}
          />

          {data.summary && (
            <div className="tr-abstract-card">
              <span className="tr-abstract-label">EXECUTIVE SUMMARY</span>
              <p>{data.summary}</p>
            </div>
          )}

          {lead && (
            <div className="tr-lead-flow-card">
              <div className="tr-lead-flow-header">
                <Dna size={16} color="#059669" />
                <span>3.1 Lead Pharmacogenomic Association Flow</span>
              </div>
              <div className="tr-flow-step-grid">
                <div className="tr-flow-node">
                  <span className="tr-node-label">SUBJECT DRUG</span>
                  <strong className="tr-node-val">{drug}</strong>
                </div>
                <ArrowRight size={16} className="tr-flow-arrow" />
                <div className="tr-flow-node highlight">
                  <span className="tr-node-label">TARGET PHARMACOGENE</span>
                  <strong className="tr-node-val">{lead.gene}</strong>
                </div>
                <ArrowRight size={16} className="tr-flow-arrow" />
                <div className="tr-flow-node">
                  <span className="tr-node-label">KEY VARIANTS</span>
                  <strong className="tr-node-val">{lead.variant || "*2, *3 loss-of-function"}</strong>
                </div>
                <ArrowRight size={16} className="tr-flow-arrow" />
                <div className="tr-flow-node alert">
                  <span className="tr-node-label">CLINICAL EFFECT</span>
                  <strong className="tr-node-val">{lead.effect || "Reduced efficacy / Bioactivation failure"}</strong>
                </div>
              </div>
            </div>
          )}

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">3.2</span> Drug–Gene Associations
              </h2>
              <p className="tr-section-sub">CPIC and PharmGKB annotated gene associations and evidence levels.</p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Gene</th>
                    <th>Variant / Star-Allele</th>
                    <th>Evidence Level</th>
                    <th>Clinical Effect</th>
                    <th>Guideline Source</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.associations || []).map((a, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900 font-mono">{a.gene}</td>
                      <td className="font-mono">{a.variant}</td>
                      <td>
                        <span className="tr-badge success">{a.level || "Level 1A"}</span>
                      </td>
                      <td>{a.effect}</td>
                      <td className="text-slate-600">{a.guideline}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">3.3</span> Phenotype-Guided Dosing
              </h2>
              <p className="tr-section-sub">Clinical actionability matrix by metabolizer status.</p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Metabolizer Phenotype</th>
                    <th>Pharmacokinetic Implication</th>
                    <th>Dosing Recommendation</th>
                    <th>Alternative Agent</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.phenotype_dosing || []).map((pd, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-slate-900">{pd.phenotype}</td>
                      <td>{pd.implication}</td>
                      <td>
                        <span className="tr-rec-text">{pd.recommendation}</span>
                      </td>
                      <td className="text-emerald-800 font-medium">{pd.alternative || "Standard"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">3.4</span> Population Allele Frequencies
              </h2>
              <p className="tr-section-sub">Loss-of-function and gain-of-function allele prevalence across biogeographical ancestries.</p>
            </div>
            <div className="tr-pop-freq-grid">
              {(data.population_frequencies || []).map((pf, idx) => {
                const perc = parsePct(pf.frequency);
                return (
                  <div key={idx} className="tr-pop-freq-item">
                    <div className="tr-pop-freq-top">
                      <span className="tr-pop-freq-allele">{pf.allele}</span>
                      <span className="tr-pop-freq-pop">{pf.population}</span>
                      <span className="tr-pop-freq-pct">{pf.frequency}</span>
                    </div>
                    <div className="tr-pop-meter-bar">
                      <div className="tr-pop-meter-fill" style={{ width: `${Math.min(100, perc * 2.2)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">3.5</span> Genetically Associated Adverse Reactions
              </h2>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Adverse Event</th>
                    <th>Associated Allele</th>
                    <th>Risk Level</th>
                    <th>Pathophysiological Mechanism</th>
                    <th>Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.adverse_reactions || []).map((ar, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{ar.event}</td>
                      <td className="font-mono">{ar.allele}</td>
                      <td>
                        <span className={`tr-level-badge ${String(ar.risk).toLowerCase()}`}>
                          {ar.risk}
                        </span>
                      </td>
                      <td className="text-slate-600">{ar.mechanism}</td>
                      <td>
                        <span className="tr-badge neutral">{ar.evidence}</span>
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
                <span className="tr-section-num">3.6</span> Trial Stratification &amp; Precision Opportunities
              </h2>
            </div>
            <div className="tr-cols-2">
              <div className="tr-notes-block">
                <h4>Clinical Trial Stratification</h4>
                <ul className="tr-bullet-list">
                  {(Array.isArray(data.trial_stratification)
                    ? data.trial_stratification
                    : [data.trial_stratification]
                  ).filter(Boolean).map((ts, idx) => (
                    <li key={idx}>{ts}</li>
                  ))}
                </ul>
              </div>
              <div className="tr-notes-block">
                <h4>Precision Medicine Opportunities</h4>
                <ul className="tr-bullet-list">
                  {(Array.isArray(data.precision_opportunities)
                    ? data.precision_opportunities
                    : [data.precision_opportunities]
                  ).filter(Boolean).map((po, idx) => (
                    <li key={idx}>{po}</li>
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
