import React, { useState, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Save,
  RotateCcw,
  CheckCircle2,
  ChevronRight,
  ChevronLeft
} from "lucide-react";
import {
  DEFAULT_DOSSIER,
  MODULES_METADATA
} from "./data/translationalData";
import PageDossier from "./pages/PageDossier";
import PageTargetPathway from "./pages/PageTargetPathway";
import PageDdi from "./pages/PageDdi";
import PageDgi from "./pages/PageDgi";
import PagePkPd from "./pages/PagePkPd";
import PageSafetyTox from "./pages/PageSafetyTox";
import PageResearchReport from "./pages/PageResearchReport";
import "./TranslationalResearch.css";

const STORAGE_KEY = "pgx_translational_suite_state_v3";

const SIDEBAR_ITEMS = [
  { id: "dossier", title: "Compound dossier" },
  { id: "target", title: "Target & pathway" },
  { id: "ddi", title: "Drug–drug interaction" },
  { id: "dgi", title: "Drug–gene interaction" },
  { id: "pkpd", title: "PK / PD" },
  { id: "safety", title: "Safety & toxicity" },
  { id: "report", title: "Research report" }
];

export default function TranslationalResearchSuite() {
  const location = useLocation();
  const navigate = useNavigate();

  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const rawStep = queryParams.get("page") || "dossier";
  const activeStep = rawStep === "target_pathway" ? "target" : rawStep;

  const [dossier, setDossier] = useState(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_dossier`);
      if (saved) return JSON.parse(saved);
    } catch (err) {
      void err;
    }
    return DEFAULT_DOSSIER;
  });

  const [results, setResults] = useState(() => {
    try {
      const saved = localStorage.getItem(`${STORAGE_KEY}_results`) || localStorage.getItem("pgx_translational_suite_state_v2_results");
      if (saved) {
        const parsed = JSON.parse(saved);
        const hasInputs = Boolean(
          parsed.target || parsed.ddi || parsed.dgi || parsed.pkpd || parsed.safety
        );
        if (!hasInputs && parsed.report) {
          delete parsed.report;
        }
        return parsed;
      }
    } catch (err) {
      void err;
    }
    return {};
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
    } catch (err) {
      void err;
    }
  };

  const handleSaveResult = (moduleId, resultObj) => {
    const updated = { ...results, [moduleId]: resultObj };
    setResults(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY}_results`, JSON.stringify(updated));
    } catch (err) {
      void err;
    }
    showToast(`Analysis for ${MODULES_METADATA[moduleId]?.title || moduleId} saved.`);
  };

  const handleDiscardResult = (moduleId) => {
    const updated = { ...results };
    delete updated[moduleId];
    setResults(updated);
    try {
      localStorage.setItem(`${STORAGE_KEY}_results`, JSON.stringify(updated));
    } catch (err) {
      void err;
    }
    showToast(`Analysis for ${moduleId} discarded.`);
  };

  const handleManualSave = () => {
    if (!dossier.name || !dossier.name.trim()) {
      alert("Compound name is a mandatory field for saving the programme dossier.");
      return;
    }
    saveDossierToStorage(dossier);
    try {
      localStorage.setItem(`${STORAGE_KEY}_results`, JSON.stringify(results));
    } catch (err) {
      void err;
    }
    showToast(`Programme ${dossier.name || "Dossier"} state saved.`);
  };

  const handleClearAll = () => {
    if (window.confirm("Clear all programme dossier data and analysis results?")) {
      saveDossierToStorage(DEFAULT_DOSSIER);
      setResults({});
      try {
        localStorage.setItem(`${STORAGE_KEY}_results`, JSON.stringify({}));
      } catch (err) {
        void err;
      }
      showToast("Cleared programme dossier and analysis results.");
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
            <div
              data-testid="translational-simulation-disclaimer"
              role="note"
              style={{
                display: "inline-block",
                marginLeft: "10px",
                padding: "2px 8px",
                borderRadius: "999px",
                backgroundColor: "#fef3c7",
                color: "#92400e",
                border: "1px solid #f59e0b",
                fontSize: "0.75rem",
                fontWeight: 700,
              }}
            >
              Research simulation - illustrative only, not for clinical decisions
            </div>
            <div className="tr-topbar-compound-name">
              <strong>{dossier.name || "Untitled Compound"}</strong>
              {dossier.code && <span className="tr-topbar-code">({dossier.code})</span>}
              <span className="tr-topbar-stage">{dossier.stage || "Discovery"}</span>
              <span className="tr-topbar-modality">{dossier.modality || "Small molecule"}</span>
            </div>
          </div>
        </div>

        <div className="tr-topbar-right">
          <button
            type="button"
            className="tr-topbar-btn outline"
            onClick={handleClearAll}
            title="Clear programme dossier and all analysis results"
          >
            <RotateCcw size={14} />
            <span>Clear Programme</span>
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
