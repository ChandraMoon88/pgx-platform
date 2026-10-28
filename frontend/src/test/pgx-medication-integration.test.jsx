import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

import { ToastProvider } from "../context/ToastContext";
import { MedicationProvider, useMedications } from "../context/MedicationContext";
import ReportDashboard from "../Pharmaco/components/ReportDashboard";

const MOCK_ANALYSIS = {
  format_id: 1,
  format_label: "Format 1 - 23andMe-style TXT (rsid/chromosome/position/genotype)",
  panel_size: 39,
  variants_detected: 2,
  gene_results: [
    {
      gene: "CYP2C19", display_name: "CYP2C19", phenotype_system: "metabolizer",
      diplotype: "*2/*2", phenotype: "Poor Metabolizer", activity_score: 0, tier: 0,
      data_available: true, detected_variants: [], extra_findings: [], drugs: ["Clopidogrel"],
      note: null, tested_alleles: ["*2", "*3"],
    },
  ],
  summary_grid: {
    Actionable: {
      "Lack of Efficacy": ["Clopidogrel"],
      "Lack of Safety": [], "Increased Dose": [], "Reduced Dose": ["Simvastatin"],
    },
    "Level 1A": { "Lack of Efficacy": [], "Lack of Safety": [], "Increased Dose": [], "Reduced Dose": [] },
    "Level 2A": { "Lack of Efficacy": [], "Lack of Safety": [], "Increased Dose": [], "Reduced Dose": [] },
    "Level 3": { "Lack of Efficacy": [], "Lack of Safety": [], "Increased Dose": [], "Reduced Dose": [] },
    Informative: { "Lack of Efficacy": [], "Lack of Safety": [], "Increased Dose": [], "Reduced Dose": [] },
  },
  recommendation_notes: [
    { gene: "CYP2C19", drug: "Clopidogrel", evidence_level: "Actionable", recommendation_type: "Lack of Efficacy", summary: "...", source: "CPIC" },
    { gene: "SLCO1B1", drug: "Simvastatin", evidence_level: "Actionable", recommendation_type: "Reduced Dose", summary: "...", source: "CPIC" },
  ],
  literature_hits: [],
  warnings: [],
  evidence_levels: ["Actionable", "Level 1A", "Level 2A", "Level 3", "Informative"],
  recommendation_types: ["Lack of Efficacy", "Lack of Safety", "Increased Dose", "Reduced Dose"],
  full_recommendation_table: [
    { specialty: "Cardiovascular", drug_class: "Antiplatelet", medicine: "Clopidogrel", recommendation: "Lack of efficacy", evidence: "Actionable" },
    { specialty: "Cardiovascular", drug_class: "Statin", medicine: "Simvastatin", recommendation: "Reduced", evidence: "Actionable" },
    { specialty: "Cardiovascular", drug_class: "Statin", medicine: "Atorvastatin", recommendation: "Standard", evidence: "Actionable" },
    { specialty: "Pain", drug_class: "Opioid", medicine: "Codeine", recommendation: "Standard", evidence: "Actionable" },
  ],
  phenoconversion_alerts: [],
  pediatric_notice: null,
  current_medications: ["Metformin", "Amlodipine", "Simvastatin"],
  disclaimer: "Research use only.",
};

function ChartProbe() {
  const { chronic, current } = useMedications();
  return <div data-testid="chart-probe">{[...chronic, ...current].join(",")}</div>;
}

function renderReport() {
  return render(
    <MemoryRouter initialEntries={["/pgx-report"]}>
      <ToastProvider>
        <MedicationProvider>
          <ChartProbe />
          <Routes>
            <Route path="/pgx-report" element={
              <ReportDashboard analysis={MOCK_ANALYSIS} patientInfo={{ patientName: "Jane Doe" }} fileName="x.txt" onReset={() => {}} />
            } />
            <Route path="/workspace" element={<div>WORKSPACE PAGE</div>} />
          </Routes>
        </MedicationProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe("PGx report -> medication chart integration", () => {
  beforeEach(() => {
    window.localStorage.clear();
    cleanup();
  });

  it("auto-adds the patient's current medications to the shared chart on load", () => {
    renderReport();
    const probe = screen.getByTestId("chart-probe");
    expect(probe.textContent).toContain("Metformin");
    expect(probe.textContent).toContain("Amlodipine");
  });

  it("lets the user add a flagged drug from the summary grid to the chart", () => {
    renderReport();
    fireEvent.click(screen.getByRole("button", { name: /add clopidogrel to your chart/i }));
    const probe = screen.getByTestId("chart-probe");
    expect(probe.textContent).toContain("Clopidogrel");
  });

  it("does not offer to re-add a drug already on the chart", () => {
    renderReport();
    // Simvastatin is both auto-added (via current_medications) AND present
    // in the summary grid -- its "+" button must not render, since it's
    // already on the chart. This is the actual case that matters; a drug
    // absent from the grid entirely (like Metformin) wouldn't have a button
    // regardless, so it wouldn't prove anything about duplicate prevention.
    expect(screen.queryByRole("button", { name: /add simvastatin to your chart/i })).toBeNull();
    expect(screen.getAllByText("Simvastatin").length).toBeGreaterThan(0);
  });

  it("shows the jump-to-check section once the chart has items, and navigates on click", () => {
    renderReport();
    expect(screen.getByText(/continue the analysis/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /check drug interactions/i }));
    expect(screen.getByText("WORKSPACE PAGE")).toBeTruthy();
  });
});

describe("comprehensive Pharmacogenomic recommendations table", () => {
  beforeEach(() => {
    window.localStorage.clear();
    cleanup();
  });

  it("groups every panel drug by specialty, collapsed by default", () => {
    const { container } = renderReport();
    expect(screen.getByText(/pharmacogenomic recommendations/i)).toBeTruthy();
    expect(screen.getByText("Cardiovascular")).toBeTruthy();
    expect(screen.getByText("Pain")).toBeTruthy();
    // Every group's table stays in the DOM (so a printed PDF always shows
    // everything) and is only CSS-hidden on screen via this marker class
    // until expanded -- checked directly here since jsdom's CSS-table-layout
    // support is too limited to trust toBeVisible() on cells inside <table>.
    const tables = container.querySelectorAll(".pgx-rec-table");
    expect(tables.length).toBeGreaterThan(0);
    tables.forEach((t) => expect(t.className).toContain("pgx-rec-table-collapsed"));
  });

  it("expands a specialty group to reveal its medicines and evidence", () => {
    const { container } = renderReport();
    fireEvent.click(screen.getByRole("button", { name: /cardiovascular/i }));
    const cardioTable = screen.getByText("Atorvastatin").closest("table");
    expect(cardioTable.className).not.toContain("pgx-rec-table-collapsed");
    // A group that wasn't clicked stays collapsed.
    const otherCollapsedTables = [...container.querySelectorAll(".pgx-rec-table")].filter(
      (t) => t !== cardioTable
    );
    otherCollapsedTables.forEach((t) => expect(t.className).toContain("pgx-rec-table-collapsed"));
  });

  it("searching auto-expands matching groups and filters out the rest", () => {
    renderReport();
    fireEvent.change(screen.getByPlaceholderText(/search by medicine/i), { target: { value: "Codeine" } });
    expect(screen.getByText("Codeine")).toBeVisible();
    expect(screen.queryByText("Cardiovascular")).toBeNull();
  });
});
