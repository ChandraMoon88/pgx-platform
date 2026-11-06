from __future__ import annotations

import csv
import hashlib
import io
import json
import logging
import re
from typing import Any, Optional

from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

COPY_BATCH = 20_000



def compute_row_hash(row: dict[str, Any]) -> str:
    canonical = {}
    for k, v in sorted(row.items()):
        if v is None:
            continue
        s = str(v).lower().strip()
        if not s:
            continue
        try:
            num = float(s.replace(",", ""))
            s = str(int(num)) if num == int(num) else str(num)
        except (ValueError, OverflowError):
            pass
        canonical[k.lower().strip()] = s

    raw = json.dumps(canonical, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()




def _prepare_product_row(mapped_row: dict[str, Any], row_hash: str) -> tuple:
    def g(field: str) -> Optional[str]:
        return mapped_row.get(field) or None

    mrp = g("mrp")
    mrp_value = _parse_mrp(mrp)
    product_type = (g("product_type") or "DRUG").upper()
    if product_type not in ("DRUG", "OTC"):
        product_type = "OTC" if "otc" in product_type.lower() else "DRUG"

    return (
        product_type,
        g("original_id"),
        g("name"),
        g("brand"),
        g("generic_name"),
        mrp,
        mrp_value,
        g("primary_use"),
        g("side_effects"),
        g("directions_for_use"),
        g("prescription_required"),
        g("image_url"),
        g("alpha_section"),
        g("category"),
        row_hash,
    )


PRODUCT_COPY_COLS = [
    "product_type", "original_id", "name", "brand", "generic_name",
    "mrp", "mrp_value", "primary_use", "side_effects", "directions_for_use",
    "prescription_required", "image_url", "alpha_section", "category", "row_hash",
]


def _prepare_pgx_row(mapped_row: dict[str, Any], row_hash: str) -> tuple:
    def g(field: str) -> Optional[str]:
        return mapped_row.get(field) or None

    return (
        g("chemical_name"),
        g("gene_symbols"),
        g("pmid"),
        g("variation_name"),
        g("annotation_text"),
        json.dumps(mapped_row),
        row_hash,
    )


PGX_COPY_COLS = [
    "chemical_name", "gene_symbols", "pmid", "variation_name",
    "annotation_text", "raw_data", "row_hash",
]

PRODUCT_STAGE_DDL = """
CREATE TEMP TABLE stage_products (
    product_type TEXT,
    original_id TEXT,
    name TEXT,
    brand TEXT,
    generic_name TEXT,
    mrp TEXT,
    mrp_value NUMERIC,
    primary_use TEXT,
    side_effects TEXT,
    directions_for_use TEXT,
    prescription_required TEXT,
    image_url TEXT,
    alpha_section TEXT,
    category TEXT,
    row_hash TEXT
) ON COMMIT DROP
"""

PGX_STAGE_DDL = """
CREATE TEMP TABLE stage_pgx_annotations (
    chemical_name TEXT,
    gene_symbols TEXT,
    pmid TEXT,
    variation_name TEXT,
    annotation_text TEXT,
    raw_data JSONB,
    row_hash TEXT
) ON COMMIT DROP
"""



def _rows_to_csv_buf(rows: list[tuple]) -> io.StringIO:
    buf = io.StringIO()
    writer = csv.writer(buf, quoting=csv.QUOTE_MINIMAL)
    for row in rows:
        writer.writerow(["" if v is None else v for v in row])
    buf.seek(0)
    return buf


async def insert_batch(
    pg_cur,
    target_table: str,
    copy_cols: list[str],
    rows: list[tuple],
) -> None:
    if not rows:
        return
    buf = _rows_to_csv_buf(rows)
    col_list = ", ".join(copy_cols)
    null_cols = ", ".join(copy_cols)
    sql = (
        f"COPY {target_table} ({col_list}) FROM STDIN "
        f"WITH (FORMAT csv, FORCE_NULL ({null_cols}))"
    )
    pg_cur.copy_expert(sql, buf)



async def check_and_insert_rows(
    session: AsyncSession,
    mapped_rows: list[dict[str, Any]],
    target_table: str,
) -> tuple[int, int]:
    safe_table = "products" if target_table == "products" else "pgx_annotations"
    stage_table = "stage_products" if safe_table == "products" else "stage_pgx_annotations"
    copy_cols = PRODUCT_COPY_COLS if safe_table == "products" else PGX_COPY_COLS
    preparer = _prepare_product_row if safe_table == "products" else _prepare_pgx_row
    stage_ddl = PRODUCT_STAGE_DDL if safe_table == "products" else PGX_STAGE_DDL

    hashed: list[tuple[dict, str]] = []
    for row in mapped_rows:
        if not any(v for v in row.values() if v):
            continue
        h = compute_row_hash(row)
        hashed.append((row, h))

    if not hashed:
        return 0, 0

    to_insert: list[tuple] = []
    seen_hashes: set[str] = set()
    for row, h in hashed:
        if h in seen_hashes:
            continue
        seen_hashes.add(h)
        to_insert.append(preparer(row, h))

    logger.info(
        "[%s] %d unique rows staged from %d input rows",
        safe_table, len(to_insert), len(hashed),
    )

    if not to_insert:
        return 0, len(hashed)

    from app.database import get_engine
    import psycopg2

    engine = get_engine()
    sync_url = str(engine.url).replace("+asyncpg", "")

    inserted = 0
    conn = psycopg2.connect(sync_url)
    try:
        conn.autocommit = False
        with conn.cursor() as cur:
            cur.execute(stage_ddl)
            for i in range(0, len(to_insert), COPY_BATCH):
                batch = to_insert[i: i + COPY_BATCH]
                cur.execute(f"TRUNCATE TABLE {stage_table}")
                await _run_copy_sync(cur, stage_table, copy_cols, batch)
                cur.execute(
                    f"""
                    WITH inserted AS (
                        INSERT INTO {safe_table} ({", ".join(copy_cols)})
                        SELECT {", ".join(copy_cols)}
                        FROM {stage_table}
                        ON CONFLICT (row_hash) DO NOTHING
                        RETURNING 1
                    )
                    SELECT COUNT(*) FROM inserted
                    """
                )
                inserted += cur.fetchone()[0]
                logger.debug("Processed batch %d–%d", i, i + len(batch))
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    skipped = len(hashed) - inserted
    return inserted, skipped


async def _run_copy_sync(cur, table: str, cols: list[str], rows: list[tuple]) -> None:
    buf = _rows_to_csv_buf(rows)
    col_list = ", ".join(cols)
    null_list = ", ".join(cols)
    sql = (
        f"COPY {table} ({col_list}) FROM STDIN "
        f"WITH (FORMAT csv, FORCE_NULL ({null_list}))"
    )
    cur.copy_expert(sql, buf)



def _parse_mrp(raw: Optional[str]) -> Optional[float]:
    if not raw:
        return None
    match = re.search(r"[\d,]+(?:\.\d+)?", str(raw))
    if not match:
        return None
    try:
        return float(match.group(0).replace(",", ""))
    except ValueError:
        return None
