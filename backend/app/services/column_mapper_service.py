"""
Smart column mapper.

Two jobs:
  1. Detect whether uploaded data belongs in `products` or `pgx_annotations`
     (or is a prescription redirect) by scoring column names against known
     field vocabularies for each table.

  2. Auto-map source columns to target schema fields using keyword overlap
     and sequence matching (difflib), so a column called "Product Name",
     "productname", "prod name", or "drug name" all correctly maps to `name`.

The mapping is always returned to the frontend for human review before
any data is committed (preview-then-confirm flow). The frontend can
override any mapping before confirming.
"""
from __future__ import annotations

import re
from difflib import SequenceMatcher
from typing import Optional

# ---------------------------------------------------------------------------
# Target field vocabularies
# ---------------------------------------------------------------------------

# Each entry: target_field -> list of keyword fragments that indicate this field
PRODUCTS_VOCAB: dict[str, list[str]] = {
    "product_type":          ["type", "product type", "drug type", "category type"],
    "original_id":           ["id", "product id", "drug id", "item id", "code", "sku"],
    "name":                  ["name", "product name", "drug name", "medicine name", "item name", "title"],
    "brand":                 ["brand", "company", "manufacturer", "marketer", "maker", "lab", "pharma"],
    "generic_name":          ["generic", "salt", "composition", "formula", "active ingredient", "molecule"],
    "mrp":                   ["mrp", "price", "cost", "rate", "amount", "value", "rs", "inr"],
    "primary_use":           ["use", "uses", "indication", "benefit", "purpose", "treat", "therapy"],
    "side_effects":          ["side effect", "adverse", "reaction", "risk", "contraindication", "warning"],
    "directions_for_use":    ["direction", "dosage", "how to", "usage", "dose", "instruction"],
    "prescription_required": ["prescription", "rx", "schedule", "otc", "controlled"],
    "image_url":             ["image", "photo", "picture", "url", "link", "img"],
    "alpha_section":         ["alpha", "section", "letter", "group"],
    "category":              ["category", "class", "therapeutic", "sub", "segment", "group"],
}

PGX_VOCAB: dict[str, list[str]] = {
    "chemical_name":   ["chemical", "compound", "substance", "drug", "medicine"],
    "gene_symbols":    ["gene", "symbol", "genome", "genetic", "allele", "marker", "locus"],
    "pmid":            ["pmid", "pubmed", "publication", "paper", "reference", "article", "doi"],
    "variation_name":  ["variant", "variation", "haplotype", "snp", "mutation", "allele", "rs"],
    "annotation_text": ["annotation", "text", "sentence", "evidence", "clinical", "description", "notes"],
}

# Score threshold: source columns with a match score below this are left unmapped
MAPPING_THRESHOLD = 0.35


# ---------------------------------------------------------------------------
# Detection
# ---------------------------------------------------------------------------

def detect_target_table(source_columns: list[str]) -> tuple[str, float]:
    """
    Scores source columns against each table's vocabulary.
    Returns (table_name, confidence) where confidence is 0.0 – 1.0.

    Logic:
      - For each source column, find its best match across PRODUCTS_VOCAB
        and PGX_VOCAB separately.
      - Table score = sum of best-match scores across all source columns.
      - Winner = higher total score. Confidence = winner / (winner + loser).
    """
    normalized = [_normalize(c) for c in source_columns]

    products_score = sum(_best_vocab_score(col, PRODUCTS_VOCAB) for col in normalized)
    pgx_score = sum(_best_vocab_score(col, PGX_VOCAB) for col in normalized)

    total = products_score + pgx_score
    if total == 0:
        # Can't tell -- default to products (the main table)
        return "products", 0.5

    if products_score >= pgx_score:
        confidence = products_score / total
        return "products", round(confidence, 3)
    else:
        confidence = pgx_score / total
        return "pgx_annotations", round(confidence, 3)


# ---------------------------------------------------------------------------
# Column mapping
# ---------------------------------------------------------------------------

def auto_map_columns(
    source_columns: list[str],
    target_table: str,
) -> dict[str, Optional[str]]:
    """
    For each source column, finds the best-matching target schema field.
    Returns {source_col: target_field | None}.
    None means the column had no good match and will be ignored on commit.

    Uses two signals, combined:
      1. Keyword overlap -- does the source column name contain keywords
         from the target field's vocabulary?
      2. Sequence similarity -- SequenceMatcher ratio between the
         normalised source column name and the target field name.
    """
    vocab = PRODUCTS_VOCAB if target_table == "products" else PGX_VOCAB
    target_fields = list(vocab.keys())
    mapping: dict[str, Optional[str]] = {}

    for src_col in source_columns:
        norm = _normalize(src_col)
        best_field: Optional[str] = None
        best_score = 0.0

        for target_field in target_fields:
            score = _match_score(norm, target_field, vocab[target_field])
            if score > best_score:
                best_score = score
                best_field = target_field

        mapping[src_col] = best_field if best_score >= MAPPING_THRESHOLD else None

    # Ensure `product_type` always has a value for products table
    # (defaults to "DRUG" on commit if unmapped, but try to map it explicitly)
    if target_table == "products" and "product_type" not in mapping.values():
        for src_col, tgt in mapping.items():
            if tgt is None:
                n = _normalize(src_col)
                if any(kw in n for kw in ["type", "kind", "category type"]):
                    mapping[src_col] = "product_type"
                    break

    return mapping


def apply_mapping(rows: list[dict], column_mapping: dict[str, Optional[str]]) -> list[dict]:
    """
    Transforms source rows to target schema using the column mapping.
    Only mapped (non-None) columns are included in output rows.
    Multiple source columns mapping to the same target → last one wins.
    """
    result = []
    for row in rows:
        out: dict = {}
        for src_col, tgt_field in column_mapping.items():
            if tgt_field and src_col in row:
                val = row[src_col]
                if val is not None and str(val).strip():
                    out[tgt_field] = str(val).strip()
        result.append(out)
    return result


def get_unmapped_columns(column_mapping: dict[str, Optional[str]]) -> list[str]:
    """Returns list of source columns that have no target mapping."""
    return [src for src, tgt in column_mapping.items() if tgt is None]


def get_target_fields(target_table: str) -> list[str]:
    """Returns all valid target field names for a given table."""
    if target_table == "products":
        return list(PRODUCTS_VOCAB.keys())
    return list(PGX_VOCAB.keys())


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _normalize(text: str) -> str:
    """Lowercase, strip, collapse whitespace, remove special chars."""
    text = text.lower().strip()
    text = re.sub(r"[_\-/\\]+", " ", text)     # underscores/hyphens → space
    text = re.sub(r"\s+", " ", text)
    return text


def _match_score(normalized_source: str, target_field: str, keywords: list[str]) -> float:
    """
    Combined score for how well normalized_source matches a target field.
    Score is 0.0 – 1.0.

    Two components:
      A. Keyword match: does the source column contain a keyword from this field?
         Short/exact keyword matches score higher.
      B. Sequence similarity between source and target_field name itself.
    """
    # A: keyword overlap
    keyword_score = 0.0
    for kw in keywords:
        if kw in normalized_source:
            # Reward longer, more specific keyword matches
            specificity = len(kw) / max(len(normalized_source), 1)
            keyword_score = max(keyword_score, 0.6 + 0.4 * min(specificity, 1.0))

    # B: sequence similarity with the field name itself
    field_norm = _normalize(target_field)
    seq_score = SequenceMatcher(None, normalized_source, field_norm).ratio()

    # Also try matching each word of the source column separately
    words = normalized_source.split()
    word_seq = max(
        (SequenceMatcher(None, w, field_norm).ratio() for w in words),
        default=0.0,
    )
    seq_score = max(seq_score, word_seq)

    # Combined: keyword match is stronger signal; sequence is fallback
    return max(keyword_score, seq_score * 0.7)


def _best_vocab_score(normalized_col: str, vocab: dict[str, list[str]]) -> float:
    """Best score this column achieves against any field in the vocabulary."""
    return max(
        (_match_score(normalized_col, field, kws) for field, kws in vocab.items()),
        default=0.0,
    )
