/**
 * Clinical Indications, Evidence Levels, and Guideline Organizations
 * Derived from Indications.docx clinical specification
 */

export const CLINICAL_SPECIALIZATIONS = [
  {
    specialization: "Anti-cancer",
    indications: [
      { code: "BC", name: "Breast Cancer" },
      { code: "CRC", name: "Colorectal Cancer" },
      { code: "NSCLC", name: "Non-Small Cell Lung Cancer" },
      { code: "CML", name: "Chronic Myeloid Leukemia" },
      { code: "AML", name: "Acute Myeloid Leukemia" },
      { code: "PC", name: "Prostate Cancer" },
    ],
  },
  {
    specialization: "Cardiovascular",
    indications: [
      { code: "ACS", name: "Acute Coronary Syndrome" },
      { code: "Post-PCI", name: "After Percutaneous Coronary Intervention" },
      { code: "AF", name: "Atrial Fibrillation" },
      { code: "VTE", name: "Venous Thromboembolism" },
      { code: "HTN", name: "Hypertension" },
      { code: "HF", name: "Heart Failure" },
    ],
  },
  {
    specialization: "Diabetes",
    indications: [
      { code: "T1DM", name: "Type 1 Diabetes Mellitus" },
      { code: "T2DM", name: "Type 2 Diabetes Mellitus" },
      { code: "GDM", name: "Gestational Diabetes Mellitus" },
    ],
  },
  {
    specialization: "Immunosuppressant",
    indications: [
      { code: "Organ-Tx", name: "Organ Transplantation" },
      { code: "GVHD", name: "Graft-versus-Host Disease" },
      { code: "Autoimmune", name: "Autoimmune Disease" },
    ],
  },
  {
    specialization: "Infections",
    indications: [
      { code: "TB", name: "Tuberculosis" },
      { code: "HIV", name: "HIV Infection" },
      { code: "HCV", name: "Hepatitis C Infection" },
      { code: "Malaria", name: "Malaria" },
    ],
  },
  {
    specialization: "Neurological",
    indications: [
      { code: "Epilepsy", name: "Epilepsy / Seizure Disorders" },
      { code: "PD", name: "Parkinson’s Disease" },
      { code: "AD", name: "Alzheimer’s Disease" },
      { code: "MS", name: "Multiple Sclerosis" },
    ],
  },
  {
    specialization: "Pain Management",
    indications: [
      { code: "AP", name: "Acute Pain" },
      { code: "CP", name: "Chronic Pain" },
      { code: "NP", name: "Neuropathic Pain" },
    ],
  },
  {
    specialization: "Psychiatric",
    indications: [
      { code: "MDD", name: "Major Depressive Disorder" },
      { code: "GAD", name: "Generalized Anxiety Disorder" },
      { code: "BD", name: "Bipolar Disorder" },
      { code: "Schizophrenia", name: "Schizophrenia Spectrum Disorder" },
    ],
  },
  {
    specialization: "Rheumatology",
    indications: [
      { code: "RA", name: "Rheumatoid Arthritis" },
      { code: "SLE", name: "Systemic Lupus Erythematosus" },
      { code: "PsA", name: "Psoriatic Arthritis" },
    ],
  },
  {
    specialization: "Gastrointestinal",
    indications: [
      { code: "GERD", name: "Gastroesophageal Reflux Disease" },
      { code: "PUD", name: "Peptic Ulcer Disease" },
      { code: "IBD", name: "Inflammatory Bowel Disease" },
    ],
  },
  {
    specialization: "Other",
    indications: [
      { code: "Asthma", name: "Asthma" },
      { code: "COPD", name: "Chronic Obstructive Pulmonary Disease" },
      { code: "CKD", name: "Chronic Kidney Disease" },
      { code: "Hypothyroidism", name: "Underactive Thyroid" },
    ],
  },
  {
    specialization: "Urology",
    indications: [
      { code: "BPH", name: "Benign Prostatic Hyperplasia" },
      { code: "ED", name: "Erectile Dysfunction" },
      { code: "OAB", name: "Overactive Bladder" },
    ],
  },
];

export const EVIDENCE_LEVELS = [
  { id: "1A", label: "Level 1A", desc: "High-grade clinical guideline recommendation with extensive clinical evidence" },
  { id: "1B", label: "Level 1B", desc: "High-grade guideline recommendation with strong replication evidence" },
  { id: "2A", label: "Level 2A", desc: "Moderate-grade evidence with known PGx association" },
  { id: "2B", label: "Level 2B", desc: "Moderate-grade evidence with preliminary clinical association" },
  { id: "3", label: "Level 3", desc: "Low-grade preliminary association without formal guideline consensus" },
  { id: "4", label: "Level 4", desc: "In vitro, case study, or non-replicated association" },
];

export const GUIDELINE_ORGANIZATIONS = [
  { abbreviation: "CPIC", name: "Clinical Pharmacogenetics Implementation Consortium" },
  { abbreviation: "DPWG", name: "Dutch Pharmacogenetics Working Group" },
  { abbreviation: "CPNDS", name: "Canadian Pharmacogenomics Network for Drug Safety" },
  { abbreviation: "RNPGx", name: "French National Network of Pharmacogenetics" },
  { abbreviation: "FDA", name: "U.S. Food and Drug Administration" },
  { abbreviation: "AMP", name: "Association for Molecular Pathology" },
  { abbreviation: "Other sources", name: "Other Professional Organizations" },
];

export const SAMPLE_PGX_DEMO_CASES = [
  {
    id: "TECTUM-DEMO-001",
    name: "Aarav Mehta",
    age: 58,
    sex: "Male",
    specialization: "Cardiovascular",
    indicationCode: "ACS",
    indicationName: "Acute Coronary Syndrome / Post-PCI",
    comorbidities: ["Hypertension", "Type 2 Diabetes"],
    primaryDrug: "Clopidogrel",
    prescribedDose: "75 mg OD",
    drugClass: "Antiplatelet (P2Y12 inhibitor prodrug)",
    targetGene: "CYP2C19",
    genotype: "*2/*2",
    phenotype: "Poor Metabolizer",
    evidenceLevel: "Level 1A",
    guidelineSource: "CPIC",
    recommendation: "Avoid clopidogrel. Consider alternative antiplatelet (prasugrel or ticagrelor) if not contraindicated.",
    urgencyTier: "STAT",
  },
  {
    id: "TECTUM-DEMO-002",
    name: "Elena Rostova",
    age: 62,
    sex: "Female",
    specialization: "Anti-cancer",
    indicationCode: "CRC",
    indicationName: "Colorectal Cancer",
    comorbidities: ["Stage III Adenocarcinoma"],
    primaryDrug: "Capecitabine",
    prescribedDose: "1250 mg/m² BID",
    drugClass: "Fluoropyrimidine antimetabolite",
    targetGene: "DPYD",
    genotype: "*2A/*1",
    phenotype: "Intermediate Metabolizer",
    evidenceLevel: "Level 1A",
    guidelineSource: "CPIC / DPWG",
    recommendation: "Reduce initial dose by 50% or choose alternative to prevent fatal fluoropyrimidine toxicity.",
    urgencyTier: "STAT",
  },
  {
    id: "TECTUM-DEMO-003",
    name: "Robert MacIntyre",
    age: 67,
    sex: "Male",
    specialization: "Cardiovascular",
    indicationCode: "HTN",
    indicationName: "Hypercholesterolemia / ASCVD Prevention",
    comorbidities: ["CAD", "Previous Myopathy"],
    primaryDrug: "Simvastatin",
    prescribedDose: "40 mg QHS",
    drugClass: "HMG-CoA Reductase Inhibitor (Statin)",
    targetGene: "SLCO1B1",
    genotype: "*5/*5",
    phenotype: "Poor Function (High Myopathy Risk)",
    evidenceLevel: "Level 1A",
    guidelineSource: "CPIC",
    recommendation: "Prescribe lower dose or switch to pravastatin or rosuvastatin.",
    urgencyTier: "ROUTINE",
  },
];
