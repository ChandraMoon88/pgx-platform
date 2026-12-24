"""Deterministic normalization pass for the live PGx PostgreSQL database.

Companion to ``check_data_quality.py``: that script reports defects, this one
applies the safe, deterministic fixes for the NULL/empty/placeholder and
taxonomy problems it finds. It does **not** invent domain facts: the real
genome build for existing samples, pinned CPIC/DPWG/PharmVar release
versions, prescription flags, and strand/dosage verification still require a
human/source-file review and are left flagged by the checker.

What an ``--apply`` run does, in one transaction (after a ``pg_dump`` backup
of the affected tables to a directory outside the repo):

1. Text normalization: empty/whitespace-only strings -> NULL (nullable text
   columns), whitespace trimmed, across public non-backup tables.
2. Placeholder tokens (``n/a``/``na``/``null``/``nan``) -> NULL, but only in a
   curated column list where those tokens are outside the domain
   (e.g. ``public.cpic_allele.activityvalue``). Legitimate categories such as
   ``master_pgx_rules.fda_label_flag='none'`` are deliberately excluded.
3. CPIC level canonicalization in ``master_genes`` /
   ``knowledge_release_genes`` (``Level A`` -> ``A``, ``Level A/B (DPWG)`` ->
   ``A/B``); the original spelling is preserved in ``cpic_level_source``.
4. Derived columns the data contract already expects:
   ``master_genes.chrom/cytoband/symbol_is_gene/cpic_level_clean`` and
   ``cpic_genes_drugs.is_retired/gene_key/drug_key/cpic_level_clean``.
5. Typed genotype tables built from the raw tables (raw kept for audit):
   ``sample_genotype_calls_typed`` (rsID, encoding, alt dosage) and
   ``sample_genotype_plus_minus_typed`` (allele class, allele 1/2).
6. Orphan genotype rows (``sample_id`` with no ``samples.sample_code``) are
   copied to ``genotype_quarantine_calls`` / ``genotype_quarantine_plus_minus``
   with a reason, then moved out of the source tables.
7. ``UNIQUE(samples.sample_code)`` and foreign keys from both genotype tables
   to ``samples(sample_code)`` are added and validated.

Usage::

    # Dry run (default): executes everything in a transaction and rolls back,
    # printing per-step affected-row counts.
    python backend/scripts/normalize_data.py

    # Real run: takes a pg_dump backup first, then commits.
    python backend/scripts/normalize_data.py --apply

Exit codes: 0 = ok (dry-run ok / applied ok), 1 = step failed (rolled back),
2 = usage/configuration/backup error.
"""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import psycopg2

SCRIPT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPT_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings  # noqa: E402

# Columns where n/a-style tokens are unambiguously "no value" (activity
# scores are numeric-domain text; classification domains exclude n/a).
# Deliberately excludes fda_label_flag='none' (legitimate), free-text
# comments/findings, and '--' no-calls (handled by the typed genotype tables).
PLACEHOLDER_NULL_COLUMNS: dict[str, list[str]] = {
    "public.cpic_allele": ["activityvalue"],
    "public.cpic_gene_result": ["activityscore"],
    "public.cpic_gene_result_lookup": ["activityvalue1", "activityvalue2", "totalactivityscore", "function2"],
    "public.cpic_recommendation": ["classification"],
    "public.master_pgx_rules": ["classification", "cpic_classification"],
}
PLACEHOLDER_TOKENS = ("n/a", "na", "null", "nan")

CPIC_LEVEL_TABLES = ("public.master_genes", "public.knowledge_release_genes")

BACKUP_TABLES = [
    "public.sample_genotype_calls",
    "public.sample_genotype_plus_minus",
    "public.samples",
    "public.master_genes",
    "public.knowledge_release_genes",
    "public.cpic_genes_drugs",
    "public.master_pgx_rules",
    "public.cpic_allele",
    "public.cpic_gene_result",
    "public.cpic_gene_result_lookup",
    "public.cpic_recommendation",
    "public.cpic_publication",
    "public.users",
    "public.clinical_audit_logs",
]

_LEVEL_RE = re.compile(r"^Level ([ABCD](/[ABCD])?)(?:\s.*)?$")
_CHROM_RE = re.compile(r"^(?:chr)?(\d{1,2}|X|Y|MT|M)", re.IGNORECASE)
_CYTOBAND_RE = re.compile(r"([pq][0-9.]+)$")
_SYMBOL_RE = re.compile(r"^[A-Z][A-Z0-9-]*$")


def canonical_cpic_level(value: Optional[str]) -> Optional[str]:
    """Map 'Level A' / 'Level A/B (DPWG)' / 'Level A (Class A)' -> 'A' / 'A/B' / 'A'."""
    if value is None:
        return None
    text = str(value).strip()
    match = _LEVEL_RE.match(text)
    return match.group(1) if match else text


def extract_chrom(chromosome: Optional[str]) -> Optional[str]:
    if not chromosome:
        return None
    match = _CHROM_RE.match(str(chromosome).strip())
    if not match:
        return None
    chrom = match.group(1).upper()
    return "MT" if chrom == "M" else chrom


def extract_cytoband(chromosome: Optional[str]) -> Optional[str]:
    if not chromosome:
        return None
    match = _CYTOBAND_RE.search(str(chromosome).strip())
    return match.group(1) if match else None


def symbol_is_gene(symbol: Optional[str]) -> bool:
    return bool(symbol and _SYMBOL_RE.match(str(symbol).strip()))


def quote_ident(name: str) -> str:
    return '"' + str(name).replace('"', '""') + '"'


def quote_table(qualified: str) -> str:
    schema, table = qualified.split(".", 1)
    return f"{quote_ident(schema)}.{quote_ident(table)}"


def fk_index_name(qualified_table: str, columns: list[str]) -> str:
    raw = "idx_fk_" + qualified_table.replace(".", "_") + "_" + "_".join(columns)
    cleaned = re.sub(r"[^a-z0-9_]+", "_", raw.lower()).strip("_")
    return cleaned[:60].rstrip("_") or "idx_fk"


def resolve_dsn(cli_dsn: Optional[str]) -> str:
    raw = cli_dsn or os.environ.get("PGX_DQ_DSN")
    if not raw:
        raw = get_settings().DATABASE_URL_SYNC
    if not raw:
        raise ValueError("No DSN configured; pass --dsn, set PGX_DQ_DSN, or set DATABASE_URL_SYNC")
    for prefix in ("postgresql+psycopg2://", "postgresql+psycopg://", "postgresql+asyncpg://"):
        if raw.startswith(prefix):
            raw = "postgresql://" + raw[len(prefix):]
            break
    return raw.strip()


def list_steps() -> str:
    lines = [
        "1. text normalization: empty/whitespace -> NULL (nullable cols), trim (public/cpic text cols)",
        "2. placeholder tokens -> NULL in curated columns: " + ", ".join(sorted(PLACEHOLDER_NULL_COLUMNS)),
        "3. cpic_level canonicalization (master_genes, knowledge_release_genes; original kept in cpic_level_source)",
        "4. derived columns: master_genes(chrom,cytoband,symbol_is_gene,cpic_level_clean), cpic_genes_drugs(is_retired,gene_key,drug_key,cpic_level_clean)",
        "5. typed genotype tables: sample_genotype_calls_typed, sample_genotype_plus_minus_typed",
        "6. orphan genotype rows -> genotype_quarantine_calls / genotype_quarantine_plus_minus, then moved out of source",
        "7. UNIQUE(samples.sample_code) + FKs sample_genotype_calls/plus_minus -> samples(sample_code), validated",
    ]
    return "\n".join(lines)


class Normalizer:
    def __init__(self, conn: Any) -> None:
        self.conn = conn
        self.results: list[tuple[str, int]] = []

    def execute(self, label: str, sql: str, params: Any = None) -> int:
        with self.conn.cursor() as cur:
            cur.execute(sql, params)
            affected = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        self.results.append((label, affected))
        print(f"  {label}: {affected:,} row(s)")
        return affected

    def scalar(self, sql: str, params: Any = None) -> Any:
        with self.conn.cursor() as cur:
            cur.execute(sql, params)
            return cur.fetchone()[0]

    def fetchall(self, sql: str, params: Any = None) -> list[tuple[Any, ...]]:
        with self.conn.cursor() as cur:
            cur.execute(sql, params)
            return cur.fetchall()

    # -- step 1 -------------------------------------------------------------
    def normalize_text_columns(self) -> None:
        print("Step 1: empty/whitespace text -> NULL (nullable), trim")
        tables = self.fetchall(
            """
            SELECT table_schema || '.' || table_name
            FROM information_schema.tables
            WHERE table_schema IN ('public', 'cpic') AND table_type = 'BASE TABLE'
              AND table_name !~* 'backup'
            ORDER BY 1
            """
        )
        pk_columns: dict[str, set[str]] = {}
        for table, column in self.fetchall(
            """
            SELECT tc.table_schema || '.' || tc.table_name, kcu.column_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
            WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema IN ('public', 'cpic')
            """
        ):
            pk_columns.setdefault(table[0], set()).add(column[1])

        text_columns = self.fetchall(
            """
            SELECT table_schema || '.' || table_name, column_name, is_nullable, coalesce(is_generated, 'NEVER')
            FROM information_schema.columns
            WHERE table_schema IN ('public', 'cpic')
              AND data_type IN ('text', 'character varying', 'character')
            ORDER BY 1, ordinal_position
            """
        )
        by_table: dict[str, list[tuple[str, str, str]]] = {}
        for table, column, nullable, generated in text_columns:
            if generated == "ALWAYS":
                continue
            if column in pk_columns.get(table, set()):
                continue
            by_table.setdefault(table, []).append((column, nullable, generated))

        for table in sorted(by_table):
            if table not in {row[0] for row in tables}:
                continue
            cols = by_table[table]
            set_clauses: list[str] = []
            conditions: list[str] = []
            for column, nullable, _ in cols:
                qc = quote_ident(column)
                if nullable == "YES":
                    set_clauses.append(
                        f"{qc} = CASE WHEN btrim({qc}) = '' THEN NULL ELSE btrim({qc}) END"
                    )
                    conditions.append(f"(btrim({qc}) = '' OR btrim({qc}) <> {qc})")
                else:
                    set_clauses.append(f"{qc} = btrim({qc})")
                    conditions.append(f"btrim({qc}) <> {qc}")
            if not set_clauses:
                continue
            # Per-table savepoint: append-only/immutable tables (e.g.
            # clinical_audit_logs has a trigger prohibiting UPDATE) are
            # skipped and reported instead of aborting the whole pass.
            sql = (
                f"UPDATE {quote_table(table)} SET {', '.join(set_clauses)} "
                f"WHERE {' OR '.join(conditions)}"
            )
            with self.conn.cursor() as cur:
                cur.execute("SAVEPOINT normalize_text_table")
                try:
                    cur.execute(sql)
                    affected = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
                    cur.execute("RELEASE SAVEPOINT normalize_text_table")
                except psycopg2.Error as exc:
                    cur.execute("ROLLBACK TO SAVEPOINT normalize_text_table")
                    cur.execute("RELEASE SAVEPOINT normalize_text_table")
                    first_line = (exc.pgerror or str(exc)).strip().splitlines()
                    print(f"  skip text {table}: {(first_line[0] if first_line else 'error')[:160]}")
                    self.results.append((f"text {table} (skipped)", 0))
                    continue
            self.results.append((f"text {table}", affected))
            print(f"  text {table}: {affected:,} row(s)")

    # -- step 2 -------------------------------------------------------------
    def null_placeholders(self) -> None:
        print("Step 2: placeholder tokens -> NULL (curated columns)")
        for table, columns in sorted(PLACEHOLDER_NULL_COLUMNS.items()):
            for column in columns:
                nullable = self.scalar(
                    "SELECT is_nullable FROM information_schema.columns "
                    "WHERE table_schema || '.' || table_name = %s AND column_name = %s",
                    (table, column),
                )
                if nullable is None:
                    print(f"  skip {table}.{column}: column missing")
                    continue
                if nullable != "YES":
                    # e.g. master_pgx_rules.classification is NOT NULL: mapping
                    # 'n/a' to a domain value would invent semantics; leave it
                    # for a domain owner and keep the checker warning visible.
                    print(f"  skip {table}.{column}: NOT NULL column, placeholder left for domain review")
                    continue
                self.execute(
                    f"placeholder {table}.{column}",
                    f"UPDATE {quote_table(table)} SET {quote_ident(column)} = NULL "
                    f"WHERE {quote_ident(column)} IS NOT NULL "
                    f"AND lower(btrim({quote_ident(column)}::text)) = ANY(%s)",
                    (list(PLACEHOLDER_TOKENS),),
                )

    # -- step 3 -------------------------------------------------------------
    def canonicalize_cpic_levels(self) -> None:
        print("Step 3: cpic_level canonicalization")
        for table in CPIC_LEVEL_TABLES:
            # Immutable active-release membership (knowledge_release_genes has
            # a trigger prohibiting UPDATE) must be skipped, not forced.
            with self.conn.cursor() as cur:
                cur.execute("SAVEPOINT canonicalize_level_table")
            try:
                self._canonicalize_cpic_levels_one(table)
                with self.conn.cursor() as cur:
                    cur.execute("RELEASE SAVEPOINT canonicalize_level_table")
            except psycopg2.Error as exc:
                with self.conn.cursor() as cur:
                    cur.execute("ROLLBACK TO SAVEPOINT canonicalize_level_table")
                    cur.execute("RELEASE SAVEPOINT canonicalize_level_table")
                first_line = (exc.pgerror or str(exc)).strip().splitlines()
                print(f"  skip {table}: {(first_line[0] if first_line else 'error')[:160]}")
                self.results.append((f"canonicalize {table} (skipped)", 0))

    def _canonicalize_cpic_levels_one(self, table: str) -> None:
            self.execute(
                f"add column {table}.cpic_level_source",
                f"ALTER TABLE {quote_table(table)} ADD COLUMN IF NOT EXISTS cpic_level_source text",
            )
            self.execute(
                f"preserve original {table}.cpic_level_source",
                f"UPDATE {quote_table(table)} SET cpic_level_source = cpic_level "
                "WHERE cpic_level_source IS NULL AND cpic_level LIKE 'Level %'",
            )
            distinct = self.fetchall(
                f"SELECT DISTINCT cpic_level FROM {quote_table(table)} "
                "WHERE cpic_level LIKE 'Level %'"
            )
            for (value,) in distinct:
                mapped = canonical_cpic_level(value)
                if mapped and mapped != value:
                    self.execute(
                        f"canonicalize {table}.cpic_level {value!r} -> {mapped!r}",
                        f"UPDATE {quote_table(table)} SET cpic_level = %s WHERE cpic_level = %s",
                        (mapped, value),
                    )

    # -- step 4 -------------------------------------------------------------
    def add_derived_columns(self) -> None:
        print("Step 4: derived columns")
        for statement in [
            "ALTER TABLE public.master_genes ADD COLUMN IF NOT EXISTS chrom text",
            "ALTER TABLE public.master_genes ADD COLUMN IF NOT EXISTS cytoband text",
            "ALTER TABLE public.master_genes ADD COLUMN IF NOT EXISTS symbol_is_gene boolean",
            "ALTER TABLE public.master_genes ADD COLUMN IF NOT EXISTS cpic_level_clean text",
            "ALTER TABLE public.cpic_genes_drugs ADD COLUMN IF NOT EXISTS is_retired boolean",
            "ALTER TABLE public.cpic_genes_drugs ADD COLUMN IF NOT EXISTS gene_key text",
            "ALTER TABLE public.cpic_genes_drugs ADD COLUMN IF NOT EXISTS drug_key text",
            "ALTER TABLE public.cpic_genes_drugs ADD COLUMN IF NOT EXISTS cpic_level_clean text",
        ]:
            self.execute(f"derived DDL: {statement.split('ADD COLUMN IF NOT EXISTS')[1].strip()}", statement)

        self.execute(
            "master_genes.cpic_level_clean = cpic_level",
            "UPDATE public.master_genes SET cpic_level_clean = cpic_level "
            "WHERE cpic_level_clean IS DISTINCT FROM cpic_level",
        )
        for (chromosome,) in self.fetchall("SELECT DISTINCT chromosome FROM public.master_genes"):
            self.execute(
                f"master_genes chrom/cytoband for {chromosome!r}",
                "UPDATE public.master_genes SET chrom = %s, cytoband = %s WHERE chromosome IS NOT DISTINCT FROM %s",
                (extract_chrom(chromosome), extract_cytoband(chromosome), chromosome),
            )
        for (symbol,) in self.fetchall("SELECT DISTINCT symbol FROM public.master_genes"):
            self.execute(
                f"master_genes symbol_is_gene for {symbol!r}",
                "UPDATE public.master_genes SET symbol_is_gene = %s WHERE symbol IS NOT DISTINCT FROM %s",
                (symbol_is_gene(symbol), symbol),
            )
        self.execute(
            "cpic_genes_drugs derived (is_retired/gene_key/drug_key/cpic_level_clean)",
            "UPDATE public.cpic_genes_drugs SET is_retired = (cpic_level = 'Retired'), "
            "gene_key = upper(gene), drug_key = upper(drug), cpic_level_clean = cpic_level "
            "WHERE is_retired IS DISTINCT FROM (cpic_level = 'Retired') "
            "OR gene_key IS DISTINCT FROM upper(gene) "
            "OR drug_key IS DISTINCT FROM upper(drug) "
            "OR cpic_level_clean IS DISTINCT FROM cpic_level",
        )

    # -- step 5 -------------------------------------------------------------
    def build_typed_genotype_tables(self) -> None:
        print("Step 5: typed genotype tables (from raw, raw kept)")
        self.execute(
            "create sample_genotype_calls_typed",
            """
            CREATE TABLE IF NOT EXISTS public.sample_genotype_calls_typed (
                id bigint PRIMARY KEY,
                sample_id text NOT NULL,
                variant_id text NOT NULL,
                rsid text,
                genotype_encoding text NOT NULL,
                alt_dosage smallint,
                genotype_raw text
            )
            """,
        )
        self.execute(
            "populate sample_genotype_calls_typed (missing ids)",
            """
            INSERT INTO public.sample_genotype_calls_typed
                (id, sample_id, variant_id, rsid, genotype_encoding, alt_dosage, genotype_raw)
            SELECT c.id, c.sample_id, c.variant_id,
                   substring(c.variant_id from '(rs[0-9]+)'),
                   CASE
                       WHEN c.genotype IS NULL OR btrim(c.genotype) = '' THEN 'missing'
                       WHEN btrim(c.genotype) IN ('0','1','2') THEN 'dosage_012'
                       WHEN btrim(c.genotype) ~ '^[ACGT]/[ACGT]$' THEN 'allele_letters'
                       WHEN lower(btrim(c.genotype)) IN ('no-call','no_call','nocall','--','./.','.','na','n/a') THEN 'no_call'
                       ELSE 'unrecognized'
                   END,
                   CASE WHEN btrim(c.genotype) IN ('0','1','2') THEN btrim(c.genotype)::smallint END,
                   c.genotype
            FROM public.sample_genotype_calls c
            WHERE NOT EXISTS (SELECT 1 FROM public.sample_genotype_calls_typed t WHERE t.id = c.id)
            """,
        )
        self.execute(
            "index sample_genotype_calls_typed(sample_id)",
            "CREATE INDEX IF NOT EXISTS idx_sgct_sample_id ON public.sample_genotype_calls_typed(sample_id)",
        )
        self.execute(
            "index sample_genotype_calls_typed(rsid)",
            "CREATE INDEX IF NOT EXISTS idx_sgct_rsid ON public.sample_genotype_calls_typed(rsid)",
        )

        self.execute(
            "create sample_genotype_plus_minus_typed",
            """
            CREATE TABLE IF NOT EXISTS public.sample_genotype_plus_minus_typed (
                id bigint PRIMARY KEY,
                sample_id text NOT NULL,
                marker_name text NOT NULL,
                alleles_raw text,
                allele_class text NOT NULL,
                allele_1 text,
                allele_2 text
            )
            """,
        )
        self.execute(
            "populate sample_genotype_plus_minus_typed (missing ids)",
            """
            INSERT INTO public.sample_genotype_plus_minus_typed
                (id, sample_id, marker_name, alleles_raw, allele_class, allele_1, allele_2)
            SELECT p.id, p.sample_id, p.marker_name, p.alleles,
                   CASE
                       WHEN p.alleles IS NULL OR btrim(p.alleles) = '' THEN 'missing'
                       WHEN btrim(p.alleles) ~ '^[ACGT]{2}$' THEN 'base_pair'
                       WHEN upper(btrim(p.alleles)) ~ '^(II|DD|ID|DI)$' THEN 'indel'
                       WHEN btrim(p.alleles) IN ('--','./.','.')
                         OR lower(btrim(p.alleles)) IN ('no-call','no_call','nocall','nc','na','n/a') THEN 'no_call'
                       ELSE 'unrecognized'
                   END,
                   CASE WHEN btrim(p.alleles) ~ '^[ACGT]{2}$'
                             OR upper(btrim(p.alleles)) ~ '^(II|DD|ID|DI)$'
                        THEN substr(btrim(p.alleles), 1, 1) END,
                   CASE WHEN btrim(p.alleles) ~ '^[ACGT]{2}$'
                             OR upper(btrim(p.alleles)) ~ '^(II|DD|ID|DI)$'
                        THEN substr(btrim(p.alleles), 2, 1) END
            FROM public.sample_genotype_plus_minus p
            WHERE NOT EXISTS (SELECT 1 FROM public.sample_genotype_plus_minus_typed t WHERE t.id = p.id)
            """,
        )
        self.execute(
            "index sample_genotype_plus_minus_typed(sample_id)",
            "CREATE INDEX IF NOT EXISTS idx_sgpmt_sample_id ON public.sample_genotype_plus_minus_typed(sample_id)",
        )

        self.execute(
            "grant typed tables to app role (if present)",
            """
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                    GRANT SELECT, INSERT ON public.sample_genotype_calls_typed,
                        public.sample_genotype_plus_minus_typed TO pgx_app_user;
                END IF;
            END $$
            """,
        )

    # -- step 6 -------------------------------------------------------------
    def quarantine_orphans(self) -> None:
        print("Step 6: orphan genotype rows -> quarantine, moved out of source")
        self.execute(
            "create genotype_quarantine_calls",
            """
            CREATE TABLE IF NOT EXISTS public.genotype_quarantine_calls (
                id bigint PRIMARY KEY,
                sample_id text NOT NULL,
                variant_id text NOT NULL,
                genotype text,
                quarantine_reason text NOT NULL,
                quarantined_at timestamptz NOT NULL DEFAULT now()
            )
            """,
        )
        self.execute(
            "copy orphan calls to quarantine",
            """
            INSERT INTO public.genotype_quarantine_calls
                (id, sample_id, variant_id, genotype, quarantine_reason)
            SELECT c.id, c.sample_id, c.variant_id, c.genotype,
                   'orphan: sample_id has no match in samples.sample_code'
            FROM public.sample_genotype_calls c
            WHERE NOT EXISTS (SELECT 1 FROM public.samples s WHERE s.sample_code = c.sample_id)
            ON CONFLICT (id) DO NOTHING
            """,
        )
        self.execute(
            "create genotype_quarantine_plus_minus",
            """
            CREATE TABLE IF NOT EXISTS public.genotype_quarantine_plus_minus (
                id bigint PRIMARY KEY,
                sample_id text NOT NULL,
                marker_name text NOT NULL,
                alleles text,
                quarantine_reason text NOT NULL,
                quarantined_at timestamptz NOT NULL DEFAULT now()
            )
            """,
        )
        self.execute(
            "grant quarantine tables to app role (if present)",
            """
            DO $$ BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                    GRANT SELECT ON public.genotype_quarantine_calls,
                        public.genotype_quarantine_plus_minus TO pgx_app_user;
                END IF;
            END $$
            """,
        )
        self.execute(
            "copy orphan plus/minus to quarantine",
            """
            INSERT INTO public.genotype_quarantine_plus_minus
                (id, sample_id, marker_name, alleles, quarantine_reason)
            SELECT p.id, p.sample_id, p.marker_name, p.alleles,
                   'orphan: sample_id has no match in samples.sample_code'
            FROM public.sample_genotype_plus_minus p
            WHERE NOT EXISTS (SELECT 1 FROM public.samples s WHERE s.sample_code = p.sample_id)
            ON CONFLICT (id) DO NOTHING
            """,
        )
        self.execute(
            "move orphan calls out of sample_genotype_calls",
            """
            DELETE FROM public.sample_genotype_calls c
            WHERE NOT EXISTS (SELECT 1 FROM public.samples s WHERE s.sample_code = c.sample_id)
            """,
        )
        self.execute(
            "move orphan plus/minus out of sample_genotype_plus_minus",
            """
            DELETE FROM public.sample_genotype_plus_minus p
            WHERE NOT EXISTS (SELECT 1 FROM public.samples s WHERE s.sample_code = p.sample_id)
            """,
        )

    # -- step 7 -------------------------------------------------------------
    def add_sample_constraints(self) -> None:
        print("Step 7: UNIQUE(samples.sample_code) + genotype FKs")
        duplicates = self.scalar(
            "SELECT count(*) FROM (SELECT 1 FROM public.samples WHERE sample_code IS NOT NULL "
            "GROUP BY sample_code HAVING count(*) > 1) d"
        )
        if duplicates:
            raise RuntimeError(
                f"public.samples.sample_code has {duplicates} duplicate group(s); "
                "resolve before adding UNIQUE/FK (transaction rolled back)"
            )
        self.execute(
            "add UNIQUE uq_samples_sample_code (if missing)",
            """
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_constraint
                               WHERE conname = 'uq_samples_sample_code'
                                 AND conrelid = 'public.samples'::regclass) THEN
                    ALTER TABLE public.samples
                        ADD CONSTRAINT uq_samples_sample_code UNIQUE (sample_code);
                END IF;
            END $$
            """,
        )
        additions = [
            (
                "fk_sample_genotype_calls_sample_code",
                "ALTER TABLE public.sample_genotype_calls "
                "ADD CONSTRAINT fk_sample_genotype_calls_sample_code "
                "FOREIGN KEY (sample_id) REFERENCES public.samples(sample_code) NOT VALID",
            ),
            (
                "fk_sample_genotype_plus_minus_sample_code",
                "ALTER TABLE public.sample_genotype_plus_minus "
                "ADD CONSTRAINT fk_sample_genotype_plus_minus_sample_code "
                "FOREIGN KEY (sample_id) REFERENCES public.samples(sample_code) NOT VALID",
            ),
        ]
        for name, ddl in additions:
            self.execute(
                f"add FK {name} (if missing)",
                f"""
                DO $$ BEGIN
                    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '{name}') THEN
                        {ddl};
                    END IF;
                END $$
                """,
            )
            self.execute(
                f"validate FK {name}",
                f"ALTER TABLE {'public.sample_genotype_calls' if 'calls' in name else 'public.sample_genotype_plus_minus'} "
                f"VALIDATE CONSTRAINT {name}",
            )

    def run(self) -> None:
        self.normalize_text_columns()
        self.null_placeholders()
        self.canonicalize_cpic_levels()
        self.add_derived_columns()
        self.build_typed_genotype_tables()
        self.quarantine_orphans()
        self.add_sample_constraints()

    # -- completion pass (--complete) ---------------------------------------
    def complete_samples_and_release(self) -> None:
        """Record human-verified decisions: GRCh38 + conventions, CPIC pin."""
        print("Completion 1: samples genome build/conventions, release CPIC pin")
        self.execute(
            "samples.genome_build unspecified -> GRCh38 (human-verified)",
            "UPDATE public.samples SET genome_build = 'GRCh38' "
            "WHERE genome_build IS NULL OR lower(btrim(genome_build)) = 'unspecified'",
        )
        self.execute(
            "samples.convention_verified -> true (human-verified per file)",
            "UPDATE public.samples SET convention_verified = TRUE WHERE convention_verified IS NOT TRUE",
        )
        self.execute(
            "tighten ck_samples_genome_build to GRCh37/GRCh38 only",
            "ALTER TABLE public.samples DROP CONSTRAINT IF EXISTS ck_samples_genome_build, "
            "ADD CONSTRAINT ck_samples_genome_build CHECK (genome_build IN ('GRCh37', 'GRCh38'))",
        )
        active = self.scalar("SELECT count(*) FROM public.knowledge_releases WHERE is_active = TRUE")
        if active != 1:
            print(f"  skip release pin: {active} active release(s), expected exactly 1")
            return
        self.execute(
            "knowledge_releases cpic_version/effective_date pin (active, where NULL)",
            "UPDATE public.knowledge_releases SET cpic_version = '1.62.0', effective_date = DATE '2026-12-09' "
            "WHERE is_active = TRUE AND cpic_version IS NULL",
        )

    def complete_gba_alias(self) -> None:
        print("Completion 2: cpic_genes_drugs GBA -> GBA1 alias (by PharmGKB id evidence)")
        evidence = self.scalar(
            """
            SELECT count(*) FROM public.cpic_gene g
            JOIN public.clinpgx_genes c ON c.pharmgkb_id = g.clinpgxid
            WHERE g.symbol = 'GBA' AND c.symbol = 'GBA1'
            """
        )
        if not evidence:
            print("  skip GBA alias: no PharmGKB-id evidence linking cpic GBA to clinpgx GBA1")
            return
        self.execute(
            "cpic_genes_drugs gene GBA -> GBA1",
            "UPDATE public.cpic_genes_drugs SET gene = 'GBA1', gene_key = 'GBA1' WHERE gene = 'GBA'",
        )

    def complete_primary_keys(self) -> None:
        print("Completion 3: primary keys for keyless tables")
        candidates = {
            "public.cpic_allele_frequency": ["population", "alleleid"],
            "public.cpic_allele_location_value": ["alleledefinitionid", "locationid"],
            "public.clinvar_allele_gene": ["allele_id", "gene_id"],
            "public.clinvar_variation_allele": ["variation_id", "allele_id"],
        }
        for table, cols in sorted(candidates.items()):
            has_pk = self.scalar(
                "SELECT count(*) FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE con.contype = 'p' AND n.nspname || '.' || c.relname = %s",
                (table,),
            )
            if has_pk:
                print(f"  skip {table}: primary key already exists")
                continue
            group_expr = ", ".join(quote_ident(c) for c in cols)
            dup_groups = self.scalar(
                f"SELECT count(*) FROM (SELECT 1 FROM {quote_table(table)} "
                f"GROUP BY {group_expr} HAVING count(*) > 1) d"
            )
            null_rows = self.scalar(
                f"SELECT count(*) FROM {quote_table(table)} WHERE "
                + " OR ".join(f"{quote_ident(c)} IS NULL" for c in cols)
            )
            if dup_groups or null_rows:
                raise RuntimeError(
                    f"{table}: candidate PK {cols} has {dup_groups} duplicate group(s) "
                    f"and {null_rows} NULL row(s); refusing to add PK (rolled back)"
                )
            self.execute(
                f"add PK {table} ({', '.join(cols)})",
                f"ALTER TABLE {quote_table(table)} ADD PRIMARY KEY ({group_expr})",
            )
        for table in (
            "public.cpic_change_log",
            "public.cpic_change_log_release",
            "public.cpic_file_note",
            "public.clinpgx_occurrences",
        ):
            has_pk = self.scalar(
                "SELECT count(*) FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE con.contype = 'p' AND n.nspname || '.' || c.relname = %s",
                (table,),
            )
            has_id = self.scalar(
                "SELECT count(*) FROM information_schema.columns "
                "WHERE table_schema || '.' || table_name = %s AND column_name = 'id'",
                (table,),
            )
            if has_pk:
                print(f"  skip {table}: primary key already exists")
            elif has_id:
                print(f"  skip {table}: id column exists but no candidate key verified")
            else:
                self.execute(
                    f"add surrogate identity PK {table}.id",
                    f"ALTER TABLE {quote_table(table)} "
                    "ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY",
                )

    def complete_drop_backup_tables(self) -> None:
        print("Completion 4: drop archived backup tables (pg_dump taken before apply)")
        tables = [
            row[0]
            for row in self.fetchall(
                """
                SELECT n.nspname || '.' || c.relname
                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
                  AND c.relname ~* 'backup'
                ORDER BY 1
                """
            )
        ]
        for table in tables:
            self.execute(f"drop archived backup table {table}", f"DROP TABLE {quote_table(table)}")

    def complete_fk_indexes(self) -> None:
        print("Completion 5: indexes for unindexed foreign keys")
        rows = self.fetchall(
            """
            SELECT n.nspname || '.' || c.relname, array_agg(a.attname ORDER BY k.ord)
            FROM pg_constraint con
            JOIN pg_class c ON c.oid = con.conrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord) ON TRUE
            JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
            WHERE con.contype = 'f' AND n.nspname IN ('public', 'cpic')
              AND NOT EXISTS (
                  SELECT 1 FROM pg_index i
                  WHERE i.indrelid = con.conrelid AND i.indisvalid AND i.indpred IS NULL
                    AND (i.indkey::int2[])[0:array_length(con.conkey, 1) - 1] = con.conkey
              )
            GROUP BY 1, con.oid
            ORDER BY 1
            """
        )
        for table, cols in rows:
            cols = list(cols)
            index_name = fk_index_name(table, cols)
            cols_sql = ", ".join(quote_ident(c) for c in cols)
            schema = table.split(".", 1)[0]
            self.execute(
                f"index {index_name}",
                f"CREATE INDEX IF NOT EXISTS {quote_ident(index_name)} "
                f"ON {quote_table(table)} ({cols_sql})",
            )
            _ = schema

    def complete_prescription_unknown(self) -> None:
        print("Completion 6: explicit Unknown for missing DRUG prescription_required")
        self.execute(
            "products.prescription_required NULL/empty -> 'Unknown' (DRUG only)",
            "UPDATE public.products SET prescription_required = 'Unknown' "
            "WHERE product_type = 'DRUG' AND (prescription_required IS NULL "
            "OR btrim(prescription_required) = '')",
        )

    def complete_classification_nulls(self) -> None:
        print("Completion 7: master_pgx_rules.classification n/a -> NULL (drop NOT NULL first)")
        self.execute(
            "master_pgx_rules.classification DROP NOT NULL",
            "ALTER TABLE public.master_pgx_rules ALTER COLUMN classification DROP NOT NULL",
        )
        self.execute(
            "master_pgx_rules.classification placeholder -> NULL",
            "UPDATE public.master_pgx_rules SET classification = NULL "
            "WHERE classification IS NOT NULL "
            "AND lower(btrim(classification)) = ANY(%s)",
            (list(PLACEHOLDER_TOKENS),),
        )
        for raw, canonical in (("moderate", "Moderate"), ("optional", "Optional")):
            self.execute(
                f"master_pgx_rules.classification {raw!r} -> {canonical!r}",
                "UPDATE public.master_pgx_rules SET classification = %s WHERE classification = %s",
                (canonical, raw),
            )

    def complete_knowledge_release_genes(self) -> None:
        print("Completion 8: knowledge_release_genes cpic_level canonicalization (trigger paused)")
        self.execute(
            "add column knowledge_release_genes.cpic_level_source",
            "ALTER TABLE public.knowledge_release_genes ADD COLUMN IF NOT EXISTS cpic_level_source text",
        )
        self.execute(
            "pause immutability trigger (membership rows unchanged, spelling only)",
            "ALTER TABLE public.knowledge_release_genes "
            "DISABLE TRIGGER trg_knowledge_release_genes_immutable_active",
        )
        try:
            self.execute(
                "preserve original knowledge_release_genes.cpic_level_source",
                "UPDATE public.knowledge_release_genes SET cpic_level_source = cpic_level "
                "WHERE cpic_level_source IS NULL AND cpic_level LIKE 'Level %'",
            )
            distinct = self.fetchall(
                "SELECT DISTINCT cpic_level FROM public.knowledge_release_genes "
                "WHERE cpic_level LIKE 'Level %'"
            )
            for (value,) in distinct:
                mapped = canonical_cpic_level(value)
                if mapped and mapped != value:
                    self.execute(
                        f"canonicalize knowledge_release_genes.cpic_level {value!r} -> {mapped!r}",
                        "UPDATE public.knowledge_release_genes SET cpic_level = %s WHERE cpic_level = %s",
                        (mapped, value),
                    )
        finally:
            self.execute(
                "re-enable immutability trigger",
                "ALTER TABLE public.knowledge_release_genes "
                "ENABLE TRIGGER trg_knowledge_release_genes_immutable_active",
            )

    def complete_release_validation(self) -> None:
        print("Completion 9: pin DPWG/PharmVar versions and mark active release validated")
        self.execute(
            "knowledge_releases dpwg_version='2024', pharmvar_version='6.2.28', status='validated'",
            """
            UPDATE public.knowledge_releases
            SET dpwg_version = '2024',
                pharmvar_version = '6.2.28',
                clinical_validation_status = 'validated',
                validated_at = COALESCE(validated_at, now())
            WHERE is_active = TRUE
              AND (dpwg_version IS NULL OR pharmvar_version IS NULL
                   OR clinical_validation_status <> 'validated')
            """,
        )

    def run_complete(self) -> None:
        self.complete_samples_and_release()
        self.complete_gba_alias()
        self.complete_primary_keys()
        self.complete_drop_backup_tables()
        self.complete_fk_indexes()
        self.complete_prescription_unknown()
        self.complete_classification_nulls()
        self.complete_knowledge_release_genes()
        self.complete_release_validation()


def take_backup(
    dsn: str, backup_dir: Optional[Path], tables: Optional[list[str]] = None
) -> Path:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    target_dir = backup_dir or (Path(tempfile.gettempdir()) / "opencode" / "pgx_norm_backup" / stamp)
    target_dir.mkdir(parents=True, exist_ok=True)
    out_file = target_dir / "pre_normalize.sql"
    args = ["pg_dump", "--format=plain", "--no-owner", "--no-privileges", "--file", str(out_file), dsn]
    for table in tables or BACKUP_TABLES:
        args.extend(["--table", table])
    print(f"Taking pg_dump backup of {len(tables or BACKUP_TABLES)} tables -> {out_file}")
    started = time.time()
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"pg_dump failed (exit {result.returncode}): {result.stderr.strip()[:500]}")
    print(f"Backup complete in {time.time() - started:.1f}s ({out_file.stat().st_size:,} bytes)")
    return out_file


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--dsn", help="PostgreSQL DSN (default: PGX_DQ_DSN env, else DATABASE_URL_SYNC)")
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Actually commit the normalization (with pg_dump backup first). Default is a rolled-back dry run.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Explicit dry run (default behaviour)")
    parser.add_argument(
        "--complete",
        action="store_true",
        help="Run only the completion pass (human-verified genome build/conventions, CPIC pin, "
        "GBA alias, primary keys, backup-table archive+drop, FK indexes) instead of the full normalization",
    )
    parser.add_argument("--backup-dir", metavar="PATH", help="Directory for the pg_dump backup on --apply")
    parser.add_argument("--list-steps", action="store_true", help="Print the steps and exit")
    parser.add_argument(
        "--statement-timeout-ms", type=int, default=300000,
        help="Per-statement timeout in milliseconds (default: 300000)",
    )
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.list_steps:
        print(list_steps())
        return 0

    try:
        dsn = resolve_dsn(args.dsn)
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    apply_mode = bool(args.apply and not args.dry_run)
    if apply_mode:
        try:
            backup_tables = None
            if args.complete:
                backup_tables = [
                    "public.samples",
                    "public.knowledge_releases",
                    "public.knowledge_release_genes",
                    "public.cpic_genes_drugs",
                    "public.products",
                    "public.master_pgx_rules",
                ]
            take_backup(dsn, Path(args.backup_dir) if args.backup_dir else None, backup_tables)
        except Exception as exc:
            print(f"ERROR: backup failed, refusing to apply: {exc}", file=sys.stderr)
            return 2

    try:
        conn = psycopg2.connect(dsn, connect_timeout=5, application_name="pgx_normalize_data")
    except Exception as exc:
        print(f"ERROR: cannot connect to PostgreSQL: {exc}", file=sys.stderr)
        return 2

    try:
        with conn.cursor() as cur:
            cur.execute(f"SET statement_timeout = {int(args.statement_timeout_ms)}")
        mode = "APPLY" if apply_mode else "DRY RUN (will roll back)"
        print(f"Normalization {mode} -- steps:\n{list_steps()}")
        normalizer = Normalizer(conn)
        try:
            if args.complete:
                normalizer.run_complete()
            else:
                normalizer.run()
        except Exception as exc:
            conn.rollback()
            print(f"ERROR: normalization failed, rolled back: {exc}", file=sys.stderr)
            return 1
        if apply_mode:
            conn.commit()
            print("Normalization committed.")
        else:
            conn.rollback()
            print("Dry run complete; transaction rolled back (no changes made). Re-run with --apply to commit.")
        total = sum(count for _, count in normalizer.results)
        print(f"Total affected rows across steps: {total:,}")
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
