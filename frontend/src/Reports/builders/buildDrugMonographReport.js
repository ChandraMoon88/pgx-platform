/**
 * Builder B3: Pharmacogenomic Drug Monograph (Reference Document)
 * Contains drug pharmacokinetics, target genes, allele functions, dosing, and alternatives.
 * Has NO patient block and NO sign-off block (Rule B3).
 */
import { REPORT_TYPES, REPORT_STATUS } from "../engine/reportTypes";

export function buildDrugMonographReport({
  id = "TCT-MONO-CLOPIDOGREL-CYP2C19",
  drugName = "Clopidogrel",
  primaryGene = "CYP2C19",
  therapeuticClass = "Antiplatelet Agent (P2Y12 Platelet Adenosine Diphosphate Receptor Antagonist)",
  indications = "Reduction of atherothrombotic events in acute coronary syndrome (ACS), recent MI, ischemic stroke, or established peripheral arterial disease.",
  version = "v2026.1",
  status = REPORT_STATUS.FINAL,
  isDemo = false,
} = {}) {
  return {
    id,
    reportType: REPORT_TYPES.DRUG_MONOGRAPH,
    title: `Clinical Pharmacogenomic Drug Monograph: ${drugName} & ${primaryGene}`,
    subtitle: "Authoritative Reference Monograph for Pharmacogenomically Guided Antiplatelet Therapy",
    version,
    status,
    isDemo,
    generatedAt: new Date(),
    isPatientSpecific: false,
    hasSignoff: false,
    hasEvidence: true,
    summaryCards: [
      {
        label: "Drug & Gene Target",
        value: `${drugName} / ${primaryGene}`,
        status: "INFO",
        detail: therapeuticClass,
      },
      {
        label: "Regulatory Biomarker Status",
        value: "FDA Boxed Warning (Pharmacogenomic Biomarker)",
        status: "RED",
        trafficLight: "RED",
        detail: "Diminished antiplatelet effect in CYP2C19 Poor and Intermediate Metabolizers.",
      },
      {
        label: "Consensus Recommendation Level",
        value: "CPIC Level A Recommendation",
        status: "GREEN",
        trafficLight: "GREEN",
        detail: "Prescribing action strongly recommended based on high-level clinical trial evidence.",
      },
    ],
    sections: [
      {
        id: "clinical_pharmacology",
        title: "1. Clinical Pharmacology & Metabolic Bioactivation Pathway",
        subtitle: "Mechanism of prodrug conversion to pharmacologically active thiol metabolite.",
        type: "cards",
        cards: [
          {
            title: "Hepatic Bioactivation Mechanism",
            content: "Clopidogrel is an inactive thienopyridine prodrug requiring two sequential hepatic oxidative steps to generate its active thiol metabolite (R-130964). CYP2C19 is responsible for approximately 45% of the first step (forming 2-oxo-clopidogrel) and 20% of the second step. Loss-of-function variants (*2, *3) significantly impair thiol metabolite formation, resulting in residual platelet aggregation and elevated stent thrombosis rates.",
            footer: "Source: FDA Drug Label & PharmGKB Pathway PA2039",
          },
        ],
      },
      {
        id: "diplotype_dosing_table",
        title: "2. Genotype-Directed Dosing & Clinical Prescribing Recommendations",
        subtitle: "CPIC-validated prescribing recommendations mapped to patient CYP2C19 metabolizer phenotypes.",
        type: "table",
        headers: ["Phenotype", "Representative Genotypes", "Clinical Implications", "Therapeutic Recommendation", "CPIC Classification"],
        rows: [
          [
            "Ultrarapid Metabolizer (*17/*17)",
            "*17/*17",
            "Increased active metabolite levels; potential for modestly enhanced platelet inhibition.",
            "Standard recommended dose (75 mg daily). Monitor for bleeding in high-risk patients.",
            "Strong",
          ],
          [
            "Rapid Metabolizer (*1/*17)",
            "*1/*17",
            "Normal to slightly increased active metabolite levels.",
            "Standard recommended dose (75 mg daily).",
            "Strong",
          ],
          [
            "Normal Metabolizer (*1/*1)*",
            "*1/*1",
            "Normal active metabolite generation and anticipated antiplatelet response.",
            "Standard recommended dose (75 mg daily).",
            "Strong",
          ],
          [
            "Intermediate Metabolizer (*1/*2, *1/*3)",
            "*1/*2, *1/*3, *2/*17",
            "Significantly reduced active metabolite levels; increased residual platelet reactivity and stent thrombosis risk in ACS/PCI.",
            "Avoid clopidogrel in ACS/PCI. Prescribe alternative P2Y12 inhibitor: Prasugrel 10 mg daily (or 5 mg if ≥75 yrs or <60 kg) or Ticagrelor 90 mg BID, in the absence of contraindications.",
            "Strong",
          ],
          [
            "Poor Metabolizer (*2/*2, *2/*3, *3/*3)",
            "*2/*2, *2/*3, *3/*3",
            "Markedly diminished active metabolite formation; severely reduced platelet inhibition; high risk of ischemic events.",
            "Avoid clopidogrel. Prescribe Prasugrel 10 mg daily or Ticagrelor 90 mg BID in the absence of contraindications.",
            "Strong",
          ],
        ],
      },
      {
        id: "alternative_agents",
        title: "3. Alternative Therapeutic Options & Comparative Pharmacology",
        subtitle: "Mechanistic differences of second- and third-generation antiplatelet agents.",
        type: "table",
        headers: ["Therapeutic Agent", "Mechanism of Action", "Genomic Independence", "Clinical Contraindications"],
        rows: [
          [
            "Prasugrel (Effient®)",
            "Thienopyridine prodrug hydrolysed by intestinal hCE2 and CYP3A4/CYP2B6",
            "Independent of CYP2C19 loss-of-function polymorphisms (*2, *3)",
            "Prior history of transient ischemic attack (TIA) or stroke; active pathological bleeding; age ≥75 yrs (relative contraindication)",
          ],
          [
            "Ticagrelor (Brilinta®)",
            "Direct-acting, reversible cyclopentyltriazolopyrimidine (non-prodrug)",
            "Does not require metabolic activation; fully active without CYP2C19 bioactivation",
            "Active pathological bleeding; history of intracranial hemorrhage; severe hepatic impairment",
          ],
        ],
      },
    ],
    evidence: {
      guidelineName: "CPIC Guideline for CYP2C19 and Clopidogrel Therapy",
      guidelineVersion: "CPIC Guideline Update v2022.1",
      evidenceLevel: "CPIC Level A (High Level Consensus)",
      algorithmVersion: "PharmaSafe Drug Monograph Catalog v4.2.0",
      kbVersion: "KB-CPIC-2026.01.24-SHA256:7f81b9e02c",
      citations: [
        "Lee CR, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for CYP2C19 Genotype and Clopidogrel Therapy: 2022 Update. Clin Pharmacol Ther. 2022;112(5):959-967.",
        "Pereira NL, et al. Association of CYP2C19 Genotype With Platelet Reactivity and Clinical Outcomes in Stented Patients: The TAILOR-PCI Randomized Clinical Trial. JAMA. 2020;324(8):761-771.",
      ],
    },
    methods: {
      technology: "Systematic multi-curator synthesis of peer-reviewed CPIC guidelines, PharmGKB annotations, and FDA package inserts.",
      limitations: "This monograph provides generalized clinical guidance. Final medication choice and dosing must consider patient age, bleeding history, renal/hepatic function, and concurrent medications.",
    },
  };
}

