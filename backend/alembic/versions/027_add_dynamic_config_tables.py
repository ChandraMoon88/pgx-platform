"""Add normalized dynamic config tables for zero-redeploy scaling.

Creates:
  - kb_releases
  - assay_panel_limitations
  - report_badge_taxonomy
  - system_disclaimers
  - guideline_authorities
  - tenant_preferences

Also adds high_risk_assay_flag & exclude_from_actionable_cards flags on
pgx_assay_requirements so clinical engine behavior is 100% DB-driven.

Revision ID: 027
Revises: 026
Create Date: 2026-12-25
"""

from alembic import op

revision = "027"
down_revision = "026"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS kb_releases (
            release_id BIGSERIAL PRIMARY KEY,
            knowledge_release_id BIGINT REFERENCES knowledge_releases(id) ON DELETE SET NULL,
            version_code TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL CHECK (status IN ('DEV_DRAFT', 'CLINICALLY_SIGNED_OFF', 'ARCHIVED')),
            effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
            active_flag BOOLEAN NOT NULL DEFAULT FALSE,
            notes TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS assay_panel_limitations (
            id BIGSERIAL PRIMARY KEY,
            panel_id BIGINT REFERENCES assay_panels(id) ON DELETE CASCADE,
            panel_code TEXT NOT NULL,
            limitation_key TEXT NOT NULL,
            tested_genes JSONB NOT NULL DEFAULT '[]'::jsonb,
            untested_markers JSONB NOT NULL DEFAULT '[]'::jsonb,
            limitation_text TEXT NOT NULL,
            affected_drugs_mapping JSONB NOT NULL DEFAULT '[]'::jsonb,
            trigger_gene TEXT,
            trigger_missing_gene TEXT,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            UNIQUE (panel_code, limitation_key)
        );

        CREATE TABLE IF NOT EXISTS report_badge_taxonomy (
            badge_code TEXT PRIMARY KEY,
            display_label TEXT NOT NULL,
            severity_rank INTEGER NOT NULL,
            semantic_token TEXT NOT NULL,
            description TEXT NOT NULL,
            display_mode TEXT NOT NULL,
            include_in_actionable BOOLEAN NOT NULL DEFAULT FALSE,
            include_in_standard BOOLEAN NOT NULL DEFAULT FALSE,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS system_disclaimers (
            disclaimer_key TEXT NOT NULL,
            locale TEXT NOT NULL DEFAULT 'en',
            scope TEXT NOT NULL,
            text TEXT NOT NULL,
            applies_when_status TEXT NOT NULL DEFAULT 'ALL',
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (disclaimer_key, locale)
        );

        CREATE TABLE IF NOT EXISTS guideline_authorities (
            authority_code TEXT PRIMARY KEY,
            full_name TEXT NOT NULL,
            region TEXT NOT NULL,
            version TEXT,
            reference_url TEXT,
            priority_rank INTEGER NOT NULL DEFAULT 10,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS tenant_preferences (
            organization_id TEXT PRIMARY KEY,
            locale TEXT NOT NULL DEFAULT 'en',
            authority_priority JSONB NOT NULL DEFAULT '["CPIC", "DPWG", "FDA", "PharmGKB"]'::jsonb,
            selected_panel_code TEXT,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE pgx_assay_requirements
            ADD COLUMN IF NOT EXISTS high_risk_flag BOOLEAN NOT NULL DEFAULT TRUE,
            ADD COLUMN IF NOT EXISTS exclude_from_actionable BOOLEAN NOT NULL DEFAULT FALSE;

        DO $$
        DECLARE tbl TEXT;
        BEGIN
            FOREACH tbl IN ARRAY ARRAY[
                'kb_releases', 'assay_panel_limitations', 'report_badge_taxonomy',
                'system_disclaimers', 'guideline_authorities', 'tenant_preferences'
            ] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_app_user') THEN
                    EXECUTE format('GRANT SELECT ON TABLE %I TO pgx_app_user', tbl);
                END IF;
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_worker') THEN
                    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO pgx_worker', tbl);
                END IF;
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_admin') THEN
                    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO pgx_admin', tbl);
                END IF;
            END LOOP;
        END $$;

        -- Seed kb_releases from active knowledge_releases
        INSERT INTO kb_releases (knowledge_release_id, version_code, status, effective_date, active_flag, notes)
        SELECT
            kr.id,
            kr.release_code,
            CASE
                WHEN EXISTS (
                    SELECT 1 FROM master_pgx_rules r
                    WHERE r.release_id = kr.id
                      AND r.dev_release_status = 'DEV_AI_PREAUDITED_PENDING_CLINICAL_SIGNOFF'
                      AND r.reviewer_signoff IS NULL
                ) THEN 'DEV_DRAFT'
                WHEN kr.clinical_validation_status = 'validated' THEN 'CLINICALLY_SIGNED_OFF'
                ELSE 'ARCHIVED'
            END,
            COALESCE(kr.effective_date, CURRENT_DATE),
            COALESCE(kr.is_active, FALSE),
            kr.license_notes
        FROM knowledge_releases kr
        ON CONFLICT (version_code) DO NOTHING;

        -- Seed report_badge_taxonomy
        INSERT INTO report_badge_taxonomy (
            badge_code, display_label, severity_rank, semantic_token, description,
            display_mode, include_in_actionable, include_in_standard
        ) VALUES
            ('AVOID_HIGH_RISK', 'High Risk — Avoid / Alternative', 1, 'danger',
             'High-risk hypersensitivity, toxicity, or severe efficacy-failure alert; avoid or select alternative.',
             'SHOW_ALERT_HIGH_RISK', TRUE, FALSE),
            ('DOSE_ADJUST', 'Dose Adjust / Monitor', 2, 'warning',
             'Actionable dose modification or therapeutic drug monitoring recommended.',
             'SHOW_ALERT_DOSE_ADJUST', TRUE, FALSE),
            ('STANDARD_WITH_CAVEAT', 'Standard (With Caveat)', 3, 'caveat',
             'Standard dosing applies when assessed alleles are normal, with mandatory visible assay or TDM caveat.',
             'SHOW_STANDARD_WITH_CAVEAT', FALSE, TRUE),
            ('STANDARD', 'Standard Dosing', 4, 'success',
             'Standard recommended starting dose based on active approved guideline.',
             'SHOW_STANDARD', FALSE, TRUE),
            ('NOT_TESTED_REQUIRES_ASSAY', 'Requires Additional Testing', 5, 'untested',
             'Required clinical assay (e.g., direct HLA, enzyme activity, or repeat genotyping) was not performed.',
             'SHOW_NOT_TESTED', FALSE, FALSE),
            ('OMIT', 'Omitted / Non-Actionable', 6, 'neutral',
             'Explicitly excluded from actionable and standard dosing sections.',
             'DO_NOT_DISPLAY_AS_STANDARD', FALSE, FALSE),
            ('NO_GUIDELINE_ON_FILE', 'No Actionable Guideline', 7, 'neutral',
             'No active guideline entry matches this patient phenotype in the current knowledge base release.',
             'DO_NOT_DISPLAY_AS_STANDARD', FALSE, FALSE)
        ON CONFLICT (badge_code) DO NOTHING;

        -- Seed system_disclaimers
        INSERT INTO system_disclaimers (disclaimer_key, locale, scope, text, applies_when_status) VALUES
            ('dev_draft_banner', 'en', 'report_banner',
             'DEVELOPMENT DRAFT — AI PRE-AUDITED KNOWLEDGE BASE, PENDING LICENSED PHARMACOLOGIST SIGN-OFF. NOT VALIDATED FOR CLINICAL PRESCRIBING.',
             'DEV_DRAFT'),
            ('methodology_limitations', 'en', 'report_footer',
             'SNV arrays do not detect HLA alleles, UGT1A1*28/*37 TA-repeats, G6PD enzyme activity, or CYP2D6 structural/copy-number variants. Genotype does not override clinical judgment or phenoconversion (drug–drug interactions).',
             'ALL'),
            ('cyp2d6_cnv_caveat', 'en', 'gene_caveat',
             'CYP2D6 copy-number variants (*1xN/*5) were not assessed by SNV array.',
             'ALL'),
            ('hla_b1502_unassayed', 'en', 'assay_warning',
             'HLA-B*15:02 was NOT assayed — order direct HLA typing before prescribing.',
             'ALL'),
            ('g6pd_assay_warning', 'en', 'assay_warning',
             'G6PD enzyme activity (+ validated biological sex) was NOT assayed — order quantitative G6PD testing before prescribing high-risk agents.',
             'ALL'),
            ('ugt1a1_repeat_warning', 'en', 'assay_warning',
             'UGT1A1*28/*37 TA-repeat was NOT assayed by SNV array — order targeted promoter repeat genotyping.',
             'ALL')
        ON CONFLICT (disclaimer_key, locale) DO NOTHING;

        -- Seed guideline_authorities
        INSERT INTO guideline_authorities (authority_code, full_name, region, version, reference_url, priority_rank) VALUES
            ('CPIC', 'Clinical Pharmacogenetics Implementation Consortium', 'Global', '1.62.0', 'https://cpicpgx.org/guidelines/', 1),
            ('DPWG', 'Dutch Pharmacogenetics Working Group', 'EU / Netherlands', '2024', 'https://www.knmp.nl/dossiers/farmacogenetica', 2),
            ('FDA', 'U.S. Food and Drug Administration PGx Table', 'United States', '2025', 'https://www.fda.gov/medical-devices/precision-medicine/table-pharmacogenetic-associations', 3),
            ('PharmGKB', 'Pharmacogenomics Knowledgebase / ClinPGx', 'Global', '2026', 'https://www.pharmgkb.org/', 4)
        ON CONFLICT (authority_code) DO NOTHING;

        -- Seed assay_panel_limitations from live assay_panels + pgx_assay_requirements
        INSERT INTO assay_panel_limitations (
            panel_id, panel_code, limitation_key, tested_genes, untested_markers,
            limitation_text, affected_drugs_mapping, trigger_gene, trigger_missing_gene
        )
        SELECT
            ap.id,
            ap.panel_code,
            'hla_b1502_direct_typing',
            COALESCE((SELECT jsonb_agg(DISTINCT gene_symbol ORDER BY gene_symbol) FROM knowledge_release_genes WHERE release_id = ap.release_id), '[]'::jsonb),
            '["HLA-B*15:02", "HLA-B*57:01", "HLA-B*58:01", "HLA-A*31:01"]'::jsonb,
            'HLA-B*15:02 was NOT assayed — order direct HLA typing before prescribing.',
            COALESCE((SELECT jsonb_agg(drug_name ORDER BY drug_name) FROM pgx_assay_requirements WHERE assay_category = 'DIRECT_HLA_TYPING' AND is_active = TRUE), '[]'::jsonb),
            'CYP2C9',
            'HLA-B'
        FROM assay_panels ap
        LIMIT 1
        ON CONFLICT (panel_code, limitation_key) DO NOTHING;

        INSERT INTO assay_panel_limitations (
            panel_id, panel_code, limitation_key, tested_genes, untested_markers,
            limitation_text, affected_drugs_mapping, trigger_gene, trigger_missing_gene
        )
        SELECT
            ap.id,
            ap.panel_code,
            'cyp2d6_cnv_structural',
            '["CYP2D6"]'::jsonb,
            '["*1xN", "*2xN", "*5", "hybrids"]'::jsonb,
            'CYP2D6 copy-number variants (*1xN/*5) were not assessed by SNV array.',
            '[]'::jsonb,
            'CYP2D6',
            NULL
        FROM assay_panels ap
        LIMIT 1
        ON CONFLICT (panel_code, limitation_key) DO NOTHING;

        INSERT INTO assay_panel_limitations (
            panel_id, panel_code, limitation_key, tested_genes, untested_markers,
            limitation_text, affected_drugs_mapping, trigger_gene, trigger_missing_gene
        )
        SELECT
            ap.id,
            ap.panel_code,
            'g6pd_enzyme_activity',
            '[]'::jsonb,
            '["G6PD enzyme activity", "biological sex"]'::jsonb,
            'G6PD enzyme activity (+ validated biological sex) was NOT assayed — order quantitative G6PD testing before prescribing.',
            COALESCE((SELECT jsonb_agg(drug_name ORDER BY drug_name) FROM pgx_assay_requirements WHERE assay_category = 'G6PD_ENZYME_ASSAY' AND is_active = TRUE), '[]'::jsonb),
            NULL,
            'G6PD'
        FROM assay_panels ap
        LIMIT 1
        ON CONFLICT (panel_code, limitation_key) DO NOTHING;

        INSERT INTO assay_panel_limitations (
            panel_id, panel_code, limitation_key, tested_genes, untested_markers,
            limitation_text, affected_drugs_mapping, trigger_gene, trigger_missing_gene
        )
        SELECT
            ap.id,
            ap.panel_code,
            'ugt1a1_promoter_repeat',
            '[]'::jsonb,
            '["UGT1A1*28", "UGT1A1*37"]'::jsonb,
            'UGT1A1*28/*37 TA-repeat was NOT assayed by SNV array — order targeted promoter repeat genotyping.',
            COALESCE((SELECT jsonb_agg(drug_name ORDER BY drug_name) FROM pgx_assay_requirements WHERE assay_category = 'UGT1A1_REPEAT_ASSAY' AND is_active = TRUE), '[]'::jsonb),
            NULL,
            'UGT1A1'
        FROM assay_panels ap
        LIMIT 1
        ON CONFLICT (panel_code, limitation_key) DO NOTHING;

        -- Seed default tenant_preferences
        INSERT INTO tenant_preferences (organization_id, locale, authority_priority, selected_panel_code)
        SELECT
            'default',
            'en',
            '["CPIC", "DPWG", "FDA", "PharmGKB"]'::jsonb,
            (SELECT panel_code FROM assay_panels ORDER BY id LIMIT 1)
        ON CONFLICT (organization_id) DO NOTHING;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DROP TABLE IF EXISTS tenant_preferences;
        DROP TABLE IF EXISTS guideline_authorities;
        DROP TABLE IF EXISTS system_disclaimers;
        DROP TABLE IF EXISTS report_badge_taxonomy;
        DROP TABLE IF EXISTS assay_panel_limitations;
        DROP TABLE IF EXISTS kb_releases;
        ALTER TABLE pgx_assay_requirements
            DROP COLUMN IF EXISTS exclude_from_actionable,
            DROP COLUMN IF EXISTS high_risk_flag;
        """
    )
