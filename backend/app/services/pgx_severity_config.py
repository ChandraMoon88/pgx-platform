from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Optional

RECOMMENDATION_KEYS: tuple[str, ...] = (
    "TOXICITY",
    "LACK OF EFFICACY",
    "INCREASE",
    "REDUCE",
    "STANDARD",
)

KEY_PRIORITY_ORDER: dict[str, int] = {
    "TOXICITY": 4,
    "LACK OF EFFICACY": 3,
    "INCREASE": 2,
    "REDUCE": 2,
    "STANDARD": 1,
}

NON_CLINICAL_STATUSES: tuple[str, ...] = (
    "NOT ASSESSED",
    "INCOMPLETE",
    "ORIENTATION UNVERIFIED",
    "NOT ASSAYABLE FROM SNP DOSAGE",
    "TARGETED TESTING NEEDED",
    "PHASE REQUIRED",
    "INFORMATIONAL",
)

NON_CLINICAL_STATUS_CODES: dict[str, str] = {
    "NOT ASSESSED": "not_assessed",
    "INCOMPLETE": "incomplete",
    "ORIENTATION UNVERIFIED": "orientation_unverified",
    "NOT ASSAYABLE FROM SNP DOSAGE": "not_assayable_from_snp_dosage",
    "TARGETED TESTING NEEDED": "targeted_testing_needed",
    "PHASE REQUIRED": "phase_required",
    "INFORMATIONAL": "informational",
}

CPIC_ACTIVITY_SCORE_GENES: frozenset[str] = frozenset({"CYP2C9", "CYP2D6", "DPYD"})

SEVERITY_LEVELS: tuple[str, ...] = (
    "Critical",
    "Major",
    "Moderate",
    "Minor",
    "Minimal",
)

SEVERITY_RANK: dict[str, int] = {
    "Critical": 5,
    "Major": 4,
    "Moderate": 3,
    "Minor": 2,
    "Minimal": 1,
    "n/a": 0,
}

FDA_DOSE_CAP_DRUGS: frozenset[str] = frozenset({
    "pimozide",
    "brexpiprazole",
    "iloperidone",
    "atazanavir",
})

SEVERITY_MAPPING_CONFIG_METADATA: dict[str, Any] = {
    "status": "pending clinical-pharmacist approval",
    "version": "2026-04-08-draft",
    "notes": (
        "Single authoritative PGx severity config table. Evidence levels "
        "(CPIC Level, DPWG Level, PharmGKB 1A/2A) are stored separately and "
        "never determine severity."
    ),
}


@dataclass(frozen=True)
class SeverityRuleEntry:
    severity: str
    classifications: tuple[str, ...]
    fda_label_flags: tuple[str, ...]
    recommendation_keys: tuple[str, ...]
    description: str


SEVERITY_MAPPING_CONFIG: tuple[SeverityRuleEntry, ...] = (
    SeverityRuleEntry(
        severity="Critical",
        classifications=("avoid", "contraindicated", "do_not_use", "strong_avoid"),
        fda_label_flags=("boxed_warning", "contraindication"),
        recommendation_keys=("TOXICITY", "LACK OF EFFICACY"),
        description=(
            "FDA boxed warning or contraindication, OR CPIC/DPWG avoid / do not use / contraindicated "
            "(DPWG avoid included)."
        ),
    ),
    SeverityRuleEntry(
        severity="Major",
        classifications=("strong_dose_change", "strong_alternative", "strong", "action_needed", "fda_dose_cap"),
        fda_label_flags=("dose_cap",),
        recommendation_keys=("TOXICITY", "LACK OF EFFICACY", "REDUCE", "INCREASE"),
        description=(
            "Strong dose change or alternative drug (CPIC strong, DPWG action needed with dose change or alternative), "
            "or FDA-label dose cap without contraindication (pimozide, brexpiprazole, iloperidone, atazanavir)."
        ),
    ),
    SeverityRuleEntry(
        severity="Moderate",
        classifications=("moderate", "moderate_caution", "consider", "carrier_caution"),
        fda_label_flags=(),
        recommendation_keys=("TOXICITY", "LACK OF EFFICACY", "REDUCE", "INCREASE"),
        description=(
            "Moderate-strength recommendations, single-allele carrier cautions, or 'consider' adjustments."
        ),
    ),
    SeverityRuleEntry(
        severity="Minor",
        classifications=("optional", "monitoring_only", "minor"),
        fda_label_flags=(),
        recommendation_keys=("TOXICITY", "LACK OF EFFICACY", "REDUCE", "INCREASE"),
        description="Optional recommendations or monitoring-only cautions.",
    ),
    SeverityRuleEntry(
        severity="Minimal",
        classifications=("standard",),
        fda_label_flags=(),
        recommendation_keys=("STANDARD",),
        description="Standard dosing when all required genes are complete and an approved rule exists.",
    ),
)

LEGACY_REC_TYPE_TO_KEY: dict[str, str] = {
    "lack of safety": "TOXICITY",
    "toxicity": "TOXICITY",
    "lack of efficacy": "LACK OF EFFICACY",
    "increased dose": "INCREASE",
    "increase": "INCREASE",
    "reduced dose": "REDUCE",
    "reduce": "REDUCE",
    "standard": "STANDARD",
    "informative": "INFORMATIONAL",
    "informational": "INFORMATIONAL",
}

GENE_PHENOTYPE_SYSTEM_BY_SYMBOL: dict[str, str] = {
    "CYP2C19": "metabolizer",
    "CYP2D6": "metabolizer",
    "CYP2C9": "metabolizer",
    "DPYD": "metabolizer",
    "TPMT": "metabolizer",
    "NUDT15": "metabolizer",
    "UGT1A1": "metabolizer",
    "CYP2B6": "metabolizer",
    "CYP3A4": "metabolizer",
    "SLCO1B1": "function",
    "ABCG2": "function",
    "CYP4F2": "function",
    "VKORC1": "sensitivity",
    "CYP3A5": "expresser",
    "NAT2": "acetylator",
    "HLA-B*57:01 proxy": "proxy",
    "IFNL3": "marker",
}

TIER_TO_PHENOTYPE_BY_SYSTEM: dict[str, dict[int, str]] = {
    "metabolizer": {
        0: "Poor Metabolizer",
        1: "Intermediate Metabolizer",
        2: "Normal Metabolizer",
        3: "Rapid Metabolizer",
        4: "Ultrarapid Metabolizer",
    },
    "function": {
        0: "Poor Function",
        1: "Decreased Function",
        2: "Normal Function",
        3: "Normal Function",
        4: "Normal Function",
    },
    "sensitivity": {
        0: "High Sensitivity",
        1: "Moderate Sensitivity",
        2: "Normal Sensitivity",
    },
    "expresser": {
        0: "Poor Metabolizer (Non-Expresser)",
        1: "Intermediate Metabolizer",
        2: "Intermediate Expresser",
        3: "Extensive Expresser",
        4: "Ultrarapid Expresser",
    },
    "acetylator": {
        0: "Slow Acetylator",
        1: "Intermediate Acetylator",
        2: "Intermediate Acetylator",
        3: "Rapid Acetylator",
        4: "Rapid Acetylator",
    },
    "proxy": {
        0: "Proxy Positive",
        1: "Proxy Detected",
        2: "Proxy Negative",
    },
    "marker": {
        0: "Unfavorable Response Genotype",
        1: "Intermediate Response Genotype",
        2: "Favorable Response Genotype",
    },
}


def map_legacy_recommendation_type_to_key(rec_type: Optional[str]) -> str:
    norm = str(rec_type or "").strip().lower()
    if norm in LEGACY_REC_TYPE_TO_KEY:
        return LEGACY_REC_TYPE_TO_KEY[norm]
    if norm in {k.lower() for k in NON_CLINICAL_STATUSES}:
        return norm.upper()
    return "STANDARD"


def tier_list_to_normalized_phenotypes(gene_symbol: str, tiers: Iterable[int]) -> list[str]:
    system = GENE_PHENOTYPE_SYSTEM_BY_SYMBOL.get(gene_symbol, "metabolizer")
    mapping = TIER_TO_PHENOTYPE_BY_SYSTEM.get(system, TIER_TO_PHENOTYPE_BY_SYSTEM["metabolizer"])
    out: list[str] = []
    for t in tiers:
        try:
            ti = int(t)
        except (TypeError, ValueError):
            continue
        label = mapping.get(ti)
        if label and label not in out:
            out.append(label)
    return out


def parse_legacy_tier_string(allele_or_phenotype: Optional[str]) -> list[int]:
    raw = str(allele_or_phenotype or "").strip().lower()
    if not raw.startswith("tiers:"):
        return []
    part = raw.split(":", 1)[1].strip()
    tiers: list[int] = []
    for tok in part.split(","):
        tok_s = tok.strip()
        if not tok_s:
            continue
        try:
            tiers.append(int(tok_s))
        except ValueError:
            continue
    return tiers


def infer_classification_for_migration(
    *,
    recommendation_key: str,
    fda_label_flag: Optional[str] = None,
    drug_name: Optional[str] = None,
    legacy_severity: Optional[str] = None,
    action_text: Optional[str] = None,
) -> str:
    rec_key = str(recommendation_key or "").strip().upper()
    flag = str(fda_label_flag or "none").strip().lower()
    drug = str(drug_name or "").strip().lower()
    old_sev = str(legacy_severity or "").strip().upper()
    text = str(action_text or "").strip().lower()

    if rec_key == "STANDARD":
        return "standard"
    if rec_key == "INFORMATIONAL":
        return "optional"

    if flag in ("boxed_warning", "contraindication"):
        return "avoid"

    if drug in FDA_DOSE_CAP_DRUGS or flag == "dose_cap":
        return "fda_dose_cap"

    if any(
        kw in text
        for kw in (
            "strictly contraindicated",
            "contraindicated",
            "do not use",
            "do not initiate",
            "never initiate",
            "avoid ",
            "avoid-",
        )
    ):
        return "avoid"

    if any(
        kw in text
        for kw in (
            "monitoring-only",
            "monitoring only",
            "insufficient evidence",
            "optional",
        )
    ):
        return "optional"

    if any(
        kw in text
        for kw in (
            "consider ",
            "modestly",
            "carrier",
            "single-allele",
            "caution",
            "weaker",
        )
    ) and "cpic recommends" not in text and "dpwg recommends" not in text:
        return "consider"

    if old_sev in ("CONTRAINDICATED", "AVOID") and rec_key in ("TOXICITY", "LACK OF EFFICACY"):
        if "consider" in text:
            return "consider"
        return "avoid"

    if rec_key in ("TOXICITY", "LACK OF EFFICACY", "REDUCE", "INCREASE"):
        if "consider" in text and "alternative" in text and "cpic recommends an alternative" not in text:
            return "consider"
        if "cpic recommends" in text or "dpwg recommends" in text or "reduce starting dose" in text or "50%" in text:
            return "strong_dose_change"
        if old_sev == "DOSE_ADJUST":
            return "strong_dose_change"
        if old_sev == "MONITOR":
            return "consider"

    return "moderate"


def derive_rule_severity(
    *,
    recommendation_key: str,
    classification: Optional[str] = None,
    fda_label_flag: Optional[str] = None,
    drug_name: Optional[str] = None,
) -> str:
    rec_key = str(recommendation_key or "").strip().upper()
    cls = str(classification or "").strip().lower()
    flag = str(fda_label_flag or "none").strip().lower()
    drug = str(drug_name or "").strip().lower()

    if rec_key in NON_CLINICAL_STATUSES and rec_key != "INFORMATIONAL":
        return "n/a"

    if rec_key == "STANDARD" or cls == "standard":
        return "Minimal"

    if flag in ("boxed_warning", "contraindication"):
        return "Critical"

    if cls in ("avoid", "contraindicated", "do_not_use", "strong_avoid"):
        return "Critical"

    if drug in FDA_DOSE_CAP_DRUGS or flag == "dose_cap" or cls == "fda_dose_cap":
        return "Major"

    if cls in ("strong_dose_change", "strong_alternative", "strong", "action_needed"):
        return "Major"

    if cls in ("moderate", "moderate_caution", "consider", "carrier_caution"):
        return "Moderate"

    if cls in ("optional", "monitoring_only", "minor") or rec_key == "INFORMATIONAL":
        return "Minor"

    if rec_key in ("TOXICITY", "LACK OF EFFICACY"):
        return "Major"
    if rec_key in ("REDUCE", "INCREASE"):
        return "Moderate"

    return "Moderate"


def normalize_fda_label_flag(
    *,
    fda_label: Optional[bool],
    source: Optional[str],
    drug_name: Optional[str],
    action_text: Optional[str],
) -> str:
    src = str(source or "").lower()
    drug = str(drug_name or "").strip().lower()
    text = str(action_text or "").lower()
    if "boxed warning" in src or "boxed warning" in text:
        return "boxed_warning"
    if drug in FDA_DOSE_CAP_DRUGS and (fda_label or "fda" in src or "fda" in text):
        return "dose_cap"
    if "contraindicated" in text and ("fda" in src or fda_label):
        return "contraindication"
    if fda_label or "fda" in src:
        return "informative"
    return "none"


def parse_source_authority_and_version(source: Optional[str]) -> tuple[str, str]:
    raw = str(source or "").strip()
    low = raw.lower()
    if "cpic" in low and "fda" in low:
        auth = "CPIC/FDA"
    elif "cpic" in low:
        auth = "CPIC"
    elif "dpwg" in low:
        auth = "DPWG"
    elif "fda" in low:
        auth = "FDA"
    elif "pharmgkb" in low:
        auth = "PharmGKB"
    else:
        auth = raw or "Unverified"

    ver = "2024"
    for candidate in ("2026", "2025", "2024", "2023", "2022", "2021", "2020", "2019"):
        if candidate in raw:
            ver = candidate
            break
    if "local provisional" in low and ver == "2024":
        ver = "Local-v1"
    return auth, ver
