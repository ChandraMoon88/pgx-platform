import { formatDisplayDate } from "../../utils/validators";
import { isIncompleteStatus, isNoDosingRuleActionLevel, INCOMPLETE_RESULT_LABEL, hasInternalFieldWording } from "../presentation/decisionDisplay";
import { PEER_REVIEWED_REFERENCES, TERMINOLOGY_GLOSSARY } from "../presentation/reportBibliography";
import {
  getSection102ReasonText,
  isActionableRecommendation,
  isRecommendedKeyRow,
  isVerifiedStandardRecommendation,
  sortRowsByClinicalSeverity,
} from "./reportContent";

export const STANDARD_NO_ADJUSTMENT_TEXT =
  "No genetic adjustment indicated by the genes assessed.";

const ADULT_DOSE_REGEX =
  /(?:<=|>=|<|>)?\s*\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*(?:mg\/day|mg\s+per\s+day|mg\/kg\/day|mg\/kg|mg|mcg|ug)\b(?:\/day|\/kg)?/gi;

const DEFAULT_ATTRIBUTION_FOOTER =
  "Knowledge Sources: CPIC API (CC0 1.0) & ClinPGx/PharmGKB/DPWG (CC BY-SA 4.0, creativecommons.org/licenses/by-sa/4.0/) | Snapshot Retrieved: 2026-12-08 UTC";

const REASON_CODE_PLAIN_LANGUAGE = {
  NOT_ASSAYABLE_FROM_SNP_DOSAGE:
    "cannot be assayed from standard SNP numeric dosage (requires CNV or repeat-sizing assay)",
  MISSING_FROM_FILE: "not present in the uploaded genotype file",
  ORIENTATION_UNVERIFIED:
    "build/strand orientation is unverified for numeric dosage; confirm GRCh38 (hg38) or provide nucleotide alleles",
  STRAND_AMBIGUOUS_PALINDROMIC:
    "palindromic A/T or C/G alleles could not be strand-resolved without other strand evidence",
  GENOTYPE_UNPARSEABLE: "genotype format could not be parsed reliably",
  ALLELE_NOT_IN_PANEL: "observed bases did not match the reference panel alleles",
  BUILD_MISMATCH: "declared genome build did not match the expected GRCh38 (hg38) genomic position",
  BUILD_UNDETERMINED: "genomic coordinates could not be uniquely mapped to GRCh38 (hg38)",
  DEFINITIONS_INCOMPLETE:
    "SNVs matched a candidate diplotype, but allele definitions are incomplete or non-assayable alleles exist",
  NO_CALL: "reported as a no-call in the uploaded file",
  FILTER_FAILED: "failed quality filter in the uploaded VCF",
  MULTIALLELIC_UNRESOLVED: "multi-allelic site carried alleles outside panel scope",
  DOSAGE_CONVENTION_UNVERIFIED: "numeric dosage convention could not be verified",
};

const KNOWN_ALTERNATIVE_CANDIDATES = [
  "prasugrel",
  "ticagrelor",
  "rosuvastatin",
  "pravastatin",
  "fluvastatin",
  "atorvastatin",
  "pitavastatin",
  "simvastatin",
  "lovastatin",
  "rabeprazole",
  "famotidine",
  "sertraline",
  "duloxetine",
  "mirtazapine",
  "morphine",
  "hydromorphone",
  "oxycodone",
  "acetaminophen",
  "levetiracetam",
  "valproate",
  "cyclosporine",
  "isavuconazole",
  "posaconazole",
  "letrozole",
  "anastrozole",
  "febuxostat",
  "apixaban",
  "rivaroxaban",
  "bisoprolol",
  "atenolol",
];

function computeAgeYears(dobInput, ageInput, rawReportDate = new Date()) {
  const reportDate =
    rawReportDate instanceof Date && !Number.isNaN(rawReportDate.getTime())
      ? rawReportDate
      : new Date();
  if (dobInput) {
    const iso = String(dobInput).trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      const year = Number(iso.slice(0, 4));
      if (year >= 1900 && year <= reportDate.getFullYear()) {
        const parsed = new Date(`${iso}T00:00:00`);
        if (!Number.isNaN(parsed.getTime()) && parsed <= reportDate) {
          let age = reportDate.getFullYear() - parsed.getFullYear();
          const beforeBirthday =
            reportDate.getMonth() < parsed.getMonth() ||
            (reportDate.getMonth() === parsed.getMonth() &&
              reportDate.getDate() < parsed.getDate());
          if (beforeBirthday) age -= 1;
          if (age >= 0 && age <= 120) return age;
        }
      }
    }
  }
  if (ageInput != null && String(ageInput).trim() !== "") {
    const n = Number(String(ageInput).trim());
    if (!Number.isNaN(n) && n >= 0 && n <= 120) return n;
  }
  return null;
}

export function validatePatientMeasurements(dobInput, ageInput, heightInput, weightInput, reportNow = new Date()) {
  const warnings = [];
  const ageYears = computeAgeYears(dobInput, ageInput, reportNow);

  if (ageInput != null && String(ageInput).trim() !== "") {
    const rawAge = Number(String(ageInput).trim());
    if (Number.isNaN(rawAge) || rawAge < 0 || rawAge > 120) {
      warnings.push(`Implausible patient age (${ageInput}); expected 0 to 120 years.`);
    }
  }

  let heightCm = null;
  if (heightInput != null && String(heightInput).trim() !== "") {
    const h = Number(String(heightInput).trim());
    if (Number.isNaN(h) || h <= 30 || h > 250) {
      warnings.push(`Implausible patient height (${heightInput} cm); verify units (cm).`);
    } else {
      heightCm = h;
    }
  }

  let weightKg = null;
  if (weightInput != null && String(weightInput).trim() !== "") {
    const w = Number(String(weightInput).trim());
    if (Number.isNaN(w) || w <= 0.4 || w > 400) {
      warnings.push(`Implausible patient weight (${weightInput} kg); verify units (kg).`);
    } else {
      weightKg = w;
    }
  }

  if (ageYears != null && weightKg != null) {
    if (ageYears >= 2 && ageYears < 18 && weightKg < Math.max(5, ageYears * 1.5)) {
      warnings.push(
        `Implausible weight for age (${weightKg} kg at age ${ageYears} years); verify measurements and units before dosing.`
      );
    } else if (ageYears >= 18 && weightKg < 25) {
      warnings.push(
        `Implausible adult weight (${weightKg} kg at age ${ageYears} years); verify measurements and units.`
      );
    }
  }

  if (heightCm != null && weightKg != null) {
    const bmi = weightKg / Math.pow(heightCm / 100, 2);
    if (bmi < 8 || bmi > 70) {
      warnings.push(
        `Implausible height/weight combination (${heightCm} cm, ${weightKg} kg; BMI ${bmi.toFixed(1)}); verify measurements.`
      );
    }
  }
  return warnings;
}

function normalizeDisplayDob(rawDob, reportDate = new Date()) {
  if (!rawDob) return "Not provided";
  const iso = String(rawDob).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Not provided";
  const [y, m, d] = iso.split("-").map(Number);
  if (y < 1900 || y > reportDate.getFullYear()) return "Not provided";
  const parsed = new Date(`${iso}T00:00:00`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== y ||
    parsed.getMonth() + 1 !== m ||
    parsed.getDate() !== d ||
    parsed > reportDate
  ) {
    return "Not provided";
  }
  return iso;
}

function formatPatientDisplayName(rawName) {
  const cleaned = String(rawName || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "Not Recorded";
  if (/^[a-z\s.'-]+$/.test(cleaned) || /^[A-Z\s.'-]+$/.test(cleaned)) {
    return cleaned
      .split(" ")
      .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : ""))
      .join(" ");
  }
  return cleaned;
}

function normalizeClinicianDisplay(rawClinician) {
  const cleaned = String(rawClinician || "").trim();
  if (!cleaned || /^system(\s+administrator)?$/i.test(cleaned) || /^clinician$/i.test(cleaned)) {
    return "Ordering Clinician Not Specified";
  }
  return cleaned.replace(/^((dr\.?|doctor)\s*)+/gi, "Dr. ");
}

export function translateFormatToPlainLanguage(rawFormat = "") {
  const s = String(rawFormat || "").trim();
  const low = s.toLowerCase();
  if (!s) return "Tabular genotype upload";
  if (low.includes("format 2") || low.includes("two-column")) {
    return "Two-column variant ID and genotype/dosage table";
  }
  if (low.includes("format 3") || low.includes("23andme")) {
    return "Direct-to-consumer genotype table (rsID, chromosome, position, alleles)";
  }
  if (low.includes("format 4") || low.includes("vcf")) {
    return "Variant Call Format (VCF)";
  }
  if (low.includes("format 6") || low.includes("tsv")) {
    return "Multi-column tabular genotype file (CSV/TSV)";
  }
  if (low.includes("format 7") || low.includes("excel")) {
    return "Spreadsheet genotype workbook (.xlsx/.xls)";
  }
  return s.replace(/Format\s+\d+\s*[-–:]?\s*/gi, "").trim() || "Genotype file";
}

export function sanitizeRawCodesForBody(text = "") {
  let out = String(text || "");
  Object.entries(REASON_CODE_PLAIN_LANGUAGE).forEach(([code, plain]) => {
    const re = new RegExp(`\\b${code}\\b`, "g");
    out = out.replace(re, plain);
  });
  out = out.replace(/\bFormat\s+\d+\b(?:\s*[-–:]\s*)?/gi, "Tabular genotype upload ");
  return out.replace(/\s+/g, " ").trim();
}

export function sanitizePediatricText(text, isPediatric) {
  const raw = String(text || "").trim();
  if (!raw || !isPediatric) return raw;
  ADULT_DOSE_REGEX.lastIndex = 0;
  if (!ADULT_DOSE_REGEX.test(raw)) return raw;
  ADULT_DOSE_REGEX.lastIndex = 0;
  return raw
    .replace(/\bstandard\s+adult\s+(?:starting\s+)?dose(?:s|ing)?\b/gi, "pediatric weight/age-adjusted dosing")
    .replace(ADULT_DOSE_REGEX, " pediatric weight/age-adjusted dosing")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSafeRuleAlternatives(rowText, recByDrugLower, selfDrugLower) {
  const text = String(rowText || "").trim();
  if (!text) return [];
  const lower = text.toLowerCase();
  const hasAltContext =
    lower.includes("alternative") ||
    lower.includes("consider ") ||
    lower.includes("switch") ||
    lower.includes("select ") ||
    lower.includes("instead");
  if (!hasAltContext) return [];

  const found = [];
  for (const cand of KNOWN_ALTERNATIVE_CANDIDATES) {
    if (cand === selfDrugLower) continue;
    const wordRe = new RegExp(`\\b${cand}\\b`, "i");
    if (!wordRe.test(text)) continue;
    const candRow = recByDrugLower.get(cand);
    if (!candRow) continue;
    const candRec = String(candRow.recommendation_key || candRow.recommendation || "").toUpperCase();
    if (["TOXICITY", "LACK OF EFFICACY", "REDUCE", "INCREASE"].includes(candRec)) {
      continue;
    }
    if (candRec === "STANDARD") {
      found.push({
        medicine: candRow.medicine,
        recommendation_key: candRec,
        driverGene: (candRow.genes_involved || []).join(", ") || candRow.primary_gene || "Panel",
      });
    }
  }
  return found;
}

function deriveGeneActionCategory(gr) {
  if (!gr) return { label: "Not on this panel", tone: "unavailable" };
  const geneName = String(gr.gene || gr.gene_symbol || gr.geneSymbol || "").toUpperCase();
  const sys = String(gr.phenotype_system || gr.phenotypeSystem || "").toLowerCase();
  const status = String(gr.status || "");
  const state = String(gr.state || "").toLowerCase();
  const phaseStatus = gr.phase_status || gr.phaseStatus;
  if (sys === "modifier" || geneName === "CYP4F2") {
    return { label: "Modifier Only (No CPIC Phenotype)", tone: "neutral" };
  }
  if (sys === "proxy" || sys === "marker" || gr.is_proxy_gene || gr.isProxyGene) {
    return { label: "Proxy marker only – not a decision", tone: "neutral" };
  }
  if (phaseStatus === "Phase required" || String(phaseStatus || "").toLowerCase() === "phase_required") {
    return { label: "Phase Required", tone: "indeterminate" };
  }
  if (gr.review_required || gr.reviewRequired) {
    return { label: "Variant Detected — Clinical Review Required", tone: "review" };
  }
  if (status === "Orientation Unverified" || state === "orientation_unverified") {
    return { label: "Orientation Unverified", tone: "indeterminate" };
  }
  if (status === "Not Tested" || ["not_tested", "not_tested_reflex", "not_tested/reflex"].includes(state)) {
    const _tot = gr.total_panel_snps ?? gr.totalPanelSnps ?? 0;
    return { label: _tot === 0 ? "Not on this panel" : "Incomplete result", tone: "unavailable" };
  }
  if (isIncompleteStatus(status, state)) {
    return { label: "Incomplete — lab review required", tone: "indeterminate" };
  }
  if (
    status === "Incomplete Coverage" ||
    state === "incomplete" ||
    (gr.coverage_status === "partial" && gr.tier == null) ||
    (state === "called_limited" && gr.tier == null)
  ) {
    return { label: "Incomplete Coverage", tone: "indeterminate" };
  }
  if (gr.tier === 0 || gr.tier === 4) {
    return { label: "Major Actionable Finding", tone: "high" };
  }
  if (gr.tier === 1 || gr.tier === 3) {
    return { label: "Moderate / Consideration Finding", tone: "moderate" };
  }
  if (gr.coverage_status === "partial" || state === "called_limited") {
    return { label: "Partial Coverage Variant Finding", tone: "moderate" };
  }
  if (isNoDosingRuleActionLevel(gr)) {
    return { label: "No matching guidance", tone: "unavailable" };
  }
  return { label: "No Genetic Adjustment Indicated", tone: "standard" };
}

function normalizeCanonicalRecommendationKey(rawKey, row = {}) {
  const raw = String(rawKey || "").trim();
  const upper = raw.toUpperCase().replace(/[\s-]+/g, "_");
  if (["TOXICITY", "LACK_OF_EFFICACY", "INEFFICACY", "REDUCE", "REDUCED_DOSE", "INCREASE", "INCREASED_DOSE", "STANDARD", "NOT_ASSESSED", "EVIDENCE_ONLY", "INFORMATIONAL"].includes(upper)) {
    if (upper === "LACK_OF_EFFICACY" || upper === "INEFFICACY") return "LACK OF EFFICACY";
    if (upper === "REDUCED_DOSE" || upper === "REDUCE") return "REDUCE";
    if (upper === "INCREASED_DOSE" || upper === "INCREASE") return "INCREASE";
    if (upper === "NOT_ASSESSED") return "NOT ASSESSED";
    return upper;
  }
  if (/lack\s+of\s+efficacy|inefficacy/i.test(raw)) return "LACK OF EFFICACY";
  if (/toxicit|adverse/i.test(raw)) return "TOXICITY";
  if (/reduc|decreas.*dose|lower.*dose/i.test(raw)) return "REDUCE";
  if (/increas.*dose|higher.*dose/i.test(raw)) return "INCREASE";
  if (/standard|normal.*dose|no\s+change/i.test(raw)) return "STANDARD";
  const tier = String(row.tier || "").trim().toLowerCase();
  if (tier === "toxicity") return "TOXICITY";
  if (tier === "inefficacy") return "LACK OF EFFICACY";
  if (tier === "reduced dose") return "REDUCE";
  if (tier === "increased dose") return "INCREASE";
  if (tier === "standard") return "STANDARD";
  const state = String(row.state || "").trim().toLowerCase();
  if (state.includes("standard")) return "STANDARD";
  if (state.includes("actionable")) {
    const firstRule = Array.isArray(row.matched_rules) ? row.matched_rules[0] : null;
    if (firstRule) {
      const k = normalizeCanonicalRecommendationKey(firstRule.recommendation_key || firstRule.tier || "", { tier: firstRule.tier });
      if (k !== "NOT ASSESSED") return k;
    }
  }
  if (/evidence only|informational|no relationship/i.test(state)) return "INFORMATIONAL";
  return raw ? upper.replace(/_/g, " ") : "NOT ASSESSED";
}

function normalizeCanonicalDrugRow(r) {
  if (!r || typeof r !== "object") return r;
  const medicine = r.medicine || r.drug_name || r.drug || r.name || "";
  const firstRule = Array.isArray(r.matched_rules) ? r.matched_rules[0] : null;
  const recKey = normalizeCanonicalRecommendationKey(
    r.recommendation_key || r.recommendation || firstRule?.recommendation_key || "",
    r
  );
  const genesInvolved = Array.isArray(r.genes_involved) && r.genes_involved.length
    ? r.genes_involved
    : Array.isArray(r.related_genes) && r.related_genes.length
      ? r.related_genes
      : Array.isArray(r.annotated_master_genes) && r.annotated_master_genes.length
        ? r.annotated_master_genes
      : Array.isArray(r.genes) && r.genes.length
        ? r.genes
        : String(r.primary_gene || r.driver_gene || r.gene_symbol || r.gene || firstRule?.gene_symbol || "")
            .split(/[,/]+/)
            .map((s) => s.trim())
            .filter(Boolean);
  const primaryGene = r.primary_gene || r.driver_gene || r.gene_symbol || r.gene || genesInvolved.join(", ");
  const reasonCode = r.reason_code || r.withheld_reason_code || null;
  const reasonText = r.reason_text || r.withheld_reason_text || (reasonCode ? getSection102ReasonText(reasonCode) : null);
  const alternatives = Array.isArray(r.alternatives)
    ? r.alternatives
        .map((a) => (typeof a === "string" ? a : a?.drug_name || a?.name || a?.label || ""))
        .filter(Boolean)
    : [];
  const basisText =
    r.actionability_basis ||
    r.recommendation_text ||
    r.dose_directive ||
    r.reason ||
    firstRule?.recommendation_text ||
    firstRule?.reason_text ||
    reasonText ||
    "";
  if (!r.medicine) {
    return {
      ...r,
      medicine,
      drug_name: r.drug_name || medicine,
      recommendation_key: recKey,
      recommendation: recKey,
      genes_involved: genesInvolved,
      primary_gene: primaryGene,
      actionability_basis: basisText,
      why_withheld: r.why_withheld || r.reason || reasonText,
      reason_code: reasonCode,
      reason_text: reasonText,
      alternatives_text: alternatives.join(", "),
      source_authority: r.source_authority || r.evidence_source || r.source_authority_name || "None",
      source_version: r.source_version || r.guideline_version || r.release_version || "n/a",
      specialty: r.specialty || (Array.isArray(r.specialties) ? r.specialties[0] : ""),
      severity:
        r.severity ||
        firstRule?.severity ||
        (recKey === "TOXICITY" || recKey === "LACK OF EFFICACY"
          ? "Major"
          : recKey === "REDUCE" || recKey === "INCREASE"
            ? "Moderate"
            : recKey === "STANDARD"
              ? "Minimal"
              : "n/a"),
    };
  }
  return {
    ...r,
    recommendation_key: r.recommendation_key || recKey,
    genes_involved: genesInvolved,
    primary_gene: r.primary_gene || primaryGene,
    actionability_basis: r.actionability_basis || basisText,
    source_authority: r.source_authority || r.evidence_source || "None",
    source_version: r.source_version || r.guideline_version || "n/a",
    specialty: r.specialty || (Array.isArray(r.specialties) ? r.specialties[0] : ""),
  };
}

function buildClinicianOneLiner(row, isPediatric) {
  const isClinical = isRecommendedKeyRow(row);
  if (!isClinical) {
    const base =
      row.why_withheld && !hasInternalFieldWording(row.why_withheld)
        ? row.why_withheld
        : row.reason_code
          ? getSection102ReasonText(row.reason_code)
          : getNonKeyClinicalStatusPlain(row);
    return sanitizePediatricText(sanitizeRawCodesForBody(base), isPediatric);
  }
  if (isVerifiedStandardRecommendation(row)) {
    const rawBasis = String(row.actionability_basis || "").trim();
    const hasCaution = /myopathy|caution|aware|monitoring|adjustments needed/i.test(rawBasis);
    if (hasCaution) {
      return sanitizePediatricText(rawBasis, isPediatric);
    }
    return STANDARD_NO_ADJUSTMENT_TEXT;
  }
  return sanitizePediatricText(
    String(row.actionability_basis || row.assessment_status || "Guideline-based adjustment indicated."),
    isPediatric
  );
}

function getNonKeyClinicalStatusPlain() {
  // Defined template (Round 6 Part C): non-decision rows show one label.
  return INCOMPLETE_RESULT_LABEL;
}


const MEDICATION_PLACEHOLDER_REGEX =
  /^(?:none|none documented|none reported|no medications?|no active medications?|nil|n\/a|na|not recorded|unknown|--|-|—)$/i;

function normalizeMedicationToken(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|ug|g|gm|ml|units?|iu|meq)\b.*$/i, " ")
    .replace(/[^a-z0-9\s/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractMedicationNames(...sources) {
  const out = [];
  const seen = new Set();
  const addName = (raw) => {
    const cleaned = String(raw || "").replace(/\s+/g, " ").trim();
    if (!cleaned || MEDICATION_PLACEHOLDER_REGEX.test(cleaned)) return;
    const key = normalizeMedicationToken(cleaned) || cleaned.toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(cleaned);
  };
  const visit = (value, depth = 0) => {
    if (value == null || depth > 5) return;
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    if (typeof value === "object") {
      const medKeys = [
        "currentMedications",
        "current_medications",
        "medications",
        "activeMedications",
        "active_medications",
        "prescribedMeds",
        "prescribed_medications",
        "medicationList",
        "medication_list",
        "drugs",
        "meds",
        "chronicMedications",
        "homeMedications",
        "patient_medications",
        "patientMedications",
        "resolved_medications",
        "resolvedMedications",
      ];
      const beforeCount = out.length;
      medKeys.forEach((key) => {
        if (value[key] !== undefined && value[key] !== null) {
          visit(value[key], depth + 1);
        }
      });
      if (out.length > beforeCount) return;
      const name =
        value.name ||
        value.drugName ||
        value.drug_name ||
        value.canonical_name ||
        value.canonicalName ||
        value.medicine ||
        value.drug ||
        value.medication ||
        value.label ||
        value.input ||
        value.primaryDrug ||
        "";
      if (name) visit(name, depth + 1);
      return;
    }
    if (typeof value === "string" || typeof value === "number") {
      String(value)
        .split(/[\n,;]+/)
        .map((part) => part.trim())
        .filter(Boolean)
        .forEach(addName);
    }
  };
  sources.forEach((source) => visit(source));
  return out;
}

export function buildUnifiedReportViewModel(
  analysis = {},
  patientInfo = {},
  centerInfo = {},
  activeChartMeds = [],
  reportNow = new Date()
) {
  const safeAnalysis = analysis || {};
  const provenance = safeAnalysis.knowledge_provenance || {};
  const parseReport = safeAnalysis.parse_report || provenance.parse_report || {};
  const geneResults = Array.isArray(safeAnalysis.gene_results) && safeAnalysis.gene_results.length
    ? safeAnalysis.gene_results
    : Array.isArray(safeAnalysis.consolidated_gene_results) && safeAnalysis.consolidated_gene_results.length
      ? safeAnalysis.consolidated_gene_results
      : Array.isArray(safeAnalysis.canonical_gene_results)
        ? safeAnalysis.canonical_gene_results
        : [];
  const fullRowsRaw = Array.isArray(safeAnalysis.full_recommendation_table) && safeAnalysis.full_recommendation_table.length
    ? safeAnalysis.full_recommendation_table
    : Array.isArray(safeAnalysis.drug_results)
      ? safeAnalysis.drug_results.map(normalizeCanonicalDrugRow)
      : [];
  const recNotes = Array.isArray(safeAnalysis.recommendation_notes) ? safeAnalysis.recommendation_notes : [];
  const phenoAlerts = Array.isArray(safeAnalysis.phenoconversion_alerts)
    ? safeAnalysis.phenoconversion_alerts
    : [];
  const uploadedVariants = Array.isArray(safeAnalysis.uploaded_variants)
    ? safeAnalysis.uploaded_variants
    : [];

  const effectiveNow =
    reportNow instanceof Date && !Number.isNaN(reportNow.getTime()) ? reportNow : new Date();
  const dobInput = patientInfo?.dob || patientInfo?.date_of_birth || patientInfo?.dateOfBirth;
  const ageYears =
    safeAnalysis.patient_age_years != null
      ? Number(safeAnalysis.patient_age_years)
      : computeAgeYears(dobInput, patientInfo?.age, effectiveNow);
  const isPediatric = ageYears != null && ageYears >= 0 && ageYears < 18;
  const pediatricNotice =
    safeAnalysis.pediatric_notice ||
    (isPediatric
      ? `Pediatric patient notice (age ${ageYears} years, under 18): adult fixed-dose regimens have been omitted. Verify any recommendation against pediatric CPIC/DPWG guidance and weight-based dosing.`
      : null);

  const clientAnthroWarnings = validatePatientMeasurements(
    dobInput,
    patientInfo?.age,
    patientInfo?.height,
    patientInfo?.weight,
    effectiveNow
  );
  const backendAnthroWarnings = Array.isArray(safeAnalysis.patient_input_warnings)
    ? safeAnalysis.patient_input_warnings
    : [];
  const anthropometricWarnings = Array.from(new Set([...backendAnthroWarnings, ...clientAnthroWarnings]));

  const cpicAsGenes = new Set(
    Array.isArray(safeAnalysis.cpic_activity_score_genes) && safeAnalysis.cpic_activity_score_genes.length
      ? safeAnalysis.cpic_activity_score_genes.map((g) => String(g).toUpperCase())
      : ["CYP2C9", "CYP2D6", "DPYD"]
  );

  const dosageBuild =
    safeAnalysis.dosage_build ||
    provenance.dosage_build ||
    safeAnalysis.dosage_convention?.dosage_build ||
    "unspecified";
  const genomeBuildRaw =
    safeAnalysis.genome_build ||
    provenance.genome_build ||
    (dosageBuild !== "unspecified" ? dosageBuild : null);
  const genomeBuildDisplay =
    genomeBuildRaw && String(genomeBuildRaw).toLowerCase() !== "unknown"
      ? genomeBuildRaw
      : "Unspecified (not declared in upload or options)";
  const dosageCountedAllele =
    safeAnalysis.dosage_counted_allele ||
    provenance.dosage_counted_allele ||
    safeAnalysis.dosage_convention?.active_counted_allele ||
    "alt";
  const dosageConventionAssumed = Boolean(
    safeAnalysis.dosage_convention_assumed ||
      provenance.dosage_convention_assumed ||
      safeAnalysis.dosage_convention?.dosage_convention_assumed
  );

  const palindromicWithheldLoci = Array.isArray(safeAnalysis.palindromic_withheld_loci)
    ? safeAnalysis.palindromic_withheld_loci
    : Array.isArray(parseReport.palindromic_withheld_loci)
      ? parseReport.palindromic_withheld_loci
      : [];

  const recByDrugLower = new Map();
  fullRowsRaw.forEach((r) => {
    if (r?.medicine) recByDrugLower.set(r.medicine.trim().toLowerCase(), r);
  });
  const noteByDrugLower = new Map();
  recNotes.forEach((n) => {
    if (n?.drug) {
      const k = n.drug.trim().toLowerCase();
      if (!noteByDrugLower.has(k)) noteByDrugLower.set(k, n);
    }
  });

  const rows = fullRowsRaw.map((r) => {
    const recKey = String(r.recommendation_key || r.recommendation || "NOT ASSESSED").toUpperCase();
    const isClinical = isRecommendedKeyRow(r);
    const isStd = isVerifiedStandardRecommendation(r);
    const isAct = isActionableRecommendation(recKey) && isClinical;
    const genesInvolved =
      Array.isArray(r.genes_involved) && r.genes_involved.length
        ? r.genes_involved
        : String(r.primary_gene || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    const driverGene = genesInvolved.join(", ") || r.primary_gene || "None validated";
    const basisClean = buildClinicianOneLiner(r, isPediatric);
    const rawBasisForAlt =
      String(r.actionability_basis || "") +
      " " +
      String(r.alternatives_text || "") +
      " " +
      String(noteByDrugLower.get((r.medicine || "").toLowerCase())?.summary || "");
    const safeAlternatives = isAct
      ? extractSafeRuleAlternatives(rawBasisForAlt, recByDrugLower, (r.medicine || "").toLowerCase())
      : [];
      const provisional = Boolean(r.provisional || (isClinical && dosageConventionAssumed));
    const sev = isClinical
      ? r.severity || r.matched_rules?.[0]?.severity || (isStd ? "Minimal" : "Moderate")
      : "n/a";
    const whyWithheldRaw =
      r.why_withheld && !hasInternalFieldWording(r.why_withheld)
        ? r.why_withheld
        : r.reason_code
          ? getSection102ReasonText(r.reason_code)
          : getNonKeyClinicalStatusPlain(r);
    const whyWithheldClean = isClinical
      ? null
      : sanitizePediatricText(sanitizeRawCodesForBody(whyWithheldRaw), isPediatric);
    const severityWhyText = isClinical
      ? ""
      : `Severity is n/a because clinical guidance is withheld (${whyWithheldClean}). Severity is assigned only when complete, validated gene coverage produces a clinical key.`;
    return {
      ...r,
      recommendation_key: recKey,
      recommendation: recKey,
      genes_involved: genesInvolved,
      genesInvolved: genesInvolved,
      driverGene,
      primaryGene: driverGene,
      isClinicalKey: isClinical,
      isActionable: isAct,
      isStandard: isStd,
      provisional,
      severity: sev,
      severityWhyText,
      displayBasis: basisClean,
      actionabilityBasis: basisClean,
      whyWithheldPlain: whyWithheldClean,
      reasonCode: r.reason_code || null,
      reasonText: r.reason_text || (r.reason_code ? getSection102ReasonText(r.reason_code) : null),
      populationReasonCode: r.population_reason_code || null,
      populationReasonText:
        r.population_reason_text || (r.population_reason_code ? getSection102ReasonText(r.population_reason_code) : null),
      safeAlternatives,
      alternatives: safeAlternatives,
      sourceAuthority: r.source_authority || "None",
      sourceVersion: r.source_version || "n/a",
    };
  });

  const actionableRows = sortRowsByClinicalSeverity(rows.filter((r) => r.isActionable));
  const standardRows = sortRowsByClinicalSeverity(rows.filter((r) => r.isStandard));
  const assessedRows = sortRowsByClinicalSeverity(rows.filter((r) => r.isClinicalKey));
  const withheldRows = sortRowsByClinicalSeverity(rows.filter((r) => !r.isClinicalKey));

  const toxicityCount = actionableRows.filter((r) => r.recommendation_key === "TOXICITY").length;
  const lackOfEfficacyCount = actionableRows.filter((r) => r.recommendation_key === "LACK OF EFFICACY").length;
  const increaseCount = actionableRows.filter((r) => r.recommendation_key === "INCREASE").length;
  const reduceCount = actionableRows.filter((r) => r.recommendation_key === "REDUCE").length;

  const withheldCountsMap = new Map();
  withheldRows.forEach((r) => {
    const k = r.recommendation_key || "NOT ASSESSED";
    if (!withheldCountsMap.has(k)) {
      withheldCountsMap.set(k, {
        statusKey: k,
        plainStatus: getNonKeyClinicalStatusPlain(r),
        count: 0,
        examples: [],
      });
    }
    const bucket = withheldCountsMap.get(k);
    bucket.count += 1;
    if (bucket.examples.length < 5) bucket.examples.push(r.medicine);
  });
  const withheldGroups = Array.from(withheldCountsMap.values()).sort((a, b) => b.count - a.count);
  const withheldSummaryLine =
    withheldRows.length > 0
      ? `${assessedRows.length} of ${rows.length} drugs have a recommendation; the rest have no decision because: ${withheldGroups.map((g) => `${g.count} ${g.plainStatus}`).join(", ")}.`
      : `${assessedRows.length} of ${rows.length} drugs have a clinical recommendation.`;

  const specsAffectedSet = new Set();
  actionableRows.forEach((r) => {
    if (r.specialty) specsAffectedSet.add(r.specialty);
  });

  const validatedDrugsByGene = new Map();
  assessedRows.forEach((r) => {
    r.genes_involved.forEach((gSym) => {
      const k = gSym.toUpperCase();
      if (!validatedDrugsByGene.has(k)) validatedDrugsByGene.set(k, []);
      if (r.medicine && !validatedDrugsByGene.get(k).includes(r.medicine)) {
        validatedDrugsByGene.get(k).push(r.medicine);
      }
    });
  });

  const geneRows = geneResults.map((gr) => {
    const geneSymbol = gr.gene || gr.gene_symbol || gr.geneSymbol || "";
    const gUpper = String(geneSymbol || "").toUpperCase();
    const phenotypeSystem = String(
      gr.phenotype_system ||
        gr.phenotypeSystem ||
        (String(gr.mechanism || "").toUpperCase() === "PD" ? "marker" : "metabolizer")
    );
    const isAsGene = cpicAsGenes.has(gUpper);
    const rawActivityScore = gr.activity_score != null ? gr.activity_score : gr.activityScore;
    const activityScore = isAsGene && rawActivityScore != null ? Number(rawActivityScore) : null;
    const isModifierOrProxy =
      ["modifier", "proxy", "marker"].includes(phenotypeSystem.toLowerCase()) ||
      Boolean(gr.is_proxy_gene) ||
      Boolean(gr.isProxyGene);
    const totalSnps = gr.total_panel_snps ?? gr.totalPanelSnps ?? 0;
    const calledSnps = gr.called_snps ?? gr.calledSnps ?? 0;
    const stateRaw = String(gr.state || gr.gene_state || "").trim();
    const stateLower = stateRaw.toLowerCase();
    const statusValue =
      gr.status ||
      (stateLower === "called"
        ? "Called"
        : stateLower === "called_limited"
          ? "Incomplete Coverage"
          : stateLower === "indeterminate"
            ? "Incomplete result"
            : ["not tested", "not_tested"].includes(stateLower)
              ? (totalSnps === 0 ? "Not on this panel" : "Incomplete result")
              : stateRaw || "Incomplete result");
    const coverageStatus =
      gr.coverage_status ||
      gr.coverageStatus ||
      (stateLower === "called"
        ? "complete"
        : ["called_limited", "indeterminate"].includes(stateLower)
          ? "partial"
          : "not_tested");
    const possibleDiplotypes = Array.isArray(gr.possible_diplotypes)
      ? gr.possible_diplotypes
      : Array.isArray(gr.possibleDiplotypes)
        ? gr.possibleDiplotypes
        : [];
    const candDiplotypes = Array.isArray(gr.candidate_diplotypes)
      ? gr.candidate_diplotypes
      : possibleDiplotypes;
    const candPhenotypes = Array.isArray(gr.candidate_phenotypes) ? gr.candidate_phenotypes : [];
    const canonicalPhenotype = gr.canonical_phenotype || gr.canonicalPhenotype || "";
    const effectivePhenotype = gr.effective_phenotype || gr.effectivePhenotype || "";
    const displayPhenotype =
      gr.display_phenotype ||
      gr.displayPhenotype ||
      gr.phenotype ||
      effectivePhenotype ||
      canonicalPhenotype ||
      "—";
    const limitations = Array.isArray(gr.limitations)
      ? gr.limitations
      : gr.limitations
        ? [gr.limitations]
        : [];
    const supportingVariantsRaw = Array.isArray(gr.supporting_variants)
      ? gr.supporting_variants
      : Array.isArray(gr.supportingVariants)
        ? gr.supportingVariants
        : [];
    const supportingVariantsText = supportingVariantsRaw
      .map((v) =>
        typeof v === "string"
          ? v
          : v?.label || v?.name || v?.allele || v?.variant || v?.rsid || v?.allele_name || ""
      )
      .filter(Boolean)
      .join("; ");
    const assessedAllelesRaw = gr.assessed_alleles || gr.assessedAlleles || [];
    const assessedAllelesList = Array.isArray(assessedAllelesRaw)
      ? assessedAllelesRaw
      : String(assessedAllelesRaw || "")
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
    const calledAlleleNames = Array.isArray(gr.called_allele_names)
      ? gr.called_allele_names
      : Array.isArray(gr.calledAlleleNames)
        ? gr.calledAlleleNames
        : [];
    const testedAlleles = Array.isArray(gr.tested_alleles)
      ? gr.tested_alleles
      : calledAlleleNames.length
        ? calledAlleleNames
        : assessedAllelesList;
    const covTextPlain = totalSnps
      ? `${calledSnps}/${totalSnps} panel loci called`
      : stateLower === "called" || stateLower === "called_limited"
        ? assessedAllelesList.length || calledAlleleNames.length
          ? `${assessedAllelesList.length || calledAlleleNames.length} panel allele(s) assessed`
          : "Panel loci called (see coverage section)"
        : "Not assayed by SNP panel";
    const actionMeta = deriveGeneActionCategory(gr);
    const verifiedDrugs = validatedDrugsByGene.get(gUpper) || [];
    const explicitDrugs = Array.isArray(gr.drugs)
      ? gr.drugs
      : Array.isArray(gr.impacted_drugs)
        ? gr.impacted_drugs
        : Array.isArray(gr.impactedDrugs)
          ? gr.impactedDrugs
          : [];
    const drugList = (explicitDrugs.length ? explicitDrugs : verifiedDrugs)
      .map((d) => (typeof d === "string" ? d : d?.drug_name || d?.name || d?.medicine || ""))
      .filter(Boolean);
    const phaseSummary =
      String(gr.phase_status || gr.phaseStatus || "").toLowerCase().includes("phase") && candDiplotypes.length
        ? `Phase required. Candidate diplotypes: ${candDiplotypes.join(" or ")}; candidate phenotypes: ${candPhenotypes.join(" / ")}; most cautious: ${gr.most_cautious_phenotype || gr.mostCautiousPhenotype || "Incomplete result"}.`
        : null;
    const reasonEntries = Object.entries(gr.locus_reasons || gr.locusReasons || {}).filter(
      ([, c]) => c && c !== "CALLED"
    );
    const plainLocusIssues = reasonEntries.map(
      ([rs, code]) => `${rs}: ${REASON_CODE_PLAIN_LANGUAGE[code] || "not called"}`
    );
    const _missingLociList = Array.isArray(gr.missing_loci) ? gr.missing_loci : Array.isArray(gr.missingLoci) ? gr.missingLoci : [];
    const _nocallLociList = Array.isArray(gr.indeterminate_loci) ? gr.indeterminate_loci : Array.isArray(gr.indeterminateLoci) ? gr.indeterminateLoci : [];
    const missingLociText = [
      _missingLociList.length ? `Missing: ${_missingLociList.join(", ")}` : null,
      _nocallLociList.length ? `No-call: ${_nocallLociList.join(", ")}` : null,
    ].filter(Boolean).join("; ");
    const rawLim =
      gr.note ||
      (Array.isArray(gr.assay_limitations) && gr.assay_limitations[0]) ||
      (limitations.length ? limitations.join("; ") : null) ||
      (verifiedDrugs.length
        ? `Validated catalog drugs (${verifiedDrugs.length}): ${verifiedDrugs.slice(0, 6).join(", ")}`
        : "No validated PGx medication guidance issued");
    const reasonCode = gr.reason_code || null;
    const reasonText = gr.reason_text || (reasonCode ? getSection102ReasonText(reasonCode) : null);
    const plainNote = [
      phaseSummary,
      gr.review_required || gr.reviewRequired
        ? "Variant detected in incomplete/unverified panel context — clinical laboratory review required before dosing decisions."
        : null,
      supportingVariantsText ? `Supporting variants: ${supportingVariantsText}.` : null,
      sanitizeRawCodesForBody(rawLim),
      reasonText && !String(rawLim).includes(reasonText) ? reasonText : null,
      missingLociText ? `${missingLociText}.` : null,
      plainLocusIssues.length ? `Unresolved loci: ${plainLocusIssues.join("; ")}.` : null,
    ]
      .filter(Boolean)
      .join(" ");

    const dataAvailable =
      gr.data_available !== undefined && gr.data_available !== null
        ? Boolean(gr.data_available)
        : ["called", "called_limited"].includes(stateLower) || (!stateLower && Boolean(gr.data_available));

    return {
      gene: geneSymbol,
      gene_symbol: geneSymbol,
      geneSymbol,
      state: stateRaw || undefined,
      phenotypeSystem,
      phenotype_system: phenotypeSystem,
      isModifierOrProxy,
      diplotype: gr.display_diplotype || gr.displayDiplotype || gr.diplotype || "—",
      display_diplotype: gr.display_diplotype || gr.displayDiplotype || gr.diplotype || null,
      possible_diplotypes: possibleDiplotypes,
      possibleDiplotypes,
      phenotype: displayPhenotype,
      display_phenotype: displayPhenotype,
      displayPhenotype,
      canonical_phenotype: canonicalPhenotype || displayPhenotype,
      canonicalPhenotype: canonicalPhenotype || displayPhenotype,
      effective_phenotype: effectivePhenotype || displayPhenotype,
      effectivePhenotype: effectivePhenotype || displayPhenotype,
      phenotype_basis: gr.phenotype_basis || gr.phenotypeBasis || null,
      phenotypeBasis: gr.phenotype_basis || gr.phenotypeBasis || null,
      activityScore,
      activity_score: activityScore,
      activityScoreDisplay: activityScore != null ? `CPIC AS: ${activityScore}` : "Not defined by CPIC",
      status: statusValue,
      coverageStatus,
      coverage_status: coverageStatus,
      calledSnps,
      totalPanelSnps: totalSnps,
      coverageDisplay:
        activityScore != null ? `CPIC AS: ${activityScore} (${covTextPlain})` : `${covTextPlain}`,
      covTextPlain,
      actionCategory: actionMeta.label,
      actionTone: actionMeta.tone,
      dataAvailable,
      tier: isModifierOrProxy ? null : gr.tier ?? null,
      reviewRequired: Boolean(gr.review_required || gr.reviewRequired),
      phaseStatus: gr.phase_status || gr.phaseStatus || null,
      candidateDiplotypes: candDiplotypes,
      candidatePhenotypes: candPhenotypes,
      mostCautiousPhenotype: gr.most_cautious_phenotype || gr.mostCautiousPhenotype || null,
      missingLoci: Array.isArray(gr.missing_loci) ? gr.missing_loci : Array.isArray(gr.missingLoci) ? gr.missingLoci : [],
      indeterminateLoci: Array.isArray(gr.indeterminate_loci)
        ? gr.indeterminate_loci
        : Array.isArray(gr.indeterminateLoci)
          ? gr.indeterminateLoci
          : [],
      locusReasons: gr.locus_reasons || gr.locusReasons || {},
      reasonCode,
      reason_code: reasonCode,
      reasonText,
      reason_text: reasonText,
      drugs: drugList,
      testedAlleles,
      tested_alleles: testedAlleles,
      called_allele_names: calledAlleleNames,
      calledAlleleNames,
      is_all_reference_wildtype: gr.is_all_reference_wildtype ?? gr.isAllReferenceWildtype ?? null,
      limitations,
      supporting_variants: supportingVariantsRaw,
      supportingVariants: supportingVariantsRaw,
      supportingVariantsText,
      mechanism: gr.mechanism || null,
      cpic_level: gr.cpic_level || gr.cpicLevel || null,
      cpicLevel: gr.cpic_level || gr.cpicLevel || null,
      high_impact_drug_consequence: gr.high_impact_drug_consequence || gr.highImpactDrugConsequence || null,
      highImpactDrugConsequence: gr.high_impact_drug_consequence || gr.highImpactDrugConsequence || null,
      clinical_action_level: gr.clinical_action_level || gr.clinicalActionLevel || null,
      clinicalActionLevel: gr.clinical_action_level || gr.clinicalActionLevel || null,
      matched_rules_count: gr.matched_rules_count ?? gr.matchedRulesCount ?? gr.approved_rules_affecting_count ?? gr.approvedRulesAffectingCount ?? 0,
      matchedRulesCount: gr.matched_rules_count ?? gr.matchedRulesCount ?? gr.approved_rules_affecting_count ?? gr.approvedRulesAffectingCount ?? 0,
      approved_rules_affecting_count: gr.matched_rules_count ?? gr.approved_rules_affecting_count ?? gr.approvedRulesAffectingCount ?? 0,
      approvedRulesAffectingCount: gr.matched_rules_count ?? gr.approved_rules_affecting_count ?? gr.approvedRulesAffectingCount ?? 0,
      interrogated_alleles: Array.isArray(gr.interrogated_alleles) ? gr.interrogated_alleles : [],
      interrogatedAlleles: Array.isArray(gr.interrogated_alleles) ? gr.interrogated_alleles : [],
      assessed_alleles: assessedAllelesList.length ? assessedAllelesList : gr.assessed_alleles || "",
      assessedAlleles: assessedAllelesList.length ? assessedAllelesList : gr.assessed_alleles || "",
      cpic_known_alleles_count: gr.cpic_known_alleles_count ?? gr.cpicKnownAllelesCount ?? null,
      cpic_unassessed_alleles_count: gr.cpic_unassessed_alleles_count ?? gr.cpicUnassessedAllelesCount ?? null,
      cpic_unassessed_alleles_display:
        gr.cpic_unassessed_alleles_display || gr.cpicUnassessedAllelesDisplay || null,
      panel_scope_note: gr.panel_scope_note || gr.panelScopeNote || null,
      provisional: Boolean(gr.provisional),
      plainNote,
      isMetabolizerForGauge:
        !isModifierOrProxy && !["CYP4F2", "VKORC1", "HLA-B*57:01 proxy", "IFNL3"].includes(geneSymbol),
    };
  });

  const hlaTargetsRaw =
    Array.isArray(safeAnalysis.unassayed_clinical_targets) && safeAnalysis.unassayed_clinical_targets.length
      ? safeAnalysis.unassayed_clinical_targets
      : [
          { gene: "HLA-B*58:01", drugs: ["Allopurinol"], note: "Dedicated HLA typing required; not assayed on SNV panel." },
          { gene: "HLA-B*15:02", drugs: ["Carbamazepine", "Oxcarbazepine"], note: "Dedicated HLA typing required; not assayed on SNV panel." },
          { gene: "HLA-A*31:01", drugs: ["Carbamazepine"], note: "Dedicated HLA typing required; not assayed on SNV panel." },
        ];
  const existingGenesSet = new Set(geneRows.map((g) => g.gene));
  const unassayedTargetRows = hlaTargetsRaw
    .filter((t) => t?.gene && !existingGenesSet.has(t.gene))
    .map((t) => ({
      gene: t.gene,
      gene_symbol: t.gene,
      geneSymbol: t.gene,
      state: "not_tested",
      phenotypeSystem: "hla",
      phenotype_system: "hla",
      isModifierOrProxy: true,
      diplotype: "—",
      phenotype: "Targeted HLA genotyping required",
      display_phenotype: "Targeted HLA genotyping required",
      displayPhenotype: "Targeted HLA genotyping required",
      activityScore: null,
      activityScoreDisplay: "Not defined by CPIC",
      status: "Not on this panel",
      coverageStatus: "not_tested",
      coverage_status: "not_tested",
      calledSnps: 0,
      totalPanelSnps: 0,
      coverageDisplay: "Not assayed by SNP panel",
      covTextPlain: "Not assayed by SNP panel",
      actionCategory: "Targeted HLA Typing Needed",
      actionTone: "unavailable",
      dataAvailable: false,
      tier: null,
      reviewRequired: false,
      phaseStatus: null,
      candidateDiplotypes: [],
      candidatePhenotypes: [],
      mostCautiousPhenotype: null,
      missingLoci: [],
      indeterminateLoci: [],
      locusReasons: {},
      reasonCode: null,
      reason_code: null,
      reasonText: null,
      reason_text: null,
      limitations: [],
      supporting_variants: [],
      supportingVariants: [],
      supportingVariantsText: "",
      drugs: Array.isArray(t.drugs) ? t.drugs : [],
      testedAlleles: [],
      plainNote: t.note || "Dedicated HLA typing required before prescribing.",
      isMetabolizerForGauge: false,
    }));

  const genesWithCalls = geneRows.filter((g) => g.dataAvailable).length;
  const genesConfirmedNormal = geneRows.filter(
    (g) => !g.isModifierOrProxy && g.dataAvailable && g.coverageStatus === "complete" && g.tier === 2
  ).length;
  const abnormalActionableGenesCount = geneRows.filter(
    (g) => !g.isModifierOrProxy && g.dataAvailable && g.tier != null && g.tier !== 2
  ).length;

  const activeMedList = extractMedicationNames(patientInfo, safeAnalysis, activeChartMeds);

  const findMatchedMedRow = (medName, medToken) => {
    const token = medToken || normalizeMedicationToken(medName);
    if (!token) return null;
    return (
      rows.find((r) => normalizeMedicationToken(r.medicine) === token) ||
      rows.find((r) => {
        const rowToken = normalizeMedicationToken(r.medicine);
        if (!rowToken || rowToken.length < 4) return false;
        return token.startsWith(rowToken) || rowToken.startsWith(token);
      }) ||
      null
    );
  };
  const findPhenoAlert = (medName, medToken) => {
    const token = medToken || normalizeMedicationToken(medName);
    return phenoAlerts.find((a) => {
      const candidates = [a?.medication, a?.drug, a?.perpetrator_drug, a?.perpetrator, a?.canonical_name, a?.input]
        .map((v) => normalizeMedicationToken(v))
        .filter(Boolean);
      return candidates.some((am) => am === token || (token && token.length >= 4 && (token.startsWith(am) || am.startsWith(token))));
    });
  };

  const activeMedEvaluations = activeMedList.map((medName) => {
    const baseToken = normalizeMedicationToken(medName);
    const matchedRow = findMatchedMedRow(medName, baseToken);
    const phenoMatch = findPhenoAlert(medName, baseToken);
    if (!matchedRow) {
      return {
        drug: medName,
        medication: medName,
        gene: phenoMatch?.target_enzyme || phenoMatch?.gene || "Not in Panel Ruleset",
        driverGene: phenoMatch?.target_enzyme || "Not in Panel Ruleset",
        diplotype: phenoMatch ? "See gene summary" : "Not Assessed",
        phenotype: phenoMatch
          ? phenoMatch.new_phenotype || phenoMatch.phenotype || "Phenoconversion possible"
          : "Not in catalog",
        recommendationKey: "NOT ASSESSED",
        recommendation_key: "NOT ASSESSED",
        severity: "n/a",
        provisional: false,
        isActionable: false,
        isClinicalKey: false,
        isStandard: false,
        hasPhenoconversion: Boolean(phenoMatch),
        isPhenoconversion: Boolean(phenoMatch),
        phenoconversion: phenoMatch || null,
        sourceAuthority: matchedRow?.sourceAuthority || "None",
        sourceVersion: matchedRow?.sourceVersion || "n/a",
        reasonCode: null,
        reasonText: null,
        populationReasonCode: null,
        populationReasonText: null,
        summary:
          phenoMatch?.note ||
          "Medication is not covered by the curated pharmacogenomic catalog; do not assume a standard response.",
      };
    }
    const driverGr = geneRows.find((g) => matchedRow.genes_involved.includes(g.gene));
    return {
      drug: medName,
      medication: medName,
      gene: matchedRow.driverGene,
      driverGene: matchedRow.driverGene,
      diplotype: driverGr ? `${driverGr.diplotype} (${driverGr.covTextPlain})` : "See gene summary",
      phenotype: driverGr ? driverGr.phenotype : getNonKeyClinicalStatusPlain(matchedRow),
      recommendationKey: matchedRow.recommendation_key,
      recommendation_key: matchedRow.recommendation_key,
      severity: matchedRow.severity,
      provisional: matchedRow.provisional,
      isActionable: Boolean(matchedRow.isActionable),
      isClinicalKey: Boolean(matchedRow.isClinicalKey),
      isStandard: Boolean(matchedRow.isStandard),
      hasPhenoconversion: Boolean(phenoMatch),
      isPhenoconversion: Boolean(phenoMatch),
      phenoconversion: phenoMatch || null,
      sourceAuthority: matchedRow.sourceAuthority || "None",
      sourceVersion: matchedRow.sourceVersion || "n/a",
      reasonCode: matchedRow.reasonCode || null,
      reasonText: matchedRow.reasonText || null,
      populationReasonCode: matchedRow.populationReasonCode || null,
      populationReasonText: matchedRow.populationReasonText || null,
      summary: phenoMatch?.note || matchedRow.displayBasis || matchedRow.whyWithheldPlain,
    };
  });

  let mrs;
  if (activeMedList.length === 0) {
    mrs = {
      applicable: false,
      score: null,
      riskLevel: "Not Applicable",
      summary: "Not applicable — no active medications reported.",
      componentsText: "Enter current or planned prescriptions to evaluate active regimen conflicts.",
    };
  } else {
    const activeActionable = activeMedEvaluations.filter((m) =>
      ["TOXICITY", "LACK OF EFFICACY", "REDUCE", "INCREASE"].includes(m.recommendationKey)
    );
    const conflictPts = Math.min(60, activeActionable.length * 20);
    const phenoPts = Math.min(30, phenoAlerts.length * 15);
    const highSevPts = activeActionable.some((m) => m.severity === "Critical" || m.severity === "Major") ? 10 : 0;
    const score = Math.min(100, conflictPts + phenoPts + highSevPts);
    const riskLevel =
      score >= 50
        ? "High Active-Regimen Risk"
        : score >= 20
          ? "Moderate Active-Regimen Risk"
          : "Low Active-Regimen PGx Risk (Within Tested Scope)";
    mrs = {
      applicable: true,
      score,
      riskLevel,
      summary: `${score} / 100 (${riskLevel})`,
      componentsText: `Active Rx Conflicts (+${conflictPts}) · Phenoconversion (+${phenoPts}) · High-Severity Alert (+${highSevPts})`,
    };
  }

  const blockedDrugsByGene = new Map();
  withheldRows.forEach((r) => {
    if (r.recommendation_key === "NOT ASSESSED" || r.recommendation_key === "INFORMATIONAL") {
      return;
    }
    r.genes_involved.forEach((gSym) => {
      const k = String(gSym || "").toUpperCase();
      if (!blockedDrugsByGene.has(k)) blockedDrugsByGene.set(k, []);
      if (!blockedDrugsByGene.get(k).includes(r.medicine)) {
        blockedDrugsByGene.get(k).push(r.medicine);
      }
    });
  });

  const whatWouldComplete = [];
  geneRows.forEach((gr) => {
    if (
      gr.coverageStatus === "complete" &&
      !gr.missingLoci.length &&
      !gr.indeterminateLoci.length &&
      gr.status !== "Orientation Unverified" &&
      gr.phaseStatus !== "Phase required" &&
      !gr.reviewRequired
    ) {
      return;
    }
    const blocked = blockedDrugsByGene.get(String(gr.gene || "").toUpperCase()) || [];
    const unresolved = Array.from(new Set([...(gr.missingLoci || []), ...(gr.indeterminateLoci || [])]));
    const reasonsPlain = unresolved.map((rs) => {
      const code = gr.locusReasons?.[rs];
      return `${rs} (${REASON_CODE_PLAIN_LANGUAGE[code] || (gr.missingLoci.includes(rs) ? "not present in upload" : "requires confirmation")})`;
    });
    let actionNeeded = "";
    if (gr.status === "Orientation Unverified") {
      actionNeeded = "Confirm GRCh38 (hg38) genome build / counted allele, or upload nucleotide genotypes.";
    } else if (gr.phaseStatus === "Phase required") {
      actionNeeded = `Obtain phased genotyping to distinguish ${gr.candidateDiplotypes.join(" vs ")}.`;
    } else if (gr.gene === "CYP2D6" || gr.gene === "UGT1A1") {
      actionNeeded =
        gr.gene === "CYP2D6"
          ? "Assay missing SNVs and perform dedicated CNV (*5 deletion / *1xN duplication) testing."
          : "Perform dedicated UGT1A1*28 TA-repeat sizing (cannot be called from SNP dosage).";
    } else if (gr.reviewRequired) {
      actionNeeded = "Clinical pharmacist / lab review of detected variant against full reference haplotypes.";
    } else {
      actionNeeded = "Assay missing/unresolved loci in a clinical PGx panel.";
    }
    whatWouldComplete.push({
      gene: gr.gene,
      status: gr.status,
      lociList: unresolved,
      missingOrUnresolvedPlain: reasonsPlain.length ? reasonsPlain.join("; ") : gr.covTextPlain,
      blockedDrugs: blocked,
      unblocksCount: blocked.length,
      actionNeeded,
    });
  });
  unassayedTargetRows.forEach((hla) => {
    const blocked = blockedDrugsByGene.get(String(hla.gene || "").toUpperCase()) || hla.drugs || [];
    whatWouldComplete.push({
      gene: hla.gene,
      status: "Targeted HLA Testing Needed",
      lociList: [],
      missingOrUnresolvedPlain: "Not included on biallelic SNP dosage panel.",
      blockedDrugs: blocked,
      unblocksCount: blocked.length,
      actionNeeded: `Order dedicated HLA typing for ${hla.gene}.`,
    });
  });
  if (palindromicWithheldLoci.length > 0) {
    whatWouldComplete.push({
      gene: "Palindromic SNPs",
      status: "Strand Ambiguous",
      lociList: palindromicWithheldLoci,
      missingOrUnresolvedPlain: palindromicWithheldLoci.join(", "),
      blockedDrugs: ["Loci withheld due to ambiguous A/T or C/G strand"],
      unblocksCount: 0,
      actionNeeded: "Include non-palindromic reference markers or submit a forward-strand VCF / declared build.",
    });
  }
  whatWouldComplete.sort((a, b) => (b.unblocksCount || 0) - (a.unblocksCount || 0) || String(a.gene).localeCompare(String(b.gene)));

  const canonicalPatient = safeAnalysis.patient || {};
  const pickPatientValue = (...values) => {
    const found = values.find((v) => v !== undefined && v !== null && String(v).trim() !== "");
    return found !== undefined ? found : "";
  };
  const pName = formatPatientDisplayName(
    pickPatientValue(patientInfo?.patientName, patientInfo?.name, canonicalPatient.name, canonicalPatient.full_name) || ""
  );
  const dobStr = normalizeDisplayDob(pickPatientValue(dobInput, canonicalPatient.dob, canonicalPatient.date_of_birth), effectiveNow);
  const ageStr = ageYears != null ? `${ageYears} years` : "Not Recorded";
  const genderStr =
    pickPatientValue(patientInfo?.gender, patientInfo?.sex, canonicalPatient.gender, canonicalPatient.sex, "Not Specified") ||
    "Not Specified";
  const heightStr = patientInfo?.height ? `${patientInfo.height} cm` : canonicalPatient.height ? `${canonicalPatient.height} cm` : "Not Recorded";
  const weightStr = patientInfo?.weight ? `${patientInfo.weight} kg` : canonicalPatient.weight ? `${canonicalPatient.weight} kg` : "Not Recorded";
  const patientAncestry =
    pickPatientValue(
      patientInfo?.ancestry,
      patientInfo?.ethnicity,
      patientInfo?.population,
      patientInfo?.race,
      canonicalPatient.ancestry,
      canonicalPatient.ethnicity,
      canonicalPatient.population,
      safeAnalysis.ancestry,
      "Not Specified"
    ) || "Not Specified";
  const patientSmoking = pickPatientValue(
    patientInfo?.smokingStatus,
    patientInfo?.smoking,
    patientInfo?.smoking_status,
    canonicalPatient.smoking_status,
    canonicalPatient.smoking,
    canonicalPatient.smokingStatus,
    safeAnalysis.smoking_status,
    "Not Specified"
  ) || "Not Specified";
  const patientHepatic = pickPatientValue(
    patientInfo?.hepaticStatus,
    patientInfo?.hepatic,
    patientInfo?.hepatic_status,
    patientInfo?.liverFunction,
    canonicalPatient.hepatic_status,
    canonicalPatient.hepatic,
    safeAnalysis.hepatic_status,
    "Not Specified"
  ) || "Not Specified";
  const patientEgfr = pickPatientValue(
    patientInfo?.egfr,
    patientInfo?.eGFR,
    patientInfo?.renalFunction,
    patientInfo?.renal_status,
    canonicalPatient.egfr,
    canonicalPatient.eGFR,
    canonicalPatient.renal_status,
    safeAnalysis.egfr,
    "Not Recorded"
  ) || "Not Recorded";
  const patientIdCandidate = String(
    pickPatientValue(patientInfo?.patientId, patientInfo?.patient_id, canonicalPatient.patient_id, canonicalPatient.id, "")
  ).trim();
  const accessionId =
    patientInfo?.sample_id ||
    patientInfo?.mrn ||
    patientInfo?.labId ||
    patientInfo?.accession ||
    patientInfo?.sampleId ||
    (patientIdCandidate && !/^\d+$/.test(patientIdCandidate) ? patientIdCandidate : null) ||
    "Unassigned";
  const clinicianName = normalizeClinicianDisplay(
    patientInfo?.ordering_physician || patientInfo?.referringDoctor || centerInfo?.clinicianName || ""
  );
  const hasCustomCenter = Boolean(centerInfo?.name && centerInfo.name.trim());
  const centerName = hasCustomCenter
    ? centerInfo.name.trim()
    : "CLINICAL PHARMACOGENOMICS DECISION SUPPORT";
  const clinicFacility =
    patientInfo?.clinicName ||
    patientInfo?.clinic ||
    (hasCustomCenter ? centerInfo.name.trim() : "Clinical Decision Support Platform");

  const snapProv = provenance.cpic_snapshot || {};
  const attributionFooterText = provenance.attribution_footer_text || DEFAULT_ATTRIBUTION_FOOTER;

  const genePanelMetadata =
    Array.isArray(safeAnalysis.gene_panel_metadata) && safeAnalysis.gene_panel_metadata.length
      ? safeAnalysis.gene_panel_metadata.map((item) => ({
          gene: item.gene,
          role: `${item.phenotype_system || "pharmacogene"} target`,
          medications: (item.drugs || []).join(", ") || "See medication directory",
          significance: `Assayed loci: ${(item.assayed_rsids || []).join(", ")}`,
          guidelines: (item.sources || []).join(" · ") || "See methodology and references",
        }))
      : geneRows.map((gr) => {
          const rsids = Array.from(
            new Set(
              (Array.isArray(gr.interrogated_alleles) ? gr.interrogated_alleles : []).flatMap(
                (a) => (Array.isArray(a?.rsids) ? a.rsids : [])
              )
            )
          );
          return {
            gene: gr.gene,
            role: `${gr.phenotypeSystem || "pharmacogene"} target`,
            medications: (gr.drugs || []).join(", ") || "See medication directory",
            significance: rsids.length
              ? `Assayed loci: ${rsids.join(", ")}`
              : "Assayed loci: see coverage section",
            guidelines: "See methodology and references",
          };
        });

  const specialtyNames = Array.isArray(safeAnalysis.specialty_catalog) && safeAnalysis.specialty_catalog.length
    ? safeAnalysis.specialty_catalog.map((s) => (typeof s === "string" ? s : s?.name)).filter(Boolean)
    : Array.isArray(safeAnalysis.specialty_directory) && safeAnalysis.specialty_directory.length
      ? safeAnalysis.specialty_directory.map((s) => s?.specialty_name).filter(Boolean)
      : Array.from(new Set(rows.map((r) => r.specialty).filter(Boolean)));

  const branchNotes = [];
  if (isPediatric) {
    branchNotes.push("Pediatric patient (<18y): adult fixed-dose instructions are suppressed; age-specific dosing applies.");
  }
  if (rows.some((r) => ["Azathioprine", "Mercaptopurine", "Thioguanine"].includes(r.medicine))) {
    branchNotes.push("Thiopurine dosing depends on clinical indication (malignant vs non-malignant) per CPIC/DPWG.");
  }
  if (activeMedList.length > 0) {
    branchNotes.push(`Active medications reviewed (${activeMedList.join(", ")}) for phenoconversion and co-medication interactions.`);
  }

  const relObj = safeAnalysis.release || {};
  const rawValidationStatus = String(
    relObj.clinical_validation_status || provenance.clinical_validation_status || "unvalidated_provisional"
  );
  const isReleaseValidated = rawValidationStatus.toLowerCase() === "validated";
  const ruleMode = relObj.rule_mode || provenance.rule_mode || "approved_only";
  const clinpgxContentEnabled =
    relObj.clinpgx_content_enabled !== undefined
      ? Boolean(relObj.clinpgx_content_enabled)
      : provenance.clinpgx_content_enabled !== undefined
        ? Boolean(provenance.clinpgx_content_enabled)
        : true;
  const withheldSummary = safeAnalysis.withheld_summary || provenance.withheld_summary || {
    draft_awaiting_review: 0,
    draft_no_tier: provenance.cpic_draft_awaiting_tier_total || 0,
    local_incomplete: relObj.withheld_local_rules_count || provenance.withheld_local_rules_count || 0,
    population_not_specified: 0,
    total_withheld: (provenance.cpic_draft_awaiting_tier_total || 0) + (provenance.withheld_local_rules_count || 0),
  };
  const noApprovedRulesPanel = safeAnalysis.no_approved_rules_panel || null;
  const reasonCodeCounts = safeAnalysis.reason_code_counts || provenance.reason_code_counts || {};
  const medicationSectionReasonCode =
    safeAnalysis.medication_section_reason_code || (activeMedList.length === 0 ? "NO_MEDICATION_LIST" : null);
  const medicationSectionReasonText =
    safeAnalysis.medication_section_reason_text ||
    (medicationSectionReasonCode ? getSection102ReasonText(medicationSectionReasonCode) : null);
  const clinpgxReasonCode =
    safeAnalysis.clinpgx_reason_code || (!clinpgxContentEnabled ? "CLINPGX_CONTENT_DISABLED" : null);
  const clinpgxReasonText =
    safeAnalysis.clinpgx_reason_text || (clinpgxReasonCode ? getSection102ReasonText(clinpgxReasonCode) : null);

  return {
    releaseState: {
      releaseCode: relObj.release_code || provenance.release_code || "UNVERSIONED",
      validationStatus: rawValidationStatus,
      isValidated: isReleaseValidated,
      provisional: !isReleaseValidated,
      ruleMode,
      operatingState: safeAnalysis.operating_state || (isReleaseValidated ? "validated_clinical" : "provisional_non_clinical"),
      withheldSummary,
      noApprovedRulesPanel,
      reasonCodeCounts,
      clinpgxContentEnabled,
      clinpgxReasonCode,
      clinpgxReasonText,
      medicationSectionReasonCode,
      medicationSectionReasonText,
    },
    patient: {
      name: pName,
      dob: dobStr,
      ageYears,
      ageDisplay: ageStr,
      gender: genderStr,
      heightDisplay: heightStr,
      weightDisplay: weightStr,
      mrn: patientInfo?.mrn || accessionId,
      ancestry: patientAncestry,
      ethnicity: patientAncestry,
      smokingStatus: patientSmoking,
      hepaticStatus: patientHepatic,
      egfr: patientEgfr,
      patientAncestry,
      patientSmoking,
      patientHepatic,
      patientEgfr,
      accessionId,
      specimen: patientInfo?.specimen_type || patientInfo?.specimen || canonicalPatient.specimen_type || "Uploaded Genotype File",
      clinicianName,
      clinicFacility,
      hasCustomCenter,
      centerName,
      centerLogo: centerInfo?.logo || "/tectum-logo.png",
      repDate:
        formatDisplayDate(reportNow, "en-GB") ||
        reportNow.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      reportId: `PGX-${String(accessionId).replace(/[^A-Z0-9-]/gi, "")}`,
      isPediatric,
      pediatricNotice,
      anthropometricWarnings,
      activeMedList,
      activeRxText: activeMedList.length > 0 ? activeMedList.join(", ") : "None Documented",
      activeMedEvaluations,
    },
    inputAndAssumptions: {
      formatPlain: translateFormatToPlainLanguage(safeAnalysis.format_label),
      variantsRead: safeAnalysis.total_file_rows ?? uploadedVariants.length,
      variantsParsed: safeAnalysis.rows_parsed ?? 0,
      variantsMatchedPanel: safeAnalysis.variants_detected ?? 0,
      nonPanelCount: safeAnalysis.non_panel_variants_count ?? 0,
      noCallCount: safeAnalysis.no_call_count ?? 0,
      indeterminateCount: safeAnalysis.indeterminate_count ?? 0,
      duplicateRows: safeAnalysis.duplicate_rows ?? 0,
      discordantDuplicates: safeAnalysis.discordant_duplicate_groups ?? 0,
      genomeBuild: genomeBuildDisplay,
      dosageBuild,
      countedAllele: dosageCountedAllele,
      dosageConventionAssumed,
      assumptionImpactText: dosageConventionAssumed
        ? `Numeric 0/1/2 values were interpreted assuming 0 = 0 copies and 2 = 2 copies of the reference panel's '${dosageCountedAllele}' allele. Every clinical recommendation derived from this upload (including Standard rows) carries a Provisional badge until confirmed against the source laboratory convention. Orientation-sensitive loci (e.g., CYP3A5 rs776746) remain without a decision when build/nucleotides are absent.`
        : "Nucleotide genotypes or verified allele definitions were provided; no unverified numeric dosage assumption was required.",
      palindromicWithheldLoci,
      palindromicNotice: palindromicWithheldLoci.length
        ? `Palindromic A/T or C/G loci (${palindromicWithheldLoci.join(", ")}) could not be resolved because the upload did not contain sufficient non-palindromic strand evidence to confirm allele orientation.`
        : null,
      appliedColumnMapping: provenance.applied_column_mapping || parseReport.applied_column_mapping || null,
    },
    genes: {
      cpicActivityScoreGenes: Array.from(cpicAsGenes),
      rows: [...geneRows, ...unassayedTargetRows],
      coreRows: geneRows,
      unassayedTargets: unassayedTargetRows,
      totalCoreGenes: geneRows.length,
      genesWithCalls,
      genesConfirmedNormal,
      actionableAbnormalGenesCount: abnormalActionableGenesCount,
    },
    catalog: {
      rows,
      assessedRows,
      actionableRows,
      standardRows,
      withheldRows,
      withheldGroups,
      withheldSummaryLine,
      specialtyNames,
      specialtiesAffected: specsAffectedSet.size,
      countsSummaryLine: `${assessedRows.length} assessed of ${rows.length} in catalog`,
    },
    counts: {
      catalogTotal: rows.length,
      assessed: assessedRows.length,
      actionable: actionableRows.length,
      standard: standardRows.length,
      withheld: withheldRows.length,
      toxicity: toxicityCount,
      lackOfEfficacy: lackOfEfficacyCount,
      increase: increaseCount,
      reduce: reduceCount,
    },
    mrs,
    phenoconversionAlerts: phenoAlerts,
    whatWouldComplete,
    howToRead: {
      title: "How to read this report",
      points: [
        "Confirmed findings only: a gene receives a call (or a drug receives a clinical key: TOXICITY, LACK OF EFFICACY, INCREASE, REDUCE, STANDARD) only when all required panel variants are present and validated.",
        "Standard means 'No genetic adjustment indicated by the genes assessed' — it does not test every gene or guarantee absence of non-genetic side effects.",
        "Provisional badge: whenever an uploaded file uses numeric 0/1/2 counts without a declared allele convention, clinical recommendations carry a Provisional flag until verified.",
        "Medicines without a decision are grouped in the summary below and explained under 'What would complete this report'.",
      ],
    },
    clinicianSummary: {
      title: "Summary for clinicians",
      actionableCount: actionableRows.length,
      actionableHighlights: actionableRows.slice(0, 6).map((r) => ({
        medicine: r.medicine,
        driverGene: r.driverGene,
        key: r.recommendation_key,
        severity: r.severity,
        reason: r.displayBasis,
      })),
      coverageGapsCount: whatWouldComplete.length,
      coverageGapGenes: whatWouldComplete.map((w) => w.gene),
      branchNotes,
    },
    genePanelMetadata,
    provenance: {
      engineVersion: provenance.engine_version || "2.1.0",
      releaseCode: provenance.release_code || "UNVERSIONED",
      validationStatus: provenance.clinical_validation_status || "UNVALIDATED_PROVISIONAL_RULESET",
      cpicSnapshotSha256: snapProv.snapshot_sha256 || "",
      cpicRetrievedAtUtc: snapProv.retrieved_at_utc || "2026-12-08T10:25:53.723943+00:00",
      cpicApiVersions: snapProv.api_versions || {},
      guidelineProvenance: Array.isArray(provenance.guideline_provenance) ? provenance.guideline_provenance : [],
      inputFileSha256: provenance.input_file_sha256 || "",
      attributionFooterText,
    },
    references: PEER_REVIEWED_REFERENCES,
    glossary: TERMINOLOGY_GLOSSARY,
    technicalAppendix: {
      rawFormatLabel: safeAnalysis.format_label || "Unknown",
      countsByReason: provenance.counts_by_reason || safeAnalysis.reason_counts || {},
      validationErrors: Array.isArray(safeAnalysis.validation_errors) ? safeAnalysis.validation_errors : [],
      rawWithheldRows: withheldRows.map((r) => ({
        medicine: r.medicine,
        specialty: r.specialty,
        driverGene: r.driverGene,
        status: r.recommendation_key,
        whyWithheldRaw: r.why_withheld || r.actionability_basis || "",
      })),
      rawGeneCodes: geneRows
        .filter((g) => Object.values(g.locusReasons || {}).some((c) => c && c !== "CALLED"))
        .map((g) => ({
          gene: g.gene,
          locusReasons: g.locusReasons,
        })),
    },
  };
}
