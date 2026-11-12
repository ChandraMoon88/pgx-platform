import React, { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  FileText,
  Layers,
  Dna,
  Activity,
  ShieldAlert,
  Award,
  BookOpen,
  Save,
  RotateCcw,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  CheckCircle,
  Clock
} from "lucide-react";
import {
  DEFAULT_DOSSIER,
  BASELINE_SAMPLES,
  MODULES_METADATA
} from "./data/translationalData";
import PageDossier from "./pages/PageDossier";
import PageTargetPathway from "./pages/PageTargetPathway";
import PageDdi from "./pages/PageDdi";
import PageDgi from "./pages/PageDgi";
import PagePkPd from "./pages/PagePkPd";
import PageSafetyTox from "./pages/PageSafetyTox";
import PageResearchReport from "./pages/PageResearchReport";
import PagePrimer from "./pages/PagePrimer";
import "./TranslationalResearch.css";

const STORAGE_KEY = "pgx_translational_suite_state_v2";

const SIDEBAR_ITEMS = [
  { id: "dossier", no: "00", title: "Compound dossier", icon: FileText, group: "main" },
  { id: "target", no: "01", title: "Target & pathway", icon: Layers, group: "analyses" },
  { id: "ddi", no: "02", title: "Drug–drug interaction", icon: FileText, group: "analyses" },
  { id: "dgi", no: "03", title: "Drug–gene interaction", icon: Dna, group: "analyses" },
  { id: "pkpd", no: "04", title: "PK / PD", icon: Activity, group: "analyses" },
  { id: "safety", no: "05", title: "Safety & toxicity", icon: ShieldAlert, group: "analyses" },
  { id: "report", no: "06", title: "Research report", icon: Award, group: "synthesis" },
  { id: "primer", no: "R", title: "DDI vs DGI primer", icon: BookOpen, group: "synthesis" }
];

export default function TranslationalResearchSuite() {
  const location = useLocation();
  const navigate = useNavigate();

  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const activeStep = queryParams.get("page") || "dossier";

  const [dossier, setDossier] = useState(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_dossier`);
      if (saved) return JSON.parse(saved);
    } catch {
    }
    return DEFAULT_DOSSIER;
  });

  const [results, setResults] = useState(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_results`);
      if (saved) return JSON.parse(saved);
    } catch {
    }
    const init = {};
    Object.keys(BASELINE_SAMPLES).forEach((k) => {
      init[k] = {
        data: BASELINE_SAMPLES[k],
        model: "gemini-1.5-pro",
        ms: 1820,
        at: new Date().toISOString()
      };
    });
    return init;
  });

  const [toastMessage, setToastMessage] = useState("");

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3500);
  };

  const saveDossierToStorage = (newDossier) => {
    setDossier(newDossier);
    try {
      localStorage.setItem(`${STORAGE_KEY}_dossier`, JSON.stringify(newDossier));
    } catch {
    }
  };

  const handleSaveResult = (moduleId, resultObj) => {
    const updated = { ...results, [moduleId]: resultObj };
    setResults(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY}_results`, JSON.stringify(updated));
    } catch {
    }
    showToast(`Analysis for ${MODULES_METADATA[moduleId]?.title || moduleId} saved.`);
  };

  const handleDiscardResult = (moduleId) => {
    const updated = { ...results };
    delete updated[moduleId];
    setResults(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY}_results`, JSON.stringify(updated));
    } catch {
    }
    showToast(`Analysis for ${moduleId} discarded.`);
  };

  const handleManualSave = () => {
    saveDossierToStorage(dossier);
    try {
      localStorage.setItem(`${STORAGE_KEY}_results`, JSON.stringify(results));
    } catch {
    }
    showToast(`Programme ${dossier.name || "Dossier"} state saved.`);
  };

  const handleResetToDefault = () => {
    if (window.confirm("Reset all translational modules to baseline data?")) {
      saveDossierToStorage(DEFAULT_DOSSIER);
      const init = {};
      Object.keys(BASELINE_SAMPLES).forEach((k) => {
        init[k] = {
          data: BASELINE_SAMPLES[k],
          model: "gemini-1.5-pro",
          ms: 1820,
          at: new Date().toISOString()
        };
      });
      setResults(init);
      try {
        localStorage.setItem(`${STORAGE_KEY}_results`, JSON.stringify(init));
      } catch {
      }
      showToast("Reset to preloaded baseline research data.");
    }
  };

  const navigateToStep = (stepId) => {
    navigate(`/translational-research?page=${stepId}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const currentStepIdx = SIDEBAR_ITEMS.findIndex((s) => s.id === activeStep);

  return (
    <div className="tr-suite-container">
      <header className="tr-suite-topbar">
        <div className="tr-topbar-left">
          <div className="tr-compound-title-group">
            <span className="tr-topbar-label">Drug Discovery &amp; Translational Research</span>
            <div className="tr-topbar-compound-name">
              <strong>{dossier.name || "Clopidogrel"}</strong>
              {dossier.code && <span className="tr-topbar-code">({dossier.code})</span>}
              <span className="tr-topbar-stage">{dossier.stage || "Marketed"}</span>
              <span className="tr-topbar-modality">{dossier.modality || "Small molecule"}</span>
            </div>
          </div>
        </div>

        <div className="tr-topbar-right">
          <button
            type="button"
            className="tr-topbar-btn outline"
            onClick={handleResetToDefault}
            title="Reset to default reference compound"
          >
            <RotateCcw size={14} />
            <span>Reset Demo</span>
          </button>

          <button
            type="button"
            className="tr-topbar-btn primary"
            onClick={handleManualSave}
            title="Save programme state"
          >
            <Save size={14} />
            <span>Save Dossier</span>
          </button>
        </div>
      </header>

      {toastMessage && (
        <div className="tr-toast-box">
          <CheckCircle2 size={16} color="#4ade80" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="tr-suite-body">
        <aside className="tr-suite-rail">
          <div className="tr-rail-nav">
            <button
              type="button"
              className={`tr-rail-item ${activeStep === "dossier" ? "active" : ""}`}
              onClick={() => navigateToStep("dossier")}
            >
              <div className="tr-rail-item-left">
                <span className="tr-rail-no">00</span>
                <span className="tr-rail-name">Compound dossier</span>
              </div>
              <div className="tr-rail-item-right">
                <CheckCircle size={15} className="tr-rail-check ready" />
              </div>
            </button>

            <div className="tr-rail-heading">ANALYSES</div>

            {SIDEBAR_ITEMS.filter((item) => item.group === "analyses").map((item) => {
              const isDone = Boolean(results[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`tr-rail-item ${activeStep === item.id ? "active" : ""}`}
                  onClick={() => navigateToStep(item.id)}
                >
                  <div className="tr-rail-item-left">
                    <span className="tr-rail-no">{item.no}</span>
                    <span className="tr-rail-name">{item.title}</span>
                  </div>
                  <div className="tr-rail-item-right">
                    {isDone ? (
                      <CheckCircle size={15} className="tr-rail-check ready" />
                    ) : (
                      <Clock size={15} className="tr-rail-check pending" />
                    )}
                  </div>
                </button>
              );
            })}

            <div className="tr-rail-heading">SYNTHESIS &amp; REFERENCE</div>

            {SIDEBAR_ITEMS.filter((item) => item.group === "synthesis").map((item) => {
              const isDone = item.id === "primer" || Boolean(results[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`tr-rail-item ${activeStep === item.id ? "active" : ""}`}
                  onClick={() => navigateToStep(item.id)}
                >
                  <div className="tr-rail-item-left">
                    <span className="tr-rail-no">{item.no}</span>
                    <span className="tr-rail-name">{item.title}</span>
                  </div>
                  <div className="tr-rail-item-right">
                    {isDone ? (
                      <CheckCircle size={15} className="tr-rail-check ready" />
                    ) : (
                      <Clock size={15} className="tr-rail-check pending" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        <main className="tr-suite-content-pane">
          {activeStep === "dossier" && (
            <PageDossier
              dossier={dossier}
              results={results}
              onChangeDossier={saveDossierToStorage}
              onSaveDossier={handleManualSave}
              onNavigateStep={navigateToStep}
              onClearDossier={() => {
                if (window.confirm("Clear dossier fields?")) {
                  saveDossierToStorage({
                    name: "",
                    code: "",
                    modality: "Small molecule",
                    stage: "Discovery",
                    drugClass: "",
                    indication: "",
                    mechanism: "",
                    metabolism: "",
                    notes: ""
                  });
                }
              }}
            />
          )}

          {activeStep === "target" && (
            <PageTargetPathway
              dossier={dossier}
              result={results.target}
              onSaveResult={handleSaveResult}
              onDiscardResult={handleDiscardResult}
            />
          )}

          {activeStep === "ddi" && (
            <PageDdi
              dossier={dossier}
              result={results.ddi}
              onSaveResult={handleSaveResult}
              onDiscardResult={handleDiscardResult}
            />
          )}

          {activeStep === "dgi" && (
            <PageDgi
              dossier={dossier}
              result={results.dgi}
              onSaveResult={handleSaveResult}
              onDiscardResult={handleDiscardResult}
            />
          )}

          {activeStep === "pkpd" && (
            <PagePkPd
              dossier={dossier}
              result={results.pkpd}
              onSaveResult={handleSaveResult}
              onDiscardResult={handleDiscardResult}
            />
          )}

          {activeStep === "safety" && (
            <PageSafetyTox
              dossier={dossier}
              result={results.safety}
              onSaveResult={handleSaveResult}
              onDiscardResult={handleDiscardResult}
            />
          )}

          {activeStep === "report" && (
            <PageResearchReport
              dossier={dossier}
              result={results.report}
              allResults={results}
              onSaveResult={handleSaveResult}
            />
          )}

          {activeStep === "primer" && (
            <PagePrimer onNavigateStep={navigateToStep} />
          )}

          <div className="tr-bottom-step-nav no-print">
            <button
              type="button"
              className="tr-btn-outline"
              disabled={currentStepIdx <= 0}
              onClick={() => {
                if (currentStepIdx > 0) {
                  navigateToStep(SIDEBAR_ITEMS[currentStepIdx - 1].id);
                }
              }}
            >
              <ChevronLeft size={16} />
              <span>
                Previous: {currentStepIdx > 0 ? SIDEBAR_ITEMS[currentStepIdx - 1].title : "Start"}
              </span>
            </button>

            <span className="tr-step-progress-label">
              {currentStepIdx >= 0 ? SIDEBAR_ITEMS[currentStepIdx].title : ""}
            </span>

            <button
              type="button"
              className="tr-btn-primary"
              disabled={currentStepIdx >= SIDEBAR_ITEMS.length - 1}
              onClick={() => {
                if (currentStepIdx < SIDEBAR_ITEMS.length - 1) {
                  navigateToStep(SIDEBAR_ITEMS[currentStepIdx + 1].id);
                }
              }}
            >
              <span>
                Next: {currentStepIdx < SIDEBAR_ITEMS.length - 1 ? SIDEBAR_ITEMS[currentStepIdx + 1].title : "End"}
              </span>
              <ChevronRight size={16} />
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
