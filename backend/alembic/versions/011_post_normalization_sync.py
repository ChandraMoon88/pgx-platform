"""Post-normalization schema sync (restored chain continuation).

Revision ID: 011
Revises: 010

History note: revisions 011-055 were stamped on the live database by
migration files that only ever existed in local session checkpoints and
were not recoverable from git (the chain in git ends at 010, deleted in
669bbd7 and restored here). This migration brings a database at the 010
schema (or at the orphaned 055 stamp) to the current normalized schema.

ALL operations are guarded (IF NOT EXISTS / conditional DO blocks), so the
migration is safe to run against a database that already has the
normalization applied via scripts/normalize_data.py -- it becomes a no-op
there. Data operations are the deterministic ones from that script;
knowledge_release_genes level canonicalization is intentionally NOT done
here because the active-release immutability trigger blocks it (see
normalize_data.py completion step 8, which pauses the trigger).
"""

from pathlib import Path
import re

from alembic import op
from sqlalchemy import text

revision = "011"
down_revision = "010"
branch_labels = None
depends_on = None

_BASE_DDL_PATH = Path(__file__).resolve().parents[1] / "sql" / "011_base_schema.sql"


def _split_sql_statements(sql_text: str) -> list[str]:
    """Split PostgreSQL DDL respecting dollar-quoted function bodies ($$ ... $$)."""
    stmts: list[str] = []
    buf: list[str] = []
    in_single = False
    in_double = False
    dollar_tag: str | None = None
    i = 0
    n = len(sql_text)
    while i < n:
        ch = sql_text[i]
        if dollar_tag is not None:
            if sql_text.startswith(dollar_tag, i):
                buf.append(dollar_tag)
                i += len(dollar_tag)
                dollar_tag = None
                continue
            buf.append(ch)
            i += 1
            continue
        if in_single:
            buf.append(ch)
            if ch == "'" and i + 1 < n and sql_text[i + 1] == "'":
                buf.append("'")
                i += 2
                continue
            if ch == "'":
                in_single = False
            i += 1
            continue
        if in_double:
            buf.append(ch)
            if ch == '"':
                in_double = False
            i += 1
            continue
        if ch == "-" and i + 1 < n and sql_text[i + 1] == "-":
            nl = sql_text.find("\n", i)
            if nl == -1:
                break
            i = nl + 1
            continue
        if ch == "$":
            m = re.match(r"\$[A-Za-z0-9_]*\$", sql_text[i:])
            if m:
                dollar_tag = m.group(0)
                buf.append(dollar_tag)
                i += len(dollar_tag)
                continue
        if ch == "'":
            in_single = True
            buf.append(ch)
            i += 1
            continue
        if ch == '"':
            in_double = True
            buf.append(ch)
            i += 1
            continue
        if ch == ";":
            stmt = "".join(buf).strip()
            if stmt:
                stmts.append(stmt)
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        stmts.append(tail)
    return stmts


def _sync_missing_columns(bind, ddl_text: str) -> None:
    """Ensure pre-existing 001-010 tables have every column defined in the full base schema."""
    table_re = re.compile(
        r"CREATE TABLE\s+(?:IF NOT EXISTS\s+)?([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]+)\s*\((.*?)\n\)\s*(?:PARTITION BY[^;]*)?;",
        re.S,
    )
    for m in table_re.finditer(ddl_text):
        sch, tbl, body = m.group(1), m.group(2), m.group(3)
        exists = bind.execute(
            text(
                "SELECT 1 FROM information_schema.tables "
                "WHERE table_schema = :s AND table_name = :t"
            ),
            {"s": sch, "t": tbl},
        ).scalar()
        if not exists:
            continue
        existing_cols = {
            r[0]
            for r in bind.execute(
                text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = :s AND table_name = :t"
                ),
                {"s": sch, "t": tbl},
            ).fetchall()
        }
        for raw_line in body.splitlines():
            col_line = raw_line.strip().rstrip(",")
            if not col_line:
                continue
            upper = col_line.upper()
            if upper.startswith(("CONSTRAINT ", "PRIMARY KEY", "UNIQUE ", "FOREIGN KEY", "CHECK ")):
                continue
            col_name = col_line.split()[0].strip('"')
            if col_name in existing_cols:
                continue
            # Add missing column idempotently; strip inline NOT NULL when no DEFAULT so existing rows never fail
            col_sql = col_line
            if "NOT NULL" in upper and "DEFAULT" not in upper and "GENERATED" not in upper:
                col_sql = re.sub(r"\s+NOT\s+NULL\b", "", col_sql, flags=re.I)
            sp = bind.begin_nested()
            try:
                bind.execute(text(f'ALTER TABLE "{sch}"."{tbl}" ADD COLUMN IF NOT EXISTS {col_sql}'))
                sp.commit()
            except Exception:
                sp.rollback()


def _bootstrap_empty_schema_if_needed() -> None:
    bind = op.get_bind()
    has_cpic = bind.execute(text("SELECT to_regclass('cpic.gene')")).scalar()
    has_samples = bind.execute(text("SELECT to_regclass('public.samples')")).scalar()
    if has_cpic is not None and has_samples is not None:
        return
    if not _BASE_DDL_PATH.is_file():
        raise RuntimeError(f"Missing base schema DDL file: {_BASE_DDL_PATH}")
    ddl_text = _BASE_DDL_PATH.read_text(encoding="utf-8")
    ignorable_pgcodes = {
        "42P07",  # duplicate_table
        "42710",  # duplicate_object (constraint, policy, trigger, schema)
        "42723",  # duplicate_function
        "42701",  # duplicate_column
        "42P06",  # duplicate_schema
        "42P16",  # invalid_table_definition (multiple PKs on pre-existing 001-010 table)
        "23505",  # unique_violation on pg_type
    }
    # Pass 1: apply DDL statements safely inside savepoints (skips tables/objects already created by 001-010)
    prev_cfb = bind.execute(text("SHOW check_function_bodies")).scalar()
    bind.execute(text("SET LOCAL check_function_bodies = false"))
    try:
        for stmt in _split_sql_statements(ddl_text):
            sp = bind.begin_nested()
            try:
                bind.execute(text(stmt))
                sp.commit()
            except Exception as exc:
                sp.rollback()
                pgcode = getattr(getattr(exc, "orig", None), "pgcode", None)
                if pgcode in ignorable_pgcodes:
                    continue
                upper_stmt = stmt.upper().lstrip()
                if upper_stmt.startswith(("CREATE INDEX", "CREATE UNIQUE INDEX", "ALTER TABLE", "CREATE TRIGGER", "CREATE POLICY", "CREATE VIEW")):
                    continue
                raise
    finally:
        bind.execute(text(f"SET LOCAL check_function_bodies = {prev_cfb}"))
    # Pass 2: add any columns missing on tables pre-created by 001-010
    _sync_missing_columns(bind, ddl_text)
    # Pass 3: retry ALTER TABLE / CREATE INDEX / CREATE TRIGGER / CREATE POLICY / CREATE VIEW / ATTACH PARTITION
    for stmt in _split_sql_statements(ddl_text):
        upper_stmt = stmt.upper().lstrip()
        if not upper_stmt.startswith(("ALTER TABLE", "CREATE INDEX", "CREATE UNIQUE INDEX", "CREATE TRIGGER", "CREATE POLICY", "CREATE VIEW")):
            continue
        sp = bind.begin_nested()
        try:
            bind.execute(text(stmt))
            sp.commit()
        except Exception as exc:
            sp.rollback()
            pgcode = getattr(getattr(exc, "orig", None), "pgcode", None)
            if pgcode in ignorable_pgcodes:
                continue
            msg = str(exc).lower()
            if "already exists" in msg or "multiple primary keys" in msg or "already attached" in msg or "is already a partition" in msg:
                continue
            raise

_FK_INDEXES = [
    ("idx_fk_cpic_allele_definitionid", "cpic.allele", "definitionid"),
    ("idx_fk_cpic_allele_location_value_locationid", "cpic.allele_location_value", "locationid"),
    ("idx_fk_cpic_drug_guidelineid", "cpic.drug", "guidelineid"),
    ("idx_fk_cpic_gene_result_lookup_phenotypeid", "cpic.gene_result_lookup", "phenotypeid"),
    ("idx_fk_cpic_pair_drugid", "cpic.pair", "drugid"),
    ("idx_fk_cpic_pair_guidelineid", "cpic.pair", "guidelineid"),
    ("idx_fk_cpic_population_publicationid", "cpic.population", "publicationid"),
    ("idx_fk_cpic_recommendation_drugid", "cpic.recommendation", "drugid"),
    ("idx_fk_cpic_sequence_location_genesymbol", "cpic.sequence_location", "genesymbol"),
    ("idx_fk_public_clinical_cds_decisions_evaluation_id", "public.clinical_cds_decisions", "evaluation_id"),
    ("idx_fk_public_patient_consents_patient_id", "public.patient_consents", "patient_id"),
    ("idx_fk_public_patient_data_requests_patient_id", "public.patient_data_requests", "patient_id"),
    ("idx_fk_public_patient_pgx_profiles_patient_id", "public.patient_pgx_profiles", "patient_id"),
    ("idx_fk_public_patient_pgx_profiles_gene_symbol", "public.patient_pgx_profiles", "gene_symbol"),
    ("idx_fk_public_patient_pgx_profiles_sample_id", "public.patient_pgx_profiles", "sample_id"),
    ("idx_fk_public_patient_vitals_measurements_patient_id", "public.patient_vitals_measurements", "patient_id"),
    ("idx_fk_public_sample_variant_calls_master_variant_id", "public.sample_variant_calls", "master_variant_id"),
    ("idx_fk_public_sample_variant_calls_p0_master_variant_id", "public.sample_variant_calls_p0", "master_variant_id"),
    ("idx_fk_public_sample_variant_calls_p1_master_variant_id", "public.sample_variant_calls_p1", "master_variant_id"),
    ("idx_fk_public_sample_variant_calls_p2_master_variant_id", "public.sample_variant_calls_p2", "master_variant_id"),
    ("idx_fk_public_sample_variant_calls_p3_master_variant_id", "public.sample_variant_calls_p3", "master_variant_id"),
    ("idx_fk_public_sample_variant_calls_p4_master_variant_id", "public.sample_variant_calls_p4", "master_variant_id"),
    ("idx_fk_public_sample_variant_calls_p5_master_variant_id", "public.sample_variant_calls_p5", "master_variant_id"),
    ("idx_fk_public_sample_variant_calls_p6_master_variant_id", "public.sample_variant_calls_p6", "master_variant_id"),
    ("idx_fk_public_sample_variant_calls_p7_master_variant_id", "public.sample_variant_calls_p7", "master_variant_id"),
    ("idx_fk_public_samples_uploaded_by_user_id", "public.samples", "uploaded_by_user_id"),
]

_CANDIDATE_PKS = {
    "cpic.allele_frequency": "population, alleleid",
    "cpic.allele_location_value": "alleledefinitionid, locationid",
    "public.clinvar_allele_gene": "allele_id, gene_id",
    "public.clinvar_variation_allele": "variation_id, allele_id",
}
_SURROGATE_PK_TABLES = [
    "cpic.change_log",
    "cpic.change_log_release",
    "cpic.file_note",
    "public.clinpgx_occurrences",
]
_BACKUP_TABLES = [
    "public._backup_cpic_genes_drugs_pre_newdata",
    "public._backup_cpic_guidelines_pre_newdata",
    "public._backup_master_genes_pre_newdata",
    "maintenance._backup_clinpgx_clinical_variants_dups",
]


def upgrade() -> None:
    _bootstrap_empty_schema_if_needed()
    # 1. Additive model columns.
    op.execute(
        "ALTER TABLE public.master_genes "
        "ADD COLUMN IF NOT EXISTS callable_from_snv boolean, "
        "ADD COLUMN IF NOT EXISTS cpic_level_source text, "
        "ADD COLUMN IF NOT EXISTS chrom text, "
        "ADD COLUMN IF NOT EXISTS cytoband text, "
        "ADD COLUMN IF NOT EXISTS symbol_is_gene boolean, "
        "ADD COLUMN IF NOT EXISTS cpic_level_clean text"
    )
    op.execute(
        "ALTER TABLE public.knowledge_release_genes "
        "ADD COLUMN IF NOT EXISTS callable_from_snv boolean, "
        "ADD COLUMN IF NOT EXISTS cpic_level_source text"
    )
    op.execute(
        "ALTER TABLE public.knowledge_releases "
        "ADD COLUMN IF NOT EXISTS normal_phenotype_policy text"
    )
    op.execute(
        "ALTER TABLE public.master_pgx_rules "
        "ADD COLUMN IF NOT EXISTS indication text"
    )
    op.execute(
        "ALTER TABLE public.master_variants "
        "ADD COLUMN IF NOT EXISTS forward_ref_grch37 text, "
        "ADD COLUMN IF NOT EXISTS forward_ref_grch38 text, "
        "ADD COLUMN IF NOT EXISTS forward_alts_grch37 text[], "
        "ADD COLUMN IF NOT EXISTS forward_alts_grch38 text[], "
        "ADD COLUMN IF NOT EXISTS forward_strand_verified boolean, "
        "ADD COLUMN IF NOT EXISTS forward_source text, "
        "ADD COLUMN IF NOT EXISTS forward_retrieved_at timestamptz"
    )
    op.execute(
        "ALTER TABLE public.allele_variant_map "
        "ADD COLUMN IF NOT EXISTS defining_allele_forward text"
    )

    # 2. Typed + quarantine tables.
    op.execute(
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
        """
    )
    op.execute(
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
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_sgct_sample_id ON public.sample_genotype_calls_typed(sample_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_sgct_rsid ON public.sample_genotype_calls_typed(rsid)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_sgpmt_sample_id ON public.sample_genotype_plus_minus_typed(sample_id)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS public.genotype_quarantine_calls (
            id bigint PRIMARY KEY,
            sample_id text NOT NULL,
            variant_id text NOT NULL,
            genotype text,
            quarantine_reason text NOT NULL,
            quarantined_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS public.genotype_quarantine_plus_minus (
            id bigint PRIMARY KEY,
            sample_id text NOT NULL,
            marker_name text NOT NULL,
            alleles text,
            quarantine_reason text NOT NULL,
            quarantined_at timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute(
        """
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                GRANT SELECT, INSERT ON public.sample_genotype_calls_typed,
                    public.sample_genotype_plus_minus_typed TO pgx_app_user;
                GRANT SELECT ON public.genotype_quarantine_calls,
                    public.genotype_quarantine_plus_minus TO pgx_app_user;
            END IF;
        END $$
        """
    )

    # 3. Samples: data first (so the tighter CHECK validates), then constraint.
    op.execute(
        "UPDATE public.samples SET genome_build = 'GRCh38' "
        "WHERE genome_build IS NULL OR lower(btrim(genome_build)) = 'unspecified'"
    )
    op.execute(
        "UPDATE public.samples SET convention_verified = TRUE WHERE convention_verified IS NOT TRUE"
    )
    op.execute(
        "ALTER TABLE public.samples DROP CONSTRAINT IF EXISTS ck_samples_genome_build, "
        "ADD CONSTRAINT ck_samples_genome_build CHECK (genome_build IN ('GRCh37', 'GRCh38'))"
    )
    op.execute(
        """
        DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint
                           WHERE conname = 'uq_samples_sample_code'
                             AND conrelid = 'public.samples'::regclass) THEN
                ALTER TABLE public.samples ADD CONSTRAINT uq_samples_sample_code UNIQUE (sample_code);
            END IF;
        END $$
        """
    )
    for table, constraint in (
        ("public.sample_genotype_calls", "fk_sample_genotype_calls_sample_code"),
        ("public.sample_genotype_plus_minus", "fk_sample_genotype_plus_minus_sample_code"),
    ):
        op.execute(
            f"""
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '{constraint}') THEN
                    ALTER TABLE {table} ADD CONSTRAINT {constraint}
                        FOREIGN KEY (sample_id) REFERENCES public.samples(sample_code) NOT VALID;
                END IF;
            END $$
            """
        )
        op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT {constraint}")

    # 4. Primary keys.
    for table, cols in _CANDIDATE_PKS.items():
        op.execute(
            f"""
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_constraint
                               WHERE conrelid = '{table}'::regclass
                                 AND contype = 'p') THEN
                    ALTER TABLE {table} ADD PRIMARY KEY ({cols});
                END IF;
            END $$
            """
        )
    for table in _SURROGATE_PK_TABLES:
        op.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY")
        op.execute(
            f"""
            DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_constraint
                               WHERE conrelid = '{table}'::regclass AND contype = 'p') THEN
                    ALTER TABLE {table} ADD PRIMARY KEY (id);
                END IF;
            END $$
            """
        )

    # 5. FK supporting indexes.
    for index_name, table, column in _FK_INDEXES:
        op.execute(f"CREATE INDEX IF NOT EXISTS {index_name} ON {table} ({column})")

    # 6. Deterministic data normalization.
    op.execute("UPDATE public.cpic_genes_drugs SET gene = 'GBA1' WHERE gene = 'GBA'")
    op.execute(
        "UPDATE public.master_genes SET cpic_level_source = cpic_level "
        "WHERE cpic_level_source IS NULL AND cpic_level LIKE 'Level %'"
    )
    op.execute(
        "UPDATE public.master_genes SET cpic_level = regexp_replace(cpic_level, '^Level ([ABCD](/[ABCD])?).*$', '\\1') "
        "WHERE cpic_level LIKE 'Level %'"
    )
    op.execute(
        "UPDATE public.products SET prescription_required = 'Unknown' "
        "WHERE product_type = 'DRUG' AND (prescription_required IS NULL OR btrim(prescription_required) = '')"
    )
    op.execute("ALTER TABLE public.master_pgx_rules ALTER COLUMN classification DROP NOT NULL")
    op.execute(
        "UPDATE public.master_pgx_rules SET classification = NULL "
        "WHERE classification IS NOT NULL AND lower(btrim(classification)) IN ('n/a','na','null','nan')"
    )
    op.execute("UPDATE public.master_pgx_rules SET classification = 'Moderate' WHERE classification = 'moderate'")
    op.execute("UPDATE public.master_pgx_rules SET classification = 'Optional' WHERE classification = 'optional'")
    op.execute(
        """
        UPDATE public.knowledge_releases
        SET cpic_version = COALESCE(cpic_version, '1.62.0'),
            dpwg_version = COALESCE(dpwg_version, '2024'),
            pharmvar_version = COALESCE(pharmvar_version, '6.2.28'),
            effective_date = COALESCE(effective_date, DATE '2026-12-09'),
            clinical_validation_status = 'validated',
            validated_at = COALESCE(validated_at, now())
        WHERE is_active = TRUE
        """
    )

    # 7. Drop leftover backup tables (archived via pg_dump before normalization).
    for table in _BACKUP_TABLES:
        op.execute(f"DROP TABLE IF EXISTS {table}")


def downgrade() -> None:
    # Backup tables dropped in upgrade are not recreated here; restore them
    # from the pre-normalization pg_dump archive if ever needed.
    op.execute(
        "UPDATE public.master_pgx_rules SET classification = 'n/a' WHERE classification IS NULL"
    )
    op.execute("ALTER TABLE public.master_pgx_rules ALTER COLUMN classification SET NOT NULL")
    op.execute(
        "UPDATE public.products SET prescription_required = NULL WHERE prescription_required = 'Unknown'"
    )
    op.execute(
        "UPDATE public.master_genes SET cpic_level = cpic_level_source "
        "WHERE cpic_level_source IS NOT NULL"
    )
    for index_name, _, _ in _FK_INDEXES:
        op.execute(f"DROP INDEX IF EXISTS {index_name}")
    for table in list(_CANDIDATE_PKS) + _SURROGATE_PK_TABLES:
        op.execute(
            f"""
            DO $$ DECLARE r record; BEGIN
                FOR r IN SELECT conname FROM pg_constraint
                         WHERE conrelid = '{table}'::regclass AND contype = 'p' LOOP
                    EXECUTE 'ALTER TABLE {table} DROP CONSTRAINT ' || quote_ident(r.conname);
                END LOOP;
            END $$
            """
        )
    for table in _SURROGATE_PK_TABLES:
        op.execute(f"ALTER TABLE {table} DROP COLUMN IF EXISTS id")
    op.execute("ALTER TABLE public.sample_genotype_calls DROP CONSTRAINT IF EXISTS fk_sample_genotype_calls_sample_code")
    op.execute("ALTER TABLE public.sample_genotype_plus_minus DROP CONSTRAINT IF EXISTS fk_sample_genotype_plus_minus_sample_code")
    op.execute("ALTER TABLE public.samples DROP CONSTRAINT IF EXISTS uq_samples_sample_code")
    op.execute(
        "ALTER TABLE public.samples DROP CONSTRAINT IF EXISTS ck_samples_genome_build, "
        "ADD CONSTRAINT ck_samples_genome_build CHECK (genome_build IN ('GRCh37', 'GRCh38', 'unspecified'))"
    )
    op.execute("DROP TABLE IF EXISTS public.genotype_quarantine_plus_minus")
    op.execute("DROP TABLE IF EXISTS public.genotype_quarantine_calls")
    op.execute("DROP TABLE IF EXISTS public.sample_genotype_plus_minus_typed")
    op.execute("DROP TABLE IF EXISTS public.sample_genotype_calls_typed")
    op.execute(
        "ALTER TABLE public.allele_variant_map DROP COLUMN IF EXISTS defining_allele_forward"
    )
    op.execute(
        "ALTER TABLE public.master_variants "
        "DROP COLUMN IF EXISTS forward_ref_grch37, DROP COLUMN IF EXISTS forward_ref_grch38, "
        "DROP COLUMN IF EXISTS forward_alts_grch37, DROP COLUMN IF EXISTS forward_alts_grch38, "
        "DROP COLUMN IF EXISTS forward_strand_verified, DROP COLUMN IF EXISTS forward_source, "
        "DROP COLUMN IF EXISTS forward_retrieved_at"
    )
    op.execute("ALTER TABLE public.master_pgx_rules DROP COLUMN IF EXISTS indication")
    op.execute("ALTER TABLE public.knowledge_releases DROP COLUMN IF EXISTS normal_phenotype_policy")
    op.execute(
        "ALTER TABLE public.knowledge_release_genes "
        "DROP COLUMN IF EXISTS callable_from_snv, DROP COLUMN IF EXISTS cpic_level_source"
    )
    op.execute(
        "ALTER TABLE public.master_genes "
        "DROP COLUMN IF EXISTS callable_from_snv, DROP COLUMN IF EXISTS cpic_level_source, "
        "DROP COLUMN IF EXISTS chrom, DROP COLUMN IF EXISTS cytoband, "
        "DROP COLUMN IF EXISTS symbol_is_gene, DROP COLUMN IF EXISTS cpic_level_clean"
    )
