-- ═══════════════════════════════════════════════════════════════════════════════
-- V5: Create app_ledger Schema and Migrate Objects
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- The application code expects ALL ledger reads/writes to use the `app_ledger`
-- schema (e.g. `app_ledger.ledger_entries`).
--
-- Earlier ledger migrations created objects in the `public` schema. This
-- migration creates `app_ledger` and moves all ledger tables/views/functions
-- for consistency.
--
-- This migration is intentionally idempotent and safe for:
--   1) Fresh installs (objects exist in public)
--   2) Environments already migrated (objects already in app_ledger)
--
-- If BOTH public.* and app_ledger.* variants exist for the same object, we
-- abort with a clear error to avoid silently using the wrong data set.
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- Create the app_ledger schema if it doesn't exist
CREATE SCHEMA IF NOT EXISTS app_ledger;

-- Safety checks: prevent ambiguous state where both schemas contain the same object
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'ledger_accounts'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'app_ledger' AND table_name = 'ledger_accounts'
  ) THEN
    RAISE EXCEPTION 'Ambiguous ledger schema: both public.ledger_accounts and app_ledger.ledger_accounts exist. Resolve before continuing.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'ledger_entries'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'app_ledger' AND table_name = 'ledger_entries'
  ) THEN
    RAISE EXCEPTION 'Ambiguous ledger schema: both public.ledger_entries and app_ledger.ledger_entries exist. Resolve before continuing.';
  END IF;
END $$;

-- Function to safely move a table from public to app_ledger
CREATE OR REPLACE FUNCTION migrate_table_to_app_ledger(p_table_name TEXT)
RETURNS VOID AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables t
    WHERE t.table_schema = 'public' AND t.table_name = p_table_name
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.tables t
    WHERE t.table_schema = 'app_ledger' AND t.table_name = p_table_name
  ) THEN
    EXECUTE format('ALTER TABLE public.%I SET SCHEMA app_ledger', p_table_name);
    RAISE NOTICE 'Moved table % to app_ledger schema', p_table_name;
  ELSE
    RAISE NOTICE 'Table % already in app_ledger or does not exist in public', p_table_name;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- Move core ledger tables (order matters for foreign keys)
SELECT migrate_table_to_app_ledger('ledger_accounts');
SELECT migrate_table_to_app_ledger('ledger_entries');
SELECT migrate_table_to_app_ledger('ledger_audit_log');
SELECT migrate_table_to_app_ledger('balance_checkpoints');

-- Move materialized view + views (if present)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_matviews
    WHERE schemaname = 'public' AND matviewname = 'ledger_account_balances'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_matviews
    WHERE schemaname = 'app_ledger' AND matviewname = 'ledger_account_balances'
  ) THEN
    ALTER MATERIALIZED VIEW public.ledger_account_balances SET SCHEMA app_ledger;
    RAISE NOTICE 'Moved materialized view ledger_account_balances to app_ledger schema';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'vw_tenant_balances'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'app_ledger' AND table_name = 'vw_tenant_balances'
  ) THEN
    ALTER VIEW public.vw_tenant_balances SET SCHEMA app_ledger;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'vw_hosting_balances'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'app_ledger' AND table_name = 'vw_hosting_balances'
  ) THEN
    ALTER VIEW public.vw_hosting_balances SET SCHEMA app_ledger;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'vw_publisher_earnings'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'app_ledger' AND table_name = 'vw_publisher_earnings'
  ) THEN
    ALTER VIEW public.vw_publisher_earnings SET SCHEMA app_ledger;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'vw_hosting_usage_by_helper'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'app_ledger' AND table_name = 'vw_hosting_usage_by_helper'
  ) THEN
    ALTER VIEW public.vw_hosting_usage_by_helper SET SCHEMA app_ledger;
  END IF;
END $$;

-- Function to safely move a function from public to app_ledger by name.
-- Uses identity arguments to disambiguate overloads.
CREATE OR REPLACE FUNCTION migrate_function_to_app_ledger(p_function_name TEXT)
RETURNS VOID AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT
      p.oid AS oid,
      pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = p_function_name
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_proc p2
      JOIN pg_namespace n2 ON n2.oid = p2.pronamespace
      WHERE n2.nspname = 'app_ledger'
        AND p2.proname = p_function_name
        AND pg_get_function_identity_arguments(p2.oid) = r.args
    ) THEN
      EXECUTE format('ALTER FUNCTION public.%I(%s) SET SCHEMA app_ledger', p_function_name, r.args);
      RAISE NOTICE 'Moved function %(%s) to app_ledger schema', p_function_name, r.args;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- Move ledger helper functions
SELECT migrate_function_to_app_ledger('refresh_ledger_account_balances');
SELECT migrate_function_to_app_ledger('verify_ledger_integrity');
SELECT migrate_function_to_app_ledger('get_account_balance');
SELECT migrate_function_to_app_ledger('prevent_ledger_modification');

-- Clean up helper functions
DROP FUNCTION IF EXISTS migrate_table_to_app_ledger(TEXT);
DROP FUNCTION IF EXISTS migrate_function_to_app_ledger(TEXT);

-- Verification: the ledger entries table must exist in app_ledger after migration
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'app_ledger' AND table_name = 'ledger_entries'
  ) THEN
    RAISE EXCEPTION 'Ledger migration incomplete: app_ledger.ledger_entries not found';
  END IF;
END $$;

