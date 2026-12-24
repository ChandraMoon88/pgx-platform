"""Central catalog of PGx clinical safety & empty-state reason codes (Contract Section 10.2).

Every drug, gene, or report section that lacks a clinical recommendation or
complete result carries one machine-readable code from VALID_REASON_CODES and
a human-readable catalog sentence (no silent blanks).
"""

from __future__ import annotations

from typing import Optional

REASON_CODE_CATALOG: dict[str, dict[str, str]] = {
    "NO_RULE_IN_KNOWLEDGE_BASE": {
        "en": (
            "No pharmacogenomic dosing guidance exists in this knowledge base for this drug and the panel genes; "
            "absence in this knowledge base is not evidence of no pharmacogenomic relevance."
        ),
        "hi": (
            "इस दवा और पैनल जीन के लिए इस ज्ञान आधार में कोई फ़ार्माकोजीनोमिक खुराक नियम उपलब्ध नहीं है; "
            "ज्ञान आधार में अनुपस्थिति का अर्थ यह नहीं है कि इसका कोई फ़ार्माकोजीनोमिक महत्व नहीं है।"
        ),
    },
    "RULES_WITHHELD_DRAFT": {
        "en": (
            "Draft guidance exists in the active release for this drug, but is not shown because "
            "the organization operates in approved_only mode pending single-item pharmacologist approval."
        ),
        "hi": (
            "इस दवा के लिए सक्रिय रिलीज़ में ड्राफ्ट नियम मौजूद हैं, लेकिन संगठन approved_only मोड में "
            "चल रहा है और फ़ार्माकोलॉजिस्ट की एकल-नियम स्वीकृति लंबित है।"
        ),
    },
    "RULES_WITHHELD_NO_TIER": {
        "en": (
            "CPIC/guideline recommendation text is present as an untiered draft awaiting "
            "pharmacologist tier assignment (recommendation_key); not shown in clinical action tiers."
        ),
        "hi": (
            "CPIC/दिशानिर्देश अनुशंसा पाठ टियर-रहित ड्राफ्ट के रूप में मौजूद है और फ़ार्माकोलॉजिस्ट द्वारा "
            "टियर निर्धारण (recommendation_key) की प्रतीक्षा में है।"
        ),
    },
    "POPULATION_NOT_SPECIFIED": {
        "en": (
            "Patient age or rule target population (adult vs. pediatric) was not specified; "
            "all matching population rules are displayed with explicit population labels."
        ),
        "hi": (
            "रोगी की आयु या नियम की लक्षित जनसंख्या (वयस्क बनाम बाल चिकित्सा) निर्दिष्ट नहीं थी; "
            "सभी संबंधित जनसंख्या नियम स्पष्ट लेबल के साथ दिखाए गए हैं।"
        ),
    },
    "GENE_NOT_ON_PANEL": {
        "en": "The required pharmacogene or its defining loci are not covered on this assay panel or uploaded file.",
        "hi": "आवश्यक फ़ार्माकोजीन या इसके निर्णायक लोकी इस एसे पैनल या अपलोड की गई फ़ाइल में शामिल नहीं हैं।",
    },
    "REQUIRED_VARIANT_MISSING": {
        "en": "One or more required defining variants for this gene were missing or no-called in the uploaded file.",
        "hi": "इस जीन के लिए एक या अधिक आवश्यक निर्णायक वेरिएंट अपलोड की गई फ़ाइल में अनुपस्थित या नो-कॉल थे।",
    },
    "LIMITED_ASSAY": {
        "en": (
            "Result applies strictly to the alleles assessed on this SNV panel; unassessed star alleles, "
            "structural/CNV variants, or HLA typing limitations may alter the true clinical phenotype."
        ),
        "hi": (
            "परिणाम केवल इस SNV पैनल पर जांचे गए एलील पर लागू होता है; अनपरीक्षित स्टार एलील, "
            "संरचनात्मक/CNV वेरिएंट या HLA टाइपिंग की सीमाएं वास्तविक फेनोटाइप को बदल सकती हैं।"
        ),
    },
    "NOT_ASSAYABLE_VARIANT": {
        "en": (
            "One or more defining variants are indels, repeats, copy-number variants, or unverified "
            "retired-rsID mappings that are not assayable from SNV-only data."
        ),
        "hi": (
            "एक या अधिक निर्णायक वेरिएंट इंडेल, रिपीट, कॉपी-नंबर वेरिएंट या असत्यापित रिटायर्ड-rsID मैपिंग हैं "
            "जो केवल SNV डेटा से परीक्षण योग्य नहीं हैं।"
        ),
    },
    "AMBIGUOUS_DIPLOTYPE": {
        "en": (
            "Observed genotypes are consistent with multiple candidate diplotypes (e.g., unphased compound "
            "heterozygotes); diplotype is reported as incomplete without guessing."
        ),
        "hi": (
            "प्राप्त जीनोटाइप एक से अधिक संभावित डिप्लोटाइप के अनुरूप हैं; बिना अनुमान लगाए "
            "डिप्लोटाइप को अनिर्धारित (Indeterminate) के रूप में रिपोर्ट किया गया है।"
        ),
    },
    "NO_MEDICATION_LIST": {
        "en": "No medication list supplied - active prescription collisions not evaluated.",
        "hi": "कोई दवा सूची प्रदान नहीं की गई — सक्रिय प्रिस्क्रिप्शन टकराव का मूल्यांकन नहीं किया गया।",
    },
    "NO_LINKED_CANONICAL_DRUG": {
        "en": (
            "This product has no verified link to a canonical drug ingredient in the knowledge base; "
            "pharmacogenomic and interaction screening cannot be assumed."
        ),
        "hi": (
            "इस उत्पाद का ज्ञान आधार में किसी कैनोनिकल दवा घटक से सत्यापित लिंक नहीं है; "
            "फ़ार्माकोजीनोमिक और इंटरैक्शन जांच का अनुमान नहीं लगाया जा सकता।"
        ),
    },
    "DATA_NOT_LOADED": {
        "en": "No curated reference data is loaded for this drug or module; absence is not evidence of safety.",
        "hi": "इस दवा या मॉड्यूल के लिए कोई क्यूरेटेड संदर्भ डेटा लोड नहीं है; अनुपस्थिति सुरक्षा का प्रमाण नहीं है।",
    },
    "AI_NOT_ELIGIBLE": {
        "en": (
            "Supplementary AI interpretation was not invoked because the result is not eligible "
            "(requires a medicine with evidence text but no dosing guidance, a called non-reference gene, organization opt-in, and consent)."
        ),
        "hi": (
            "पूरक AI व्याख्या लागू नहीं की गई क्योंकि परिणाम पात्र नहीं है "
            "(केवल-साक्ष्य दवा, कॉल्ड नॉन-रेफ़रेंस जीन, संगठन ऑप्ट-इन और सहमति आवश्यक है)।"
        ),
    },
    "COUNTED_ALLELE_UNVERIFIED": {
        "en": (
            "The counted allele for a required variant could not be verified against the "
            "database definitions; this decision is withheld pending genotype verification."
        ),
    },
    "SEX_REQUIRED_X_LINKED": {
        "en": (
            "G6PD is an X-linked gene; validated biological sex (male/female) is required before phenotype assignment "
            "to account for hemizygous males."
        ),
        "hi": (
            "G6PD एक X-लिंक्ड जीन है; फेनोटाइप निर्धारण से पहले सत्यापित जैविक लिंग (पुरुष/महिला) आवश्यक है।"
        ),
    },
    "DIRECT_HLA_TYPING_REQUIRED": {
        "en": (
            "Direct HLA typing is required for this medication (e.g., HLA-B*58:01, HLA-B*15:02, HLA-A*31:01); "
            "tag SNPs in a generic genotype file are ancestry-dependent and cannot be used to infer HLA alleles."
        ),
        "hi": (
            "इस दवा के लिए प्रत्यक्ष HLA टाइपिंग आवश्यक है; सामान्य जीनोटाइप फ़ाइल के टैग SNP से HLA एलील का अनुमान नहीं लगाया जा सकता।"
        ),
    },
    "AGE_REQUIRED_PEDIATRIC_GUARD": {
        "en": (
            "Valid patient age is required before evaluating this medication due to age-based pediatric contraindications; "
            "verify current prescribing information."
        ),
    },
    "PEDIATRIC_CONTRAINDICATION": {
        "en": "Label contraindication in children under 12; verify current prescribing information.",
    },
    "RULE_MATCHED": {
        "en": "A matching active guideline entry was applied to this result.",
    },
    "NO_DOSING_RULE_FOR_GENE": {
        "en": "No matching guideline entry exists for this gene on this panel.",
    },
    "UNREPRESENTED_GENOTYPE_PATTERN": {
        "en": (
            "Observed genotypes match no defined diplotype in this knowledge base "
            "(unrepresented genotype pattern); phenotype is indeterminate and no "
            "required variant is missing — the pattern itself is not represented."
        ),
    },
    "DEFINITIONS_INCOMPLETE": {
        "en": (
            "Observed SNVs uniquely matched a candidate diplotype, but allele definitions "
            "are incomplete or non-assayable alleles exist; dosing is withheld until the "
            "gene's minimum-callable set is approved or preview mode is enabled."
        ),
    },
    "CLINPGX_CONTENT_DISABLED": {
        "en": "ClinPGx-derived content is disabled by organization policy; ClinPGx and DPWG annotations are excluded.",
        "hi": "संगठन नीति द्वारा ClinPGx-व्युत्पन्न सामग्री अक्षम है; ClinPGx और DPWG टिप्पणियां बाहर रखी गई हैं।",
    },
}

VALID_REASON_CODES: frozenset[str] = frozenset(REASON_CODE_CATALOG.keys())


def get_reason_text(code: str, lang: str = "en") -> str:
    """Return the catalog sentence for a Section 10.2 reason code in the requested language."""
    norm_code = str(code or "").strip().upper()
    entry = REASON_CODE_CATALOG.get(norm_code)
    if not entry:
        return "No clinical recommendation available for this item."
    norm_lang = str(lang or "en").strip().lower().split("-")[0]
    return entry.get(norm_lang) or entry["en"]


def build_reason(code: str, *, lang: str = "en", detail: Optional[str] = None) -> dict[str, str]:
    """Build a structured {reason_code, reason_text, detail?} dictionary."""
    norm_code = str(code or "").strip().upper()
    out = {
        "reason_code": norm_code,
        "reason_text": get_reason_text(norm_code, lang=lang),
    }
    if detail:
        out["reason_detail"] = str(detail).strip()
    return out
