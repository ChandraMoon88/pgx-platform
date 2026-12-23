import { describe, expect, it } from "vitest";
import { buildUnifiedReportViewModel } from "../Pharmaco/components/reportViewModel";
import { buildTranslationalReportModel } from "../Pharmaco/components/translationalReportData";

function makeSyntheticAnalysis(ageYears, drugName, directive, tier) {
  return {
    report_id: `PGX-SYNTH-${ageYears}`,
    patient: { name: "Synthetic Patient", age_years: ageYears, age: ageYears },
    patient_age_years: ageYears,
    genome_build: "GRCh38",
    gene_results: [
      { gene_symbol: "CYP2D6", state: "called", diplotype: "*1/*1", phenotype: "Normal Metabolizer", display_phenotype: "Normal Metabolizer" },
    ],
    drug_results: [
      {
        canonical_drug_id: 1,
        drug_name: drugName,
        drug_class: "Opioid",
        tier,
        recommendation_key: tier === "Toxicity" ? "TOXICITY" : "STANDARD",
        state: "Actionable",
        dose_directive: directive,
        recommendation_text: directive,
        related_genes: ["CYP2D6"],
        matched_rules: [
          {
            gene_symbol: "CYP2D6",
            recommendation_key: tier === "Toxicity" ? "TOXICITY" : "STANDARD",
            dose_directive: directive,
            source_authority: "CPIC",
            evidence_level: "Level A",
          },
        ],
      },
    ],
    full_recommendation_table: [
      {
        drug: drugName,
        drug_name: drugName,
        gene: "CYP2D6",
        phenotype: "Normal Metabolizer",
        recommendation_key: tier === "Toxicity" ? "TOXICITY" : "STANDARD",
        recommendation_text: directive,
        dose_directive: directive,
        evidence_source: "CPIC",
      },
    ],
  };
}

describe("Task C: Pediatric guard messages surface across Standard, Comprehensive, and Translational report models", () => {
  it("preserves under-12 contraindication for Codeine and Tramadol", () => {
    const msg = "label contraindication in children under 12; verify current prescribing information";
    for (const drug of ["Codeine", "Tramadol"]) {
      const analysis = makeSyntheticAnalysis(8, drug, msg, "Toxicity");
      const patient = { name: "Synthetic Patient", age: 8, age_years: 8 };
      const vmStd = buildUnifiedReportViewModel(analysis, patient, {}, "standard");
      const vmComp = buildUnifiedReportViewModel(analysis, patient, {}, "comprehensive");
      const vmTrans = buildTranslationalReportModel(analysis, patient, {});
      expect(JSON.stringify(vmStd).toLowerCase()).toContain("label contraindication in children under 12");
      expect(JSON.stringify(vmComp).toLowerCase()).toContain("label contraindication in children under 12");
      expect(JSON.stringify(vmTrans).toLowerCase()).toContain("label contraindication in children under 12");
    }
  });

  it("preserves non-blocking adolescent caution (ages 12-17) for Codeine and Tramadol", () => {
    const msg = "Prescribing information advises caution in adolescents with added respiratory risk factors; verify current labeling.";
    for (const drug of ["Codeine", "Tramadol"]) {
      const analysis = makeSyntheticAnalysis(15, drug, `Standard dose | ${msg}`, "Standard");
      const patient = { name: "Synthetic Patient", age: 15, age_years: 15 };
      const vmStd = buildUnifiedReportViewModel(analysis, patient, {}, "standard");
      const vmComp = buildUnifiedReportViewModel(analysis, patient, {}, "comprehensive");
      const vmTrans = buildTranslationalReportModel(analysis, patient, {});
      expect(JSON.stringify(vmStd).toLowerCase()).toContain("caution in adolescents with added respiratory risk factors");
      expect(JSON.stringify(vmComp).toLowerCase()).toContain("caution in adolescents with added respiratory risk factors");
      expect(JSON.stringify(vmTrans).toLowerCase()).toContain("caution in adolescents with added respiratory risk factors");
    }
  });
});
