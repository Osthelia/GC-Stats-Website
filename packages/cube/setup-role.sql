-- Creates or updates the database role of Cube: read only, "cube" schema only.
-- Run once per environment, after the migrations, as a role allowed to create roles:
--   psql "$DATABASE_URL" -v password="$GCS_CUBE_DB_PASSWORD" -f packages/cube/setup-role.sql
\set ON_ERROR_STOP on

SELECT 'CREATE ROLE gcs_cube LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gcs_cube') \gexec
ALTER ROLE gcs_cube PASSWORD :'password';
ALTER ROLE gcs_cube SET default_transaction_read_only = on;
ALTER ROLE gcs_cube SET statement_timeout = '30s';

SELECT format('GRANT CONNECT ON DATABASE %I TO gcs_cube', current_database()) \gexec
GRANT USAGE ON SCHEMA cube TO gcs_cube;
GRANT SELECT ON ALL TABLES IN SCHEMA cube TO gcs_cube;
-- Views added by later migrations, run by the same role as this script.
ALTER DEFAULT PRIVILEGES IN SCHEMA cube GRANT SELECT ON TABLES TO gcs_cube;
