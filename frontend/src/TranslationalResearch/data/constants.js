export const MODALITIES = [
  "Small molecule",
  "Monoclonal antibody (mAb)",
  "Antibody-drug conjugate (ADC)",
  "Bispecific / Multispecific antibody",
  "Targeted protein degrader (PROTAC/Molecular Glue)",
  "Peptide / Peptidomimetic",
  "Antisense oligonucleotide (ASO)",
  "Small interfering RNA (siRNA)",
  "mRNA therapeutic",
  "Gene therapy (AAV/Lenti)",
  "Cell therapy (CAR-T/TCR)",
  "Recombinant protein / Enzyme replacement"
];

export const DEVELOPMENT_STAGES = [
  "Target discovery & validation",
  "Hit identification & screening",
  "Lead optimization",
  "Candidate nomination (PCC)",
  "IND-enabling / GLP nonclinical",
  "Phase 1 (FIH / SAD-MAD)",
  "Phase 2a (Proof-of-Concept)",
  "Phase 2b (Dose-ranging)",
  "Phase 3 (Pivotal / Confirmatory)",
  "NDA / BLA / MAA filing",
  "Post-marketing / Life-cycle management"
];

export const THERAPEUTIC_AREAS = [
  "Oncology & Hematology",
  "Cardiovascular & Metabolic",
  "Immunology & Inflammation",
  "Neuroscience & CNS",
  "Infectious Diseases & Virology",
  "Rare & Genetic Diseases",
  "Respiratory & Pulmonary",
  "Gastroenterology & Hepatology",
  "Dermatology & Rheumatology",
  "Ophthalmology",
  "Urology & Nephrology"
];

export const MODES_OF_ACTION = [
  "Receptor antagonist",
  "Receptor agonist",
  "Enzyme inhibitor (Reversible)",
  "Enzyme inhibitor (Covalent / Irreversible)",
  "Allosteric modulator (PAM / NAM)",
  "Ion channel blocker",
  "Ion channel opener / potentiator",
  "Transporter inhibitor",
  "Targeted protein degrader",
  "Neutralizing antibody / Ligand trap",
  "Immune checkpoint inhibitor",
  "Antisense mRNA degradation (RNase H)",
  "RNA translation blockade"
];

export const ROUTES = [
  "Oral (PO)",
  "Intravenous (IV) bolus",
  "Intravenous (IV) infusion",
  "Subcutaneous (SC)",
  "Intramuscular (IM)",
  "Inhalation (oral / nasal)",
  "Topical / Transdermal",
  "Intrathecal (IT)",
  "Intravitreal / Ophthalmic",
  "Sublingual / Buccal"
];

export const DOSAGE_FORMS = [
  "Immediate-release tablet",
  "Extended-release tablet",
  "Hard gelatin capsule",
  "Soft gelatin capsule",
  "Oral solution / suspension",
  "Lyophilized vial for reconstitution (IV/SC)",
  "Aqueous solution in vial / prefilled syringe",
  "Metered-dose inhaler (MDI)",
  "Dry powder inhaler (DPI)",
  "Topical cream / ointment"
];

export const FREQUENCIES = [
  "Once daily (QD)",
  "Twice daily (BID)",
  "Three times daily (TID)",
  "Four times daily (QID)",
  "Every other day (QOD)",
  "Once weekly (QW)",
  "Every 2 weeks (Q2W)",
  "Every 3 weeks (Q3W)",
  "Once monthly (Q4W / Q28D)",
  "Single dose",
  "PRN (as needed)"
];

export const ENZYMES = [
  "CYP1A2",
  "CYP2A6",
  "CYP2B6",
  "CYP2C8",
  "CYP2C9",
  "CYP2C19",
  "CYP2D6",
  "CYP2E1",
  "CYP3A4",
  "CYP3A5",
  "CYP4F2",
  "UGT1A1",
  "UGT1A4",
  "UGT1A9",
  "UGT2B7",
  "UGT2B15",
  "DPYD",
  "TPMT",
  "NUDT15",
  "CES1",
  "CES2",
  "FMO3",
  "SULT1A1"
];

export const TRANSPORTERS = [
  "P-gp (MDR1 / ABCB1)",
  "BCRP (ABCG2)",
  "OATP1B1 (SLCO1B1)",
  "OATP1B3 (SLCO1B3)",
  "OAT1 (SLC22A6)",
  "OAT3 (SLC22A8)",
  "OCT1 (SLC22A1)",
  "OCT2 (SLC22A2)",
  "MATE1 (SLC47A1)",
  "MATE2-K (SLC47A2)",
  "BSEP (ABCB11)",
  "MRP2 (ABCC2)",
  "NTCP (SLC10A1)"
];

export const REGULATORY_AUTHORITIES = [
  "US FDA (United States)",
  "EMA (European Union)",
  "PMDA (Japan)",
  "NMPA (China)",
  "MHRA (United Kingdom)",
  "Health Canada (Canada)",
  "TGA (Australia)",
  "Swissmedic (Switzerland)",
  "CDSCO (India)"
];

export const ANCESTRY_GROUPS = [
  "European / Caucasian",
  "African / African American",
  "East Asian (Chinese, Japanese, Korean)",
  "South Asian (Indian, Pakistani, Bangladeshi)",
  "Latino / Admixed American",
  "Middle Eastern / North African",
  "Indigenous / Oceanian",
  "Global / Admixed Cohort"
];

export const PGX_GENES = [
  "CYP2D6",
  "CYP2C19",
  "CYP2C9",
  "CYP3A5",
  "CYP2B6",
  "SLCO1B1",
  "DPYD",
  "TPMT",
  "NUDT15",
  "VKORC1",
  "HLA-B*57:01",
  "HLA-B*15:02",
  "HLA-B*58:01",
  "HLA-A*31:01",
  "G6PD",
  "UGT1A1",
  "CYP4F2",
  "IFNL3"
];

export const SPECIES_LIST = [
  { name: "Human", km: 37, bsaWeightKg: 60 },
  { name: "Mouse (CD-1 / C57BL6)", km: 3, bsaWeightKg: 0.02 },
  { name: "Rat (Sprague-Dawley / Wistar)", km: 6, bsaWeightKg: 0.15 },
  { name: "Dog (Beagle)", km: 20, bsaWeightKg: 10 },
  { name: "Cynomolgus monkey", km: 12, bsaWeightKg: 3 },
  { name: "Rhesus macaque", km: 12, bsaWeightKg: 3 },
  { name: "Minipig (Göttingen)", km: 35, bsaWeightKg: 20 },
  { name: "Rabbit (New Zealand White)", km: 12, bsaWeightKg: 1.8 }
];

export const ORGAN_SYSTEMS = [
  "Cardiovascular (QT/Arrhythmia/BP/Inotropy)",
  "Central Nervous System (Sedation/Seizure/Cognition)",
  "Hepatic & Hepatobiliary (DILI/Cholestasis/Steatosis)",
  "Renal & Urinary (Glomerular/Tubular/Crystal)",
  "Gastrointestinal (Erosion/Ulcer/Motility)",
  "Hematologic & Bone Marrow (Cytopenia/Hemolysis)",
  "Respiratory & Pulmonary (Bronchospasm/Fibrosis)",
  "Immune & Lymphatic (Immunogenicity/Suppression)",
  "Endocrine & Metabolic (Thyroid/Adrenal/Glucose)",
  "Dermatologic & Cutaneous (Rash/SJS/TEN/Phototox)",
  "Musculoskeletal & Cartilage (Myopathy/Tendinopathy)",
  "Reproductive & Teratogenicity (Embryofetal/Fertility)",
  "Ocular & Visual (Corneal/Retinal/Cataract)"
];

export const DATA_SOURCE_TAGS = [
  "Measured in-house",
  "Measured at CRO",
  "Literature",
  "Predicted (in silico)",
  "Estimated",
  "Unknown"
];

export const CONFIDENCE_LEVELS = [
  "High",
  "Medium",
  "Low"
];

export function calculateLipinskiViolations({ mw, logP, hbd, hba }) {
  let violations = 0;
  const reasons = [];
  if (mw && Number(mw) > 500) {
    violations++;
    reasons.push("MW > 500 Da");
  }
  if (logP && Number(logP) > 5) {
    violations++;
    reasons.push("logP > 5");
  }
  if (hbd && Number(hbd) > 5) {
    violations++;
    reasons.push("H-bond donors > 5");
  }
  if (hba && Number(hba) > 10) {
    violations++;
    reasons.push("H-bond acceptors > 10");
  }
  return { violations, reasons, complies: violations <= 1 };
}

export function calculateLigandEfficiency(ic50uM, heavyAtoms) {
  if (!ic50uM || !heavyAtoms || Number(heavyAtoms) <= 0 || Number(ic50uM) <= 0) return null;
  const ic50M = Number(ic50uM) * 1e-6;
  const pIC50 = -Math.log10(ic50M);
  const deltaG = 1.37 * pIC50;
  const le = deltaG / Number(heavyAtoms);
  return {
    pIC50: Number(pIC50.toFixed(2)),
    le: Number(le.toFixed(2))
  };
}

export function calculateLLE(ic50uM, logP) {
  if (!ic50uM || logP === undefined || logP === null || Number(ic50uM) <= 0) return null;
  const ic50M = Number(ic50uM) * 1e-6;
  const pIC50 = -Math.log10(ic50M);
  const lle = pIC50 - Number(logP);
  return Number(lle.toFixed(2));
}

export function calculateDdiR1(iMaxUnbounduM, kiMicromolar) {
  if (!iMaxUnbounduM || !kiMicromolar || Number(kiMicromolar) <= 0) return null;
  const r1 = 1 + (Number(iMaxUnbounduM) / Number(kiMicromolar));
  return Number(r1.toFixed(3));
}

export function calculateDdiIgut(doseMg) {
  if (!doseMg || Number(doseMg) <= 0) return null;
  return Number((Number(doseMg) / 250).toFixed(4));
}

export function calculateFihDose({ animalNoaelMgKg, animalSpeciesName, safetyFactor = 10, mabelMgKg = null }) {
  if (!animalNoaelMgKg || Number(animalNoaelMgKg) <= 0) return null;
  const animal = SPECIES_LIST.find((s) => s.name.toLowerCase().includes((animalSpeciesName || "").toLowerCase())) || SPECIES_LIST[2];
  const humanKm = 37;
  const hed = Number(animalNoaelMgKg) * (animal.km / humanKm);
  const mrsd = hed / (Number(safetyFactor) || 10);
  const recommendedDoseMg = mrsd * 60;
  const mabelDoseMg = mabelMgKg ? Number(mabelMgKg) * 60 : null;
  const finalStartingDoseMg = mabelDoseMg && mabelDoseMg < recommendedDoseMg ? mabelDoseMg : recommendedDoseMg;

  return {
    hedMgKg: Number(hed.toFixed(3)),
    mrsdMgKg: Number(mrsd.toFixed(3)),
    recommendedTotalMg: Number(recommendedDoseMg.toFixed(2)),
    mabelTotalMg: mabelDoseMg ? Number(mabelDoseMg.toFixed(2)) : null,
    finalStartingDoseMg: Number(finalStartingDoseMg.toFixed(2)),
    animalKm: animal.km,
    humanKm,
    isMabelLimiting: Boolean(mabelDoseMg && mabelDoseMg < recommendedDoseMg)
  };
}

export function calculateAccumulationRatio(halfLifeHours, tauHours) {
  if (!halfLifeHours || !tauHours || Number(halfLifeHours) <= 0 || Number(tauHours) <= 0) return null;
  const ke = Math.LN2 / Number(halfLifeHours);
  const r = 1 / (1 - Math.exp(-ke * Number(tauHours)));
  return Number(r.toFixed(2));
}

