"""Backfill public.reference_citations from consolidated public.cpic_publication.

Revision ID: 023
Revises: 022

Populates missing PubMed citation metadata from upstream CPIC v1.62.0
(`public.cpic_publication`, CC0 1.0 license_id=1) using ON CONFLICT (pmid)
DO NOTHING so existing curated citations are preserved untouched.
"""

from alembic import op

revision = "023"
down_revision = "022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        DO $$
        DECLARE cpic_lic_id bigint;
        BEGIN
            IF to_regclass('public.reference_citations') IS NULL
               OR to_regclass('public.cpic_publication') IS NULL THEN
                RETURN;
            END IF;
            SELECT id INTO cpic_lic_id FROM public.data_source_licenses WHERE source_key = 'cpic' LIMIT 1;

            INSERT INTO public.reference_citations
                (pmid, authors, title, journal, year, volume, pages, doi, url, source, source_authority, license_id)
            SELECT
                btrim(p.pmid),
                COALESCE(to_jsonb(p.authors), '[]'::jsonb),
                NULLIF(btrim(p.title), ''),
                NULLIF(btrim(p.journal), ''),
                p.year,
                NULLIF(btrim(p.volume), ''),
                NULLIF(btrim(p.page), ''),
                NULLIF(btrim(p.doi), ''),
                COALESCE(NULLIF(btrim(p.url), ''), 'https://pubmed.ncbi.nlm.nih.gov/' || btrim(p.pmid) || '/'),
                'cpic_publication',
                'CPIC',
                cpic_lic_id
            FROM public.cpic_publication p
            WHERE p.pmid IS NOT NULL
              AND btrim(p.pmid) <> ''
              AND p.title IS NOT NULL
              AND btrim(p.title) <> ''
            ON CONFLICT (pmid) DO NOTHING;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DELETE FROM public.reference_citations
        WHERE source = 'cpic_publication';
        """
    )
