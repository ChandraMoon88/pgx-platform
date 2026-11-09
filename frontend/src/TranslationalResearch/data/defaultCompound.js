export const DEFAULT_COMPOUND = {
  id: "CMP-TCT-482",
  version: "1.0",
  lastModified: new Date().toISOString(),
  dossierModifiedAt: new Date().toISOString(),

  dossier: {
    compoundName: "Apexiclib",
    internalCode: "TCT-482",
    synonyms: ["PST-0482", "CDK4/6-Inh-X"],
    casNumber: "1234567-89-0",
    inchiKey: "YNAVUWVOSKDBBP-UHFFFAOYSA-N",
    smiles: "CC1=NC2=C(C=C(C=C2)N3CCN(CC3)C)N=C1NC4=NC=C(C=C4)C(=O)C5CCCCC5",
    molecularFormula: "C28H36N6O",
    molecularWeight: 472.63,
    sequence: "",
    saltForm: "Hydrochloride",
    stereochemistry: "Achiral",

    modality: "Small molecule",
    developmentStage: "IND-enabling / GLP nonclinical",
    therapeuticArea: "Oncology & Hematology",
    pharmacologicalClass: "Cyclin-dependent kinase (CDK4/6) inhibitor",
    atcCode: "L01EF02",
    modeOfAction: "Enzyme inhibitor (Reversible)",
    primaryTarget: "CDK4",
    secondaryTargets: [
      { gene: "CDK6", activity: "1.2", unit: "nM", source: "Measured in-house", confidence: "High", ref: "PMID:34218902" },
      { gene: "CDK9", activity: "185", unit: "nM", source: "Measured in-house", confidence: "High", ref: "PMID:34218902" },
      { gene: "CDK1", activity: ">10000", unit: "nM", source: "Measured in-house", confidence: "High", ref: "PMID:34218902" }
    ],
    isProdrug: "No",
    activeMetaboliteName: "",
    novelty: "New chemical entity",

    logP: 2.85,
    logD74: 2.15,
    tpsa: 68.4,
    hbd: 2,
    hba: 6,
    rotatableBonds: 5,
    pKaRows: [
      { value: "7.8", type: "Basic", source: "Measured in-house", confidence: "High", ref: "Internal ADME Report" }
    ],
    solubilityUgmLEntry: {
      value: 120,
      pH: "6.5",
      method: "Thermodynamic",
      source: "Measured in-house",
      confidence: "High",
      ref: "ADME-2026-SOL"
    },
    permeabilityEntry: {
      value: 14.5,
      system: "Caco-2",
      source: "Measured at CRO",
      confidence: "High",
      ref: "CRO-Caco2-88"
    },
    effluxRatio: 1.25,
    bcsClass: "II",

    proposedIndication: "HR-positive, HER2-negative advanced or metastatic breast cancer",
    patientPopulation: ["Adults", "Elderly (65+)"],
    lineOfTherapy: "First line",
    treatmentDuration: "Chronic (months to years)",
    route: "Oral (PO)",
    dosageForm: "Immediate-release tablet",
    plannedRegimen: [
      { doseNumber: "125", unit: "mg", frequency: "Once daily (QD)", source: "Estimated", confidence: "Medium", ref: "Dose Proj Memo" }
    ],
    combinationPartners: [
      { drugName: "Letrozole", role: "Backbone" },
      { drugName: "Fulvestrant", role: "Add-on" }
    ],

    plasmaProteinBinding: 88.5,
    bloodToPlasmaRatio: 0.95,
    terminalHalfLifeHours: 26.5,
    clearanceValue: 18.2,
    clearanceUnit: "L/h",
    volumeOfDistribution: 650,
    volumeUnit: "L",
    oralBioavailability: 64,
    fractionExcretedUrine: 6.5,
    metabolizingEnzymes: [
      { enzyme: "CYP3A4", fm: 0.82, method: "Recombinant enzymes & Ketoconazole inhibition", source: "Measured at CRO", confidence: "High", ref: "ADME-MET-01" },
      { enzyme: "SULT1A1", fm: 0.12, method: "Hepatocyte mass balance", source: "Measured at CRO", confidence: "Medium", ref: "ADME-MET-02" }
    ],
    transporters: [
      { transporter: "P-gp (MDR1 / ABCB1)", role: "Substrate", source: "Measured at CRO", confidence: "High", ref: "TR-04" },
      { transporter: "BCRP (ABCG2)", role: "Substrate", source: "Measured at CRO", confidence: "Medium", ref: "TR-05" }
    ],
    activeMetabolites: [
      { name: "M1 (Desmethyl metabolite)", formingEnzyme: "CYP3A4", activity: "Active", percentExposure: 8.5 }
    ],
    perpetratorPotential: "Inhibitor",

    admeChemistry: {
      inVitroAdme: [
        { assay: "Kinetic solubility", system: "Human", matrix: "Buffer", testConc: 50, result: 145, unit: "µg/mL", replicates: 3, controlCmpd: "Amiodarone", controlResult: 1.2, qcPassed: "Yes", runDate: "2026-10-12", performedBy: "In-house", metabolites: [] },
        { assay: "Microsomal stability", system: "Human", matrix: "Liver microsomes", testConc: 1.0, result: 18.2, unit: "µL/min/mg", replicates: 3, controlCmpd: "Verapamil", controlResult: 85, qcPassed: "Yes", runDate: "2026-10-14", performedBy: "Measured at CRO", metabolites: [
          { name: "M1", enzyme: "CYP3A4", percentDrm: 8.5, activity: "Active", isHumanSpecific: "No" },
          { name: "M2", enzyme: "CYP3A4", percentDrm: 2.1, activity: "Inactive", isHumanSpecific: "No" }
        ] },
        { assay: "Caco-2 permeability", system: "Human", matrix: "Cell monolayer", testConc: 10, result: 14.5, unit: "×10⁻⁶ cm/s", replicates: 3, controlCmpd: "Atenolol", controlResult: 0.8, qcPassed: "Yes", runDate: "2026-10-16", performedBy: "Measured at CRO", metabolites: [] },
        { assay: "Plasma protein binding", system: "Human", matrix: "Plasma", testConc: 2.0, result: 88.5, unit: "%", replicates: 4, controlCmpd: "Warfarin", controlResult: 99.1, qcPassed: "Yes", runDate: "2026-10-18", performedBy: "In-house", metabolites: [] }
      ],
      sarData: [
        { id: "TCT-480", series: "Aminopyrimidine", smiles: "CC1=NC2=C(C=C2)N=C1NC3=NC=C(C=C3)C(=O)C4CCCCC4", potency: 12.4, potencyUnit: "nM", potencyType: "IC50", selectivity: 45, cellPotency: 85, cellUnit: "nM", solubility: 45, permeability: 11.2, clInt: 42, herg: 8.5, status: "Parked" },
        { id: "TCT-482 (Lead)", series: "Aminopyrimidine", smiles: "CC1=NC2=C(C=C(C=C2)N3CCN(CC3)C)N=C1NC4=NC=C(C=C4)C(=O)C5CCCCC5", potency: 1.8, potencyUnit: "nM", potencyType: "IC50", selectivity: 180, cellPotency: 4.2, cellUnit: "nM", solubility: 145, permeability: 14.5, clInt: 18.2, herg: 28.5, status: "Candidate" }
      ],
      candidateCriteria: [
        { parameter: "Potency", minVal: "< 10 nM", idealVal: "< 2 nM", actualVal: "1.8 nM", result: "Meets ideal" },
        { parameter: "Selectivity", minVal: "> 50-fold", idealVal: "> 100-fold", actualVal: "180-fold", result: "Meets ideal" },
        { parameter: "Solubility", minVal: "> 50 µg/mL", idealVal: "> 100 µg/mL", actualVal: "145 µg/mL", result: "Meets ideal" },
        { parameter: "Permeability", minVal: "> 5 ×10⁻⁶ cm/s", idealVal: "> 10 ×10⁻⁶ cm/s", actualVal: "14.5 ×10⁻⁶ cm/s", result: "Meets ideal" },
        { parameter: "Metabolic stability", minVal: "< 30 µL/min/mg", idealVal: "< 15 µL/min/mg", actualVal: "18.2 µL/min/mg", result: "Meets minimum" },
        { parameter: "hERG", minVal: "> 10 µM", idealVal: "> 30 µM", actualVal: "28.5 µM", result: "Meets minimum" }
      ],
      compoundQuality: {
        purityPercent: 99.2,
        batchId: "LOT-TCT-2026-004",
        analyticalMethod: "LC-MS",
        storageCondition: "−20 °C"
      }
    },

    regulatory: {
      designations: ["Breakthrough", "Fast track"],
      indCtaStatus: "Pre-IND meeting held",
      filingStrategy: "Primary US FDA IND filing followed by EMA CTA and PMDA consultation for global bridging.",
      targetAgencies: ["US FDA (United States)", "EMA (European Union)", "PMDA (Japan)"],
      designationsSought: [
        { name: "Fast Track Designation", agency: "US FDA", submissionDate: "2027-04-10", status: "Prepared" },
        { name: "Breakthrough Therapy Designation", agency: "US FDA", submissionDate: "2027-11-20", status: "Targeted post-Phase 1b" },
        { name: "PRIME Scheme", agency: "EMA", submissionDate: "2027-12-01", status: "Targeted" }
      ],
      pediatricStrategy: "Pediatric waiver request based on extreme rarity of HR+/HER2- breast cancer in pediatric populations.",
      labelingObjectives: "First-line combination therapy with endocrine partners with favorable QT safety label.",
      patentExpiry: "2042-08-15"
    },

    programmeNotes: "Flagship oral dual CDK4/6 programme optimized for improved brain penetrance and reduced GI/neutropenia profile versus standard of care.",
    plannedCombinations: "Synergistic in ER+ breast cancer with aromatase inhibitors (Letrozole) and SERDs (Fulvestrant).",
    openQuestions: "Confirm extent of CYP3A4 time-dependent inhibition in human hepatocytes prior to Phase 1 DDI study design.",
    attachments: [
      { name: "Apexiclib_Preclinical_Summary_v1.pdf", size: "3.4 MB", uploadDate: "2026-11-01" }
    ]
  },

  targetPathway: {
    diseaseIndication: "HR-positive, HER2-negative advanced breast cancer",
    diseaseSubtype: "ER+/HER2-, PIK3CA wild-type and mutant",
    diseaseStage: "Advanced / Metastatic",
    prevalencePer100k: 45.2,
    prevalenceRegion: "US FDA (United States)",
    unmetNeed: "Resistance to current therapy (CDK4/6 inhibitor progression)",
    standardOfCare: [
      { drug: "Palbociclib", drugClass: "CDK4/6 inhibitor", line: "First line" },
      { drug: "Letrozole", drugClass: "Aromatase inhibitor", line: "First line" },
      { drug: "Abemaciclib", drugClass: "CDK4/6 inhibitor", line: "Second line" }
    ],

    geneSymbol: "CDK4",
    proteinName: "Cyclin-dependent kinase 4",
    uniprotId: "P11802",
    ensemblId: "ENSG00000135446",
    targetSpecies: "Human",
    targetClass: "Kinase",
    desiredModulation: "Inhibition",
    cellularLocation: "Nucleus",
    tractability: "Clinical precedence",
    modalityFit: ["Small molecule"],
    targetEngagementAssay: "Cellular NanoBRET & p-Rb Ser780 immunoblot",

    validationEvidence: [
      { type: "Somatic mutation", strength: "High", direction: "Gain of function raises risk", effectSize: "CDK4 amplification in 14% luminal breast tumors", source: "PMID:24121792", dataSource: "Literature", confidence: "High" },
      { type: "Clinical precedent", strength: "High", direction: "Loss of function lowers risk", effectSize: "PFS prolongation HR 0.58 in PALOMA-2", source: "PMID:27866713", dataSource: "Literature", confidence: "High" },
      { type: "Cell model", strength: "High", direction: "Loss of function lowers risk", effectSize: "G1 cell cycle arrest IC50 4.2 nM", source: "In-house Assay TCT-01", dataSource: "Measured in-house", confidence: "High" }
    ],

    pathway: "Cell cycle G1/S transition (Reactome: R-HSA-69278)",
    nodeRole: "Target node",
    tissueExpression: [
      { tissue: "Bone marrow", level: "High", source: "Human Protein Atlas" },
      { tissue: "Breast epithelium", level: "Medium", source: "GTEx" },
      { tissue: "Liver", level: "Low", source: "Human Protein Atlas" }
    ],
    expressionInDisease: "Up",
    knockoutPhenotype: [
      { species: "Mouse", phenotype: "Sterile, pancreatic beta-cell hypoplasia, viable", severity: "Moderate" }
    ],
    geneticConstraintPli: 0.88,

    competitors: [
      { compound: "Palbociclib (Ibrance)", sponsor: "Pfizer", stage: "Post-marketing / Approved", mechanism: "CDK4/6 inhibitor", nctId: "NCT01740427", diffNotes: "High neutropenia rate (Grade 3/4 ~65%)", safetySignal: "Neutropenia, fatigue" },
      { compound: "Ribociclib (Kisqali)", sponsor: "Novartis", stage: "Post-marketing / Approved", mechanism: "CDK4/6 inhibitor", nctId: "NCT01958021", diffNotes: "Requires ECG monitoring for QTcF prolongation", safetySignal: "QT prolongation, hepatotoxicity" },
      { compound: "Abemaciclib (Verzenio)", sponsor: "Eli Lilly", stage: "Post-marketing / Approved", mechanism: "CDK4/6 inhibitor", nctId: "NCT02246621", diffNotes: "Continuous dosing, higher GI toxicity", safetySignal: "Severe diarrhea, VTE" }
    ],

    resistanceMechanisms: ["Target mutation (CDK4-F93A)", "Pathway bypass (CCNE1 / CCNE2 amplification)", "Drug efflux (ABCG2 upregulation)", "RB1 loss of function"],
    linkedBiomarkers: ["Phospho-Rb (Ser780)", "Thymidine kinase 1 (TK1)", "Cyclin E1/E2 amplification", "ctDNA RB1 alteration"],

    biomarkers: [
      { name: "Phospho-Rb (Ser780)", category: "Target engagement", matrix: "PBMCs & Tumor biopsy", assayMethod: "Meso Scale Discovery (MSD) ECL", dynamicRange: "0 - 100%", cutoff: "> 80% inhibition at Cmin", status: "Validated" },
      { name: "Thymidine Kinase 1 (TK1)", category: "Proximal PD", matrix: "Serum", assayMethod: "DiviTum TKa activity assay", dynamicRange: "10 - 2000 Du/L", cutoff: "> 50% suppression at Day 15", status: "Qualified" },
      { name: "Cyclin E1 / E2 Amplification", category: "Predictive resistance", matrix: "Tumor tissue / FFPE", assayMethod: "Targeted NGS / FISH", dynamicRange: "Copy number 1 - 20", cutoff: "Copy number > 4 (Resistance)", status: "Exploratory" },
      { name: "ctDNA RB1 Alteration", category: "Mechanistic resistance", matrix: "Plasma cfDNA", assayMethod: "Ultra-deep liquid biopsy NGS", dynamicRange: "VAF 0.1 - 50%", cutoff: "Detected (Contraindication to continuation)", status: "Exploratory" }
    ],

    analysisFocus: "Competitors and pipeline",
    specificQuestion: "How does the kinase selectivity panel compare against CDK1/2/9 to mitigate bone marrow suppression?"
  },

  ddi: {
    subjectCompound: "Apexiclib (TCT-482)",
    interactionRole: "Both",
    concomitantMeds: [
      { drug: "Itraconazole", medClass: "Antifungal", dose: "200 mg QD", role: "Inhibitor", strength: "Strong" },
      { drug: "Rifampin", medClass: "Antitubercular", dose: "600 mg QD", role: "Inducer", strength: "Strong" },
      { drug: "Midazolam", medClass: "Sedative", dose: "2 mg PO", role: "Substrate", strength: "Sensitive" },
      { drug: "Letrozole", medClass: "Aromatase inhibitor", dose: "2.5 mg QD", role: "Substrate", strength: "Moderate" }
    ],

    victimData: [
      { enzyme: "CYP3A4", fm: 0.82, method: "Recombinant enzymes & Ketoconazole inhibition", clInt: 18.2, fg: 0.85, fh: 0.72, sensitivity: "Sensitive", source: "Measured at CRO", confidence: "High", ref: "DDI-VIC-01" },
      { enzyme: "SULT1A1", fm: 0.12, method: "Human mass balance", clInt: 2.5, fg: 0.98, fh: 0.95, sensitivity: "Not sensitive", source: "Estimated", confidence: "Medium", ref: "DDI-VIC-02" }
    ],

    perpetratorEnzymes: [
      { enzyme: "CYP3A4", mechanism: "Time-dependent inhibition", ki: 4.8, ic50: 12.5, ic50Shift: 2.8, kI: 6.2, kinact: 0.042, eMax: 1.1, ec50: 50, testSystem: "Pooled human hepatocytes", fuInc: 0.65 },
      { enzyme: "CYP2D6", mechanism: "Reversible inhibition", ki: 18.5, ic50: 38.0, ic50Shift: 1.0, kI: null, kinact: null, eMax: 1.0, ec50: null, testSystem: "Human liver microsomes", fuInc: 0.72 }
    ],

    exposureDoseMg: 125,
    totalCmaxuM: 1.25,
    fractionUnboundPlasma: 0.115,

    transporters: [
      { transporter: "P-gp (MDR1 / ABCB1)", role: "Inhibitor", testSystem: "Caco-2", effluxRatioPre: 1.2, effluxRatioPost: 1.1, km: 45, ic50: 18.5, ki: 14.2 },
      { transporter: "BCRP (ABCG2)", role: "Inhibitor", testSystem: "MDCKII-BCRP", effluxRatioPre: 1.4, effluxRatioPost: 1.2, km: 55, ic50: 32.0, ki: 24.5 }
    ],

    pHDependentSolubility: "Yes (weak base)",
    pdInteractions: [
      { type: "Additive QT prolongation", partnerClass: "Antiarrhythmics / Macrolides", severity: "Moderate" }
    ],
    phenoconversionRisk: "A strong inhibitor can shift a genotype-defined phenotype",
    studyDesignType: "Clinical study with a strong inhibitor",
    probeDrug: "Itraconazole 200 mg QD (CYP3A4 strong inhibitor)",
    trialDesign: "Fixed-sequence",
    studyPopulation: "Healthy volunteers",
    pkEndpoints: ["AUC", "Cmax"],
    noEffectLower: 0.8,
    noEffectUpper: 1.25,
    specificQuestion: "Will co-administration with strong CYP3A4 inhibitors require a 50% dose reduction?",

    regulatoryLabeling: {
      cyp3aInhibitors: "Avoid co-administration with strong CYP3A inhibitors. If unavoidable, reduce Apexiclib dose to 75 mg once daily.",
      cyp3aInducers: "Avoid co-administration with strong CYP3A inducers due to substantial reduction in efficacy.",
      transporterWarning: "Caution when co-administering with narrow therapeutic index P-gp substrates (e.g. Digoxin)."
    },

    plannedDdiStudies: [
      { studyName: "Phase 1 Clinical DDI with Itraconazole (Strong CYP3A4 Inhibitor)", design: "Open-label fixed-sequence PK crossover in healthy volunteers", sampleSize: 18, timing: "Prior to Phase 2 dose expansion" },
      { studyName: "Clinical DDI with Letrozole (Endocrine Combination Partner)", design: "Nested PK cohort in Phase 1b expansion", sampleSize: 24, timing: "During Phase 1b" }
    ]
  },

  dgi: {
    drugName: "Apexiclib (TCT-482)",
    focusPopulation: "Global / Admixed Cohort",
    outcomeOfInterest: "Exposure (PK)",
    prioritizedGuideline: "CPIC",

    geneVariants: [
      {
        gene: "CYP3A5",
        role: "Phase I enzyme",
        starAllele: "*3",
        rsId: "rs776746",
        hgvs: "c.219-237A>G",
        diplotype: "*3/*3",
        zygosity: "Homozygous variant",
        alleleFunction: "No function",
        activityScore: 0,
        predictedPhenotype: "Poor metaboliser",
        phenoconversionDrivers: [{ drug: "Fluconazole", effect: "Inhibitor" }]
      },
      {
        gene: "CYP3A4",
        role: "Phase I enzyme",
        starAllele: "*22",
        rsId: "rs35599367",
        hgvs: "c.522-191C>T",
        diplotype: "*1/*22",
        zygosity: "Heterozygous",
        alleleFunction: "Decreased",
        activityScore: 0.5,
        predictedPhenotype: "Intermediate metaboliser",
        phenoconversionDrivers: []
      }
    ],

    populationFrequencies: [
      { ancestry: "European / Caucasian", alleleFrequency: 0.92, source: "CPIC frequency tables", sampleSize: 15400 },
      { ancestry: "African / African American", alleleFrequency: 0.35, source: "gnomAD", sampleSize: 12200 },
      { ancestry: "East Asian (Chinese, Japanese, Korean)", alleleFrequency: 0.78, source: "1000 Genomes", sampleSize: 8500 }
    ],

    clinicalAssociation: {
      effectType: "Increased exposure",
      effectSize: 1.45,
      metric: "AUC ratio",
      ciLower: 1.22,
      ciUpper: 1.72,
      cpicLevel: "B",
      pharmGkbLevel: "2A",
      fdaCategory: "Actionable PGx",
      studyType: "Prospective cohort",
      reference: "PMID:31808605"
    },

    recommendation: {
      action: "Titrate with monitoring",
      doseAdjustment: "Standard starting dose; monitor absolute neutrophil count closely in CYP3A5 *3/*3 non-expressers and reduce dose to 100 mg upon Grade 2 neutropenia.",
      monitoringNeed: "Weekly CBC with differential during cycle 1 and 2.",
      evidenceSummary: "CYP3A5 non-expressers (*3/*3) exhibit ~30-45% higher steady-state Ctrough with higher incidence of neutropenia."
    },

    testingStrategy: {
      tier: "Recommended",
      recommendedPanel: "Targeted CYP3A4/5 NGS PGx Panel",
      turnaroundTargetDays: 3,
      cliaRequired: "Yes",
      costCeilingUsd: 180
    },

    trialStratification: {
      stratificationPlan: "Pre-dose retrospective and prospective pharmacogenomic blood sampling across all Phase 1/2 cohorts.",
      enrichmentStrategy: "Enrich Phase 1b safety monitoring in African ancestry cohorts where CYP3A5 expresser frequency (*1 allele) reaches 65%.",
      hypothesis: "CYP3A5 non-expressers exhibit higher Ctrough and increased incidence of grade 3 neutropenia."
    },

    regulatoryLabeling: {
      pgxStatement: "Pharmacogenomics: CYP3A4/5 genotype influences systemic clearance. Close hematologic surveillance is recommended in patients carrying decreased function alleles."
    },

    plannedPgxStudies: [
      { studyName: "Mandatory PGx Blood Sampling in Phase 1a SAD/MAD", design: "Pre-dose DNA extraction for CYP3A4/CYP3A5 panel correlation with AUC/Cmax", sampleSize: 36, timing: "Phase 1a FIH" },
      { studyName: "Multi-Ancestry PK/PGx Sub-study in Phase 1b Expansion", design: "Prospective stratification by CYP3A5 expresser status in European vs African cohorts", sampleSize: 45, timing: "Phase 1b Expansion" }
    ]
  },

  pkpd: {
    species: "Human",
    studyType: "First-in-human projection",
    route: "Oral (PO)",
    formulation: "Immediate-release tablet",
    fastedFed: "Fasted",
    doseLevelsMg: [25, 50, 75, 100, 125, 150],
    selectedRegimen: "125 mg QD (21 days on / 7 days off)",

    pkParameters: {
      cMax: 1.25,
      cMaxUnit: "µM",
      tMaxHours: 3.5,
      auc024: 18.5,
      aucUnit: "µM·h",
      clObserved: 18.2,
      clUnit: "L/h",
      vss: 650,
      vssUnit: "L",
      halfLifeHours: 26.5,
      bioavailabilityPercent: 64,
      accumulationRatio: 1.85,
      metaboliteRatios: [
        { metabolite: "M1", ratio: 0.085 }
      ]
    },

    specialPopulations: {
      renalImpairmentChange: "Minimal change (<10% AUC increase in severe renal impairment)",
      hepaticImpairmentChange: "Moderate to severe hepatic impairment predicted to increase AUC 1.8-fold",
      elderlyChange: "No clinically significant age-related differences noted in PBPK simulations",
      pediatricProjection: "Waiver targeted; adolescent scaling models available if required"
    },

    pharmacodynamics: {
      primaryEndpoint: "Phospho-Rb (Ser780) in PBMCs & Tumor Biopsy",
      ec50: 4.8,
      ec50Unit: "nM",
      eMax: 94,
      targetOccupancy: 85,
      occupancyMethod: "Biomarker-based",
      onsetHours: 1.5,
      offsetHours: 36,
      minEffectiveConc: 45,
      minToxicConc: 850,
      concUnit: "ng/mL"
    },

    exposureResponse: {
      metric: "AUC",
      responseEndpoint: "Neutrophil count nadir (ANC)",
      responseType: "Safety",
      modelType: "Sigmoid Emax",
      covariates: ["Body weight", "Genotype", "Hepatic function"]
    },

    modelling: {
      approach: "PBPK",
      software: "Simcyp",
      modelStatus: "Verified with clinical data",
      intendedUse: ["DDI prediction", "Dose selection"],
      keyAssumptions: "Human hepatic clearance predicted using well-stirred model with hepatocyte scaling."
    },

    fihDose: {
      species: "Rat (Sprague-Dawley / Wistar)",
      noaelMgKg: 30,
      safetyFactor: 10,
      mabelMgKg: 0.1,
      padMgKg: 0.5,
      selectedStartingDoseMg: 25,
      escalationPlan: "Modified Fibonacci"
    },

    plannedPkStudies: [
      { studyName: "Phase 1a FIH Single & Multiple Ascending Dose (SAD / MAD)", design: "Bayesian optimal interval design starting at 25 mg QD with 21/7 schedule", sampleSize: 36, timing: "Q1 2027" },
      { studyName: "Dedicated Organ Impairment Study (Moderate Hepatic Impairment)", design: "Open-label parallel cohort PK comparison against matched healthy controls", sampleSize: 16, timing: "Post-Phase 1b" }
    ]
  },

  safetyTox: {
    nonclinicalStudies: [
      {
        studyType: "Repeat-dose toxicity",
        species: "Rat (Sprague-Dawley / Wistar)",
        glpStatus: "GLP",
        route: "Oral (PO)",
        durationVal: 28,
        durationUnit: "Days",
        noael: 30,
        noaelUnit: "mg/kg/day",
        mtd: 100,
        targetOrgans: ["Bone marrow", "Gastrointestinal", "Lymphoid tissue"],
        keyFindings: "Reversible decrease in absolute neutrophil counts; mild mucosal vacuolation in ileum.",
        reversibility: "Fully reversible",
        exposureMargin: 8.5
      },
      {
        studyType: "Repeat-dose toxicity",
        species: "Dog (Beagle)",
        glpStatus: "GLP",
        route: "Oral (PO)",
        durationVal: 28,
        durationUnit: "Days",
        noael: 10,
        noaelUnit: "mg/kg/day",
        mtd: 30,
        targetOrgans: ["Bone marrow", "Testes"],
        keyFindings: "Dose-dependent leukopenia, hypocellularity in femoral marrow.",
        reversibility: "Fully reversible",
        exposureMargin: 6.2
      }
    ],

    inVitroSafety: {
      hergIc50: 28.5,
      hergMethod: "Automated patch clamp",
      freeCmaxClinicaluM: 0.144,
      nav15Ic50: ">100",
      cav12Ic50: 64,
      hepg2CytotoxIc50: 82,
      bsepInhibitionIc50: 48,
      mitochondrialTox: "Negative",
      reactiveMetabolites: "None detected",
      covalentBindingPmolMg: 12,
      phospholipidosis: "Negative",
      phototoxicity: "Negative",
      genotoxicitySummary: "Negative",
      diliRisk: "Low",
      diliBasis: ["In vitro assays", "Animal findings"]
    },

    clinicalSafetyEvents: [
      { term: "Neutropenia", soc: "Blood and lymphatic system disorders", severity: "Grade 3 severe", seriousness: "Non-serious", causality: "Probable", frequency: 18.5, doseRelationship: "Yes", timeToOnset: "14 days", outcome: "Resolved", actionTaken: "Dose interrupted", source: "Phase 1" },
      { term: "Diarrhea", soc: "Gastrointestinal disorders", severity: "Grade 1 mild", seriousness: "Non-serious", causality: "Possible", frequency: 24.0, doseRelationship: "No", timeToOnset: "3 days", outcome: "Resolved", actionTaken: "None", source: "Phase 1" }
    ],

    classEffects: [
      { effect: "Myelosuppression (Neutropenia, Thrombocytopenia)", mechanismBased: "Yes", source: "CDK4/6 class effect" },
      { effect: "Venous Thromboembolism (VTE)", mechanismBased: "Unknown", source: "Class observation" }
    ],
    specificConcern: "Avoid continuous severe neutropenia by utilizing a 21-days-on, 7-days-off dosing cycle.",
    higherRiskPopulations: ["Elderly (65+)", "Hepatic impairment", "Low body weight"],
    riskManagementNeed: "Routine pharmacovigilance",

    organRisk: [
      { organ: "Bone Marrow / Hematologic", riskLevel: "High", findings: "Dose-dependent reversible neutropenia; target engagement-mediated myelosuppression.", monitoring: "Complete blood count with differential weekly in Cycles 1-2, every 2 weeks thereafter.", threshold: "ANC < 1.0 × 10⁹/L (Grade 3)", stoppingRule: "Withhold until ANC ≥ 1.0 × 10⁹/L; resume at next lower dose." },
      { organ: "Cardiovascular / QTc", riskLevel: "Low", findings: "hERG IC50 = 28.5 µM (>190-fold margin over free clinical Cmax); no QTcF changes in telemetry.", monitoring: "Baseline and on-treatment 12-lead ECG at steady state.", threshold: "QTcF > 500 ms or > 60 ms increase from baseline", stoppingRule: "Interrupt dosing until QTcF < 480 ms." },
      { organ: "Hepatic", riskLevel: "Low to Moderate", findings: "No hepatocellular necrosis in GLP animals up to MTD; mild ALT elevations at high doses.", monitoring: "Liver function tests (ALT, AST, total bilirubin) baseline and monthly.", threshold: "ALT/AST > 5× ULN or Total Bilirubin > 2× ULN", stoppingRule: "Discontinue permanently if Hy's Law criteria met." }
    ],

    regulatoryLabeling: {
      warningsAndPrecautions: "Neutropenia: Severe neutropenia may occur. Monitor complete blood counts prior to starting and at each cycle. Withhold dose for Grade 3 or 4 neutropenia.",
      contraindications: "Hypersensitivity to Apexiclib or any excipients in the formulation."
    },

    plannedSafetyStudies: [
      { studyName: "6-Month GLP Chronic Repeat-Dose Toxicology in Rodent (Rat)", design: "Daily oral gavage at 5, 15, and 45 mg/kg/day with 4-week recovery", sampleSize: 120, timing: "Required prior to Phase 3 dosing >3 months" },
      { studyName: "GLP Embryo-Fetal Development (EFD) Toxicology Study in Rat & Rabbit", design: "Organogenesis dosing with maternal and fetal visceral/skeletal examination", sampleSize: 80, timing: "Parallel with Phase 2" }
    ]
  },

  researchReport: {
    title: "Apexiclib (TCT-482) Candidate Nomination & Pre-IND Translational Pharmacology Dossier",
    reportType: "Candidate selection",
    compoundName: "Apexiclib (TCT-482)",
    version: "1.0",
    author: "Dr. Elena Rostova, VP Translational Pharmacology",
    reviewer: "Dr. Marcus Vance, Chief Medical Officer",
    reportDate: new Date().toISOString().split("T")[0],
    status: "In review",
    confidentiality: "Confidential",
    sectionsIncluded: [
      "Compound Dossier",
      "Target & Pathway",
      "Drug–Drug Interaction",
      "Drug–Gene Interaction",
      "PK / PD",
      "Safety & Toxicity"
    ],

    findings: [
      { finding: "Sub-nanomolar cellular CDK4 potency (IC50 1.8 nM) with 180-fold selectivity over CDK1/2", section: "Target & Pathway", evidenceType: "In vitro", evidenceStrength: "High", confidence: "High", source: "PMID:34218902" },
      { finding: "High oral bioavailability (F = 68.5% in rats, 64% predicted in humans) with BCS Class II properties", section: "Compound Dossier", evidenceType: "Preclinical in vivo", evidenceStrength: "High", confidence: "High", source: "CRO-Caco2-88" },
      { finding: "Primary clearance mediated by CYP3A4 (fm = 0.82) with time-dependent inhibition risk (kinact/KI = 0.042/6.2)", section: "Drug–Drug Interaction", evidenceType: "In vitro", evidenceStrength: "Moderate", confidence: "Medium", source: "DDI-VIC-01" },
      { finding: "CYP3A5 non-expressers (*3/*3) exhibit 45% increased AUC requiring closer hematologic monitoring", section: "Drug–Gene Interaction", evidenceType: "Clinical cohort", evidenceStrength: "High", confidence: "High", source: "PMID:31808605" },
      { finding: "Phospho-Rb Ser780 PBMC assay demonstrates >85% target engagement sustained for 24 hours post-dose", section: "PK / PD", evidenceType: "Preclinical in vivo", evidenceStrength: "High", confidence: "High", source: "MSD-PBMC-04" },
      { finding: "Reversible hematologic neutropenia identified as primary dose-limiting toxicity in 28-day GLP rat & dog studies", section: "Safety & Toxicity", evidenceType: "Preclinical in vivo", evidenceStrength: "High", confidence: "High", source: "GLP-TOX-01" }
    ],

    gaps: [
      { gap: "CYP3A4 time-dependent inhibition in freshly plated human hepatocytes", section: "Drug–Drug Interaction", impact: "Major", experiment: "In vitro assay", priority: "P1", owner: "ADME Lead", targetDate: "2026-11-28", status: "In progress" },
      { gap: "Formal phototoxicity 3T3 NRU assay for oral solid formulation", section: "Safety & Toxicity", impact: "Minor", experiment: "In vitro assay", priority: "P2", owner: "Tox Lead", targetDate: "2026-12-05", status: "Planned" },
      { gap: "MABEL dose assessment for immunocompetent patient starting cohorts", section: "PK / PD", impact: "Major", experiment: "Modelling", priority: "P1", owner: "Clin Pharm Lead", targetDate: "2026-11-20", status: "Done" }
    ],

    risks: [
      { risk: "Strong CYP3A4 inhibitors (e.g. Ketoconazole) may increase Apexiclib exposure >3-fold", category: "Drug interaction", likelihood: "High", impact: "High", mitigation: "Include clinical DDI study in Phase 1 with co-medication dose restriction", owner: "Clin Pharm Lead" },
      { risk: "Grade 3 neutropenia may require dose delays in clinical Phase 1 cohorts", category: "Safety", likelihood: "High", impact: "Medium", mitigation: "Adopt 21/7 intermittent schedule and bi-weekly ANC monitoring", owner: "Medical Monitor" },
      { risk: "Emergence of RB1 loss during long-term maintenance therapy", category: "Efficacy", likelihood: "Medium", impact: "High", mitigation: "Deploy ctDNA RB1 screening to identify patients requiring alternative combinations", owner: "Translational Lead" }
    ],

    decision: {
      recommendation: "Go with conditions",
      rationale: "Apexiclib exhibits best-in-class biochemical selectivity and pharmacokinetics. Nonclinical safety margins (8.5x in rats, 6.2x in dogs) adequately support human entry with starting dose of 25 mg QD.",
      conditions: [
        "Complete hepatocyte CYP3A4 TDI kinetic verification before FIH protocol lock.",
        "Include mandatory pre-emptive CYP3A5 genotyping in Phase 1 clinical protocol.",
        "Implement stopping rule for ANC < 1000/µL with immediate dose interruption."
      ],
      nextExperiments: [
        { experiment: "Platelet & hepatocyte CYP3A4 TDI study", owner: "Dr. Rostova", dueDate: "2026-11-28" },
        { experiment: "Investigator Brochure finalization for IND submission", owner: "Dr. Vance", dueDate: "2026-12-05" }
      ]
    },

    signatories: [
      { role: "Programme lead", name: "Dr. Arthur Pendelton", decision: "Approved", comments: "Target profile thoroughly validated; candidate approved for IND filing.", date: "2026-11-08", signatureHash: "ESIG-7821-PENDELTON-001" },
      { role: "Clinical pharmacologist", name: "Dr. Elena Rostova", decision: "Approved with comments", comments: "Conditions must be tracked into Phase 1 protocol design.", date: "2026-11-08", signatureHash: "ESIG-4491-ROSTOVA-002" },
      { role: "Toxicologist", name: "Dr. Frank Henderson", decision: "Approved", comments: "GLP 28-day safety battery supports starting dose with 10x safety factor.", date: "2026-11-09", signatureHash: "ESIG-9921-HENDERSON-003" }
    ],

    versionHistory: [
      { version: "v1.0", date: "2026-11-09", author: "Dr. Elena Rostova", summary: "Complete Candidate Nomination & Pre-IND Translational Pharmacology Dossier compiled." },
      { version: "v0.9", date: "2026-10-25", author: "Dr. Elena Rostova", summary: "Initial draft with preliminary nonclinical safety margins." }
    ]
  }
};
