-- ═══════════════════════════════════════════════════════════════════════════════
-- V11: Create app_control Schema and Migrate Tables
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- The application code uses Kysely with `.withSchema('app_control')` for all
-- queries. This migration creates the schema and moves all tables from public
-- to app_control for consistency.
--
-- This is idempotent - it handles cases where:
-- 1. Tables are in public schema (fresh install after previous migrations)
-- 2. Tables are already in app_control (previously migrated manually)
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- Create the app_control schema if it doesn't exist
CREATE SCHEMA IF NOT EXISTS app_control;

-- Function to safely move a table from public to app_control
-- Does nothing if the table is already in app_control or doesn't exist in public
CREATE OR REPLACE FUNCTION migrate_table_to_app_control(p_table_name TEXT)
RETURNS VOID AS $$
BEGIN
    -- Check if table exists in public but not in app_control
    IF EXISTS (
        SELECT 1 FROM information_schema.tables t
        WHERE t.table_schema = 'public' AND t.table_name = p_table_name
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.tables t
        WHERE t.table_schema = 'app_control' AND t.table_name = p_table_name
    ) THEN
        EXECUTE format('ALTER TABLE public.%I SET SCHEMA app_control', p_table_name);
        RAISE NOTICE 'Moved table % to app_control schema', p_table_name;
    ELSE
        RAISE NOTICE 'Table % already in app_control or does not exist in public', p_table_name;
    END IF;
END;
$$ LANGUAGE plpgsql;

-- Move all control plane tables to app_control schema
-- Order matters due to foreign key dependencies (parent tables first)
SELECT migrate_table_to_app_control('tenants');
SELECT migrate_table_to_app_control('helpers');
SELECT migrate_table_to_app_control('helper_versions');
SELECT migrate_table_to_app_control('installs');
SELECT migrate_table_to_app_control('hosted_apps');
SELECT migrate_table_to_app_control('runs');
SELECT migrate_table_to_app_control('run_events');
SELECT migrate_table_to_app_control('run_outputs');
SELECT migrate_table_to_app_control('receipts');
SELECT migrate_table_to_app_control('user_tenants');
SELECT migrate_table_to_app_control('tenant_invitations');
SELECT migrate_table_to_app_control('slack_installations');
SELECT migrate_table_to_app_control('slack_helper_installs');
SELECT migrate_table_to_app_control('slack_events');
SELECT migrate_table_to_app_control('uploads');
SELECT migrate_table_to_app_control('stripe_customers');
SELECT migrate_table_to_app_control('stripe_connected_accounts');
SELECT migrate_table_to_app_control('subscriptions');
SELECT migrate_table_to_app_control('payment_intents');
SELECT migrate_table_to_app_control('stripe_webhook_events');
SELECT migrate_table_to_app_control('refunds');
SELECT migrate_table_to_app_control('payout_batches');
SELECT migrate_table_to_app_control('stripe_transfers');
SELECT migrate_table_to_app_control('publisher_balances');
SELECT migrate_table_to_app_control('spend_alert_configs');
SELECT migrate_table_to_app_control('hosts');
SELECT migrate_table_to_app_control('host_jobs');

-- Also move the update_updated_at_column function if it exists in public
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON p.pronamespace = n.oid
        WHERE n.nspname = 'public' AND p.proname = 'update_updated_at_column'
    ) THEN
        ALTER FUNCTION public.update_updated_at_column() SET SCHEMA app_control;
        RAISE NOTICE 'Moved function update_updated_at_column to app_control schema';
    END IF;
END $$;

-- Clean up the helper function
DROP FUNCTION IF EXISTS migrate_table_to_app_control(TEXT);

-- ═══════════════════════════════════════════════════════════════════════════════
-- Verification
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
    table_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO table_count
    FROM information_schema.tables
    WHERE table_schema = 'app_control' AND table_type = 'BASE TABLE';
    
    RAISE NOTICE 'Migration complete: % tables in app_control schema', table_count;
END $$;

