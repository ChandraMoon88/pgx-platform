import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockApiFetch = vi.fn();
const mockFetchServerReportPdf = vi.fn();

vi.mock("../api", async () => {
  const actual = await vi.importActual("../api");
  return {
    ...actual,
    apiFetch: (...args) => mockApiFetch(...args),
    fetchServerReportPdf: (...args) => mockFetchServerReportPdf(...args),
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    token: "test-jwt-token",
    user: { id: 1, role: "admin", email: "admin@clinic.test" },
    updateAnalysisCount: vi.fn(),
    refreshQuota: vi.fn(),
  }),
}));

import UniversalPgxWorkflow from "../Pharmaco/components/UniversalPgxWorkflow";
import CanonicalPgxReportViewer from "../Pharmaco/components/CanonicalPgxReportViewer";
import DrugToGeneReport from "../Pharmaco/components/DrugToGeneReport";
import Settings from "../Admin/Settings";
import PharmacoPage from "../Pharmaco/PharmacoPage";

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams()],
}));

vi.mock("../context/PatientContext", () => ({
  usePatient: () => ({
    patientInfo: null,
    savedPatients: [],
    selectPatient: vi.fn(),
    loadingPatients: false,
  }),
}));

function jsonResponse(body, status = 200, requestId = "req-test-001") {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k) => (String(k).toLowerCase() === "x-request-id" ? requestId : null),
    },
    json: async () => body,
  };
}

function makeSyntheticPayload({
  validated = false,
  clinpgxEnabled = true,
  aiPending = 1,
} = {}) {
  return {
    engine_version: "phase2-v1",
    content_sha256: "abc1234567890def",
    sample_id: "smp-synth-01",
    release: {
      id: 2,
      release_code: "PROV-LOCAL-2026.1",
      clinical_validation_status: validated ? "validated" : "unvalidated_provisional",
      rule_mode: "provisional",
      clinpgx_content_enabled: clinpgxEnabled,
    },
    patient: { name: "Synthetic Subject", mrn: "SYNTH-001" },
    medications_supplied: false,
    medication_section_note: "No medication list supplied - active prescription collisions not evaluated",
    methodology: {
      source_format: "vcf",
      source_encoding: "vcf_gt",
      genome_build: "GRCh38",
      strand_convention: "forward_ref_alt",
      clinpgx_content_enabled: clinpgxEnabled,
      withheld_local_rules_count: 8,
      cpic_draft_matching_report_count: 1,
      no_relationship_disclaimer:
        "absence of a relationship in this knowledge base is not evidence that a drug has no pharmacogenomic relevance",
      gene_allele_coverage_table: [
        {
          gene_symbol: "CYP2C19",
          assessed_alleles: ["*1", "*2"],
          other_cpic_alleles: 30,
          review_status: "informational — for pharmacologist review",
        },
      ],
      data_sources_used: [
        {
          source_key: "cpic",
          source_authority: "CPIC",
          license_name: "CC0 1.0 Universal (Public Domain Dedication)",
          license_url: "https://creativecommons.org/publicdomain/zero/1.0/",
          attribution_text: "Clinical Pharmacogenetics Implementation Consortium (CPIC, https://cpicpgx.org/).",
        },
      ],
      license_notice: clinpgxEnabled ? "License review pending" : null,
    },
    executive_metrics: {
      drugs_evaluated: 3,
      genes_total: 1,
      tier_counts: { Toxicity: 1, Inefficacy: 0, "Reduced Dose": 0, "Increased Dose": 0 },
      inferred_absence_tier_counts: { Toxicity: 0, Inefficacy: 0, "Reduced Dose": 0, "Increased Dose": 0 },
      state_counts: {
        Actionable: 1,
        "Actionable (inferred from absence of assessed variants)": 0,
        "Draft CPIC recommendation available (untiered)": 1,
        "Standard (assessed alleles)": 0,
        "Standard (limited)": 0,
        Indeterminate: 0,
        "Not tested/Reflex": 0,
        "Evidence only (no dosing rule)": 1,
        "No dosing rule in this knowledge base": 0,
      },
    },
    gene_results: [
      {
        gene_symbol: "CYP2C19",
        state: "called",
        diplotype: "*1/*2",
        phenotype: "Intermediate Metabolizer",
        display_phenotype: "Intermediate Metabolizer",
        provisional: false,
        limitations: [],
        supporting_variants: [{ rsid: "rs4244285", genotype: "G/A" }],
        panel_scope_note: "result limited to alleles assessed on this panel",
      },
    ],
    drug_results: [
      {
        canonical_drug_id: 1,
        canonical_name: "SynthDrugA",
        aliases: ["BrandSynthA"],
        drug_class: "Antiplatelet",
        related_genes: ["CYP2C19"],
        specialties: ["Cardiology"],
        state: "Actionable",
        tier: "Toxicity",
        reason: "CYP2C19 Intermediate Metabolizer",
        matched_rules: [
          {
            rule_id: 10,
            provenance: "DATABASE",
            source_authority: "CPIC",
            license_name: "CC0",
            action: "Consider alternative agent.",
          },
        ],
        draft_cpic_recommendations: [],
        annotation_evidence: [],
      },
      {
        canonical_drug_id: 2,
        canonical_name: "SynthDrugB",
        aliases: [],
        drug_class: "PPI",
        related_genes: ["CYP2C19"],
        specialties: ["Gastroenterology"],
        state: "Draft CPIC recommendation available (untiered)",
        tier: null,
        reason: "CPIC recommendation text - draft, tier not assigned, not clinically validated",
        matched_rules: [],
        draft_cpic_recommendations: [
          {
            cpic_recommendation_id: 999,
            cpic_guideline_id: 50,
            cpic_classification: "Moderate",
            population_label: "general",
            banner: "CPIC recommendation text - draft, tier not assigned, not clinically validated",
            source_passage: "Initiate standard dose and monitor efficacy.",
          },
        ],
        annotation_evidence: [],
      },
      {
        canonical_drug_id: 3,
        canonical_name: "SynthDrugC",
        aliases: [],
        drug_class: "Analgesic",
        related_genes: ["CYP2C19"],
        specialties: ["Pain"],
        state: "Evidence only (no dosing rule)",
        tier: null,
        reason: "Annotation-level evidence only",
        matched_rules: [],
        draft_cpic_recommendations: [],
        annotation_evidence: [],
      },
    ],
    draft_cpic_drugs: [],
    specialty_directory: [
      {
        specialty_name: "Cardiology",
        items: [{ canonical_drug_id: 1, canonical_name: "SynthDrugA", state: "Actionable", tier: "Toxicity" }],
      },
    ],
    phenoconversion_alerts: [],
    ddi_alerts: [],
    references_pmids: ["31234567"],
    ai_fallback_section: {
      title: "AI-generated supplementary interpretation (not validated knowledge base)",
      banner: "Generated by gemini-2.5-flash on 2026-12-14; not reviewed by a clinician; do not use for prescribing decisions without review",
      ai_eligible_count: 1,
      ai_grounded_count: 1,
      items: [
        {
          ai_item_key: "cyp2c19:synthdrugc",
          drug_name: "SynthDrugC",
          gene_symbol: "CYP2C19",
          phenotype: "Intermediate Metabolizer",
          provenance: "AI_GENERATED | gemini-2.5-flash | pgx-fallback-v1 | call-1 | grounded",
          review_status: aiPending > 0 ? "pending" : "accepted",
          status: "grounded",
          statements: [
            {
              text: "Summary from cited CPIC pair record.",
              citations: [{ source: "cpic_genes_drugs", citation_id: "12", pmid: "31234567" }],
            },
          ],
        },
      ],
    },
    audit: {
      conversion: {
        source_format: "vcf",
        source_encoding: "vcf_gt",
        genome_build: "GRCh38",
        strand_convention: "forward_ref_alt",
        match_rate: 1.0,
        call_rate: 1.0,
        convention_verified: true,
        replicate_conflicts_count: 0,
        no_call_count: 0,
      },
    },
  };
}

describe("Phase 4 UI Workflow, Mapping Gate, AI Review, Finalize & Org Settings", () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
    mockFetchServerReportPdf.mockReset();
  });

  it("opens the drug-to-gene workbench without a render-time initialization error", () => {
    mockApiFetch.mockImplementation(async () => jsonResponse([]));
    expect(() => render(<DrugToGeneReport />)).not.toThrow();
    expect(screen.getByText(/Drug-to-Gene/i)).toBeInTheDocument();
  });

  it("uploads synthetic VCF, previews coverage, generates report, and filters viewer states/drugs", async () => {
    const synthPayload = makeSyntheticPayload();
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/pgx/org-capabilities") {
        return jsonResponse({
          ai_fallback_enabled: true,
          clinpgx_content_enabled: true,
          report_rule_mode: "provisional",
          ai_disclosure_summary: "Only gene, diplotype/phenotype, and drug name are sent.",
        });
      }
      if (path === "/api/pgx/universal/preview") {
        return jsonResponse({
          status: "coverage_ready",
          source_filename: "synthetic.vcf",
          low_coverage: false,
          encoding_declared_unverified: false,
          conversion: synthPayload.audit.conversion,
          coverage: {
            summary: { genes_called: 1, genes_called_with_limitations: 0, genes_not_tested: 22 },
            genes: [{ gene_symbol: "CYP2C19", coverage_status: "called", called_required_variants: 2, total_required_variants: 2 }],
          },
        });
      }
      if (path === "/api/pgx/universal/generate-report") {
        return jsonResponse({
          report_id: "PGX-SYNTH-001",
          status: "Draft",
          payload: synthPayload,
        }, 201);
      }
      return jsonResponse({}, 404);
    });

    const { container } = render(<UniversalPgxWorkflow token="tok" />);
    await waitFor(() => expect(container.querySelector("#pgx-primary-file")).not.toBeNull());
    expect(screen.queryByTestId("ai-consent-box")).toBeNull();
    expect(screen.queryByText(/Optional Patient & Clinical Context/)).toBeNull();

    const fileInput = container.querySelector("#pgx-primary-file");
    const file = new File(["##fileformat=VCFv4.2\n"], "synthetic.vcf", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));

    await waitFor(() => expect(screen.getByTestId("canonical-pgx-report-viewer")).toBeInTheDocument());
    const generateCall = mockApiFetch.mock.calls.find(([path]) => path === "/api/pgx/universal/generate-report");
    expect(generateCall[1].body.get("patient_age")).toBeNull();
    expect(generateCall[1].body.get("patient_age_unit")).toBeNull();
    expect(generateCall[1].body.get("ai_fallback_consent")).toBeNull();
    expect(generateCall[1].body.get("companion_file")).toBeNull();
    expect(generateCall[1].body.get("dosage_counted_allele")).toBe("alt");
    expect(screen.getByTestId("metric-drugs-evaluated").textContent).toBe("3");
    expect(screen.getByTestId("finalize-report-btn")).toBeDisabled();
    expect(screen.getByTestId("finalize-gate-status").textContent).toContain("knowledge release not clinically validated");

    const searchInput = screen.getByLabelText(/Search Drug Name or Alias/i);
    fireEvent.change(searchInput, { target: { value: "BrandSynthA" } });
    expect(screen.getByTestId("medicines-tab-decisions")).toBeInTheDocument();
    expect(screen.getByTestId("medicines-tab-without")).toBeInTheDocument();
    expect(screen.getAllByText(/SynthDrugA/).length).toBeGreaterThan(0);
  });

  it("reports a backend encoding rejection with request_id and keeps the workspace ALT choice", async () => {
    const runToken = Math.random().toString(36).slice(2);
    const marker = `marker_${runToken}`;
    let previewCount = 0;
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/pgx/org-capabilities") {
        return jsonResponse({ ai_fallback_enabled: false, clinpgx_content_enabled: true });
      }
      if (path === "/api/pgx/universal/generate-report") {
        return jsonResponse({ report_id: "PGX-ENC-001", status: "Draft", payload: makeSyntheticPayload() }, 201);
      }
      if (path === "/api/pgx/universal/preview") {
        previewCount += 1;
        if (previewCount > 1) {
          return jsonResponse({
            status: "coverage_ready",
            conversion: { source_format: "delimited", source_encoding: "dosage_012", convention_verified: false },
            coverage: { summary: { genes_called: 0, genes_called_with_limitations: 0, genes_not_tested: 1 }, genes: [] },
          });
        }
        return jsonResponse(
          {
            detail: {
              error_code: "ENCODING_UNKNOWN",
              detail: "encoding unknown: numeric dosage values require declaration.",
              needs_encoding_declaration: true,
            },
          },
          422,
          "req-num-422"
        );
      }
      return jsonResponse({}, 404);
    });

    const { container } = render(<UniversalPgxWorkflow token="tok" />);
    const fileInput = container.querySelector("#pgx-primary-file");
    fireEvent.change(fileInput, {
      target: { files: [new File([`ID,Genotype\n${marker},1\n`], `${runToken}.csv`, { type: "text/csv" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));

    await waitFor(() => expect(screen.getByTestId("workflow-error-banner")).toBeInTheDocument());
    expect(screen.getByTestId("workflow-error-banner").textContent).toContain("Request ID: req-num-422");
    expect(screen.getByTestId("numeric-encoding-fieldset")).toBeInTheDocument();
    const firstPreviewCall = mockApiFetch.mock.calls.find(([path]) => path === "/api/pgx/universal/preview");
    expect(firstPreviewCall[1].body.get("dosage_counted_allele")).toBe("alt");
    const altRadio = screen.getByLabelText(/Alternate allele dosage/);
    expect(altRadio).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));
    await waitFor(() => expect(screen.getByTestId("canonical-pgx-report-viewer")).toBeInTheDocument());
    const previewCalls = mockApiFetch.mock.calls.filter(([path]) => path === "/api/pgx/universal/preview");
    expect(previewCalls[1][1].body.get("dosage_counted_allele")).toBe("alt");
  });

  it("upload page offers no companion, AI-consent, or patient-context sections and always declares the counted allele", async () => {
    const runToken = Math.random().toString(36).slice(2);
    const marker = `marker_${runToken}`;
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/pgx/org-capabilities") return jsonResponse({ ai_fallback_enabled: false, clinpgx_content_enabled: true });
      if (path === "/api/pgx/universal/generate-report") {
        return jsonResponse({ report_id: "PGX-COMP-001", status: "Draft", payload: makeSyntheticPayload() }, 201);
      }
      if (path === "/api/pgx/universal/preview") {
        return jsonResponse({
          status: "coverage_ready",
          conversion: { source_format: "delimited", source_encoding: "dosage_012", convention_verified: false },
          coverage: { summary: { genes_called: 0, genes_called_with_limitations: 0, genes_not_tested: 1 }, genes: [] },
        });
      }
      return jsonResponse({}, 404);
    });

    const { container } = render(<UniversalPgxWorkflow token="tok" />);
    await waitFor(() => expect(container.querySelector("#pgx-primary-file")).not.toBeNull());
    expect(container.querySelector("#pgx-companion-file")).toBeNull();
    expect(screen.queryByTestId("ai-consent-box")).toBeNull();
    expect(screen.queryByText(/Optional Patient & Clinical Context/)).toBeNull();
    expect(screen.queryByText(/Companion Letters Genotype File/)).toBeNull();
    expect(screen.queryByText(/AI-assisted fallback interpretation consent/)).toBeNull();

    fireEvent.change(container.querySelector("#pgx-primary-file"), {
      target: { files: [new File([`ID,Genotype\n${marker},1\n`], `${runToken}.csv`, { type: "text/csv" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));

    await waitFor(() => expect(screen.getByTestId("canonical-pgx-report-viewer")).toBeInTheDocument());
    const call = mockApiFetch.mock.calls.find(([path]) => path === "/api/pgx/universal/preview");
    expect(call[1].body.get("dosage_counted_allele")).toBe("alt");
    expect(call[1].body.get("companion_file")).toBeNull();
  });

  it("sends the active saved patient identity, context, and medications with the upload", async () => {
    const runToken = Math.random().toString(36).slice(2);
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/pgx/org-capabilities") return jsonResponse({ ai_fallback_enabled: false, clinpgx_content_enabled: true });
      if (path === "/api/pgx/universal/generate-report") {
        return jsonResponse({ report_id: "PGX-PAT-001", status: "Draft", payload: makeSyntheticPayload() }, 201);
      }
      if (path === "/api/pgx/universal/preview") {
        return jsonResponse({
          status: "coverage_ready",
          conversion: { source_format: "delimited", source_encoding: "dosage_012", convention_verified: false },
          coverage: { summary: { genes_called: 0, genes_called_with_limitations: 0, genes_not_tested: 1 }, genes: [] },
        });
      }
      return jsonResponse({}, 404);
    });

    const { container } = render(
      <UniversalPgxWorkflow
        token="tok"
        initialPatient={{
          id: "pt-reg-1",
          patientName: "Rama Krishna",
          patientId: "MRN-9",
          clinical_patient_id: "pt-reg-1",
          age: "42",
          gender: "Male",
          dob: "1982-01-01",
          currentMedications: "Clopidogrel",
        }}
      />
    );
    fireEvent.change(container.querySelector("#pgx-primary-file"), {
      target: { files: [new File(["##fileformat=VCFv4.2\n"], `${runToken}.vcf`, { type: "text/plain" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));

    await waitFor(() => expect(screen.getByTestId("canonical-pgx-report-viewer")).toBeInTheDocument());
    const generateCall = mockApiFetch.mock.calls.find(([path]) => path === "/api/pgx/universal/generate-report");
    expect(generateCall[1].body.get("clinical_patient_id")).toBe("pt-reg-1");
    expect(generateCall[1].body.get("patient_name")).toBe("Rama Krishna");
    expect(generateCall[1].body.get("patient_mrn")).toBe("MRN-9");
    expect(generateCall[1].body.get("patient_dob")).toBe("1982-01-01");
    expect(generateCall[1].body.get("patient_sex")).toBe("Male");
    expect(generateCall[1].body.get("patient_age")).toBe("42");
    expect(generateCall[1].body.get("patient_age_unit")).toBe("years");
    expect(generateCall[1].body.get("medications")).toBe("Clopidogrel");
  });

  it("blocks coverage generation behind mapping confirmation for unrecognized headers and accepts AI proposal", async () => {
    let mappingConfirmed = false;
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/pgx/org-capabilities") {
        return jsonResponse({ ai_fallback_enabled: false, clinpgx_content_enabled: true });
      }
      if (path === "/api/pgx/universal/preview") {
        if (!mappingConfirmed) {
          return jsonResponse({
            status: "mapping_required",
            request_id: "map-req-99",
            provider: "gemini",
            model_id: "gemini-2.5-flash",
            headers: ["col_a", "col_b"],
            shape_rows: [["RSID", "ALLELE_PAIR"]],
            allowed_roles: ["rsid", "genotype", "ignore"],
            proposed_columns: { col_a: "rsid", col_b: "genotype" },
          });
        }
        return jsonResponse({
          status: "coverage_ready",
          conversion: { source_format: "delimited", source_encoding: "letters", match_rate: 1.0, call_rate: 1.0, convention_verified: true },
          coverage: { summary: { genes_called: 1, genes_called_with_limitations: 0, genes_not_tested: 22 }, genes: [] },
        });
      }
      if (path === "/api/pgx/universal/confirm-mapping") {
        mappingConfirmed = true;
        return jsonResponse({ status: "confirmed", request_id: "map-req-99" });
      }
      if (path === "/api/pgx/universal/generate-report") {
        return jsonResponse({ report_id: "PGX-MAP-001", status: "Draft", payload: makeSyntheticPayload() }, 201);
      }
      return jsonResponse({}, 404);
    });

    const { container } = render(<UniversalPgxWorkflow token="tok" />);
    const fileInput = container.querySelector("#pgx-primary-file");
    fireEvent.change(fileInput, {
      target: { files: [new File(["col_a,col_b\nrs4244285,GA\n"], "unfamiliar.csv", { type: "text/csv" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));

    await waitFor(() => expect(screen.getByTestId("column-mapping-step")).toBeInTheDocument());
    expect(screen.queryByTestId("generate-report-btn")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Confirm Mapping & Preview Coverage/i }));
    await waitFor(() => expect(screen.getByTestId("canonical-pgx-report-viewer")).toBeInTheDocument());
  });

  it("enforces AI review gate before finalize on validated release and accepts clinician decision", async () => {
    const validatedWithPendingAi = makeSyntheticPayload({ validated: true, aiPending: 1 });
    const updatedAfterAccept = makeSyntheticPayload({ validated: true, aiPending: 0 });
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/reports/PGX-VAL-1/ai-decisions") {
        return jsonResponse({ success: true, report_payload: updatedAfterAccept });
      }
      return jsonResponse({}, 404);
    });

    const { rerender } = render(
      <CanonicalPgxReportViewer
        reportId="PGX-VAL-1"
        reportMeta={{ status: "Draft" }}
        reportPayload={validatedWithPendingAi}
        token="tok"
        onPayloadUpdated={(nextPayload) => {
          rerender(
            <CanonicalPgxReportViewer
              reportId="PGX-VAL-1"
              reportMeta={{ status: "Draft" }}
              reportPayload={nextPayload}
              token="tok"
            />
          );
        }}
      />
    );

    expect(screen.getByTestId("finalize-report-btn")).toBeDisabled();
    expect(screen.getByTestId("finalize-gate-status").textContent).toContain("1 AI item(s) pending clinician review");

    fireEvent.change(screen.getByPlaceholderText("Password"), { target: { value: "ClinicianPass!1" } });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));

    await waitFor(() => expect(screen.getByTestId("finalize-report-btn")).not.toBeDisabled());
    expect(screen.getByTestId("ai-counter-accepted").textContent).toContain("Accepted: 1");
  });

  it("viewer shows no banned words or symbols for new and old-format payloads (Round 4)", async () => {
    const payload = makeSyntheticPayload();
    const oldPayload = JSON.parse(JSON.stringify(payload));
    oldPayload.drug_results = [
      ...oldPayload.drug_results,
      {
        canonical_drug_id: 99,
        drug_name: "OldDrugNone",
        drug_class: "Other",
        state: "No relationship in this knowledge base for the panel genes",
        tier: null,
        related_genes: ["CYP2D6"],
        matched_rules: [],
        draft_cpic_recommendations: [],
        specialties: [],
      },
    ];
    const { container } = render(
      <CanonicalPgxReportViewer
        reportId="PGX-R4-1"
        reportMeta={{ status: "Draft" }}
        reportPayload={oldPayload}
        token="tok"
      />
    );
    expect(screen.getByTestId("medicines-tab-decisions")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("medicines-tab-without"));
    expect(screen.getByText(/OldDrugNone/)).toBeInTheDocument();
    expect(screen.getByText(/No decision is made for these medicines from this file/)).toBeInTheDocument();
    // Audit tab (admin only) legitimately holds raw internal states; exclude it from the clinical scan.
    const auditEl = container.querySelector('section[aria-label="Audit"]');
    if (auditEl) {
      expect(auditEl.textContent).toContain("Raw drug states");
      auditEl.remove();
    }
    const text = container.textContent || "";
    for (const banned of [
      "No KB Relationship", "KB Relationship", "No relationship", "Indeterminate",
      "Not tested", "Not assessed", "Evidence only", "Evidence-only", "No dosing rule",
      "No result", "Reflex", "Uncalled", "Not Confirmed", "Actionable (inferred",
      "[?]", "[o]", "[E]", "[-]",
    ]) {
      expect(text).not.toContain(banned);
    }
  });

  it("renders safest-default deviation warning and audit metadata on Admin Settings governance panel", async () => {
    mockApiFetch.mockImplementation(async (path) => {
      if (path === "/api/admin/settings") {
        return jsonResponse({ success: true, settings: { organization_name: "Org", director_name: "Dir", session_timeout_mins: 30, retention_years: 7, test_mode: false } });
      }
      if (path === "/api/admin/organization/ai-settings") {
        return jsonResponse({
          report_rule_mode: "provisional",
          ai_fallback_enabled: true,
          ai_free_recall_enabled: false,
          clinpgx_content_enabled: false,
          ai_max_items_per_report: 25,
          audit_updated_at: "2026-12-14T19:00:00Z",
          audit_updated_by: "1:admin@clinic.test",
          warnings: ["ClinPGx excluded"],
        });
      }
      return jsonResponse({}, 404);
    });

    render(<Settings />);
    await waitFor(() => expect(screen.getByTestId("org-governance-warnings")).toBeInTheDocument());
    expect(screen.getByTestId("org-governance-audit-meta").textContent).toContain("1:admin@clinic.test");
  });

  it("uses the workspace alternate dosage convention without asking for a counted allele", async () => {
    render(<PharmacoPage />);
    expect(screen.getByRole("button", { name: /Use an existing patient/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create a new patient/i })).toBeInTheDocument();
    expect(screen.queryByText(/Direct Universal Genotype Upload/i)).not.toBeInTheDocument();

    let capturedCountedAllele = null;
    mockApiFetch.mockImplementation(async (path, opts) => {
      if (path === "/api/pgx/org-capabilities") {
        return jsonResponse({ ai_fallback_enabled: false, clinpgx_content_enabled: true });
      }
      if (path === "/api/pgx/universal/preview") {
        capturedCountedAllele = opts?.body?.get?.("dosage_counted_allele");
        return jsonResponse({ status: "coverage", coverage: 0 });
      }
      return jsonResponse({}, 404);
    });

    const { container } = render(<UniversalPgxWorkflow token="tok" />);
    expect(screen.queryByTestId("numeric-encoding-fieldset")).not.toBeInTheDocument();
    const fileInput = container.querySelector("#pgx-primary-file");
    fireEvent.change(fileInput, {
      target: { files: [new File(["ID,Genotype\nrs4244285,1\n"], "counts.csv", { type: "text/csv" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));

    await waitFor(() => expect(capturedCountedAllele).toBe("alt"));
  });

  it("reveals Genome Build selector when generate-report rejects with BUILD_AMBIGUOUS and resubmits cleanly", async () => {
    let submittedBuild = null;
    mockApiFetch.mockImplementation(async (path, opts) => {
      if (path === "/api/pgx/org-capabilities") {
        return jsonResponse({ ai_fallback_enabled: false, clinpgx_content_enabled: true });
      }
      if (path === "/api/pgx/universal/preview") {
        return jsonResponse({ status: "coverage_ready", coverage: {} });
      }
      if (path === "/api/pgx/universal/generate-report") {
        const b = opts?.body?.get?.("genome_build") || "";
        submittedBuild = b;
        if (!b) {
          return jsonResponse(
            {
              code: "BUILD_AMBIGUOUS",
              error_code: "BUILD_AMBIGUOUS",
              message: "Genome build is not declared for this file.",
              detail: "Genome build is not declared for this file.",
              action: "Select GRCh37 (hg19) or GRCh38 (hg38) under Genome Build below and submit again.",
              needs_build_or_strand: true,
            },
            422,
            "req-build-001"
          );
        }
        return jsonResponse({
          report_id: "PGX-BUILD-OK",
          status: "Draft",
          payload: makeSyntheticPayload(),
        }, 201);
      }
      return jsonResponse({}, 404);
    });

    const { container } = render(<UniversalPgxWorkflow token="tok" />);
    const fileInput = container.querySelector("#pgx-primary-file");
    fireEvent.change(fileInput, {
      target: { files: [new File(["rsid,genotype\nrs4244285,AG\n"], "synthetic_genotype.csv", { type: "text/csv" })] },
    });
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));

    await waitFor(() => expect(screen.getByTestId("build-strand-fieldset")).toBeInTheDocument());
    expect(screen.getByTestId("workflow-error-banner").textContent).toContain("BUILD_AMBIGUOUS");

    fireEvent.change(screen.getByLabelText(/Genome Build/i), { target: { value: "GRCh38" } });
    fireEvent.click(screen.getByRole("button", { name: /Inspect File & Evaluate Coverage/i }));

    await waitFor(() => expect(submittedBuild).toBe("GRCh38"));
    await waitFor(() => expect(screen.getByTestId("canonical-pgx-report-viewer")).toBeInTheDocument());
  });
});
