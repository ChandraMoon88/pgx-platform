"""Consolidate cpic and maintenance schemas into public with cpic_ prefix and relational FKs.

Revision ID: 019
Revises: 018

Moves all 25 tables, 11 views, 4 sequences, and 6 functions from schema `cpic`
into schema `public` with a `cpic_` prefix (keeping `cpic_id` sequence name
without doubling the prefix), updates function bodies to reference
`public.cpic_*` with pinned `search_path`, drops the now-empty `cpic` and
`maintenance` schemas with RESTRICT, preserves least-privilege SELECT grants,
and adds verified non-breaking foreign keys across the unified schema.
"""

from alembic import op

revision = "019"
down_revision = "018"
branch_labels = None
depends_on = None

CPIC_TABLES = (
    "allele",
    "allele_definition",
    "allele_frequency",
    "allele_location_value",
    "change_log",
    "change_log_release",
    "drug",
    "file_artifact",
    "file_artifact_history",
    "file_note",
    "flyway_schema_history",
    "gene",
    "gene_result",
    "gene_result_diplotype",
    "gene_result_lookup",
    "guideline",
    "pair",
    "population",
    "publication",
    "publication_supplement",
    "recommendation",
    "sequence_location",
    "statistic",
    "term",
    "test_alert",
)

CPIC_VIEWS = (
    "allele_guideline_view",
    "change_log_view",
    "data_progress",
    "diplotype",
    "file_status",
    "guideline_summary_view",
    "pair_view",
    "population_frequency_view",
    "recommendation_alleles_view",
    "recommendation_view",
    "test_alert_view",
)

# (old_name_in_cpic, new_name_in_public)
CPIC_SEQUENCES = (
    ("cpic_id", "cpic_id"),
    ("change_log_id_seq", "cpic_change_log_id_seq"),
    ("change_log_release_id_seq", "cpic_change_log_release_id_seq"),
    ("file_note_id_seq", "cpic_file_note_id_seq"),
)

# (old_name, arg_types, new_name)
CPIC_FUNCTIONS = (
    ("increment_version", "", "cpic_increment_version"),
    ("change_log_lookup_release", "", "cpic_change_log_lookup_release"),
    ("clinpgx_guideline_alleles", "text", "cpic_clinpgx_guideline_alleles"),
    ("clinpgx_guideline_recommendation", "text, text", "cpic_clinpgx_guideline_recommendation"),
    ("recommendation_lookup", "text", "cpic_recommendation_lookup"),
    ("test_alert_lookup", "text", "cpic_test_alert_lookup"),
)

# (constraint_name, child_table, child_col, parent_table, parent_col, on_update, on_delete)
DIRECT_FKS = (
    # Link platform rules & CPIC lookup tables to canonical cpic_* tables
    ("fk_master_pgx_rules_cpic_guideline", "master_pgx_rules", "cpic_guideline_id", "cpic_guideline", "id", "NO ACTION", "SET NULL"),
    ("fk_master_pgx_rules_cpic_recommendation", "master_pgx_rules", "cpic_recommendation_id", "cpic_recommendation", "id", "NO ACTION", "SET NULL"),
    ("fk_cpic_guidelines_guideline_ref", "cpic_guidelines", "guideline", "cpic_guideline", "name", "CASCADE", "RESTRICT"),
    ("fk_cpic_provisional_gene", "cpic_provisional_genes_drugs", "gene", "cpic_gene", "symbol", "CASCADE", "RESTRICT"),
    ("fk_cpic_provisional_drug", "cpic_provisional_genes_drugs", "drug", "cpic_drug", "name", "CASCADE", "RESTRICT"),
    # Link PGx reference tables to master_genes & each other
    ("fk_gene_assay_limitations_gene", "gene_assay_limitations", "gene_symbol", "master_genes", "symbol", "CASCADE", "RESTRICT"),
    ("fk_gene_min_callable_set_gene", "gene_min_callable_set", "gene", "master_genes", "symbol", "CASCADE", "RESTRICT"),
    ("fk_gene_phenotype_map_gene", "gene_phenotype_map", "gene_symbol", "master_genes", "symbol", "CASCADE", "RESTRICT"),
    ("fk_pgx_gene_metadata_gene", "pgx_gene_metadata", "gene", "master_genes", "symbol", "CASCADE", "RESTRICT"),
    ("fk_pgx_panel_snp_definitions_gene", "pgx_panel_snp_definitions", "gene", "master_genes", "symbol", "CASCADE", "RESTRICT"),
    ("fk_pgx_dosage_conventions_gene", "pgx_dosage_conventions", "gene", "master_genes", "symbol", "CASCADE", "RESTRICT"),
    ("fk_pgx_dosage_conventions_rsid", "pgx_dosage_conventions", "rsid", "pgx_panel_snp_definitions", "rsid", "CASCADE", "RESTRICT"),
    ("fk_pgx_engine_guideline_rules_gene", "pgx_engine_guideline_rules", "gene", "master_genes", "symbol", "CASCADE", "RESTRICT"),
    ("fk_pgx_engine_guideline_rules_drug", "pgx_engine_guideline_rules", "drug", "pgx_drug_taxonomy", "drug", "CASCADE", "RESTRICT"),
    ("fk_pgx_phenoconversion_table_gene", "pgx_phenoconversion_table", "gene", "master_genes", "symbol", "CASCADE", "RESTRICT"),
    ("fk_pgx_drug_taxonomy_specialty", "pgx_drug_taxonomy", "specialty", "pgx_specialties_order", "specialty", "CASCADE", "RESTRICT"),
    ("fk_pgx_panel_medicines_specialty", "pgx_panel_medicines", "specialty", "pgx_specialties_order", "specialty", "CASCADE", "RESTRICT"),
)

BRIDGE_COLUMNS = (
    ("master_genes", "cpic_gene_symbol", "text", "fk_master_genes_cpic_gene", "cpic_gene", "symbol", "idx_master_genes_cpic_gene"),
    ("canonical_drugs", "cpic_drug_id", "text", "fk_canonical_drugs_cpic_drug", "cpic_drug", "drugid", "idx_canonical_drugs_cpic_drug"),
    ("cpic_genes_drugs", "cpic_gene_symbol", "text", "fk_cpic_genes_drugs_cpic_gene", "cpic_gene", "symbol", "idx_cpic_genes_drugs_cpic_gene"),
    ("cpic_genes_drugs", "cpic_drug_id", "text", "fk_cpic_genes_drugs_cpic_drug", "cpic_drug", "drugid", "idx_cpic_genes_drugs_cpic_drug"),
    ("cpic_genes_drugs", "cpic_guideline_id", "integer", "fk_cpic_genes_drugs_cpic_guideline", "cpic_guideline", "id", "idx_cpic_genes_drugs_cpic_guideline"),
)


def _rewrite_functions_for_public() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.cpic_change_log_release') IS NOT NULL
               AND to_regprocedure('public.cpic_change_log_lookup_release()') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION public.cpic_change_log_lookup_release()
                    RETURNS trigger
                    LANGUAGE plpgsql
                    SET search_path TO 'pg_catalog', 'public'
                    AS $body$
                    begin
                        if tg_op = 'UPDATE'
                            and new.type is not distinct from old.type
                            and new.entityid is not distinct from old.entityid
                            and new.date is not distinct from old.date
                            and new.note is not distinct from old.note then
                            return new;
                        end if;

                        if tg_op = 'INSERT' and new.deployedrelease is not null then
                            return new;
                        end if;

                        select r.deployedrelease into new.deployedrelease
                        from public.cpic_change_log_release r
                        where r.type = new.type
                          and coalesce(r.entityid, '') = coalesce(new.entityid, '')
                          and r.date = new.date
                          and r.note = new.note;
                        return new;
                    end;
                    $body$
                $fn$;
            END IF;

            IF to_regprocedure('public.cpic_increment_version()') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION public.cpic_increment_version()
                    RETURNS trigger
                    LANGUAGE plpgsql
                    SET search_path TO 'pg_catalog', 'public'
                    AS $body$
                    BEGIN
                        new.version := new.version + 1;
                        return new;
                    END;
                    $body$
                $fn$;
            END IF;

            IF to_regclass('public.cpic_allele') IS NOT NULL
               AND to_regprocedure('public.cpic_clinpgx_guideline_alleles(text)') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION public.cpic_clinpgx_guideline_alleles(clinpgxdrugid text)
                    RETURNS TABLE(genesymbol text, chr text, lookupmethod text, alleles text[])
                    LANGUAGE sql
                    STABLE
                    SET search_path TO 'pg_catalog', 'public'
                    AS $body$
                    select
                        a.genesymbol,
                        g.chr,
                        g.lookupmethod,
                        array_agg(distinct a.name order by a.name) as alleles
                    from public.cpic_allele a join public.cpic_gene g on a.genesymbol = g.symbol
                    where
                        a.clinicalfunctionalstatus is not null
                      and g.lookupmethod != 'ALLELE_STATUS'
                      and a.genesymbol in (
                        select distinct jsonb_object_keys(p.lookupkey) as genes
                        from public.cpic_recommendation p
                        join public.cpic_guideline g on p.guidelineid = g.id
                        join public.cpic_drug d on p.drugid = d.drugid
                        where d.clinpgxid = clinpgxdrugid
                    )
                    group by a.genesymbol, g.chr, g.lookupmethod
                    union all
                    select
                        g.symbol as genesymbol,
                        g.chr,
                        g.lookupmethod,
                        array_agg(distinct a.value order by a.value) as alleles
                    from
                        public.cpic_recommendation r
                            join public.cpic_drug d on r.drugid = d.drugid,
                        jsonb_each_text(r.lookupkey) a
                            join public.cpic_gene g on (a.key = g.symbol)
                    where
                        r.allelestatus is not null
                      and g.lookupmethod = 'ALLELE_STATUS'
                      and d.clinpgxid = clinpgxdrugid
                      and upper(a.value) != 'NO RESULT'
                    group by g.symbol, g.chr, g.lookupmethod
                    $body$
                $fn$;
            END IF;

            IF to_regclass('public.cpic_diplotype') IS NOT NULL
               AND to_regprocedure('public.cpic_clinpgx_guideline_recommendation(text, text)') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION public.cpic_clinpgx_guideline_recommendation(clinpgxdrugid text, lookupkeyarg text)
                    RETURNS TABLE(drugname text, recommendationid integer, implications jsonb, drugrecommendation text, classification text, phenotypes jsonb, activityscore jsonb, allelestatus jsonb, population text, comments text)
                    LANGUAGE sql
                    STABLE
                    SET search_path TO 'pg_catalog', 'public'
                    AS $body$
                    select
                        d.name as drugname,
                        r.id as recommendationid,
                        r.implications,
                        r.drugrecommendation,
                        r.classification,
                        r.phenotypes,
                        r.activityscore,
                        r.allelestatus,
                        r.population,
                        r.comments
                    from public.cpic_recommendation r
                    join public.cpic_drug d on r.drugid = d.drugid
                    join public.cpic_guideline g on r.guidelineid = g.id
                    where lookupkey <@ (
                        select jsonb_object_agg(a.key, coalesce(d.lookupkey -> a.key, a.value)) as lookup
                        from
                            json_each(lookupkeyArg::json) a
                                left join public.cpic_diplotype d on (d.diplotypekey = jsonb_build_object(a.key, a.value))
                    )
                      and d.clinpgxid = clinpgxdrugid
                    $body$
                $fn$;
            END IF;

            IF to_regclass('public.cpic_recommendation_view') IS NOT NULL
               AND to_regprocedure('public.cpic_recommendation_lookup(text)') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION public.cpic_recommendation_lookup(diplotypelookup text)
                    RETURNS SETOF public.cpic_recommendation_view
                    LANGUAGE sql
                    STABLE SECURITY DEFINER
                    SET search_path TO 'pg_catalog', 'public'
                    AS $body$
                    select * from public.cpic_recommendation_view where lookupkey <@ (
                        select jsonb_object_agg(key, value) as lookupkey
                        from (select lookupkey from public.cpic_diplotype where diplotypekey <@ diplotypelookup::jsonb) x,
                            json_each(x.lookupkey)
                    )
                    $body$
                $fn$;
            END IF;

            IF to_regclass('public.cpic_test_alert_view') IS NOT NULL
               AND to_regprocedure('public.cpic_test_alert_lookup(text)') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION public.cpic_test_alert_lookup(lookup text)
                    RETURNS SETOF public.cpic_test_alert_view
                    LANGUAGE sql
                    STABLE SECURITY DEFINER
                    SET search_path TO 'pg_catalog', 'public'
                    AS $body$
                    select * from public.cpic_test_alert_view where lookupkey <@ (
                        select jsonb_object_agg(key, value) as lookupkey
                        from (select lookupkey from public.cpic_diplotype where diplotypekey <@ lookup::jsonb) x,
                            json_each(x.lookupkey)
                    )
                    $body$
                $fn$;
            END IF;
        END
        $$;
        """
    )


def upgrade() -> None:
    # 1. Move & rename cpic tables into public with cpic_ prefix
    for tbl in CPIC_TABLES:
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('cpic.{tbl}') IS NOT NULL AND to_regclass('public.cpic_{tbl}') IS NULL THEN
                    ALTER TABLE cpic.{tbl} SET SCHEMA public;
                    ALTER TABLE public.{tbl} RENAME TO cpic_{tbl};
                END IF;
            END
            $$;
            """
        )

    # 2. Move & rename cpic views into public with cpic_ prefix
    for view in CPIC_VIEWS:
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('cpic.{view}') IS NOT NULL AND to_regclass('public.cpic_{view}') IS NULL THEN
                    ALTER VIEW cpic.{view} SET SCHEMA public;
                    ALTER VIEW public.{view} RENAME TO cpic_{view};
                END IF;
            END
            $$;
            """
        )

    # 3. Move & rename cpic sequences into public
    for old_seq, new_seq in CPIC_SEQUENCES:
        rename_stmt = (
            f"ALTER SEQUENCE public.{old_seq} RENAME TO {new_seq};"
            if old_seq != new_seq
            else ""
        )
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('cpic.{old_seq}') IS NOT NULL AND to_regclass('public.{new_seq}') IS NULL THEN
                    ALTER SEQUENCE cpic.{old_seq} SET SCHEMA public;
                    {rename_stmt}
                END IF;
            END
            $$;
            """
        )

    # 4. Move & rename cpic functions into public
    for old_fn, args, new_fn in CPIC_FUNCTIONS:
        sig_old = f"cpic.{old_fn}({args})"
        sig_moved = f"public.{old_fn}({args})"
        sig_new = f"public.{new_fn}({args})"
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regprocedure('{sig_old}') IS NOT NULL AND to_regprocedure('{sig_new}') IS NULL THEN
                    ALTER FUNCTION {sig_old} SET SCHEMA public;
                    ALTER FUNCTION {sig_moved} RENAME TO {new_fn};
                END IF;
            END
            $$;
            """
        )

    # 5. Rewrite function bodies to reference public.cpic_* with explicit search_path
    _rewrite_functions_for_public()

    # 6. Drop cpic and maintenance schemas ONLY if completely empty (RESTRICT)
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'cpic') THEN
                DROP SCHEMA cpic RESTRICT;
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'maintenance') THEN
                DROP SCHEMA maintenance RESTRICT;
            END IF;
        END
        $$;
        """
    )

    # 7. Ensure least-privilege SELECT grants remain on moved cpic_* tables/views
    all_cpic_rels = ", ".join(f"'{r}'" for r in [f"cpic_{t}" for t in CPIC_TABLES] + [f"cpic_{v}" for v in CPIC_VIEWS])
    op.execute(
        f"""
        DO $$
        DECLARE rel text;
        BEGIN
            FOR rel IN SELECT unnest(ARRAY[{all_cpic_rels}])
            LOOP
                IF to_regclass('public.' || rel) IS NOT NULL THEN
                    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                        EXECUTE format('GRANT SELECT ON TABLE public.%I TO pgx_app_user', rel);
                    END IF;
                    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_dq_ro') THEN
                        EXECUTE format('GRANT SELECT ON TABLE public.%I TO pgx_dq_ro', rel);
                    END IF;
                END IF;
            END LOOP;
        END
        $$;
        """
    )

    # 8. Add verified direct foreign keys (guarded by table existence, constraint check, and orphan check)
    for cname, child, child_col, parent, parent_col, on_update, on_delete in DIRECT_FKS:
        op.execute(
            f"""
            DO $$
            DECLARE orphans bigint;
            BEGIN
                IF to_regclass('public.{child}') IS NULL OR to_regclass('public.{parent}') IS NULL THEN
                    RETURN;
                END IF;
                IF EXISTS (
                    SELECT 1 FROM pg_constraint c
                    JOIN pg_class cl ON cl.oid = c.conrelid
                    JOIN pg_namespace n ON n.oid = cl.relnamespace
                    WHERE n.nspname = 'public' AND cl.relname = '{child}' AND c.conname = '{cname}'
                ) THEN
                    RETURN;
                END IF;
                SELECT count(*) INTO orphans
                FROM public.{child} ch
                WHERE ch.{child_col} IS NOT NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM public.{parent} pa WHERE pa.{parent_col} = ch.{child_col}
                  );
                IF orphans > 0 THEN
                    RAISE EXCEPTION 'Cannot add FK % on public.%.% -> public.%.%: % orphan row(s)',
                        '{cname}', '{child}', '{child_col}', '{parent}', '{parent_col}', orphans;
                END IF;
                EXECUTE format(
                    'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.%I (%I) ON UPDATE %s ON DELETE %s',
                    '{child}', '{cname}', '{child_col}', '{parent}', '{parent_col}', '{on_update}', '{on_delete}'
                );
            END
            $$;
            """
        )

    # 9. Add nullable bridge FK columns & backfill from exact matches
    for child, col, col_type, cname, parent, parent_col, idx_name in BRIDGE_COLUMNS:
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('public.{child}') IS NULL OR to_regclass('public.{parent}') IS NULL THEN
                    RETURN;
                END IF;
                IF NOT EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = '{child}' AND column_name = '{col}'
                ) THEN
                    EXECUTE format('ALTER TABLE public.%I ADD COLUMN %I %s NULL', '{child}', '{col}', '{col_type}');
                END IF;
                IF NOT EXISTS (
                    SELECT 1 FROM pg_constraint c
                    JOIN pg_class cl ON cl.oid = c.conrelid
                    JOIN pg_namespace n ON n.oid = cl.relnamespace
                    WHERE n.nspname = 'public' AND cl.relname = '{child}' AND c.conname = '{cname}'
                ) THEN
                    EXECUTE format(
                        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.%I (%I) ON DELETE SET NULL',
                        '{child}', '{cname}', '{col}', '{parent}', '{parent_col}'
                    );
                END IF;
                IF NOT EXISTS (
                    SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = '{idx_name}'
                ) THEN
                    EXECUTE format('CREATE INDEX %I ON public.%I (%I)', '{idx_name}', '{child}', '{col}');
                END IF;
            END
            $$;
            """
        )

    # Backfill bridge columns where data exists
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.master_genes') IS NOT NULL AND to_regclass('public.cpic_gene') IS NOT NULL THEN
                UPDATE public.master_genes mg
                SET cpic_gene_symbol = cg.symbol
                FROM public.cpic_gene cg
                WHERE mg.cpic_gene_symbol IS NULL
                  AND cg.symbol = mg.symbol;
            END IF;

            IF to_regclass('public.canonical_drugs') IS NOT NULL AND to_regclass('public.cpic_drug') IS NOT NULL THEN
                UPDATE public.canonical_drugs cd
                SET cpic_drug_id = d.drugid
                FROM public.cpic_drug d
                WHERE cd.cpic_drug_id IS NULL
                  AND lower(d.name) = lower(btrim(cd.canonical_name));
            END IF;

            IF to_regclass('public.cpic_genes_drugs') IS NOT NULL AND to_regclass('public.cpic_gene') IS NOT NULL THEN
                UPDATE public.cpic_genes_drugs gd
                SET cpic_gene_symbol = cg.symbol
                FROM public.cpic_gene cg
                WHERE gd.cpic_gene_symbol IS NULL
                  AND cg.symbol = gd.gene;
            END IF;

            IF to_regclass('public.cpic_genes_drugs') IS NOT NULL AND to_regclass('public.cpic_drug') IS NOT NULL THEN
                UPDATE public.cpic_genes_drugs gd
                SET cpic_drug_id = d.drugid
                FROM public.cpic_drug d
                WHERE gd.cpic_drug_id IS NULL
                  AND lower(d.name) = lower(btrim(gd.drug));
            END IF;

            IF to_regclass('public.cpic_genes_drugs') IS NOT NULL AND to_regclass('public.cpic_guideline') IS NOT NULL THEN
                UPDATE public.cpic_genes_drugs gd
                SET cpic_guideline_id = g.id
                FROM public.cpic_guideline g
                WHERE gd.cpic_guideline_id IS NULL
                  AND gd.guideline IS NOT NULL
                  AND g.url = gd.guideline;
            END IF;
        END
        $$;
        """
    )

    # Helpful indexes on direct FK columns that lack a leading index
    for idx_name, tbl, col in (
        ("idx_master_pgx_rules_cpic_guideline_id", "master_pgx_rules", "cpic_guideline_id"),
        ("idx_master_pgx_rules_cpic_recommendation_id", "master_pgx_rules", "cpic_recommendation_id"),
        ("idx_pgx_dosage_conventions_gene", "pgx_dosage_conventions", "gene"),
        ("idx_pgx_drug_taxonomy_specialty", "pgx_drug_taxonomy", "specialty"),
        ("idx_pgx_panel_medicines_specialty", "pgx_panel_medicines", "specialty"),
    ):
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('public.{tbl}') IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = '{idx_name}') THEN
                    EXECUTE format('CREATE INDEX %I ON public.%I (%I)', '{idx_name}', '{tbl}', '{col}');
                END IF;
            END
            $$;
            """
        )


def downgrade() -> None:
    # 1. Drop helper indexes and bridge FK columns
    for idx_name in (
        "idx_master_pgx_rules_cpic_guideline_id",
        "idx_master_pgx_rules_cpic_recommendation_id",
        "idx_pgx_dosage_conventions_gene",
        "idx_pgx_drug_taxonomy_specialty",
        "idx_pgx_panel_medicines_specialty",
    ):
        op.execute(f"DROP INDEX IF EXISTS public.{idx_name}")

    for child, col, _col_type, cname, _parent, _parent_col, idx_name in BRIDGE_COLUMNS:
        op.execute(f"DROP INDEX IF EXISTS public.{idx_name}")
        op.execute(f"ALTER TABLE IF EXISTS public.{child} DROP CONSTRAINT IF EXISTS {cname}")
        op.execute(f"ALTER TABLE IF EXISTS public.{child} DROP COLUMN IF EXISTS {col}")

    # 2. Drop direct FKs
    for cname, child, *_ in DIRECT_FKS:
        op.execute(f"ALTER TABLE IF EXISTS public.{child} DROP CONSTRAINT IF EXISTS {cname}")

    # 3. Recreate cpic and maintenance schemas
    op.execute("CREATE SCHEMA IF NOT EXISTS cpic")
    op.execute("CREATE SCHEMA IF NOT EXISTS maintenance")

    # 4. Move tables, views, sequences, functions back to cpic with original names
    for tbl in CPIC_TABLES:
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('public.cpic_{tbl}') IS NOT NULL AND to_regclass('cpic.{tbl}') IS NULL THEN
                    ALTER TABLE public.cpic_{tbl} RENAME TO {tbl};
                    ALTER TABLE public.{tbl} SET SCHEMA cpic;
                END IF;
            END
            $$;
            """
        )

    for view in CPIC_VIEWS:
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('public.cpic_{view}') IS NOT NULL AND to_regclass('cpic.{view}') IS NULL THEN
                    ALTER VIEW public.cpic_{view} RENAME TO {view};
                    ALTER VIEW public.{view} SET SCHEMA cpic;
                END IF;
            END
            $$;
            """
        )

    for old_seq, new_seq in CPIC_SEQUENCES:
        rename_stmt = (
            f"ALTER SEQUENCE public.{new_seq} RENAME TO {old_seq};"
            if old_seq != new_seq
            else ""
        )
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('public.{new_seq}') IS NOT NULL AND to_regclass('cpic.{old_seq}') IS NULL THEN
                    {rename_stmt}
                    ALTER SEQUENCE public.{old_seq} SET SCHEMA cpic;
                END IF;
            END
            $$;
            """
        )

    for old_fn, args, new_fn in CPIC_FUNCTIONS:
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regprocedure('public.{new_fn}({args})') IS NOT NULL AND to_regprocedure('cpic.{old_fn}({args})') IS NULL THEN
                    ALTER FUNCTION public.{new_fn}({args}) RENAME TO {old_fn};
                    ALTER FUNCTION public.{old_fn}({args}) SET SCHEMA cpic;
                END IF;
            END
            $$;
            """
        )

    # Restore original function bodies pointing to cpic.*
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regprocedure('cpic.change_log_lookup_release()') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION cpic.change_log_lookup_release()
                    RETURNS trigger LANGUAGE plpgsql AS $body$
                    begin
                        if tg_op = 'UPDATE'
                            and new.type is not distinct from old.type
                            and new.entityid is not distinct from old.entityid
                            and new.date is not distinct from old.date
                            and new.note is not distinct from old.note then
                            return new;
                        end if;
                        if tg_op = 'INSERT' and new.deployedrelease is not null then
                            return new;
                        end if;
                        select r.deployedrelease into new.deployedrelease
                        from change_log_release r
                        where r.type = new.type
                          and coalesce(r.entityid, '') = coalesce(new.entityid, '')
                          and r.date = new.date
                          and r.note = new.note;
                        return new;
                    end;
                    $body$
                $fn$;
                ALTER FUNCTION cpic.change_log_lookup_release() RESET search_path;
            END IF;

            IF to_regprocedure('cpic.increment_version()') IS NOT NULL THEN
                ALTER FUNCTION cpic.increment_version() RESET search_path;
            END IF;

            IF to_regprocedure('cpic.clinpgx_guideline_alleles(text)') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION cpic.clinpgx_guideline_alleles(clinpgxdrugid text)
                    RETURNS TABLE(genesymbol text, chr text, lookupmethod text, alleles text[])
                    LANGUAGE sql STABLE AS $body$
                    select a.genesymbol, g.chr, g.lookupmethod, array_agg(distinct a.name order by a.name) as alleles
                    from allele a join gene g on a.genesymbol = g.symbol
                    where a.clinicalfunctionalstatus is not null and g.lookupmethod != 'ALLELE_STATUS'
                      and a.genesymbol in (
                        select distinct jsonb_object_keys(p.lookupkey) as genes
                        from recommendation p join guideline g on p.guidelineid = g.id join drug d on p.drugid = d.drugid
                        where d.clinpgxid = clinpgxdrugid
                    )
                    group by a.genesymbol, g.chr, g.lookupmethod
                    union all
                    select g.symbol as genesymbol, g.chr, g.lookupmethod, array_agg(distinct a.value order by a.value) as alleles
                    from recommendation r join drug d on r.drugid = d.drugid, jsonb_each_text(r.lookupkey) a join gene g on (a.key = g.symbol)
                    where r.allelestatus is not null and g.lookupmethod = 'ALLELE_STATUS'
                      and d.clinpgxid = clinpgxdrugid and upper(a.value) != 'NO RESULT'
                    group by g.symbol, g.chr, g.lookupmethod
                    $body$
                $fn$;
                ALTER FUNCTION cpic.clinpgx_guideline_alleles(text) RESET search_path;
            END IF;

            IF to_regprocedure('cpic.clinpgx_guideline_recommendation(text, text)') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION cpic.clinpgx_guideline_recommendation(clinpgxdrugid text, lookupkeyarg text)
                    RETURNS TABLE(drugname text, recommendationid integer, implications jsonb, drugrecommendation text, classification text, phenotypes jsonb, activityscore jsonb, allelestatus jsonb, population text, comments text)
                    LANGUAGE sql STABLE AS $body$
                    select d.name as drugname, r.id as recommendationid, r.implications, r.drugrecommendation,
                           r.classification, r.phenotypes, r.activityscore, r.allelestatus, r.population, r.comments
                    from recommendation r join drug d on r.drugid = d.drugid join guideline g on r.guidelineid = g.id
                    where lookupkey <@ (
                        select jsonb_object_agg(a.key, coalesce(d.lookupkey -> a.key, a.value)) as lookup
                        from json_each(lookupkeyArg::json) a
                        left join diplotype d on (d.diplotypekey = jsonb_build_object(a.key, a.value))
                    ) and d.clinpgxid = clinpgxdrugid
                    $body$
                $fn$;
                ALTER FUNCTION cpic.clinpgx_guideline_recommendation(text, text) RESET search_path;
            END IF;

            IF to_regprocedure('cpic.recommendation_lookup(text)') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION cpic.recommendation_lookup(diplotypelookup text)
                    RETURNS SETOF cpic.recommendation_view LANGUAGE sql STABLE SECURITY DEFINER AS $body$
                    select * from cpic.recommendation_view where lookupkey <@ (
                        select jsonb_object_agg(key, value) as lookupkey
                        from (select lookupkey from cpic.diplotype where diplotypekey <@ diplotypelookup::jsonb) x,
                            json_each(x.lookupkey)
                    )
                    $body$
                $fn$;
                ALTER FUNCTION cpic.recommendation_lookup(text) RESET search_path;
            END IF;

            IF to_regprocedure('cpic.test_alert_lookup(text)') IS NOT NULL THEN
                EXECUTE $fn$
                    CREATE OR REPLACE FUNCTION cpic.test_alert_lookup(lookup text)
                    RETURNS SETOF cpic.test_alert_view LANGUAGE sql STABLE SECURITY DEFINER AS $body$
                    select * from cpic.test_alert_view where lookupkey <@ (
                        select jsonb_object_agg(key, value) as lookupkey
                        from (select lookupkey from cpic.diplotype where diplotypekey <@ lookup::jsonb) x,
                            json_each(x.lookupkey)
                    )
                    $body$
                $fn$;
                ALTER FUNCTION cpic.test_alert_lookup(text) RESET search_path;
            END IF;

            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                GRANT USAGE ON SCHEMA cpic TO pgx_app_user;
                GRANT SELECT ON ALL TABLES IN SCHEMA cpic TO pgx_app_user;
            END IF;
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_dq_ro') THEN
                GRANT USAGE ON SCHEMA cpic, maintenance TO pgx_dq_ro;
                GRANT SELECT ON ALL TABLES IN SCHEMA cpic TO pgx_dq_ro;
            END IF;
        END
        $$;
        """
    )
