"""Sync lagging sequences, add 2 missing FK indexes, and align gene_min_callable_set.created_at NOT NULL.

Revision ID: 020
Revises: 019

Fixes:
1. Synchronizes 5 owned sequences that were left behind MAX(pk) after explicit-ID
   seeding in migration 014 (`pgx_engine_guideline_rules`, `pgx_panel_medicines`,
   `pgx_specialties_order`, `pgx_cpic_snapshot_meta`, `pgx_dosage_plausibility_checks`).
2. Adds supporting indexes for the 2 foreign keys flagged by check_data_quality.py:
   - `idx_cpic_guidelines_guideline` on `public.cpic_guidelines (guideline)`
   - `idx_pgx_engine_guideline_rules_drug` on `public.pgx_engine_guideline_rules (drug)`
3. Sets `public.gene_min_callable_set.created_at` to NOT NULL (with `now()` default
   if missing) to match SQLAlchemy ORM `app.models.GeneMinCallableSet`.
"""

from alembic import op

revision = "020"
down_revision = "019"
branch_labels = None
depends_on = None

# (table_name, pk_col, seq_name)
SEQUENCE_TARGETS = (
    ("pgx_cpic_snapshot_meta", "id", "pgx_cpic_snapshot_meta_id_seq"),
    ("pgx_dosage_plausibility_checks", "id", "pgx_dosage_plausibility_checks_id_seq"),
    ("pgx_engine_guideline_rules", "id", "pgx_engine_guideline_rules_id_seq"),
    ("pgx_panel_medicines", "sort_order", "pgx_panel_medicines_sort_order_seq"),
    ("pgx_specialties_order", "sort_order", "pgx_specialties_order_sort_order_seq"),
)

# (index_name, table_name, column_name)
FK_INDEX_TARGETS = (
    ("idx_cpic_guidelines_guideline", "cpic_guidelines", "guideline"),
    ("idx_pgx_engine_guideline_rules_drug", "pgx_engine_guideline_rules", "drug"),
)


def upgrade() -> None:
    # 1. Sync lagging sequences to GREATEST(current_seq, MAX(pk))
    for tbl, col, seq in SEQUENCE_TARGETS:
        op.execute(
            f"""
            DO $$
            DECLARE
                max_val bigint;
                cur_val bigint;
                cur_called boolean;
                next_val bigint;
            BEGIN
                IF to_regclass('public.{tbl}') IS NULL OR to_regclass('public.{seq}') IS NULL THEN
                    RETURN;
                END IF;
                SELECT COALESCE(MAX({col}), 0) INTO max_val FROM public.{tbl};
                SELECT last_value, is_called INTO cur_val, cur_called FROM public.{seq};
                IF max_val > 0 AND max_val > (CASE WHEN cur_called THEN cur_val ELSE cur_val - 1 END) THEN
                    next_val := max_val;
                    PERFORM setval('public.{seq}', next_val, true);
                END IF;
            END
            $$;
            """
        )

    # 2. Add supporting indexes for FK columns flagged by check_data_quality.py
    for idx_name, tbl, col in FK_INDEX_TARGETS:
        op.execute(
            f"""
            DO $$
            BEGIN
                IF to_regclass('public.{tbl}') IS NOT NULL
                   AND NOT EXISTS (
                       SELECT 1 FROM pg_indexes
                       WHERE schemaname = 'public' AND indexname = '{idx_name}'
                   ) THEN
                    EXECUTE format('CREATE INDEX %I ON public.%I (%I)', '{idx_name}', '{tbl}', '{col}');
                END IF;
            END
            $$;
            """
        )

    # 3. Align gene_min_callable_set.created_at nullability with ORM model
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = 'gene_min_callable_set'
                  AND column_name = 'created_at'
                  AND is_nullable = 'YES'
            ) THEN
                UPDATE public.gene_min_callable_set SET created_at = now() WHERE created_at IS NULL;
                ALTER TABLE public.gene_min_callable_set ALTER COLUMN created_at SET DEFAULT now();
                ALTER TABLE public.gene_min_callable_set ALTER COLUMN created_at SET NOT NULL;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = 'gene_min_callable_set'
                  AND column_name = 'created_at'
                  AND is_nullable = 'NO'
            ) THEN
                ALTER TABLE public.gene_min_callable_set ALTER COLUMN created_at DROP NOT NULL;
            END IF;
        END
        $$;
        """
    )
    for idx_name, _tbl, _col in FK_INDEX_TARGETS:
        op.execute(f"DROP INDEX IF EXISTS public.{idx_name}")
    # Sequence advances are intentionally not rewound on downgrade to avoid key collisions.
