-- Least-privilege read-only role for check_data_quality.py (CI / scheduled runs).
--
-- Apply as a superuser, e.g.:
--   psql "$DATABASE_URL_SYNC" -f backend/scripts/data_quality_readonly_role.sql
-- Then set the password via your secret manager / interactive prompt (never
-- commit a real password):
--   \password pgx_dq_ro
-- And configure the connection in CI as the PGX_DQ_READONLY_DSN secret, e.g.:
--   postgresql://pgx_dq_ro:<password>@<host>:5432/pgx_platform
--
-- The checker additionally opens its session READ ONLY with a statement
-- timeout, so even a misconfigured DSN here cannot write. This role is
-- defense in depth: SELECT only, no INSERT/UPDATE/DELETE/DDL ownership.
--
-- BYPASSRLS is required: several clinical/sample tables carry org-scoped
-- row-level security policies for the application role. Without bypass the
-- checker would see filtered (e.g. empty) tables and report false drift.
-- BYPASSRLS does not grant write access -- the grants below are SELECT only.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgx_dq_ro') THEN
        CREATE ROLE pgx_dq_ro LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;
    END IF;
END
$$;

ALTER ROLE pgx_dq_ro BYPASSRLS;

GRANT CONNECT ON DATABASE pgx_platform TO pgx_dq_ro;
GRANT USAGE ON SCHEMA public TO pgx_dq_ro;
GRANT USAGE ON SCHEMA cpic TO pgx_dq_ro;
GRANT USAGE ON SCHEMA maintenance TO pgx_dq_ro;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO pgx_dq_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA cpic TO pgx_dq_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA maintenance TO pgx_dq_ro;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO pgx_dq_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA cpic GRANT SELECT ON TABLES TO pgx_dq_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA maintenance GRANT SELECT ON TABLES TO pgx_dq_ro;
