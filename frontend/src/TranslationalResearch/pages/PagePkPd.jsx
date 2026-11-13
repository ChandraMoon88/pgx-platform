import React, { useState, useEffect } from "react";
import { Play } from "lucide-react";
import RunLogProgress from "../components/RunLogProgress";
import ResultToolbar from "../components/ResultToolbar";
import PkCurveSvg from "../components/PkCurveSvg";
import { MODULES_METADATA } from "../data/translationalData";
import { analyzeModule } from "../services/translationalApi";

export default function PagePkPd({
  dossier,
  result,
  onSaveResult,
  onDiscardResult
}) {
  const meta = MODULES_METADATA.pkpd;
  const [compound, setCompound] = useState(() => dossier?.name || "");
  const [regimen, setRegimen] = useState("");
  const [question, setQuestion] = useState("");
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
    const res = await analyzeModule("pkpd", { compound, regimen, question }, dossier);
    onSaveResult("pkpd", res);
    setIsRunning(false);
  };

  const data = result?.data;
  const adme = data?.adme || {};
  const pd = data?.pd || {};

  return (
    <div className="tr-module-page">
      <div className="tr-page-kicker">{meta.kicker}</div>
      <h1 className="tr-page-title">{meta.title}</h1>
      <p className="tr-page-lede">{meta.lede}</p>

      <div className="tr-card tr-form-card">
        <div className="tr-card-header">
          <h3>Pharmacokinetic Parameters</h3>
          <span className="tr-required-hint">* Indicates mandatory field</span>
        </div>

        <div className="tr-form-grid">
          <div className="tr-form-group col-span-3">
            <label htmlFor="pkpd-compound">
              Compound <span className="tr-required-star">*</span>
            </label>
            <input
              id="pkpd-compound"
              type="text"
              className="tr-input"
              placeholder="e.g. Clopidogrel"
              value={compound}
              onChange={(e) => setCompound(e.target.value)}
              required
            />
          </div>

          <div className="tr-form-group col-span-3">
            <label htmlFor="pkpd-regimen">Route &amp; regimen</label>
            <input
              id="pkpd-regimen"
              type="text"
              className="tr-input"
              placeholder="e.g. 75 mg oral QD, 300 mg loading dose"
              value={regimen}
              onChange={(e) => setRegimen(e.target.value)}
            />
          </div>

          <div className="tr-form-group col-span-6">
            <label htmlFor="pkpd-question">Specific question (optional)</label>
            <textarea
              id="pkpd-question"
              rows={2}
              className="tr-textarea"
              placeholder="e.g. Expected accumulation ratio with repeated oral once-daily administration?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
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
            <span>{isRunning ? "Simulating PK/PD Compartment..." : "Run PK/PD analysis"}</span>
          </button>
        </div>
      </div>

      <RunLogProgress steps={meta.steps} isRunning={isRunning} />

      {data && !isRunning && (
        <div className="tr-results-container">
          <ResultToolbar
            result={result}
            title="PK / PD Intelligence Simulation"
            onExportJson={() => {
              const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `pkpd_${compound.toLowerCase()}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            onDiscard={() => onDiscardResult("pkpd")}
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
                <span className="tr-section-num">4.1</span> Concentration–Time Profile
              </h2>
            </div>
            <PkCurveSvg profile={data.concentration_profile || {}} />
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">4.2</span> Key Parameters
              </h2>
              <p className="tr-section-sub">Estimated and clinical pharmacokinetic parameters.</p>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th>Reported Value &amp; Unit</th>
                    <th>Evidence Quality</th>
                    <th>Clinical Note</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.parameters || []).map((row, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{row.parameter}</td>
                      <td className="font-mono text-emerald-800 font-medium">
                        {row.value} {row.unit || ""}
                      </td>
                      <td>
                        <span className="tr-badge neutral">{row.evidence}</span>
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
                <span className="tr-section-num">4.3</span> ADME Characterisation
              </h2>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>ADME Process</th>
                    <th>Mechanistic Characterisation</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="font-semibold text-emerald-900">Absorption</td>
                    <td>{adme.absorption || "Rapid oral absorption; extensively metabolized upon first pass."}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-emerald-900">Distribution</td>
                    <td>{adme.distribution || "Extensive plasma protein binding (98%); Vd approx 3 L/kg."}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-emerald-900">Metabolism</td>
                    <td>{adme.metabolism || "Hepatic bioactivation mediated predominantly by CYP2C19, CYP3A4, CYP2B6."}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-emerald-900">Elimination</td>
                    <td>{adme.elimination || "Renal (50%) and fecal (46%) excretion over 5 days."}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">4.4</span> Pharmacodynamics
              </h2>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Pharmacodynamic Aspect</th>
                    <th>Clinical Assessment</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="font-semibold text-emerald-900">Mechanism</td>
                    <td>{pd.mechanism || "Irreversible antagonism of P2Y12 platelet receptors."}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-emerald-900">Target Engagement</td>
                    <td>{pd.target_engagement || "Dose-dependent platelet aggregation inhibition (40-60% inhibition at steady state)."}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-emerald-900">Exposure–Response</td>
                    <td>{pd.exposure_response || "Sigmoidal relationship with bleeding risk at high exposures."}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-emerald-900">Biomarkers</td>
                    <td>{Array.isArray(pd.biomarkers) ? pd.biomarkers.join("; ") : pd.biomarkers || "VASP phosphorylation; ADP-induced platelet aggregation."}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">4.5</span> Special Populations
              </h2>
            </div>
            <div className="tr-table-wrap">
              <table className="tr-data-table">
                <thead>
                  <tr>
                    <th>Population</th>
                    <th>Pharmacokinetic Consideration</th>
                    <th>Dosing Adjustment</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.special_populations || []).map((sp, idx) => (
                    <tr key={idx}>
                      <td className="font-semibold text-emerald-900">{sp.population}</td>
                      <td>{sp.consideration}</td>
                      <td className="text-slate-700">{sp.adjustment}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="tr-section-card">
            <div className="tr-section-header">
              <h2>
                <span className="tr-section-num">4.6</span> Modelling &amp; Simulation Recommendations
              </h2>
            </div>
            <div className="tr-notes-block full">
              <ul className="tr-bullet-list">
                {(Array.isArray(data.modeling_recommendations)
                  ? data.modeling_recommendations
                  : [data.modeling_recommendations]
                ).filter(Boolean).map((mr, idx) => (
                  <li key={idx}>{mr}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
