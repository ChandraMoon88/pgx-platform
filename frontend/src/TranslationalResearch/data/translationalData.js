export const DEFAULT_DOSSIER = {
  name: "",
  code: "",
  modality: "Small molecule",
  stage: "Discovery",
  drugClass: "",
  indication: "",
  mechanism: "",
  metabolism: "",
  notes: ""
};

export const MODULES_METADATA = {
  dossier: {
    id: 'dossier',
    no: '00',
    title: 'Compound dossier',
    subtitle: 'Compound identity, stage, mechanism, and baseline pharmacology'
  },
  target: {
    id: 'target',
    no: '01',
    kicker: 'Module 01 · Discovery',
    title: 'Target & pathway landscape',
    lede: 'Map the biology around an indication: candidate genes and proteins, the pathways they sit in, and the compounds already working those mechanisms.',
    steps: [
      'Resolving indication ontology',
      'Ranking candidate targets',
      'Tracing pathway membership',
      'Collating approved & investigational compounds',
      'Scanning for unmet need',
      'Formatting dossier tables'
    ]
  },
  ddi: {
    id: 'ddi',
    no: '02',
    kicker: 'Module 02 · Clinical pharmacology',
    title: 'Drug–drug interaction assessment',
    lede: 'Does the compound inhibit or induce drug-metabolising enzymes and transporters? Which co-medications change its exposure — or have their exposure changed by it?',
    presets: [
      {
        label: 'Clopidogrel + PPIs & statins',
        values: {
          subject: 'Clopidogrel',
          comeds: 'omeprazole, pantoprazole, esomeprazole, atorvastatin, rosuvastatin, repaglinide, fluconazole, rifampicin'
        }
      },
      {
        label: 'Warfarin + anti-infectives',
        values: {
          subject: 'Warfarin',
          comeds: 'fluconazole, metronidazole, amiodarone, rifampicin, ciprofloxacin, trimethoprim'
        }
      }
    ],
    steps: [
      'Mapping substrate, inhibitor and inducer profiles',
      'Calculating pairwise exposure shifts',
      'Assessing combined toxicity liability',
      'Screening synergistic combinations',
      'Extracting regulatory precedents'
    ]
  },
  dgi: {
    id: 'dgi',
    no: '03',
    kicker: 'Module 03 · Pharmacogenomics',
    title: 'Drug–gene interaction assessment',
    lede: 'How genetic variation in metabolising enzymes, transporters and targets changes compound exposure, efficacy and adverse-event risk.',
    presets: [
      {
        label: 'Clopidogrel · CYP2C19',
        values: {
          drug: 'Clopidogrel',
          genes: 'CYP2C19',
          population: 'global'
        }
      },
      {
        label: 'Warfarin · CYP2C9 / VKORC1',
        values: {
          drug: 'Warfarin',
          genes: 'CYP2C9, VKORC1, CYP4F2',
          population: 'global'
        }
      },
      {
        label: 'Abacavir · HLA-B',
        values: {
          drug: 'Abacavir',
          genes: 'HLA-B*57:01',
          population: 'global'
        }
      }
    ],
    steps: [
      'Querying CPIC & DPWG guidelines',
      'Extracting PharmGKB clinical annotations',
      'Collating population allele frequencies',
      'Evaluating adverse-reaction links',
      'Generating stratification recommendations'
    ]
  },
  pkpd: {
    id: 'pkpd',
    no: '04',
    kicker: 'Module 04 · PK / PD',
    title: 'PK / PD intelligence',
    lede: 'Concentration–time behaviour, one-compartment simulation, ADME profiling, exposure–response relationships and special population adjustments.',
    steps: [
      'Estimating one-compartment parameters',
      'Simulating single & repeat dosing curves',
      'Summarising ADME characteristics',
      'Extracting exposure–response relationships',
      'Compiling special population adjustments'
    ]
  },
  safety: {
    id: 'safety',
    no: '05',
    kicker: 'Module 05 · Safety & toxicology',
    title: 'Safety signals & toxicity risk',
    lede: 'Organ-level toxicity risk, known and predicted adverse events, class effects, and the monitoring a clinical protocol would need.',
    steps: [
      'Screening organ systems',
      'Collecting adverse-event signals',
      'Checking class effects & warnings',
      'Assigning severity',
      'Defining clinical monitoring',
      'Listing nonclinical gaps'
    ]
  },
  report: {
    id: 'report',
    no: '06',
    kicker: 'Synthesis',
    title: 'AI-assisted research intelligence report',
    lede: 'An integrated synthesis across target biology, DDI, DGI, PK/PD and safety — mapping evidence strength, research gaps, testable hypotheses and development risk.'
  }
};

export const BASELINE_SAMPLES = {
  "target": {
    "summary": "Acute coronary syndrome (ACS) is characterized by myocardial ischemia resulting from coronary artery thrombosis, where platelet activation and aggregation play a central driving role. P2RY12 purinergic receptor signaling represents a core pharmacological axis alongside COX-1 and GPIIb/IIIa pathway target nodes. Clopidogrel is an established prodrug P2Y12 inhibitor that requires bioactivation by hepatic cytochrome P450 enzymes, particularly CYP2C19.",
    "targets": [
      {
        "gene": "P2RY12",
        "protein": "P2Y purinoceptor 12",
        "role": "Gi-coupled ADP receptor mediating sustained platelet activation and amplification of aggregation.",
        "pathway": "ADP-mediated platelet activation pathway",
        "validation": "clinically validated",
        "druggability": "high",
        "note": "Primary target of thienopyridines and direct-acting P2Y12 inhibitors; highly validated in arterial thrombosis."
      },
      {
        "gene": "PTGS1",
        "protein": "Prostaglandin G/H synthase 1 (COX-1)",
        "role": "Converts arachidonic acid to prostaglandin H2, the immediate precursor for thromboxane A2.",
        "pathway": "Thromboxane A2 synthesis and signaling pathway",
        "validation": "clinically validated",
        "druggability": "high",
        "note": "Targeted by low-dose aspirin to achieve irreversible inhibition of platelet thromboxane production."
      },
      {
        "gene": "ITGA2B",
        "protein": "Integrin alpha-IIb (GPIIb subunit of GPIIb/IIIa)",
        "role": "Forms heterodimer with ITGB3 serving as the final common pathway receptor for fibrinogen cross-linking.",
        "pathway": "Integrin alpha-IIb/beta-3 signaling pathway",
        "validation": "clinically validated",
        "druggability": "high",
        "note": "Targeted by parenteral small molecules and monoclonal antibodies for high-risk percutaneous coronary interventions."
      },
      {
        "gene": "F2R",
        "protein": "Protease-activated receptor 1 (PAR-1)",
        "role": "High-affinity receptor for thrombin mediating strong platelet activation and granule secretion.",
        "pathway": "Thrombin-induced platelet activation pathway",
        "validation": "clinically validated",
        "druggability": "high",
        "note": "Targeted by vorapaxar; clinical adoption is limited by major bleeding risks including intracranial hemorrhage."
      },
      {
        "gene": "PDE3A",
        "protein": "cGMP-inhibited 3',5'-cyclic phosphodiesterase A",
        "role": "Hydrolyzes cAMP to downregulate intracellular protein kinase A activity and facilitate aggregation.",
        "pathway": "Cyclic nucleotide regulation pathway",
        "validation": "clinically validated",
        "druggability": "high",
        "note": "Inhibition elevates intracellular cAMP levels, suppressing platelet activation and inducing vasodilation."
      },
      {
        "gene": "P2RY1",
        "protein": "P2Y purinoceptor 1",
        "role": "Gq-coupled ADP receptor initiating transient platelet shape change and weak initial aggregation.",
        "pathway": "ADP-mediated platelet activation pathway",
        "validation": "preclinical",
        "druggability": "high",
        "note": "Co-receptor with P2Y12 required for complete ADP-induced aggregation; investigated for antiplatelet safety margin."
      }
    ],
    "pathways": [
      {
        "name": "ADP-mediated platelet activation pathway",
        "relevance": "Drives sustained platelet aggregation via Gi-coupled inhibition of adenylyl cyclase and activation of PI3K signaling cascades.",
        "nodes": [
          "P2RY12",
          "P2RY1",
          "GNAI2",
          "ADCY1",
          "PIK3CA",
          "ITGA2B",
          "ITGB3"
        ]
      },
      {
        "name": "Thromboxane A2 synthesis and signaling pathway",
        "relevance": "Amplifies platelet recruitment through autocrine/paracrine actions mediated by Gq and G12/13 coupled thromboxane receptors.",
        "nodes": [
          "PTGS1",
          "TBXAS1",
          "TBXA2R",
          "PLCB1",
          "ITGA2B",
          "ITGB3"
        ]
      },
      {
        "name": "Thrombin-induced platelet activation pathway",
        "relevance": "Triggers potent platelet activation and granule release through proteolytic cleavage of PAR receptors by local thrombin.",
        "nodes": [
          "F2R",
          "F2RL3",
          "PLCB1",
          "ITGA2B",
          "ITGB3"
        ]
      },
      {
        "name": "Integrin alpha-IIb/beta-3 inside-out signaling pathway",
        "relevance": "Acts as the final common pathway converting GPIIb/IIIa to a high-affinity state that binds fibrinogen and mediates cross-linking.",
        "nodes": [
          "ITGA2B",
          "ITGB3",
          "TLN1",
          "FERMT3",
          "FGB"
        ]
      }
    ],
    "compounds": [
      {
        "name": "Clopidogrel",
        "status": "approved",
        "mechanism": "Irreversible P2Y12 receptor antagonist (prodrug)",
        "note": "Requires two-step hepatic oxidation involving CYP2C19; response is blunted in CYP2C19 loss-of-function allele carriers."
      },
      {
        "name": "Prasugrel",
        "status": "approved",
        "mechanism": "Irreversible P2Y12 receptor antagonist (prodrug)",
        "note": "Rapidly bioactivated by esterases and CYP3A4/CYP2B6; provides faster and more consistent platelet inhibition than clopidogrel."
      },
      {
        "name": "Ticagrelor",
        "status": "approved",
        "mechanism": "Reversible direct-acting P2Y12 receptor antagonist",
        "note": "Cyclopentyltriazolopyrimidine active without hepatic bioactivation; demonstrates superior reduction in ischemic events over clopidogrel."
      },
      {
        "name": "Cangrelor",
        "status": "approved",
        "mechanism": "Reversible direct-acting intravenous P2Y12 receptor antagonist",
        "note": "ATP analog with immediate onset and extremely short elimination half-life; approved for periprocedural PCI management."
      },
      {
        "name": "Aspirin",
        "status": "approved",
        "mechanism": "Irreversible cyclooxygenase-1 (COX-1) inhibitor",
        "note": "Forms the baseline standard of care antiplatelet component in dual antiplatelet therapy (DAPT) for ACS."
      },
      {
        "name": "Vorapaxar",
        "status": "approved",
        "mechanism": "Reversible protease-activated receptor 1 (PAR-1) antagonist",
        "note": "Blocks thrombin-induced platelet aggregation; contraindicated in patients with prior stroke or transient ischemic attack due to bleeding risks."
      },
      {
        "name": "Elinogrel",
        "status": "discontinued",
        "mechanism": "Reversible oral and intravenous P2Y12 receptor antagonist",
        "note": "Development ceased after Phase 2 clinical trials due to lack of distinct clinical advantage and high rates of adverse events."
      }
    ],
    "unmet_needs": [
      "High interindividual variability in clopidogrel response caused by CYP2C19 loss-of-function variants (*2, *3) leading to high on-treatment platelet reactivity and elevated risk of major adverse cardiovascular events.",
      "Persistent risk of severe bleeding complications, including fatal and intracranial hemorrhage, associated with potent antiplatelet regimens in high-risk elderly and low-body-weight populations.",
      "Delayed onset of action of oral P2Y12 inhibitors in acute STEMI settings due to delayed gastric emptying and impaired drug absorption during cardiogenic shock or opioid co-administration."
    ],
    "open_questions": [
      "What is the optimal strategy and cost-effectiveness of routine rapid CYP2C19 point-of-care genotyping to guide targeted P2Y12 inhibitor selection versus broad escalation to direct-acting agents?",
      "Can short-course dual antiplatelet therapy followed by single P2Y12 inhibitor monotherapy reduce major bleeding without compromising ischemic protection across diverse ACS phenotypes?",
      "What structural or pharmacological modifications can uncouple strong anti-thrombotic efficacy at the P2Y12 receptor node from the inherent disruption of primary physiological hemostasis?"
    ]
  },
  "ddi": {
    "summary": "Clopidogrel is an oral thienopyridine prodrug requiring two-step hepatic bioactivation predominantly mediated by CYP2C19 and CYP3A4 to form its active thiol metabolite (R-138727). Concomitant CYP2C19 inhibitors like omeprazole significantly impair bioactivation and decrease antiplatelet efficacy. Additionally, clopidogrel's main circulating glucuronide metabolite is a potent time-dependent inhibitor of CYP2C8 and a weak OATP1B1 inhibitor, altering the exposure of co-administered drugs like statins.",
    "enzyme_profile": [
      {
        "enzyme": "CYP1A2",
        "substrate": "minor",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "Participates in the initial bioactivation step of clopidogrel to 2-oxo-clopidogrel."
      },
      {
        "enzyme": "CYP2B6",
        "substrate": "minor",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "Contributes to the oxidative bioactivation pathways forming active thiol metabolite."
      },
      {
        "enzyme": "CYP2C8",
        "substrate": "no",
        "inhibitor": "strong",
        "inducer": "no",
        "evidence": "established",
        "note": "Clopidogrel acyl-glucuronide is a potent time-dependent mechanism-based inhibitor of CYP2C8."
      },
      {
        "enzyme": "CYP2C9",
        "substrate": "minor",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "Minor contribution to intermediate bioactivation steps."
      },
      {
        "enzyme": "CYP2C19",
        "substrate": "major",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "Rate-limiting enzyme responsible for both steps of prodrug activation to active thiol metabolite."
      },
      {
        "enzyme": "CYP2D6",
        "substrate": "no",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "No significant involvement in clopidogrel biotransformation or disposition."
      },
      {
        "enzyme": "CYP3A4/5",
        "substrate": "major",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "Major CYP enzyme contributing to both stages of bioactivation to active metabolite."
      },
      {
        "enzyme": "UGT1A1",
        "substrate": "no",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "Glucuronidation of carboxylic acid metabolite is primarily driven by UGT2B7 and UGT1A9."
      },
      {
        "enzyme": "P-gp (ABCB1)",
        "substrate": "major",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "Parent clopidogrel is an efflux substrate; P-gp single nucleotide polymorphisms affect oral bioavailability."
      },
      {
        "enzyme": "BCRP (ABCG2)",
        "substrate": "no",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "probable",
        "note": "No clinically relevant interaction identified as substrate or inhibitor."
      },
      {
        "enzyme": "OATP1B1/1B3",
        "substrate": "minor",
        "inhibitor": "weak",
        "inducer": "no",
        "evidence": "established",
        "note": "Clopidogrel acyl-glucuronide weak inhibition of hepatic OATP1B1 uptake."
      },
      {
        "enzyme": "OCT2",
        "substrate": "no",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "No significant renal organic cation transport activity observed."
      },
      {
        "enzyme": "OAT1/OAT3",
        "substrate": "no",
        "inhibitor": "no",
        "inducer": "no",
        "evidence": "established",
        "note": "No clinically relevant renal anion transport interactions recorded."
      }
    ],
    "interactions": [
      {
        "drug": "omeprazole",
        "mechanism": "Omeprazole competitive and irreversible inhibition of CYP2C19 decreases metabolic activation of clopidogrel to its active thiol metabolite.",
        "direction": "Co-med \u2192 subject",
        "effect": "Decreased active metabolite AUC and Cmax leading to impaired P2Y12 inhibition and reduced antiplatelet efficacy.",
        "auc_change": "\u2193 ~40\u201350% (active metabolite)",
        "severity": "major",
        "evidence": "established",
        "management": "Avoid co-administration of omeprazole or esomeprazole. Use acid-suppressive agents with lower CYP2C19 inhibitory potential such as pantoprazole, rabeprazole, or H2-receptor antagonists."
      },
      {
        "drug": "atorvastatin",
        "mechanism": "Clopidogrel acyl-glucuronide inhibits CYP2C8 and OATP1B1, leading to decreased clearance of atorvastatin and its active acid metabolites.",
        "direction": "Subject \u2192 co-med",
        "effect": "Increased systemic exposure of atorvastatin acid, increasing the risk of statin-associated muscle symptoms.",
        "auc_change": "\u2191 1.5\u20132\u00d7",
        "severity": "moderate",
        "evidence": "established",
        "management": "Use the lowest effective dose of atorvastatin when co-administered with clopidogrel and monitor patient for muscle pain or weakness."
      }
    ],
    "toxicity_risks": [
      {
        "risk": "Thrombotic cardiovascular events / Stent thrombosis",
        "combination": "Clopidogrel + Omeprazole",
        "rationale": "Inhibition of CYP2C19 by omeprazole suppresses formation of the active thiol metabolite, leading to high residual platelet reactivity and loss of secondary cardiovascular prevention."
      },
      {
        "risk": "Statin-associated muscle symptoms (Myopathy / Rhabdomyolysis)",
        "combination": "Clopidogrel + Atorvastatin",
        "rationale": "Inhibition of CYP2C8 and hepatic OATP1B1 uptake by clopidogrel acyl-glucuronide increases systemic concentrations of atorvastatin."
      }
    ],
    "combination_opportunities": [
      {
        "partner": "Pantoprazole",
        "rationale": "Provides required upper gastrointestinal mucosal protection without inhibiting CYP2C19, preserving clopidogrel bioactivation.",
        "caveat": "Clinical assessment of gastrointestinal bleeding risk vs. benefit remains necessary for all patients on dual antiplatelet therapy."
      },
      {
        "partner": "Pravastatin",
        "rationale": "Hydrophilic statin eliminated primarily via renal clearance without dependency on CYP2C8 or OATP1B1 pathways targeted by clopidogrel.",
        "caveat": "May offer lower LDL-C lowering potency compared to high-intensity atorvastatin or rosuvastatin therapy."
      }
    ],
    "clinical_study_design": [
      "Conduct a randomized, double-blind, crossover pharmacodynamic study evaluating P2Y12 reaction units (PRU via VerifyNow) and active thiol metabolite PK profiles in CYP2C19 extensive metabolizers receiving clopidogrel 75 mg/day with concomitant omeprazole versus pantoprazole.",
      "Perform a drug-drug interaction trial measuring steady-state AUC and Cmax of CYP2C8 substrates (e.g., repaglinide) and statin panels following standard clopidogrel loading (600 mg) and maintenance (75 mg) dosing schedules."
    ],
    "regulatory_notes": [
      "FDA label contains a Boxed Warning highlighting reduced antiplatelet efficacy in CYP2C19 poor metabolizers and explicitly warns against concomitant administration with omeprazole or esomeprazole.",
      "EMA Product Information strongly advises against concomitant use of clopidogrel with CYP2C19 inhibitors, recommending alternative gastroprotective options like pantoprazole."
    ]
  },
  "dgi": {
    "summary": "Clopidogrel is an inactive thienopyridine prodrug requiring a two-step hepatic bioactivation process primarily mediated by CYP2C19 to form its active thiol metabolite (R-138727), which irreversibly inhibits the platelet P2Y12 receptor. Loss-of-function alleles in CYP2C19 (e.g., *2, *3) significantly impair active metabolite generation, leading to reduced platelet inhibition and an increased risk of major adverse cardiovascular events (MACE) and stent thrombosis following percutaneous coronary intervention (PCI). Clinical guidelines (CPIC, DPWG) and the FDA boxed warning recommend alternative P2Y12 inhibitors (prasugrel or ticagrelor) for CYP2C19 intermediate and poor metabolizers.",
    "associations": [
      {
        "gene": "CYP2C19",
        "variant": "CYP2C19*2 (c.681G>A; rs4244285)",
        "phenotype": "No function (Loss-of-function)",
        "mechanism": "metabolism",
        "effect": "Splicing defect causing loss of functional CYP2C19 enzyme, resulting in markedly decreased clopidogrel active metabolite concentration.",
        "clinical_implication": "Reduced antiplatelet efficacy, heightened residual platelet reactivity, and elevated risk of stent thrombosis and ischemic cardiovascular events.",
        "guidance": "CPIC level A",
        "evidence": "established"
      },
      {
        "gene": "CYP2C19",
        "variant": "CYP2C19*3 (c.636G>A; rs4986893)",
        "phenotype": "No function (Loss-of-function)",
        "mechanism": "metabolism",
        "effect": "Premature stop codon causing complete loss of catalytic activity and diminished formation of active thiol metabolite.",
        "clinical_implication": "Decreased inhibition of ADP-induced platelet aggregation, predisposing patients to therapeutic failure during post-PCI maintenance therapy.",
        "guidance": "CPIC level A",
        "evidence": "established"
      },
      {
        "gene": "CYP2C19",
        "variant": "CYP2C19*17 (c.-806C>T; rs12248560)",
        "phenotype": "Increased function (Gain-of-function)",
        "mechanism": "metabolism",
        "effect": "Enhanced promoter transcription causing increased CYP2C19 expression and higher systemic exposure to the active metabolite.",
        "clinical_implication": "Greater platelet inhibition and potential reduction in ischemic events, accompanied by a modestly increased risk of bleeding.",
        "guidance": "CPIC level A",
        "evidence": "established"
      },
      {
        "gene": "ABCB1",
        "variant": "c.3435C>T (rs1045642)",
        "phenotype": "Altered transporter expression",
        "mechanism": "transport",
        "effect": "Altered P-glycoprotein (P-gp) expression in the intestinal epithelium, modulating oral absorption kinetics of parent clopidogrel.",
        "clinical_implication": "T allele homozygotes exhibit lower prodrug absorption, resulting in lower active metabolite AUC and reduced antiplatelet response in some post-PCI cohorts.",
        "guidance": "none",
        "evidence": "probable"
      },
      {
        "gene": "CES1",
        "variant": "G143E (rs71647871)",
        "phenotype": "Decreased function",
        "mechanism": "metabolism",
        "effect": "Reduced esterase-mediated hydrolysis of clopidogrel to its inactive carboxylic acid metabolite (~85% of parent clearance route).",
        "clinical_implication": "Shunts a higher fraction of parent prodrug to CYP-mediated bioactivation, increasing active metabolite exposure and antiplatelet effect.",
        "guidance": "none",
        "evidence": "probable"
      }
    ],
    "phenotype_dosing": [
      {
        "gene": "CYP2C19",
        "phenotype": "Ultrarapid metabolizer (*17/*17)",
        "recommendation": "Initiate standard dose clopidogrel (75 mg daily following loading dose) or choose alternative agent based on clinical bleeding risk."
      },
      {
        "gene": "CYP2C19",
        "phenotype": "Normal metabolizer (*1/*1)",
        "recommendation": "Initiate standard dose clopidogrel (300-600 mg loading dose, then 75 mg daily)."
      },
      {
        "gene": "CYP2C19",
        "phenotype": "Intermediate metabolizer (*1/*2, *1/*3, *2/*17)",
        "recommendation": "Avoid clopidogrel; use alternative P2Y12 inhibitor (prasugrel 10 mg daily or ticagrelor 90 mg BID) unless contraindicated. If alternative is contraindicated, consider clopidogrel 150 mg daily."
      },
      {
        "gene": "CYP2C19",
        "phenotype": "Poor metabolizer (*2/*2, *2/*3, *3/*3)",
        "recommendation": "Avoid clopidogrel due to high risk of therapeutic failure; use alternative P2Y12 inhibitor (prasugrel 10 mg daily or ticagrelor 90 mg BID) unless contraindicated."
      }
    ],
    "population_frequencies": [
      {
        "allele": "CYP2C19*2",
        "population": "East Asian",
        "frequency": "0.29 - 0.35",
        "implication": "High prevalence of intermediate and poor metabolizers; approximately 50-60% of East Asians carry at least one loss-of-function allele."
      },
      {
        "allele": "CYP2C19*2",
        "population": "South Asian",
        "frequency": "0.28 - 0.33",
        "implication": "Substantial proportion of the population exhibits reduced clopidogrel active metabolite generation."
      },
      {
        "allele": "CYP2C19*2",
        "population": "European",
        "frequency": "0.12 - 0.15",
        "implication": "Moderate frequency; roughly 25% of individuals carry one copy and ~2-3% are poor metabolizers."
      },
      {
        "allele": "CYP2C19*2",
        "population": "African / African American",
        "frequency": "0.15 - 0.20",
        "implication": "Significant frequency requiring consideration alongside other population-specific alleles such as CYP2C19*4-*8."
      },
      {
        "allele": "CYP2C19*3",
        "population": "East Asian",
        "frequency": "0.05 - 0.09",
        "implication": "Contributes uniquely to the high overall rate of CYP2C19 loss-of-function phenotype in Asian cohorts."
      }
    ],
    "adverse_reactions": [
      {
        "reaction": "Subacute and late coronary stent thrombosis",
        "genetic_factor": "CYP2C19 loss-of-function status (*2, *3 carriers)",
        "note": "Insufficient antiplatelet activity leads to acute or subacute thrombotic occlusion of implanted coronary stents."
      },
      {
        "reaction": "Major bleeding / Hemorrhage",
        "genetic_factor": "CYP2C19 gain-of-function status (*17/*17) or CES1 loss-of-function",
        "note": "Elevated active metabolite levels enhance platelet inhibition beyond target therapeutic levels, increasing gastrointestinal or systemic bleeding risk."
      }
    ],
    "trial_stratification": [
      "Pre-randomization CYP2C19 prospective genotyping to stratify subjects receiving clopidogrel vs. novel antiplatelet agents, preventing imbalance of poor/intermediate metabolizers between study arms.",
      "Exclusion or pre-specified subgroup analysis of CYP2C19 loss-of-function allele carriers when using clopidogrel as an active control in cardiovascular outcome trials.",
      "Implementation of point-of-care rapid genotyping assays in clinical trials comparing genotype-guided P2Y12 therapy against standard care."
    ],
    "precision_opportunities": [
      "Implementation of rapid point-of-care CYP2C19 genotyping in the cardiac catheterization laboratory to select optimal P2Y12 inhibitor therapy prior to PCI.",
      "Genotype-guided de-escalation strategies switching from prasugrel/ticagrelor to clopidogrel only in confirmed CYP2C19 normal/ultrarapid metabolizers to mitigate bleeding risk and drug costs.",
      "Integration of multi-gene polygenic algorithms (CYP2C19, CES1, ABCB1) into clinical decision support systems for precise antiplatelet dosing."
    ]
  },
  "pkpd": {
    "summary": "A loading dose of 300 mg to 600 mg PO is strongly justified for clopidogrel to achieve rapid target engagement and clinical antiplatelet efficacy within 2 hours. With a standard 75 mg PO daily maintenance regimen without a loading dose, steady-state inhibition of ADP-induced platelet aggregation (40-60%) requires 3 to 7 days due to the cumulative nature of irreversible P2Y12 receptor binding and platelet turnover dynamics.",
    "parameters": [
      {
        "parameter": "Bioavailability",
        "value": "50",
        "unit": "%",
        "evidence": "established",
        "note": "Systemic exposure of parent drug is limited due to extensive first-pass esterolysis by hepatic and intestinal carboxylesterase-1 (CES1), which shunts ~85% of absorbed dose to an inactive carboxylic acid metabolite."
      },
      {
        "parameter": "Tmax",
        "value": "0.75",
        "unit": "h",
        "evidence": "established",
        "note": "Rapid GI absorption; parent clopidogrel and active thiol metabolite reach peak plasma concentrations within 0.5 to 1.0 hour post-dose."
      },
      {
        "parameter": "Cmax",
        "value": "2.5",
        "unit": "ng/mL",
        "evidence": "established",
        "note": "Refers to parent clopidogrel Cmax after a single 75 mg dose; active thiol metabolite Cmax reaches approximately 50-100 ng/mL following a standard 300 mg loading dose."
      },
      {
        "parameter": "Half-life",
        "value": "6.0",
        "unit": "h",
        "evidence": "established",
        "note": "Plasma elimination half-life of parent clopidogrel is ~6 hours; active thiol metabolite plasma t1/2 is ~0.5-1 hour, though irreversible P2Y12 binding extends functional antiplatelet half-life to the lifespan of the platelet (7-10 days)."
      },
      {
        "parameter": "Vd",
        "value": "4.4",
        "unit": "L/kg",
        "evidence": "established",
        "note": "Apparent volume of distribution of parent clopidogrel reflecting extensive tissue distribution."
      },
      {
        "parameter": "Clearance",
        "value": "150",
        "unit": "L/h",
        "evidence": "established",
        "note": "High apparent oral clearance (CL/F) predominantly driven by rapid CES1-mediated enzymatic hydrolysis in the liver."
      },
      {
        "parameter": "Protein binding",
        "value": "98",
        "unit": "%",
        "evidence": "established",
        "note": "Parent clopidogrel is highly bound in vitro to human plasma proteins (primarily albumin); the main circulating inactive carboxylic acid derivative is 94% bound."
      },
      {
        "parameter": "Fraction renally excreted",
        "value": "50",
        "unit": "%",
        "evidence": "established",
        "note": "Approximately 50% of radiolabeled dose is excreted in urine and 46% in feces over 5 days, almost entirely as inactive metabolites; unchanged parent drug is undetectable in urine."
      }
    ],
    "adme": {
      "absorption": "Rapidly absorbed from the upper gastrointestinal tract; intestinal efflux transport is mediated by P-glycoprotein (ABCB1).",
      "distribution": "Extensively distributed into tissues with high plasma protein binding (~98% for parent drug, ~94% for inactive main circulating metabolite).",
      "metabolism": "Prodrug requiring a 2-step hepatic cytochrome P450 oxidation (CYP2C19, CYP3A4, CYP2B6, CYP1A2) to form the short-lived active thiol metabolite (R-138727); ~85% of absorbed dose is deactivated by CES1.",
      "elimination": "Biotransformed inactive metabolites are eliminated equally via renal (50%) and fecal (46%) routes; active metabolite binds covalently to target."
    },
    "pd": {
      "mechanism": "Irreversible antagonism of the platelet P2Y12 ADP receptor via covalent disulfide bond formation with extracellular cysteine residues (Cys17, Cys270), preventing ADP-induced activation of the GPIIb/IIIa complex.",
      "target_engagement": "Maximal steady-state inhibition of ADP-induced platelet aggregation (IPA) reaches 40-60%; target engagement is permanent for the lifespan of affected platelets.",
      "exposure_response": "Degree of platelet inhibition correlates directly with active thiol metabolite AUC, whereas parent drug concentrations show no correlation with antiplatelet response.",
      "biomarkers": [
        "ADP-induced platelet aggregation (light transmission aggregometry)",
        "Vasodilator-stimulated phosphoprotein (VASP) phosphorylation index",
        "P2Y12 Reaction Units (PRU via VerifyNow)"
      ]
    },
    "concentration_profile": {
      "tmax_h": 0.75,
      "half_life_h": 6,
      "relative_cmax": 1,
      "dosing_interval_h": 24
    },
    "special_populations": [
      {
        "population": "CYP2C19 Poor Metabolizers (*2/*2, *2/*3, *3/*3)",
        "consideration": "Significantly reduced active thiol metabolite generation leading to lower platelet inhibition and higher rates of major adverse cardiovascular events (MACE) and stent thrombosis.",
        "adjustment": "CPIC guidelines recommend using alternative P2Y12 inhibitors (prasugrel or ticagrelor) unless contraindicated."
      },
      {
        "population": "Patients co-administered strong CYP2C19 inhibitors (e.g., Omeprazole)",
        "consideration": "Competitive inhibition of CYP2C19 decreases active metabolite exposure by ~40-50% and reduces pharmacodynamic response.",
        "adjustment": "Avoid concomitant omeprazole or esomeprazole; select PPIs with minimal CYP2C19 inhibitory potential (e.g., pantoprazole, rabeprazole)."
      },
      {
        "population": "Renal impairment (Severe, eGFR < 30 mL/min)",
        "consideration": "Inhibition of platelet aggregation is preserved similarly to healthy controls, but bleeding risks are elevated due to baseline uremic platelet dysfunction.",
        "adjustment": "No specific dose adjustment required for 75 mg maintenance dose; monitor closely for bleeding."
      }
    ],
    "modeling_recommendations": [
      "Develop a parent-metabolite PBPK model incorporating intestinal ABCB1 efflux, hepatic CES1 cleavage, and sequential CYP2C19/CYP3A4 biotransformation steps.",
      "Link active thiol metabolite AUC to a turnover model of platelet P2Y12 receptor covalent inactivation and de novo platelet generation (platelet lifespan ~8-10 days).",
      "Simulate 300 mg vs. 600 mg loading dose regimens across CYP2C19 extensive, intermediate, and poor metabolizer genotypes to quantify time to target platelet inhibition (>50% IPA or PRU < 180)."
    ]
  },
  "safety": {
    "summary": "Clopidogrel is an oral thienopyridine prodrug that requires hepatic biotransformation via CYP enzymes (predominantly CYP2C19, CYP3A4, CYP2B6) into its active thiol metabolite, which irreversibly inhibits the platelet P2Y12 ADP receptor. The primary toxicity concerns stem from its potent, irreversible antiplatelet action leading to minor and major hemorrhagic complications, exacerbated by CYP2C19 loss-of-function alleles or concurrent strong CYP2C19 inhibitors. Less common but severe toxicities include thienopyridine-class hematologic dyscrasias (e.g., Thrombotic Thrombocytopenic Purpura, neutropenia) and systemic hypersensitivity reactions.",
    "organ_risk": [
      {
        "organ": "Liver",
        "risk": "moderate",
        "rationale": "Extensive hepatic metabolism occurs via carboxylesterase 1 (CES1) inactivation (~85%) and CYP-mediated bioactivation. Rare idiosyncratic drug-induced liver injury, including cholestatic jaundice and mixed hepatocellular damage, has been documented in clinical registries."
      },
      {
        "organ": "Heart (QT / arrhythmia)",
        "risk": "minimal",
        "rationale": "Clopidogrel does not significantly inhibit hERG potassium channels or alter cardiac conduction parameters. Secondary cardiovascular risks are predominantly ischemic events occurring upon premature drug discontinuation."
      },
      {
        "organ": "Kidney",
        "risk": "low",
        "rationale": "Direct nephrotoxicity is rare, but renal damage can occur secondary to severe microvascular thrombosis in Thrombotic Thrombocytopenic Purpura (TTP) or profound hypovolemia following major hemorrhage."
      },
      {
        "organ": "Bone marrow / haematologic",
        "risk": "high",
        "rationale": "Irreversible inhibition of P2Y12 receptors impairs primary hemostasis throughout the 7-10 day platelet lifespan. Severe hematologic adverse events including TTP, aplastic anemia, severe neutropenia, and severe thrombocytopenia are recognized risks."
      },
      {
        "organ": "CNS",
        "risk": "high",
        "rationale": "Intracranial hemorrhage (intraparenchymal, subdural, subarachnoid) represents a life-threatening toxicity. Risk is elevated in patients with prior ischemic stroke, head trauma, or concomitant antithrombotic therapy."
      },
      {
        "organ": "GI tract",
        "risk": "high",
        "rationale": "Inhibition of platelet-derived growth factors impairing mucosal healing leads to gastrointestinal bleeding, peptic ulceration, and dyspepsia. Risk is heightened with concurrent NSAIDs, anticoagulants, or systemic corticosteroids."
      },
      {
        "organ": "Skin / hypersensitivity",
        "risk": "moderate",
        "rationale": "Dermatologic reactions range from common maculopapular exanthems and pruritus to severe cutaneous adverse reactions (SCARs) including Stevens-Johnson syndrome, toxic epidermal necrolysis, and AGEP."
      },
      {
        "organ": "Lung",
        "risk": "low",
        "rationale": "Pulmonary hemorrhage and hemoptysis occur infrequently. Rare cases of idiopathic interstitial pneumonitis and hypersensitivity-mediated eosinophilic pneumonia have been reported in post-marketing surveillance."
      },
      {
        "organ": "Reproductive / embryo-fetal",
        "risk": "moderate",
        "rationale": "Animal studies do not demonstrate direct teratogenicity, but maternal administration poses significant risks of intrapartum and peripartum hemorrhage. Use during pregnancy is restricted to cases where maternal benefit clearly outweighs fetal risk."
      },
      {
        "organ": "Musculoskeletal",
        "risk": "low",
        "rationale": "Toxicity is primarily limited to secondary hemorrhagic events such as intramuscular hematomas, hemarthrosis, or compartment syndrome following minor trauma."
      }
    ],
    "signals": [
      {
        "event": "Gastrointestinal hemorrhage",
        "soc": "Gastrointestinal disorders",
        "frequency": "Common",
        "severity": "serious",
        "mechanism": "Irreversible P2Y12 blockade prevents ADP-induced platelet aggregation, undermining GI mucosal vascular integrity and exacerbating preexisting erosions.",
        "evidence": "established"
      },
      {
        "event": "Intracranial hemorrhage",
        "soc": "Nervous system disorders",
        "frequency": "Uncommon",
        "severity": "serious",
        "mechanism": "Systemic inhibition of primary hemostasis increases susceptibility to spontaneous or traumatic cerebrovascular bleeding.",
        "evidence": "established"
      },
      {
        "event": "Thrombotic Thrombocytopenic Purpura (TTP)",
        "soc": "Blood and lymphatic system disorders",
        "frequency": "Rare",
        "severity": "serious",
        "mechanism": "Immune-mediated clearance or inhibition of ADAMTS13 metalloprotease leads to microvascular platelet thrombi and microangiopathic hemolytic anemia.",
        "evidence": "established"
      },
      {
        "event": "Severe Neutropenia / Agranulocytosis",
        "soc": "Blood and lymphatic system disorders",
        "frequency": "Rare",
        "severity": "serious",
        "mechanism": "Idiosyncratic immune-mediated destruction or direct metabolic toxicity of thienopyridine intermediates toward myeloid progenitor cells.",
        "evidence": "established"
      },
      {
        "event": "Acute Generalized Exanthematous Pustulosis (AGEP)",
        "soc": "Skin and subcutaneous tissue disorders",
        "frequency": "Very rare",
        "severity": "serious",
        "mechanism": "T-cell-mediated delayed type IV hypersensitivity reaction driving IL-8 release and neutrophilic skin infiltration.",
        "evidence": "established"
      },
      {
        "event": "Acquired Hemophilia A",
        "soc": "Blood and lymphatic system disorders",
        "frequency": "Very rare",
        "severity": "serious",
        "mechanism": "Development of autoantibodies (inhibitors) directed against coagulation Factor VIII triggered by drug-induced immune dysregulation.",
        "evidence": "probable"
      },
      {
        "event": "Idiosyncratic Drug-Induced Liver Injury (DILI)",
        "soc": "Hepatobiliary disorders",
        "frequency": "Rare",
        "severity": "serious",
        "mechanism": "Bioactivation via CYP enzyme pathways yields reactive intermediate metabolites that covalently bind hepatic proteins, causing immuno-allergic cholestasis.",
        "evidence": "probable"
      },
      {
        "event": "Insulin Autoimmune Syndrome (Hirata Disease)",
        "soc": "Endocrine disorders",
        "frequency": "Very rare",
        "severity": "serious",
        "mechanism": "Thiol-containing active metabolite interacts with disulfide bonds of human insulin, generating autoantibodies against endogenous insulin in HLA-DRB1*0406 positive individuals.",
        "evidence": "established"
      },
      {
        "event": "Ecchymosis and subcutaneous hematoma",
        "soc": "Vascular disorders",
        "frequency": "Very common",
        "severity": "non-serious",
        "mechanism": "Persistent reduction in functional systemic platelet pool leading to delayed primary hemostatic plug formation after capillary microtrauma.",
        "evidence": "established"
      }
    ],
    "class_effects": [
      "Increased risk of minor and major hemorrhagic events across all tissue beds.",
      "Thienopyridine-associated hematologic dyscrasias, including neutropenia, aplastic anemia, and TTP.",
      "Cross-reactivity for delayed hypersensitivity skin reactions among thienopyridine derivatives (e.g., prasugrel, ticlopidine).",
      "Increased ischemic rebound risk upon abrupt cessation of P2Y12 antiplatelet therapy."
    ],
    "warnings": [
      "FDA Boxed Warning: Reduced antiplatelet effect in CYP2C19 poor metabolizers (*2, *3 alleles) who exhibit higher rates of cardiovascular events following acute coronary syndrome or PCI.",
      "Avoid concomitant use of strong or moderate CYP2C19 inhibitors (e.g., omeprazole, esomeprazole), which significantly reduce active metabolite plasma exposure and antiplatelet efficacy.",
      "Discontinue clopidogrel 5 days prior to elective surgical procedures to minimize perioperative bleeding risks.",
      "Promptly evaluate patients presenting with fever, thrombocytopenia, and microangiopathic hemolytic anemia for immediate plasmapheresis due to TTP risk."
    ],
    "monitoring": [
      {
        "parameter": "Complete Blood Count (CBC) with differential and platelet count",
        "frequency": "Baseline, then periodically during the first 3 months of therapy or upon clinical presentation of signs of infection/bleeding",
        "trigger": "Absolute neutrophil count < 1,000/\u00b5L or platelet count < 100,000/\u00b5L requires immediate drug discontinuation and diagnostic evaluation."
      },
      {
        "parameter": "CYP2C19 Genotyping",
        "frequency": "Prior to initiation of therapy in high-risk settings (e.g., elective PCI)",
        "trigger": "Identification of intermediate (*1/*2, *1/*3) or poor (*2/*2, *2/*3, *3/*3) metabolizer status warrants conversion to alternative P2Y12 inhibitors (prasugrel or ticagrelor)."
      },
      {
        "parameter": "Hemoglobin and Hematocrit",
        "frequency": "Baseline and as clinically indicated when signs or symptoms of overt/occult blood loss emerge",
        "trigger": "Unexplained drop in hemoglobin > 2 g/dL mandates diagnostic workup for gastrointestinal or internal hemorrhage."
      }
    ],
    "nonclinical_studies": [
      "Standard genotoxicity batteries (Ames test, in vitro gene mutation in Chinese hamster fibroblasts, in vivo human lymphocyte chromosome aberration, and mouse micronucleus assay) demonstrated no mutagenic or clastogenic potential.",
      "Carcinogenicity studies in mice (up to 77 mg/kg/day) and rats (up to 78 mg/kg/day) for 78 and 104 weeks, respectively, showed no compound-related increase in tumor incidence at systemic exposures up to 25 times clinical exposure.",
      "Reproductive toxicology in rats and rabbits at doses up to 500 mg/kg/day revealed no evidence of teratogenicity or impaired fertility, although increased post-implantation loss and maternal bleeding were noted at toxic dose levels."
    ]
  },
  "report": {
    "title": "Clinical Pharmacology and Pharmacogenomic Integrated Intelligence Dossier: Clopidogrel",
    "executive_summary": "Clopidogrel is an orally administered thienopyridine prodrug requiring a two-step hepatic bioactivation process, primarily mediated by CYP2C19, to generate its active thiol metabolite (R-138727) which irreversibly inhibits the platelet P2Y12 receptor. Approximately 85% of absorbed clopidogrel is rapidly inactivated by carboxylesterase 1 (CES1) via esterase hydrolysis, leaving a minor fraction available for cytochrome P450-mediated bioactivation. Genetic loss-of-function variants in CYP2C19 (notably *2 and *3 alleles) significantly attenuate active metabolite exposure, leading to high on-treatment platelet reactivity and increased risk of major adverse cardiovascular events (MACE) and stent thrombosis. Strong drug-drug interactions occur with CYP2C19 inhibitors such as omeprazole, which diminish bioactivation and compromise antiplatelet efficacy. Safety concerns are predominantly driven by bleeding risk, with high inter-individual pharmacodynamic variability emphasizing the utility of genotype-guided therapy or alternative P2Y12 inhibitors.",
    "key_findings": [
      "Clopidogrel is an inactive prodrug extensively inactivated by CES1 (~85%), with remaining clearance driven by a two-step CYP-dependent oxidation (CYP2C19, CYP3A4, CYP2B6, CYP1A2) to form the active thiol metabolite.",
      "CYP2C19 loss-of-function alleles (*2, *3) markedly impair active metabolite AUC and platelet aggregation inhibition, triggering CPIC actionable guidelines and an FDA boxed warning.",
      "Concomitant administration of potent CYP2C19 inhibitors (e.g., omeprazole, esomeprazole) significantly reduces active metabolite formation and blunts pharmacodynamic response.",
      "High inter-patient pharmacodynamic variability in platelet inhibition drives variable clinical outcomes, with bleeding being the principal safety hazard."
    ],
    "evidence_map": [
      {
        "domain": "Target & pathway",
        "score": 5,
        "source": "FDA Label & Literature",
        "assessment": "The active thiol metabolite covalently binds to cysteine residues (Cys17, Cys27) of the platelet P2Y12 receptor, irreversibly blocking ADP-mediated Gi protein signaling and adenylyl cyclase inhibition.",
        "strength": "strong",
        "finding": "The active thiol metabolite covalently binds to cysteine residues (Cys17, Cys27) of the platelet P2Y12 receptor, irreversibly blocking ADP-mediated Gi protein signaling and adenylyl cyclase inhibition. (FDA label, literature)."
      },
      {
        "domain": "Drug-drug interactions",
        "score": 5,
        "source": "FDA Label & CPIC Guideline",
        "assessment": "Co-administration with CYP2C19 inhibitors like omeprazole reduces active metabolite exposure by approximately 40-45% and decreases inhibition of platelet aggregation.",
        "strength": "strong",
        "finding": "Co-administration with CYP2C19 inhibitors like omeprazole reduces active metabolite exposure by approximately 40-45% and decreases inhibition of platelet aggregation. (FDA label, CPIC guideline)."
      },
      {
        "domain": "Drug-gene interactions",
        "score": 5,
        "source": "CPIC Guideline & Clinical Trial Data",
        "assessment": "CYP2C19 intermediate (*1/*2, *1/*3) and poor metabolizers (*2/*2, *2/*3, *3/*3) exhibit diminished active metabolite exposure and higher rates of post-percutaneous coronary intervention ischemic events.",
        "strength": "strong",
        "finding": "CYP2C19 intermediate (*1/*2, *1/*3) and poor metabolizers (*2/*2, *2/*3, *3/*3) exhibit diminished active metabolite exposure and higher rates of post-percutaneous coronary intervention ischemic events. (CPIC guideline, clinical trial data)."
      },
      {
        "domain": "PK/PD",
        "score": 4,
        "source": "Clinical PK/PD Studies",
        "assessment": "Parent clopidogrel and active metabolite display short elimination half-lives (~0.5-1 h), but irreversible P2Y12 binding extends antiplatelet pharmacodynamics across the lifecycle of the platelet (~7-10 days).",
        "strength": "strong",
        "finding": "Parent clopidogrel and active metabolite display short elimination half-lives (~0.5-1 h), but irreversible P2Y12 binding extends antiplatelet pharmacodynamics across the lifecycle of the platelet (~7-10 days). (Clinical PK/PD studies)."
      },
      {
        "domain": "Safety & toxicity",
        "score": 4,
        "source": "FDA Label & Pharmacovigilance",
        "assessment": "Major adverse effects include gastrointestinal and intracranial bleeding, while rare immune-mediated toxicities such as thrombotic thrombocytopenic purpura (TTP) are reported post-marketing.",
        "strength": "strong",
        "finding": "Major adverse effects include gastrointestinal and intracranial bleeding, while rare immune-mediated toxicities such as thrombotic thrombocytopenic purpura (TTP) are reported post-marketing. (FDA label, pharmacovigilance databases)."
      }
    ],
    "research_gaps": [
      {
        "domain": "Pharmacogenomics",
        "gap": "Incomplete quantification of CES1 loss-of-function variants (e.g., rs71647871) on active metabolite yield when combined with CYP2C19 variants.",
        "impact": "Substantial unexplained PK variability",
        "study": "Combined CES1/CYP2C19 genotype PK-PD prospective trial",
        "why_it_matters": "A significant portion of inter-individual PK variability remains unexplained by CYP2C19 genotyping alone; shifting esterase shunting could compensate for weak CYP activity.",
        "priority": "medium"
      },
      {
        "domain": "Clinical Safety",
        "gap": "Prospective validation of CYP2C19 *17 gain-of-function allele bleeding risks in long-term dual antiplatelet therapy.",
        "impact": "Excessive active metabolite exposure and bleeding risk",
        "study": "Long-term DAPT observational registry stratified by *17",
        "why_it_matters": "Ultra-rapid metabolizers may experience excessive active metabolite exposure and bleeding risk without superior anti-ischemic benefit.",
        "priority": "medium"
      }
    ],
    "hypotheses": [
      {
        "hypothesis": "Co-inhibition of CES1 will shunt clopidogrel metabolism toward the CYP bioactivation pathway, elevating active metabolite exposure in CYP2C19 extensive/intermediate metabolizers.",
        "test": "Phase 1 clinical PK study evaluating active metabolite AUC with and without selective CES1 inhibition",
        "criterion": "Statistically significant (>30%) increase in active metabolite AUC0-24h",
        "rationale": "Because 85% of parent drug is cleared via CES1 hydrolysis, suppressing this pathway increases the substrate pool available for CYP-mediated oxidation.",
        "experiment": "Conduct in vitro human hepatocyte metabolism studies with selective CES1 inhibitors followed by a Phase 1 clinical PK study evaluating active metabolite AUC with and without CES1 inhibition."
      }
    ],
    "risk_register": [
      {
        "risk": "Therapeutic failure and stent thrombosis in CYP2C19 poor metabolizers treated with standard dosing.",
        "likelihood": "high",
        "impact": "high",
        "mitigation": "Implement rapid point-of-care CYP2C19 pharmacogenomic testing or switch high-risk ACS patients to non-CYP2C19-dependent agents (prasugrel or ticagrelor)."
      },
      {
        "risk": "Attenuated antiplatelet efficacy caused by over-the-counter co-prescribing of CYP2C19-inhibiting proton pump inhibitors.",
        "likelihood": "high",
        "impact": "high",
        "mitigation": "Enforce clinical decision support alerts advocating for non-inhibitory gastroprotective options such as pantoprazole, rabeprazole, or H2-receptor antagonists."
      }
    ],
    "development_considerations": [
      "Integration of rapid CYP2C19 genotype-guided algorithms into acute coronary syndrome clinical care pathways to optimize P2Y12 inhibitor selection.",
      "Formulation or fixed-dose evaluation with non-inhibitory gastroprotective agents to minimize GI bleeding risk without compromising CYP2C19 bioactivation."
    ],
    "next_steps": [
      {
        "activity": "Update clinical decision support rules within electronic health record systems to flag CYP2C19 drug-gene and drug-drug interaction risks for clopidogrel.",
        "action": "Update clinical decision support rules within electronic health record systems to flag CYP2C19 drug-gene and drug-drug interaction risks for clopidogrel.",
        "owner": "Director of Clinical Pharmacology",
        "timing": "Q2 2025",
        "priority": "High"
      },
      {
        "activity": "Execute a pooled pharmacogenomic analysis evaluating the composite impact of CES1 and CYP2C19 alleles on active metabolite exposure and clinical outcomes.",
        "action": "Execute a pooled pharmacogenomic analysis evaluating the composite impact of CES1 and CYP2C19 alleles on active metabolite exposure and clinical outcomes.",
        "owner": "Lead Pharmacogenomic Scientist",
        "timing": "Q3 2025",
        "priority": "High"
      }
    ]
  }
};
