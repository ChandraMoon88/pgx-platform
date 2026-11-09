import React, { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  FileText,
  Target,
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
  AlertTriangle
} from "lucide-react";
import { DEFAULT_COMPOUND } from "./data/defaultCompound";
import LiteratureEvidenceDrawer from "./components/LiteratureEvidenceDrawer";
import PageDossier from "./pages/PageDossier";
import PageTargetPathway from "./pages/PageTargetPathway";
import PageDdi from "./pages/PageDdi";
import PageDgi from "./pages/PageDgi";
import PagePkPd from "./pages/PagePkPd";
import PageSafetyTox from "./pages/PageSafetyTox";
import PageResearchReport from "./pages/PageResearchReport";
import "./TranslationalResearch.css";

const SIX_STEPS = [
  { id: "dossier", title: "Compound Dossier" },
  { id: "target_pathway", title: "Target & Pathway" },
  { id: "ddi", title: "Drug–Drug Interaction" },
  { id: "dgi", title: "Drug–Gene Interaction" },
  { id: "pkpd", title: "PK / PD" },
  { id: "safety", title: "Safety & Toxicity" }
];

export default function TranslationalResearchSuite() {
  const location = useLocation();
  const navigate = useNavigate();

  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const activeStep = queryParams.get("page") || "dossier";

  const [compound, setCompound] = useState(() => {
    try {
      const saved = localStorage.getItem("pgx_translational_compound_v1");
      if (saved) return JSON.parse(saved);
    } catch {
    }
    return DEFAULT_COMPOUND;
  });

  const [lastAnalysisStep, setLastAnalysisStep] = useState(() => {
    const p = queryParams.get("page");
    return p && p !== "report" ? p : "dossier";
  });

  const [litDrawerOpen, setLitDrawerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [dossierModifiedAfterAnalysis, setDossierModifiedAfterAnalysis] = useState(false);

  useEffect(() => {
    const p = queryParams.get("page");
    if (p && p !== "report") {
      setLastAnalysisStep(p);
    }
  }, [location.search]);

  const saveToStorage = (updatedCompound) => {
    setCompound(updatedCompound);
    try {
      localStorage.setItem("pgx_translational_compound_v1", JSON.stringify(updatedCompound));
    } catch {
    }
  };

  const handleManualSave = () => {
    saveToStorage({ ...compound, lastModified: new Date().toISOString() });
    showToast(`Programme ${compound.dossier?.compoundName || "Apexiclib"} saved.`);
  };

  const handleResetToDefault = () => {
    if (window.confirm("Reset all translational pages to preloaded baseline data?")) {
      saveToStorage(DEFAULT_COMPOUND);
      setDossierModifiedAfterAnalysis(false);
      showToast("Reset to preloaded baseline compound data.");
    }
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3500);
  };

  const handleChangeDossier = (newDossier) => {
    const updated = {
      ...compound,
      dossier: newDossier,
      dossierModifiedAt: new Date().toISOString()
    };
    saveToStorage(updated);
    setDossierModifiedAfterAnalysis(true);
  };

  const navigateToStep = (stepId) => {
    if (stepId !== "report") {
      setLastAnalysisStep(stepId);
    }
    navigate(`/translational-research?page=${stepId}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleGenerateAnalysis = () => {
    setDossierModifiedAfterAnalysis(false);
    showToast(`Analysis generated and synchronized for ${compound.dossier?.compoundName || "Compound"}.`);
    const currentIdx = SIX_STEPS.findIndex((s) => s.id === activeStep);
    if (currentIdx >= 0 && currentIdx < SIX_STEPS.length - 1) {
      navigateToStep(SIX_STEPS[currentIdx + 1].id);
    } else if (activeStep === "safety") {
      navigateToStep("report");
    }
  };

  const currentStepIdx = SIX_STEPS.findIndex((s) => s.id === activeStep);
  const isCurrentPageOutdated = activeStep !== "dossier" && activeStep !== "report" && dossierModifiedAfterAnalysis;

  return (
    <div className="tr-suite-container">
      <header className="tr-suite-topbar">
        <div className="tr-topbar-left">
          <div className="tr-compound-title-group">
            <span className="tr-topbar-label">Drug Discovery &amp; Translational Research</span>
            <div className="tr-topbar-compound-name">
              <strong>{compound.dossier?.compoundName || "Apexiclib"}</strong>
              <span className="tr-topbar-code">({compound.dossier?.internalCode || "TCT-482"})</span>
              <span className="tr-topbar-ver">v{compound.version || "1.0"}</span>
              <span className="tr-topbar-stage">{compound.dossier?.developmentStage || "IND-enabling"}</span>
            </div>
          </div>
        </div>

        <div className="tr-topbar-right">
          <button
            type="button"
            className="tr-topbar-btn outline"
            onClick={() => setLitDrawerOpen(true)}
            title="Open Literature & Evidence Explorer (E)"
          >
            <BookOpen size={15} color="#059669" />
            <span>Literature (E)</span>
          </button>

          <button
            type="button"
            className={`tr-topbar-btn ${activeStep === "report" ? "primary" : "export"}`}
            onClick={() => {
              if (activeStep === "report") {
                navigateToStep(lastAnalysisStep || "dossier");
              } else {
                navigateToStep("report");
              }
            }}
            title="Open Research Report"
          >
            <Award size={15} />
            <span>{activeStep === "report" ? "Active Analysis" : "Research Report"}</span>
          </button>

          <button
            type="button"
            className="tr-topbar-btn outline"
            onClick={handleResetToDefault}
            title="Reset to default preloaded compound"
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
            <Save size={15} />
            <span>Save</span>
          </button>
        </div>
      </header>

      {toastMessage && (
        <div className="tr-toast-box">
          <CheckCircle2 size={16} color="#4ade80" />
          <span>{toastMessage}</span>
        </div>
      )}

      {isCurrentPageOutdated && (
        <div className="tr-outdated-banner">
          <AlertTriangle size={18} color="#b45309" />
          <div className="tr-outdated-text">
            <strong>Outdated Analysis:</strong> Dossier parameters were modified. Please review updated parameters and click <strong>"Generate analysis"</strong> at the bottom of the page to synchronize calculations.
          </div>
        </div>
      )}

      <main className="tr-suite-content-pane full-width">
        {activeStep === "dossier" && (
          <PageDossier
            dossier={compound.dossier}
            onChangeDossier={handleChangeDossier}
            onGenerateAnalysis={handleGenerateAnalysis}
          />
        )}

        {activeStep === "target_pathway" && (
          <PageTargetPathway
            targetData={compound.targetPathway}
            dossier={compound.dossier}
            onChangeTargetData={(val) => saveToStorage({ ...compound, targetPathway: val })}
            onGenerateAnalysis={handleGenerateAnalysis}
          />
        )}

        {activeStep === "ddi" && (
          <PageDdi
            ddiData={compound.ddi}
            dossier={compound.dossier}
            onChangeDdiData={(val) => saveToStorage({ ...compound, ddi: val })}
            onGenerateAnalysis={handleGenerateAnalysis}
          />
        )}

        {activeStep === "dgi" && (
          <PageDgi
            dgiData={compound.dgi}
            dossier={compound.dossier}
            onChangeDgiData={(val) => saveToStorage({ ...compound, dgi: val })}
            onGenerateAnalysis={handleGenerateAnalysis}
          />
        )}

        {activeStep === "pkpd" && (
          <PagePkPd
            pkpdData={compound.pkpd}
            dossier={compound.dossier}
            onChangePkpdData={(val) => saveToStorage({ ...compound, pkpd: val })}
            onGenerateAnalysis={handleGenerateAnalysis}
          />
        )}

        {activeStep === "safety" && (
          <PageSafetyTox
            safetyData={compound.safetyTox}
            dossier={compound.dossier}
            onChangeSafetyData={(val) => saveToStorage({ ...compound, safetyTox: val })}
            onGenerateAnalysis={handleGenerateAnalysis}
          />
        )}

        {activeStep === "report" && (
          <PageResearchReport
            compound={compound}
            reportData={compound.researchReport}
            onChangeReportData={(val) => saveToStorage({ ...compound, researchReport: val })}
            onGenerateAnalysis={handleGenerateAnalysis}
            onBackToAnalyses={() => navigateToStep(lastAnalysisStep || "dossier")}
          />
        )}

        {activeStep !== "report" && (
          <div className="tr-bottom-step-nav">
            <button
              type="button"
              className="tr-btn-outline"
              disabled={currentStepIdx === 0}
              onClick={() => {
                if (currentStepIdx > 0) {
                  navigateToStep(SIX_STEPS[currentStepIdx - 1].id);
                }
              }}
            >
              <ChevronLeft size={16} />
              <span>
                Previous: {currentStepIdx > 0 ? SIX_STEPS[currentStepIdx - 1].title : "Start"}
              </span>
            </button>

            <span className="tr-step-progress-label">
              {currentStepIdx >= 0 ? SIX_STEPS[currentStepIdx].title : ""}
            </span>

            {currentStepIdx === SIX_STEPS.length - 1 ? (
              <button
                type="button"
                className="tr-btn-primary"
                onClick={() => navigateToStep("report")}
              >
                <span>Build Research Report</span>
                <Award size={16} />
              </button>
            ) : (
              <button
                type="button"
                className="tr-btn-primary"
                onClick={() => {
                  if (currentStepIdx < SIX_STEPS.length - 1) {
                    navigateToStep(SIX_STEPS[currentStepIdx + 1].id);
                  }
                }}
              >
                <span>Next: {SIX_STEPS[currentStepIdx + 1].title}</span>
                <ChevronRight size={16} />
              </button>
            )}
          </div>
        )}
      </main>

      <LiteratureEvidenceDrawer
        isOpen={litDrawerOpen}
        onClose={() => setLitDrawerOpen(false)}
        onSelectReference={(refId) => {
          showToast(`Reference ${refId} selected.`);
        }}
      />
    </div>
  );
}
