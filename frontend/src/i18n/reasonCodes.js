/**
 * Frontend catalog for PGx Clinical Safety Contract Section 10.2 reason codes.
 * Synchronized with backend/app/services/pgx_reason_codes.py.
 *
 * Clinical wording for additional locales (es, fr, pt, ar, zh, bn, ta) is NOT
 * machine-translated; those catalog slots remain unpopulated with
 * `clinicalTranslationReviewed: false` and fall back cleanly to English (`en`)
 * until qualified human clinical translation review is completed.
 */

export const SECTION_10_2_REASON_CODES = [
  "NO_RULE_IN_KNOWLEDGE_BASE",
  "RULES_WITHHELD_DRAFT",
  "RULES_WITHHELD_NO_TIER",
  "POPULATION_NOT_SPECIFIED",
  "GENE_NOT_ON_PANEL",
  "REQUIRED_VARIANT_MISSING",
  "LIMITED_ASSAY",
  "NOT_ASSAYABLE_VARIANT",
  "AMBIGUOUS_DIPLOTYPE",
  "DEFINITIONS_INCOMPLETE",
  "NO_MEDICATION_LIST",
  "NO_LINKED_CANONICAL_DRUG",
  "DATA_NOT_LOADED",
  "AI_NOT_ELIGIBLE",
  "CLINPGX_CONTENT_DISABLED",
];

export const LANGUAGE_CATALOG = {
  en: {
    code: "en",
    label: "English",
    nativeLabel: "English",
    dir: "ltr",
    uiChromeComplete: true,
    uiChromeMachineTranslated: false,
    reasonCodesComplete: true,
    clinicalTranslationReviewed: true,
  },
  hi: {
    code: "hi",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    dir: "ltr",
    uiChromeComplete: true,
    uiChromeMachineTranslated: false,
    reasonCodesComplete: true,
    clinicalTranslationReviewed: false,
    reviewNote: "UI chrome and Section 10.2 reason codes cataloged; clinical dosing guidance text pending human clinical review.",
  },
  es: {
    code: "es",
    label: "Spanish",
    nativeLabel: "Español",
    dir: "ltr",
    uiChromeComplete: true,
    uiChromeMachineTranslated: true,
    reasonCodesComplete: false,
    clinicalTranslationReviewed: false,
    reviewNote: "UI chrome only (machine-translated); clinical text falls back to English pending qualified human review.",
  },
  fr: {
    code: "fr",
    label: "French",
    nativeLabel: "Français",
    dir: "ltr",
    uiChromeComplete: true,
    uiChromeMachineTranslated: true,
    reasonCodesComplete: false,
    clinicalTranslationReviewed: false,
    reviewNote: "UI chrome only (machine-translated); clinical text falls back to English pending qualified human review.",
  },
  pt: {
    code: "pt",
    label: "Portuguese",
    nativeLabel: "Português",
    dir: "ltr",
    uiChromeComplete: true,
    uiChromeMachineTranslated: true,
    reasonCodesComplete: false,
    clinicalTranslationReviewed: false,
    reviewNote: "UI chrome only (machine-translated); clinical text falls back to English pending qualified human review.",
  },
  ar: {
    code: "ar",
    label: "Arabic",
    nativeLabel: "العربية",
    dir: "rtl",
    uiChromeComplete: true,
    uiChromeMachineTranslated: true,
    reasonCodesComplete: false,
    clinicalTranslationReviewed: false,
    reviewNote: "UI chrome only (machine-translated, RTL enabled); clinical text falls back to English pending qualified human review.",
  },
  zh: {
    code: "zh",
    label: "Chinese",
    nativeLabel: "中文",
    dir: "ltr",
    uiChromeComplete: true,
    uiChromeMachineTranslated: true,
    reasonCodesComplete: false,
    clinicalTranslationReviewed: false,
    reviewNote: "UI chrome only (machine-translated); clinical text falls back to English pending qualified human review.",
  },
  bn: {
    code: "bn",
    label: "Bengali",
    nativeLabel: "বাংলা",
    dir: "ltr",
    uiChromeComplete: true,
    uiChromeMachineTranslated: true,
    reasonCodesComplete: false,
    clinicalTranslationReviewed: false,
    reviewNote: "UI chrome only (machine-translated); clinical text falls back to English pending qualified human review.",
  },
  ta: {
    code: "ta",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    dir: "ltr",
    uiChromeComplete: true,
    uiChromeMachineTranslated: true,
    reasonCodesComplete: false,
    clinicalTranslationReviewed: false,
    reviewNote: "UI chrome only (machine-translated); clinical text falls back to English pending qualified human review.",
  },
};

export const REASON_CODE_CATALOG = {
  NO_RULE_IN_KNOWLEDGE_BASE: {
    en: "No pharmacogenomic dosing guidance exists in this knowledge base for this drug and the panel genes; absence in this knowledge base is not evidence of no pharmacogenomic relevance.",
    hi: "इस दवा और पैनल जीन के लिए इस ज्ञान आधार में कोई फ़ार्माकोजीनोमिक खुराक नियम उपलब्ध नहीं है; ज्ञान आधार में अनुपस्थिति का अर्थ यह नहीं है कि इसका कोई फ़ार्माकोजीनोमिक महत्व नहीं है।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  RULES_WITHHELD_DRAFT: {
    en: "Draft guidance exists in the active release for this drug, but is not shown because the organization operates in approved_only mode pending single-item pharmacologist approval.",
    hi: "इस दवा के लिए सक्रिय रिलीज़ में ड्राफ्ट नियम मौजूद हैं, लेकिन संगठन approved_only मोड में चल रहा है और फ़ार्माकोलॉजिस्ट की एकल-नियम स्वीकृति लंबित है।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  RULES_WITHHELD_NO_TIER: {
    en: "CPIC/guideline recommendation text is present as an untiered draft awaiting pharmacologist tier assignment (recommendation_key); not shown in clinical action tiers.",
    hi: "CPIC/दिशानिर्देश अनुशंसा पाठ टियर-रहित ड्राफ्ट के रूप में मौजूद है और फ़ार्माकोलॉजिस्ट द्वारा टियर निर्धारण (recommendation_key) की प्रतीक्षा में है।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  POPULATION_NOT_SPECIFIED: {
    en: "Patient age or the target population (adult vs. pediatric) was not specified; all matching population entries are displayed with explicit population labels.",
    hi: "रोगी की आयु या नियम की लक्षित जनसंख्या (वयस्क बनाम बाल चिकित्सा) निर्दिष्ट नहीं थी; सभी संबंधित जनसंख्या नियम स्पष्ट लेबल के साथ दिखाए गए हैं।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  GENE_NOT_ON_PANEL: {
    en: "The required pharmacogene or its defining loci are not covered on this assay panel or uploaded file.",
    hi: "आवश्यक फ़ार्माकोजीन या इसके निर्णायक लोकी इस एसे पैनल या अपलोड की गई फ़ाइल में शामिल नहीं हैं।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  REQUIRED_VARIANT_MISSING: {
    en: "One or more required defining variants for this gene were missing or no-called in the uploaded file.",
    hi: "इस जीन के लिए एक या अधिक आवश्यक निर्णायक वेरिएंट अपलोड की गई फ़ाइल में अनुपस्थित या नो-कॉल थे।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  LIMITED_ASSAY: {
    en: "Result applies strictly to the alleles assessed on this SNV panel; unassessed star alleles, structural/CNV variants, or HLA typing limitations may alter the true clinical phenotype.",
    hi: "परिणाम केवल इस SNV पैनल पर जांचे गए एलील पर लागू होता है; अनपरीक्षित स्टार एलील, संरचनात्मक/CNV वेरिएंट या HLA टाइपिंग की सीमाएं वास्तविक फेनोटाइप को बदल सकती हैं।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  NOT_ASSAYABLE_VARIANT: {
    en: "One or more defining variants are indels, repeats, copy-number variants, or unverified retired-rsID mappings that are not assayable from SNV-only data.",
    hi: "एक या अधिक निर्णायक वेरिएंट इंडेल, रिपीट, कॉपी-नंबर वेरिएंट या असत्यापित रिटायर्ड-rsID मैपिंग हैं जो केवल SNV डेटा से परीक्षण योग्य नहीं हैं।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  AMBIGUOUS_DIPLOTYPE: {
    en: "Observed genotypes are consistent with multiple candidate diplotypes (e.g., unphased compound heterozygotes); diplotype is reported as incomplete without guessing.",
    hi: "प्राप्त जीनोटाइप एक से अधिक संभावित डिप्लोटाइप के अनुरूप हैं; बिना अनुमान लगाए डिप्लोटाइप को अनिर्धारित (Indeterminate) के रूप में रिपोर्ट किया गया है।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  DEFINITIONS_INCOMPLETE: {
    en: "Observed SNVs uniquely matched a candidate diplotype, but allele definitions are incomplete or non-assayable alleles exist; dosing is withheld until the gene's minimum-callable set is approved or preview mode is enabled.",
    hi: null,
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  NO_MEDICATION_LIST: {
    en: "No medication list supplied - active prescription collisions not evaluated.",
    hi: "कोई दवा सूची प्रदान नहीं की गई — सक्रिय प्रिस्क्रिप्शन टकराव का मूल्यांकन नहीं किया गया।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  NO_LINKED_CANONICAL_DRUG: {
    en: "This product has no verified link to a canonical drug ingredient in the knowledge base; pharmacogenomic and interaction screening cannot be assumed.",
    hi: "इस उत्पाद का ज्ञान आधार में किसी कैनोनिकल दवा घटक से सत्यापित लिंक नहीं है; फ़ार्माकोजीनोमिक और इंटरैक्शन जांच का अनुमान नहीं लगाया जा सकता।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  DATA_NOT_LOADED: {
    en: "No curated reference data is loaded for this drug or module; absence is not evidence of safety.",
    hi: "इस दवा या मॉड्यूल के लिए कोई क्यूरेटेड संदर्भ डेटा लोड नहीं है; अनुपस्थिति सुरक्षा का प्रमाण नहीं है।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  AI_NOT_ELIGIBLE: {
    en: "Supplementary AI interpretation was not invoked because the result is not eligible (requires a medicine with evidence text but no dosing guidance, a called non-reference gene, organization opt-in, and consent).",
    hi: "पूरक AI व्याख्या लागू नहीं की गई क्योंकि परिणाम पात्र नहीं है (केवल-साक्ष्य दवा, कॉल्ड नॉन-रेफ़रेंस जीन, संगठन ऑप्ट-इन और सहमति आवश्यक है)।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
  CLINPGX_CONTENT_DISABLED: {
    en: "ClinPGx-derived content is disabled by organization policy; ClinPGx and DPWG annotations are excluded.",
    hi: "संगठन नीति द्वारा ClinPGx-व्युत्पन्न सामग्री अक्षम है; ClinPGx और DPWG टिप्पणियां बाहर रखी गई हैं।",
    es: { text: null, clinicalTranslationReviewed: false },
    fr: { text: null, clinicalTranslationReviewed: false },
    pt: { text: null, clinicalTranslationReviewed: false },
    ar: { text: null, clinicalTranslationReviewed: false },
    zh: { text: null, clinicalTranslationReviewed: false },
    bn: { text: null, clinicalTranslationReviewed: false },
    ta: { text: null, clinicalTranslationReviewed: false },
  },
};

export function normalizeLangCode(lang) {
  const base = String(lang || "en").trim().toLowerCase().split("-")[0];
  return LANGUAGE_CATALOG[base] ? base : "en";
}

export function getReasonCodeDetails(code, lang = "en") {
  const normCode = String(code || "").trim().toUpperCase();
  const normLang = normalizeLangCode(lang);
  const entry = REASON_CODE_CATALOG[normCode];
  if (!entry) {
    return {
      code: normCode,
      label: "No clinical recommendation available for this item.",
      language: normLang,
      effectiveLanguage: "en",
      fallbackUsed: normLang !== "en",
      clinicalTranslationReviewed: false,
      pendingHumanReview: true,
    };
  }

  const slot = entry[normLang];
  if (typeof slot === "string" && slot.trim()) {
    return {
      code: normCode,
      label: slot,
      language: normLang,
      effectiveLanguage: normLang,
      fallbackUsed: false,
      clinicalTranslationReviewed: normLang === "en" || Boolean(LANGUAGE_CATALOG[normLang]?.reasonCodesComplete),
      pendingHumanReview: normLang !== "en",
    };
  }

  if (slot && typeof slot === "object" && slot.text && slot.clinicalTranslationReviewed) {
    return {
      code: normCode,
      label: slot.text,
      language: normLang,
      effectiveLanguage: normLang,
      fallbackUsed: false,
      clinicalTranslationReviewed: true,
      pendingHumanReview: false,
    };
  }

  return {
    code: normCode,
    label: entry.en,
    language: normLang,
    effectiveLanguage: "en",
    fallbackUsed: normLang !== "en",
    clinicalTranslationReviewed: Boolean(LANGUAGE_CATALOG[normLang]?.clinicalTranslationReviewed),
    pendingHumanReview: normLang !== "en",
  };
}

export function getReasonCodeLabel(code, lang = "en") {
  return getReasonCodeDetails(code, lang).label;
}
