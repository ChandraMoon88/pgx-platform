import React from "react";
import { ArrowRight, BookOpen, Layers, Dna, FileText, Activity, ShieldAlert, Award } from "lucide-react";
import { MODULES_METADATA } from "../data/translationalData";

const COMPARISON_ROWS = [
  { activity: "Target identification & validation", ddiText: "Limited role", ddiDots: 1, dgiText: "Strong role (human genetic validation)", dgiDots: 4 },
  { activity: "Lead optimisation & DMPK", ddiText: "Major role (in vitro CYP/transporter liabilities)", ddiDots: 4, dgiText: "Moderate (identifying polymorphic clearers)", dgiDots: 2 },
  { activity: "Preclinical safety & toxicology", ddiText: "Useful (combination tox studies)", ddiDots: 2, dgiText: "Limited (species differences in pharmacogenes)", dgiDots: 1 },
  { activity: "First-in-human / Phase 1 dosing", ddiText: "Critical (screening for strong CYP inhibition)", ddiDots: 4, dgiText: "Critical (genotyping Phase 1 cohorts)", dgiDots: 4 },
  { activity: "Phase 2/3 patient stratification", ddiText: "Exclusion / co-med management", ddiDots: 3, dgiText: "Central (biomarker/genotype enrichment)", dgiDots: 4 },
  { activity: "Regulatory approval & labeling", ddiText: "Mandatory section 7 (Drug Interactions)", ddiDots: 4, dgiText: "Mandatory section 12.5 (Pharmacogenomics)", dgiDots: 4 },
  { activity: "Post-marketing surveillance", ddiText: "Strong (real-world polypharmacy signals)", ddiDots: 4, dgiText: "Useful (unexplained adverse events / non-responders)", dgiDots: 2 },
  { activity: "Precision medicine opportunities", ddiText: "Supporting role", ddiDots: 2, dgiText: "Central role (companion diagnostics)", dgiDots: 4 }
];

function DotRating({ count = 1 }) {
  return (
    <div className="tr-dot-rating" title={`${count}/4 strength`}>
      {[1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={`tr-dot ${i <= count ? "active" : ""}`}
        />
      ))}
    </div>
  );
}

export default function PagePrimer({ onNavigateStep }) {
  const meta = MODULES_METADATA.primer;

  return (
    <div className="tr-module-page tr-primer-page">
      <div className="tr-page-kicker">{meta.kicker}</div>
      <h1 className="tr-page-title">{meta.title}</h1>
      <p className="tr-page-lede">{meta.lede}</p>

      <section className="tr-section-card">
        <div className="tr-section-header">
          <h2>
            <span className="tr-section-num">R.1</span> Drug–Drug Interaction (DDI)
          </h2>
          <p className="tr-section-sub">
            How one medicine influences the effects, metabolism, absorption or elimination of another.
          </p>
        </div>
        <div className="tr-cols-2">
          <div className="tr-notes-block">
            <h4>How It Helps Development</h4>
            <ul className="tr-bullet-list">
              <li>Identifies potential interactions with concomitant medicines.</li>
              <li>Helps researchers delineate principal clearance and metabolic pathways.</li>
              <li>Identifies combined toxicity risks when standard-of-care regimens overlap.</li>
              <li>Determines whether a new drug inhibits or induces drug-metabolising enzymes and transporters.</li>
              <li>Supports clinical trial protocol design and concomitant medication exclusion criteria.</li>
              <li>Helps identify synergistic combination therapy opportunities.</li>
            </ul>
          </div>
          <div className="tr-notes-block">
            <h4>Key Questions for a New Compound</h4>
            <ul className="tr-bullet-list">
              <li>Does it inhibit CYP3A4, CYP2C9, or CYP2D6?</li>
              <li>Does it induce P-gp, BCRP, or CYP1A2?</li>
              <li>Does it interact with medications cleared by the same rate-limiting pathway?</li>
              <li>Does it raise the plasma exposure or toxicity risk of narrow therapeutic index drugs?</li>
            </ul>
            <div className="tr-mt-4">
              <button
                type="button"
                className="tr-btn-secondary"
                onClick={() => onNavigateStep("ddi")}
              >
                <span>Open DDI Module</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="tr-section-card">
        <div className="tr-section-header">
          <h2>
            <span className="tr-section-num">R.2</span> Drug–Gene Interaction (DGI)
          </h2>
          <p className="tr-section-sub">
            How genetic variation changes the absorption, metabolism, transport or pharmacological action of a drug.
          </p>
        </div>
        <div className="tr-cols-2">
          <div className="tr-notes-block">
            <h4>How It Helps Development</h4>
            <ul className="tr-bullet-list">
              <li>Identifies polymorphic pharmacogenes influencing drug exposure.</li>
              <li>Identifies genetic loci associated with therapeutic efficacy or clinical non-response.</li>
              <li>Explains pharmacokinetic variability across patient populations and ethnic cohorts.</li>
              <li>Supports early identification of patient subgroups for enriched clinical trials.</li>
              <li>Evaluates genetically associated hypersensitivity and severe adverse reactions (e.g. HLA alleles).</li>
              <li>Supports phenotype-guided dosing algorithms for inclusion in package inserts.</li>
            </ul>
          </div>
          <div className="tr-notes-block">
            <h4>Worked Example — Clopidogrel</h4>
            <div className="tr-card tr-example-card">
              <div className="tr-example-row">
                <span className="tr-example-label">Drug</span>
                <strong className="tr-example-val">Clopidogrel (Plavix)</strong>
              </div>
              <div className="tr-example-row">
                <span className="tr-example-label">Pharmacogene</span>
                <strong className="tr-example-val font-mono text-emerald-800">CYP2C19</strong>
              </div>
              <div className="tr-example-row">
                <span className="tr-example-label">Genetic Variation</span>
                <span className="tr-example-val font-mono">*2 (rs4244285), *3 loss-of-function</span>
              </div>
              <div className="tr-example-row">
                <span className="tr-example-label">Mechanistic Effect</span>
                <span className="tr-example-val">Reduced 2-step bioactivation into active thiol metabolite</span>
              </div>
              <div className="tr-example-row">
                <span className="tr-example-label">Clinical Implication</span>
                <span className="tr-example-val text-red-800 font-medium">Subtherapeutic antiplatelet effect; recurrent ischemic events post-PCI</span>
              </div>
            </div>
            <div className="tr-mt-4">
              <button
                type="button"
                className="tr-btn-secondary"
                onClick={() => onNavigateStep("dgi")}
              >
                <span>Open DGI Module</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="tr-section-card">
        <div className="tr-section-header">
          <h2>
            <span className="tr-section-num">R.3</span> DDI vs DGI by Research Activity
          </h2>
          <p className="tr-section-sub">Table R.3 Relative contribution of DDI and DGI across drug discovery and development phases.</p>
        </div>
        <div className="tr-table-wrap">
          <table className="tr-data-table">
            <thead>
              <tr>
                <th>Drug Development Activity</th>
                <th>DDI Contribution</th>
                <th>DDI Rating</th>
                <th>DGI Contribution</th>
                <th>DGI Rating</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row, idx) => (
                <tr key={idx}>
                  <td className="font-semibold text-emerald-900">{row.activity}</td>
                  <td>{row.ddiText}</td>
                  <td>
                    <DotRating count={row.ddiDots} />
                  </td>
                  <td>{row.dgiText}</td>
                  <td>
                    <DotRating count={row.dgiDots} />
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
            <span className="tr-section-num">R.4</span> Platform Architecture
          </h2>
          <p className="tr-section-sub">
            The integrated TECTUM intelligence pipeline linking target, compound, DDI, DGI, PK/PD, and toxicology.
          </p>
        </div>
        <div className="tr-platform-grid">
          <div className="tr-platform-card" onClick={() => onNavigateStep("target")}>
            <span className="tr-platform-num">01</span>
            <h4>Disease &amp; Target Landscape</h4>
            <p>Target identification, biological pathways, and competitive pipeline intelligence.</p>
          </div>
          <div className="tr-platform-card" onClick={() => onNavigateStep("dossier")}>
            <span className="tr-platform-num">00</span>
            <h4>Compound Dossier</h4>
            <p>Master record anchoring chemical identity, stage, modality, and baseline properties.</p>
          </div>
          <div className="tr-platform-card" onClick={() => onNavigateStep("ddi")}>
            <span className="tr-platform-num">02</span>
            <h4>Drug–Drug Interaction</h4>
            <p>CYP liability matrix, pairwise exposure shifts, and combination synergy screening.</p>
          </div>
          <div className="tr-platform-card" onClick={() => onNavigateStep("dgi")}>
            <span className="tr-platform-num">03</span>
            <h4>Drug–Gene Interaction</h4>
            <p>Pharmacogenomic guidelines, star-allele frequencies, and trial stratification.</p>
          </div>
          <div className="tr-platform-card" onClick={() => onNavigateStep("pkpd")}>
            <span className="tr-platform-num">04</span>
            <h4>PK / PD Intelligence</h4>
            <p>1-compartment simulation, accumulation curve modeling, and ADME profiling.</p>
          </div>
          <div className="tr-platform-card" onClick={() => onNavigateStep("safety")}>
            <span className="tr-platform-num">05</span>
            <h4>Safety &amp; Toxicology</h4>
            <p>Multi-organ risk meters, adverse event registry, and clinical monitoring thresholds.</p>
          </div>
          <div className="tr-platform-card wide highlight" onClick={() => onNavigateStep("report")}>
            <span className="tr-platform-num">06</span>
            <h4>AI-Assisted Research Intelligence Report</h4>
            <p>Integrated evidence mapping, research gaps, testable hypotheses, and risk register.</p>
          </div>
        </div>
      </section>
    </div>
  );
}

