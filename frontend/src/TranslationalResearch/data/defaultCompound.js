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

    designations: ["Breakthrough", "Fast track"],
    indCtaStatus: "Pre-IND meeting held",
    targetRegions: ["US FDA (United States)", "EMA (European Union)", "PMDA (Japan)"],
    patentExpiry: "2042-08-15",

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

    resistanceMechanisms: ["Target mutation", "Pathway bypass", "Drug efflux"],
    linkedBiomarkers: ["Phospho-Rb (Ser780)", "Thymidine kinase 1 (TK1)", "Cyclin E1/E2 amplification"],
    analysisFocus: "Competitors and pipeline",
    specificQuestion: "How does the kinase selectivity panel compare against CDK1/2/9 to mitigate bone marrow suppression?"
  },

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
    specificQuestion: "Will co-administration with strong CYP3A4 inhibitors require a 50% dose reduction?"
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
      doseAdjustmentPercent: 25,
      alternativeDrug: "Consider standard dosing with frequent CBC monitoring",
      strength: "Moderate"
    },

    testing: {
      method: "Targeted PCR or TaqMan",
      regulatoryStatus: "Laboratory-developed test",
      turnaroundDays: 3,
      timing: "Pre-emptive"
    },

    trialDesign: {
      pgxSampling: "All participants (mandatory)",
      stratification: "Stratified randomisation",
      hypothesis: "CYP3A5 non-expressers (*3/*3) exhibit 30% higher Ctrough and increased incidence of grade 3 neutropenia.",
      minCarriersNeeded: 48
    }
  },

  pkpd: {
    studyContext: {
      studyType: "Single-dose PK",
      species: "Rat (Sprague-Dawley / Wistar)",
      matrix: "Plasma",
      subjectsPerGroup: 6,
      studyIdRef: "PK-RAT-SAD-2026-01"
    },

    doseRegimen: {
      dose: 10,
      unit: "mg/kg",
      route: "Oral (PO)",
      frequency: "Single dose",
      durationVal: 1,
      durationUnit: "Days",
      formulation: "Oral solution / suspension",
      fedState: "Fasted",
      doseLevelsTested: [
        { level: "3 mg/kg", n: 6 },
        { level: "10 mg/kg", n: 6 },
        { level: "30 mg/kg", n: 6 }
      ]
    },

    pkParameters: [
      {
        level: "10 mg/kg (PO)",
        cmax: 485,
        cmaxUnit: "ng/mL",
        tmax: 2.5,
        auc0t: 4620,
        aucUnit: "h·ng/mL",
        auc0Inf: 4850,
        halfLife: 8.4,
        clearance: 2.06,
        clearanceUnit: "L/h/kg",
        volume: 24.8,
        volumeUnit: "L/kg",
        bioavailability: 68.5,
        cvPercent: 22.4
      }
    ],

    specialPopulations: [
      { population: "Renal impairment", degree: "Moderate", studyNeed: "Modelling is enough", approach: "Population PK covariate analysis", rationale: "Only 6.5% excreted unchanged in urine." },
      { population: "Hepatic impairment", degree: "Child-Pugh B", studyNeed: "Dedicated study required", approach: "Dedicated clinical study", rationale: "Extensively cleared via hepatic CYP3A4." }
    ],

    pharmacodynamics: {
      biomarkerName: "Phospho-Rb (Ser780) in PBMCs",
      biomarkerRole: "Proximal PD",
      assay: "ELISA / Meso Scale Discovery (MSD)",
      baselineValue: "100%",
      emax: "92% inhibition",
      ec50: 18.5,
      ec50Unit: "ng/mL",
      hillCoefficient: 1.4,
      pdModel: "Indirect response",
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
    }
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

    organLevelRisk: [
      { organ: "Hematologic & Bone Marrow", risk: "High", basis: "Both", mitigation: "Intensive monitoring" },
      { organ: "Cardiovascular (QTcF)", risk: "Low", basis: "Preclinical", mitigation: "Routine monitoring" },
      { organ: "Hepatic & Hepatobiliary", risk: "Moderate", basis: "Preclinical", mitigation: "Routine monitoring" },
      { organ: "Gastrointestinal", risk: "Low", basis: "Both", mitigation: "None" }
    ],

    monitoringPlan: [
      { parameter: "Absolute neutrophil count (ANC)", schedule: "Every 2 weeks", actionThreshold: "ANC < 1000 / µL (Grade 3)", action: "Hold dose until recovery to Grade ≤ 2, then reduce one dose level" },
      { parameter: "Complete blood count (CBC)", schedule: "Baseline & monthly", actionThreshold: "Platelets < 50,000 / µL", action: "Hold dose" },
      { parameter: "ALT / AST / Bilirubin", schedule: "Monthly for 6 months", actionThreshold: "ALT > 3x ULN with Bilirubin > 2x ULN (Hy's Law)", action: "Stop drug" },
      { parameter: "QTcF on ECG", schedule: "Baseline & Day 14", actionThreshold: "QTcF > 500 ms or ΔQTcF > 60 ms", action: "Hold dose" }
    ]
  },

  biomarkers: [
    { name: "Phospho-Rb (Ser780)", category: "Proximal PD", matrix: "PBMCs / Skin punch biopsy", assayMethod: "Meso Scale Discovery (MSD)", dynamicRange: "0 - 100%", cutoff: ">75% suppression indicates target shutoff", status: "Validated" },
    { name: "Thymidine Kinase 1 (TK1) activity", category: "Distal PD / Efficacy", matrix: "Serum", assayMethod: "DiviTum TKa ELISA", dynamicRange: "20 - 5000 Du/L", cutoff: "Decline >50% at Day 14 predicts progression-free survival", status: "Exploratory" },
    { name: "RB1 mutation or loss", category: "Predictive (Resistance)", matrix: "ctDNA / Tumor biopsy", assayMethod: "Targeted NGS panel", dynamicRange: "VAF > 0.5%", cutoff: "Deleterious mutation indicates intrinsic resistance (Contraindication)", status: "Validated" }
  ],

  clinicalPlan: {
    programmeName: "Apexiclib Global Oncology Development",
    phases: [
      { phase: "Phase 1a FIH (SAD / MAD)", design: "3+3 dose escalation with Bayesian BOIN design", population: "Refractory solid tumors with CDK4/6 pathway alterations", sampleSize: 36, primaryEndpoint: "Safety, tolerability, MTD, Recommended Phase 2 Dose (RP2D)", milestone: "Q4 2026 - Q2 2027" },
      { phase: "Phase 1b Expansion Cohorts", design: "Multi-cohort expansion in HR+/HER2- breast cancer combined with Letrozole", population: "Postmenopausal HR+/HER2- breast cancer, CDK4/6-naive", sampleSize: 45, primaryEndpoint: "Confirmed ORR, CBR at 24 weeks, steady-state PK", milestone: "Q3 2027 - Q1 2028" },
      { phase: "Phase 2 / 3 Registration Study", design: "Randomized, double-blind, active-controlled superiority trial (Apexiclib + Letrozole vs Placebo + Letrozole)", population: "First-line HR+/HER2- advanced breast cancer", sampleSize: 520, primaryEndpoint: "Progression-Free Survival (PFS by RECIST 1.1)", milestone: "Q2 2028 - Q4 2030" }
    ],
    milestones: [
      { name: "IND Clearance (US FDA)", targetDate: "2026-12-15", status: "In progress" },
      { name: "First Patient In (Phase 1a FIH)", targetDate: "2027-02-01", status: "Planned" },
      { name: "RP2D Identification & Cohort Gate", targetDate: "2027-08-30", status: "Planned" }
    ]
  },

  regulatory: {
    filingStrategy: "Primary US FDA IND filing followed by EMA CTA and PMDA consultation for global bridging.",
    targetAgencies: ["US FDA (United States)", "EMA (European Union)", "PMDA (Japan)"],
    designationsSought: [
      { name: "Fast Track Designation", agency: "US FDA", submissionDate: "2027-04-10", status: "Prepared" },
      { name: "Breakthrough Therapy Designation", agency: "US FDA", submissionDate: "2027-11-20", status: "Targeted post-Phase 1b" },
      { name: "PRIME Scheme", agency: "EMA", submissionDate: "2027-12-01", status: "Targeted" }
    ],
    pediatricStrategy: "Pediatric waiver request based on extreme rarity of HR+/HER2- breast cancer in pediatric populations.",
    labelingObjectives: "First-line combination therapy with endocrine partners with favorable QT safety label."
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
      "00 Compound Dossier",
      "01 Target & Pathway",
      "A ADME & Chemistry",
      "02 Drug–Drug Interaction",
      "03 Drug–Gene Interaction",
      "04 Pharmacokinetics & Pharmacodynamics",
      "05 Safety & Toxicity",
      "B Biomarkers",
      "C Clinical Development Plan",
      "D Regulatory Strategy"
    ],

    findings: [
      { finding: "Sub-nanomolar cellular CDK4 potency (IC50 1.8 nM) with 180-fold selectivity over CDK1/2", section: "Target & Pathway", evidenceType: "In vitro", evidenceStrength: "High", confidence: "High", source: "PMID:34218902" },
      { finding: "High oral bioavailability (F = 68.5% in rats, 64% predicted in humans) with BCS Class II properties", section: "ADME & Chemistry", evidenceType: "Preclinical in vivo", evidenceStrength: "High", confidence: "High", source: "CRO-Caco2-88" },
      { finding: "Primary clearance mediated by CYP3A4 (fm = 0.82) with time-dependent inhibition risk (kinact/KI = 0.042/6.2)", section: "Drug–Drug Interaction", evidenceType: "In vitro", evidenceStrength: "Moderate", confidence: "Medium", source: "DDI-VIC-01" },
      { finding: "Reversible hematologic neutropenia identified as primary dose-limiting toxicity in 28-day GLP rat & dog studies", section: "Safety & Toxicity", evidenceType: "Preclinical in vivo", evidenceStrength: "High", confidence: "High", source: "GLP-TOX-01" },
      { finding: "Phospho-Rb Ser780 PBMC assay demonstrates >85% target engagement sustained for 24 hours post-dose", section: "Biomarkers", evidenceType: "Preclinical in vivo", evidenceStrength: "High", confidence: "High", source: "MSD-PBMC-04" }
    ],

    gaps: [
      { gap: "CYP3A4 time-dependent inhibition in freshly plated human hepatocytes", section: "Drug–Drug Interaction", impact: "Major", experiment: "In vitro assay", priority: "P1", owner: "ADME Lead", targetDate: "2026-11-28", status: "In progress" },
      { gap: "Formal phototoxicity 3T3 NRU assay for oral solid formulation", section: "Safety & Toxicity", impact: "Minor", experiment: "In vitro assay", priority: "P2", owner: "Tox Lead", targetDate: "2026-12-05", status: "Planned" },
      { gap: "MABEL dose assessment for immunocompetent patient starting cohorts", section: "PK/PD", impact: "Major", experiment: "Modelling", priority: "P1", owner: "Clin Pharm Lead", targetDate: "2026-11-20", status: "Done" }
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
