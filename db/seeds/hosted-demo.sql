-- ═══════════════════════════════════════════════════════════════════════════════
-- Hosted App Demo Seed Data
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- This seed creates a hosted app for the invoice-helper demo.
-- Run against the temir_control database AFTER console-demo.sql.
--
-- Usage:
--   make seed-hosted
--   # or directly:
--   docker exec -i temir-postgres-control psql -U temir_control_user -d temir_control < db/seeds/hosted-demo.sql
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- Set search path to app_control schema where all tables reside
SET search_path = app_control, public;

-- ─────────────────────────────────────────────────────────────────────────────
-- Hosted Install
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO installs (install_id, tenant_id, helper_id, surface)
VALUES ('inst_hosted_invoice', 'demo-tenant', 'invoice-helper', 'hosted')
ON CONFLICT (install_id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- Hosted App Configuration
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO hosted_apps (
  hosted_app_id,
  install_id,
  tenant_id,
  helper_id,
  subdomain,
  custom_domain,
  theme,
  branding,
  price_minor,
  currency,
  published
)
VALUES (
  'ha_demo_invoice',
  'inst_hosted_invoice',
  'demo-tenant',
  'invoice-helper',
  'demo-invoice',
  NULL,
  '{
    "name": "Invoice Ops",
    "primary": "#5b21b6",
    "secondary": "#7c3aed",
    "font": "Inter"
  }'::jsonb,
  '{
    "logo_url": null,
    "favicon_url": null,
    "company_name": "Demo Company"
  }'::jsonb,
  50,
  'USD',
  true
)
ON CONFLICT (hosted_app_id) DO UPDATE SET
  theme = EXCLUDED.theme,
  branding = EXCLUDED.branding,
  published = EXCLUDED.published;

-- ═══════════════════════════════════════════════════════════════════════════════
-- Success message
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$
BEGIN
  RAISE NOTICE '✅ Hosted demo data seeded successfully';
END $$;
