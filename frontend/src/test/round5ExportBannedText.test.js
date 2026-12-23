// Round 5 Step 2: every frontend export (PDF/Word, standard/comprehensive/
// translational + drug-to-gene) generates text with zero banned clinical
// strings/symbols, from (a) a clearly synthetic canonical payload fixture
// and (b) an old-format analysis payload carrying legacy raw values.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { unzipSync } from "fflate";
import { SYNTHETIC_REPORT_FIXTURE as pgx5bc } from "./fixtures/syntheticReportFixture";

const capturedPdfText = {};
const capturedWordBlobs = [];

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

const hoisted = vi.hoisted(() => ({ savedWord: [] }));
vi.mock("file-saver", () => {
  const saveAs = (blob, name) => {
    hoisted.savedWord.push({ blob, name });
  };
  return { saveAs, default: { saveAs } };
});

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
import { exportDrugToGenePDF } from "../Pharmaco/components/ExportDrugToGenePDF";
import { exportDrugToGeneWord } from "../Pharmaco/components/ExportDrugToGeneWord";

const BANNED_WORDS = [
  "No KB Relationship",
  "KB Relationship",
  "No relationship",
  "Indeterminate",
  "Not tested",
  "Not assessed",
  "Evidence only",
  "Evidence-only",
  "No dosing rule",
  "No result",
  "Reflex",
  "Uncalled",
  "Not Confirmed",
  "Actionable (inferred",
  "Draft CPIC",
  "Withheld",
  "Operating State",
  "AI-Interpreted",
];
const BANNED_SYMBOLS = ["[?]", "[o]", "[E]", "[-]", "⚠", "★", "Ø", "↓", "↑", "○"];

function assertNoBanned(text, label) {
  const lower = text.toLowerCase();
  const hits = [];
  for (const w of BANNED_WORDS) {
    if (lower.includes(w.toLowerCase())) hits.push(w);
  }
  for (const sym of BANNED_SYMBOLS) {
    if (text.includes(sym)) hits.push(sym);
  }
  expect(hits, `${label} banned hits`).toEqual([]);
}

async function wordTextFromBlob(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const files = unzipSync(bytes);
  const decoder = new TextDecoder("utf-8");
  let xml = "";
  for (const name of Object.keys(files)) {
    if (/word\/(document|header\d*|footer\d*)\.xml$/.test(name)) {
      xml += decoder.decode(files[name]) + "\n";
    }
  }
  return xml
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ");
}

function lastPdfText() {
  const names = Object.keys(capturedPdfText);
  return names.length ? capturedPdfText[names[names.length - 1]] : "";
}

const CENTER = { name: "Round5 Clinic", clinicianName: "Dr. Test" };

function canonicalPatient() {
  return {
    patientName: pgx5bc.patient?.name || "Synthetic Test Patient",
    dob: pgx5bc.patient?.dob || "1990-01-01",
    gender: pgx5bc.patient?.sex || "Male",
    height: "175",
    weight: "75",
    currentMedications: "",
  };
}

function oldFormatAnalysis() {
  return {
    format_id: "format_2_dosage_csv",
    format_label: "Format 2 — rsID + Dosage (0/1/2)",
    genome_build: "GRCh37",
    dosage_build: "unspecified",
    dosage_counted_allele: "alt",
    dosage_convention_assumed: true,
    dosage_convention: { dosage_convention_assumed: true, active_counted_allele: "alt", source_file_verified: false },
    total_file_rows: 12,
    rows_parsed: 12,
    variants_detected: 4,
    non_panel_variants_count: 1,
    no_call_count: 1,
    indeterminate_count: 2,
    cpic_activity_score_genes: ["CYP2C19"],
    gene_results: [
      {
        gene: "CYP2C19", diplotype: "Indeterminate", phenotype: "Not Confirmed", phenotype_system: "metabolizer",
        activity_score: null, status: "Incomplete Coverage", coverage_status: "partial",
        called_snps: 2, total_panel_snps: 8, data_available: false, tier: null,
        missing_loci: ["rs4244285"], indeterminate_loci: [], locus_reasons: { rs4244285: "MISSING_FROM_FILE" },
        tested_alleles: ["*1", "*2"],
      },
      {
        gene: "SLCO1B1", diplotype: "*1/*1", phenotype: "Normal Function", phenotype_system: "transporter",
        activity_score: null, status: "Complete", coverage_status: "complete",
        called_snps: 2, total_panel_snps: 2, data_available: true, tier: 2,
        missing_loci: [], indeterminate_loci: [], locus_reasons: { rs4149056: "CALLED" }, tested_alleles: ["*1", "*5"],
      },
      {
        gene: "CYP3A5", diplotype: "Not Tested", phenotype: "Uncalled", phenotype_system: "metabolizer",
        activity_score: null, status: "Not Tested", coverage_status: "not_tested",
        called_snps: 0, total_panel_snps: 1, data_available: false, tier: null,
        missing_loci: [], indeterminate_loci: ["rs776746"], locus_reasons: { rs776746: "ORIENTATION_UNVERIFIED" },
        tested_alleles: ["*3"],
      },
    ],
    full_recommendation_table: [
      {
        specialty: "Cardiology", drug_class: "Antiplatelet", medicine: "Clopidogrel", primary_gene: "CYP2C19",
        genes_involved: ["CYP2C19"], recommendation: "TOXICITY ⚠", recommendation_key: "TOXICITY",
        status_code: "assessed", assessment_status: "Actionable", evidence: "1A", severity: "Major",
        tier: "Approved", actionability_basis: "CYP2C19 Poor Metabolizer: avoid clopidogrel.",
        source_authority: "CPIC", source_version: "2022", provisional: false, dosage_convention_assumed: false,
      },
      {
        specialty: "Cardiology", drug_class: "Statin", medicine: "Simvastatin", primary_gene: "SLCO1B1",
        genes_involved: ["SLCO1B1"], recommendation: "REDUCE ↓", recommendation_key: "REDUCE",
        status_code: "assessed", assessment_status: "Actionable", evidence: "1A", severity: "Moderate",
        tier: "Approved", actionability_basis: "SLCO1B1 decreased function: limit simvastatin dose.",
        source_authority: "CPIC", source_version: "2022", provisional: false, dosage_convention_assumed: false,
      },
      {
        specialty: "Cardiology", drug_class: "Statin", medicine: "Pravastatin", primary_gene: "SLCO1B1",
        genes_involved: ["SLCO1B1"], recommendation: "STANDARD ★", recommendation_key: "STANDARD",
        status_code: "assessed", assessment_status: "Standard", evidence: "1A", severity: "Minimal",
        tier: "Approved", actionability_basis: "Use standard starting dose.",
        source_authority: "CPIC", source_version: "2022", provisional: false, dosage_convention_assumed: false,
      },
      {
        specialty: "Transplant & Immunology", drug_class: "Calcineurin Inhibitor", medicine: "Tacrolimus",
        primary_gene: "CYP3A5", genes_involved: ["CYP3A5"], recommendation: "NOT ASSESSED",
        recommendation_key: "NOT ASSESSED", status_code: "not_assessed", assessment_status: "Withheld",
        evidence: "1A", severity: "n/a", tier: "Withheld",
        why_withheld: "Evidence only (no dosing rule); Not tested/Reflex at rs776746; Indeterminate; No KB Relationship.",
        source_authority: "CPIC", source_version: "2015", provisional: false, dosage_convention_assumed: false,
      },
      {
        specialty: "Cardiology", drug_class: "Antiplatelet", medicine: "Warfarin", primary_gene: "CYP2C19",
        genes_involved: ["CYP2C19"], recommendation: "INCOMPLETE", recommendation_key: "INCOMPLETE",
        status_code: "incomplete", assessment_status: "Incomplete Coverage — Normal Not Confirmed",
        evidence: "1A", severity: "n/a", tier: "Incomplete Coverage",
        why_withheld: "Indeterminate: CYP2C19 missing rs4244285; Reflex testing needed; No result.",
        source_authority: "CPIC", source_version: "2017", provisional: false, dosage_convention_assumed: false,
      },
    ],
    specialty_catalog: [
      { id: 1, name: "Cardiology", sort_order: 1 },
      { id: 2, name: "Transplant & Immunology", sort_order: 2 },
    ],
    phenoconversion_alerts: [],
    current_medications: [],
    knowledge_provenance: {
      engine_version: "2.1.0", release_code: "TEST-SNAPSHOT", clinical_validation_status: "PROVISIONAL",
      counts_by_reason: { CALLED: 3, MISSING_FROM_FILE: 1, ORIENTATION_UNVERIFIED: 1 },
      cpic_snapshot_provenance: { snapshot_sha256: "abcdef", retrieved_at_utc: "2026-12-08T10:25:53Z" },
    },
    palindromic_withheld_loci: [],
    unassayed_clinical_targets: [],
  };
}

function drugToGeneReportData() {
  return {
    reportId: "PGX-SYNTH-0001",
    patientName: "Synthetic Test Patient",
    patientMrn: "SYNTH-MRN-001",
    patientAge: "61",
    patientGender: "Male",
    concomitantMeds: [
      { name: "Clopidogrel", gene: "CYP2C19", assessment: "TOXICITY ⚠" },
      { name: "Simvastatin", gene: "SLCO1B1", assessment: "REDUCE ↓" },
      { name: "Rosuvastatin", gene: "ABCG2", assessment: "Increased Dose ↑" },
      { name: "Pravastatin", gene: "SLCO1B1", assessment: "STANDARD ★" },
      { name: "Tacrolimus", gene: "CYP3A5", assessment: "Evidence only (no dosing rule)" },
      { name: "Warfarin", gene: "CYP2C19", assessment: "Not tested/Reflex" },
    ],
    profile: {
      drug: "Clopidogrel", gene: "CYP2C19", variant: "rs4244285", allele: "*2",
      genotype: "Indeterminate", phenotype: "Not Confirmed", activity: "Uncalled",
      labName: "Test Laboratory", labMethod: "SNP panel", sampleId: "SMP-1", resultDate: "2026-01-01",
    },
    geneRows: [
      {
        gene_symbol: "CYP2C19", gene: "CYP2C19", state: "Indeterminate", phenotype: "Not Confirmed",
        reason_code: "REQUIRED_VARIANT_MISSING", reason_text: "Evidence only — Not assessed at rs4244285",
        drugs: ["Clopidogrel", "Warfarin"], limitation: "Reflex testing may complete this result",
      },
      {
        gene_symbol: "SLCO1B1", gene: "SLCO1B1", state: "called", phenotype: "Normal Function",
        reason_code: "", reason_text: "", drugs: ["Simvastatin", "Pravastatin"], limitation: "",
      },
    ],
    clinicianName: "Dr. Test",
    centerName: "Round5 Clinic",
  };
}

describe("Round 5 Step 2 export banned-text contracts", () => {
  beforeEach(() => {
    Object.keys(capturedPdfText).forEach((k) => delete capturedPdfText[k]);
    hoisted.savedWord.length = 0;
    capturedWordBlobs.length = 0;
  });

  it("PDF + Word exports from the PGX-SYNTH-0001 canonical payload contain zero banned strings", async () => {
    const patient = canonicalPatient();
    await exportStandardReportToPDF(pgx5bc, patient, CENTER, []);
    assertNoBanned(lastPdfText(), "standard PDF (5BC)");
    expect(lastPdfText()).toContain("Standard");

    await exportComprehensiveReportToPDF(pgx5bc, patient, CENTER, []);
    assertNoBanned(lastPdfText(), "comprehensive PDF (5BC)");

    await exportTranslationalReportToPDF(pgx5bc, patient, CENTER, []);
    assertNoBanned(lastPdfText(), "translational PDF (5BC)");

    await exportStandardReportToWord(pgx5bc, patient, "5bc.csv", CENTER, []);
    await exportComprehensiveReportToWord(pgx5bc, patient, "5bc.csv", CENTER, []);
    await exportTranslationalReportToWord(pgx5bc, patient, "5bc.csv", CENTER, []);
    expect(hoisted.savedWord.length).toBeGreaterThanOrEqual(3);
    for (const [i, w] of hoisted.savedWord.entries()) {
      assertNoBanned(await wordTextFromBlob(w.blob), `Word export ${i} (5BC)`);
    }
  });

  it("PDF + Word exports from an old-format payload contain zero banned strings", async () => {
    const analysis = oldFormatAnalysis();
    const patient = { patientName: "Old Format", dob: "1980-01-01", gender: "Female", height: "165", weight: "60", currentMedications: "" };
    await exportStandardReportToPDF(analysis, patient, CENTER, []);
    assertNoBanned(lastPdfText(), "standard PDF (old format)");
    expect(lastPdfText()).toContain("Toxicity");

    await exportComprehensiveReportToPDF(analysis, patient, CENTER, []);
    assertNoBanned(lastPdfText(), "comprehensive PDF (old format)");

    await exportTranslationalReportToPDF(analysis, patient, CENTER, []);
    assertNoBanned(lastPdfText(), "translational PDF (old format)");

    await exportStandardReportToWord(analysis, patient, "old.csv", CENTER, []);
    await exportComprehensiveReportToWord(analysis, patient, "old.csv", CENTER, []);
    await exportTranslationalReportToWord(analysis, patient, "old.csv", CENTER, []);
    expect(hoisted.savedWord.length).toBeGreaterThanOrEqual(3);
    for (const [i, w] of hoisted.savedWord.entries()) {
      const text = await wordTextFromBlob(w.blob);
      assertNoBanned(text, `Word export ${i} (old format)`);
      expect(text).toContain("Toxicity");
    }
  });

  it("drug-to-gene PDF + Word exports contain zero banned strings and no glyph badges", async () => {
    const data = drugToGeneReportData();
    await exportDrugToGenePDF(data);
    const pdfText = lastPdfText();
    assertNoBanned(pdfText, "drug-to-gene PDF");
    expect(pdfText).toContain("Toxicity");
    expect(pdfText).toContain("Standard");
    expect(pdfText).toContain("Incomplete result");

    await exportDrugToGeneWord(data);
    expect(hoisted.savedWord.length).toBeGreaterThanOrEqual(1);
    const wordText = await wordTextFromBlob(hoisted.savedWord[hoisted.savedWord.length - 1].blob);
    assertNoBanned(wordText, "drug-to-gene Word");
    expect(wordText).toContain("Toxicity");
    expect(wordText).toContain("Incomplete result");
  });
});
