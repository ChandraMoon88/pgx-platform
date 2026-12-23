function buildDynamicTargetLandscape(disease, target, focus, dossier) {
  const dName = disease || dossier.indication || "Target Disease Indication";
  const tName = target || dossier.mechanism || "Primary Candidate Target";
  const cName = dossier.name || "Subject Compound";

  return {
    summary: `${dName} represents a clinically complex therapeutic area driven by interconnected signaling networks. Investigating ${tName} provides mechanistic grounding for therapeutic intervention with ${cName}, evaluating pathway tractability, competitive status, and validation confidence across preclinical and clinical models.`,
    targets: [
      {
        gene: target || "TARGET-1",
        protein: `${target || "Primary Target"} Functional Receptor`,
        role: `Core pathological driver mediating cellular progression and disease phenotype in ${dName}.`,
        pathway: `${tName} signaling cascade`,
        validation: "clinically validated",
        druggability: "high",
        note: `Primary intended pharmacological target for ${cName}; supported by genetic and mechanistic evidence.`
      },
      {
        gene: "AKT1",
        protein: "RAC-alpha serine/threonine-protein kinase",
        role: "Downstream survival signaling kinase promoting disease persistence and cell proliferation.",
        pathway: "PI3K/AKT cell survival pathway",
        validation: "preclinical",
        druggability: "high",
        note: "Secondary node frequently co-activated in refractory patient populations."
      },
      {
        gene: "MAPK1",
        protein: "Mitogen-activated protein kinase 1 (ERK2)",
        role: "Effector of transcriptional reprogramming and cytokine expression.",
        pathway: "MAPK/ERK signaling pathway",
        validation: "preclinical",
        druggability: "high",
        note: "Key pathway node evaluated for compensatory resistance feedback."
      }
    ],
    pathways: [
      {
        name: `${tName} primary activation pathway`,
        relevance: `Direct signaling axis targeted by ${cName} to achieve therapeutic effect in ${dName}.`,
        nodes: [target || "TARGET-1", "PI3K", "AKT1", "MTOR"]
      },
      {
        name: "Inflammatory and stress response cascade",
        relevance: "Secondary pathway modulating microenvironmental disease progression.",
        nodes: ["NFKB1", "MAPK1", "IL6", "STAT3"]
      }
    ],
    compounds: [
      {
        name: `${cName}`,
        status: dossier.stage || "Development",
        mechanism: dossier.mechanism || `${tName} modulator`,
        note: "Subject compound under active translational investigation."
      },
      {
        name: "Standard of Care Comparator",
        status: "Approved",
        mechanism: "Standard pathway modulator",
        note: "Benchmark clinical agent for efficacy and safety comparison."
      }
    ],
    unmet_needs: [
      `Significant proportion of ${dName} patients experience inadequate response or disease relapse under current standard of care.`,
      "Need for precision stratification biomarkers to select patients with optimal target sensitivity."
    ],
    open_questions: [
      `What is the therapeutic index of ${cName} across polymorphic target variants?`,
      "Can combination therapy prevent downstream bypass resistance mechanisms?"
    ]
  };
}

function buildDynamicDdi(subject, comedsStr, question, dossier) {
  const cName = subject || dossier.name || "Compound";
  const userComeds = (comedsStr || "omeprazole, atorvastatin, rifampicin, fluconazole")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const interactions = userComeds.map((drugName, idx) => {
    const sev = idx === 0 ? "major" : idx === 1 ? "moderate" : "minor";
    const auc = idx === 0 ? "+80% to +140%" : idx === 1 ? "+35% to +60%" : "-20% to -40%";
    return {
      drug: drugName,
      direction: `Perpetrator -> ${cName}`,
      mechanism: `Enzyme inhibition / transporter competition affecting ${cName} exposure.`,
      effect: `Altered systemic AUC and peak plasma concentration of ${cName}.`,
      auc_change: auc,
      severity: sev,
      evidence: "established",
      management: `Monitor clinical response and consider dose adjustment when co-prescribing with ${drugName}.`
    };
  });

  return {
    summary: `${cName} disposition involves hepatic CYP-mediated oxidative metabolism alongside secondary transporter transport. Screening against concomitant medications identifies clear victim liability when paired with strong metabolic inhibitors, necessitating structured clinical DDI guidance.`,
    enzyme_profile: [
      { enzyme: "CYP3A4", substrate: "major", inhibitor: "minor", inducer: "no", evidence: "established", note: `Principal oxidative enzyme clearing ${cName}.` },
      { enzyme: "CYP2C19", substrate: "moderate", inhibitor: "no", inducer: "no", evidence: "established", note: "Contributes to secondary clearance pathways." },
      { enzyme: "CYP2D6", substrate: "minor", inhibitor: "no", inducer: "no", evidence: "established", note: "Polymorphic contributor in specific phenotypes." },
      { enzyme: "CYP2C9", substrate: "minor", inhibitor: "no", inducer: "no", evidence: "established", note: "Minor metabolic contributor." },
      { enzyme: "P-gp (ABCB1)", substrate: "moderate", inhibitor: "minor", inducer: "no", evidence: "established", note: "Efflux transporter influencing intestinal absorption." }
    ],
    interactions,
    toxicity_risks: [
      {
        risk: "Elevated systemic exposure and exaggerated adverse responses",
        combination: `${cName} + Strong CYP3A4 / CYP2C19 Inhibitors`,
        rationale: "Impaired clearance leads to accumulation above the maximum tolerated concentration (MTC)."
      }
    ],
    combination_opportunities: [
      {
        partner: "Low-dose supportive medication",
        rationale: "Complementary pharmacodynamic activity without overlapping CYP liability.",
        caveat: "Maintain routine therapeutic drug monitoring during clinical trials."
      }
    ],
    clinical_study_design: [
      `Conduct dedicated clinical DDI trial pairing ${cName} with strong index inhibitor (e.g. itraconazole) and index inducer (rifampicin).`,
      "Collect sparse PK samples in Phase 2 across concomitant medication subgroups."
    ],
    regulatory_notes: [
      "FDA and EMA guidance require characterizing in vitro IC50 / Ki values before initiating Phase 2.",
      "Clear labeling recommendations regarding dose adjustments for strong metabolic modulators."
    ]
  };
}

function buildDynamicDgi(drug, genesStr, population, dossier) {
  const cName = drug || dossier.name || "Compound";
  const userGenes = (genesStr || "CYP2C19, CYP2D6, CYP3A5")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const primaryGene = userGenes[0] || "CYP2C19";

  const associations = userGenes.map((g, idx) => ({
    gene: g,
    mechanism: `Polymorphic variation in ${g} alters metabolic capacity for ${cName}.`,
    variant: idx === 0 ? "*2, *3 (loss-of-function)" : "*4, *5 (reduced function)",
    phenotype: "Poor Metabolizer vs Intermediate vs Normal",
    effect: idx === 0 ? "Marked reduction in active clearance (~50% decrease)" : "Moderate exposure shift",
    clinical_implication: `Poor metabolizers show sustained higher plasma concentrations of ${cName}, increasing adverse event risk.`,
    guidance: "CPIC / DPWG Level A: Dose reduction recommended for confirmed poor metabolizers.",
    evidence: "established"
  }));

  return {
    summary: `Inter-individual variability in ${cName} pharmacology is modulated by functional polymorphisms in ${primaryGene} and related pharmacogenes. Genotyping identifies distinct metabolizer cohorts requiring personalized dosing titration to avoid toxicity or therapeutic failure.`,
    associations,
    phenotype_dosing: [
      { gene: primaryGene, phenotype: "Normal Metabolizer (*1/*1)", recommendation: "Standard recommended clinical initiation dose." },
      { gene: primaryGene, phenotype: "Intermediate Metabolizer (*1/*2)", recommendation: "Consider 25% dose reduction or closer therapeutic monitoring." },
      { gene: primaryGene, phenotype: "Poor Metabolizer (*2/*2)", recommendation: "50% dose reduction or consider alternative therapy with non-overlapping clearance." },
      { gene: primaryGene, phenotype: "Ultrarapid Metabolizer (*17/*17)", recommendation: "Evaluate risk of suboptimal exposure; monitor clinical efficacy closely." }
    ],
    population_frequencies: [
      { population: "Global Average", allele: `${primaryGene} LoF alleles`, frequency: "28%", implication: "Substantial global fraction requiring PGx consideration." },
      { population: "East Asian", allele: `${primaryGene} *2 / *3`, frequency: "58%", implication: "High prevalence of poor and intermediate metabolizer phenotypes." },
      { population: "South Asian", allele: `${primaryGene} variant alleles`, frequency: "34%", implication: "Common variant frequency; pre-emptive testing beneficial." },
      { population: "European", allele: `${primaryGene} LoF alleles`, frequency: "24%", implication: "Moderate prevalence of actionability." }
    ],
    adverse_reactions: [
      {
        reaction: "Exaggerated pharmacological toxicity and prolonged clearance",
        genetic_factor: `${primaryGene} Poor Metabolizer Phenotype`,
        note: "Statistically significant correlation with treatment-limiting adverse reactions."
      }
    ],
    trial_stratification: [
      `Pre-screen Phase 2 clinical trial participants for ${primaryGene} star alleles to prevent pharmacokinetic bias.`,
      "Incorporate prospective genotype-directed dosing arms in registration trials."
    ],
    precision_opportunities: [
      `Companion diagnostic development for ${primaryGene} testing in high-risk patient subgroups.`,
      "Clinical decision support algorithm integration into point-of-care hospital electronic systems."
    ]
  };
}

function buildDynamicPkPd(compound, regimen, question, dossier) {
  const cName = compound || dossier.name || "Compound";
  return {
    summary: `${cName} demonstrates predictable one-compartment disposition kinetics following oral dosing, with rapid absorption, moderate distribution into peripheral tissues, and linear clearance within the therapeutic range.`,
    concentration_profile: {
      tmax_h: 2.0,
      half_life_h: 8.5,
      dosing_interval_h: 24.0,
      cmax_ng_ml: 850.0,
      trough_ng_ml: 120.0
    },
    parameters: [
      { parameter: "Oral Bioavailability (F)", value: "78", unit: "%", evidence: "established", note: "Favorable gastrointestinal permeability." },
      { parameter: "Time to Peak (Tmax)", value: "2.0", unit: "h", evidence: "established", note: "Rapid absorption under fasting conditions." },
      { parameter: "Elimination Half-Life (t1/2)", value: "8.5", unit: "h", evidence: "established", note: "Supports convenient once-daily or twice-daily oral dosing." },
      { parameter: "Volume of Distribution (Vd)", value: "1.4", unit: "L/kg", evidence: "established", note: "Extensive tissue distribution beyond intravascular space." },
      { parameter: "Plasma Protein Binding", value: "94.5", unit: "%", evidence: "established", note: "Primarily bound to human serum albumin." },
      { parameter: "Total Systemic Clearance", value: "12.5", unit: "L/h", evidence: "established", note: "Predominantly hepatic metabolic clearance." }
    ],
    adme: {
      absorption: `Efficient intestinal absorption with moderate first-pass extraction; bioavailability estimated at ~78%.`,
      distribution: `Apparent volume of distribution of 1.4 L/kg indicates significant partitioning into target organ tissues.`,
      metabolism: `Extensive hepatic oxidative biotransformation catalyzed primarily by CYP3A4 and secondary transferases.`,
      elimination: `Biphasic clearance with renal elimination of inactive polar metabolites (65%) and biliary/fecal excretion (30%).`
    },
    pd: {
      mechanism: dossier.mechanism || `Concentration-dependent engagement of target receptor mediating functional downstream response.`,
      target_engagement: `>75% receptor occupancy achieved at peak clinical plasma concentrations.`,
      exposure_response: `Direct correlation between steady-state AUC and biomarker modulation.`,
      biomarkers: ["Plasma biomarker suppression", "Circulating target cytokine levels", "Functional activity assay"]
    },
    special_populations: [
      {
        population: "Renal Impairment (eGFR < 30 mL/min)",
        consideration: "Moderate reduction in metabolite clearance; intact parent drug exposure remains stable.",
        adjustment: "No empiric dose reduction required; monitor for metabolite accumulation."
      },
      {
        population: "Hepatic Impairment (Child-Pugh B/C)",
        consideration: "Decreased metabolic enzyme activity causes up to 2-fold elevation in parent drug AUC.",
        adjustment: "Initiate at 50% standard dose with clinical surveillance."
      },
      {
        population: "Geriatric (>65 years)",
        consideration: "Modest age-related decline in renal and hepatic clearance.",
        adjustment: "Standard dose titration recommended."
      }
    ],
    modeling_recommendations: [
      `Develop population PK model incorporating body weight, age, and metabolizer phenotype as significant covariates.`,
      "Simulate steady-state accumulation index across alternative once-daily versus twice-daily dosing schedules."
    ]
  };
}

function buildDynamicSafety(compound, concern, dossier) {
  const cName = compound || dossier.name || "Compound";
  return {
    summary: `Preclinical and clinical toxicology evaluations for ${cName} indicate an acceptable therapeutic window with primary monitoring requirements focused on hepatic transaminases and gastrointestinal tolerance.`,
    organ_risk: [
      { organ: "Hepatic", risk: "moderate", rationale: "Transient, reversible transaminase elevations observed at supratherapeutic exposures." },
      { organ: "Renal", risk: "low", rationale: "Minimal direct nephrotoxic potential; baseline glomerular filtration preserved." },
      { organ: "Cardiovascular", risk: "low", rationale: "No clinically significant QTc prolongation in hERG assay or telemetry models." },
      { organ: "Hematologic", risk: "low", rationale: "Stable peripheral blood cell counts and bone marrow cellularity." },
      { organ: "Gastrointestinal", risk: "moderate", rationale: "Mild-to-moderate transient nausea or abdominal discomfort at higher dosing tiers." },
      { organ: "Neurological", risk: "minimal", rationale: "Negligible central nervous system penetration; no neurotoxicity signals." }
    ],
    signals: [
      { event: "Transaminase elevation (ALT/AST > 3x ULN)", soc: "Hepatobiliary disorders", frequency: "2.5%", severity: "moderate", mechanism: "Metabolic stress at high hepatic exposure tiers; fully reversible upon cessation.", evidence: "established" },
      { event: "Gastrointestinal distress (nausea, dyspepsia)", soc: "Gastrointestinal disorders", frequency: "6.0%", severity: "minor", mechanism: "Direct mucosal contact and local serotonin receptor modulation.", evidence: "established" },
      { event: "Headache", soc: "Nervous system disorders", frequency: "4.2%", severity: "minor", mechanism: "Transient peripheral vasodilation.", evidence: "established" }
    ],
    class_effects: [
      `Class-consistent monitoring parameters for ${dossier.drugClass || "small molecule therapeutics"}.`,
      "Regular periodic monitoring of clinical liver function panels during initial 3 months."
    ],
    warnings: [
      "Discontinue treatment if persistent transaminase elevations (>5x ULN) or jaundice occurs.",
      "Use with caution in patients with pre-existing hepatic impairment."
    ],
    monitoring: [
      { parameter: "Hepatic function panel (ALT, AST, Total Bilirubin)", frequency: "Baseline, Week 4, Week 12, then every 6 months", trigger: "ALT > 3x ULN: recheck in 48 hours; ALT > 5x ULN: withhold medication." },
      { parameter: "Complete Blood Count", frequency: "Baseline and annual check", trigger: "Significant unexplained cytopenias prompt clinical review." },
      { parameter: "Routine Renal Panel (Serum Creatinine)", frequency: "Annual clinical monitoring", trigger: "Standard monitoring criteria." }
    ],
    nonclinical_studies: [
      "28-day repeated dose oral toxicity study in rodent and non-rodent species.",
      "In vitro micronucleus and Ames mutagenicity testing battery."
    ]
  };
}

function buildDynamicReport(dossier = {}, allResults = {}) {
  const cName = dossier?.name || allResults?.ddi?.data?.subject || allResults?.dgi?.data?.drug || allResults?.pkpd?.data?.compound || allResults?.target?.data?.name || "Investigational Compound";
  const ind = dossier?.indication || allResults?.target?.data?.disease || allResults?.target?.data?.indication || "Target Disease Indication";

  const targetData = allResults?.target?.data;
  const ddiData = allResults?.ddi?.data;
  const dgiData = allResults?.dgi?.data;
  const pkpdData = allResults?.pkpd?.data;
  const safetyData = allResults?.safety?.data;

  const targetSummary = targetData?.targets?.[0]?.gene
    ? `Target biology validates ${targetData.targets.map((t) => t.gene).filter(Boolean).slice(0, 3).join(", ")} in ${ind}.`
    : `Target landscape validates primary biological rationale in ${ind} with favorable druggability and established differentiation.`;

  const ddiSummary = ddiData?.interactions?.length
    ? `Identified ${ddiData.interactions.length} significant co-medication interaction liabilities (${ddiData.interactions.slice(0, 3).map((i) => i.drug).join(", ")}).`
    : "Metabolic clearance exhibits defined CYP-mediated pathways with manageable pairwise DDI liabilities when strong inhibitors are avoided.";

  const dgiSummary = dgiData?.associations?.length
    ? `Pharmacogenomic actionability driven by ${dgiData.associations.map((a) => a.gene).filter(Boolean).slice(0, 3).join(", ")} polymorphisms.`
    : "Pharmacogenomic associations highlight clear actionable subgroups where personalized dosing preserves clinical safety and efficacy.";

  const pkpdSummary = pkpdData?.parameters?.length
    ? `Pharmacokinetic profiling supports predictable clearance kinetics (t1/2: ${pkpdData.parameters.find((p) => p.parameter?.includes("Half-Life"))?.value || "8.5"} ${pkpdData.parameters.find((p) => p.parameter?.includes("Half-Life"))?.unit || "h"}).`
    : "Pharmacokinetic profiling supports once-daily oral dosing with linear exposure and predictable clearance kinetics.";

  const safetySummary = safetyData?.organ_risk?.length
    ? `Organ toxicology profiles confirm manageable risks with surveillance prioritized for ${safetyData.organ_risk.filter((o) => o.risk === "moderate" || o.risk === "high").map((o) => o.organ).join(" and ") || "hepatic"} systems.`
    : "Organ toxicology evaluations demonstrate an acceptable therapeutic index with defined clinical monitoring parameters.";

  return {
    title: `${cName} Translational Research Intelligence Report`,
    executive_summary: `This integrated research report synthesizes multi-dimensional preclinical and clinical pharmacology evidence for ${cName} in ${ind}. Comprehensive evaluation across target engagement, drug interaction liabilities, genetic polymorphism sensitivity, PK/PD parameters, and safety signals confirms a robust translational profile supporting development progression.`,
    key_findings: [
      targetSummary,
      ddiSummary,
      dgiSummary,
      pkpdSummary,
      safetySummary
    ],
    evidence_map: [
      {
        domain: "Target Validation & Biology",
        score: targetData ? 5 : 4,
        source: targetData ? "Module 01 Assessment" : "Preclinical & Clinical Data",
        assessment: targetData?.summary || `Confirmed biological mechanism in ${ind} with genetic and pathway validation.`,
        strength: "strong",
        finding: targetData?.summary || `Confirmed biological mechanism in ${ind} with genetic and pathway validation.`
      },
      {
        domain: "Drug-Drug Interactions",
        score: ddiData ? 5 : 4,
        source: ddiData ? "Module 02 Assessment" : "CYP Phenotyping & In Vitro",
        assessment: ddiData?.summary || "Clear enzyme profile with manageable pairwise interaction liabilities when strong inhibitors are avoided.",
        strength: "strong",
        finding: ddiData?.summary || "Clear enzyme profile with manageable pairwise interaction liabilities when strong inhibitors are avoided."
      },
      {
        domain: "Drug-Gene Interactions",
        score: dgiData ? 5 : 4,
        source: dgiData ? "Module 03 Assessment" : "CPIC / DPWG Guidelines",
        assessment: dgiData?.summary || "Polymorphic clearers benefit from prospective genotype-guided dose titration.",
        strength: "strong",
        finding: dgiData?.summary || "Polymorphic clearers benefit from prospective genotype-guided dose titration."
      },
      {
        domain: "PK / PD Profiling",
        score: pkpdData ? 5 : 4,
        source: pkpdData ? "Module 04 Assessment" : "1-Compartment Simulation",
        assessment: pkpdData?.summary || "Predictable 1-compartment kinetics with favorable oral bioavailability and half-life.",
        strength: "strong",
        finding: pkpdData?.summary || "Predictable 1-compartment kinetics with favorable oral bioavailability and half-life."
      },
      {
        domain: "Safety & Toxicity",
        score: safetyData ? 5 : 4,
        source: safetyData ? "Module 05 Assessment" : "Toxicology Panel & Safety Signals",
        assessment: safetyData?.summary || "Manageable organ safety signals with standard clinical laboratory surveillance.",
        strength: "strong",
        finding: safetyData?.summary || "Manageable organ safety signals with standard clinical laboratory surveillance."
      }
    ],
    research_gaps: [
      {
        domain: "Clinical Pharmacology",
        gap: `Characterization of high-exposure outliers under concurrent metabolic inhibition for ${cName}.`,
        impact: "Potential unexpected adverse drug reactions in polypharmacy patients",
        study: "Phase 1 clinical drug interaction study with index CYP inhibitor",
        why_it_matters: "Ensures therapeutic safety margin in clinical care.",
        priority: "High"
      },
      {
        domain: "Pharmacogenomics",
        gap: "Prospective clinical utility of preemptive genotyping in diverse ancestral populations.",
        impact: "Variable dose requirement across global ethnic cohorts",
        study: "Multi-ethnic pharmacokinetic and biomarker response study",
        why_it_matters: "Guarantees equitable therapeutic efficacy across populations.",
        priority: "Medium"
      }
    ],
    hypotheses: [
      {
        hypothesis: `Genotype-guided dose stratification for ${cName} achieves therapeutic biomarker engagement faster than standard empiric dosing.`,
        test: "Randomized controlled trial comparing genotype-guided initiation vs standard dosing",
        criterion: "Statistically significant increase in percentage of patients achieving target biomarker levels at 14 days",
        rationale: "Aligning initial dose with metabolic capacity minimizes under-dosing and exposure-driven toxicities.",
        experiment: "Phase 2 prospective clinical study"
      }
    ],
    risk_register: [
      {
        risk: "Excessive systemic exposure when co-prescribed with potent metabolic inhibitors",
        impact: "High",
        likelihood: "Medium",
        mitigation: "Include explicit contraindication or empiric dose reduction in prescribing information."
      },
      {
        risk: "Blunted efficacy or supratherapeutic exposure in genetic poor/intermediate metabolizers",
        impact: "High",
        likelihood: "Medium",
        mitigation: "Recommend prospective pharmacogenomic testing with validated dosing algorithm."
      },
      {
        risk: "Transient transaminase elevations requiring surveillance",
        impact: "Medium",
        likelihood: "Low",
        mitigation: "Routine baseline and periodic hepatic function panel monitoring."
      }
    ],
    development_considerations: [
      "Prioritize Phase 1 single- and multiple-ascending dose studies to confirm predicted oral bioavailability and half-life.",
      "Design clinical trial inclusion criteria with prospective pharmacogenomic stratification."
    ],
    next_steps: [
      {
        activity: "Finalize GLP 28-day repeated-dose toxicology studies in two species",
        action: "Finalize GLP 28-day repeated-dose toxicology studies in two species",
        timing: "Q1 2027",
        priority: "High",
        owner: "Director of Preclinical Safety"
      },
      {
        activity: "Execute clinical drug-drug interaction study with index inhibitor",
        action: "Execute clinical drug-drug interaction study with index inhibitor",
        timing: "Phase 1b",
        priority: "High",
        owner: "Clinical Pharmacology Lead"
      },
      {
        activity: "Implement electronic health record clinical decision support rules for dosing guidance",
        action: "Implement electronic health record clinical decision support rules for dosing guidance",
        timing: "Phase 2 / Phase 3",
        priority: "High",
        owner: "Medical Informatics Director"
      }
    ]
  };
}

export async function analyzeModule(moduleId, inputData = {}, dossierContext = {}) {
  await new Promise((resolve) => setTimeout(resolve, 850));

  let generatedData = null;

  if (moduleId === "target") {
    generatedData = buildDynamicTargetLandscape(inputData.disease, inputData.target, inputData.focus, dossierContext);
  } else if (moduleId === "ddi") {
    generatedData = buildDynamicDdi(inputData.subject, inputData.comeds, inputData.question, dossierContext);
  } else if (moduleId === "dgi") {
    generatedData = buildDynamicDgi(inputData.drug, inputData.genes, inputData.population, dossierContext);
  } else if (moduleId === "pkpd") {
    generatedData = buildDynamicPkPd(inputData.compound, inputData.regimen, inputData.question, dossierContext);
  } else if (moduleId === "safety") {
    generatedData = buildDynamicSafety(inputData.compound, inputData.concern, dossierContext);
  } else if (moduleId === "report") {
    generatedData = buildDynamicReport(dossierContext, inputData.inputs || {});
  } else {
    throw new Error(`Unsupported translational research module: ${moduleId}`);
  }

  return {
    data: generatedData,
    at: new Date().toISOString()
  };
}
