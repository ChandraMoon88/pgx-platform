import { getReasonCodeDetails } from "../../i18n/reasonCodes";

export const REPORT_DISCLAIMER = {
  title: "Disclaimer and Other Information",
  sections: [
    {
      heading: "Purpose of this report",
      body: "This report is for clinical decision support, research, and informational purposes only. It is NOT clinically validated laboratory output and does not replace independent professional medical advice, clinical diagnosis, or prescribing judgment.",
    },
    {
      heading: "Data sources & provenance status",
      body: "Reference rule annotations summarize curated drug-gene guidance derived internally from public pharmacogenomic resources (CPIC, DPWG, PharmGKB, FDA Labels). Authoritative guideline release version numbers and effective dates must be verified against current accredited clinical sources prior to clinical action.",
    },
    {
      heading: "Limits of the science",
      paragraphs: [
        "Pharmacogenomics is a rapidly evolving medical science; star-allele definitions and clinical interpretations change as new evidence is published.",
        "An individual's response to medication depends on multiple clinical factors beyond the assayed SNPs, including copy-number variation (e.g., CYP2D6 *5 deletions or *1xN duplications), repeat polymorphisms (e.g., UGT1A1*28), concomitant medications (phenoconversion), hepatic/renal function, age, and comorbidities.",
        "Untested, incomplete, or uncurated drugs and genes are reported explicitly and are NEVER assumed to carry a normal (*1/*1) metabolizer status or standard dosing recommendation.",
      ],
    },
    {
      heading: "Limits of the recommendations",
      paragraphs: [
        "Decision-support outputs require verified clinical laboratory genotype data and review by the treating clinician.",
        "Healthcare professionals must exercise independent clinical judgment, reviewing the patient's full medical history, organ function, and active prescriptions before altering therapy.",
      ],
    },
    {
      heading: "Liability & Platform Terms",
      paragraphs: [
        "To the fullest extent permitted by applicable law, the developers and providers of this software are not liable for direct, indirect, or consequential harm arising from unverified clinical use of these outputs.",
        "Therapeutic decisions remain the sole professional responsibility of the attending clinician.",
      ],
    },
  ],
};

export function getReportDataQualityNote(analysis = {}) {
  const warnings = Array.isArray(analysis.warnings) ? analysis.warnings : [];
  const validationErrors = Array.isArray(analysis.validation_errors)
    ? analysis.validation_errors
    : [];
  const conventionUnverified = analysis.dosage_convention?.source_file_verified === false;

  if (!warnings.length && !validationErrors.length && !conventionUnverified) return "";

  return "No PGx-specific recommendation is available for some medicines in this report. This does not imply a normal drug response.";
}

export function formatRecommendation(value) {
  return getRecommendationDetails(value).fullText;
}

export const WITHHELD_NEUTRAL_STYLE = {
  textColor: "#334155",
  bgColor: "#F1F5F9",
  borderColor: "#CBD5E1",
};

export function getRecommendationDetails(value) {
  const rec = String(value || "").trim().toUpperCase();
  if (rec.includes("PHASE REQUIRED") || rec.includes("PHASE_REQUIRED")) {
    return {
      key: "PHASE_REQUIRED",
      label: "PHASE REQUIRED",
      symbol: "?",
      fullText: "Phase required",
      type: "phase_required",
      category: "unavailable",
      ...WITHHELD_NEUTRAL_STYLE,
    };
  }
  if (rec.includes("ORIENTATION UNVERIFIED") || rec.includes("ORIENTATION_UNVERIFIED")) {
    return {
      key: "ORIENTATION_UNVERIFIED",
      label: "ORIENTATION UNVERIFIED",
      symbol: "?",
      fullText: "Orientation unverified",
      type: "orientation_unverified",
      category: "unavailable",
      ...WITHHELD_NEUTRAL_STYLE,
    };
  }
  if (rec.includes("NOT ASSAYABLE")) {
    return {
      key: "NOT_ASSAYABLE_FROM_SNP_DOSAGE",
      label: "NOT ASSAYABLE FROM SNP DOSAGE",
      symbol: "—",
      fullText: "Not assayable from SNP dosage",
      type: "not_assayable_from_snp_dosage",
      category: "unavailable",
      ...WITHHELD_NEUTRAL_STYLE,
    };
  }
  if (rec.includes("TARGETED TESTING NEEDED")) {
    return {
      key: "TARGETED_TESTING_NEEDED",
      label: "TARGETED TESTING NEEDED",
      symbol: "?",
      fullText: "Targeted testing needed",
      type: "targeted_testing_needed",
      category: "unavailable",
      ...WITHHELD_NEUTRAL_STYLE,
    };
  }
  if (rec === "INFORMATIONAL" || rec.includes("INFORMATIONAL")) {
    return {
      key: "INFORMATIONAL",
      label: "INFORMATIONAL",
      symbol: "i",
      fullText: "Informational only",
      type: "informational",
      category: "informative",
      ...WITHHELD_NEUTRAL_STYLE,
    };
  }
  if (rec === "NOT ASSESSED" || rec === "NOT_ASSESSED") {
    return {
      key: "NOT_ASSESSED",
      label: "NOT ASSESSED",
      symbol: "—",
      fullText: "Not assessed",
      type: "not_assessed",
      category: "unavailable",
      ...WITHHELD_NEUTRAL_STYLE,
    };
  }
  if (!rec || rec === "NOT TESTED" || rec.includes("NOT_TESTED") || rec.includes("UNAVAILABLE")) {
    return {
      key: "NOT_ASSESSED",
      label: "NOT ASSESSED",
      symbol: "—",
      fullText: "Not assessed",
      type: "not_assessed",
      category: "unavailable",
      ...WITHHELD_NEUTRAL_STYLE,
    };
  }
  if (rec.includes("INCOMPLETE") || rec.includes("PARTIAL")) {
    return {
      key: "INCOMPLETE",
      label: "INCOMPLETE",
      symbol: "?",
      fullText: "Incomplete",
      type: "incomplete",
      category: "unavailable",
      ...WITHHELD_NEUTRAL_STYLE,
    };
  }
  if (rec.includes("LACK") || rec.includes("INEFFIC") || rec.includes("EFFICACY")) {
    return {
      key: "INEFFICACY",
      label: "LACK OF EFFICACY",
      symbol: "Ø",
      fullText: "LACK OF EFFICACY Ø",
      type: "lack_of_efficacy",
      category: "actionable_major",
      textColor: "#991B1B",
      bgColor: "#FEE2E2",
      borderColor: "#DC2626",
    };
  }
  if (rec.includes("TOXIC") || rec.includes("SAFETY") || rec === "RED" || /\bRED\b/.test(rec)) {
    return {
      key: "TOXICITY",
      label: "TOXICITY",
      symbol: "⚠",
      fullText: "TOXICITY ⚠",
      type: "toxicity",
      category: "actionable_major",
      textColor: "#991B1B",
      bgColor: "#FEE2E2",
      borderColor: "#DC2626",
    };
  }
  if (rec.includes("REDUC")) {
    return {
      key: "REDUCE",
      label: "REDUCE",
      symbol: "↓",
      fullText: "REDUCE ↓",
      type: "reduce",
      category: "actionable_moderate",
      textColor: "#9A3412",
      bgColor: "#FFEDD5",
      borderColor: "#EA580C",
    };
  }
  if (rec.includes("INCREAS")) {
    return {
      key: "INCREASE",
      label: "INCREASE",
      symbol: "↑",
      fullText: "INCREASE ↑",
      type: "increase",
      category: "actionable_moderate",
      textColor: "#9A3412",
      bgColor: "#FFEDD5",
      borderColor: "#EA580C",
    };
  }
  if (rec === "STANDARD" || rec === "STANDARD ★" || rec.includes("STANDARD") || rec.includes("GREEN") || rec.includes("NO ACTIONABLE")) {
    return {
      key: "STANDARD",
      label: "STANDARD",
      symbol: "★",
      fullText: "STANDARD ★",
      type: "standard",
      category: "standard",
      textColor: "#14532D",
      bgColor: "#DCFCE7",
      borderColor: "#16A34A",
    };
  }
  return {
    key: "NOT_ASSESSED",
    label: "NOT ASSESSED",
    symbol: "—",
    fullText: "Not assessed",
    type: "not_assessed",
    category: "unavailable",
    textColor: "#475569",
    bgColor: "#F1F5F9",
    borderColor: "#94A3B8",
  };
}

export const RECOMMENDATION_KEY_ITEMS = [
  { key: "TOXICITY", label: "Toxicity", symbol: "!", fullText: "Toxicity", textColor: "#991B1B", bgColor: "#FEE2E2", borderColor: "#DC2626" },
  { key: "INEFFICACY", label: "Lack of Efficacy", symbol: "X", fullText: "Lack of Efficacy", textColor: "#991B1B", bgColor: "#FEE2E2", borderColor: "#DC2626" },
  { key: "INCREASE", label: "Increased Dose", symbol: "^", fullText: "Increased Dose", textColor: "#9A3412", bgColor: "#FFEDD5", borderColor: "#EA580C" },
  { key: "REDUCE", label: "Decreased Dose", symbol: "v", fullText: "Decreased Dose", textColor: "#9A3412", bgColor: "#FFEDD5", borderColor: "#EA580C" },
  { key: "STANDARD", label: "Standard", symbol: "*", fullText: "Standard", textColor: "#14532D", bgColor: "#DCFCE7", borderColor: "#16A34A" },
];

export function isActionableRecommendation(value) {
  const details = getRecommendationDetails(value);
  return details.category === "actionable_major" || details.category === "actionable_moderate";
}

export function isVerifiedStandardRecommendation(rowOrValue) {
  if (!rowOrValue) return false;
  if (typeof rowOrValue === "string") {
    return getRecommendationDetails(rowOrValue).type === "standard";
  }
  const recDetails = getRecommendationDetails(rowOrValue.recommendation_key ?? rowOrValue.recommendation ?? rowOrValue.sym ?? "");
  if (recDetails.type !== "standard") return false;
  if (rowOrValue.severity && rowOrValue.severity === "n/a") return false;
  return true;
}

const KEY_SEVERITY_RANK = {
  TOXICITY: 0,
  INEFFICACY: 1,
  INCREASE: 2,
  REDUCE: 2,
  STANDARD: 3,
};

const NON_KEY_STATUS_RANK = {
  ORIENTATION_UNVERIFIED: 5,
  PHASE_REQUIRED: 6,
  INCOMPLETE: 7,
  TARGETED_TESTING_NEEDED: 8,
  NOT_ASSAYABLE_FROM_SNP_DOSAGE: 9,
  INFORMATIONAL: 10,
  NOT_ASSESSED: 11,
};

const NON_KEY_STATUS_LABELS = {
  ORIENTATION_UNVERIFIED: "Orientation unverified",
  PHASE_REQUIRED: "Phase required",
  INCOMPLETE: "Incomplete",
  TARGETED_TESTING_NEEDED: "Targeted testing needed",
  NOT_ASSAYABLE_FROM_SNP_DOSAGE: "Not assayable from SNP dosage",
  INFORMATIONAL: "Informational only",
  NOT_ASSESSED: "Not assessed",
};

export function getNonKeyClinicalStatus(rowOrValue) {
  if (!rowOrValue) return "Not assessed";
  const raw = typeof rowOrValue === "string"
    ? rowOrValue
    : (rowOrValue?.recommendation_key ?? rowOrValue?.recommendation ?? rowOrValue?.sym ?? "");
  const details = getRecommendationDetails(raw);
  if (isRecommendedKeyRow(rowOrValue)) return details.fullText;
  return NON_KEY_STATUS_LABELS[details.key] || details.label || "Not assessed";
}

export function formatWithheldRecommendationLabel(row) {
  if (!row) return "Not assessed";
  const statusLabel = getNonKeyClinicalStatus(row);
  const rawWhy = String(row.whyWithheldPlain || row.why_withheld || "").trim();
  const genesList = Array.isArray(row.genes_involved) && row.genes_involved.length
    ? row.genes_involved.join(", ")
    : String(row.driverGene || row.primary_gene || "").trim();
  if (rawWhy) {
    const lowWhy = rawWhy.toLowerCase();
    const lowStatus = statusLabel.toLowerCase();
    if (lowWhy.startsWith(lowStatus) || (genesList && rawWhy.includes(genesList.split(",")[0].trim()))) {
      return rawWhy;
    }
    return genesList ? `${statusLabel}: ${genesList} — ${rawWhy}` : `${statusLabel}: ${rawWhy}`;
  }
  return genesList ? `${statusLabel}: ${genesList}` : statusLabel;
}

export function getDisplaySeverityForRow(rowOrValue) {
  if (!rowOrValue) return "n/a";
  if (typeof rowOrValue === "object") {
    const resolvedSev = rowOrValue.severity || rowOrValue.matched_rules?.[0]?.severity;
    if (resolvedSev) return resolvedSev;
  }
  return isRecommendedKeyRow(rowOrValue) ? getAccurateSeverityForKeyRow(rowOrValue) : "n/a";
}

export function isRecommendedKeyRow(rowOrValue) {
  if (!rowOrValue) return false;
  const raw = typeof rowOrValue === "string"
    ? rowOrValue
    : (rowOrValue.recommendation_key ?? rowOrValue.recommendation ?? rowOrValue.sym ?? "");
  const details = getRecommendationDetails(raw);
  if (
    details.key === "INEFFICACY" ||
    details.key === "TOXICITY" ||
    details.key === "INCREASE" ||
    details.key === "REDUCE"
  ) {
    return true;
  }
  if (details.key === "STANDARD") {
    return isVerifiedStandardRecommendation(rowOrValue);
  }
  return false;
}

export function getClinicalSeverityOrder(rowOrValue) {
  if (!rowOrValue) return 99;
  const raw = typeof rowOrValue === "string"
    ? rowOrValue
    : (rowOrValue?.recommendation_key ?? rowOrValue?.recommendation ?? rowOrValue?.sym ?? "");
  const details = getRecommendationDetails(raw);
  if (isRecommendedKeyRow(rowOrValue)) {
    const engineSev =
      typeof rowOrValue === "object"
        ? String(rowOrValue?.severity || rowOrValue?.matched_rules?.[0]?.severity || "")
        : "";
    const sevBoost =
      engineSev === "Critical"
        ? -2.0
        : engineSev === "Major"
          ? -0.5
          : engineSev === "Minor"
            ? 0.5
            : 0;
    return (KEY_SEVERITY_RANK[details.key] ?? 4) + sevBoost;
  }
  if (details.key === "STANDARD") return 10;
  return NON_KEY_STATUS_RANK[details.key] ?? 11;
}

export function getAccurateSeverityForKeyRow(rowOrValue) {
  if (typeof rowOrValue === "object") {
    const resolvedSev = rowOrValue?.severity || rowOrValue?.matched_rules?.[0]?.severity;
    if (resolvedSev) return resolvedSev;
  }
  if (isVerifiedStandardRecommendation(rowOrValue)) return "Minimal";
  return "n/a";
}

export function sortRowsByClinicalSeverity(rows = []) {
  return [...rows].sort((a, b) => {
    const rankDiff = getClinicalSeverityOrder(a) - getClinicalSeverityOrder(b);
    if (rankDiff !== 0) return rankDiff;
    const nameA = String(a?.medicine || a?.name || a?.drug || "").toLowerCase();
    const nameB = String(b?.medicine || b?.name || b?.drug || "").toLowerCase();
    return nameA.localeCompare(nameB);
  });
}

export const SECTION_10_2_REASON_CATALOG = {
  NO_RULE_IN_KNOWLEDGE_BASE:
    "No pharmacogenomic dosing guidance exists in this knowledge base for this drug and the panel genes; absence in this knowledge base is not evidence of no pharmacogenomic relevance.",
  RULES_WITHHELD_DRAFT:
    "Draft guidance exists in the active release for this drug, but is not shown because the organization operates in approved_only mode pending single-item pharmacologist approval.",
  RULES_WITHHELD_NO_TIER:
    "CPIC/guideline recommendation text is present as an untiered draft awaiting pharmacologist tier assignment (recommendation_key); not shown in clinical action tiers.",
  POPULATION_NOT_SPECIFIED:
    "Patient age or the target population (adult vs. pediatric) was not specified; all matching population entries are displayed with explicit population labels.",
  GENE_NOT_ON_PANEL:
    "The required pharmacogene or its defining loci are not covered on this assay panel or uploaded file.",
  REQUIRED_VARIANT_MISSING:
    "One or more required defining variants for this gene were missing or no-called in the uploaded file.",
  LIMITED_ASSAY:
    "Result applies strictly to the alleles assessed on this SNV panel; unassessed star alleles, structural/CNV variants, or HLA typing limitations may alter the true clinical phenotype.",
  NOT_ASSAYABLE_VARIANT:
    "One or more defining variants are indels, repeats, copy-number variants, or unverified retired-rsID mappings that are not assayable from SNV-only data.",
  AMBIGUOUS_DIPLOTYPE:
    "Observed genotypes are consistent with multiple candidate diplotypes (e.g., unphased compound heterozygotes); diplotype is reported as incomplete without guessing.",
  NO_MEDICATION_LIST:
    "No medication list supplied - active prescription collisions not evaluated.",
  NO_LINKED_CANONICAL_DRUG:
    "This product has no verified link to a canonical drug ingredient in the knowledge base; pharmacogenomic and interaction screening cannot be assumed.",
  DATA_NOT_LOADED:
    "No curated reference data is loaded for this drug or module; absence is not evidence of safety.",
  AI_NOT_ELIGIBLE:
    "Supplementary AI interpretation was not invoked because the result is not eligible (requires a medicine with evidence text but no dosing guidance, a called non-reference gene, organization opt-in, and consent).",
  CLINPGX_CONTENT_DISABLED:
    "ClinPGx-derived content is disabled by organization policy; ClinPGx and DPWG annotations are excluded.",
};

export function getSection102ReasonText(code, lang = "en") {
  const norm = String(code || "").trim().toUpperCase();
  if (lang && lang !== "en") {
    const localized = getReasonCodeDetails(norm, lang);
    if (localized?.label && localized.label !== norm) {
      return localized.label;
    }
  }
  if (SECTION_10_2_REASON_CATALOG[norm]) {
    return SECTION_10_2_REASON_CATALOG[norm];
  }
  const details = getReasonCodeDetails(norm, lang);
  if (details?.label && details.label !== norm) {
    return details.label;
  }
  return "No clinical recommendation available for this item.";
}

export function getSection102ReasonDetails(code, lang = "en") {
  const norm = String(code || "").trim().toUpperCase();
  const details = getReasonCodeDetails(norm, lang);
  return {
    ...details,
    code: norm,
    text: getSection102ReasonText(norm, lang),
  };
}

export function summarizeExcludedRows(rows = []) {
  const counts = {};
  const excluded = [];
  for (const row of rows) {
    if (isRecommendedKeyRow(row)) continue;
    excluded.push(row);
    const label = getNonKeyClinicalStatus(row) || "Not assessed";
    counts[label] = (counts[label] || 0) + 1;
  }
  return {
    totalExcluded: excluded.length,
    excludedRows: excluded,
    countsByStatus: Object.entries(counts)
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status)),
  };
}
