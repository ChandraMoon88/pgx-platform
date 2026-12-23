"""Load the ``newdata/`` uploads into PostgreSQL, each into its respective tables.

Mapping (verified against ``app/models.py`` and the services that read the DB):

===========================  ====================================  ============================
Source file                  Target                              Loaded how
===========================  ====================================  ============================
genes.zip (genes.tsv)        public.clinpgx_genes (new)          raw PharmGKB/ClinPGx reference
variants.zip (variants.tsv)  public.clinpgx_variants (new)       raw reference (rsid catalogue)
phenotypes.zip               public.clinpgx_phenotypes (new)     raw reference vocabulary
occurrences.zip              public.clinpgx_occurrences (new)    raw literature-occurrence index
Allelelist.txt (IMGT/HLA)    public.imgt_hla_alleles (new)       raw HLA allele-name reference
allele_gene.txt.gz           public.clinvar_allele_gene (new)    ClinVar, PGx genes only*
variation_allele.txt.gz      public.clinvar_variation_allele     ClinVar, same allele filter*
cpic_db_dump-v1.62.0.sql    schema ``cpic`` (25 tables)         verbatim pg_dump restore
                             public.cpic_genes_drugs             derived from cpic.pair
                             public.cpic_guidelines              derived from cpic.guideline
genes.tsv + cpic.pair        public.master_genes                 fill-only enrichment, CPIC genes
(newdata files)              public.dataset_manifest             one row per dataset
===========================  ====================================  ============================

\\* ClinVar files carry no rsID/position/function, so they cannot populate
``master_variants``/``master_alleles``; only the rows belonging to PGx genes
(34 CPIC genes + genes already in ``master_genes``) are loaded by default
(~29k + ~30k rows instead of 7.45M + 4.72M). Pass ``--full-clinvar`` for all.

Deliberately NOT touched here: ``master_variants``, ``master_alleles``,
``allele_variant_map``, ``assay_panel_variants``, ``gene_phenotype_map``,
``phenotype_aliases``, ``knowledge_release_genes`` (active release) and
``master_pgx_rules``. Those are the versioned canonical catalog read by
``pgx_allele_caller``/``pgx_coverage_service``/``pgx_report_engine``; changing
them is the draft-release promotion workflow
(``scripts/promote_panel_and_phenotypes.py`` + ``scripts/ingest_cpic_draft_rules.py``
against a scratch/draft release), not a raw ETL load. The ``cpic`` schema and
the ``clinpgx_*`` reference tables loaded here are the input to that promotion.

Truncation is limited to tables owned by this loader (the new ``clinpgx_*`` /
``imgt_*`` / ``clinvar_*`` tables, the ``cpic`` schema, and the two derived
``public.cpic_*`` lookup tables) and requires ``--confirm-destroy`` in a
local/development environment (``scripts.safety_guard``).
"""

from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import os
import re
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path
from typing import Any, Iterable, Optional
from urllib.parse import urlparse

import psycopg2

sys.path.append(str(Path(__file__).resolve().parent.parent))
from app.config import get_settings  # noqa: E402
from scripts.safety_guard import assert_destructive_allowed  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]

# 34 genes flagged "Has CPIC Dosing Guideline = Yes" in genes.tsv.
CPIC_GENES = {
    "ABCG2", "ADRA2C", "ADRB1", "ADRB2", "CACNA1S", "CFTR", "COMT", "CYP2B6",
    "CYP2C8", "CYP2C9", "CYP2C19", "CYP2D6", "CYP3A4", "CYP3A5", "CYP4F2",
    "DPYD", "G6PD", "GRK4", "GRK5", "HLA-A", "HLA-B", "HMGCR", "HTR2A",
    "IFNL3", "MT-RNR1", "NAT2", "NUDT15", "OPRM1", "RYR1", "SLC6A4",
    "SLCO1B1", "TPMT", "UGT1A1", "VKORC1",
}

DDL = [
    """
    CREATE TABLE IF NOT EXISTS clinpgx_genes (
        pharmgkb_id TEXT PRIMARY KEY,
        ncbi_gene_id TEXT, hgnc_id TEXT, ensembl_id TEXT,
        name TEXT, symbol TEXT, alternate_names TEXT, alternate_symbols TEXT,
        is_vip TEXT, has_variant_annotation TEXT, cross_references TEXT,
        has_cpic_dosing_guideline TEXT, chromosome TEXT,
        chrom_start_grch37 BIGINT, chrom_stop_grch37 BIGINT,
        chrom_start_grch38 BIGINT, chrom_stop_grch38 BIGINT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """
    CREATE TABLE IF NOT EXISTS clinpgx_variants (
        variant_id TEXT PRIMARY KEY,
        variant_name TEXT, gene_ids TEXT, gene_symbols TEXT, location TEXT,
        variant_annotation_count INTEGER, clinical_annotation_count INTEGER,
        level12_clinical_annotation_count INTEGER, guideline_annotation_count INTEGER,
        label_annotation_count INTEGER, synonyms TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """
    CREATE TABLE IF NOT EXISTS clinpgx_phenotypes (
        pharmgkb_id TEXT PRIMARY KEY,
        name TEXT, alternate_names TEXT, cross_references TEXT, external_vocabulary TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """
    CREATE TABLE IF NOT EXISTS clinpgx_occurrences (
        source_type TEXT, source_id TEXT, source_name TEXT,
        object_type TEXT, object_id TEXT, object_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """
    CREATE TABLE IF NOT EXISTS imgt_hla_alleles (
        allele_id TEXT PRIMARY KEY,
        allele TEXT, gene_prefix TEXT, gene_symbol TEXT, allele_remainder TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """
    CREATE TABLE IF NOT EXISTS clinvar_allele_gene (
        allele_id BIGINT, gene_id TEXT, symbol TEXT, gene_name TEXT,
        genes_per_allele_id INTEGER, category TEXT, source TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """
    CREATE TABLE IF NOT EXISTS clinvar_variation_allele (
        variation_id BIGINT, variation_type TEXT, allele_id BIGINT, interpreted TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
]

INDEX_DDL = [
    "CREATE INDEX IF NOT EXISTS idx_clinpgx_genes_symbol ON clinpgx_genes (symbol)",
    "CREATE INDEX IF NOT EXISTS idx_clinpgx_genes_cpic ON clinpgx_genes (has_cpic_dosing_guideline)",
    "CREATE INDEX IF NOT EXISTS idx_clinpgx_variants_name ON clinpgx_variants (variant_name)",
    "CREATE INDEX IF NOT EXISTS idx_clinpgx_variants_genes ON clinpgx_variants (gene_symbols)",
    "CREATE INDEX IF NOT EXISTS idx_clinpgx_phenotypes_name ON clinpgx_phenotypes (name)",
    "CREATE INDEX IF NOT EXISTS idx_clinpgx_occ_object ON clinpgx_occurrences (object_type, object_id)",
    "CREATE INDEX IF NOT EXISTS idx_clinpgx_occ_source ON clinpgx_occurrences (source_id)",
    "CREATE INDEX IF NOT EXISTS idx_imgt_hla_gene ON imgt_hla_alleles (gene_symbol, allele)",
    "CREATE INDEX IF NOT EXISTS idx_clinvar_ag_symbol ON clinvar_allele_gene (symbol)",
    "CREATE INDEX IF NOT EXISTS idx_clinvar_ag_allele ON clinvar_allele_gene (allele_id)",
    "CREATE INDEX IF NOT EXISTS idx_clinvar_va_allele ON clinvar_variation_allele (allele_id)",
    "CREATE INDEX IF NOT EXISTS idx_clinvar_va_variation ON clinvar_variation_allele (variation_id)",
]

NEW_TABLES = ["clinpgx_genes", "clinpgx_variants", "clinpgx_phenotypes",
              "clinpgx_occurrences", "imgt_hla_alleles",
              "clinvar_allele_gene", "clinvar_variation_allele"]


def s(val: Any) -> Optional[str]:
    if val is None:
        return None
    v = str(val).strip()
    return v or None


def to_int(val: Any) -> Optional[int]:
    v = s(val)
    if v is None:
        return None
    try:
        return int(float(v))
    except ValueError:
        return None


def copy_rows(cur, table: str, cols: list[str], rows: list[tuple]) -> int:
    if not rows:
        return 0
    buf = io.StringIO()
    csv.writer(buf).writerows(rows)
    buf.seek(0)
    cur.copy_expert(
        f"COPY {table} ({', '.join(cols)}) FROM STDIN WITH (FORMAT csv, NULL '')", buf
    )
    return len(rows)


def stream_zip_tsv(zip_name: str, member: str, data_dir: Path, conn, table: str,
                   cols: list[str], mapper, batch_size: int, dry_run: bool) -> int:
    zpath = data_dir / zip_name
    if not zpath.exists():
        print(f"[{table}] Missing {zip_name} -- skipping.")
        return 0
    t0, total, batch = time.time(), 0, []
    with zipfile.ZipFile(zpath) as zf, zf.open(member) as fh:
        reader = csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8", newline=""), delimiter="\t")
        for raw in reader:
            batch.append(mapper(raw))
            if len(batch) >= batch_size:
                if not dry_run:
                    with conn.cursor() as cur:
                        total += copy_rows(cur, table, cols, batch)
                    conn.commit()
                else:
                    total += len(batch)
                batch = []
    if batch:
        if not dry_run:
            with conn.cursor() as cur:
                total += copy_rows(cur, table, cols, batch)
            conn.commit()
        else:
            total += len(batch)
    print(f"[{table}] {total:,} rows from {zip_name}:{member} ({time.time() - t0:.1f}s)", flush=True)
    return total


def load_clinpgx_zips(data_dir: Path, conn, batch_size: int, dry_run: bool) -> dict[str, int]:
    out: dict[str, int] = {}
    out["clinpgx_genes"] = stream_zip_tsv(
        "genes.zip", "genes.tsv", data_dir, conn, "clinpgx_genes",
        ["pharmgkb_id", "ncbi_gene_id", "hgnc_id", "ensembl_id", "name", "symbol",
         "alternate_names", "alternate_symbols", "is_vip", "has_variant_annotation",
         "cross_references", "has_cpic_dosing_guideline", "chromosome",
         "chrom_start_grch37", "chrom_stop_grch37", "chrom_start_grch38", "chrom_stop_grch38"],
        lambda r: (s(r.get("PharmGKB Accession Id")), s(r.get("NCBI Gene ID")), s(r.get("HGNC ID")),
                   s(r.get("Ensembl Id")), s(r.get("Name")), s(r.get("Symbol")),
                   s(r.get("Alternate Names")), s(r.get("Alternate Symbols")), s(r.get("Is VIP")),
                   s(r.get("Has Variant Annotation")), s(r.get("Cross-references")),
                   s(r.get("Has CPIC Dosing Guideline")), s(r.get("Chromosome")),
                   to_int(r.get("Chromosomal Start - GRCh37")), to_int(r.get("Chromosomal Stop - GRCh37")),
                   to_int(r.get("Chromosomal Start - GRCh38")), to_int(r.get("Chromosomal Stop - GRCh38"))),
        batch_size, dry_run)
    out["clinpgx_variants"] = stream_zip_tsv(
        "variants.zip", "variants.tsv", data_dir, conn, "clinpgx_variants",
        ["variant_id", "variant_name", "gene_ids", "gene_symbols", "location",
         "variant_annotation_count", "clinical_annotation_count",
         "level12_clinical_annotation_count", "guideline_annotation_count",
         "label_annotation_count", "synonyms"],
        lambda r: (s(r.get("Variant ID")), s(r.get("Variant Name")), s(r.get("Gene IDs")),
                   s(r.get("Gene Symbols")), s(r.get("Location")),
                   to_int(r.get("Variant Annotation count")), to_int(r.get("Clinical Annotation count")),
                   to_int(r.get("Level 1/2 Clinical Annotation count")),
                   to_int(r.get("Guideline Annotation count")), to_int(r.get("Label Annotation count")),
                   s(r.get("Synonyms"))),
        batch_size, dry_run)
    out["clinpgx_phenotypes"] = stream_zip_tsv(
        "phenotypes.zip", "phenotypes.tsv", data_dir, conn, "clinpgx_phenotypes",
        ["pharmgkb_id", "name", "alternate_names", "cross_references", "external_vocabulary"],
        lambda r: (s(r.get("PharmGKB Accession Id")), s(r.get("Name")), s(r.get("Alternate Names")),
                   s(r.get("Cross-references")), s(r.get("External Vocabulary"))),
        batch_size, dry_run)
    out["clinpgx_occurrences"] = stream_zip_tsv(
        "occurrences.zip", "occurrences.tsv", data_dir, conn, "clinpgx_occurrences",
        ["source_type", "source_id", "source_name", "object_type", "object_id", "object_name"],
        lambda r: (s(r.get("Source Type")), s(r.get("Source ID")), s(r.get("Source Name")),
                   s(r.get("Object Type")), s(r.get("Object ID")), s(r.get("Object Name"))),
        batch_size, dry_run)
    return out


HLA_GENE_MAP = {"A": "HLA-A", "B": "HLA-B", "C": "HLA-C", "E": "HLA-E", "F": "HLA-F",
                "G": "HLA-G", "DMA": "HLA-DMA", "DMB": "HLA-DMB", "DOA": "HLA-DOA",
                "DOB": "HLA-DOB", "DPA1": "HLA-DPA1", "DPB1": "HLA-DPB1",
                "DQA1": "HLA-DQA1", "DQB1": "HLA-DQB1", "DRA": "HLA-DRA",
                "DRB1": "HLA-DRB1", "DRB3": "HLA-DRB3", "DRB4": "HLA-DRB4", "DRB5": "HLA-DRB5"}


def load_imgt(data_dir: Path, conn, batch_size: int, dry_run: bool) -> int:
    path = data_dir / "Allelelist.txt"
    if not path.exists():
        print("[imgt_hla_alleles] Missing Allelelist.txt -- skipping.")
        return 0
    cols = ["allele_id", "allele", "gene_prefix", "gene_symbol", "allele_remainder"]
    t0, total, batch = time.time(), 0, []

    def flush(b: list[tuple]) -> int:
        if dry_run:
            return len(b)
        with conn.cursor() as cur:
            n = copy_rows(cur, "imgt_hla_alleles", cols, b)
        conn.commit()
        return n

    with path.open(encoding="utf-8", errors="replace") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or line.startswith("AlleleID,"):
                continue
            allele_id, _, allele = line.partition(",")
            prefix, _, remainder = allele.partition("*")
            gene = HLA_GENE_MAP.get(prefix.upper(), f"HLA-{prefix}" if prefix else None)
            batch.append((s(allele_id), s(allele), s(prefix), gene, s(remainder) or None))
            if len(batch) >= batch_size:
                total += flush(batch)
                batch = []
    if batch:
        total += flush(batch)
    print(f"[imgt_hla_alleles] {total:,} rows ({time.time() - t0:.1f}s)", flush=True)
    return total


def load_clinvar(data_dir: Path, conn, batch_size: int, dry_run: bool, full: bool,
                 pgx_genes: set[str]) -> dict[str, int]:
    out: dict[str, int] = {}
    ag_path, va_path = data_dir / "allele_gene.txt.gz", data_dir / "variation_allele.txt.gz"
    if not ag_path.exists() or not va_path.exists():
        print("[clinvar] Missing ClinVar gz files -- skipping.")
        return out
    keep_alleles: set[str] = set()
    cols = ["allele_id", "gene_id", "symbol", "gene_name", "genes_per_allele_id", "category", "source"]
    t0, total, batch = time.time(), 0, []
    with gzip.open(ag_path, "rt", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            if line.startswith("#"):
                continue
            p = line.rstrip("\n").split("\t")
            if len(p) < 7 or (not full and p[2] not in pgx_genes):
                continue
            keep_alleles.add(p[0])
            batch.append((to_int(p[0]), s(p[1]), s(p[2]), s(p[3]), to_int(p[4]), s(p[5]), s(p[6])))
            if len(batch) >= batch_size:
                if not dry_run:
                    with conn.cursor() as cur:
                        total += copy_rows(cur, "clinvar_allele_gene", cols, batch)
                    conn.commit()
                else:
                    total += len(batch)
                batch = []
    if batch and not dry_run:
        with conn.cursor() as cur:
            total += copy_rows(cur, "clinvar_allele_gene", cols, batch)
        conn.commit()
    elif batch:
        total += len(batch)
    out["clinvar_allele_gene"] = total
    print(f"[clinvar_allele_gene] {total:,} rows ({'full' if full else 'PGx genes only'}), "
          f"{len(keep_alleles):,} alleles ({time.time() - t0:.1f}s)", flush=True)

    cols = ["variation_id", "variation_type", "allele_id", "interpreted"]
    t0, total, batch = time.time(), 0, []
    with gzip.open(va_path, "rt", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            if line.startswith("#"):
                continue
            p = line.rstrip("\n").split("\t")
            if len(p) < 4 or p[2] not in keep_alleles:
                continue
            batch.append((to_int(p[0]), s(p[1]), to_int(p[2]), s(p[3])))
            if len(batch) >= batch_size:
                if not dry_run:
                    with conn.cursor() as cur:
                        total += copy_rows(cur, "clinvar_variation_allele", cols, batch)
                    conn.commit()
                else:
                    total += len(batch)
                batch = []
    if batch and not dry_run:
        with conn.cursor() as cur:
            total += copy_rows(cur, "clinvar_variation_allele", cols, batch)
        conn.commit()
    elif batch:
        total += len(batch)
    out["clinvar_variation_allele"] = total
    print(f"[clinvar_variation_allele] {total:,} rows ({time.time() - t0:.1f}s)", flush=True)
    return out


def restore_cpic_dump(data_dir: Path, dsn: str) -> None:
    dump = data_dir / "cpic_db_dump-v1.62.0.sql"
    psql = shutil.which("psql")
    if not dump.exists() or not psql:
        raise RuntimeError(f"Cannot restore CPIC dump: psql={psql!r} dump_exists={dump.exists()}")
    u = urlparse(dsn.replace("postgresql+psycopg2://", "postgresql://"))
    env = {**os.environ, "PGPASSWORD": u.password or ""}
    print(f"[cpic schema] Restoring {dump.name} into {u.hostname}/{u.path.lstrip('/')} ...", flush=True)
    t0 = time.time()
    cmd = [psql, "-h", u.hostname or "localhost", "-p", str(u.port or 5432),
           "-U", u.username or "postgres", "-d", (u.path or "/postgres").lstrip("/"),
           "-v", "ON_ERROR_STOP=1", "-q", "-f", str(dump)]
    proc = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"psql restore failed:\n{proc.stdout[-3000:]}\n{proc.stderr[-3000:]}")
    print(f"[cpic schema] Restored in {time.time() - t0:.1f}s", flush=True)


def derive_public_cpic_tables(conn) -> dict[str, int]:
    """Refresh the two public lookup tables the routers query, from cpic.* v1.62.0."""
    with conn.cursor() as cur:
        cur.execute("SELECT to_regclass('cpic.pair')")
        if cur.fetchone()[0] is None:
            print("[cpic_genes_drugs] cpic schema not present -- skipping derive.")
            return {}
        cur.execute("""
            SELECT count(*) FROM (
                SELECT DISTINCT p.pairid FROM cpic.pair p
                WHERE COALESCE(p.removed, FALSE) = FALSE
            ) t""")
        pair_count = cur.fetchone()[0]
        cur.execute("DELETE FROM cpic_genes_drugs")
        cur.execute("""
            INSERT INTO cpic_genes_drugs
                (drug, gene, guideline, cpic_level, clinpgx_level_of_evidence,
                 pgx_on_fda_label, cpic_publications_pmid)
            SELECT LOWER(d.name), p.genesymbol, g.url, p.cpiclevel, p.clinpgxlevel,
                   p.pgxtesting, array_to_string(p.citations::text[], ', ')
            FROM cpic.pair p
            JOIN cpic.drug d ON d.drugid = p.drugid
            LEFT JOIN cpic.guideline g ON g.id = p.guidelineid
            WHERE COALESCE(p.removed, FALSE) = FALSE
            ORDER BY p.genesymbol, d.name""")
        genes_drugs = cur.rowcount or 0
        cur.execute("DELETE FROM cpic_guidelines")
        cur.execute("""
            INSERT INTO cpic_guidelines (guideline, drugs, genes)
            SELECT g.name,
                   COALESCE((SELECT string_agg(DISTINCT LOWER(d.name), ', ')
                             FROM cpic.pair p JOIN cpic.drug d ON d.drugid = p.drugid
                             WHERE p.guidelineid = g.id), ''),
                   array_to_string(g.genes::text[], ', ')
            FROM cpic.guideline g ORDER BY g.name""")
        guidelines = cur.rowcount or 0
    conn.commit()
    print(f"[cpic_genes_drugs] {genes_drugs:,} rows (from {pair_count:,} non-removed cpic.pair); "
          f"[cpic_guidelines] {guidelines:,} rows", flush=True)
    return {"cpic_genes_drugs": genes_drugs, "cpic_guidelines": guidelines}


def enrich_master_genes(conn) -> dict[str, int]:
    """Fill-only enrichment of the shared gene identity table. No release rows touched."""
    with conn.cursor() as cur:
        cur.execute("""
            UPDATE master_genes m SET
                full_name = COALESCE(m.full_name, g.name),
                chromosome = COALESCE(m.chromosome, g.chromosome)
            FROM clinpgx_genes g
            WHERE UPPER(g.symbol) = UPPER(m.symbol)
              AND g.has_cpic_dosing_guideline = 'Yes'""")
        filled = cur.rowcount or 0
        # Best CPIC level per gene from the restored dump (A < B < C < D < Retired).
        cur.execute("SELECT to_regclass('cpic.pair')")
        has_cpic_pair = cur.fetchone()[0] is not None
        lvl_join = """
            LEFT JOIN LATERAL (
                SELECT cpiclevel AS cpic_system_level FROM cpic.pair p
                WHERE UPPER(p.genesymbol) = UPPER(g.symbol)
                ORDER BY CASE p.cpiclevel WHEN 'A' THEN 0 WHEN 'B' THEN 1
                             WHEN 'C' THEN 2 WHEN 'D' THEN 3 ELSE 4 END
                LIMIT 1) lvl ON TRUE""" if has_cpic_pair else "LEFT JOIN (SELECT NULL::text AS genesymbol, NULL::text AS cpic_system_level WHERE FALSE) lvl ON TRUE"
        cur.execute(f"""
            INSERT INTO master_genes (symbol, full_name, chromosome, cpic_level)
            SELECT g.symbol, g.name, g.chromosome,
                   CASE WHEN lvl.cpic_system_level IS NULL THEN NULL
                        WHEN lvl.cpic_system_level = 'Retired' THEN 'Retired'
                        ELSE 'Level ' || lvl.cpic_system_level END
            FROM clinpgx_genes g
            {lvl_join}
            WHERE g.has_cpic_dosing_guideline = 'Yes'
              AND NOT EXISTS (SELECT 1 FROM master_genes m WHERE UPPER(m.symbol) = UPPER(g.symbol))
            ON CONFLICT (symbol) DO NOTHING""")
        inserted = cur.rowcount or 0
    conn.commit()
    print(f"[master_genes] rows filled={filled:,}, CPIC genes inserted={inserted:,}", flush=True)
    return {"master_genes_filled": filled, "master_genes_inserted": inserted}


def update_manifest(conn, summary: dict[str, Any]) -> None:
    entries = [
        ("ClinPGx Genes (PharmGKB genes.tsv, 2026-12-05)", "newdata/genes.zip",
         summary.get("clinpgx_genes", 0),
         "ClinPGx/PharmGKB gene catalogue (CC BY-SA 4.0): symbols, HGNC/NCBI/Ensembl IDs, GRCh37/38 spans, CPIC-dosing flag. Raw reference in public.clinpgx_genes."),
        ("ClinPGx Variants (PharmGKB variants.tsv, 2026-12-05)", "newdata/variants.zip",
         summary.get("clinpgx_variants", 0),
         "ClinPGx variant catalogue (CC BY-SA 4.0): rsID names, gene symbols, GRCh38 locations, annotation counts. Raw reference in public.clinpgx_variants."),
        ("ClinPGx Phenotypes (PharmGKB phenotypes.tsv, 2026-12-05)", "newdata/phenotypes.zip",
         summary.get("clinpgx_phenotypes", 0),
         "ClinPGx phenotype vocabulary (CC BY-SA 4.0) with external vocabularies. Raw reference in public.clinpgx_phenotypes."),
        ("ClinPGx Occurrences (PharmGKB occurrences.tsv, 2026-12-05)", "newdata/occurrences.zip",
         summary.get("clinpgx_occurrences", 0),
         "ClinPGx literature/database occurrence index (CC BY-SA 4.0). Raw reference in public.clinpgx_occurrences."),
        ("IMGT/HLA Allele List 3.66.0", "newdata/Allelelist.txt",
         summary.get("imgt_hla_alleles", 0),
         "IPD-IMGT/HLA allele names (HLA00001 -> A*01:01:01:01). Raw reference in public.imgt_hla_alleles; not loaded into master_alleles."),
        ("ClinVar Allele-Gene (PGx genes)", "newdata/allele_gene.txt.gz",
         summary.get("clinvar_allele_gene", 0),
         "NCBI ClinVar AlleleID -> Gene mapping, filtered to PGx genes (use --full-clinvar for all 7.45M rows). Raw reference in public.clinvar_allele_gene."),
        ("ClinVar Variation-Allele (PGx genes)", "newdata/variation_allele.txt.gz",
         summary.get("clinvar_variation_allele", 0),
         "NCBI ClinVar VariationID -> AlleleID mapping, filtered to the PGx allele set above. Raw reference in public.clinvar_variation_allele."),
        ("CPIC Database Dump v1.62.0", "newdata/cpic_db_dump-v1.62.0.sql",
         summary.get("cpic_recommendations", 0),
         "Verbatim CPIC v1.62.0 pg_dump restored into schema cpic (drug/guideline/recommendation/pair/allele/gene/...). cpic_recommendations = cpic.recommendation rows; public.cpic_genes_drugs/cpic_guidelines derived from it."),
    ]
    with conn.cursor() as cur:
        for name, src, cnt, desc in entries:
            cur.execute("""
                INSERT INTO dataset_manifest (dataset_name, source_file, source_format, row_count, description)
                VALUES (%s, %s, 'PostgreSQL / Unified', %s, %s)
                ON CONFLICT (dataset_name) DO UPDATE SET
                    source_file = EXCLUDED.source_file, row_count = EXCLUDED.row_count,
                    description = EXCLUDED.description, loaded_at = NOW()""",
                        (name, src, int(cnt or 0), desc))
    conn.commit()


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-dir", type=Path, default=REPO_ROOT / "newdata")
    p.add_argument("--db-url", default=None, help="Defaults to DATABASE_URL_SYNC from .env")
    p.add_argument("--batch-size", type=int, default=10_000)
    p.add_argument("--dry-run", action="store_true", help="Parse all files, write nothing.")
    p.add_argument("--confirm-destroy", action="store_true",
                   help="Required to truncate loader-owned tables / drop+restore cpic schema / refresh derived cpic_* tables.")
    p.add_argument("--skip-cpic-dump", action="store_true")
    p.add_argument("--skip-clinvar", action="store_true")
    p.add_argument("--full-clinvar", action="store_true", help="Load all 7.45M/4.72M ClinVar rows (default: PGx genes only).")
    args = p.parse_args()

    if not args.dry_run and not args.confirm_destroy:
        p.error("Refusing to write without --confirm-destroy (truncates only loader-owned/newdata tables). "
                "Use --dry-run to preview counts.")
    if not args.dry_run:
        assert_destructive_allowed(True, "load_newdata")

    settings = get_settings()
    dsn = (args.db_url or settings.DATABASE_URL_SYNC).replace("postgresql+psycopg2://", "postgresql://")
    conn = None if args.dry_run else psycopg2.connect(dsn)

    # PGx gene filter for ClinVar: CPIC 34 ∪ genes already in master_genes.
    pgx_genes = set(CPIC_GENES)
    if conn is not None:
        with conn.cursor() as cur:
            cur.execute("SELECT symbol FROM master_genes")
            pgx_genes |= {str(r[0]).upper() for r in cur.fetchall()
                          if "*" not in str(r[0]) and " " not in str(r[0])}

    summary: dict[str, Any] = {}
    try:
        if args.dry_run:
            print("DRY RUN -- nothing will be written.\n", flush=True)
        else:
            with conn.cursor() as cur:
                for stmt in DDL:
                    cur.execute(stmt)
                for t in NEW_TABLES:
                    cur.execute(f'TRUNCATE TABLE "{t}" RESTART IDENTITY')
            conn.commit()
            print(f"[setup] Created/truncated: {', '.join(NEW_TABLES)}", flush=True)

        summary.update(load_clinpgx_zips(args.data_dir, conn, args.batch_size, args.dry_run))
        summary["imgt_hla_alleles"] = load_imgt(args.data_dir, conn, args.batch_size, args.dry_run)
        if not args.skip_clinvar:
            summary.update(load_clinvar(args.data_dir, conn, args.batch_size, args.dry_run,
                                        args.full_clinvar, pgx_genes))

        if args.dry_run:
            print("\n=== DRY-RUN SUMMARY ===")
            print(json.dumps(summary, indent=2))
            return 0

        if not args.skip_cpic_dump:
            with conn.cursor() as cur:
                cur.execute("DROP SCHEMA IF EXISTS cpic CASCADE")
            conn.commit()
            restore_cpic_dump(args.data_dir, dsn)
        with conn.cursor() as cur:
            cur.execute("SELECT count(*) FROM cpic.recommendation")
            summary["cpic_recommendations"] = cur.fetchone()[0]
            cur.execute("SELECT count(*) FROM cpic.pair WHERE COALESCE(removed,FALSE)=FALSE")
            summary["cpic_pairs_active"] = cur.fetchone()[0]

        summary.update(derive_public_cpic_tables(conn))
        summary.update(enrich_master_genes(conn))

        with conn.cursor() as cur:
            for stmt in INDEX_DDL:
                cur.execute(stmt)
        conn.commit()

        update_manifest(conn, summary)
        print("\n=== NEWDATA LOAD SUMMARY ===")
        print(json.dumps(summary, indent=2, default=str))
    finally:
        if conn:
            conn.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
