// Bibliography/methodology constants moved out of the legacy
// translationalDirectoryData carrier (Round 5 Step 1) so canonical
// report routes and exports never import allowlisted legacy files.
// translationalDirectoryData re-exports these for legacy screens.

export const METHODOLOGY_AND_SCOPE = {
  intro: "Testing was performed via targeted genomic profiling translated into Star (*) Alleles and functional metabolizer phenotypes in accordance with CPIC (Clinical Pharmacogenetics Implementation Consortium), DPWG (Dutch Pharmacogenetics Working Group), and FDA Biomarker standards.",
  limitations: [
    {
      title: "Genotype-Guided Decision Support Only",
      text: "This report provides genotype-guided decision support only and does NOT replace independent clinical judgment, comprehensive clinical history, or therapeutic drug monitoring."
    },
    {
      title: "Targeted Star Alleles Only",
      text: "Assays detect only the specific, pre-defined star (*) alleles interrogated by the panel. Undetected rare variants, novel alleles, and copy number variations (CNVs) outside the targeted loci are not characterized."
    },
    {
      title: "Phenoconversion & Non-Genetic Modulators",
      text: "Germline genotype does not reflect phenoconversion induced by strong CYP inhibitors/inducers, hepatic or renal impairment, advanced age, or nutritional status. Dosing must integrate organ function and concurrent medications."
    }
  ],
  cpicLevels: [
    { level: "CPIC Level A", desc: "High prescribing actionability. Genetic information should be used to change prescribing of the affected drug." },
    { level: "CPIC Level B", desc: "Moderate actionability. Alternative therapies or dosing adjustments are reasonable based on genotype." },
    { level: "CPIC Level C/D", desc: "Informational / emerging evidence. Testing not required for standard prescribing without clinical indication." }
  ]
};

export const PEER_REVIEWED_REFERENCES = [
  {
    id: "[1]",
    citation: "Lee CR, Luzum JA, Sangkuhl K, Gammal RS, Sabatine MS, Stein CM, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for CYP2C19 Genotype and Clopidogrel Therapy: 2022 Update. Clin Pharmacol Ther. 2022;112(5):959-967. PMID: 35034351"
  },
  {
    id: "[2]",
    citation: "Johnson JA, Caudle KE, Gong L, Whirl-Carrillo M, Stein CM, Scott SA, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for Pharmacogenetics-Guided Warfarin Dosing: 2017 Update. Clin Pharmacol Ther. 2017;102(3):397-404. PMID: 28198005"
  },
  {
    id: "[3]",
    citation: "Cooper-DeHoff RM, Niemi M, Ramsey LB, Luzum JA, Tuteja S, Cavallari LH, et al. The Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for SLCO1B1, ABCG2, and CYP2C9 Genotypes and Statin-Associated Musculoskeletal Symptoms. Clin Pharmacol Ther. 2022;111(5):1007-1021. PMID: 35152405"
  },
  {
    id: "[4]",
    citation: "Amstutz U, Henricks LM, Offer SM, Barbarino J, Schellens JHM, Swen JJ, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for Dihydropyrimidine Dehydrogenase Genotype and Fluoropyrimidine Dosing: 2017 Update. Clin Pharmacol Ther. 2018;103(2):210-216. PMID: 29152729"
  },
  {
    id: "[5]",
    citation: "Relling MV, Schwab M, Whirl-Carrillo M, Suarez-Kurtz G, Pui CH, Stein CM, et al. Clinical Pharmacogenetics Implementation Consortium (CPIC) Guideline for Thiopurine Methyltransferase and Nudix Hydrolase 15 Genotypes and Thiopurine Dosing. Clin Pharmacol Ther. 2019;105(5):1095-1105. PMID: 30447069"
  }
];

export const TERMINOLOGY_GLOSSARY = [
  {
    term: "rsID (Reference SNP cluster ID) (rs#)",
    definition: "A unique accession identifier assigned by the NCBI dbSNP database to a specific single nucleotide variation in the human genome. Clinical context: Used internationally to unambiguously map genetic test markers across research databases and clinical laboratory instruments."
  },
  {
    term: "Genotype Codes (0, 1, 2)",
    definition: "A numeric representation of variant allele copy number. 0 = Wild-type / Homozygous reference (no mutant alleles); 1 = Heterozygous (one reference, one alternate mutant allele); 2 = Homozygous mutant / alternate (two copies of the risk/variant allele). Clinical context: Standard data exchange format used in bioinformatics pipelines, array genotyping, and automated pharmacogenomic clinical decision engines."
  },
  {
    term: "Star (*) Allele Nomenclature (* Allele)",
    definition: "The international standardization system developed by the Pharmacogene Variation (PharmVar) Consortium to name polymorphic haplotypes in pharmacogenes. *1 conventionally designates the wild-type, fully functional reference allele, whereas numbered stars (*2, *3, etc.) denote defined variants conferring reduced, loss-of-function, or increased activity. Clinical context: Allows concise recording of complex multi-SNP alleles (e.g., CYP2C19*2, CYP2D6*4)."
  }
];
