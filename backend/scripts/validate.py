"""
Data validation script. Checks the Postgres DB for common quality issues
and prints a human-readable report.

Usage:
    python -m scripts.validate
    python -m scripts.validate --json   # machine-readable output
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import psycopg2
import psycopg2.extras

sys.path.append(str(Path(__file__).resolve().parent.parent))
from app.config import get_settings  # noqa: E402


Check = dict[str, Any]

PRODUCT_CHECKS = [
    {
        "name": "Total product count",
        "query": "SELECT COUNT(*) FROM products",
        "warn_if": lambda n: n == 0,
        "warn_msg": "No products loaded!",
    },
    {
        "name": "Products with NULL name",
        "query": "SELECT COUNT(*) FROM products WHERE name IS NULL",
        "warn_if": lambda n: n > 0,
        "warn_msg": "Products missing a name",
    },
    {
        "name": "Products with NULL product_type",
        "query": "SELECT COUNT(*) FROM products WHERE product_type IS NULL",
        "warn_if": lambda n: n > 0,
        "warn_msg": "Products missing product_type (required)",
    },
    {
        "name": "DRUG count",
        "query": "SELECT COUNT(*) FROM products WHERE product_type = 'DRUG'",
        "warn_if": lambda n: n == 0,
        "warn_msg": "No DRUG products",
    },
    {
        "name": "OTC count",
        "query": "SELECT COUNT(*) FROM products WHERE product_type = 'OTC'",
        "warn_if": lambda n: n == 0,
        "warn_msg": "No OTC products",
    },
    {
        "name": "Products with image URL",
        "query": "SELECT COUNT(*) FROM products WHERE image_url IS NOT NULL",
        "warn_if": lambda n: n == 0,
        "warn_msg": "No image URLs loaded",
    },
    {
        "name": "Distinct alpha sections",
        "query": "SELECT COUNT(DISTINCT alpha_section) FROM products WHERE alpha_section IS NOT NULL",
        "warn_if": lambda n: n < 20,
        "warn_msg": "Fewer alpha sections than expected (expected 26)",
    },
    {
        "name": "Distinct categories",
        "query": "SELECT COUNT(DISTINCT category) FROM products WHERE category IS NOT NULL",
        "warn_if": lambda n: n < 5,
        "warn_msg": "Very few categories loaded",
    },
    {
        "name": "Products with parseable MRP",
        "query": "SELECT COUNT(*) FROM products WHERE mrp_value IS NOT NULL",
        "warn_if": lambda n: n == 0,
        "warn_msg": "No MRP values could be parsed",
    },
    {
        "name": "Duplicate original_id",
        "query": """
            SELECT COUNT(*) FROM (
                SELECT original_id, COUNT(*) c
                FROM products
                WHERE original_id IS NOT NULL
                GROUP BY original_id HAVING COUNT(*) > 1
            ) t
        """,
        "warn_if": lambda n: n > 0,
        "warn_msg": "Duplicate original_id values found",
    },
]

PGX_CHECKS = [
    {
        "name": "Total PGx annotation count",
        "query": "SELECT COUNT(*) FROM pgx_annotations",
        "warn_if": lambda n: n == 0,
        "warn_msg": "No PGx annotations loaded (AI grounding will be unverified)",
    },
    {
        "name": "PGx with chemical_name",
        "query": "SELECT COUNT(*) FROM pgx_annotations WHERE chemical_name IS NOT NULL",
        "warn_if": lambda n: n == 0,
        "warn_msg": "No chemical names in PGx table -- drug lookups will always return empty",
    },
    {
        "name": "Distinct chemicals in PGx",
        "query": "SELECT COUNT(DISTINCT chemical_name) FROM pgx_annotations",
        "warn_if": lambda n: n < 10,
        "warn_msg": "Very few distinct chemical names in PGx",
    },
]

INTEGRATION_CHECKS = [
    {
        "name": "PGx chemicals that match a product name",
        "query": """
            SELECT COUNT(DISTINCT pa.chemical_name)
            FROM pgx_annotations pa
            WHERE EXISTS (
                SELECT 1 FROM products p
                WHERE p.name ILIKE pa.chemical_name
                   OR p.generic_name ILIKE '%' || pa.chemical_name || '%'
            )
        """,
        "warn_if": lambda n: n == 0,
        "warn_msg": "Zero PGx chemicals matched any product -- AI grounding will be empty for all queries",
    },
]

SAMPLE_QUERIES = [
    {
        "name": "Sample: 5 most recently added products",
        "query": "SELECT id, product_type, name, brand, mrp FROM products ORDER BY id DESC LIMIT 5",
    },
    {
        "name": "Sample: 3 PGx annotations",
        "query": "SELECT chemical_name, gene_symbols, pmid FROM pgx_annotations LIMIT 3",
    },
]


def run_checks(conn, checks: list[Check]) -> list[dict[str, Any]]:
    results = []
    for chk in checks:
        with conn.cursor() as cur:
            cur.execute(chk["query"])
            value = cur.fetchone()[0]
        is_warn = chk.get("warn_if", lambda _: False)(value)
        results.append({
            "name": chk["name"],
            "value": value,
            "warn": is_warn,
            "msg": chk.get("warn_msg", "") if is_warn else "",
        })
    return results


def run_samples(conn, queries: list[dict]) -> list[dict[str, Any]]:
    results = []
    for q in queries:
        with conn.cursor(cursor_factory=psycopg2.extras.DictCursor) as cur:
            cur.execute(q["query"])
            rows = [dict(r) for r in cur.fetchall()]
        results.append({"name": q["name"], "rows": rows})
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    args = parser.parse_args()

    settings = get_settings()
    conn = psycopg2.connect(settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://"))

    product_results = run_checks(conn, PRODUCT_CHECKS)
    pgx_results = run_checks(conn, PGX_CHECKS)
    integration_results = run_checks(conn, INTEGRATION_CHECKS)
    samples = run_samples(conn, SAMPLE_QUERIES)
    conn.close()

    all_checks = product_results + pgx_results + integration_results
    warnings = [r for r in all_checks if r["warn"]]

    if args.json:
        output = {
            "product_checks": product_results,
            "pgx_checks": pgx_results,
            "integration_checks": integration_results,
            "warnings": warnings,
            "samples": samples,
        }
        print(json.dumps(output, indent=2, default=str))
        return

    # Human-readable output
    print("\n" + "=" * 60)
    print("  Pharma DB Validation Report")
    print("=" * 60)

    for section_name, results in [
        ("Products", product_results),
        ("PGx Annotations", pgx_results),
        ("Cross-table Integration", integration_results),
    ]:
        print(f"\n--- {section_name} ---")
        for r in results:
            flag = "⚠️ " if r["warn"] else "✓ "
            print(f"  {flag}{r['name']}: {r['value']:,}")
            if r["warn"]:
                print(f"     └─ WARNING: {r['msg']}")

    print("\n--- Sample Data ---")
    for s in samples:
        print(f"\n  {s['name']}:")
        for row in s["rows"]:
            print(f"    {dict(row)}")

    print("\n" + "=" * 60)
    if warnings:
        print(f"  {len(warnings)} warning(s) found. See above.")
    else:
        print("  All checks passed ✓")
    print("=" * 60 + "\n")


if __name__ == "__main__":
    main()
