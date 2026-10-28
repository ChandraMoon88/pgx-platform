"""
Raw-source ETL: builds Postgres directly from the original CSV / XLSX files
(the ones visible in the data/ folder screenshot: "Drugs Mar 25 - Part 1/2 of 2.xlsx",
"OTC Mar 25.xlsx", "Drugs Image URL(Sheet1).csv", "OTC Image URL(Sheet1).csv",
plus any PharmGKB automated-annotations CSV for PGx data).

Use this when:
  * You have a new monthly data drop (fresh XLSX exports from the vendor)
    and want to load PostgreSQL from scratch directly from raw files.
  * You're setting up for the first time on a machine that only has the raw
    files.

Usage:
    python -m etl.load_raw_sources
    python -m etl.load_raw_sources --data-dir /path/to/data
    python -m etl.load_raw_sources --dry-run          # parse only, no DB writes
"""
from __future__ import annotations

import argparse
import csv
import glob
import io
import json
import re
import sys
import time
from pathlib import Path
from typing import Any, Optional

import pandas as pd
import psycopg2

sys.path.append(str(Path(__file__).resolve().parent.parent))
from app.config import get_settings  # noqa: E402
from app.services.conflict_handler_service import compute_row_hash  # noqa: E402

# ---------------------------------------------------------------------------
# Column-name normalisation maps (mirrors build_db.py / preprocess_data.py)
# ---------------------------------------------------------------------------

DRUG_COL_MAP = {
    # target postgres field  :  candidate source column names (checked in order)
    "original_id":         ["Product ID", "ID", "product_id"],
    "name":                ["Product Name", "product_name", "Name"],
    "brand":               ["Manufacturer", "Marketer", "Brand"],
    "generic_name":        ["Salt Composition", "Generic Name", "Composition"],
    "mrp":                 ["MRP", "Price", "mrp"],
    "primary_use":         ["Uses", "primary_use", "Use of", "Key Benefits"],
    "side_effects":        ["Extra info", "Side Effects", "common_side_effect"],
    "directions_for_use":  ["Directions for Use", "How to Use", "Dosage"],
    "prescription_required": ["Prescription Required", "Rx"],
    "image_url":           ["Image URL", "image_url", "ProductImage"],
    "alpha_section":       ["Alpha Section", "Section"],
    "category":            ["Category", "Therapeutic Category", "Sub-Category"],
}

OTC_COL_MAP = {
    "original_id":         ["Product ID", "ID"],
    "name":                ["Product Name", "Name"],
    "brand":               ["Manufacturer", "Brand", "Marketer"],
    "generic_name":        ["Generic Name", "Composition"],
    "mrp":                 ["MRP", "Price"],
    "primary_use":         ["Uses", "Key Benefits", "Benefits"],
    "side_effects":        ["Side Effects", "Extra Info"],
    "directions_for_use":  ["Directions for Use", "How to Use"],
    "prescription_required": ["Prescription Required"],
    "image_url":           ["Image URL"],
    "alpha_section":       ["Alpha Section"],
    "category":            ["Category", "Therapeutic Category"],
}

# For the image-URL CSV files -- maps product ID -> image URL, then joined
# onto the main product DataFrame before DB insert (mirrors the join in
# the original build_db.py).
IMG_ID_CANDIDATES = ["Product ID", "ID", "product_id"]
IMG_URL_CANDIDATES = ["Image URL", "image_url", "ProductImage", "URL"]


def pick_col(df: pd.DataFrame, candidates: list[str]) -> Optional[str]:
    """Returns the first column name in `candidates` that exists in `df`."""
    lower_map = {c.lower(): c for c in df.columns}
    for c in candidates:
        if c.lower() in lower_map:
            return lower_map[c.lower()]
    return None


def resolve_colmap(df: pd.DataFrame, col_map: dict[str, list[str]]) -> dict[str, Optional[str]]:
    return {target: pick_col(df, candidates) for target, candidates in col_map.items()}


def parse_mrp_value(raw: Any) -> Optional[float]:
    if pd.isna(raw) or not raw:
        return None
    match = re.search(r"[\d,]+(?:\.\d+)?", str(raw))
    if not match:
        return None
    try:
        return float(match.group(0).replace(",", ""))
    except ValueError:
        return None


def safe_str(val: Any) -> Optional[str]:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    return str(val).strip() or None


def clean_image_url(raw: Any) -> Optional[str]:
    s = safe_str(raw)
    if not s:
        return None
    return s.split("|")[0].strip()


def build_image_url_map(csv_path: Path) -> dict[str, str]:
    """Reads an image-URL CSV and returns {product_id: image_url}."""
    if not csv_path.exists():
        return {}
    try:
        df = pd.read_csv(str(csv_path), dtype=str, low_memory=False)
        df.columns = [c.strip() for c in df.columns]
        id_col = pick_col(df, IMG_ID_CANDIDATES)
        url_col = pick_col(df, IMG_URL_CANDIDATES)
        if not id_col or not url_col:
            print(f"  [warn] Could not find ID/URL columns in {csv_path.name}, skipping image join.")
            return {}
        result = {}
        for _, row in df.iterrows():
            pid = safe_str(row.get(id_col))
            url = clean_image_url(row.get(url_col))
            if pid and url:
                result[pid] = url
        return result
    except Exception as e:
        print(f"  [warn] Failed to read {csv_path.name}: {e}")
        return {}


def copy_batch(pg_cur, table: str, columns: list[str], rows: list[tuple]) -> None:
    if not rows:
        return
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerows(rows)
    buf.seek(0)
    col_list = ", ".join(columns)
    pg_cur.copy_expert(f"COPY {table} ({col_list}) FROM STDIN WITH (FORMAT csv)", buf)


# ---------------------------------------------------------------------------
# Load DRUG / OTC spreadsheets
# ---------------------------------------------------------------------------

def load_product_files(
    data_dir: Path,
    pg_conn,
    batch_size: int = 50_000,
    dry_run: bool = False,
) -> int:
    """
    Discovers all drug and OTC source files in data_dir (both XLSX parts +
    image-URL CSVs), normalises columns, joins images, and bulk-loads into
    the `products` table.
    """
    # --- discover source files ---
    search_dirs = [data_dir, data_dir / "raw"]
    drug_files = []
    otc_files = []
    drug_img_csv = None
    otc_img_csv = None

    for d in search_dirs:
        if not d.exists():
            continue
        drug_files.extend(glob.glob(str(d / "Drugs Mar 25*.xlsx")) + glob.glob(str(d / "*DRUGS*.csv")))
        otc_files.extend(glob.glob(str(d / "OTC Mar 25*.xlsx")) + glob.glob(str(d / "*OTC*.csv")))
        if not drug_img_csv and (d / "Drugs Image URL(Sheet1).csv").exists():
            drug_img_csv = d / "Drugs Image URL(Sheet1).csv"
        if not otc_img_csv and (d / "OTC Image URL(Sheet1).csv").exists():
            otc_img_csv = d / "OTC Image URL(Sheet1).csv"

    drug_files = sorted(set(drug_files))
    otc_files = sorted(set(otc_files))
    drug_img_csv = drug_img_csv or (data_dir / "Drugs Image URL(Sheet1).csv")
    otc_img_csv = otc_img_csv or (data_dir / "OTC Image URL(Sheet1).csv")

    if not drug_files and not otc_files:
        print("[products] No source XLSX/CSV files found -- skipping.")
        return 0

    print(f"[products] Drug files: {[Path(f).name for f in drug_files]}")
    print(f"[products] OTC files:  {[Path(f).name for f in otc_files]}")

    drug_img_map = build_image_url_map(drug_img_csv)
    otc_img_map = build_image_url_map(otc_img_csv)
    print(f"  Image maps: {len(drug_img_map):,} drug URLs, {len(otc_img_map):,} OTC URLs")

    # --- read & concatenate ---
    def read_file(path: str) -> pd.DataFrame:
        p = Path(path)
        if p.suffix.lower() in (".xlsx", ".xls"):
            return pd.read_excel(path, dtype=str)
        return pd.read_csv(path, dtype=str, low_memory=False)

    drug_dfs, otc_dfs = [], []
    for f in drug_files:
        try:
            df = read_file(f)
            df.columns = [c.strip() for c in df.columns]
            drug_dfs.append(df)
            print(f"  Read {Path(f).name}: {len(df):,} rows, {list(df.columns[:5])}...")
        except Exception as e:
            print(f"  [warn] Could not read {Path(f).name}: {e}")

    for f in otc_files:
        try:
            df = read_file(f)
            df.columns = [c.strip() for c in df.columns]
            otc_dfs.append(df)
            print(f"  Read {Path(f).name}: {len(df):,} rows, {list(df.columns[:5])}...")
        except Exception as e:
            print(f"  [warn] Could not read {Path(f).name}: {e}")

    if not dry_run:
        with pg_conn.cursor() as cur:
            cur.execute("TRUNCATE TABLE products RESTART IDENTITY")
        pg_conn.commit()

    pg_cols = [
        "product_type", "original_id", "name", "brand", "generic_name",
        "mrp", "mrp_value", "primary_use", "side_effects", "directions_for_use",
        "prescription_required", "image_url", "alpha_section", "category", "row_hash",
    ]

    total = 0
    start = time.time()

    for product_type, dfs, col_map, img_map in [
        ("DRUG", drug_dfs, DRUG_COL_MAP, drug_img_map),
        ("OTC", otc_dfs, OTC_COL_MAP, otc_img_map),
    ]:
        if not dfs:
            continue
        combined = pd.concat(dfs, ignore_index=True)
        colmap = resolve_colmap(combined, col_map)

        batch: list[tuple] = []
        for _, row in combined.iterrows():
            def g(field: str) -> Optional[str]:
                col = colmap.get(field)
                return safe_str(row.get(col)) if col else None

            raw_url = g("image_url")
            original_id = g("original_id")
            if not raw_url and original_id:
                raw_url = img_map.get(original_id)
            image_url = clean_image_url(raw_url)

            mrp = g("mrp")
            row_dict = {
                "product_type": product_type,
                "original_id": original_id,
                "name": g("name"),
                "brand": g("brand"),
                "generic_name": g("generic_name"),
                "mrp": mrp,
                "primary_use": g("primary_use"),
                "side_effects": g("side_effects"),
                "directions_for_use": g("directions_for_use"),
                "prescription_required": g("prescription_required"),
                "image_url": image_url,
                "alpha_section": g("alpha_section"),
                "category": g("category"),
            }
            batch.append((
                row_dict["product_type"],
                row_dict["original_id"],
                row_dict["name"],
                row_dict["brand"],
                row_dict["generic_name"],
                mrp,
                parse_mrp_value(mrp),
                row_dict["primary_use"],
                row_dict["side_effects"],
                row_dict["directions_for_use"],
                row_dict["prescription_required"],
                row_dict["image_url"],
                row_dict["alpha_section"],
                row_dict["category"],
                compute_row_hash(row_dict),
            ))

            if len(batch) >= batch_size:
                if not dry_run:
                    with pg_conn.cursor() as pg_cur:
                        copy_batch(pg_cur, "products", pg_cols, batch)
                    pg_conn.commit()
                total += len(batch)
                print(f"  [{product_type}] {total:,} rows ({time.time() - start:.1f}s)", end="\r")
                batch = []

        if batch:
            if not dry_run:
                with pg_conn.cursor() as pg_cur:
                    copy_batch(pg_cur, "products", pg_cols, batch)
                pg_conn.commit()
            total += len(batch)

        print(f"  [{product_type}] Done: {total:,} rows so far.")

    print(f"\n[products] Total: {total:,} products loaded in {time.time() - start:.1f}s")
    return total


# ---------------------------------------------------------------------------
# Load PGx annotations CSV (PharmGKB automated-annotations format)
# ---------------------------------------------------------------------------

PGX_COL_MAP = {
    "chemical_name": ["Chemical Name", "chemical_name", "Drug", "Drugs", "Chemical"],
    "gene_symbols":  ["Gene Symbols", "gene_symbols", "Gene", "Genes"],
    "pmid":          ["PMID", "pmid", "PubMed ID"],
    "variation_name": ["Variant/Haplotypes", "variant_haplotypes", "Variation Name", "Variant"],
    "annotation_text": [
        "Annotation Text", "annotation_text", "Sentence", "Clinical Annotation",
        "Evidence", "Description", "Notes",
    ],
}


def load_pgx_files(
    data_dir: Path,
    pg_conn,
    batch_size: int = 50_000,
    dry_run: bool = False,
) -> int:
    pgx_files = sorted(
        glob.glob(str(data_dir / "*annotation*.csv"))
        + glob.glob(str(data_dir / "*Automated*Annotation*.csv"))
        + glob.glob(str(data_dir / "*pgx*.csv"))
    )
    if not pgx_files:
        print("[pgx_annotations] No annotation CSVs found -- skipping.")
        return 0

    print(f"[pgx_annotations] Files: {[Path(f).name for f in pgx_files]}")

    if not dry_run:
        with pg_conn.cursor() as cur:
            cur.execute("TRUNCATE TABLE pgx_annotations RESTART IDENTITY")
        pg_conn.commit()

    pg_cols = ["chemical_name", "gene_symbols", "pmid", "variation_name", "annotation_text", "raw_data", "row_hash"]
    total = 0
    start = time.time()

    for path in pgx_files:
        try:
            df = pd.read_csv(path, dtype=str, low_memory=False)
            df.columns = [c.strip() for c in df.columns]
        except Exception as e:
            print(f"  [warn] Could not read {Path(path).name}: {e}")
            continue

        colmap = resolve_colmap(df, PGX_COL_MAP)

        batch: list[tuple] = []
        for _, row in df.iterrows():
            def g(field: str) -> Optional[str]:
                col = colmap.get(field)
                return safe_str(row.get(col)) if col else None

            raw = {k: safe_str(v) for k, v in row.items()}
            row_dict = {
                "chemical_name": g("chemical_name"),
                "gene_symbols": g("gene_symbols"),
                "pmid": g("pmid"),
                "variation_name": g("variation_name"),
                "annotation_text": g("annotation_text"),
            }
            batch.append((
                row_dict["chemical_name"],
                row_dict["gene_symbols"],
                row_dict["pmid"],
                row_dict["variation_name"],
                row_dict["annotation_text"],
                json.dumps(raw),
                compute_row_hash(row_dict),
            ))

            if len(batch) >= batch_size:
                if not dry_run:
                    with pg_conn.cursor() as pg_cur:
                        copy_batch(pg_cur, "pgx_annotations", pg_cols, batch)
                    pg_conn.commit()
                total += len(batch)
                print(f"  {total:,} rows ({time.time() - start:.1f}s)", end="\r")
                batch = []

        if batch:
            if not dry_run:
                with pg_conn.cursor() as pg_cur:
                    copy_batch(pg_cur, "pgx_annotations", pg_cols, batch)
            pg_conn.commit()
            total += len(batch)

        print(f"  {Path(path).name}: done ({total:,} total)")

    print(f"\n[pgx_annotations] Total: {total:,} annotations in {time.time() - start:.1f}s")
    return total


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=None,
                        help="Path to raw data directory. Defaults to DATA_DIR from .env.")
    parser.add_argument("--skip-products", action="store_true")
    parser.add_argument("--skip-pgx", action="store_true")
    parser.add_argument("--batch-size", type=int, default=50_000)
    parser.add_argument("--dry-run", action="store_true",
                        help="Parse files and report counts but write nothing to the DB.")
    args = parser.parse_args()

    settings = get_settings()
    data_dir = args.data_dir or Path(settings.DATA_DIR)

    if not data_dir.exists():
        print(f"Data directory not found: {data_dir}")
        sys.exit(1)

    if args.dry_run:
        print("DRY RUN -- no data will be written to the database.\n")
        pg_conn = None
    else:
        pg_conn = psycopg2.connect(settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://"))

    try:
        if not args.skip_products:
            load_product_files(data_dir, pg_conn, args.batch_size, args.dry_run)
        if not args.skip_pgx:
            load_pgx_files(data_dir, pg_conn, args.batch_size, args.dry_run)
    finally:
        if pg_conn:
            pg_conn.close()

    print("\nDone.")


if __name__ == "__main__":
    main()
