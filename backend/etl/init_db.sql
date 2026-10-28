-- Unified schema for the pharma intelligence platform.
-- Run automatically by etl/init_db.py -- you normally don't need to run this by hand.

-- pg_trgm powers fuzzy/typo-tolerant search (replaces the old in-Python
-- rapidfuzz matching, which didn't scale, and the hand-built `suggestions`/
-- `autocomplete` tables, which were updated separately from the data and
-- could drift out of sync).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS products (
    id                      BIGSERIAL PRIMARY KEY,
    product_type            TEXT NOT NULL,
    original_id             TEXT,
    name                    TEXT,
    brand                   TEXT,
    generic_name            TEXT,
    mrp                     TEXT,
    mrp_value               NUMERIC,
    primary_use             TEXT,
    side_effects            TEXT,
    directions_for_use      TEXT,
    prescription_required   TEXT,
    image_url               TEXT,
    alpha_section           TEXT,
    category                TEXT,
    row_hash                TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_type ON products (product_type);
CREATE INDEX IF NOT EXISTS idx_products_alpha ON products (alpha_section);
CREATE INDEX IF NOT EXISTS idx_products_category ON products (category);
CREATE INDEX IF NOT EXISTS idx_products_original_id ON products (original_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_row_hash ON products (row_hash);

-- Trigram indexes power ILIKE '%term%' and the `%`/similarity() fuzzy
-- matching used in app/services/drug_lookup_service.py
CREATE INDEX IF NOT EXISTS idx_products_name_trgm ON products USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_products_brand_trgm ON products USING GIN (brand gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_products_generic_trgm ON products USING GIN (generic_name gin_trgm_ops);

CREATE TABLE IF NOT EXISTS pgx_annotations (
    id                  BIGSERIAL PRIMARY KEY,
    chemical_name       TEXT,
    gene_symbols        TEXT,
    pmid                TEXT,
    variation_name      TEXT,
    annotation_text     TEXT,
    raw_data            JSONB,
    row_hash            TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pgx_chemical_name ON pgx_annotations (chemical_name);
CREATE INDEX IF NOT EXISTS idx_pgx_chemical_name_trgm ON pgx_annotations USING GIN (chemical_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_pgx_raw_data ON pgx_annotations USING GIN (raw_data);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pgx_row_hash ON pgx_annotations (row_hash);

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS file_uploads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    filename TEXT NOT NULL,
    file_type TEXT NOT NULL,
    detected_target TEXT,
    detection_confidence NUMERIC,
    status TEXT NOT NULL DEFAULT 'pending',
    total_rows INTEGER,
    inserted_rows INTEGER,
    skipped_rows INTEGER,
    error_message TEXT,
    column_mapping JSONB,
    preview_data JSONB,
    temp_file_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    committed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_file_uploads_status ON file_uploads (status);
CREATE INDEX IF NOT EXISTS idx_file_uploads_created_at ON file_uploads (created_at);
