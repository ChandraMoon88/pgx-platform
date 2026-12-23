import re
from typing import Any, Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.drug_name_normalizer import normalize_drug_name, parse_combination_components
from app.services.pgx_reason_codes import get_reason_text


def compute_tag(product_type: Optional[str]) -> str:
    pt = (product_type or "").lower()
    if "otc" in pt:
        return "OTC"
    return "DRUG"


def _canonical_link_fields(raw_cid: Any) -> dict[str, Any]:
    cid = int(raw_cid) if raw_cid is not None else None
    linked = cid is not None
    return {
        "canonical_drug_id": cid,
        "canonical_linked": linked,
        "reason_code": None if linked else "NO_LINKED_CANONICAL_DRUG",
        "reason_text": None if linked else get_reason_text("NO_LINKED_CANONICAL_DRUG"),
    }


def product_row_to_catalog_dict(row: dict[str, Any]) -> dict[str, Any]:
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
        **_canonical_link_fields(row.get("canonical_drug_id")),
    }


def product_row_to_legacy_drug_dict(row: dict[str, Any]) -> dict[str, Any]:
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
        **_canonical_link_fields(row.get("canonical_drug_id")),
    }



async def get_categories_hierarchy(session: AsyncSession) -> dict[str, dict[str, Any]]:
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

    seen: set[str] = set()
    deduped = []
    for term in results:
        if term not in seen:
            seen.add(term)
            deduped.append(term)
    return deduped[:limit]



async def find_drug_data(session: AsyncSession, drug_name: str) -> Optional[dict[str, Any]]:
    if not drug_name or not drug_name.strip():
        return None

    clean_name = drug_name.strip()
    rows = (
        await session.execute(
            text(
                """
                SELECT * FROM products
                WHERE LOWER(TRIM(name)) = LOWER(:n)
                   OR LOWER(TRIM(generic_name)) = LOWER(:n)
                LIMIT 2
                """
            ),
            {"n": clean_name},
        )
    ).mappings().all()

    if len(rows) == 1:
        return product_row_to_legacy_drug_dict(dict(rows[0]))

    if len(rows) > 1:
        exact_name = [r for r in rows if (r.get("name") or "").strip().lower() == clean_name.lower()]
        if len(exact_name) == 1:
            return product_row_to_legacy_drug_dict(dict(exact_name[0]))
        return product_row_to_legacy_drug_dict(dict(rows[0]))

    return None


async def get_pharmacogenomics(
    session: AsyncSession,
    drug_name: str,
    *,
    exclude_clinpgx: bool = False,
) -> list[dict[str, Any]]:
    if not drug_name or not drug_name.strip():
        return []

    parsed_parts = parse_combination_components(drug_name)
    raw_clean = re.sub(r"\(.*?\)", "", drug_name).strip()
    raw_parts = [c.strip() for c in re.split(r"[+/]", raw_clean) if c.strip()] or [raw_clean]
    components = list(dict.fromkeys([c for c, _ in parsed_parts] + [r.lower() for r in raw_parts]))
    if not components:
        components = [normalize_drug_name(drug_name) or raw_clean.lower()]

    all_annotations: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for comp in components:
        base_name = comp.strip().lower()
        if not base_name or len(base_name) < 2:
            continue

        clinpgx_filter = " AND COALESCE(raw_data::text, '') NOT ILIKE '%ClinPGx%'" if exclude_clinpgx else ""
        rows = (
            await session.execute(
                text(
                    f"""
                    SELECT * FROM pgx_annotations
                    WHERE LOWER(TRIM(chemical_name)) = LOWER(:n)
                    {clinpgx_filter}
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
