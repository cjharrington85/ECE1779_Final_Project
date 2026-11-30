-- Adds the site-wide admin flag to an existing database.
-- Idempotent: safe to run more than once.
--   psql -U taskapp -d taskapp -f 002_site_admin.sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_site_admin BOOLEAN NOT NULL DEFAULT false;
