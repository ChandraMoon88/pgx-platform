// Single presentation layer for canonical PGx reports (Round 4).
// Every clinical-facing component/export must render decisions and genes
// through this module. Internal engine states/codes live only in the
// Audit tab (presentation/audit) and the backend validator/audit views.

export const DECISION_KEYS = [
  "Toxicity",
  "Lack of Efficacy",
  "Increased Dose",
  "Decreased Dose",
  "Standard",
];

const TIER_TO_KEY = {
  toxicity: "Toxicity",
  inefficacy: "Lack of Efficacy",
  "lack of efficacy": "Lack of Efficacy",
  "lack of efficiency": "Lack of Efficacy",
  "increased dose": "Increased Dose",
  increase: "Increased Dose",
  "reduced dose": "Decreased Dose",
  "decreased dose": "Decreased Dose",
  reduce: "Decreased Dose",
  standard: "Standard",
};

// Coloured pill styles per decision key (text label only, no symbols).
export const DECISION_PILL_STYLES = {
  Toxicity: { bg: "#FDECEC", border: "#A4262C", color: "#7A1F24" },
  "Lack of Efficacy": { bg: "#F3E8F7", border: "#7A3D8C", color: "#5B2A6E" },
  "Increased Dose": { bg: "#E3EFFA", border: "#1D5FA8", color: "#17497F" },
  "Decreased Dose": { bg: "#FDF0DC", border: "#8F5200", color: "#6F3E00" },
  Standard: { bg: "#E2F3E9", border: "#1B6F45", color: "#14532D" },
};

export const DECISION_SORT_RANK = {
  Toxicity: 0,
  "Lack of Efficacy": 1,
  "Increased Dose": 2,
  "Decreased Dose": 3,
  Standard: 4,
};

/**
 * The one decision a drug displays, or null when it has none.
 * A decision exists only when the engine assigned a tier from an approved
 * rule (tier field), which already guarantees driving genes were called
 * and counted-allele verification passed (engine + validator enforce this).
 */
export function displayDecision(drug) {
  if (!drug) return null;
  const rawTier = drug.tier ?? drug.recommendation_tier ?? null;
  if (rawTier == null || rawTier === "") return null;
  const key = TIER_TO_KEY[String(rawTier).trim().toLowerCase()];
  return key && DECISION_KEYS.includes(key) ? key : null;
}

/** Plain genotype + phenotype for a called gene; null otherwise. */
export function displayGene(gene) {
  if (!gene) return null;
  const state = String(gene.state || "").toLowerCase();
  if (state !== "called" && state !== "called_limited") return null;
  return {
    genotype: gene.display_diplotype || gene.displayDiplotype || gene.diplotype || "—",
    phenotype: gene.display_phenotype || gene.displayPhenotype || gene.phenotype || "—",
  };
}

/**
 * What would complete a result for a drug without a decision:
 * the first rule-required gene that is incomplete, with its missing rsIDs.
 */
export function decisionBlockerText(drug, geneBySymbol) {
  if (!drug || !geneBySymbol) return "—";
  const rel = drug.related_genes || [];
  for (const gs of rel) {
    const g = geneBySymbol[String(gs).toLowerCase()];
    if (!g) continue;
    const st = String(g.state || "").toLowerCase();
    if (st === "called" || st === "called_limited") continue;
    const total = g.total_panel_snps ?? g.totalPanelSnps ?? 0;
    if (total === 0) return "Gene not on this panel";
    // Defined template (Round 6 Part C-e): encoding-unverified loci.
    const unverified = (drug.unverified_rsids || []).filter((r) => (g.indeterminate_loci || []).includes(r));
    const indet = unverified.length ? unverified : [...(g.indeterminate_loci || [])];
    const missing = [...(g.missing_loci || [])];
    if (indet.length && !missing.length) return `Verify how ${gs} ${indet.join(", ")} was encoded`;
    const all = [...missing, ...indet];
    return all.length ? `Add ${gs} ${all.join(", ")}` : `More data needed for ${gs}`;
  }
  return "—";
}

export const INCOMPLETE_RESULT_LABEL = "Incomplete result";

/**
 * Map any raw tier/recommendation value (canonical tier, legacy
 * recommendation_key, or symbol) to its single decision label, or null
 * when the value carries no decision. Exports must use this instead of
 * maintaining their own label maps (Round 5 Step 2).
 */
export function decisionLabelForValue(value) {
  if (value == null || value === "") return null;
  if (typeof value === "object") return displayDecision(value) ?? decisionLabelForValue(value.tier ?? value.recommendation_tier ?? value.recommendation_key ?? value.recommendation ?? value.symbol ?? value.key ?? "");
  const normalized = String(value).toLowerCase().replace(/[^a-z]+/g, " ").trim().replace(/\s+/g, " ");
  if (!normalized) return null;
  const direct = TIER_TO_KEY[normalized];
  if (direct) return direct;
  if (normalized.includes("lack of efficacy") || normalized.includes("ineffic") || normalized === "lack of efficiency") return "Lack of Efficacy";
  if (normalized.includes("toxic") || normalized === "safety") return "Toxicity";
  if (normalized.includes("increas")) return "Increased Dose";
  if (normalized.includes("reduc") || normalized.includes("decreas")) return "Decreased Dose";
  if (normalized.includes("standard")) return "Standard";
  return null;
}

function hexToRgb(hex) {
  const h = String(hex || "").replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/**
 * Badge for exports: label from decisionLabelForValue (or the plain
 * incomplete label) with pill colours. No glyph prefixes, no local maps.
 */
export function decisionBadgeForValue(value) {
  const label = decisionLabelForValue(value);
  if (!label) {
    return {
      label: INCOMPLETE_RESULT_LABEL,
      fillRgb: [241, 245, 249],
      colRgb: [51, 65, 85],
      fillHex: "F1F5F9",
      colorHex: "334155",
    };
  }
  const style = DECISION_PILL_STYLES[label];
  return {
    label,
    fillRgb: hexToRgb(style.bg),
    colRgb: hexToRgb(style.color),
    fillHex: style.bg.replace("#", ""),
    colorHex: style.color.replace("#", ""),
  };
}

export const NO_RULE_STATE = "No dosing rule in this knowledge base";

/** Internal-state matchers (raw states stay inside this module + Audit). */
export function isNoDosingRuleState(drug) {
  const s = String(drug?.state || "");
  return s === "No dosing rule in this knowledge base" || s === "No relationship in this knowledge base for the panel genes";
}

export function isNoDosingRuleActionLevel(gene) {
  return String(gene?.clinical_action_level || "") === "No dosing rule";
}

export function isIncompleteStatus(status, state) {
  return status === "Indeterminate" || String(state || "").toLowerCase() === "indeterminate";
}

// Defined whole-field templates (Round 6 Part C): labels come from fields.
// No free-text word replacement is performed anywhere in presentation code.
const TOKEN_LABELS = {
  unvalidated_provisional: "unvalidated provisional",
  UNVALIDATED_PROVISIONAL: "UNVALIDATED PROVISIONAL",
  provisional_non_clinical: "provisional — not for clinical use",
  approved_only: "approved entries only",
  numeric_dosage_012: "0/1/2 numeric dosage",
  dosage_012: "0/1/2 dosage",
  numeric_dosage: "numeric dosage",
  declared_or_companion: "declared or companion file",
  "covers_cnv=false": "copy number variations were not assessed",
  vcf_gt: "VCF genotype",
  forward_ref_alt: "forward strand",
};

/** Label for a whole stored token/code field; unknown values pass verbatim. */
export function tokenLabel(token) {
  const s = token == null ? "" : String(token);
  return TOKEN_LABELS[s] ?? s;
}

const INTERNAL_FIELD_PHRASES = [
  "indeterminate",
  "not tested",
  "not assessed",
  "not confirmed",
  "uncalled",
  "evidence only",
  "evidence-only",
  "no dosing rule",
  "no kb relationship",
  "kb relationship",
  "no relationship",
  "draft cpic",
  "withheld",
  "reflex",
  "no result",
  "dosing rule matched",
  "no active dosing rule",
  "an active dosing rule",
  "rule exists",
];

/**
 * Whole-field template for short status/state fields: a field whose value is
 * (or contains) an internal state phrase displays as the defined
 * "Incomplete result" label; all other values pass verbatim. Sentences are
 * never rewritten word-by-word.
 */
/** True when a short field value carries internal-state wording. */
export function hasInternalFieldWording(value) {
  const low = String(value ?? "").toLowerCase();
  return INTERNAL_FIELD_PHRASES.some((p) => low.includes(p)) || /\brule(s)?\b/.test(low);
}

export function clinicalFieldLabel(value) {
  const s = value == null ? "" : String(value).trim();
  if (!s) return s;
  const low = s.toLowerCase();
  if (INTERNAL_FIELD_PHRASES.some((p) => low.includes(p))) return INCOMPLETE_RESULT_LABEL;
  return s;
}

const NON_DECISION_STYLES = {
  warning: { bg: "#FEF3C7", border: "#F59E0B", color: "#92400E" },
  info: { bg: "#E0E7FF", border: "#818CF8", color: "#3730A3" },
  muted: { bg: "#F1F5F9", border: "#94A3B8", color: "#475569" },
  neutral: { bg: "#F8FAFC", border: "#CBD5E1", color: "#64748B" },
};

/**
 * Honest non-decision status badge for Section 5 (mirrors backend
 * _shared_status_label in pgx_report_engine.py without banned wording).
 */
export function nonDecisionStatus(drug) {
  if (!drug) return { label: "No guideline action on file", tone: "neutral", ...NON_DECISION_STYLES.neutral };
  if (drug.status_label && !hasInternalFieldWording(drug.status_label)) {
    const tone = drug.status_tone && NON_DECISION_STYLES[drug.status_tone] ? drug.status_tone : "neutral";
    return { label: drug.status_label, tone, ...NON_DECISION_STYLES[tone] };
  }
  if (drug.withheld_pending_verification) {
    return { label: "Encoding unverified", tone: "warning", ...NON_DECISION_STYLES.warning };
  }
  if (drug.requires_enzyme_assay) {
    return { label: "More data needed", tone: "warning", ...NON_DECISION_STYLES.warning };
  }
  const rc = String(drug.reason_code || "").toUpperCase();
  if (
    rc === "SEX_REQUIRED_X_LINKED" ||
    rc === "DIRECT_HLA_TYPING_REQUIRED" ||
    rc === "AGE_REQUIRED_PEDIATRIC_GUARD" ||
    rc === "REQUIRED_VARIANT_MISSING" ||
    rc === "AMBIGUOUS_DIPLOTYPE"
  ) {
    return { label: "More data needed", tone: "warning", ...NON_DECISION_STYLES.warning };
  }
  if (rc === "GENE_NOT_ON_PANEL" || rc === "NOT_ASSAYABLE_VARIANT") {
    return { label: "Not on panel", tone: "muted", ...NON_DECISION_STYLES.muted };
  }
  if (rc === "RULES_WITHHELD_DRAFT" || rc === "RULES_WITHHELD_NO_TIER") {
    return { label: "Awaiting review", tone: "info", ...NON_DECISION_STYLES.info };
  }
  if (drug.has_cpic_ab_pair) {
    return { label: "Not covered by this knowledge base", tone: "muted", ...NON_DECISION_STYLES.muted };
  }
  if (drug.three_state === "Not assessed") {
    return { label: "More data needed", tone: "warning", ...NON_DECISION_STYLES.warning };
  }
  const st = String(drug.state || "").toLowerCase();
  if (st.startsWith("evidence only")) {
    return { label: "No guideline action on file", tone: "info", ...NON_DECISION_STYLES.info };
  }
  return { label: "No guideline action on file", tone: "neutral", ...NON_DECISION_STYLES.neutral };
}

/** Concise explanation for non-decision rows when no specific locus blocker exists. */
export function nonDecisionDirective(drug, geneBySymbol) {
  const rc = String(drug?.reason_code || "").toUpperCase();
  if (rc === "SEX_REQUIRED_X_LINKED") {
    return "Provide validated biological sex (male/female) for X-linked G6PD phenotype assignment";
  }
  if (rc === "DIRECT_HLA_TYPING_REQUIRED") {
    return "Provide direct HLA typing (HLA-B*58:01 / HLA-B*15:02 / HLA-A*31:01); tag SNPs cannot infer HLA alleles";
  }
  const blocker = decisionBlockerText(drug, geneBySymbol);
  if (blocker && blocker !== "—") return blocker;
  if (rc === "RULES_WITHHELD_DRAFT") {
    return "Draft clinical guidance in database; awaiting pharmacologist approval";
  }
  if (rc === "RULES_WITHHELD_NO_TIER") {
    return "Draft guidance present; dosing classification pending clinical review";
  }
  const st = String(drug?.state || "").toLowerCase();
  if (st.startsWith("evidence only")) {
    return "Phenotype called; no approved guideline action on file for this phenotype";
  }
  if (rc === "NO_RULE_IN_KNOWLEDGE_BASE") {
    return "No approved guideline action on file in active knowledge base release";
  }
  return "—";
}
