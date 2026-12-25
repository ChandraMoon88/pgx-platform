// Runtime client catalog cache hydrated strictly from authenticated
// /api/pgx/catalog-metadata responses (backed by PostgreSQL).
// Contains ZERO hardcoded drugs, genes, alleles, or patient/demo cases.

export const KNOWN_DRUG_GENE_LOOKUP = [];
export const ALLOWED_ALLELES_BY_GENE = {};
export const METABOLIZER_PHENOTYPES = [];
export const DRUG_TO_GENE_PRESETS = [];
export const DEFAULT_ORGANIZATION_CASES = [];

export function hydrateDrugToGeneCatalog(payload = {}) {
  if (Array.isArray(payload.known_drug_gene_lookup)) {
    KNOWN_DRUG_GENE_LOOKUP.splice(0, KNOWN_DRUG_GENE_LOOKUP.length, ...payload.known_drug_gene_lookup);
  }
  if (payload.allowed_alleles_by_gene && typeof payload.allowed_alleles_by_gene === "object") {
    Object.keys(ALLOWED_ALLELES_BY_GENE).forEach((k) => delete ALLOWED_ALLELES_BY_GENE[k]);
    Object.assign(ALLOWED_ALLELES_BY_GENE, payload.allowed_alleles_by_gene);
  }
  if (Array.isArray(payload.metabolizer_phenotypes)) {
    METABOLIZER_PHENOTYPES.splice(0, METABOLIZER_PHENOTYPES.length, ...payload.metabolizer_phenotypes);
  }
  if (Array.isArray(payload.drug_to_gene_presets)) {
    DRUG_TO_GENE_PRESETS.splice(0, DRUG_TO_GENE_PRESETS.length, ...payload.drug_to_gene_presets);
  }
}

export function validateAlleleForGene(gene, allele) {
  const allowed = Array.isArray(ALLOWED_ALLELES_BY_GENE[gene]) ? ALLOWED_ALLELES_BY_GENE[gene] : [];
  if (!allele || !allele.trim()) return { valid: false, message: "Allele is required", allowed };
  const clean = allele.trim();
  if (allowed.length === 0) {
    return { valid: true, message: "", allowed };
  }
  const normalized = clean.toLowerCase();
  const matched = allowed.some((a) => String(a).toLowerCase() === normalized);
  return {
    valid: matched,
    message: matched ? "" : `Allele '${clean}' is not in the configured ${gene} panel.`,
    allowed,
  };
}

export function derivePredictedActivity(phenotype) {
  const p = String(phenotype || "").toLowerCase();
  if (p.includes("poor")) return "0.0 (No/Severely Reduced Activity)";
  if (p.includes("intermediate") || p.includes("decreased")) return "0.5 - 1.0 (Decreased Activity)";
  if (p.includes("ultrarapid")) return "> 2.0 (Increased Activity)";
  if (p.includes("rapid")) return "1.5 - 2.0 (Increased Activity)";
  if (p.includes("normal")) return "1.0 - 2.0 (Normal Activity)";
  return "Unknown";
}

export function deriveClinicalDecision(drugName, gene, genotype, phenotype) {
  return {
    drugName: drugName || "",
    gene: gene || "",
    genotype: genotype || "",
    phenotype: phenotype || "",
    recommendation: "PENDING SERVER EVALUATION",
    action: "Run authenticated server PGx analysis to retrieve database-backed guideline guidance.",
    evidenceLevel: "",
    source: "database_required",
  };
}

export function screenDrugAgainstPGx(drugName) {
  const raw = String(drugName || "").trim();
  const lower = raw.toLowerCase();
  const hit = KNOWN_DRUG_GENE_LOOKUP.find(
    (item) =>
      String(item.drugName || "").toLowerCase() === lower ||
      (item.match && lower.includes(String(item.match).toLowerCase()))
  );
  if (hit) {
    return {
      ...hit,
      drugName: raw || hit.drugName,
      screened: true,
    };
  }
  return {
    drugName: raw,
    primaryGene: null,
    secondaryGenes: [],
    drugClass: "",
    therapeuticArea: "",
    screened: false,
  };
}

const STORAGE_KEY = "pgx_cds_cases_v1";

export function loadCdsCases() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCdsCases(cases) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.isArray(cases) ? cases : []));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}
