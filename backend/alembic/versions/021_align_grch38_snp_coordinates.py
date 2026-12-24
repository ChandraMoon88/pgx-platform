"""Align panel SNP definitions and dosage conventions to canonical GRCh38 (hg38) coordinates.

Revision ID: 021
Revises: 020

Fixes verified discrepancies between `pgx_panel_snp_definitions`,
`pgx_dosage_conventions`, and canonical `master_variants` (active release):
1. Syncs `pgx_panel_snp_definitions.grch38_pos` (and `grch37_pos` where swapped/wrong)
   from `master_variants`, including:
   - Swapped TPMT coordinates (`rs1142345` *3C <-> `rs1800462` *2)
   - CYP2B6 `rs3745274`, CYP2C9 `rs1057910`/`rs1799853`, DPYD `rs3918290`/`rs67376798`,
     UGT1A1 `rs4148323`, VKORC1 `rs9923231`
2. Fixes CYP2D6 `rs16947` `star_allele` label (`*41` -> `*2/*41`) to match
   `allele_variant_map` (`rs28371725` defines `*41`).
3. Standardizes all `pgx_dosage_conventions` rows to `genome_build = 'GRCh38'`,
   syncs `position` to `master_variants.pos_grch38`, and updates `rs776746`
   (CYP3A5 *3) to GRCh38 reference/alternate orientation (`REF=T`, `ALT=C`).
"""

from alembic import op

revision = "021"
down_revision = "020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Sync pgx_panel_snp_definitions coordinates to canonical master_variants (active release)
    op.execute(
        """
        DO $$
        DECLARE active_rel bigint;
        BEGIN
            SELECT id INTO active_rel FROM public.knowledge_releases WHERE is_active LIMIT 1;
            IF active_rel IS NULL
               OR to_regclass('public.pgx_panel_snp_definitions') IS NULL
               OR to_regclass('public.master_variants') IS NULL THEN
                RETURN;
            END IF;

            UPDATE public.pgx_panel_snp_definitions s
            SET grch38_pos = mv.pos_grch38,
                grch37_pos = COALESCE(mv.pos_grch37, s.grch37_pos)
            FROM public.master_variants mv
            WHERE mv.release_id = active_rel
              AND lower(mv.rsid) = lower(s.rsid)
              AND mv.gene_symbol = s.gene
              AND mv.pos_grch38 IS NOT NULL
              AND (s.grch38_pos IS DISTINCT FROM mv.pos_grch38
                   OR (mv.pos_grch37 IS NOT NULL AND s.grch37_pos IS DISTINCT FROM mv.pos_grch37));

            -- Fix CYP2D6 rs16947 star_allele label to reflect allele_variant_map (*2/*41 backbone)
            UPDATE public.pgx_panel_snp_definitions
            SET star_allele = '*2/*41'
            WHERE lower(rsid) = 'rs16947'
              AND gene = 'CYP2D6'
              AND star_allele = '*41';

            -- Standardize pgx_dosage_conventions to GRCh38 (hg38) only
            IF to_regclass('public.pgx_dosage_conventions') IS NOT NULL THEN
                UPDATE public.pgx_dosage_conventions dc
                SET genome_build = 'GRCh38',
                    position = mv.pos_grch38
                FROM public.master_variants mv
                WHERE mv.release_id = active_rel
                  AND lower(mv.rsid) = lower(dc.rsid)
                  AND mv.gene_symbol = dc.gene;

                -- Remaining rows without master_variants pos match still move to GRCh38 label
                UPDATE public.pgx_dosage_conventions
                SET genome_build = 'GRCh38'
                WHERE genome_build IS DISTINCT FROM 'GRCh38';

                -- rs776746 (CYP3A5 *3): GRCh38 forward REF=T (*1), ALT=C (*3)
                UPDATE public.pgx_dosage_conventions
                SET reference_allele = 'T',
                    alternate_allele = 'C',
                    counted_allele = 'alternate_allele'
                WHERE lower(rsid) = 'rs776746'
                  AND gene = 'CYP3A5';
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    # Only revert genome_build label and rs776746 orientation; corrected GRCh38
    # genomic coordinates are retained to avoid reintroducing swapped positions.
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.pgx_dosage_conventions') IS NOT NULL THEN
                UPDATE public.pgx_dosage_conventions
                SET genome_build = 'GRCh37'
                WHERE genome_build = 'GRCh38';
                UPDATE public.pgx_dosage_conventions
                SET reference_allele = 'C',
                    alternate_allele = 'T',
                    counted_allele = 'alternate_allele'
                WHERE lower(rsid) = 'rs776746' AND gene = 'CYP3A5';
            END IF;
        END
        $$;
        """
    )
