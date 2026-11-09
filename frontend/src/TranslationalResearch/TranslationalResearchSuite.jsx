import React, { useState, useEffect, useMemo } from "react";
import {
  FileText,
  Target,
  FlaskConical,
  Layers,
  Dna,
  Activity,
  ShieldAlert,
  BookmarkCheck,
  Calendar,
  FileCheck2,
  Award,
  BookOpen,
  Save,
  Download,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  Clock,
  Sparkles,
  ChevronRight,
  ChevronLeft
} from "lucide-react";
import { DEFAULT_COMPOUND } from "./data/defaultCompound";
import LiteratureEvidenceDrawer from "./components/LiteratureEvidenceDrawer";
import PageDossier from "./pages/PageDossier";
import PageTargetPathway from "./pages/PageTargetPathway";
import PageAdmeChemistry from "./pages/PageAdmeChemistry";
import PageDdi from "./pages/PageDdi";
import PageDgi from "./pages/PageDgi";
import PagePkPd from "./pages/PagePkPd";
import PageSafetyTox from "./pages/PageSafetyTox";
import PageBiomarkers from "./pages/PageBiomarkers";
import PageClinicalPlan from "./pages/PageClinicalPlan";
import PageRegulatory from "./pages/PageRegulatory";
import PageResearchReport from "./pages/PageResearchReport";
import "./TranslationalResearch.css";

const STEPS = [
  { id: "dossier", num: "00", title: "Compound Dossier", icon: FileText },
  { id: "target_pathway", num: "01", title: "Target & Pathway", icon: Target },
  { id: "adme", num: "A", title: "ADME & Chemistry", icon: FlaskConical },
  { id: "ddi", num: "02", title: "Drug–Drug Interaction", icon: Layers },
  { id: "dgi", num: "03", title: "Drug–Gene Interaction", icon: Dna },
  { id: "pkpd", num: "04", title: "Pharmacokinetics & PD", icon: Activity },
  { id: "safety", num: "05", title: "Safety & Toxicity", icon: ShieldAlert },
  { id: "biomarkers", num: "B", title: "Biomarkers", icon: BookmarkCheck },
  { id: "clinical_plan", num: "C", title: "Clinical Plan", icon: Calendar },
  { id: "regulatory", num: "D", title: "Regulatory Strategy", icon: FileCheck2 },
  { id: "report", num: "06", title: "Research Report", icon: Award }
];

export default function TranslationalResearchSuite() {
  const [compound, setCompound] = useState(() => {
    try {
      const saved = localStorage.getItem("pgx_translational_compound_v1");
      if (saved) return JSON.parse(saved);
    } catch {
    }
    return DEFAULT_COMPOUND;
  });

  const [activeStep, setActiveStep] = useState("dossier");
  const [litDrawerOpen, setLitDrawerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState("");

  const [pageStatuses, setPageStatuses] = useState({
    dossier: "Complete",
    target_pathway: "Complete",
    adme: "Complete",
    ddi: "Complete",
    dgi: "Complete",
    pkpd: "Complete",
    safety: "Complete",
    biomarkers: "Complete",
    clinical_plan: "Complete",
    regulatory: "Complete",
    report: "Complete"
  });

  const [dossierModifiedAfterAnalysis, setDossierModifiedAfterAnalysis] = useState(false);

  const saveToStorage = (updatedCompound) => {
    setCompound(updatedCompound);
    try {
      localStorage.setItem("pgx_translational_compound_v1", JSON.stringify(updatedCompound));
    } catch {
    }
  };

  const handleManualSave = () => {
    saveToStorage({ ...compound, lastModified: new Date().toISOString() });
    showToast(`Compound ${compound.dossier?.compoundName || "Dossier"} saved successfully.`);
  };

  const handleResetToDefault = () => {
    if (window.confirm("Reset all translational pages to preloaded baseline data?")) {
      saveToStorage(DEFAULT_COMPOUND);
      setDossierModifiedAfterAnalysis(false);
      showToast("Reset to preloaded translational compound baseline.");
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

  const handleGenerateAnalysis = () => {
    setDossierModifiedAfterAnalysis(false);
    showToast(`Analysis generated and synchronized for ${compound.dossier?.compoundName || "Compound"}.`);
    const currentIdx = STEPS.findIndex((s) => s.id === activeStep);
    if (currentIdx >= 0 && currentIdx < STEPS.length - 1) {
      setActiveStep(STEPS[currentIdx + 1].id);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const isCurrentPageOutdated = activeStep !== "dossier" && dossierModifiedAfterAnalysis;

  const currentStepObj = STEPS.find((s) => s.id === activeStep) || STEPS[0];
  const currentStepIdx = STEPS.findIndex((s) => s.id === activeStep);

  return (
    <div className="tr-suite-container">
      <header className="tr-suite-topbar">
        <div className="tr-topbar-left">
          <div className="tr-compound-title-group">
            <span className="tr-topbar-label">Translational Research Programme</span>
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
            title="Save compound and analysis state"
          >
            <Save size={15} />
            <span>Save Programme</span>
          </button>

          <button
            type="button"
            className="tr-topbar-btn export"
            onClick={() => {
              setActiveStep("report");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Go to Research Report for PDF/Word exports"
          >
            <Download size={15} />
            <span>Export Report</span>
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
            <strong>Outdated Analysis:</strong> Core compound properties were modified in the Compound Dossier. Please review updated parameters and click <strong>"Generate analysis"</strong> at the bottom of the page to synchronize calculations.
          </div>
        </div>
      )}

      <div className="tr-suite-main-split">
        <aside className="tr-step-sidebar">
          <div className="tr-sidebar-headline">Programme Workflow</div>
          <nav className="tr-step-nav">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const isActive = activeStep === step.id;
              const status = dossierModifiedAfterAnalysis && step.id !== "dossier" ? "Outdated" : pageStatuses[step.id] || "Complete";

              return (
                <button
                  key={step.id}
                  type="button"
                  className={`tr-step-item ${isActive ? "active" : ""}`}
                  onClick={() => {
                    setActiveStep(step.id);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <div className="tr-step-left">
                    <span className="tr-step-num">{step.num}</span>
                    <Icon size={16} className="tr-step-icon" />
                    <span className="tr-step-title">{step.title}</span>
                  </div>

                  <span className={`tr-step-badge badge-${status.toLowerCase().replace(/\s+/g, "-")}`}>
                    {status}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="tr-suite-content-pane">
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

          {activeStep === "adme" && (
            <PageAdmeChemistry
              admeData={compound.admeChemistry}
              dossier={compound.dossier}
              onChangeAdmeData={(val) => saveToStorage({ ...compound, admeChemistry: val })}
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

          {activeStep === "biomarkers" && (
            <PageBiomarkers
              biomarkers={compound.biomarkers}
              onChangeBiomarkers={(val) => saveToStorage({ ...compound, biomarkers: val })}
              onGenerateAnalysis={handleGenerateAnalysis}
            />
          )}

          {activeStep === "clinical_plan" && (
            <PageClinicalPlan
              clinicalPlan={compound.clinicalPlan}
              onChangeClinicalPlan={(val) => saveToStorage({ ...compound, clinicalPlan: val })}
              onGenerateAnalysis={handleGenerateAnalysis}
            />
          )}

          {activeStep === "regulatory" && (
            <PageRegulatory
              regulatoryData={compound.regulatory}
              dossier={compound.dossier}
              onChangeRegulatoryData={(val) => saveToStorage({ ...compound, regulatory: val })}
              onGenerateAnalysis={handleGenerateAnalysis}
            />
          )}

          {activeStep === "report" && (
            <PageResearchReport
              compound={compound}
              reportData={compound.researchReport}
              onChangeReportData={(val) => saveToStorage({ ...compound, researchReport: val })}
              onGenerateAnalysis={handleGenerateAnalysis}
            />
          )}

          <div className="tr-bottom-step-nav">
            <button
              type="button"
              className="tr-btn-outline"
              disabled={currentStepIdx === 0}
              onClick={() => {
                if (currentStepIdx > 0) {
                  setActiveStep(STEPS[currentStepIdx - 1].id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
            >
              <ChevronLeft size={16} />
              <span>Back: {currentStepIdx > 0 ? STEPS[currentStepIdx - 1].title : "Start"}</span>
            </button>

            <span className="tr-step-progress-label">
              Step {currentStepIdx + 1} of {STEPS.length} &bull; {currentStepObj.title}
            </span>

            <button
              type="button"
              className="tr-btn-primary"
              disabled={currentStepIdx === STEPS.length - 1}
              onClick={() => {
                if (currentStepIdx < STEPS.length - 1) {
                  setActiveStep(STEPS[currentStepIdx + 1].id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
            >
              <span>Continue: {currentStepIdx < STEPS.length - 1 ? STEPS[currentStepIdx + 1].title : "Complete"}</span>
              <ChevronRight size={16} />
            </button>
          </div>
        </main>
      </div>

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
