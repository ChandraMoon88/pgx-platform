// Round 6 Part C/D viewer contracts: chips, CYP4F2 template, tacrolimus
// encoding blocker, without-decision count parity, and the Audit source trace.
import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    token: "test-jwt-token",
    user: { id: 1, role: "admin", email: "admin@clinic.test" },
    updateAnalysisCount: vi.fn(),
    refreshQuota: vi.fn(),
  }),
}));

vi.mock("../api", async () => {
  const actual = await vi.importActual("../api");
  return { ...actual, apiFetch: vi.fn(async () => ({ ok: false, json: async () => ({}) })) };
});

import CanonicalPgxReportViewer from "../Pharmaco/components/CanonicalPgxReportViewer";

function makePayload({ cyp3a5Called = false } = {}) {
  return {
    engine_version: "test",
    sample_id: "smp-r6",
    release: { id: 2, release_code: "PROV-LOCAL-2026.1", clinical_validation_status: "unvalidated_provisional", rule_mode: "provisional" },
    patient: { name: "Round Six", mrn: "R6-1", sex: "Male", age_years: 61 },
    medications_supplied: false,
    executive_metrics: {
      drugs_evaluated: 4,
      tier_counts: { Toxicity: 0, Inefficacy: 0, "Reduced Dose": 1, "Increased Dose": 0, Standard: 1 },
      state_counts: {},
    },
    methodology: {},
    audit: { conversion: {} },
    gene_results: [
      {
        gene_symbol: "ABCG2", state: "called", diplotype: "*2/*2", display_diplotype: "*2/*2 (c.421C>A, rs2231142)",
        phenotype: "Poor Function", display_phenotype: "Poor Function", called_snps: 1, total_panel_snps: 1,
        missing_loci: [], indeterminate_loci: [], limitations: [], rsids: [],
      },
      {
        gene_symbol: "SLCO1B1", state: "called", diplotype: "*1/*1b", display_diplotype: "*1/*1b",
        phenotype: "Normal Function", display_phenotype: "Normal Function (for assessed alleles)",
        called_snps: 2, total_panel_snps: 2, missing_loci: [], indeterminate_loci: [], limitations: [], rsids: [],
      },
      cyp3a5Called
        ? {
            gene_symbol: "CYP3A5", state: "called", diplotype: "*3/*3", display_diplotype: "*3/*3",
            phenotype: "Non-expresser", display_phenotype: "Non-expresser",
            called_snps: 1, total_panel_snps: 1, missing_loci: [], indeterminate_loci: [], limitations: [], rsids: [],
          }
        : {
            gene_symbol: "CYP3A5", state: "indeterminate", diplotype: "Indeterminate", display_diplotype: null,
            phenotype: "Incomplete", display_phenotype: null,
            called_snps: 0, total_panel_snps: 1, missing_loci: [], indeterminate_loci: ["rs776746"], limitations: [], rsids: [],
          },
      {
        gene_symbol: "CYP4F2", state: "called", diplotype: "*1/*3", display_diplotype: "*1/*3",
        phenotype: "CYP4F2 rs2108622 C/T", display_phenotype: "CYP4F2 rs2108622 C/T",
        called_snps: 1, total_panel_snps: 1, missing_loci: [], indeterminate_loci: [], limitations: [],
        rsids: [{ rsid: "rs2108622", alleles: "C/T", classification: "called" }],
      },
    ],
    drug_results: [
      {
        canonical_drug_id: 10, drug_name: "Rosuvastatin", drug_class: "Statin", tier: "Reduced Dose",
        state: "Actionable", related_genes: ["ABCG2", "SLCO1B1"],
        specialties: [{ specialty_id: "cardiovascular", specialty_name: "Cardiovascular", sort_order: 2 }],
        matched_rules: [{ rule_id: 42, gene_symbol: "ABCG2", required_genes: ["ABCG2", "SLCO1B1"], dose_directive: "Limit dose", source_authority: "CPIC", source_version: "2022", evidence_level: "1A" }],
      },
      {
        canonical_drug_id: 11, drug_name: "Atorvastatin", drug_class: "Statin", tier: "Standard",
        state: "Standard (assessed alleles)", related_genes: ["SLCO1B1"],
        specialties: [{ specialty_id: "cardiovascular", specialty_name: "Cardiovascular", sort_order: 2 }],
        matched_rules: [{ rule_id: 43, gene_symbol: "SLCO1B1", required_genes: ["SLCO1B1"], dose_directive: "Standard dose", source_authority: "CPIC", source_version: "2022", evidence_level: "1A" }],
      },
      {
        canonical_drug_id: 12, drug_name: "Tacrolimus", drug_class: "Immunosuppressant", tier: null,
        state: "Indeterminate", related_genes: ["CYP3A5"],
        specialties: [{ specialty_id: "immunosuppressant", specialty_name: "Immunosuppressants", sort_order: 6 }],
        matched_rules: [], withheld_pending_verification: true, unverified_rsids: ["rs776746"],
      },
      {
        canonical_drug_id: 13, drug_name: "Warfarin", drug_class: "Anticoagulant", tier: null,
        state: "Indeterminate", related_genes: ["CYP2C9"],
        specialties: [{ specialty_id: "cardiovascular", specialty_name: "Cardiovascular", sort_order: 2 }],
        matched_rules: [],
      },
    ],
    specialty_directory: [],
    references_pmids: [],
    source_trace: {
      version: 1,
      specialty_summary: [
        { specialty_id: "cardiovascular", specialty_name: "Cardiovascular", screened: 3, with_decision: 2, without_decision: 1 },
        { specialty_id: "immunosuppressant", specialty_name: "Immunosuppressants", screened: 1, with_decision: 0, without_decision: 1 },
      ],
      medicines: [
        {
          canonical_drug_id: 10, drug_name: "Rosuvastatin", drug_class: "Statin",
          specialty: { specialty_id: "cardiovascular", specialty_name: "Cardiovascular" },
          decision_key: "Reduced Dose", provenance: "DATABASE RULE", provenance_note: "no AI used",
          rules: [{ table: "master_pgx_rules", id: 42, columns: { dose_directive: "Limit dose" } }],
          driving_genes: [], no_decision_chain: null, evidence_only_annotations: [], ai: { invoked: false },
          lookup_sqls: ["SELECT * FROM master_pgx_rules WHERE id IN (42)"],
        },
      ],
      genotype: [],
      rules_used: {},
      evidence_only_annotations: [],
      ai: { invoked: false, statement: "AI not invoked", zero_row_query: "SELECT id FROM pgx_ai_fallback_cache WHERE request_id IN ('<none>')", items: [] },
    },
  };
}

describe("Round 6 viewer contracts", () => {
  it("shows transporter/CYP3A5 chip labels and CYP4F2 genotype-only phenotype", () => {
    const { container } = render(
      <CanonicalPgxReportViewer reportId="PGX-R6-1" reportMeta={{ status: "Draft" }} reportPayload={makePayload()} token="tok" />
    );
    const text = container.textContent || "";
    expect(text).toContain("Poor Function");
    expect(text).toContain("Normal Function");
    expect(text).toContain("Genotype only: C/T");
    expect(text).not.toContain("POOR (PM)");
    expect(text).not.toContain("NORMAL (NM)");
  });

  it("shows Non-expresser chip for called CYP3A5", () => {
    const { container } = render(
      <CanonicalPgxReportViewer reportId="PGX-R6-2" reportMeta={{ status: "Draft" }} reportPayload={makePayload({ cyp3a5Called: true })} token="tok" />
    );
    expect(container.textContent || "").toContain("Non-expresser");
  });

  it("tacrolimus blocker text and without-decision count parity", () => {
    const payload = makePayload();
    const { container } = render(
      <CanonicalPgxReportViewer reportId="PGX-R6-3" reportMeta={{ status: "Draft" }} reportPayload={payload} token="tok" />
    );
    fireEvent.click(screen.getByTestId("medicines-tab-without"));
    const panel = container.querySelector("#medicines-list-panel");
    const text = panel?.textContent || "";
    expect(text).toContain("Verify how CYP3A5 rs776746 was encoded");
    const withoutExpected = payload.drug_results.filter((d) => !d.tier).length;
    const rows = panel?.querySelectorAll("tbody tr") || [];
    expect(rows.length).toBe(withoutExpected);
  });

  it("Audit source trace tab lists medicines and shows cited raw rows on click", () => {
    render(
      <CanonicalPgxReportViewer reportId="PGX-R6-4" reportMeta={{ status: "Draft" }} reportPayload={makePayload()} token="tok" />
    );
    fireEvent.click(screen.getByTestId("audit-subtab-trace"));
    expect(screen.getByTestId("source-trace-row")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("source-trace-row"));
    const detail = screen.getByTestId("source-trace-detail");
    expect(detail.textContent).toContain("master_pgx_rules");
    expect(detail.textContent).toContain("Limit dose");
    expect(detail.textContent).toContain("DATABASE RULE");
  });

  it("clinical viewer text has no banned rule wording outside Audit", () => {
    const { container } = render(
      <CanonicalPgxReportViewer reportId="PGX-R6-5" reportMeta={{ status: "Draft" }} reportPayload={makePayload()} token="tok" />
    );
    const auditEl = container.querySelector('section[aria-label="Audit"]');
    if (auditEl) auditEl.remove();
    const text = container.textContent || "";
    for (const banned of [
      "No active dosing rule", "An active dosing rule", "dosing rule matched", "rule exists",
      "No dosing rule", "Evidence only", "Indeterminate", "Not tested", "Withheld",
    ]) {
      expect(text).not.toContain(banned);
    }
    expect(text).not.toMatch(/\brule(s)?\b/i);
  });
});
