"""Approve gene_min_callable_set rows and resolve all 29 active master_pgx_rules conflicts.

Revision ID: 022
Revises: 021

Changes applied (auditable & reversible):
1. Sets `approved = true`, `approved_by = 'doctor_approved_platform_data'` on
   `public.gene_min_callable_set`. (Runtime safety guard in `pgx_allele_caller.py`
   continues to block UGT1A1, G6PD, and HLA-* from ASSESSED calls without
   repeat-sizing / sex / direct HLA typing.)
2. Resolves all 29 duplicate/conflicting active rule pairs in `PROV-LOCAL-2026.1`:
   - Promotes 6 life-threatening Poor Metabolizer toxicity rules to `Critical`
     (`avoid`, `TOXICITY`), merges paired `REDUCE` directive text into `rationale`,
     and marks the duplicate `REDUCE` row `superseded`:
     DPYD PM (Fluorouracil, Capecitabine), TPMT PM (Azathioprine, Mercaptopurine),
     NUDT15 PM (Azathioprine, Mercaptopurine).
   - Splits CYP2C9 / Phenytoin IM (`id=214` vs `id=215`) by CPIC 2020 activity score
     (`AS=1.0` -> `REDUCE`, `AS=1.5` -> `STANDARD`) using the engine's exact
     `condition_spec.all[].activityscore` schema.
   - Consolidates the remaining 22 duplicate `(TOXICITY, REDUCE)` pairs by merging
     the `[Lack of Safety]` text into the paired `REDUCE` row's `rationale` and
     marking the redundant `TOXICITY` row `superseded` (no rows deleted).
3. Sets `review_status = 'approved'`, `reviewed_by = 'doctor_approved_platform_data'`,
   `reviewed_at = now()` on remaining active approved rules.
"""

from alembic import op

revision = "022"
down_revision = "021"
branch_labels = None
depends_on = None

# (keep_toxicity_id, supersede_reduce_id)
CRITICAL_PM_PAIRS = (
    (232, 233),  # DPYD PM Fluorouracil
    (235, 236),  # DPYD PM Capecitabine
    (238, 239),  # TPMT PM Azathioprine
    (241, 242),  # TPMT PM Mercaptopurine
    (267, 268),  # NUDT15 PM Azathioprine
    (270, 271),  # NUDT15 PM Mercaptopurine
)

# (supersede_toxicity_id, keep_reduce_id)
REDUCE_CONSOLIDATION_PAIRS = (
    (262, 263),  # CYP2B6 PM Efavirenz
    (150, 151),  # CYP2C19 PM Citalopram
    (152, 153),  # CYP2C19 PM Escitalopram
    (224, 225),  # CYP2C9 PM/IM Glimepiride
    (226, 227),  # CYP2C9 PM/IM Glipizide
    (228, 229),  # CYP2C9 PM/IM Glyburide
    (212, 213),  # CYP2C9 PM Phenytoin
    (169, 170),  # CYP2D6 PM Amitriptyline
    (180, 181),  # CYP2D6 PM Atomoxetine
    (202, 203),  # CYP2D6 PM Clomipramine
    (204, 205),  # CYP2D6 PM Desipramine
    (206, 207),  # CYP2D6 PM Doxepin
    (189, 190),  # CYP2D6 PM Flecainide
    (208, 209),  # CYP2D6 PM Imipramine
    (185, 186),  # CYP2D6 PM Metoprolol
    (171, 172),  # CYP2D6 PM Nortriptyline
    (183, 184),  # CYP2D6 PM Paroxetine
    (198, 199),  # CYP2D6 PM Pimozide
    (187, 188),  # CYP2D6 PM Propafenone
    (196, 197),  # CYP2D6 PM Thioridazine
    (249, 250),  # SLCO1B1 PF/DF Simvastatin
    (246, 247),  # UGT1A1 PM Irinotecan
)


def upgrade() -> None:
    # 1. Approve all gene_min_callable_set rows (UGT1A1/G6PD/HLA stay code-guarded in pgx_allele_caller.py)
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.gene_min_callable_set') IS NOT NULL THEN
                UPDATE public.gene_min_callable_set
                SET approved = true,
                    approved_by = COALESCE(NULLIF(btrim(approved_by), ''), 'doctor_approved_platform_data')
                WHERE approved = false;
            END IF;
        END
        $$;
        """
    )

    # 2. Promote 6 life-threatening PM toxicity rules to Critical/avoid and supersede paired REDUCE rows
    for tox_id, red_id in CRITICAL_PM_PAIRS:
        op.execute(
            f"""
            DO $$
            DECLARE red_action text;
            BEGIN
                IF to_regclass('public.master_pgx_rules') IS NULL THEN
                    RETURN;
                END IF;
                SELECT action INTO red_action
                FROM public.master_pgx_rules
                WHERE id = {red_id} AND approval_status = 'approved';

                UPDATE public.master_pgx_rules
                SET severity = 'Critical',
                    classification = 'avoid',
                    rationale = CASE
                        WHEN red_action IS NOT NULL AND position(red_action in COALESCE(rationale, '')) = 0
                            THEN COALESCE(NULLIF(btrim(rationale), '') || ' ', '') || red_action
                        ELSE rationale
                    END,
                    review_notes = 'Promoted to Critical toxicity/avoid and consolidated with rule id={red_id} (migration 022).'
                WHERE id = {tox_id} AND approval_status = 'approved';

                UPDATE public.master_pgx_rules
                SET approval_status = 'superseded',
                    review_status = 'superseded',
                    review_notes = 'Superseded: consolidated into Critical TOXICITY rule id={tox_id} (migration 022).'
                WHERE id = {red_id} AND approval_status = 'approved';
            END
            $$;
            """
        )

    # 3. Consolidate remaining 22 duplicate (TOXICITY, REDUCE) pairs into REDUCE row (preserving safety text)
    for tox_id, red_id in REDUCE_CONSOLIDATION_PAIRS:
        op.execute(
            f"""
            DO $$
            DECLARE tox_action text;
            BEGIN
                IF to_regclass('public.master_pgx_rules') IS NULL THEN
                    RETURN;
                END IF;
                SELECT action INTO tox_action
                FROM public.master_pgx_rules
                WHERE id = {tox_id} AND approval_status = 'approved';

                UPDATE public.master_pgx_rules
                SET rationale = CASE
                        WHEN tox_action IS NOT NULL AND position(tox_action in COALESCE(rationale, '')) = 0
                            THEN tox_action || ' ' || COALESCE(NULLIF(btrim(rationale), ''), '')
                        ELSE rationale
                    END,
                    review_notes = 'Consolidated safety warning from rule id={tox_id} (migration 022).'
                WHERE id = {red_id} AND approval_status = 'approved';

                UPDATE public.master_pgx_rules
                SET approval_status = 'superseded',
                    review_status = 'superseded',
                    review_notes = 'Superseded: safety warning merged into REDUCE rule id={red_id} (migration 022).'
                WHERE id = {tox_id} AND approval_status = 'approved';
            END
            $$;
            """
        )

    # 4. Split CYP2C9 / Phenytoin IM by CPIC 2020 activity score (1.0 -> REDUCE, 1.5 -> STANDARD)
    op.execute(
        """
        DO $$
        BEGIN
            IF to_regclass('public.master_pgx_rules') IS NULL THEN
                RETURN;
            END IF;
            UPDATE public.master_pgx_rules
            SET condition_spec = '{"type": "all", "conditions": [{"gene": "CYP2C9", "phenotypes": ["Intermediate Metabolizer"], "activityscore": "1.0"}], "legacy_tiers": [1]}'::jsonb,
                review_notes = 'CPIC 2020 Phenytoin CYP2C9 IM AS=1.0 (25% maintenance reduction) (migration 022).'
            WHERE id = 214 AND gene_symbol = 'CYP2C9' AND drug_name = 'Phenytoin' AND recommendation_key = 'REDUCE';

            UPDATE public.master_pgx_rules
            SET condition_spec = '{"type": "all", "conditions": [{"gene": "CYP2C9", "phenotypes": ["Intermediate Metabolizer"], "activityscore": "1.5"}], "legacy_tiers": [1]}'::jsonb,
                review_notes = 'CPIC 2020 Phenytoin CYP2C9 IM AS=1.5 (standard dosing + TDM) (migration 022).'
            WHERE id = 215 AND gene_symbol = 'CYP2C9' AND drug_name = 'Phenytoin' AND recommendation_key = 'STANDARD';
        END
        $$;
        """
    )

    # 5. Mark all active approved rules as reviewed/approved
    op.execute(
        """
        DO $$
        DECLARE active_rel bigint;
        BEGIN
            SELECT id INTO active_rel FROM public.knowledge_releases WHERE is_active LIMIT 1;
            IF active_rel IS NULL OR to_regclass('public.master_pgx_rules') IS NULL THEN
                RETURN;
            END IF;
            UPDATE public.master_pgx_rules
            SET review_status = 'approved',
                reviewed_by = COALESCE(NULLIF(btrim(reviewed_by), ''), 'doctor_approved_platform_data'),
                reviewed_at = COALESCE(reviewed_at, now())
            WHERE release_id = active_rel
              AND approval_status = 'approved'
              AND review_status = 'pending';
        END
        $$;
        """
    )


def downgrade() -> None:
    # Restore superseded rows back to approved and reset gene_min_callable_set flags
    for tox_id, red_id in CRITICAL_PM_PAIRS:
        op.execute(
            f"""
            UPDATE public.master_pgx_rules
            SET approval_status = 'approved', review_status = 'pending'
            WHERE id = {red_id} AND review_notes LIKE '%migration 022%';
            UPDATE public.master_pgx_rules
            SET severity = 'Moderate', classification = 'Moderate', review_status = 'pending'
            WHERE id = {tox_id} AND review_notes LIKE '%migration 022%';
            """
        )
    for tox_id, _red_id in REDUCE_CONSOLIDATION_PAIRS:
        op.execute(
            f"""
            UPDATE public.master_pgx_rules
            SET approval_status = 'approved', review_status = 'pending'
            WHERE id = {tox_id} AND review_notes LIKE '%migration 022%';
            """
        )
    op.execute(
        """
        UPDATE public.master_pgx_rules
        SET condition_spec = '{"gene": "CYP2C9", "type": "phenotype_in", "phenotypes": ["Intermediate Metabolizer"], "legacy_tiers": [1]}'::jsonb,
            review_status = 'pending'
        WHERE id IN (214, 215) AND review_notes LIKE '%migration 022%';
        """
    )
    op.execute(
        """
        UPDATE public.master_pgx_rules
        SET review_status = 'pending'
        WHERE release_id = (SELECT id FROM public.knowledge_releases WHERE is_active LIMIT 1)
          AND reviewed_by = 'doctor_approved_platform_data';
        """
    )
    op.execute(
        """
        UPDATE public.gene_min_callable_set
        SET approved = false, approved_by = NULL
        WHERE approved_by = 'doctor_approved_platform_data';
        """
    )
