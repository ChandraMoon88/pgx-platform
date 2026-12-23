from __future__ import annotations

import argparse
import csv
import glob
import io
import json
import re
import sys
import time
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Optional

import pandas as pd
import psycopg2

sys.path.append(str(Path(__file__).resolve().parent.parent))
from app.config import get_settings
from app.services.conflict_handler_service import compute_row_hash
from scripts.promotion_safety import assert_promotion_target
from scripts.safety_guard import assert_destructive_allowed


DRUG_COL_MAP = {
    "original_id":         ["Product ID", "ID", "product_id"],
    "name":                ["Product Name", "product_name", "Name"],
    "brand":               ["Marketer", "Manufacturer", "manufacturers", "Brand"],
    "generic_name":        ["salt_composition", "Salt Composition", "Generic Name", "Composition"],
    "mrp":                 ["mrp", "MRP", "Price"],
    "primary_use":         ["primary_use", "use_of", "Uses", "benefits", "Key Benefits"],
    "side_effects":        ["common_side_effect", "Extra info", "Side Effects", "safety_advise"],
    "directions_for_use":  ["how_to_use", "Directions for Use", "How to Use", "Dosage"],
    "prescription_required": ["prescription_required", "Prescription Required", "Rx"],
    "image_url":           ["Image URL", "image_url", "ProductImage"],
    "alpha_section":       ["Alpha Section", "Section"],
    "category":            ["Category", "Therapeutic Category", "Sub-Category"],
}

OTC_COL_MAP = {
    "original_id":         ["ID", "Product ID"],
    "name":                ["name", "Product Name", "Name"],
    "brand":               ["manufacturers", "Manufacturer", "Brand", "Marketer"],
    "generic_name":        ["Key Ingredients", "Generic Name", "Composition"],
    "mrp":                 ["mrp", "MRP", "Price"],
    "primary_use":         ["Key Benefits", "Uses", "Benefits", "product_highlights"],
    "side_effects":        ["Safety Information", "Side Effects", "Extra Info"],
    "directions_for_use":  ["Directions for Use", "How to Use", "how_to_use"],
    "prescription_required": ["prescription_required", "Prescription Required"],
    "image_url":           ["Image URL"],
    "alpha_section":       ["Alpha Section"],
    "category":            ["Category", "Therapeutic Category", "breadcrumbs"],
}

IMG_ID_CANDIDATES = ["Product ID", "ID", "product_id"]
IMG_URL_CANDIDATES = ["Image URL", "image_url", "ProductImage", "URL", "Final URLs", "Final Image"]


def pick_col(df: pd.DataFrame, candidates: list[str]) -> Optional[str]:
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
    if not csv_path.exists():
        return {}
    try:
        df = None
        for enc in ("utf-8", "cp1252", "latin1"):
            try:
                df = pd.read_csv(str(csv_path), dtype=str, low_memory=False, encoding=enc)
                break
            except UnicodeDecodeError:
                continue
        if df is None:
            raise UnicodeDecodeError("utf-8", b"", 0, 1, f"Unable to decode {csv_path.name}")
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


def _col_letters_to_idx(letters: str) -> int:
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return idx - 1


def iter_xlsx_dicts(path: Path):
    """Stream rows from the first sheet of an .xlsx file as header->value dicts."""
    with zipfile.ZipFile(path, "r") as zf:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            with zf.open("xl/sharedStrings.xml") as sf:
                for _, elem in ET.iterparse(sf, events=("end",)):
                    if elem.tag.endswith("}si") or elem.tag == "si":
                        shared.append(
                            "".join(
                                t.text or ""
                                for t in elem.iter()
                                if t.tag.endswith("}t") or t.tag == "t"
                            )
                        )
                        elem.clear()
        sheet_names = sorted(
            n for n in zf.namelist()
            if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_names:
            return
        headers: Optional[list[str]] = None
        with zf.open(sheet_names[0]) as sh:
            cur_cells: dict[int, Any] = {}
            max_idx = -1
            for _, elem in ET.iterparse(sh, events=("end",)):
                if elem.tag.endswith("}c") or elem.tag == "c":
                    ref = elem.attrib.get("r", "")
                    letters = "".join(ch for ch in ref if ch.isalpha())
                    cidx = _col_letters_to_idx(letters) if letters else (max_idx + 1)
                    max_idx = max(max_idx, cidx)
                    t = elem.attrib.get("t")
                    v_el = next((ch for ch in elem if ch.tag.endswith("}v") or ch.tag == "v"), None)
                    is_el = next((ch for ch in elem if ch.tag.endswith("}is") or ch.tag == "is"), None)
                    val = None
                    if t == "s" and v_el is not None and v_el.text is not None:
                        sidx = int(v_el.text)
                        val = shared[sidx] if 0 <= sidx < len(shared) else None
                    elif t == "inlineStr" and is_el is not None:
                        val = "".join(
                            x.text or ""
                            for x in is_el.iter()
                            if x.tag.endswith("}t") or x.tag == "t"
                        )
                    elif v_el is not None:
                        val = v_el.text
                    cur_cells[cidx] = val
                elif elem.tag.endswith("}row") or elem.tag == "row":
                    if headers is None:
                        width = max(cur_cells.keys(), default=-1) + 1
                        headers = [str(cur_cells.get(i) or "").strip() for i in range(width)]
                    else:
                        if cur_cells:
                            row_dict = {
                                headers[i]: cur_cells[i]
                                for i in cur_cells
                                if 0 <= i < len(headers) and headers[i]
                            }
                            if any(v is not None and str(v).strip() for v in row_dict.values()):
                                yield row_dict
                    cur_cells = {}
                    max_idx = -1
                    elem.clear()


def _pick_header_from_names(columns: list[str], candidates: list[str]) -> Optional[str]:
    lower_map = {c.lower(): c for c in columns if c}
    for c in candidates:
        if c.lower() in lower_map:
            return lower_map[c.lower()]
    return None


def _derive_alpha_section(name: Optional[str]) -> Optional[str]:
    if not name:
        return None
    for ch in name.strip():
        if ch.isalpha():
            return ch.upper()
    return None


def sync_batch_by_original_id(
    pg_cur,
    columns: list[str],
    rows: list[tuple],
) -> tuple[int, int]:
    """Update existing products matched by original_id (preserving existing curated image/category/alpha) and insert new rows."""
    if not rows:
        return 0, 0
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerows(rows)
    buf.seek(0)
    col_list = ", ".join(columns)
    stage = "_tmp_sync_products"
    pg_cur.execute(
        f"CREATE TEMP TABLE IF NOT EXISTS {stage} (LIKE products INCLUDING DEFAULTS) ON COMMIT DROP"
    )
    pg_cur.execute(f"TRUNCATE TABLE {stage}")
    pg_cur.copy_expert(f"COPY {stage} ({col_list}) FROM STDIN WITH (FORMAT csv)", buf)

    pg_cur.execute(
        f"""
        UPDATE products AS p
        SET product_type = s.product_type,
            name = COALESCE(NULLIF(s.name, ''), p.name),
            brand = COALESCE(NULLIF(s.brand, ''), p.brand),
            generic_name = NULLIF(s.generic_name, ''),
            mrp = COALESCE(NULLIF(s.mrp, ''), p.mrp),
            mrp_value = COALESCE(s.mrp_value, p.mrp_value),
            primary_use = COALESCE(NULLIF(s.primary_use, ''), p.primary_use),
            side_effects = COALESCE(NULLIF(s.side_effects, ''), p.side_effects),
            directions_for_use = COALESCE(NULLIF(s.directions_for_use, ''), p.directions_for_use),
            prescription_required = COALESCE(NULLIF(s.prescription_required, ''), p.prescription_required),
            image_url = COALESCE(NULLIF(p.image_url, ''), NULLIF(s.image_url, '')),
            alpha_section = COALESCE(NULLIF(p.alpha_section, ''), NULLIF(s.alpha_section, '')),
            category = COALESCE(NULLIF(p.category, ''), NULLIF(s.category, '')),
            updated_at = NOW()
        FROM {stage} AS s
        WHERE p.original_id IS NOT NULL
          AND s.original_id IS NOT NULL
          AND p.original_id = s.original_id
        """
    )
    updated_count = pg_cur.rowcount or 0

    pg_cur.execute(
        f"""
        INSERT INTO products ({col_list})
        SELECT {", ".join("s." + c for c in columns)}
        FROM {stage} AS s
        WHERE s.original_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM products AS p WHERE p.original_id = s.original_id
          )
        ON CONFLICT (row_hash) DO NOTHING
        """
    )
    inserted_count = pg_cur.rowcount or 0
    return updated_count, inserted_count


def sync_product_excel_sources(
    data_dir: Path,
    pg_conn,
    *,
    batch_size: int = 25_000,
    dry_run: bool = False,
) -> dict[str, int]:
    """Stream Drugs Mar 25 Part 1/2 + OTC Mar 25 Excel workbooks into PostgreSQL products safely."""
    search_dirs = [data_dir, data_dir / "raw"]
    drug_files: list[str] = []
    otc_files: list[str] = []
    for d in search_dirs:
        if not d.exists():
            continue
        drug_files.extend(glob.glob(str(d / "Drugs Mar 25*.xlsx")))
        otc_files.extend(glob.glob(str(d / "OTC Mar 25*.xlsx")))
    drug_files = sorted(set(drug_files))
    otc_files = sorted(set(otc_files))

    pg_cols = [
        "product_type", "original_id", "name", "brand", "generic_name",
        "mrp", "mrp_value", "primary_use", "side_effects", "directions_for_use",
        "prescription_required", "image_url", "alpha_section", "category", "row_hash",
    ]

    total_read = 0
    total_updated = 0
    total_inserted = 0
    start = time.time()

    for product_type, files, col_map in [
        ("DRUG", drug_files, DRUG_COL_MAP),
        ("OTC", otc_files, OTC_COL_MAP),
    ]:
        for fpath in files:
            print(f"  [sync:{product_type}] Streaming {Path(fpath).name}...", flush=True)
            colmap: Optional[dict[str, Optional[str]]] = None
            batch: list[tuple] = []
            for raw_row in iter_xlsx_dicts(Path(fpath)):
                if colmap is None:
                    hdrs = list(raw_row.keys())
                    colmap = {k: _pick_header_from_names(hdrs, cands) for k, cands in col_map.items()}
                def g(field: str) -> Optional[str]:
                    c = colmap.get(field) if colmap else None
                    return safe_str(raw_row.get(c)) if c else None

                oid = g("original_id")
                name = g("name")
                if not oid or not name:
                    continue
                total_read += 1

                mrp = g("mrp")
                if product_type == "DRUG":
                    prim_use = g("primary_use") or safe_str(raw_row.get("use_of")) or safe_str(raw_row.get("benefits"))
                    side_eff = g("side_effects") or safe_str(raw_row.get("safety_advise"))
                    rx_req = g("prescription_required")
                    cat = g("category")
                    if not cat:
                        fb = safe_str(raw_row.get("Fact_Box")) or ""
                        if "Therapeutic Class ::" in fb:
                            cat = fb.split("Therapeutic Class ::", 1)[1].split("|", 1)[0].strip() or None
                else:
                    prim_use = g("primary_use") or safe_str(raw_row.get("product_highlights"))
                    side_eff = g("side_effects")
                    rx_req = g("prescription_required") or "No"
                    cat = g("category")
                    if cat and ">" in cat:
                        parts = [p.strip() for p in cat.split(">") if p.strip()]
                        cat = parts[1] if len(parts) > 1 and parts[0].lower() == "home" else parts[0]

                row_dict = {
                    "product_type": product_type,
                    "original_id": oid,
                    "name": name,
                    "brand": g("brand"),
                    "generic_name": g("generic_name"),
                    "mrp": mrp,
                    "primary_use": prim_use,
                    "side_effects": side_eff,
                    "directions_for_use": g("directions_for_use"),
                    "prescription_required": rx_req,
                    "image_url": clean_image_url(g("image_url")),
                    "alpha_section": g("alpha_section") or _derive_alpha_section(name),
                    "category": cat,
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
                            upd, ins = sync_batch_by_original_id(pg_cur, pg_cols, batch)
                        pg_conn.commit()
                        total_updated += upd
                        total_inserted += ins
                    print(f"    [{product_type}] read={total_read:,} updated={total_updated:,} inserted={total_inserted:,} ({time.time() - start:.1f}s)", flush=True)
                    batch = []

            if batch:
                if not dry_run:
                    with pg_conn.cursor() as pg_cur:
                        upd, ins = sync_batch_by_original_id(pg_cur, pg_cols, batch)
                    pg_conn.commit()
                    total_updated += upd
                    total_inserted += ins
                print(f"    [{product_type}] {Path(fpath).name} done: read={total_read:,} updated={total_updated:,} inserted={total_inserted:,} ({time.time() - start:.1f}s)", flush=True)

    return {"read": total_read, "updated": total_updated, "inserted": total_inserted}


def copy_batch(pg_cur, table: str, columns: list[str], rows: list[tuple], *, upsert_on_row_hash: bool = True) -> None:
    if not rows:
        return
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerows(rows)
    buf.seek(0)
    col_list = ", ".join(columns)
    if upsert_on_row_hash:
        stage = f"_tmp_stage_{table}"
        pg_cur.execute(f"CREATE TEMP TABLE IF NOT EXISTS {stage} (LIKE {table} INCLUDING DEFAULTS) ON COMMIT DROP")
        pg_cur.execute(f"TRUNCATE TABLE {stage}")
        pg_cur.copy_expert(f"COPY {stage} ({col_list}) FROM STDIN WITH (FORMAT csv)", buf)
        pg_cur.execute(
            f"INSERT INTO {table} ({col_list}) SELECT {col_list} FROM {stage} ON CONFLICT (row_hash) DO NOTHING"
        )
    else:
        pg_cur.copy_expert(f"COPY {table} ({col_list}) FROM STDIN WITH (FORMAT csv)", buf)



def load_product_files(
    data_dir: Path,
    pg_conn,
    batch_size: int = 50_000,
    dry_run: bool = False,
    confirm_destroy: bool = False,
) -> int:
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

    if not dry_run and confirm_destroy:
        assert_destructive_allowed(confirm_destroy, "load_raw_sources:products")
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
    confirm_destroy: bool = False,
) -> int:
    pgx_files = sorted(
        f for f in (
            glob.glob(str(data_dir / "*annotation*.csv"))
            + glob.glob(str(data_dir / "*Automated*Annotation*.csv"))
            + glob.glob(str(data_dir / "*pgx*.csv"))
        )
        if "pgx_master_table" not in Path(f).name.lower()
    )
    if not pgx_files:
        print("[pgx_annotations] No annotation CSVs found -- skipping.")
        return 0

    print(f"[pgx_annotations] Files: {[Path(f).name for f in pgx_files]}")

    if not dry_run and confirm_destroy:
        assert_destructive_allowed(confirm_destroy, "load_raw_sources:pgx_annotations")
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



def remove_non_excel_dummy_products(pg_conn, confirm_destroy: bool = False) -> int:
    assert_destructive_allowed(confirm_destroy, "load_raw_sources:clean-non-excel")
    with pg_conn.cursor() as cur:
        cur.execute(
            """
            DELETE FROM products
            WHERE original_id IS NULL
               OR (product_type = 'DRUG' AND original_id NOT LIKE 'DRS%')
               OR (product_type = 'OTC' AND (original_id NOT LIKE 'DR%' OR original_id LIKE 'DRS%'))
            """
        )
        deleted = cur.rowcount or 0
    pg_conn.commit()
    print(f"[products] Removed {deleted:,} non-Excel test/manual rows.", flush=True)
    return deleted


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=None,
                        help="Path to raw data directory. Defaults to workspace root.")
    parser.add_argument("--skip-products", action="store_true")
    parser.add_argument("--skip-pgx", action="store_true")
    parser.add_argument("--sync-excel", action="store_true",
                        help="Stream Drugs Mar 25 Part 1/2 & OTC Mar 25 XLSX files to enrich/upsert products without touching pgx_master_table.csv.")
    parser.add_argument("--clean-non-excel", action="store_true",
                        help="Delete non-Excel dummy/test rows from products (requires --confirm-destroy).")
    parser.add_argument("--batch-size", type=int, default=25_000)
    parser.add_argument("--dry-run", action="store_true",
                        help="Parse files and report counts but write nothing to the DB.")
    parser.add_argument("--confirm-destroy", action="store_true",
                        help="Truncate/clean products/pgx_annotations before loading (blocked outside local/test/development).")
    args = parser.parse_args()

    if args.confirm_destroy and not args.dry_run:
        assert_destructive_allowed(args.confirm_destroy, "load_raw_sources")

    settings = get_settings()
    default_root = Path(__file__).resolve().parents[2]
    data_dir = args.data_dir or Path(getattr(settings, "DATA_DIR", default_root))

    if not data_dir.exists():
        print(f"Data directory not found: {data_dir}")
        sys.exit(1)

    if args.dry_run:
        print("DRY RUN -- no data will be written to the database.\n")
        pg_conn = None
    else:
        dsn = settings.DATABASE_URL_SYNC.replace("postgresql+psycopg2://", "postgresql://")
        assert_promotion_target(dsn, apply=True)
        pg_conn = psycopg2.connect(dsn)

    try:
        if args.clean_non_excel and not args.dry_run:
            remove_non_excel_dummy_products(pg_conn, confirm_destroy=args.confirm_destroy)
        if not args.skip_products:
            if args.sync_excel:
                sync_product_excel_sources(data_dir, pg_conn, batch_size=args.batch_size, dry_run=args.dry_run)
            else:
                load_product_files(data_dir, pg_conn, args.batch_size, args.dry_run, args.confirm_destroy)
        if not args.skip_pgx:
            load_pgx_files(data_dir, pg_conn, args.batch_size, args.dry_run, args.confirm_destroy)
    finally:
        if pg_conn:
            pg_conn.close()

    print("\nDone.")


if __name__ == "__main__":
    main()
