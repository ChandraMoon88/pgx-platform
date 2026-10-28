"""
Catalog search, category hierarchy, autocomplete, and pharmacogenomics
lookups -- all backed by PostgreSQL with pg_trgm trigram indexing and GIN indexes.

Fuzzy/typo-tolerant matching uses the pg_trgm extension (see
etl/init_db.sql for the GIN trigram indexes this relies on).
"""
import re
from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

def compute_tag(product_type: Optional[str]) -> str:
    """Normalizes product_type -> 'OTC' | 'DRUG' (mirrors backend/pharma.py)."""
    pt = (product_type or "").lower()
    if "otc" in pt:
        return "OTC"
    return "DRUG"


def product_row_to_catalog_dict(row: dict[str, Any]) -> dict[str, Any]:
    """Shapes a products row the way backend/server.py's /api/products did."""
    return {
        "uid": row.get("id"),
        "id": row.get("id"),
        "product_type": row.get("product_type"),
        "original_id": row.get("original_id"),
        "name": row.get("name"),
        "brand": row.get("brand"),
        "generic_name": row.get("generic_name"),
        "mrp": row.get("mrp"),
        "uses": row.get("primary_use"),
        "image_url": row.get("image_url"),
        "alpha_section": row.get("alpha_section"),
        "category": row.get("category"),
        "side_effects": row.get("side_effects"),
        "tag": compute_tag(row.get("product_type")),
    }


def product_row_to_legacy_drug_dict(row: dict[str, Any]) -> dict[str, Any]:
    """Shapes a products row the way utils/db.py's find_drug_data() did."""
    return {
        "product_id": row.get("original_id"),
        "product_name": row.get("name"),
        "marketer": row.get("brand"),
        "salt_composition": row.get("generic_name"),
        "mrp": row.get("mrp"),
        "common_side_effect": row.get("side_effects"),
        "prescription_required": row.get("prescription_required"),
        "image_url": row.get("image_url"),
        "primary_use": row.get("primary_use"),
        "type": compute_tag(row.get("product_type")).lower(),
    }


# ---------------------------------------------------------------------------
# Catalog: categories / search-typeahead / product listing
# ---------------------------------------------------------------------------

async def get_categories_hierarchy(session: AsyncSession) -> dict[str, dict[str, Any]]:
    """
    Parses the "NN. Name" / "NNa. Sub Name" category strings into a nested
    hierarchy. Logic ported verbatim from backend/server.py's /api/categories.
    """
    rows = (
        await session.execute(
            text("SELECT DISTINCT category FROM products WHERE category IS NOT NULL")
        )
    ).all()

    hierarchy: dict[str, dict[str, Any]] = {}

    for (cat,) in rows:
        if not cat:
            continue
        cat = re.sub(r"\s+", " ", str(cat).strip())

        match_main = re.match(r"^\s*(\d+)\s*[.\-]?\s*(.*)", cat)
        if match_main:
            number, name = match_main.group(1), match_main.group(2).strip()
            if number not in hierarchy:
                hierarchy[number] = {"name": name, "subs": []}
            elif not hierarchy[number]["name"]:
                hierarchy[number]["name"] = name

        match_sub = re.match(r"^\s*(\d+)([a-zA-Z]+)\.?\s*(.*)", cat)
        if match_sub:
            number, sub_name = match_sub.group(1), match_sub.group(3).strip()
            if number not in hierarchy:
                hierarchy[number] = {"name": "", "subs": []}
            if sub_name and sub_name not in hierarchy[number]["subs"]:
                hierarchy[number]["subs"].append(sub_name)

    final: dict[str, dict[str, Any]] = {}
    for key in sorted(hierarchy.keys(), key=int):
        name = hierarchy[key]["name"]
        if not name or not name.strip():
            continue
        final[key] = {"name": name.strip(), "subs": sorted(set(hierarchy[key]["subs"]))}

    return final


async def search_suggestions(session: AsyncSession, query: str, limit: int = 10) -> list[dict[str, str]]:
    """
    Typeahead suggestions -- ported from backend/server.py's /api/search.
    Fetches up to `limit` matching rows, expands each into up to 3 terms
    (name/brand/generic), then truncates back to `limit` -- same quirky
    behavior the original had.
    """
    if not query or len(query) < 2:
        return []

    pattern = f"%{query}%"
    rows = (
        await session.execute(
            text(
                """
                SELECT DISTINCT name, brand, generic_name
                FROM products
                WHERE name ILIKE :p OR brand ILIKE :p OR generic_name ILIKE :p
                LIMIT :limit
                """
            ),
            {"p": pattern, "limit": limit},
        )
    ).mappings().all()

    results: list[dict[str, str]] = []
    for r in rows:
        if r["name"]:
            results.append({"term": r["name"], "type": "Product"})
        if r["brand"]:
            results.append({"term": r["brand"], "type": "Brand"})
        if r["generic_name"]:
            results.append({"term": r["generic_name"], "type": "Generic"})

    return results[:limit]


async def list_products(
    session: AsyncSession,
    q: str = "",
    alpha: str = "",
    category: str = "",
    product_type: str = "",
    page: int = 1,
    page_size: int = 50,
) -> tuple[list[dict[str, Any]], int]:
    """Filtered, paginated product listing -- ported from backend/server.py's /api/products."""
    page = max(page, 1)
    page_size = min(max(page_size, 1), 200)
    offset = (page - 1) * page_size

    where_clauses = ["1=1"]
    params: dict[str, Any] = {}

    if q:
        where_clauses.append("(name ILIKE :q OR brand ILIKE :q OR generic_name ILIKE :q)")
        params["q"] = f"%{q}%"
    if alpha:
        where_clauses.append("alpha_section = :alpha")
        params["alpha"] = alpha
    if category:
        where_clauses.append("LOWER(TRIM(category)) LIKE LOWER(TRIM(:category))")
        params["category"] = f"%{category}%"
    if product_type:
        where_clauses.append("product_type = :product_type")
        params["product_type"] = product_type.upper()

    where_sql = " AND ".join(where_clauses)

    count_row = await session.execute(text(f"SELECT COUNT(*) FROM products WHERE {where_sql}"), params)
    total = count_row.scalar_one()

    params["limit"] = page_size
    params["offset"] = offset
    rows = (
        await session.execute(
            text(f"SELECT * FROM products WHERE {where_sql} ORDER BY id LIMIT :limit OFFSET :offset"),
            params,
        )
    ).mappings().all()

    return [product_row_to_catalog_dict(dict(r)) for r in rows], total


async def get_product_by_id(session: AsyncSession, product_id: int) -> Optional[dict[str, Any]]:
    row = (
        await session.execute(text("SELECT * FROM products WHERE id = :id"), {"id": product_id})
    ).mappings().first()
    return product_row_to_catalog_dict(dict(row)) if row else None


async def autocomplete_terms(session: AsyncSession, query: str, limit: int = 10) -> list[str]:
    """
    Ported from backend_pharma/utils/db.py's get_autocomplete_suggestions,
    but sourced live from products + pgx_annotations instead of a
    precomputed `autocomplete` table (one less table to keep in sync).
    """
    if len(query) < 1:
        return []

    prefix_rows = (
        await session.execute(
            text(
                """
                (SELECT name AS term FROM products WHERE name ILIKE :prefix LIMIT :limit)
                UNION
                (SELECT generic_name AS term FROM products WHERE generic_name ILIKE :prefix LIMIT :limit)
                UNION
                (SELECT chemical_name AS term FROM pgx_annotations WHERE chemical_name ILIKE :prefix LIMIT :limit)
                LIMIT :limit
                """
            ),
            {"prefix": f"{query}%", "limit": limit},
        )
    ).scalars().all()

    results = [t for t in prefix_rows if t]

    if len(results) < limit:
        remaining = limit - len(results)
        broad_rows = (
            await session.execute(
                text(
                    """
                    (SELECT name AS term FROM products WHERE name ILIKE :broad AND name NOT ILIKE :prefix LIMIT :limit)
                    UNION
                    (SELECT generic_name AS term FROM products WHERE generic_name ILIKE :broad AND generic_name NOT ILIKE :prefix LIMIT :limit)
                    LIMIT :limit
                    """
                ),
                {"broad": f"%{query}%", "prefix": f"{query}%", "limit": remaining},
            )
        ).scalars().all()
        results.extend(t for t in broad_rows if t)

    # de-dupe, preserve order
    seen: set[str] = set()
    deduped = []
    for term in results:
        if term not in seen:
            seen.add(term)
            deduped.append(term)
    return deduped[:limit]


# ---------------------------------------------------------------------------
# Drug lookup (exact -> partial -> fuzzy), ported from utils/db.py
# ---------------------------------------------------------------------------

async def find_drug_data(session: AsyncSession, drug_name: str) -> Optional[dict[str, Any]]:
    """
    Finds a single product matching `drug_name`, checking name and
    generic_name, in three passes: exact, substring, then trigram-fuzzy.
    Returns the legacy "drugs table" shape (product_name, salt_composition,
    etc.) since this is only ever used to populate `drug_details` in the
    interaction/food/symptom endpoints.
    """
    if not drug_name or not drug_name.strip():
        return None

    row = (
        await session.execute(
            text(
                "SELECT * FROM products WHERE name = :n OR generic_name = :n LIMIT 1"
            ),
            {"n": drug_name},
        )
    ).mappings().first()

    if not row:
        pattern = f"%{drug_name}%"
        row = (
            await session.execute(
                text(
                    "SELECT * FROM products WHERE name ILIKE :p OR generic_name ILIKE :p LIMIT 1"
                ),
                {"p": pattern},
            )
        ).mappings().first()

    if not row:
        # Trigram fuzzy fallback -- requires pg_trgm (see etl/init_db.sql)
        row = (
            await session.execute(
                text(
                    """
                    SELECT *, similarity(name, :n) AS sim
                    FROM products
                    WHERE name % :n
                    ORDER BY sim DESC
                    LIMIT 1
                    """
                ),
                {"n": drug_name},
            )
        ).mappings().first()

    return product_row_to_legacy_drug_dict(dict(row)) if row else None


async def get_pharmacogenomics(session: AsyncSession, drug_name: str) -> list[dict[str, Any]]:
    """
    Finds PGx annotations for a drug, handling combination products
    ("Metformin + Vildagliptin") and dosage suffixes ("Metformin (500mg)").
    Ported from utils/db.py's get_pharmacogenomics.
    """
    components = [c.strip() for c in drug_name.split("+") if c.strip()]
    all_annotations: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for comp in components:
        base_name = re.sub(r"\(.*?\)", "", comp).strip().lower()
        if not base_name or len(base_name) < 2:
            continue

        # 1. Exact case-insensitive match
        rows = (
            await session.execute(
                text("SELECT * FROM pgx_annotations WHERE LOWER(chemical_name) = LOWER(:n)"),
                {"n": base_name},
            )
        ).mappings().all()

        # 2. Substring ILIKE match if no exact match
        if not rows:
            rows = (
                await session.execute(
                    text("SELECT * FROM pgx_annotations WHERE chemical_name ILIKE :p LIMIT 50"),
                    {"p": f"%{base_name}%"},
                )
            ).mappings().all()

        # 3. Trigram similarity fallback if still no rows
        if not rows:
            rows = (
                await session.execute(
                    text(
                        """
                        SELECT *, similarity(chemical_name, :n) AS sim
                        FROM pgx_annotations
                        WHERE chemical_name % :n
                        ORDER BY sim DESC
                        LIMIT 25
                        """
                    ),
                    {"n": base_name},
                )
            ).mappings().all()

        for r in rows:
            ann = dict(r)
            raw = ann.get("raw_data") or {}
            if isinstance(raw, str):
                try:
                    import json
                    raw = json.loads(raw)
                except Exception:
                    raw = {}

            ann["matched_drug"] = comp.strip().capitalize()
            ann["sentence"] = ann.get("annotation_text") or raw.get("sentence") or "No detailed clinical sentence available"
            ann["publication_text"] = ann["sentence"]
            ann["journal"] = raw.get("journal") or "Medical Journal"
            ann["publication_year"] = raw.get("publication_year") or "N/A"
            ann["literature_title"] = raw.get("literature_title") or ""
            ann["variation_in_text"] = raw.get("variation_in_text") or ""
            
            key = f"{ann.get('pmid')}_{ann.get('variation_name')}_{ann.get('gene_symbols')}"
            if key not in seen_ids:
                all_annotations.append(ann)
                seen_ids.add(key)

    return all_annotations


async def search_by_symptoms(session: AsyncSession, symptoms: list[str], limit: int = 50) -> list[dict[str, Any]]:
    """
    Symptom -> suggested products. Ported from utils/db.py's
    search_by_symptoms, but parameterized (the original built raw SQL with
    f-strings, which was a SQL-injection risk) and widened to search both
    DRUG and OTC products (the original only searched the old `drugs` table,
    so OTC remedies were never suggested for symptoms -- arguably a bug).
    """
    clean_symptoms = [s.strip() for s in symptoms if s and s.strip()]
    if not clean_symptoms:
        return []

    or_clauses = []
    params: dict[str, Any] = {"limit": limit}
    for i, term in enumerate(clean_symptoms):
        key = f"s{i}"
        or_clauses.append(
            f"primary_use ILIKE :{key} OR side_effects ILIKE :{key} OR category ILIKE :{key} OR name ILIKE :{key}"
        )
        params[key] = f"%{term}%"

    sql = f"SELECT * FROM products WHERE {' OR '.join(or_clauses)} LIMIT :limit"
    rows = (await session.execute(text(sql), params)).mappings().all()
    return [product_row_to_legacy_drug_dict(dict(r)) for r in rows]
