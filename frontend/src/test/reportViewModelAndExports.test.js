import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render } from "@testing-library/react";

const capturedPdfText = {};

vi.mock("jspdf", async () => {
  const actual = await vi.importActual("jspdf");
  class MockJsPDF extends actual.jsPDF {
    constructor(...args) {
      super(...args);
      this.save = (filename) => {
        let combined = "";
        const pages = this.internal?.pages || [];
        for (let i = 1; i < pages.length; i += 1) {
          if (Array.isArray(pages[i])) combined += pages[i].join("\n") + "\n";
        }
        capturedPdfText[filename] = combined;
      };
    }
  }
  return { ...actual, jsPDF: MockJsPDF };
});

vi.mock("file-saver", () => ({
  saveAs: vi.fn(),
}));
import {
  buildUnifiedReportViewModel,
  STANDARD_NO_ADJUSTMENT_TEXT,
} from "../Pharmaco/components/reportViewModel";
import { deriveClinicalReportData } from "../Pharmaco/components/reportDataHelpers";
import { buildTranslationalReportModel } from "../Pharmaco/components/translationalReportData";
import TranslationalReportView from "../Pharmaco/components/TranslationalReportView";
import RecommendationTable from "../Pharmaco/components/RecommendationTable";
import { WITHHELD_NEUTRAL_STYLE } from "../Pharmaco/components/reportContent";
import {
  SharedSummariesAndNotices,
  SharedInputAndAssumptionsBlock,
  SharedGeneResultsTable,
  SharedWhatWouldCompleteBlock,
  SharedTechnicalAppendix,
} from "../Pharmaco/components/SharedReportBlocks";
import {
  exportStandardReportToPDF,
  exportComprehensiveReportToPDF,
  exportTranslationalReportToPDF,
} from "../Pharmaco/components/ExportPDF";
import {
  exportStandardReportToWord,
  exportComprehensiveReportToWord,
  exportTranslationalReportToWord,
} from "../Pharmaco/components/ExportWord";

const RAW_INTERNAL_CODES = [
  "NOT_ASSAYABLE_FROM_SNP_DOSAGE",
  "MISSING_FROM_FILE",
  "ORIENTATION_UNVERIFIED",
  "Format 2",
];

function makeSyntheticAnalysis(overrides = {}) {
  const baseGenes = [
    {
      gene: "SLCO1B1",
      diplotype: "*1/*1",
      phenotype: "Normal Function",
      phenotype_system: "transporter",
      activity_score: null,
      status: "Complete",
      coverage_status: "complete",
      called_snps: 2,
      total_panel_snps: 2,
      data_available: true,
      tier: 2,
      missing_loci: [],
      indeterminate_loci: [],
      locus_reasons: { rs4149056: "CALLED", rs2306283: "CALLED" },
      tested_alleles: ["*1", "*5"],
    },
    {
      gene: "ABCG2",
      diplotype: "*2/*2",
      phenotype: "Poor Function",
      phenotype_system: "transporter",
      activity_score: null,
      status: "Complete",
      coverage_status: "complete",
      called_snps: 1,
      total_panel_snps: 1,
      data_available: true,
      tier: 0,
      missing_loci: [],
      indeterminate_loci: [],
      locus_reasons: { rs2231142: "CALLED" },
      tested_alleles: ["*1", "*2"],
    },
    {
      gene: "CYP2C9",
      diplotype: "*1/*2",
      phenotype: "Intermediate Metabolizer",
      phenotype_system: "metabolizer",
      activity_score: 1.5,
      status: "Complete",
      coverage_status: "complete",
      called_snps: 3,
      total_panel_snps: 3,
      data_available: true,
      tier: 1,
      missing_loci: [],
      indeterminate_loci: [],
      locus_reasons: { rs1799853: "CALLED", rs1057910: "CALLED" },
      tested_alleles: ["*1", "*2", "*3"],
    },
    {
      gene: "CYP2D6",
      diplotype: "*1/*1",
      phenotype: "Normal Metabolizer",
      phenotype_system: "metabolizer",
      activity_score: 2.0,
      status: "Partial",
      coverage_status: "partial",
      called_snps: 4,
      total_panel_snps: 6,
      data_available: false,
      tier: null,
      missing_loci: ["rs3892097"],
      indeterminate_loci: ["CYP2D6*5"],
      locus_reasons: { rs3892097: "MISSING_FROM_FILE", "CYP2D6*5": "NOT_ASSAYABLE_FROM_SNP_DOSAGE" },
      tested_alleles: ["*1", "*10"],
    },
    {
      gene: "CYP3A5",
      diplotype: "Indeterminate",
      phenotype: "Orientation Unverified",
      phenotype_system: "metabolizer",
      activity_score: null,
      status: "Orientation Unverified",
      coverage_status: "orientation_unverified",
      called_snps: 0,
      total_panel_snps: 1,
      data_available: false,
      tier: null,
      missing_loci: [],
      indeterminate_loci: ["rs776746"],
      locus_reasons: { rs776746: "ORIENTATION_UNVERIFIED" },
      tested_alleles: ["*3"],
    },
    {
      gene: "CYP4F2",
      diplotype: "C/T (*1/*3)",
      phenotype: "rs2108622 (CYP4F2*3): variant carrier (one copy). Warfarin dose-requirement modifier. No CPIC phenotype or activity score.",
      phenotype_system: "modifier",
      activity_score: null,
      status: "Complete",
      coverage_status: "complete",
      called_snps: 1,
      total_panel_snps: 1,
      data_available: true,
      tier: null,
      missing_loci: [],
      indeterminate_loci: [],
      locus_reasons: { rs2108622: "CALLED" },
      tested_alleles: ["*3"],
    },
    {
      gene: "VKORC1",
      diplotype: "-1639 G>A",
      phenotype: "High Sensitivity (Heterozygous)",
      phenotype_system: "modifier",
      activity_score: null,
      status: "Complete",
      coverage_status: "complete",
      called_snps: 1,
      total_panel_snps: 1,
      data_available: true,
      tier: 1,
      missing_loci: [],
      indeterminate_loci: [],
      locus_reasons: { rs9923231: "CALLED" },
      tested_alleles: ["rs9923231"],
    },
    {
      gene: "NAT2",
      diplotype: "Indeterminate",
      phenotype: "Phase required",
      phenotype_system: "metabolizer",
      activity_score: null,
      status: "Phase Required",
      coverage_status: "phase_required",
      phase_status: "Phase required",
      candidate_diplotypes: ["*4/*5", "*5/*6"],
      candidate_phenotypes: ["Intermediate Acetylator", "Slow Acetylator"],
      most_cautious_phenotype: "Slow Acetylator",
      called_snps: 5,
      total_panel_snps: 5,
      data_available: false,
      tier: null,
      missing_loci: [],
      indeterminate_loci: [],
      locus_reasons: {},
      tested_alleles: ["*4", "*5", "*6"],
    },
    {
      gene: "NUDT15",
      diplotype: "Indeterminate (*4 detected)",
      phenotype: "Uncertain function (*4 carrier)",
      phenotype_system: "metabolizer",
      activity_score: null,
      status: "Incomplete Coverage",
      coverage_status: "incomplete",
      review_required: true,
      called_snps: 2,
      total_panel_snps: 3,
      data_available: false,
      tier: null,
      missing_loci: ["rs116855232"],
      indeterminate_loci: [],
      locus_reasons: { rs116855232: "MISSING_FROM_FILE" },
      tested_alleles: ["*4"],
    },
  ];

  const baseRecs = [
    {
      specialty: "Cardiology",
      drug_class: "HMG-CoA Reductase Inhibitor",
      medicine: "Rosuvastatin",
      primary_gene: "SLCO1B1",
      genes_involved: ["SLCO1B1", "ABCG2"],
      recommendation: "REDUCE",
      recommendation_key: "REDUCE",
      status_code: "assessed",
      assessment_status: "Actionable",
      evidence: "1A",
      severity: "Moderate",
      tier: "Approved",
      actionability_basis: "ABCG2 Poor Function (*2/*2) with SLCO1B1 Normal Function: Initiate rosuvastatin at <=20 mg/day.",
      source_authority: "CPIC",
      source_version: "2022.1",
      provisional: true,
      dosage_convention_assumed: true,
    },
    {
      specialty: "Cardiology",
      drug_class: "HMG-CoA Reductase Inhibitor",
      medicine: "Simvastatin",
      primary_gene: "SLCO1B1",
      genes_involved: ["SLCO1B1"],
      recommendation: "STANDARD",
      recommendation_key: "STANDARD",
      status_code: "assessed",
      assessment_status: "Standard",
      evidence: "1A",
      severity: "Minimal",
      tier: "Approved",
      actionability_basis: "Prescribe desired starting dose and adjust doses based on disease-specific guidelines.",
      source_authority: "CPIC",
      source_version: "2022.1",
      provisional: true,
      dosage_convention_assumed: true,
    },
    {
      specialty: "Cardiology",
      drug_class: "HMG-CoA Reductase Inhibitor",
      medicine: "Pravastatin",
      primary_gene: "SLCO1B1",
      genes_involved: ["SLCO1B1"],
      recommendation: "STANDARD",
      recommendation_key: "STANDARD",
      status_code: "assessed",
      assessment_status: "Standard",
      evidence: "1A",
      severity: "Minimal",
      tier: "Approved",
      actionability_basis: "Prescribe desired starting dose; monitor standard lipid targets.",
      source_authority: "CPIC",
      source_version: "2022.1",
      provisional: true,
      dosage_convention_assumed: true,
    },
    {
      specialty: "Cardiology",
      drug_class: "HMG-CoA Reductase Inhibitor",
      medicine: "Lovastatin",
      primary_gene: "SLCO1B1",
      genes_involved: ["SLCO1B1"],
      recommendation: "STANDARD",
      recommendation_key: "STANDARD",
      status_code: "assessed",
      assessment_status: "Standard",
      evidence: "1A",
      severity: "Minimal",
      tier: "Approved",
      actionability_basis: "SLCO1B1 Normal Function (*1/*1); use standard adult starting dose 20 mg daily as clinically indicated.",
      source_authority: "CPIC",
      source_version: "2022.1",
      provisional: true,
      dosage_convention_assumed: true,
    },
    {
      specialty: "Pain & NSAIDs",
      drug_class: "NSAID",
      medicine: "Celecoxib",
      primary_gene: "CYP2C9",
      genes_involved: ["CYP2C9"],
      recommendation: "STANDARD",
      recommendation_key: "STANDARD",
      status_code: "assessed",
      assessment_status: "Standard",
      evidence: "1A",
      severity: "Minimal",
      tier: "Approved",
      actionability_basis: "Initiate therapy with recommended starting dose (200 mg/day for osteoarthritis).",
      source_authority: "CPIC",
      source_version: "2020.1",
      provisional: true,
      dosage_convention_assumed: true,
    },
    {
      specialty: "Transplant & Immunology",
      drug_class: "Calcineurin Inhibitor",
      medicine: "Tacrolimus",
      primary_gene: "CYP3A5",
      genes_involved: ["CYP3A5"],
      recommendation: "ORIENTATION UNVERIFIED",
      recommendation_key: "ORIENTATION UNVERIFIED",
      status_code: "orientation_unverified",
      assessment_status: "Withheld",
      evidence: "1A",
      severity: "n/a",
      tier: "Withheld",
      why_withheld: "ORIENTATION_UNVERIFIED at rs776746 in Format 2 upload.",
      source_authority: "CPIC",
      source_version: "2015.1",
      provisional: false,
      dosage_convention_assumed: true,
    },
    {
      specialty: "Endocrinology",
      drug_class: "Meglitinide",
      medicine: "Repaglinide",
      primary_gene: "SLCO1B1",
      genes_involved: ["SLCO1B1"],
      recommendation: "NOT ASSESSED",
      recommendation_key: "NOT ASSESSED",
      status_code: "not_assessed",
      assessment_status: "Withheld",
      evidence: "3",
      severity: "n/a",
      tier: "Withheld",
      why_withheld: "No validated CPIC or DPWG clinical guideline.",
      source_authority: "None",
      source_version: "n/a",
      provisional: false,
      dosage_convention_assumed: false,
    },
  ];

  return {
    format_id: "format_2_dosage_csv",
    format_label: "Format 2 — rsID + Dosage (0/1/2)",
    genome_build: "GRCh37",
    dosage_build: "unspecified",
    dosage_counted_allele: "alt",
    dosage_convention_assumed: true,
    dosage_convention: {
      dosage_convention_assumed: true,
      active_counted_allele: "alt",
      source_file_verified: false,
    },
    total_file_rows: 100,
    rows_parsed: 100,
    variants_detected: 25,
    non_panel_variants_count: 70,
    no_call_count: 2,
    indeterminate_count: 3,
    cpic_activity_score_genes: ["CYP2C9", "CYP2D6", "DPYD"],
    gene_results: baseGenes,
    full_recommendation_table: baseRecs,
    specialty_catalog: [
      { id: 1, name: "Cardiology", sort_order: 1 },
      { id: 2, name: "Pain & NSAIDs", sort_order: 2 },
      { id: 3, name: "Transplant & Immunology", sort_order: 3 },
      { id: 4, name: "Endocrinology", sort_order: 4 },
    ],
    phenoconversion_alerts: [],
    current_medications: [],
    knowledge_provenance: {
      engine_version: "2.1.0",
      release_code: "TEST-SNAPSHOT",
      clinical_validation_status: "PROVISIONAL",
      dosage_build: "unspecified",
      dosage_counted_allele: "alt",
      dosage_convention_assumed: true,
      counts_by_reason: {
        CALLED: 15,
        MISSING_FROM_FILE: 2,
        NOT_ASSAYABLE_FROM_SNP_DOSAGE: 1,
        ORIENTATION_UNVERIFIED: 1,
      },
      cpic_snapshot_provenance: {
        snapshot_sha256: "abcdef1234567890abcdef1234567890",
        retrieved_at_utc: "2026-12-08T10:25:53.723943+00:00",
      },
    },
    palindromic_withheld_loci: [],
    unassayed_clinical_targets: [
      { gene: "HLA-B*58:01", drugs: ["Allopurinol"], note: "Dedicated HLA typing required." },
    ],
    ...overrides,
  };
}

describe("PGx Unified Report View-Model & Cross-Format Safety Contracts", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("produces identical counts, keys, severities, statuses, and gene calls across Standard, Comprehensive, and Translational", () => {
    const analysis = makeSyntheticAnalysis();
    const patient = { patientName: "Adult Test", dob: "1980-05-10", gender: "Male", height: "175", weight: "75", currentMedications: "" };
    const center = { name: "Clinic A", clinicianName: "Dr. Smith" };

    const std = deriveClinicalReportData(analysis, patient, center);
    const comp = buildUnifiedReportViewModel(analysis, patient, center, []);
    const trans = buildTranslationalReportModel(analysis, patient, center, []);

    expect(std.vm.counts).toEqual(comp.counts);
    expect(trans.metrics.catalogTotal).toBe(comp.counts.catalogTotal);
    expect(trans.metrics.totalEvaluated).toBe(comp.counts.assessed);
    expect(trans.metrics.standardCount).toBe(comp.counts.standard);
    expect(trans.metrics.reducedCount).toBe(comp.counts.reduce);
    expect(trans.metrics.toxicityCount).toBe(comp.counts.toxicity);
    expect(trans.metrics.inefficacyCount).toBe(comp.counts.lackOfEfficacy);
    expect(trans.metrics.increasedCount).toBe(comp.counts.increase);
    expect(trans.metrics.withheldCount).toBe(comp.counts.withheld);

    expect(std.vm.catalog.rows.map((r) => [r.medicine, r.recommendation_key, r.severity, r.driverGene])).toEqual(
      comp.catalog.rows.map((r) => [r.medicine, r.recommendation_key, r.severity, r.driverGene])
    );
    expect(trans.vm.catalog.rows.map((r) => [r.medicine, r.recommendation_key, r.severity, r.driverGene])).toEqual(
      comp.catalog.rows.map((r) => [r.medicine, r.recommendation_key, r.severity, r.driverGene])
    );

    expect(trans.molecularGenes.map((g) => [g.gene, g.diplotype, g.phenotype])).toEqual(
      comp.genes.rows.map((g) => [g.gene, g.diplotype, g.phenotype])
    );
  });

  it("enforces CYP4F2/VKORC1/ABCG2 activity-score suppression and MRS Not applicable when no meds are reported", () => {
    const analysis = makeSyntheticAnalysis();
    const vm = buildUnifiedReportViewModel(analysis, { patientName: "Adult", dob: "1985-01-01", currentMedications: "" }, {}, []);

    const cyp4f2 = vm.genes.rows.find((g) => g.gene === "CYP4F2");
    expect(cyp4f2.activityScore).toBeNull();
    expect(cyp4f2.activityScoreDisplay).toBe("Not defined by CPIC");
    expect(cyp4f2.phenotype).toContain("No CPIC phenotype or activity score");
    expect(cyp4f2.isMetabolizerForGauge).toBe(false);

    const vkorc1 = vm.genes.rows.find((g) => g.gene === "VKORC1");
    expect(vkorc1.activityScore).toBeNull();
    expect(vkorc1.isMetabolizerForGauge).toBe(false);

    const abcg2 = vm.genes.rows.find((g) => g.gene === "ABCG2");
    expect(abcg2.activityScore).toBeNull();

    const cyp2c9 = vm.genes.rows.find((g) => g.gene === "CYP2C9");
    expect(cyp2c9.activityScore).toBe(1.5);
    expect(cyp2c9.activityScoreDisplay).toContain("1.5");

    expect(vm.mrs.applicable).toBe(false);
    expect(vm.mrs.riskLevel).toBe("Not Applicable");
  });

  it("marks EVERY assumed-dosage clinical row Provisional including STANDARD, and never emits Rosuvastatin as alternative when ABCG2 is poor", () => {
    const analysis = makeSyntheticAnalysis();
    const vm = buildUnifiedReportViewModel(analysis, { patientName: "Adult", dob: "1985-01-01" }, {}, []);
    const simvastatin = vm.catalog.rows.find((r) => r.medicine === "Simvastatin");
    const lovastatin = vm.catalog.rows.find((r) => r.medicine === "Lovastatin");
    const rosuvastatin = vm.catalog.rows.find((r) => r.medicine === "Rosuvastatin");

    expect(simvastatin.recommendation_key).toBe("STANDARD");
    expect(simvastatin.provisional).toBe(true);
    expect(lovastatin.driverGene).toBe("SLCO1B1");
    expect(rosuvastatin.driverGene).toContain("ABCG2");
    expect(rosuvastatin.recommendation_key).toBe("REDUCE");
    expect(rosuvastatin.safeAlternatives.some((a) => a.medicine === "Rosuvastatin")).toBe(false);
    expect(vm.catalog.assessedRows.every((r) => r.provisional === true)).toBe(true);
  });

  it("enforces paediatric notice, anthropometric plausibility warnings, and suppresses adult fixed mg dosing for age < 18", () => {
    const analysis = makeSyntheticAnalysis();
    const childInfo = {
      patientName: "Child Sample",
      age: "10",
      dob: "2016-05-10",
      height: "130",
      weight: "13",
      currentMedications: "",
    };
    const vm = buildUnifiedReportViewModel(analysis, childInfo, {}, [], new Date("2026-12-09T00:00:00Z"));

    expect(vm.patient.isPediatric).toBe(true);
    expect(vm.patient.pediatricNotice).toBeTruthy();
    expect(vm.patient.anthropometricWarnings.some((w) => w.includes("13 kg") && w.includes("10"))).toBe(true);

    const celecoxib = vm.catalog.rows.find((r) => r.medicine === "Celecoxib");
    expect(celecoxib.displayBasis).not.toMatch(/200\s*mg/i);

    const lovastatin = vm.catalog.rows.find((r) => r.medicine === "Lovastatin");
    expect(lovastatin.displayBasis).toBe(STANDARD_NO_ADJUSTMENT_TEXT);
  });

  it("handles missing age, missing weight, phase-required gene, orientation-unverified gene, and palindromic-only upload cleanly", () => {
    const analysis = makeSyntheticAnalysis({
      palindromic_withheld_loci: ["rs123456", "rs999999"],
    });
    const vmMissing = buildUnifiedReportViewModel(
      analysis,
      { patientName: "No Anthropometrics", dob: "", age: "", height: "", weight: "" },
      {},
      []
    );
    expect(vmMissing.patient.ageDisplay).toBe("Not Recorded");
    expect(vmMissing.patient.weightDisplay).toBe("Not Recorded");
    expect(vmMissing.patient.isPediatric).toBe(false);
    expect(vmMissing.inputAndAssumptions.palindromicNotice).toContain("rs123456");

    const nat2 = vmMissing.genes.rows.find((g) => g.gene === "NAT2");
    expect(nat2.candidateDiplotypes).toEqual(["*4/*5", "*5/*6"]);
    expect(nat2.mostCautiousPhenotype).toBe("Slow Acetylator");

    const nudt15 = vmMissing.genes.rows.find((g) => g.gene === "NUDT15");
    expect(nudt15.reviewRequired).toBe(true);

    expect(vmMissing.whatWouldComplete.some((w) => w.gene === "Palindromic SNPs")).toBe(true);
    expect(vmMissing.whatWouldComplete.some((w) => w.gene === "CYP3A5" && w.actionNeeded.includes("build"))).toBe(true);
  });

  it("renders main body React views without raw internal codes, Safer Option, High/Moderate Action, or Collisions +30", () => {
    const analysis = makeSyntheticAnalysis({ palindromic_withheld_loci: ["rs123456"] });
    const childInfo = { patientName: "Child Sample", age: "10", height: "130", weight: "13", currentMedications: "" };
    const vm = buildUnifiedReportViewModel(analysis, childInfo, {}, []);
    const transModel = buildTranslationalReportModel(analysis, childInfo, {}, []);

    const { container: sharedContainer } = render(
      React.createElement(
        "div",
        null,
        React.createElement(SharedSummariesAndNotices, { vm }),
        React.createElement(SharedInputAndAssumptionsBlock, { vm }),
        React.createElement(SharedGeneResultsTable, { vm }),
        React.createElement(SharedWhatWouldCompleteBlock, { vm })
      )
    );
    const sharedText = sharedContainer.textContent || "";
    RAW_INTERNAL_CODES.forEach((code) => {
      expect(sharedText).not.toContain(code);
    });
    expect(sharedText).toContain("Pediatric patient notice");
    expect(sharedText).toContain("Not assayed by SNP panel");
    expect(sharedText).toContain("REVIEW REQUIRED");
    expect(sharedText).toContain("Slow Acetylator");

    const { container: transContainer } = render(
      React.createElement(TranslationalReportView, {
        model: transModel,
        centerInfo: { name: "Clinic", clinicianName: "Dr. Lee" },
        onOpenBrandingModal: () => {},
      })
    );
    const transFullText = transContainer.textContent || "";
    const transBodyOnly = transFullText.split("Technical Appendix")[0];
    RAW_INTERNAL_CODES.forEach((code) => {
      expect(transBodyOnly).not.toContain(code);
    });
    expect(transBodyOnly).not.toContain("Safer Option");
    expect(transBodyOnly).not.toContain("High Action");
    expect(transBodyOnly).not.toContain("Moderate Action");
    expect(transBodyOnly).not.toContain("Collisions (+");
    expect(transBodyOnly).not.toContain("Standard dosing safe");
    expect(transBodyOnly).toContain("PROVISIONAL");
    expect(transBodyOnly).toContain("Not applicable");
  });

  it("exports all 3 PDF and 3 Word formats cleanly for both adult and paediatric profiles without raw codes in main body", async () => {
    Object.keys(capturedPdfText).forEach((k) => delete capturedPdfText[k]);
    const analysis = makeSyntheticAnalysis();
    const childInfo = { patientName: "Kid Check", age: "10", height: "130", weight: "13", currentMedications: "" };

    await exportStandardReportToPDF(analysis, childInfo, { name: "Clinic", clinicianName: "Dr. A" }, []);
    await exportComprehensiveReportToPDF(analysis, childInfo, { name: "Clinic", clinicianName: "Dr. A" }, []);
    await exportTranslationalReportToPDF(analysis, childInfo, { name: "Clinic", clinicianName: "Dr. A" }, []);

    expect(Object.keys(capturedPdfText)).toHaveLength(3);
    Object.values(capturedPdfText).forEach((rawStream) => {
      const normalized = rawStream.replace(/\\\(/g, "(").replace(/\\\)/g, ")");
      const bodyOnly = normalized.split("Technical Appendix")[0];
      expect(bodyOnly).toContain("PAEDIATRIC PATIENT NOTICE");
      expect(bodyOnly).toContain("PROVISIONAL");
      expect(bodyOnly).not.toContain("undefined");
      expect(bodyOnly).not.toContain("NOT_ASSAYABLE_FROM_SNP_DOSAGE");
      expect(bodyOnly).not.toContain("ORIENTATION_UNVERIFIED");
      expect(bodyOnly).not.toContain("MISSING_FROM_FILE");
      expect(bodyOnly).not.toContain("Safer Option");
      expect(bodyOnly).not.toContain("High Action");
      expect(bodyOnly).not.toContain("200 mg");
      expect(normalized).toContain("CPIC API (CC0 1.0)");
      expect(normalized).toContain("CC BY-SA 4.0");
    });

    await expect(exportStandardReportToWord(analysis, childInfo, "test.csv", {}, [])).resolves.toBeUndefined();
    await expect(exportComprehensiveReportToWord(analysis, childInfo, "test.csv", {}, [])).resolves.toBeUndefined();
    await expect(exportTranslationalReportToWord(analysis, childInfo, "test.csv", {}, [])).resolves.toBeUndefined();
  });

  it("renders RecommendationTable withheld reasons in RECOMMENDATION column with neutral non-green style, outcome counts, and sorted completion blockers", () => {
    const analysis = makeSyntheticAnalysis({
      full_recommendation_table: [
        ...makeSyntheticAnalysis().full_recommendation_table,
        {
          specialty: "Cardiology",
          drug_class: "P2Y12 Inhibitor",
          medicine: "Clopidogrel",
          primary_gene: "CYP2C19",
          genes_involved: ["CYP2C19"],
          recommendation: "INCOMPLETE",
          recommendation_key: "INCOMPLETE",
          status_code: "incomplete",
          assessment_status: "Incomplete Coverage — Normal Not Confirmed",
          evidence: "1A",
          severity: "n/a",
          tier: "Incomplete Coverage",
          why_withheld: "Incomplete: CYP2C19 missing rs4244285, rs28399504 +4",
          source_authority: "CPIC",
          source_version: "2022",
        },
        {
          specialty: "Oncology",
          drug_class: "Fluoropyrimidine",
          medicine: "Fluorouracil",
          primary_gene: "DPYD",
          genes_involved: ["DPYD"],
          recommendation: "INCOMPLETE",
          recommendation_key: "INCOMPLETE",
          status_code: "incomplete",
          assessment_status: "Incomplete Coverage — Normal Not Confirmed",
          evidence: "1A",
          severity: "n/a",
          tier: "Incomplete Coverage",
          why_withheld: "Incomplete: DPYD missing rs55886062, rs67376798 +1",
          source_authority: "CPIC",
          source_version: "2018",
        },
      ],
      gene_results: [
        ...makeSyntheticAnalysis().gene_results,
        {
          gene: "CYP2C19",
          diplotype: "Indeterminate (Partial Assay)",
          phenotype: "Incomplete Coverage — Phenotype Not Confirmed",
          phenotype_system: "metabolizer",
          status: "Incomplete Coverage",
          coverage_status: "partial",
          called_snps: 2,
          total_panel_snps: 8,
          missing_loci: ["rs4244285", "rs28399504", "rs56337013", "rs72552267"],
          indeterminate_loci: [],
          locus_reasons: { rs4244285: "MISSING_FROM_FILE" },
        },
      ],
    });
    const vm = buildUnifiedReportViewModel(analysis, { patientName: "Adult", dob: "1985-01-01" }, {}, []);
    const { container, getAllByTestId, getByTestId } = render(
      React.createElement(RecommendationTable, {
        rows: vm.catalog.rows,
        specialtyCatalog: analysis.specialty_catalog,
        whatWouldComplete: vm.whatWouldComplete,
        withheldSummaryLine: vm.catalog.withheldSummaryLine,
      })
    );

    expect(getByTestId("table-outcome-summary-line").textContent).toContain("5 of 9 drugs have a recommendation; the rest have no decision because:");
    expect(getByTestId("table-outcome-counts").textContent).toContain("Incomplete: 2");
    expect(getByTestId("table-what-would-complete").textContent).toContain("What would complete this report");

    const withheldBadges = getAllByTestId("withheld-recommendation-badge");
    expect(withheldBadges.length).toBeGreaterThanOrEqual(2);
    const clopBadge = withheldBadges.find((el) => el.textContent.includes("Clopidogrel") === false && el.textContent.includes("CYP2C19 missing rs4244285"));
    expect(clopBadge).toBeTruthy();

    withheldBadges.forEach((badge) => {
      const styleBg = badge.style.backgroundColor || badge.style.background;
      expect(styleBg).not.toMatch(/dcfce7|220,\s*252,\s*231/i);
      expect(styleBg.toLowerCase()).toMatch(/f1f5f9|rgb\(241,\s*245,\s*249\)/);
    });
    expect(WITHHELD_NEUTRAL_STYLE.bgColor).toBe("#F1F5F9");
    expect(container.textContent).toContain("Withheld (no severity assigned)");
  });
});
