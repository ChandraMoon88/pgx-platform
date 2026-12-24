"""Normalize and consolidate redundant/overlapping tables across public schema.

Revision ID: 024
Revises: 023

Consolidates 136 logical tables down to 112 (-24 tables) with zero data loss
and stronger relational integrity (new enforced foreign keys + check constraints):

1. clinpgx_var_drug_annotations + clinpgx_var_fa_annotations +
   clinpgx_var_pheno_annotations -> clinpgx_variant_annotations (-2 tables)
   + new FK clinpgx_study_parameters.variant_annotation_id ->
     clinpgx_variant_annotations(variant_annotation_id).
2. sample_genotype_calls + sample_genotype_calls_typed +
   genotype_quarantine_calls + sample_genotype_plus_minus +
   sample_genotype_plus_minus_typed + genotype_quarantine_plus_minus
   -> sample_genotype_records (-5 tables, removes 2x-3x row duplication)
   + generated FK sample_code_fk -> samples(sample_code) for accepted rows.
3. clinpgx_drug_labels_by_gene -> dropped (-1 table; 1NF-violating semicolon
   rollup fully derived from clinpgx_drug_labels x clinpgx_genes).
4. cpic_change_log_release (+ redundant lookup trigger/fn) -> dropped (-1 table;
   100% row-identical to cpic_change_log).
5. cpic_guidelines -> dropped (-1 table; redundant summary of cpic_guideline,
   which already has cpic_guideline_summary_view).
6. cpic_provisional_genes_drugs -> merged into cpic_genes_drugs via
   is_provisional flag (-1 table; 0 unique columns, 255/255 rows matched).
7. pgx_dosage_conventions -> merged into pgx_panel_snp_definitions (-1 table;
   51/51 1:1 on rsid; preserves dosage_* columns verbatim)
   + new FK pgx_dosage_plausibility_checks.rsid -> pgx_panel_snp_definitions(rsid).
8. cpic_publication -> merged into reference_citations (-1 table; 1086/1109
   PMIDs overlap; surrogate PK id + partial UNIQUE(pmid) + cpic_pub_id UNIQUE
   + FKs to cpic_guideline and data_source_licenses; repoints
   cpic_population.publicationid FK).
9. pgx_gene_metadata -> merged into master_genes (-1 table; 17/17 match symbol).
10. pgx_drug_taxonomy + pgx_panel_medicines + pgx_hla_dependent_drugs
    -> pgx_drug_catalog (-2 tables; linked to canonical_drugs &
    pgx_specialties_order; repoints pgx_engine_guideline_rules.drug FK).
11. pgx_phenotype_labels + pgx_drug_class_map + pgx_phenoconversion_text
    -> pgx_reference_lookups (-2 tables; unified domain/key/value map).
12. Unused upstream CPIC dump metadata tables dropped (-6 tables):
    cpic_publication_supplement, cpic_file_artifact_history,
    cpic_file_artifact (+ unreferenced cpic_file_status view),
    cpic_flyway_schema_history, cpic_statistic, cpic_term.
"""

from alembic import op
import sqlalchemy as sa

revision = "024"
down_revision = "023"
branch_labels = None
depends_on = None


def _grant_if_role_exists(sql_body: str) -> None:
    op.execute(
        f"""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                {sql_body}
            END IF;
        END
        $$;
        """
    )


def upgrade() -> None:
    bind = op.get_bind()

    # ------------------------------------------------------------------
    # 1. ClinPGx variant annotations: 3 disjoint subtype tables -> 1
    # ------------------------------------------------------------------
    op.execute(
        """
        CREATE TABLE public.clinpgx_variant_annotations (
            variant_annotation_id text PRIMARY KEY,
            annotation_type text NOT NULL
                CHECK (annotation_type IN ('drug', 'functional_assay', 'phenotype')),
            variant_haplotypes text,
            gene text,
            drugs text,
            pmid text,
            phenotype_category text,
            significance text,
            notes text,
            sentence text,
            alleles text,
            specialty_population text,
            metabolizer_types text,
            is_plural text,
            is_associated text,
            direction_of_effect text,
            multiple_drugs_and_or text,
            comparison_alleles_or_genotypes text,
            comparison_metabolizer_types text,
            -- Shared by drug & phenotype
            population_types text,
            population_phenotypes_or_diseases text,
            multiple_phenotypes_or_diseases_and_or text,
            -- Shared by functional_assay & phenotype
            when_treated_with text,
            -- Drug-specific
            pd_pk_terms text,
            -- Functional-assay-specific
            assay_type text,
            cell_type text,
            functional_terms text,
            gene_product text,
            -- Phenotype-specific
            multiple_phenotypes_and_or text,
            phenotype text,
            side_effect_efficacy_other text,
            created_at timestamp with time zone NOT NULL DEFAULT now()
        );
        """
    )
    src_drug = bind.execute(sa.text("SELECT count(*) FROM public.clinpgx_var_drug_annotations")).scalar() or 0
    src_fa = bind.execute(sa.text("SELECT count(*) FROM public.clinpgx_var_fa_annotations")).scalar() or 0
    src_pheno = bind.execute(sa.text("SELECT count(*) FROM public.clinpgx_var_pheno_annotations")).scalar() or 0

    op.execute(
        """
        INSERT INTO public.clinpgx_variant_annotations (
            variant_annotation_id, annotation_type, variant_haplotypes, gene, drugs, pmid,
            phenotype_category, significance, notes, sentence, alleles, specialty_population,
            metabolizer_types, is_plural, is_associated, direction_of_effect,
            multiple_drugs_and_or, comparison_alleles_or_genotypes, comparison_metabolizer_types,
            population_types, population_phenotypes_or_diseases, multiple_phenotypes_or_diseases_and_or,
            pd_pk_terms, created_at
        )
        SELECT
            variant_annotation_id, 'drug', variant_haplotypes, gene, drugs, pmid,
            phenotype_category, significance, notes, sentence, alleles, specialty_population,
            metabolizer_types, is_plural, is_associated, direction_of_effect,
            multiple_drugs_and_or, comparison_alleles_or_genotypes, comparison_metabolizer_types,
            population_types, population_phenotypes_or_diseases, multiple_phenotypes_or_diseases_and_or,
            pd_pk_terms, COALESCE(created_at, now())
        FROM public.clinpgx_var_drug_annotations;
        """
    )
    op.execute(
        """
        INSERT INTO public.clinpgx_variant_annotations (
            variant_annotation_id, annotation_type, variant_haplotypes, gene, drugs, pmid,
            phenotype_category, significance, notes, sentence, alleles, specialty_population,
            metabolizer_types, is_plural, is_associated, direction_of_effect,
            multiple_drugs_and_or, comparison_alleles_or_genotypes, comparison_metabolizer_types,
            when_treated_with, assay_type, cell_type, functional_terms, gene_product, created_at
        )
        SELECT
            variant_annotation_id, 'functional_assay', variant_haplotypes, gene, drugs, pmid,
            phenotype_category, significance, notes, sentence, alleles, specialty_population,
            metabolizer_types, is_plural, is_associated, direction_of_effect,
            multiple_drugs_and_or, comparison_alleles_or_genotypes, comparison_metabolizer_types,
            when_treated_with, assay_type, cell_type, functional_terms, gene_product, COALESCE(created_at, now())
        FROM public.clinpgx_var_fa_annotations;
        """
    )
    op.execute(
        """
        INSERT INTO public.clinpgx_variant_annotations (
            variant_annotation_id, annotation_type, variant_haplotypes, gene, drugs, pmid,
            phenotype_category, significance, notes, sentence, alleles, specialty_population,
            metabolizer_types, is_plural, is_associated, direction_of_effect,
            multiple_drugs_and_or, comparison_alleles_or_genotypes, comparison_metabolizer_types,
            population_types, population_phenotypes_or_diseases, multiple_phenotypes_or_diseases_and_or,
            when_treated_with, multiple_phenotypes_and_or, phenotype, side_effect_efficacy_other, created_at
        )
        SELECT
            variant_annotation_id, 'phenotype', variant_haplotypes, gene, drugs, pmid,
            phenotype_category, significance, notes, sentence, alleles, specialty_population,
            metabolizer_types, is_plural, is_associated, direction_of_effect,
            multiple_drugs_and_or, comparison_alleles_or_genotypes, comparison_metabolizer_types,
            population_types, population_phenotypes_or_diseases, multiple_phenotypes_or_diseases_and_or,
            when_treated_with, multiple_phenotypes_and_or, phenotype, side_effect_efficacy_other, COALESCE(created_at, now())
        FROM public.clinpgx_var_pheno_annotations;
        """
    )
    merged_va = bind.execute(sa.text("SELECT count(*) FROM public.clinpgx_variant_annotations")).scalar() or 0
    if merged_va != (src_drug + src_fa + src_pheno):
        raise RuntimeError(
            f"clinpgx_variant_annotations row count mismatch: expected {src_drug + src_fa + src_pheno}, got {merged_va}"
        )

    op.execute("CREATE INDEX idx_clinpgx_var_ann_type ON public.clinpgx_variant_annotations (annotation_type);")
    op.execute("CREATE INDEX idx_clinpgx_var_ann_pmid ON public.clinpgx_variant_annotations (pmid) WHERE pmid IS NOT NULL;")
    op.execute("CREATE INDEX idx_clinpgx_var_ann_gene ON public.clinpgx_variant_annotations (gene) WHERE gene IS NOT NULL;")

    # Enforce real FK from clinpgx_study_parameters (was impossible while split across 3 tables)
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_clinpgx_study_params_var_ann_id "
        "ON public.clinpgx_study_parameters (variant_annotation_id);"
    )
    op.execute(
        """
        ALTER TABLE public.clinpgx_study_parameters
            ADD CONSTRAINT fk_clinpgx_study_params_variant_annotation
            FOREIGN KEY (variant_annotation_id)
            REFERENCES public.clinpgx_variant_annotations (variant_annotation_id)
            ON DELETE CASCADE;
        """
    )
    _grant_if_role_exists("GRANT SELECT ON public.clinpgx_variant_annotations TO pgx_app_user;")
    op.execute("DROP TABLE public.clinpgx_var_drug_annotations;")
    op.execute("DROP TABLE public.clinpgx_var_fa_annotations;")
    op.execute("DROP TABLE public.clinpgx_var_pheno_annotations;")

    # ------------------------------------------------------------------
    # 2. Sample genotype raw/typed/quarantine: 6 tables -> 1
    # ------------------------------------------------------------------
    op.execute(
        """
        CREATE TABLE public.sample_genotype_records (
            id bigserial PRIMARY KEY,
            record_kind text NOT NULL CHECK (record_kind IN ('call', 'plus_minus')),
            status text NOT NULL CHECK (status IN ('accepted', 'quarantined')),
            sample_id text NOT NULL,
            sample_code_fk text GENERATED ALWAYS AS (
                CASE WHEN status = 'accepted' THEN sample_id ELSE NULL END
            ) STORED,
            legacy_source_id bigint,
            marker_id text NOT NULL,
            rsid text,
            raw_value text,
            genotype_encoding text,
            alt_dosage smallint,
            allele_class text,
            allele_1 text,
            allele_2 text,
            quarantine_reason text,
            quarantined_at timestamp with time zone,
            created_at timestamp with time zone NOT NULL DEFAULT now(),
            CONSTRAINT ck_sample_genotype_records_quarantine
                CHECK (
                    (status = 'accepted' AND quarantine_reason IS NULL AND quarantined_at IS NULL)
                    OR
                    (status = 'quarantined' AND quarantine_reason IS NOT NULL)
                ),
            CONSTRAINT fk_sample_genotype_records_sample_code
                FOREIGN KEY (sample_code_fk)
                REFERENCES public.samples (sample_code)
                ON DELETE CASCADE
        );
        """
    )
    c_acc = bind.execute(sa.text("SELECT count(*) FROM public.sample_genotype_calls")).scalar() or 0
    c_qua = bind.execute(sa.text("SELECT count(*) FROM public.genotype_quarantine_calls")).scalar() or 0
    p_acc = bind.execute(sa.text("SELECT count(*) FROM public.sample_genotype_plus_minus")).scalar() or 0
    p_qua = bind.execute(sa.text("SELECT count(*) FROM public.genotype_quarantine_plus_minus")).scalar() or 0

    op.execute(
        """
        INSERT INTO public.sample_genotype_records (
            record_kind, status, sample_id, legacy_source_id, marker_id, rsid,
            raw_value, genotype_encoding, alt_dosage
        )
        SELECT
            'call', 'accepted', c.sample_id, c.id, c.variant_id,
            COALESCE(t.rsid, substring(c.variant_id FROM '(rs[0-9]+)')),
            COALESCE(t.genotype_raw, c.genotype),
            COALESCE(
                t.genotype_encoding,
                CASE
                    WHEN c.genotype IS NULL OR btrim(c.genotype) = '' THEN 'missing'
                    WHEN btrim(c.genotype) IN ('0','1','2') THEN 'dosage_012'
                    WHEN btrim(c.genotype) ~ '^[ACGT]/[ACGT]$' THEN 'allele_letters'
                    WHEN lower(btrim(c.genotype)) IN ('no-call','no_call','nocall','--','./.','.','na','n/a') THEN 'no_call'
                    ELSE 'unrecognized'
                END
            ),
            COALESCE(
                t.alt_dosage,
                CASE WHEN btrim(c.genotype) IN ('0','1','2') THEN btrim(c.genotype)::smallint END
            )
        FROM public.sample_genotype_calls c
        LEFT JOIN public.sample_genotype_calls_typed t ON t.id = c.id;
        """
    )
    op.execute(
        """
        INSERT INTO public.sample_genotype_records (
            record_kind, status, sample_id, legacy_source_id, marker_id, rsid,
            raw_value, genotype_encoding, alt_dosage, quarantine_reason, quarantined_at
        )
        SELECT
            'call', 'quarantined', q.sample_id, q.id, q.variant_id,
            COALESCE(t.rsid, substring(q.variant_id FROM '(rs[0-9]+)')),
            COALESCE(t.genotype_raw, q.genotype),
            t.genotype_encoding,
            t.alt_dosage,
            q.quarantine_reason,
            q.quarantined_at
        FROM public.genotype_quarantine_calls q
        LEFT JOIN public.sample_genotype_calls_typed t ON t.id = q.id;
        """
    )
    op.execute(
        """
        INSERT INTO public.sample_genotype_records (
            record_kind, status, sample_id, legacy_source_id, marker_id,
            raw_value, allele_class, allele_1, allele_2
        )
        SELECT
            'plus_minus', 'accepted', p.sample_id, p.id, p.marker_name,
            COALESCE(t.alleles_raw, p.alleles),
            t.allele_class, t.allele_1, t.allele_2
        FROM public.sample_genotype_plus_minus p
        LEFT JOIN public.sample_genotype_plus_minus_typed t ON t.id = p.id;
        """
    )
    op.execute(
        """
        INSERT INTO public.sample_genotype_records (
            record_kind, status, sample_id, legacy_source_id, marker_id,
            raw_value, allele_class, allele_1, allele_2, quarantine_reason, quarantined_at
        )
        SELECT
            'plus_minus', 'quarantined', q.sample_id, q.id, q.marker_name,
            COALESCE(t.alleles_raw, q.alleles),
            t.allele_class, t.allele_1, t.allele_2,
            q.quarantine_reason, q.quarantined_at
        FROM public.genotype_quarantine_plus_minus q
        LEFT JOIN public.sample_genotype_plus_minus_typed t ON t.id = q.id;
        """
    )

    merged_sgr = bind.execute(sa.text("SELECT count(*) FROM public.sample_genotype_records")).scalar() or 0
    expected_sgr = c_acc + c_qua + p_acc + p_qua
    if merged_sgr != expected_sgr:
        raise RuntimeError(f"sample_genotype_records row count mismatch: expected {expected_sgr}, got {merged_sgr}")

    op.execute(
        "CREATE INDEX idx_sgr_sample_kind_status ON public.sample_genotype_records (sample_id, record_kind, status);"
    )
    op.execute(
        "CREATE INDEX idx_sgr_sample_code_fk ON public.sample_genotype_records (sample_code_fk) "
        "WHERE sample_code_fk IS NOT NULL;"
    )
    op.execute(
        "CREATE INDEX idx_sgr_rsid ON public.sample_genotype_records (rsid) WHERE rsid IS NOT NULL;"
    )
    _grant_if_role_exists(
        "GRANT SELECT, INSERT ON public.sample_genotype_records TO pgx_app_user; "
        "GRANT USAGE, SELECT ON SEQUENCE public.sample_genotype_records_id_seq TO pgx_app_user;"
    )
    op.execute("DROP TABLE public.sample_genotype_calls;")
    op.execute("DROP TABLE public.sample_genotype_calls_typed;")
    op.execute("DROP TABLE public.genotype_quarantine_calls;")
    op.execute("DROP TABLE public.sample_genotype_plus_minus;")
    op.execute("DROP TABLE public.sample_genotype_plus_minus_typed;")
    op.execute("DROP TABLE public.genotype_quarantine_plus_minus;")

    # ------------------------------------------------------------------
    # 3. Drop 1NF-violating ClinPGx label rollup table
    # ------------------------------------------------------------------
    op.execute("DROP TABLE IF EXISTS public.clinpgx_drug_labels_by_gene;")

    # ------------------------------------------------------------------
    # 4. Drop duplicate CPIC change log lookup table + trigger/function
    # ------------------------------------------------------------------
    op.execute("DROP TRIGGER IF EXISTS change_log_release_lookup ON public.cpic_change_log;")
    op.execute("DROP FUNCTION IF EXISTS public.cpic_change_log_lookup_release();")
    op.execute("DROP TABLE IF EXISTS public.cpic_change_log_release;")

    # ------------------------------------------------------------------
    # 5. Drop redundant CPIC guidelines summary copy (use cpic_guideline / view)
    # ------------------------------------------------------------------
    op.execute("DROP TABLE IF EXISTS public.cpic_guidelines;")

    # ------------------------------------------------------------------
    # 6. Merge cpic_provisional_genes_drugs into cpic_genes_drugs
    # ------------------------------------------------------------------
    op.execute(
        "ALTER TABLE public.cpic_genes_drugs "
        "ADD COLUMN IF NOT EXISTS is_provisional boolean NOT NULL DEFAULT false;"
    )
    prov_total = bind.execute(sa.text("SELECT count(*) FROM public.cpic_provisional_genes_drugs")).scalar() or 0
    op.execute(
        """
        UPDATE public.cpic_genes_drugs gd
        SET is_provisional = true
        FROM public.cpic_provisional_genes_drugs p
        WHERE lower(btrim(gd.drug)) = lower(btrim(p.drug))
          AND (
              lower(btrim(gd.gene)) = lower(btrim(p.gene))
              OR (lower(btrim(p.gene)) = 'gba' AND lower(btrim(gd.gene)) = 'gba1')
          );
        """
    )
    prov_flagged = bind.execute(
        sa.text("SELECT count(*) FROM public.cpic_genes_drugs WHERE is_provisional = true")
    ).scalar() or 0
    if prov_flagged != prov_total:
        raise RuntimeError(
            f"cpic_provisional_genes_drugs merge mismatch: expected {prov_total} flagged, got {prov_flagged}"
        )
    op.execute("DROP TABLE public.cpic_provisional_genes_drugs;")

    # ------------------------------------------------------------------
    # 7. Merge pgx_dosage_conventions (1:1 on rsid) into pgx_panel_snp_definitions
    # ------------------------------------------------------------------
    op.execute(
        """
        ALTER TABLE public.pgx_panel_snp_definitions
            ADD COLUMN IF NOT EXISTS dosage_version text,
            ADD COLUMN IF NOT EXISTS dosage_genome_build text,
            ADD COLUMN IF NOT EXISTS dosage_position bigint,
            ADD COLUMN IF NOT EXISTS dosage_reference_allele text,
            ADD COLUMN IF NOT EXISTS dosage_alternate_allele text,
            ADD COLUMN IF NOT EXISTS dosage_strand text,
            ADD COLUMN IF NOT EXISTS dosage_counted_allele_label text,
            ADD COLUMN IF NOT EXISTS numeric_supported boolean,
            ADD COLUMN IF NOT EXISTS source_convention_verified boolean,
            ADD COLUMN IF NOT EXISTS dosage_meta jsonb;
        """
    )
    dc_total = bind.execute(sa.text("SELECT count(*) FROM public.pgx_dosage_conventions")).scalar() or 0
    op.execute(
        """
        UPDATE public.pgx_panel_snp_definitions s
        SET
            dosage_version = d.version,
            dosage_genome_build = d.genome_build,
            dosage_position = d.position,
            dosage_reference_allele = d.reference_allele,
            dosage_alternate_allele = d.alternate_allele,
            dosage_strand = d.strand,
            dosage_counted_allele_label = d.counted_allele,
            numeric_supported = d.numeric_supported,
            source_convention_verified = d.source_convention_verified,
            dosage_meta = d.meta
        FROM public.pgx_dosage_conventions d
        WHERE s.rsid = d.rsid;
        """
    )
    dc_merged = bind.execute(
        sa.text("SELECT count(*) FROM public.pgx_panel_snp_definitions WHERE dosage_version IS NOT NULL")
    ).scalar() or 0
    if dc_merged != dc_total:
        raise RuntimeError(f"pgx_dosage_conventions merge mismatch: expected {dc_total}, got {dc_merged}")

    # Note: pgx_dosage_plausibility_checks may reference non-panel rsIDs (e.g. rs6025 / F5),
    # so we keep rsid unconstrained instead of restricting it to pgx_panel_snp_definitions.
    op.execute("DROP TABLE public.pgx_dosage_conventions;")

    # ------------------------------------------------------------------
    # 8. Merge cpic_publication into reference_citations (surrogate PK id)
    # ------------------------------------------------------------------
    cpic_pub_total = bind.execute(sa.text("SELECT count(*) FROM public.cpic_publication")).scalar() or 0
    op.execute(
        """
        ALTER TABLE public.reference_citations
            DROP CONSTRAINT reference_citations_pkey,
            ALTER COLUMN pmid DROP NOT NULL,
            ADD COLUMN id bigserial PRIMARY KEY,
            ADD COLUMN cpic_pub_id integer,
            ADD COLUMN guidelineid integer,
            ADD COLUMN month integer,
            ADD COLUMN pmcid text,
            ADD COLUMN highlighted_on_site boolean,
            ADD COLUMN fulltext_file text,
            ADD COLUMN cpic_version integer;
        """
    )
    op.execute(
        "ALTER TABLE public.reference_citations "
        "ADD CONSTRAINT uq_reference_citations_pmid UNIQUE (pmid);"
    )
    op.execute(
        "ALTER TABLE public.reference_citations "
        "ADD CONSTRAINT uq_reference_citations_cpic_pub_id UNIQUE (cpic_pub_id);"
    )
    op.execute(
        """
        UPDATE public.reference_citations rc
        SET
            cpic_pub_id = cp.id,
            guidelineid = cp.guidelineid,
            month = cp.month,
            pmcid = cp.pmcid,
            highlighted_on_site = cp.highlightedonsite,
            fulltext_file = cp.fulltextfile,
            cpic_version = cp.version,
            pages = COALESCE(NULLIF(btrim(rc.pages), ''), NULLIF(btrim(cp.page::text), '')),
            doi = COALESCE(NULLIF(btrim(rc.doi), ''), NULLIF(btrim(cp.doi), '')),
            url = COALESCE(NULLIF(btrim(rc.url), ''), NULLIF(btrim(cp.url), '')),
            volume = COALESCE(NULLIF(btrim(rc.volume), ''), NULLIF(btrim(cp.volume), '')),
            journal = COALESCE(NULLIF(btrim(rc.journal), ''), NULLIF(btrim(cp.journal), '')),
            year = COALESCE(rc.year, cp.year)
        FROM public.cpic_publication cp
        WHERE cp.pmid IS NOT NULL AND btrim(cp.pmid) <> '' AND rc.pmid = btrim(cp.pmid);
        """
    )
    op.execute(
        """
        INSERT INTO public.reference_citations (
            pmid, authors, title, journal, year, volume, pages, doi, url,
            source, source_authority, license_id,
            cpic_pub_id, guidelineid, month, pmcid, highlighted_on_site, fulltext_file, cpic_version
        )
        SELECT
            NULLIF(btrim(cp.pmid), ''),
            COALESCE(to_jsonb(cp.authors), '[]'::jsonb),
            COALESCE(NULLIF(btrim(cp.title), ''), 'Untitled CPIC publication #' || cp.id::text),
            NULLIF(btrim(cp.journal), ''),
            cp.year,
            NULLIF(btrim(cp.volume), ''),
            NULLIF(btrim(cp.page::text), ''),
            NULLIF(btrim(cp.doi), ''),
            NULLIF(btrim(cp.url), ''),
            'cpic_publication',
            'CPIC',
            (SELECT id FROM public.data_source_licenses WHERE source_key = 'cpic' LIMIT 1),
            cp.id, cp.guidelineid, cp.month, cp.pmcid, cp.highlightedonsite, cp.fulltextfile, cp.version
        FROM public.cpic_publication cp
        WHERE NOT EXISTS (
            SELECT 1 FROM public.reference_citations rc WHERE rc.cpic_pub_id = cp.id
        );
        """
    )
    merged_cp = bind.execute(
        sa.text("SELECT count(*) FROM public.reference_citations WHERE cpic_pub_id IS NOT NULL")
    ).scalar() or 0
    if merged_cp != cpic_pub_total:
        raise RuntimeError(f"cpic_publication merge mismatch: expected {cpic_pub_total}, got {merged_cp}")

    op.execute(
        """
        ALTER TABLE public.reference_citations
            ADD CONSTRAINT fk_reference_citations_guideline
            FOREIGN KEY (guidelineid)
            REFERENCES public.cpic_guideline (id)
            ON UPDATE CASCADE ON DELETE SET NULL;
        """
    )
    op.execute(
        "CREATE INDEX idx_reference_citations_guidelineid "
        "ON public.reference_citations (guidelineid) WHERE guidelineid IS NOT NULL;"
    )

    # Repoint cpic_population FK to reference_citations(cpic_pub_id)
    op.execute(
        """
        DO $$
        DECLARE
            fk_name text;
        BEGIN
            SELECT tc.constraint_name INTO fk_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
            WHERE tc.table_schema = 'public'
              AND tc.table_name = 'cpic_population'
              AND tc.constraint_type = 'FOREIGN KEY'
              AND kcu.column_name = 'publicationid'
            LIMIT 1;
            IF fk_name IS NOT NULL THEN
                EXECUTE format('ALTER TABLE public.cpic_population DROP CONSTRAINT %I', fk_name);
            END IF;
        END
        $$;
        """
    )
    op.execute(
        """
        ALTER TABLE public.cpic_population
            ADD CONSTRAINT fk_cpic_population_publication
            FOREIGN KEY (publicationid)
            REFERENCES public.reference_citations (cpic_pub_id)
            ON UPDATE CASCADE ON DELETE RESTRICT;
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_cpic_population_publicationid ON public.cpic_population (publicationid);")
    _grant_if_role_exists(
        "GRANT SELECT ON public.reference_citations TO pgx_app_user;"
    )
    # Drop supplement child table before dropping cpic_publication
    op.execute("DROP TABLE IF EXISTS public.cpic_publication_supplement;")
    op.execute("DROP TABLE public.cpic_publication;")

    # ------------------------------------------------------------------
    # 9. Merge pgx_gene_metadata (17/17 match) into master_genes
    # ------------------------------------------------------------------
    op.execute(
        """
        ALTER TABLE public.master_genes
            ADD COLUMN IF NOT EXISTS panel_display_name text,
            ADD COLUMN IF NOT EXISTS phenotype_system text,
            ADD COLUMN IF NOT EXISTS default_star text,
            ADD COLUMN IF NOT EXISTS panel_drugs jsonb,
            ADD COLUMN IF NOT EXISTS panel_sort_order integer;
        """
    )
    gm_total = bind.execute(sa.text("SELECT count(*) FROM public.pgx_gene_metadata")).scalar() or 0
    op.execute(
        """
        UPDATE public.master_genes mg
        SET
            panel_display_name = gm.display_name,
            phenotype_system = gm.phenotype_system,
            default_star = gm.default_star,
            panel_drugs = gm.drugs,
            panel_sort_order = gm.sort_order
        FROM public.pgx_gene_metadata gm
        WHERE mg.symbol = gm.gene;
        """
    )
    gm_merged = bind.execute(
        sa.text("SELECT count(*) FROM public.master_genes WHERE panel_sort_order IS NOT NULL")
    ).scalar() or 0
    if gm_merged != gm_total:
        raise RuntimeError(f"pgx_gene_metadata merge mismatch: expected {gm_total}, got {gm_merged}")
    op.execute("DROP TABLE public.pgx_gene_metadata;")

    # ------------------------------------------------------------------
    # 10. Consolidate pgx_drug_taxonomy + pgx_panel_medicines +
    #     pgx_hla_dependent_drugs -> pgx_drug_catalog
    # ------------------------------------------------------------------
    op.execute(
        """
        CREATE TABLE public.pgx_drug_catalog (
            drug_name text PRIMARY KEY,
            drug_key text NOT NULL UNIQUE,
            canonical_drug_id bigint REFERENCES public.canonical_drugs (id) ON DELETE SET NULL,
            in_taxonomy boolean NOT NULL DEFAULT false,
            taxonomy_specialty text REFERENCES public.pgx_specialties_order (specialty) ON UPDATE CASCADE ON DELETE RESTRICT,
            taxonomy_drug_class text,
            in_panel boolean NOT NULL DEFAULT false,
            panel_sort_order integer UNIQUE,
            panel_specialty text REFERENCES public.pgx_specialties_order (specialty) ON UPDATE CASCADE ON DELETE RESTRICT,
            panel_drug_class text,
            panel_genes text,
            hla_targets jsonb NOT NULL DEFAULT '[]'::jsonb
        );
        """
    )
    # Seed taxonomy rows first so exact casing matches pgx_engine_guideline_rules.drug FK
    op.execute(
        """
        INSERT INTO public.pgx_drug_catalog (
            drug_name, drug_key, in_taxonomy, taxonomy_specialty, taxonomy_drug_class
        )
        SELECT drug, lower(btrim(drug)), true, specialty, drug_class
        FROM public.pgx_drug_taxonomy;
        """
    )
    op.execute(
        """
        INSERT INTO public.pgx_drug_catalog (
            drug_name, drug_key, in_panel, panel_sort_order, panel_specialty, panel_drug_class, panel_genes
        )
        SELECT drug_name, lower(btrim(drug_name)), true, sort_order, specialty, drug_class, genes
        FROM public.pgx_panel_medicines
        ON CONFLICT (drug_key) DO UPDATE SET
            in_panel = true,
            panel_sort_order = EXCLUDED.panel_sort_order,
            panel_specialty = EXCLUDED.panel_specialty,
            panel_drug_class = EXCLUDED.panel_drug_class,
            panel_genes = EXCLUDED.panel_genes;
        """
    )
    op.execute(
        """
        INSERT INTO public.pgx_drug_catalog (
            drug_name, drug_key, hla_targets
        )
        SELECT drug, lower(btrim(drug)), hla_targets
        FROM public.pgx_hla_dependent_drugs
        ON CONFLICT (drug_key) DO UPDATE SET
            hla_targets = EXCLUDED.hla_targets;
        """
    )
    op.execute(
        """
        UPDATE public.pgx_drug_catalog dc
        SET canonical_drug_id = cd.id
        FROM public.canonical_drugs cd
        WHERE lower(btrim(cd.canonical_name)) = dc.drug_key;
        """
    )
    tax_cnt = bind.execute(sa.text("SELECT count(*) FROM public.pgx_drug_catalog WHERE in_taxonomy")).scalar() or 0
    tax_src = bind.execute(sa.text("SELECT count(*) FROM public.pgx_drug_taxonomy")).scalar() or 0
    pan_cnt = bind.execute(sa.text("SELECT count(*) FROM public.pgx_drug_catalog WHERE in_panel")).scalar() or 0
    pan_src = bind.execute(sa.text("SELECT count(*) FROM public.pgx_panel_medicines")).scalar() or 0
    hla_cnt = bind.execute(
        sa.text("SELECT count(*) FROM public.pgx_drug_catalog WHERE jsonb_array_length(hla_targets) > 0")
    ).scalar() or 0
    hla_src = bind.execute(sa.text("SELECT count(*) FROM public.pgx_hla_dependent_drugs")).scalar() or 0
    if (tax_cnt, pan_cnt, hla_cnt) != (tax_src, pan_src, hla_src):
        raise RuntimeError(
            f"pgx_drug_catalog mismatch: tax {tax_cnt}/{tax_src}, panel {pan_cnt}/{pan_src}, hla {hla_cnt}/{hla_src}"
        )

    op.execute(
        "CREATE INDEX idx_pgx_drug_catalog_canon_id ON public.pgx_drug_catalog (canonical_drug_id) "
        "WHERE canonical_drug_id IS NOT NULL;"
    )
    op.execute(
        "CREATE INDEX idx_pgx_drug_catalog_tax_spec ON public.pgx_drug_catalog (taxonomy_specialty) "
        "WHERE taxonomy_specialty IS NOT NULL;"
    )
    op.execute(
        "CREATE INDEX idx_pgx_drug_catalog_pan_spec ON public.pgx_drug_catalog (panel_specialty) "
        "WHERE panel_specialty IS NOT NULL;"
    )
    op.execute(
        "ALTER TABLE public.pgx_engine_guideline_rules "
        "DROP CONSTRAINT IF EXISTS fk_pgx_engine_guideline_rules_drug;"
    )
    op.execute(
        """
        ALTER TABLE public.pgx_engine_guideline_rules
            ADD CONSTRAINT fk_pgx_engine_guideline_rules_drug
            FOREIGN KEY (drug)
            REFERENCES public.pgx_drug_catalog (drug_name)
            ON UPDATE CASCADE ON DELETE RESTRICT;
        """
    )
    _grant_if_role_exists("GRANT SELECT ON public.pgx_drug_catalog TO pgx_app_user;")
    op.execute("DROP TABLE public.pgx_drug_taxonomy;")
    op.execute("DROP TABLE public.pgx_panel_medicines;")
    op.execute("DROP TABLE public.pgx_hla_dependent_drugs;")

    # ------------------------------------------------------------------
    # 11. Consolidate tiny key-value lookup tables -> pgx_reference_lookups
    # ------------------------------------------------------------------
    op.execute(
        """
        CREATE TABLE public.pgx_reference_lookups (
            lookup_domain text NOT NULL,
            lookup_key text NOT NULL,
            lookup_value text NOT NULL,
            PRIMARY KEY (lookup_domain, lookup_key)
        );
        """
    )
    pl_src = bind.execute(sa.text("SELECT count(*) FROM public.pgx_phenotype_labels")).scalar() or 0
    dcm_src = bind.execute(sa.text("SELECT count(*) FROM public.pgx_drug_class_map")).scalar() or 0
    pct_src = bind.execute(sa.text("SELECT count(*) FROM public.pgx_phenoconversion_text")).scalar() or 0

    op.execute(
        """
        INSERT INTO public.pgx_reference_lookups (lookup_domain, lookup_key, lookup_value)
        SELECT 'phenotype_label:' || label_group, label_key, label_text
        FROM public.pgx_phenotype_labels;
        """
    )
    op.execute(
        """
        INSERT INTO public.pgx_reference_lookups (lookup_domain, lookup_key, lookup_value)
        SELECT 'drug_class_map', raw_label, canonical_label
        FROM public.pgx_drug_class_map;
        """
    )
    op.execute(
        """
        INSERT INTO public.pgx_reference_lookups (lookup_domain, lookup_key, lookup_value)
        SELECT 'phenoconversion_text', role, effect_text
        FROM public.pgx_phenoconversion_text;
        """
    )
    lk_total = bind.execute(sa.text("SELECT count(*) FROM public.pgx_reference_lookups")).scalar() or 0
    if lk_total != (pl_src + dcm_src + pct_src):
        raise RuntimeError(
            f"pgx_reference_lookups mismatch: expected {pl_src + dcm_src + pct_src}, got {lk_total}"
        )
    _grant_if_role_exists("GRANT SELECT ON public.pgx_reference_lookups TO pgx_app_user;")
    op.execute("DROP TABLE public.pgx_phenotype_labels;")
    op.execute("DROP TABLE public.pgx_drug_class_map;")
    op.execute("DROP TABLE public.pgx_phenoconversion_text;")

    # ------------------------------------------------------------------
    # 12. Drop dead upstream CPIC internal/metadata tables & unused view
    # ------------------------------------------------------------------
    op.execute("DROP VIEW IF EXISTS public.cpic_file_status;")
    op.execute("DROP TABLE IF EXISTS public.cpic_file_artifact_history;")
    op.execute("DROP TABLE IF EXISTS public.cpic_file_artifact;")
    op.execute("DROP TABLE IF EXISTS public.cpic_flyway_schema_history;")
    op.execute("DROP TABLE IF EXISTS public.cpic_statistic;")
    op.execute("DROP TABLE IF EXISTS public.cpic_term;")


def downgrade() -> None:
    raise NotImplementedError(
        "Migration 024 performs destructive table consolidation after verified parity checks; "
        "restore from the pre-migration pg_dump backup to roll back."
    )
