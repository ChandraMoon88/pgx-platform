import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMedications } from "../context/MedicationContext";
import MedInput from "../components/MedInput";
import { Button } from "../components/ui/Primitives";
import MedicationsPanel from "./panels/MedicationsPanel";
import InteractionsPanel from "./panels/InteractionsPanel";
import FoodPanel from "./panels/FoodPanel";
import SymptomsPanel from "./panels/SymptomsPanel";
import ADRCheckerPanel from "./panels/ADRCheckerPanel";
import CatalogPanel from "./panels/CatalogPanel";
import { useAuth } from "../context/AuthContext";
import "./Workspace.css";

const TABS = [
  { id: "meds", label: "Scan a Prescription", icon: "Rx", moduleKey: "prescription" },
  { id: "interactions", label: "Interactions", icon: "⇄", moduleKey: "ddi" },
  { id: "food", label: "Food & Diet", icon: "◐", moduleKey: "food_interactions" },
  { id: "symptoms", label: "Symptom Search", icon: "✚", moduleKey: "adr_checker" },
  { id: "adr", label: "ADR Checker", icon: "⚠", moduleKey: "adr_checker" },
  { id: "catalog", label: "Catalog", icon: "⌕", moduleKey: "prescription" },
];

const PANELS = {
  meds: MedicationsPanel,
  interactions: InteractionsPanel,
  food: FoodPanel,
  symptoms: SymptomsPanel,
  adr: ADRCheckerPanel,
  catalog: CatalogPanel,
};

export default function Workspace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasAccess } = useAuth();

  const requestedTab = searchParams.get("tab");
  // Check permission for requested tab
  const rawTab = TABS.some((t) => t.id === requestedTab) ? requestedTab : "meds";
  const activeTab = hasAccess(TABS.find((t) => t.id === rawTab)?.moduleKey || "prescription")
    ? rawTab
    : "meds";

  const [chartOpen, setChartOpen] = useState(false); // mobile drawer

  const { chronic, current, add, remove, totalCount, lastAutoFill, maxItems } = useMedications();

  const setTab = (id) => {
    setSearchParams(id === "meds" ? {} : { tab: id }, { replace: false });
    setChartOpen(false);
  };

  const ActivePanel = PANELS[activeTab];

  // Hide sidebar on all interaction/scan panels for a clean 1-column layout
  const isNoSidebarTab =
    activeTab === "meds" ||
    activeTab === "interactions" ||
    activeTab === "food" ||
    activeTab === "symptoms" ||
    activeTab === "adr";

  return (
    <div className={`ws-shell ${isNoSidebarTab ? "ws-shell-no-sidebar" : ""}`}>
      {/* ---------- Persistent chart rail ---------- */}
      {!isNoSidebarTab && (
        <aside className={`ws-chart ${chartOpen ? "ws-chart-open" : ""}`}>
          <div className="ws-chart-perf" aria-hidden="true" />
          <div className="ws-chart-head">
            <span className="ws-chart-mark">Rx</span>
            <div>
              <p className="ws-chart-kicker">My chart</p>
              <p className="ws-chart-count">
                {totalCount} medication{totalCount === 1 ? "" : "s"} on file
              </p>
            </div>
          </div>

          {lastAutoFill && (
            <p className="ws-chart-autofill">
              ⚡ {lastAutoFill.items.length} added from your prescription scan
            </p>
          )}

          <div className="ws-chart-section">
            <p className="ws-chart-label">Chronic / ongoing</p>
            <MedInput
              items={chronic}
              onAdd={(name) => add("chronic", name)}
              onRemove={(name) => remove("chronic", name)}
              placeholder="e.g. Metformin"
              chipTone="brand"
              maxItems={maxItems}
            />
          </div>

          <div className="ws-chart-section">
            <p className="ws-chart-label">New / current</p>
            <MedInput
              items={current}
              onAdd={(name) => add("current", name)}
              onRemove={(name) => remove("current", name)}
              placeholder="e.g. Ibuprofen"
              chipTone="signal"
              maxItems={maxItems}
            />
          </div>

          <p className="ws-chart-hint">
            Entered once here, used automatically across every tab — no retyping.
          </p>
          <button className="ws-chart-scan-link" onClick={() => setTab("meds")}>
            Scan a prescription instead →
          </button>
        </aside>
      )}

      {chartOpen && !isNoSidebarTab && <div className="ws-chart-backdrop" onClick={() => setChartOpen(false)} />}

      {/* ---------- Main workspace ---------- */}
      <div className="ws-main">
        {!isNoSidebarTab && (
          <button className="ws-chart-toggle" onClick={() => setChartOpen(true)}>
            Rx My Chart ({totalCount})
          </button>
        )}

        {/* Main Panel Content */}
        <div className="ws-panel" role="tabpanel">
          <ActivePanel goToTab={setTab} />
        </div>
      </div>
    </div>
  );
}
