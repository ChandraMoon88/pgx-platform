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
