
export const KNOWN_DRUG_GENE_LOOKUP = [
  {
    match: "clopidogrel",
    drugName: "Clopidogrel",
    gene: "CYP2C19",
    presetId: "clopidogrel",
    defaultVariant: "rs4244285",
    defaultAllele: "*2",
    defaultGenotype: "*1/*2",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "LACK OF EFFICACY Ø",
  },
  {
    match: "warfarin",
    drugName: "Warfarin",
    gene: "CYP2C9 / VKORC1",
    presetId: "warfarin",
    defaultVariant: "rs1799853 / rs9923231",
    defaultAllele: "*2 / -1639G>A",
    defaultGenotype: "*1/*2 / A/A",
    defaultPhenotype: "Intermediate Metabolizer / High Sensitivity",
    defaultRecommendationKey: "REDUCE ↓",
  },
  {
    match: "simvastatin",
    drugName: "Simvastatin",
    gene: "SLCO1B1",
    presetId: "simvastatin",
    defaultVariant: "rs4149056",
    defaultAllele: "*5",
    defaultGenotype: "*1/*5",
    defaultPhenotype: "Decreased Transporter Function",
    defaultRecommendationKey: "TOXICITY ⚠",
  },
  {
    match: "codeine",
    drugName: "Codeine",
    gene: "CYP2D6",
    presetId: "codeine",
    defaultVariant: "rs3892097",
    defaultAllele: "*4",
    defaultGenotype: "*1/*4",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "LACK OF EFFICACY Ø",
  },
  {
    match: "fluorouracil",
    drugName: "Fluorouracil (5-FU)",
    gene: "DPYD",
    presetId: "fluorouracil",
    defaultVariant: "rs3918290",
    defaultAllele: "*2A",
    defaultGenotype: "*1/*2A",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "TOXICITY ⚠",
  },
  {
    match: "5-fu",
    drugName: "Fluorouracil (5-FU)",
    gene: "DPYD",
    presetId: "fluorouracil",
    defaultVariant: "rs3918290",
    defaultAllele: "*2A",
    defaultGenotype: "*1/*2A",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "TOXICITY ⚠",
  },
  {
    match: "capecitabine",
    drugName: "Capecitabine",
    gene: "DPYD",
    presetId: "fluorouracil",
    defaultVariant: "rs3918290",
    defaultAllele: "*2A",
    defaultGenotype: "*1/*2A",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "TOXICITY ⚠",
  },
  {
    match: "abacavir",
    drugName: "Abacavir",
    gene: "HLA-B*57:01",
    presetId: "abacavir",
    defaultVariant: "rs2395029",
    defaultAllele: "*57:01",
    defaultGenotype: "Carrier (*57:01 Positive)",
    defaultPhenotype: "High Risk / Hypersensitivity",
    defaultRecommendationKey: "TOXICITY ⚠",
  },
  {
    match: "tamoxifen",
    drugName: "Tamoxifen",
    gene: "CYP2D6",
    presetId: "tamoxifen",
    defaultVariant: "rs3892097 / rs1065852",
    defaultAllele: "*4",
    defaultGenotype: "*1/*4",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "LACK OF EFFICACY Ø",
  },
  {
    match: "tacrolimus",
    drugName: "Tacrolimus",
    gene: "CYP3A5",
    presetId: "tacrolimus",
    defaultVariant: "rs776746",
    defaultAllele: "*3",
    defaultGenotype: "*3/*3",
    defaultPhenotype: "CYP3A5 Non-Expresser",
    defaultRecommendationKey: "REDUCE ↓",
  },
  {
    match: "allopurinol",
    drugName: "Allopurinol",
    gene: "HLA-B*58:01",
    presetId: "allopurinol",
    defaultVariant: "rs2231142",
    defaultAllele: "*58:01",
    defaultGenotype: "Carrier (*58:01 Positive)",
    defaultPhenotype: "High Risk / SCAR",
    defaultRecommendationKey: "TOXICITY ⚠",
  },
  {
    match: "carbamazepine",
    drugName: "Carbamazepine",
    gene: "HLA-A*31:01 / HLA-B*15:02",
    presetId: "carbamazepine",
    defaultVariant: "rs1061235",
    defaultAllele: "*31:01",
    defaultGenotype: "Carrier (*31:01 Positive)",
    defaultPhenotype: "High Risk / SJS",
    defaultRecommendationKey: "TOXICITY ⚠",
  },
  {
    match: "plavix",
    drugName: "Clopidogrel (Plavix)",
    gene: "CYP2C19",
    presetId: "clopidogrel",
    defaultVariant: "rs4244285",
    defaultAllele: "*2",
    defaultGenotype: "*1/*2",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "LACK OF EFFICACY Ø",
  },
  {
    match: "deplatt",
    drugName: "Clopidogrel (Deplatt)",
    gene: "CYP2C19",
    presetId: "clopidogrel",
    defaultVariant: "rs4244285",
    defaultAllele: "*2",
    defaultGenotype: "*1/*2",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "LACK OF EFFICACY Ø",
  },
  {
    match: "clopilet",
    drugName: "Clopidogrel (Clopilet)",
    gene: "CYP2C19",
    presetId: "clopidogrel",
    defaultVariant: "rs4244285",
    defaultAllele: "*2",
    defaultGenotype: "*1/*2",
    defaultPhenotype: "Intermediate Metabolizer",
    defaultRecommendationKey: "LACK OF EFFICACY Ø",
  },
  {
    match: "coumadin",
    drugName: "Warfarin (Coumadin)",
    gene: "CYP2C9 / VKORC1",
    presetId: "warfarin",
    defaultVariant: "rs1799853 / rs9923231",
    defaultAllele: "*2 / -1639G>A",
    defaultGenotype: "*1/*2 / A/A",
    defaultPhenotype: "Intermediate Metabolizer / High Sensitivity",
    defaultRecommendationKey: "REDUCE ↓",
  },
  {
    match: "paracetamol",
    drugName: "Paracetamol",
    gene: "No established actionable association",
    presetId: "standard_analgesic",
    defaultVariant: "None detected / Reference",
    defaultAllele: "*1 (Wild Type)",
    defaultGenotype: "*1/*1 (Normal)",
    defaultPhenotype: "Normal Metabolizer",
    defaultRecommendationKey: "STANDARD ★",
    isStandard: true,
  },
  {
    match: "acetaminophen",
    drugName: "Acetaminophen",
    gene: "No established actionable association",
    presetId: "standard_analgesic",
    defaultVariant: "None detected / Reference",
    defaultAllele: "*1 (Wild Type)",
    defaultGenotype: "*1/*1 (Normal)",
    defaultPhenotype: "Normal Metabolizer",
    defaultRecommendationKey: "STANDARD ★",
    isStandard: true,
  },
  {
    match: "dolo",
    drugName: "Paracetamol (Dolo 650)",
    gene: "No established actionable association",
    presetId: "standard_analgesic",
    defaultVariant: "None detected / Reference",
    defaultAllele: "*1 (Wild Type)",
    defaultGenotype: "*1/*1 (Normal)",
    defaultPhenotype: "Normal Metabolizer",
    defaultRecommendationKey: "STANDARD ★",
    isStandard: true,
  },
  {
    match: "calpol",
    drugName: "Paracetamol (Calpol 500)",
    gene: "No established actionable association",
    presetId: "standard_analgesic",
    defaultVariant: "None detected / Reference",
    defaultAllele: "*1 (Wild Type)",
    defaultGenotype: "*1/*1 (Normal)",
    defaultPhenotype: "Normal Metabolizer",
    defaultRecommendationKey: "STANDARD ★",
    isStandard: true,
  },
  {
    match: "crocin",
    drugName: "Paracetamol (Crocin 500)",
    gene: "No established actionable association",
    presetId: "standard_analgesic",
    defaultVariant: "None detected / Reference",
    defaultAllele: "*1 (Wild Type)",
    defaultGenotype: "*1/*1 (Normal)",
    defaultPhenotype: "Normal Metabolizer",
    defaultRecommendationKey: "STANDARD ★",
    isStandard: true,
  },
];

export const ALLOWED_ALLELES_BY_GENE = {
  CYP2C19: ["*1", "*2", "*3", "*4", "*17"],
  "CYP2C9 / VKORC1": ["*1", "*2", "*3", "-1639G>A", "A/A", "G/A", "G/G"],
  CYP2C9: ["*1", "*2", "*3", "*5", "*6", "*11"],
  VKORC1: ["-1639G>A", "A/A", "G/A", "G/G", "1173C>T"],
  SLCO1B1: ["*1", "*1A", "*1B", "*5", "*15", "*17"],
  CYP2D6: ["*1", "*2", "*4", "*5", "*6", "*10", "*41", "*1xN", "*2xN"],
  DPYD: ["*1", "*2A", "*13", "c.2846A>T", "c.1236G>A", "HapB3"],
  "HLA-B*57:01": ["Negative", "Positive", "*57:01"],
  CYP3A5: ["*1", "*3", "*6", "*7"],
  "HLA-B*58:01": ["Negative", "Positive", "*58:01"],
  "HLA-A*31:01 / HLA-B*15:02": ["Negative", "Positive", "*31:01", "*15:02"],
};

export function validateAlleleForGene(gene, allele) {
  if (!allele || !gene) return { valid: true };
  const geneUpper = gene.toUpperCase();
  const matchKey = Object.keys(ALLOWED_ALLELES_BY_GENE).find(
    (k) => geneUpper.includes(k.toUpperCase()) || k.toUpperCase().includes(geneUpper)
  );
  if (!matchKey) return { valid: true, allowed: [] };
  const allowed = ALLOWED_ALLELES_BY_GENE[matchKey];
  const clean = allele.trim();
  const isValid = allowed.some((a) => clean.toLowerCase().includes(a.toLowerCase()) || a.toLowerCase().includes(clean.toLowerCase()));
  return {
    valid: isValid,
    allowed,
    geneKey: matchKey,
  };
}

export const METABOLIZER_PHENOTYPES = [
  "Intermediate Metabolizer",
  "Poor Metabolizer",
  "Normal Metabolizer",
  "Rapid Metabolizer",
  "Ultrarapid Metabolizer",
  "Decreased Transporter Function",
  "High Risk / Hypersensitivity",
  "CYP3A5 Non-Expresser",
  "Indeterminate",
];

export function derivePredictedActivity(phenotype) {
  const p = (phenotype || "").toLowerCase();
  if (p.includes("intermediate")) return "Reduced";
  if (p.includes("poor")) return "Markedly Reduced / Absent";
  if (p.includes("normal") || p.includes("extensive") || !p) return "Normal";
  if (p.includes("rapid") && !p.includes("ultra")) return "Increased";
  if (p.includes("ultra")) return "Significantly Increased";
  if (p.includes("decreased")) return "Reduced Hepatic Uptake";
  if (p.includes("high risk") || p.includes("hypersensitivity") || p.includes("scar")) return "Severe Immune-Mediated Response";
  if (p.includes("non-expresser")) return "Reduced Systemic Clearance";
  if (p.includes("expresser")) return "Increased Systemic Clearance";
  return "Normal";
}

export function deriveClinicalDecision(drugName, gene, genotype, phenotype) {
  const d = (drugName || "").toLowerCase();
  const p = (phenotype || "").toLowerCase();
  const g = (genotype || "").toLowerCase();
  const geneStr = (gene || "").toLowerCase();

  if (!d || geneStr.includes("no established") || (p.includes("normal") && !d.includes("clopidogrel") && !d.includes("warfarin") && !d.includes("simvastatin") && !d.includes("codeine") && !d.includes("fluorouracil") && !d.includes("5-fu") && !d.includes("capecitabine") && !d.includes("abacavir") && !d.includes("tamoxifen") && !d.includes("tacrolimus") && !d.includes("allopurinol") && !d.includes("carbamazepine"))) {
    return {
      trafficLightStatus: "GREEN",
      statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED AT STANDARD DOSE",
      mechanismFinding:
        "All prescribed medications follow standard therapeutic prescribing pathways. No actionable CPIC/DPWG Level A pharmacogenomic drug-gene interactions were detected for the prescribed medications.",
      clinicalRecommendation:
        "Proceed with standard dosing and routine clinical monitoring as indicated for each prescribed medication. No dosage reduction, alternative therapy, or specialized genetic monitoring is required.",
      evidence: {
        guidelineSource: "CPIC / DPWG / FDA",
        guidelineVersion: "CPIC Standard Prescribing Guidelines (2026)",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    };
  }

  if (d.includes("clopidogrel")) {
    if (p.includes("poor") || p.includes("intermediate") || g.includes("*2") || g.includes("*3")) {
      return {
        trafficLightStatus: "RED",
        statusAssessment: "🔴 PGx Assessment: RED – CONSIDER ALTERNATIVE",
        mechanismFinding:
          "The identified CYP2C19 genotype indicates reduced conversion of clopidogrel into its active metabolite, potentially resulting in reduced antiplatelet response.",
        clinicalRecommendation:
          "For patients with acute coronary syndrome or undergoing percutaneous coronary intervention (PCI), consider an alternative antiplatelet medication, such as prasugrel or ticagrelor, subject to clinical suitability, contraindications and treating clinician approval.",
        evidence: {
          guidelineSource: "CPIC / PharmGKB / FDA Label",
          guidelineVersion: "CPIC Clopidogrel Guideline v2.1",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    } else if (p.includes("ultra") || p.includes("rapid") || g.includes("*17")) {
      return {
        trafficLightStatus: "ORANGE",
        statusAssessment: "🟠 PGx Assessment: ORANGE – MONITOR BLEEDING RISK",
        mechanismFinding:
          "The identified CYP2C19 genotype confers enhanced conversion of clopidogrel into its active metabolite, potentially increasing antiplatelet effect and bleeding tendency.",
        clinicalRecommendation:
          "Prescribe standard clopidogrel dose (75 mg/day) with clinical vigilance for bleeding events, or evaluate alternative antiplatelet therapy based on ischemic vs. bleeding risks.",
        evidence: {
          guidelineSource: "CPIC / PharmGKB / FDA Label",
          guidelineVersion: "CPIC Clopidogrel Guideline v2.1",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    } else {
      return {
        trafficLightStatus: "GREEN",
        statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED",
        mechanismFinding:
          "Normal bioactivation of clopidogrel to active thiol metabolite. Expected therapeutic antiplatelet efficacy.",
        clinicalRecommendation:
          "Proceed with standard clopidogrel prescribing pathway (75 mg daily) according to clinical indication and institutional guidelines.",
        evidence: {
          guidelineSource: "CPIC / PharmGKB / FDA Label",
          guidelineVersion: "CPIC Clopidogrel Guideline v2.1",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
  }

  if (d.includes("warfarin")) {
    if (p.includes("poor") || p.includes("intermediate") || p.includes("sensitivity") || g.includes("*2") || g.includes("*3") || g.includes("a/a")) {
      return {
        trafficLightStatus: "ORANGE",
        statusAssessment: "🟠 PGx Assessment: ORANGE – ADJUST DOSE",
        mechanismFinding:
          "The identified CYP2C9 and VKORC1 alleles confer significantly reduced S-warfarin metabolic clearance and heightened vitamin K epoxide reductase sensitivity, substantially increasing bleeding risk at standard dosages.",
        clinicalRecommendation:
          "Calculate individualized initial maintenance dose using CPIC / IWPC pharmacogenetic dosing algorithm incorporating CYP2C9 and VKORC1 genotypes. Initiate therapy at lower dose (reduce standard baseline by 30–50%) with frequent early INR monitoring until stable.",
        evidence: {
          guidelineSource: "CPIC / IWPC / FDA Label",
          guidelineVersion: "CPIC Warfarin Dosing Guideline v2.0",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
    return {
      trafficLightStatus: "GREEN",
      statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED",
      mechanismFinding: "Normal CYP2C9 clearance and typical VKORC1 sensitivity. Standard warfarin dose requirements expected.",
      clinicalRecommendation: "Initiate warfarin at standard clinical induction dose with routine INR monitoring.",
      evidence: {
        guidelineSource: "CPIC / IWPC / FDA Label",
        guidelineVersion: "CPIC Warfarin Dosing Guideline v2.0",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    };
  }

  if (d.includes("simvastatin")) {
    if (p.includes("decreased") || p.includes("poor") || g.includes("*5") || g.includes("c/c") || g.includes("t/c")) {
      return {
        trafficLightStatus: "ORANGE",
        statusAssessment: "🟠 PGx Assessment: ORANGE – ADJUST DOSE / ALTERNATIVE",
        mechanismFinding:
          "The identified SLCO1B1*5 variant reduces hepatic uptake transporter activity (OATP1B1), resulting in elevated systemic plasma concentrations of active simvastatin acid and heightened risk of statin-associated musculoskeletal toxicity (myopathy / rhabdomyolysis).",
        clinicalRecommendation:
          "Prescribe a lower initial dose of simvastatin (≤20 mg daily) or consider an alternative statin with minimal SLCO1B1 dependence (such as pravastatin or rosuvastatin) to achieve LDL-C lowering goals while minimizing myotoxicity risk.",
        evidence: {
          guidelineSource: "CPIC / PharmGKB / FDA Label",
          guidelineVersion: "CPIC Statin Guideline v2.0",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
    return {
      trafficLightStatus: "GREEN",
      statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED",
      mechanismFinding: "Normal SLCO1B1 transporter function. Expected hepatic uptake and low risk of statin-induced myopathy.",
      clinicalRecommendation: "Proceed with standard simvastatin dosing regimen according to cardiovascular risk guidelines.",
      evidence: {
        guidelineSource: "CPIC / PharmGKB / FDA Label",
        guidelineVersion: "CPIC Statin Guideline v2.0",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    };
  }

  if (d.includes("codeine")) {
    if (p.includes("poor") || p.includes("intermediate")) {
      return {
        trafficLightStatus: "RED",
        statusAssessment: "🔴 PGx Assessment: RED – CONSIDER ALTERNATIVE",
        mechanismFinding:
          "The identified CYP2D6 intermediate/poor metabolizer status results in diminished O-demethylation of prodrug codeine into active morphine, conferring a high likelihood of inadequate analgesic efficacy.",
        clinicalRecommendation:
          "Avoid codeine due to reduced analgesic efficacy. Consider alternative analgesics not primarily dependent on CYP2D6 bioactivation, such as morphine, hydromorphone, or non-opioid multimodal analgesics, subject to clinical assessment.",
        evidence: {
          guidelineSource: "CPIC / DPWG / FDA Label",
          guidelineVersion: "CPIC Opioid Guideline v2.0",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    } else if (p.includes("ultra")) {
      return {
        trafficLightStatus: "RED",
        statusAssessment: "🔴 PGx Assessment: RED – CONTRAINDICATED (TOXICITY RISK)",
        mechanismFinding:
          "Ultra-rapid CYP2D6 metabolism causes rapid, excessive conversion of codeine to morphine, predisposing to potentially fatal respiratory depression and severe opioid toxicity.",
        clinicalRecommendation:
          "Codeine is contraindicated. Avoid codeine. Use non-opioid analgesics or non-CYP2D6-metabolized opioids with strict clinical monitoring.",
        evidence: {
          guidelineSource: "CPIC / DPWG / FDA Label",
          guidelineVersion: "CPIC Opioid Guideline v2.0",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
    return {
      trafficLightStatus: "GREEN",
      statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED",
      mechanismFinding: "Normal CYP2D6 conversion to active morphine. Standard analgesic response expected.",
      clinicalRecommendation: "Prescribe standard codeine analgesic doses as clinically indicated.",
      evidence: {
        guidelineSource: "CPIC / DPWG / FDA Label",
        guidelineVersion: "CPIC Opioid Guideline v2.0",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    };
  }

  if (d.includes("fluorouracil") || d.includes("5-fu") || d.includes("capecitabine")) {
    if (p.includes("poor") || p.includes("intermediate") || g.includes("*2a") || g.includes("*13")) {
      return {
        trafficLightStatus: "RED",
        statusAssessment: "🔴 PGx Assessment: RED – AVOID OR REDUCE DOSE ≥50%",
        mechanismFinding:
          "The detected DPYD loss-of-function allele severely diminishes dihydropyrimidine dehydrogenase catabolic activity, causing prolonged exposure to active fluoropyrimidine metabolites and severe, potentially fatal toxicities (myelosuppression, severe mucositis, neurotoxicity).",
        clinicalRecommendation:
          "Reduce starting dose by at least 50% followed by pharmacokinetic therapeutic drug monitoring, or consider alternative non-fluoropyrimidine antineoplastic regimen based on clinical oncology evaluation and institutional protocols.",
        evidence: {
          guidelineSource: "CPIC / DPWG / FDA Label",
          guidelineVersion: "CPIC Fluoropyrimidine Guideline v2.2",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
    return {
      trafficLightStatus: "GREEN",
      statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED",
      mechanismFinding: "Normal DPYD catabolic enzyme activity. Standard tolerance to fluoropyrimidine therapy expected.",
      clinicalRecommendation: "Administer standard guideline doses of fluorouracil/capecitabine with routine oncology monitoring.",
      evidence: {
        guidelineSource: "CPIC / DPWG / FDA Label",
        guidelineVersion: "CPIC Fluoropyrimidine Guideline v2.2",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    };
  }

  if (d.includes("abacavir")) {
    if (p.includes("high") || p.includes("risk") || g.includes("57:01") || g.includes("positive") || g.includes("carrier")) {
      return {
        trafficLightStatus: "RED",
        statusAssessment: "🔴 PGx Assessment: RED – CONTRAINDICATED",
        mechanismFinding:
          "Presence of the HLA-B*57:01 allele is strongly causally associated with severe, potentially life-threatening abacavir hypersensitivity reaction (HSR) manifesting as multi-organ systemic toxicity, rash, and respiratory failure.",
        clinicalRecommendation:
          "Abacavir is contraindicated. Do not initiate or re-challenge abacavir. Select an alternative antiretroviral regimen not containing abacavir, in accordance with current clinical HIV management guidelines.",
        evidence: {
          guidelineSource: "CPIC / FDA Label",
          guidelineVersion: "CPIC Abacavir Guideline v2.0",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
    return {
      trafficLightStatus: "GREEN",
      statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED",
      mechanismFinding: "HLA-B*57:01 negative. Low risk of abacavir hypersensitivity reaction.",
      clinicalRecommendation: "Proceed with standard abacavir-containing antiretroviral therapy as clinically indicated.",
      evidence: {
        guidelineSource: "CPIC / FDA Label",
        guidelineVersion: "CPIC Abacavir Guideline v2.0",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    };
  }

  if (d.includes("tamoxifen")) {
    if (p.includes("poor") || p.includes("intermediate")) {
      return {
        trafficLightStatus: "ORANGE",
        statusAssessment: "🟠 PGx Assessment: ORANGE – CONSIDER ALTERNATIVE",
        mechanismFinding:
          "CYP2D6 intermediate/poor metabolizer phenotype reduces metabolic bioactivation of tamoxifen into its active metabolite endoxifen, potentially resulting in sub-therapeutic exposure and compromised disease-free survival.",
        clinicalRecommendation:
          "Consider alternative endocrine therapy, such as an aromatase inhibitor (for postmenopausal women) or an aromatase inhibitor combined with ovarian function suppression (for premenopausal women), or avoid concurrent CYP2D6-inhibiting medications.",
        evidence: {
          guidelineSource: "CPIC / DPWG",
          guidelineVersion: "CPIC Tamoxifen Guideline v2.0",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
    return {
      trafficLightStatus: "GREEN",
      statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED",
      mechanismFinding: "Normal CYP2D6 bioactivation to endoxifen. Expected clinical response to tamoxifen.",
      clinicalRecommendation: "Prescribe standard tamoxifen adjuvant endocrine therapy (20 mg daily).",
      evidence: {
        guidelineSource: "CPIC / DPWG",
        guidelineVersion: "CPIC Tamoxifen Guideline v2.0",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    };
  }

  if (d.includes("tacrolimus")) {
    if (p.includes("non-expresser") || g.includes("*3/*3")) {
      return {
        trafficLightStatus: "ORANGE",
        statusAssessment: "🟠 PGx Assessment: ORANGE – STANDARD STARTING DOSE",
        mechanismFinding:
          "The CYP3A5*3/*3 homozygous non-expresser genotype results in absence of functional CYP3A5 enzyme, leading to significantly lower dose requirements to reach therapeutic blood trough concentrations compared to CYP3A5 expressers.",
        clinicalRecommendation:
          "Initiate tacrolimus at the standard recommended non-expresser starting dose (0.10–0.15 mg/kg/day). Perform frequent therapeutic drug monitoring (target trough 5–10 ng/mL) to avoid supra-therapeutic exposure and calcineurin-inhibitor nephrotoxicity.",
        evidence: {
          guidelineSource: "CPIC / FDA Label",
          guidelineVersion: "CPIC Tacrolimus Guideline v2.0",
          evidenceLevel: "Level 1A",
          algorithmVersion: "v2.4-CDS",
        },
      };
    }
    return {
      trafficLightStatus: "ORANGE",
      statusAssessment: "🟠 PGx Assessment: ORANGE – INCREASE DOSE 1.5-2X",
      mechanismFinding: "CYP3A5 expresser status confers accelerated systemic clearance of tacrolimus.",
      clinicalRecommendation: "Increase starting dose to 1.5 to 2 times standard dose (0.15–0.30 mg/kg/day) with vigilant therapeutic drug monitoring.",
      evidence: {
        guidelineSource: "CPIC / FDA Label",
        guidelineVersion: "CPIC Tacrolimus Guideline v2.0",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    };
  }

  return {
    trafficLightStatus: "GREEN",
    statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED AT STANDARD DOSE",
    mechanismFinding:
      "All prescribed medications follow standard therapeutic prescribing pathways. No actionable CPIC/DPWG Level A pharmacogenomic drug-gene interactions were detected for the prescribed medications.",
    clinicalRecommendation:
      "Proceed with standard dosing and routine clinical monitoring as indicated for each prescribed medication. No dosage reduction, alternative therapy, or specialized genetic monitoring is required.",
    evidence: {
      guidelineSource: "CPIC / DPWG / FDA",
      guidelineVersion: "CPIC Standard Prescribing Guidelines (2026)",
      evidenceLevel: "Level 1A",
      algorithmVersion: "v2.4-CDS",
    },
  };
}

export const DRUG_TO_GENE_PRESETS = [
  {
    id: "clopidogrel",
    drugName: "Clopidogrel",
    drugNameWithLabel: "Clopidogrel",
    drugClass: "Antiplatelet / P2Y12 Inhibitor",
    indication: "Acute Coronary Syndrome (ACS) / Post-PCI",
    associatedGene: "CYP2C19",
    relevantVariant: "rs4244285",
    detectedAllele: "*2",
    genotype: "*1/*2",
    metabolizerPhenotype: "Intermediate Metabolizer",
    predictedActivity: "Reduced",
    trafficLightStatus: "RED",
    trafficLightBadge: "🔴 Genetic assessment required",
    statusAssessment: "🔴 PGx Assessment: RED – CONSIDER ALTERNATIVE",
    mechanismFinding:
      "The identified CYP2C19 genotype indicates reduced conversion of clopidogrel into its active metabolite, potentially resulting in reduced antiplatelet response.",
    clinicalRecommendation:
      "For patients with acute coronary syndrome or undergoing percutaneous coronary intervention (PCI), consider an alternative antiplatelet medication, such as prasugrel or ticagrelor, subject to clinical suitability, contraindications and treating clinician approval.",
    cpicLevel: "Level A",
    guidelineSource: "CPIC / DPWG",
    concomitantMeds: [
      { name: "Atorvastatin 40mg", gene: "SLCO1B1", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Metoprolol 50mg", gene: "CYP2D6", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Aspirin 81mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Clopidogrel 75mg", gene: "CYP2C19", assessment: "LACK OF EFFICACY Ø", status: "RED" },
    ],
  },
  {
    id: "warfarin",
    drugName: "Warfarin",
    drugNameWithLabel: "Warfarin",
    drugClass: "Oral Anticoagulant / Vitamin K Antagonist",
    indication: "Atrial Fibrillation / Venous Thromboembolism (VTE)",
    associatedGene: "CYP2C9 / VKORC1",
    relevantVariant: "rs1799853 / rs9923231",
    detectedAllele: "*2 / -1639G>A",
    genotype: "*1/*2 / A/A",
    metabolizerPhenotype: "Intermediate Metabolizer / High Sensitivity",
    predictedActivity: "Reduced Clearance / High Sensitivity",
    trafficLightStatus: "ORANGE",
    trafficLightBadge: "🟠 Genetic assessment required",
    statusAssessment: "🟠 PGx Assessment: ORANGE – ADJUST DOSE",
    mechanismFinding:
      "The identified CYP2C9 and VKORC1 alleles confer significantly reduced S-warfarin metabolic clearance and heightened vitamin K epoxide reductase sensitivity, substantially increasing bleeding risk at standard dosages.",
    clinicalRecommendation:
      "Calculate individualized initial maintenance dose using CPIC / IWPC pharmacogenetic dosing algorithm incorporating CYP2C9 and VKORC1 genotypes. Initiate therapy at lower dose (reduce standard baseline by 30–50%) with frequent early INR monitoring until stable.",
    cpicLevel: "Level A",
    guidelineSource: "CPIC / IWPC",
    concomitantMeds: [
      { name: "Metoprolol 50mg", gene: "CYP2D6", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Lisinopril 10mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Paracetamol 500mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Warfarin 5mg", gene: "CYP2C9 / VKORC1", assessment: "REDUCE ↓", status: "ORANGE" },
    ],
  },
  {
    id: "simvastatin",
    drugName: "Simvastatin",
    drugNameWithLabel: "Simvastatin",
    drugClass: "HMG-CoA Reductase Inhibitor (Statin)",
    indication: "Hypercholesterolemia / ASCVD Prevention",
    associatedGene: "SLCO1B1",
    relevantVariant: "rs4149056",
    detectedAllele: "*5",
    genotype: "*1/*5",
    metabolizerPhenotype: "Decreased Transporter Function",
    predictedActivity: "Reduced Hepatic Uptake",
    trafficLightStatus: "ORANGE",
    trafficLightBadge: "🟠 Genetic assessment required",
    statusAssessment: "🟠 PGx Assessment: ORANGE – ADJUST DOSE / ALTERNATIVE",
    mechanismFinding:
      "The identified SLCO1B1*5 variant reduces hepatic uptake transporter activity (OATP1B1), resulting in elevated systemic plasma concentrations of active simvastatin acid and heightened risk of statin-associated musculoskeletal toxicity (myopathy / rhabdomyolysis).",
    clinicalRecommendation:
      "Prescribe a lower initial dose of simvastatin (≤20 mg daily) or consider an alternative statin with minimal SLCO1B1 dependence (such as pravastatin or rosuvastatin) to achieve LDL-C lowering goals while minimizing myotoxicity risk.",
    cpicLevel: "Level A",
    guidelineSource: "CPIC",
    concomitantMeds: [
      { name: "Aspirin 81mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Amlodipine 5mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Metformin 500mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Simvastatin 40mg", gene: "SLCO1B1", assessment: "TOXICITY ⚠", status: "ORANGE" },
    ],
  },
  {
    id: "codeine",
    drugName: "Codeine",
    drugNameWithLabel: "Codeine",
    drugClass: "Opioid Analgesic",
    indication: "Moderate Pain Management / Antitussive",
    associatedGene: "CYP2D6",
    relevantVariant: "rs3892097",
    detectedAllele: "*4",
    genotype: "*1/*4",
    metabolizerPhenotype: "Intermediate Metabolizer",
    predictedActivity: "Reduced Bioactivation",
    trafficLightStatus: "RED",
    trafficLightBadge: "🔴 Genetic assessment required",
    statusAssessment: "🔴 PGx Assessment: RED – CONSIDER ALTERNATIVE",
    mechanismFinding:
      "The identified CYP2D6 intermediate metabolizer status results in diminished O-demethylation of prodrug codeine into active morphine, conferring a high likelihood of inadequate analgesic efficacy.",
    clinicalRecommendation:
      "Avoid codeine due to reduced analgesic efficacy. Consider alternative analgesics not primarily dependent on CYP2D6 bioactivation, such as morphine, hydromorphone, or non-opioid multimodal analgesics, subject to clinical assessment.",
    cpicLevel: "Level A",
    guidelineSource: "CPIC / DPWG",
    concomitantMeds: [
      { name: "Amoxicillin 500mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Ibuprofen 400mg", gene: "CYP2C9", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Omeprazole 20mg", gene: "CYP2C19", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Codeine 30mg", gene: "CYP2D6", assessment: "LACK OF EFFICACY Ø", status: "RED" },
    ],
  },
  {
    id: "fluorouracil",
    drugName: "Fluorouracil (5-FU)",
    drugNameWithLabel: "Fluorouracil / Capecitabine",
    drugClass: "Fluoropyrimidine Antineoplastic",
    indication: "Colorectal / Breast / Gastrointestinal Cancers",
    associatedGene: "DPYD",
    relevantVariant: "rs3918290",
    detectedAllele: "*2A",
    genotype: "*1/*2A",
    metabolizerPhenotype: "Intermediate Metabolizer",
    predictedActivity: "Reduced DPYD Activity",
    trafficLightStatus: "RED",
    trafficLightBadge: "🔴 Genetic assessment required",
    statusAssessment: "🔴 PGx Assessment: RED – AVOID OR REDUCE DOSE ≥50%",
    mechanismFinding:
      "The detected DPYD*2A loss-of-function allele severely diminishes dihydropyrimidine dehydrogenase catabolic activity, causing prolonged exposure to active fluoropyrimidine metabolites and severe, potentially fatal toxicities (myelosuppression, severe mucositis, neurotoxicity).",
    clinicalRecommendation:
      "Reduce starting dose by at least 50% followed by pharmacokinetic therapeutic drug monitoring, or consider alternative non-fluoropyrimidine antineoplastic regimen based on clinical oncology evaluation and institutional protocols.",
    cpicLevel: "Level A",
    guidelineSource: "CPIC / DPWG / FDA",
    concomitantMeds: [
      { name: "Ondansetron 8mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Dexamethasone 4mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Heparin 5000 IU", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Fluorouracil 500mg/m²", gene: "DPYD", assessment: "TOXICITY ⚠", status: "RED" },
    ],
  },
  {
    id: "abacavir",
    drugName: "Abacavir",
    drugNameWithLabel: "Abacavir",
    drugClass: "Nucleoside Reverse Transcriptase Inhibitor (NRTI)",
    indication: "HIV-1 Infection Treatment",
    associatedGene: "HLA-B*57:01",
    relevantVariant: "rs2395029",
    detectedAllele: "*57:01",
    genotype: "Carrier (*57:01 Positive)",
    metabolizerPhenotype: "High Risk / Hypersensitivity",
    predictedActivity: "Severe Immune-Mediated Response",
    trafficLightStatus: "RED",
    trafficLightBadge: "🔴 Genetic assessment required",
    statusAssessment: "🔴 PGx Assessment: RED – CONTRAINDICATED",
    mechanismFinding:
      "Presence of the HLA-B*57:01 allele is strongly causally associated with severe, potentially life-threatening abacavir hypersensitivity reaction (HSR) manifesting as multi-organ systemic toxicity, rash, and respiratory failure.",
    clinicalRecommendation:
      "Abacavir is contraindicated. Do not initiate or re-challenge abacavir. Select an alternative antiretroviral regimen not containing abacavir, in accordance with current clinical HIV management guidelines.",
    cpicLevel: "Level A",
    guidelineSource: "CPIC / FDA",
    concomitantMeds: [
      { name: "Lamivudine 300mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Dolutegravir 50mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Cotrimoxazole 960mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Abacavir 600mg", gene: "HLA-B*57:01", assessment: "TOXICITY ⚠", status: "RED" },
    ],
  },
  {
    id: "tamoxifen",
    drugName: "Tamoxifen",
    drugNameWithLabel: "Tamoxifen",
    drugClass: "Selective Estrogen Receptor Modulator (SERM)",
    indication: "ER-Positive Breast Cancer Adjuvant Therapy",
    associatedGene: "CYP2D6",
    relevantVariant: "rs3892097 / rs1065852",
    detectedAllele: "*4",
    genotype: "*1/*4",
    metabolizerPhenotype: "Intermediate Metabolizer",
    predictedActivity: "Decreased Endoxifen Formation",
    trafficLightStatus: "ORANGE",
    trafficLightBadge: "🟠 Genetic assessment required",
    statusAssessment: "🟠 PGx Assessment: ORANGE – CONSIDER ALTERNATIVE",
    mechanismFinding:
      "CYP2D6 intermediate metabolizer phenotype reduces metabolic bioactivation of tamoxifen into its active metabolite endoxifen, potentially resulting in sub-therapeutic exposure and compromised disease-free survival.",
    clinicalRecommendation:
      "Consider alternative endocrine therapy, such as an aromatase inhibitor (for postmenopausal women) or an aromatase inhibitor combined with ovarian function suppression (for premenopausal women), or avoid concurrent CYP2D6-inhibiting medications.",
    cpicLevel: "Level A",
    guidelineSource: "CPIC / DPWG",
    concomitantMeds: [
      { name: "Zoledronic Acid 4mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Calcium + Vit D", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Pantoprazole 40mg", gene: "CYP2C19", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Tamoxifen 20mg", gene: "CYP2D6", assessment: "LACK OF EFFICACY Ø", status: "ORANGE" },
    ],
  },
  {
    id: "tacrolimus",
    drugName: "Tacrolimus",
    drugNameWithLabel: "Tacrolimus",
    drugClass: "Calcineurin Inhibitor / Immunosuppressant",
    indication: "Solid Organ Transplantation Rejection Prophylaxis",
    associatedGene: "CYP3A5",
    relevantVariant: "rs776746",
    detectedAllele: "*3",
    genotype: "*3/*3",
    metabolizerPhenotype: "CYP3A5 Non-Expresser",
    predictedActivity: "Reduced Systemic Clearance",
    trafficLightStatus: "ORANGE",
    trafficLightBadge: "🟠 Genetic assessment required",
    statusAssessment: "🟠 PGx Assessment: ORANGE – STANDARD STARTING DOSE",
    mechanismFinding:
      "The CYP3A5*3/*3 homozygous non-expresser genotype results in absence of functional CYP3A5 enzyme, leading to significantly lower dose requirements to reach therapeutic blood trough concentrations compared to CYP3A5 expressers.",
    clinicalRecommendation:
      "Initiate tacrolimus at the standard recommended non-expresser starting dose (0.10–0.15 mg/kg/day). Perform frequent therapeutic drug monitoring (target trough 5–10 ng/mL) to avoid supra-therapeutic exposure and calcineurin-inhibitor nephrotoxicity.",
    cpicLevel: "Level A",
    guidelineSource: "CPIC",
    concomitantMeds: [
      { name: "Mycophenolate Mofetil 1g", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Prednisolone 10mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Valganciclovir 450mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Tacrolimus 2mg", gene: "CYP3A5", assessment: "REDUCE ↓", status: "ORANGE" },
    ],
  },
];

export const DEFAULT_ORGANIZATION_CASES = [
  {
    id: "TCT-PGX-2026-001",
    reportId: "TCT-PGX-2026-001",
    version: "v1.0",
    patientId: "Aarav Mehta (MRN: PGX-2026-001)",
    patientName: "Aarav Mehta",
    centerName: "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
    clinicianName: "Dr. Harsha Vardhan",
    testType: "Targeted Pharmacogenomic Assessment",
    reportDate: "02 November 2026",
    primaryDrugName: "Clopidogrel",
    associatedGene: "CYP2C19",
    relevantVariant: "rs4244285",
    detectedAllele: "*2",
    genotype: "*1/*2",
    metabolizerPhenotype: "Intermediate Metabolizer",
    predictedActivity: "Reduced",
    labName: "Vijaya Diagnostics Molecular Laboratory",
    labMethod: "Targeted Genotyping (Real-Time PCR / TaqMan)",
    sampleId: "DNA-2026-CYP-0881",
    resultDate: "01 November 2026",
    prescribedMeds: [
      { name: "Atorvastatin 40mg", gene: "SLCO1B1", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Metoprolol 50mg", gene: "CYP2D6", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Aspirin 81mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Clopidogrel 75mg", gene: "CYP2C19", assessment: "LACK OF EFFICACY Ø", status: "RED" },
    ],
    decisionState: deriveClinicalDecision("Clopidogrel", "CYP2C19", "*1/*2", "Intermediate Metabolizer"),
    caseStatus: "Approved",
    signoffInfo: {
      approverName: "Dr. Harsha Vardhan",
      licenseNumber: "MCI-482910",
      timestamp: "02 Nov 2026, 14:30 IST",
      verificationHash: "SHA256:7f9a2b4c8e1d603a",
    },
    auditLog: [
      { action: "Case Created", user: "Dr. Harsha Vardhan", time: "01 Nov 2026, 10:15" },
      { action: "Genotype Linked (*1/*2)", user: "Lab Tech S. Rao", time: "01 Nov 2026, 16:20" },
      { action: "Decision Generated (RED)", user: "Engine v2.4-CDS", time: "02 Nov 2026, 09:30" },
      { action: "Prescriber Approved & Signed", user: "Dr. Harsha Vardhan (MCI-482910)", time: "02 Nov 2026, 14:30" },
    ],
  },
  {
    id: "TCT-PGX-2026-002",
    reportId: "TCT-PGX-2026-002",
    version: "v1.0",
    patientId: "Priya Sharma (MRN: PGX-2026-002)",
    patientName: "Priya Sharma",
    centerName: "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
    clinicianName: "Dr. Harsha Vardhan",
    testType: "Targeted Pharmacogenomic Assessment",
    reportDate: "03 November 2026",
    primaryDrugName: "Warfarin",
    associatedGene: "CYP2C9 / VKORC1",
    relevantVariant: "rs1799853 / rs9923231",
    detectedAllele: "*2 / -1639G>A",
    genotype: "*1/*2 / A/A",
    metabolizerPhenotype: "Intermediate Metabolizer / High Sensitivity",
    predictedActivity: "Reduced / High Sensitivity",
    labName: "Vijaya Diagnostics Molecular Laboratory",
    labMethod: "Targeted Genotyping (Real-Time PCR / TaqMan)",
    sampleId: "DNA-2026-WAR-0942",
    resultDate: "03 November 2026",
    prescribedMeds: [
      { name: "Paracetamol 500mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Amlodipine 5mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Warfarin 5mg", gene: "CYP2C9 / VKORC1", assessment: "REDUCE ↓", status: "ORANGE" },
    ],
    decisionState: deriveClinicalDecision("Warfarin", "CYP2C9 / VKORC1", "*1/*2 / A/A", "Intermediate Metabolizer / High Sensitivity"),
    caseStatus: "Pending Sign-off",
    signoffInfo: null,
    auditLog: [
      { action: "Case Created", user: "Dr. Harsha Vardhan", time: "03 Nov 2026, 11:00" },
      { action: "Decision Generated (ORANGE)", user: "Engine v2.4-CDS", time: "03 Nov 2026, 11:30" },
      { action: "Submitted for Prescriber Sign-off", user: "Dr. Harsha Vardhan", time: "03 Nov 2026, 11:35" },
    ],
  },
  {
    id: "TCT-PGX-2026-003",
    reportId: "TCT-PGX-2026-003",
    version: "v1.0",
    patientId: "Rajesh Kumar (MRN: PGX-2026-003)",
    patientName: "Rajesh Kumar",
    centerName: "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
    clinicianName: "Dr. Ananya Sen",
    testType: "Targeted Pharmacogenomic Assessment",
    reportDate: "04 November 2026",
    primaryDrugName: "Simvastatin",
    associatedGene: "SLCO1B1",
    relevantVariant: "rs4149056",
    detectedAllele: "*5",
    genotype: "*1/*5",
    metabolizerPhenotype: "Decreased Transporter Function",
    predictedActivity: "Reduced Hepatic Uptake",
    labName: "Vijaya Diagnostics Molecular Laboratory",
    labMethod: "Next-Generation Sequencing (NGS)",
    sampleId: "DNA-2026-STA-1011",
    resultDate: "04 November 2026",
    prescribedMeds: [
      { name: "Metformin 500mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Ramipril 5mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Simvastatin 40mg", gene: "SLCO1B1", assessment: "TOXICITY ⚠", status: "ORANGE" },
    ],
    decisionState: deriveClinicalDecision("Simvastatin", "SLCO1B1", "*1/*5", "Decreased Transporter Function"),
    caseStatus: "Draft",
    signoffInfo: null,
    auditLog: [
      { action: "Case Created as Draft", user: "Dr. Ananya Sen", time: "04 Nov 2026, 08:15" },
    ],
  },
  {
    id: "TCT-PGX-2026-004",
    reportId: "TCT-PGX-2026-004",
    version: "v1.0",
    patientId: "Fatima Begum (MRN: PGX-2026-004)",
    patientName: "Fatima Begum",
    centerName: "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
    clinicianName: "Dr. Harsha Vardhan",
    testType: "Targeted Pharmacogenomic Assessment",
    reportDate: "04 November 2026",
    primaryDrugName: "Fluorouracil (5-FU)",
    associatedGene: "DPYD",
    relevantVariant: "rs3918290",
    detectedAllele: "Pending Lab",
    genotype: "Pending Lab",
    metabolizerPhenotype: "Indeterminate",
    predictedActivity: "Awaiting Assay",
    labName: "Vijaya Diagnostics Molecular Laboratory",
    labMethod: "Pending Real-Time PCR Assay",
    sampleId: "DNA-2026-DPY-1102",
    resultDate: "Pending",
    prescribedMeds: [
      { name: "Ondansetron 8mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Fluorouracil (5-FU) 500mg/m2", gene: "DPYD", assessment: "TOXICITY ⚠", status: "RED" },
    ],
    decisionState: deriveClinicalDecision("Fluorouracil (5-FU)", "DPYD", "Pending", "Indeterminate"),
    caseStatus: "Awaiting Genotype",
    signoffInfo: null,
    auditLog: [
      { action: "Intake Screened - DPYD Flagged RED", user: "Dr. Harsha Vardhan", time: "04 Nov 2026, 08:30" },
      { action: "Case Saved as Awaiting Genotype", user: "Dr. Harsha Vardhan", time: "04 Nov 2026, 08:32" },
    ],
  },
  {
    id: "TCT-PGX-2026-005",
    reportId: "TCT-PGX-2026-005",
    version: "v1.0",
    patientId: "David Miller (MRN: PGX-2026-005)",
    patientName: "David Miller",
    centerName: "TECTUM / VIJAYA DIAGNOSTIC CENTRE",
    clinicianName: "Dr. Sarah Jenkins",
    testType: "Targeted Pharmacogenomic Assessment",
    reportDate: "01 November 2026",
    primaryDrugName: "Abacavir",
    associatedGene: "HLA-B*57:01",
    relevantVariant: "rs2395029",
    detectedAllele: "Negative",
    genotype: "Non-Carrier (*57:01 Negative)",
    metabolizerPhenotype: "Normal Risk",
    predictedActivity: "Normal",
    labName: "Vijaya Diagnostics Molecular Laboratory",
    labMethod: "Targeted Genotyping (Real-Time PCR / TaqMan)",
    sampleId: "DNA-2026-HLA-0754",
    resultDate: "31 October 2026",
    prescribedMeds: [
      { name: "Lamivudine 300mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Dolutegravir 50mg", gene: "No established actionable association", assessment: "STANDARD ★", status: "GREEN" },
      { name: "Abacavir 600mg", gene: "HLA-B*57:01", assessment: "STANDARD ★", status: "GREEN" },
    ],
    decisionState: {
      trafficLightStatus: "GREEN",
      statusAssessment: "🟢 PGx Assessment: GREEN – PROCEED",
      mechanismFinding: "HLA-B*57:01 negative. Low risk of abacavir hypersensitivity reaction.",
      clinicalRecommendation: "Proceed with standard abacavir-containing antiretroviral therapy as clinically indicated.",
      evidence: {
        guidelineSource: "CPIC / FDA Label",
        guidelineVersion: "CPIC Abacavir Guideline v2.0",
        evidenceLevel: "Level 1A",
        algorithmVersion: "v2.4-CDS",
      },
    },
    caseStatus: "Approved",
    signoffInfo: {
      approverName: "Dr. Sarah Jenkins",
      licenseNumber: "GMC-883921",
      timestamp: "01 Nov 2026, 17:10 IST",
      verificationHash: "SHA256:3a1b9e4d5c802e",
    },
    auditLog: [
      { action: "Case Created", user: "Dr. Sarah Jenkins", time: "31 Oct 2026, 14:00" },
      { action: "Prescriber Approved & Signed", user: "Dr. Sarah Jenkins (GMC-883921)", time: "01 Nov 2026, 17:10" },
    ],
  },
];

const STORAGE_KEY = "pgx_cds_cases_v1";

export function loadCdsCases() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_ORGANIZATION_CASES));
      return DEFAULT_ORGANIZATION_CASES;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_ORGANIZATION_CASES));
      return DEFAULT_ORGANIZATION_CASES;
    }
    return parsed;
  } catch {
    return DEFAULT_ORGANIZATION_CASES;
  }
}

export function saveCdsCases(cases) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cases));
  } catch (e) {
    console.warn("Unable to save cases to localStorage:", e);
  }
}

