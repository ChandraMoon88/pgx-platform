"""Shared deterministic drug-name normalization and combination decomposition.

Single source of truth imported by catalog loaders, search/lookup services,
medication screeners, and product-to-canonical linkers so all paths agree on
NFKC normalization, strength/form/salt stripping, INN/USAN synonym mapping,
and combination splitting.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Optional

SALT_SUFFIXES: frozenset[str] = frozenset(
    {
        "hydrochloride",
        "hcl",
        "dihydrochloride",
        "hydrobromide",
        "hbr",
        "sodium",
        "disodium",
        "trisodium",
        "monosodium",
        "potassium",
        "dipotassium",
        "monopotassium",
        "calcium",
        "magnesium",
        "zinc",
        "maleate",
        "fumarate",
        "hemifumarate",
        "succinate",
        "tartrate",
        "bitartrate",
        "hemitartrate",
        "citrate",
        "sulfate",
        "sulphate",
        "bisulfate",
        "bisulphate",
        "mesylate",
        "mesilate",
        "besylate",
        "besilate",
        "tosylate",
        "tosilate",
        "oxalate",
        "acetate",
        "diacetate",
        "benzoate",
        "propionate",
        "dipropionate",
        "valerate",
        "butyrate",
        "palmitate",
        "stearate",
        "phosphate",
        "nitrate",
        "chloride",
        "bromide",
        "iodide",
        "gluconate",
        "lactate",
        "malate",
        "hydrate",
        "monohydrate",
        "dihydrate",
        "trihydrate",
        "sesquihydrate",
        "hemihydrate",
        "anhydrous",
        "furoate",
        "acetonide",
        "axetil",
        "proxetil",
        "medoxomil",
        "cilexetil",
        "pivoxil",
        "etabonate",
        "decanoate",
        "enanthate",
        "cypionate",
        "undecylenate",
        "tromethamine",
        "trometamol",
        "meglumine",
        "olamine",
        "ethanolamine",
        "diethanolamine",
        "pamoate",
        "embonate",
        "hyclate",
        "estolate",
        "tebutate",
        "hexacetonide",
        "base",
    }
)

# Inorganic or simple anionic stems where stripping a leading/trailing cation would destroy identity
_PROTECTED_INORGANIC_STEMS: frozenset[str] = frozenset(
    {
        "nitrite",
        "nitrate",
        "chloride",
        "oxybate",
        "bicarbonate",
        "carbonate",
        "hydroxide",
        "thiosulfate",
        "cromoglycate",
        "cromoglicate",
        "stibogluconate",
        "valproate",
        "picosulfate",
        "hyaluronate",
        "alginate",
        "fusidate",
        "laurate",
    }
)

DOSAGE_FORMS: frozenset[str] = frozenset(
    {
        "tablet",
        "tablets",
        "tab",
        "tabs",
        "capsule",
        "capsules",
        "cap",
        "caps",
        "syrup",
        "suspension",
        "susp",
        "injection",
        "inj",
        "infusion",
        "solution",
        "sol",
        "drops",
        "drop",
        "cream",
        "ointment",
        "oint",
        "gel",
        "lotion",
        "powder",
        "spray",
        "inhaler",
        "rotacap",
        "respule",
        "patch",
        "suppository",
        "granules",
        "lozenge",
        "oral",
        "topical",
        "ophthalmic",
        "nasal",
        "iv",
        "im",
        "ip",
        "bp",
        "usp",
        "sr",
        "er",
        "xr",
        "cr",
        "dr",
        "mr",
        "pr",
        "xl",
        "lp",
        "dt",
        "md",
        "od",
        "bd",
        "forte",
        "plus",
        "ds",
    }
)

# Verified INN / USAN / British-to-canonical synonym map (all lowercase keys & canonical values)
INN_USAN_SYNONYMS: dict[str, str] = {
    "paracetamol": "acetaminophen",
    "salbutamol": "albuterol",
    "levosalbutamol": "levalbuterol",
    "adrenaline": "epinephrine",
    "noradrenaline": "norepinephrine",
    "lignocaine": "lidocaine",
    "frusemide": "furosemide",
    "amoxycillin": "amoxicillin",
    "glibenclamide": "glyburide",
    "rifampicin": "rifampin",
    "phenobarbitone": "phenobarbital",
    "bendrofluazide": "bendroflumethiazide",
    "chlorpheniramine": "chlorphenamine",
    "dicyclomine": "dicycloverine",
    "clavulanic acid": "clavulanate",
    "tazobactum": "tazobactam",
    "5-fluorouracil": "fluorouracil",
    "5-fu": "fluorouracil",
    "6-mercaptopurine": "mercaptopurine",
    "6-mp": "mercaptopurine",
    "valproate": "valproic acid",
    "sodium valproate": "valproic acid",
    "divalproex": "valproic acid",
    "divalproex sodium": "valproic acid",
    "vitamin d3": "cholecalciferol",
    "vitamin c": "ascorbic acid",
    "vitamin k1": "phytonadione",
    "vitamin k": "vitamin k",
    "phytomenadione": "phytonadione",
    "co-trimoxazole": "sulfamethoxazole / trimethoprim",
    "trimethoprim-sulfamethoxazole": "sulfamethoxazole / trimethoprim",
    "sulfamethoxazole-trimethoprim": "sulfamethoxazole / trimethoprim",
    "amoxicillin-clavulanate": "amoxicillin / clavulanate",
    "amoxicillin and clavulanate": "amoxicillin / clavulanate",
    "co-amoxiclav": "amoxicillin / clavulanate",
    "piperacillin-tazobactam": "piperacillin / tazobactam",
    "st john's wort": "st. john's wort",
    "st. john's wort": "st. john's wort",
    "acetylsalicylic acid": "aspirin",
    "isoprenaline": "isoproterenol",
    "pethidine": "meperidine",
    "ciclosporin": "cyclosporine",
    "oestradiol": "estradiol",
    "thyroxine": "levothyroxine",
    "acitretin": "acitretin",
    "sulphamethoxazole": "sulfamethoxazole",
    "sulphasalazine": "sulfasalazine",
    "sulphadiazine": "sulfadiazine",
    "phenoxymethylpenicillin": "penicillin v",
    "methylprednisolone acetate": "methylprednisolone",
    "cefazolin": "cefazolin",
    "cephazolin": "cefazolin",
    "cephalexin": "cephalexin",
    "cefalexin": "cephalexin",
    "cephradine": "cephradine",
    "cefradine": "cephradine",
    "glyceryl trinitrate": "nitroglycerin",
    "nitroglycerine": "nitroglycerin",
}

_PAREN_RE = re.compile(r"\(([^)]*)\)")
_STRENGTH_TOKEN_RE = re.compile(
    r"\b\d+(?:,\d{3})*(?:\.\d+)?\s*(?:/\s*\d*(?:\.\d+)?)?\s*"
    r"(?:(?:mg|mcg|ug|µg|g|kg|ml|l|iu|kiu|miu|meq|mmol|w/v|w/w|v/v|million\s*spores|billion\s*spores)\b|%)"
    r"(?:\s*(?:w/v|w/w|v/v))?"
    r"(?:\s*/\s*\d*(?:\.\d+)?\s*(?:ml|l|g|mg|dose|actuation|puff))?",
    flags=re.IGNORECASE,
)
_STANDALONE_UNIT_RE = re.compile(
    r"\b(?:w/v|w/w|v/v|mg/ml|mcg/ml|iu/ml|mg/5ml|mcg/5ml|eq\.?)\b",
    flags=re.IGNORECASE,
)


def _strip_parenthetical_strengths(text_in: str) -> tuple[str, Optional[str]]:
    """Remove parenthetical strengths/descriptors and return (cleaned_text, strength_summary)."""
    strengths: list[str] = []

    def _repl(match: re.Match[str]) -> str:
        inner = match.group(1).strip()
        if not inner:
            return " "
        if re.search(r"\d|%|mg|mcg|iu|ml|w/v|w/w|v/v|spores", inner, re.IGNORECASE):
            strengths.append(inner)
            return " "
        # Non-numeric formulation tags such as (Natural Micronized) or (Topical)
        low_words = set(re.findall(r"[a-z]+", inner.lower()))
        if low_words & {"natural", "micronized", "liposomal", "sustained", "extended", "modified", "topical", "oral"}:
            return " "
        return f" {inner} "

    cleaned = _PAREN_RE.sub(_repl, text_in)
    return cleaned, (", ".join(strengths) if strengths else None)


def strip_salts_and_forms(tokens: list[str], *, strip_salts: bool = True) -> list[str]:
    """Strip trailing dosage forms and pharmaceutical salt/ester suffixes safely."""
    out = list(tokens)
    # Remove trailing dosage form words
    while len(out) > 1 and out[-1] in DOSAGE_FORMS:
        out.pop()
    if not strip_salts:
        return out
    # Strip trailing salt suffixes unless stem is a protected inorganic anion
    while len(out) > 1 and out[-1] in SALT_SUFFIXES:
        candidate = out[:-1]
        if len(candidate) == 1 and candidate[0] in _PROTECTED_INORGANIC_STEMS:
            break
        if len(candidate) == 1 and len(candidate[0]) <= 2:
            break
        out = candidate
    # Check again for trailing dosage forms revealed after salt stripping
    while len(out) > 1 and out[-1] in DOSAGE_FORMS:
        out.pop()
    return out


def normalize_drug_name(
    raw_name: Optional[str],
    *,
    strip_salts: bool = True,
    map_synonyms: bool = True,
) -> str:
    """Normalize a single drug/ingredient name using NFKC, strength/form/salt stripping, and INN/USAN map."""
    if not raw_name:
        return ""
    s = unicodedata.normalize("NFKC", str(raw_name)).strip().casefold()
    if not s:
        return ""

    s, _ = _strip_parenthetical_strengths(s)
    s = _STRENGTH_TOKEN_RE.sub(" ", s)
    s = _STANDALONE_UNIT_RE.sub(" ", s)
    s = re.sub(r"[,;]+", " ", s)
    s = " ".join(s.split())
    if not s:
        return ""

    if map_synonyms and s in INN_USAN_SYNONYMS:
        s = INN_USAN_SYNONYMS[s]

    tokens = s.split()
    tokens = strip_salts_and_forms(tokens, strip_salts=strip_salts)
    res = " ".join(tokens).strip()

    if map_synonyms and res in INN_USAN_SYNONYMS:
        res = INN_USAN_SYNONYMS[res]
        if strip_salts:
            res = " ".join(strip_salts_and_forms(res.split(), strip_salts=True)).strip()

    return res


def is_combination_name(raw_name: Optional[str]) -> bool:
    """Return True when raw_name represents a multi-ingredient combination (not a concentration like 50mg/5ml)."""
    if not raw_name:
        return False
    s = unicodedata.normalize("NFKC", str(raw_name)).strip()
    if "+" in s:
        return True
    cleaned, _ = _strip_parenthetical_strengths(s)
    cleaned = _STRENGTH_TOKEN_RE.sub(" ", cleaned)
    if "|" in cleaned:
        parts = [p.strip() for p in cleaned.split("|") if p.strip()]
        if len(parts) >= 2 and all(re.search(r"[a-zA-Z]{3,}", p) for p in parts):
            return True
    if "/" in cleaned:
        parts = [p.strip() for p in cleaned.split("/") if p.strip()]
        if len(parts) >= 2 and all(re.search(r"[a-zA-Z]{3,}", p) for p in parts):
            return True
    if " and " in cleaned.lower():
        parts = [p.strip() for p in re.split(r"\band\b", cleaned, flags=re.IGNORECASE) if p.strip()]
        if len(parts) >= 2 and all(re.search(r"[a-zA-Z]{3,}", p) for p in parts):
            return True
    return False


def parse_combination_components(
    raw_name: Optional[str],
    *,
    strip_salts: bool = True,
    map_synonyms: bool = True,
) -> list[tuple[str, Optional[str]]]:
    """Split a product or combination drug name into [(normalized_ingredient, strength_text), ...].

    Preserves parenthetical strengths (e.g. `(500mg)`, `(50mg/5ml)`, `(0.75% w/v)`)
    attached to each component without misinterpreting `mg/ml` slashes as drug separators.
    """
    if not raw_name:
        return []
    s = unicodedata.normalize("NFKC", str(raw_name)).strip()
    if not s:
        return []

    if "+" in s:
        raw_parts = [p.strip() for p in s.split("+") if p.strip()]
    else:
        cleaned_probe, _ = _strip_parenthetical_strengths(s)
        cleaned_probe = _STRENGTH_TOKEN_RE.sub(" ", cleaned_probe)
        if "|" in cleaned_probe:
            raw_parts = _split_outside_parens(s, "|")
        elif "/" in cleaned_probe:
            # Split outside parentheses only
            raw_parts = _split_outside_parens(s, "/")
        elif re.search(r"\band\b", cleaned_probe, flags=re.IGNORECASE):
            raw_parts = re.split(r"\s+\band\b\s+", s, flags=re.IGNORECASE)
        else:
            raw_parts = [s]

    out: list[tuple[str, Optional[str]]] = []
    for part in raw_parts:
        part_clean = part.strip()
        if not part_clean:
            continue
        _text_no_parens, paren_strength = _strip_parenthetical_strengths(part_clean)
        inline_strengths = [m.group(0).strip() for m in _STRENGTH_TOKEN_RE.finditer(_text_no_parens)]
        strength_val = paren_strength or (", ".join(inline_strengths) if inline_strengths else None)
        norm_ing = normalize_drug_name(part_clean, strip_salts=strip_salts, map_synonyms=map_synonyms)
        if norm_ing:
            out.append((norm_ing, strength_val))
    return out


def _split_outside_parens(text_in: str, sep: str) -> list[str]:
    parts: list[str] = []
    buf: list[str] = []
    depth = 0
    for ch in text_in:
        if ch == "(":
            depth += 1
        elif ch == ")" and depth > 0:
            depth -= 1
        if ch == sep and depth == 0:
            parts.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if buf:
        parts.append("".join(buf).strip())
    return [p for p in parts if p]


def canonical_display_name(raw_name: str) -> str:
    """Format a normalized drug name cleanly for canonical_drugs display."""
    s = " ".join(str(raw_name or "").strip().split())
    if not s:
        return ""
    if s.lower() == "st. john's wort":
        return "St. John's Wort"
    if " + " in s or " / " in s:
        sep = " + " if " + " in s else " / "
        return sep.join(canonical_display_name(p) for p in s.split(sep))
    if s.islower():
        return " ".join(
            part.capitalize() if (i == 0 or part not in ("and", "or", "with", "of", "in")) else part
            for i, part in enumerate(s.split(" "))
        )
    return s
