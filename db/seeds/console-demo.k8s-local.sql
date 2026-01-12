-- ═══════════════════════════════════════════════════════════════════════════════
-- Console Demo Seed Data (K8s Local)
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- This seed is equivalent to db/seeds/console-demo.sql, but uses webhook URLs
-- that work when the Temporal worker runs INSIDE a local k3d cluster.
--
-- Why: the original seed uses http://localhost:5679, which works when the worker
-- runs on your host. Inside Kubernetes, "localhost" points to the pod itself.
--
-- For k3d, "host.k3d.internal" resolves back to the host machine.
--
-- Usage:
--   make seed-console-k8-local
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- Set search path to app_control schema where all tables reside
SET search_path = app_control, public;

-- ─────────────────────────────────────────────────────────────────────────────
-- Demo Tenant
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO tenants (tenant_id, name, slug, plan)
VALUES ('demo-tenant', 'Demo Tenant', 'demo', 'pro')
ON CONFLICT (tenant_id) DO UPDATE SET 
    name = EXCLUDED.name,
    slug = EXCLUDED.slug;

-- Demo user-tenant mapping for local development
-- Replace 'demo-user' with an actual Clerk user ID in your environment
-- e.g., 'user_2abc123...' from your Clerk dashboard
--
-- To add yourself to the demo tenant, run:
-- INSERT INTO user_tenants (user_id, tenant_id, role) 
-- VALUES ('your-clerk-user-id', 'demo-tenant', 'owner')
-- ON CONFLICT (user_id, tenant_id) DO UPDATE SET role = 'owner';

INSERT INTO user_tenants (user_id, tenant_id, role)
VALUES ('demo-user', 'demo-tenant', 'owner')
ON CONFLICT (user_id, tenant_id) DO UPDATE SET role = 'owner';

-- ─────────────────────────────────────────────────────────────────────────────
-- Demo Helpers
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO helpers (helper_id, owner_tenant_id, name, status, visibility)
VALUES ('invoice-helper', 'demo-tenant', 'Invoice Helper', 'active', 'public')
ON CONFLICT (helper_id) DO NOTHING;

INSERT INTO helpers (helper_id, owner_tenant_id, name, status, visibility)
VALUES ('slack-summarizer', 'demo-tenant', 'Slack Summarizer', 'active', 'public')
ON CONFLICT (helper_id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- Helper Versions (with L1 webhook configuration)
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO helper_versions (helper_id, version, manifest, status)
VALUES (
  'invoice-helper',
  '0.7.0',
  '{
    "schema": "temir.manifest.v1",
    "name": "invoice-helper",
    "version": "0.7.0",
    "description": "Create draft bills from supplier invoices.",
    "categories": ["finance"],
    "surfaces": ["slack", "hosted", "embed", "api"],
    "owner_account_id": "acct_builder_demo",
    "inputs": [
      { "name": "invoice-pdf", "type": "file", "label": "Invoice PDF", "accept": ["application/pdf"] },
      { "name": "vendor-name", "type": "string", "label": "Vendor name" },
      { "name": "currency", "type": "enum", "label": "Currency", "options": [
        { "value": "USD" }, { "value": "EUR" }, { "value": "GBP" }
      ], "default": "USD" },
      { "name": "rush-review", "type": "boolean", "label": "Request rush review", "required": false, "default": false },
      { "name": "notes", "type": "string", "label": "Internal notes", "required": false, "multiline": true }
    ],
    "outputs": [
      { "name": "draft-bill-id", "type": "string", "label": "Draft bill ID" },
      { "name": "amount-total", "type": "number", "label": "Total amount" },
      { "name": "confidence", "type": "number", "label": "Confidence" },
      { "name": "line-items", "type": "json", "label": "Line items" }
    ],
    "permissions": {
      "network": {
        "allow_domains": ["localhost", "127.0.0.1", "n8n-mock", "host.k3d.internal"]
      }
    },
    "pricing": {
      "model": "per_run",
      "amount_minor": 50,
      "currency": "USD"
    },
    "host_requirements": {
      "level": "L1",
      "webhook": {
        "url": "http://host.k3d.internal:5679/webhook/invoice",
        "timeout_ms": 30000
      }
    },
    "guardrails": {
      "budgets": {
        "max_budget_minor": 150,
        "currency": "USD"
      },
      "data_classes": ["financial"]
    },
    "receipt": { "redact": ["inputs.invoice-pdf"] }
  }'::jsonb,
  'published'
)
ON CONFLICT (helper_id, version) DO UPDATE SET manifest = EXCLUDED.manifest;

INSERT INTO helper_versions (helper_id, version, manifest, status)
VALUES (
  'slack-summarizer',
  '1.0.0',
  '{
    "schema": "temir.manifest.v1",
    "name": "slack-summarizer",
    "version": "1.0.0",
    "description": "Summarize Slack threads with action items.",
    "categories": ["productivity"],
    "surfaces": ["slack", "hosted", "embed", "api"],
    "owner_account_id": "acct_builder_demo",
    "inputs": [
      { "name": "thread-url", "type": "string", "label": "Thread URL", "placeholder": "https://slack.com/..." },
      { "name": "mode", "type": "enum", "label": "Summary mode", "options": [
        { "value": "brief", "label": "Brief" },
        { "value": "detailed", "label": "Detailed" }
      ], "default": "brief" }
    ],
    "outputs": [
      { "name": "summary", "type": "string", "label": "Summary" },
      { "name": "action-items", "type": "json", "label": "Action Items" }
    ],
    "permissions": {
      "slack": {
        "scopes": ["channels:history", "chat:write"]
      },
      "network": {
        "allow_domains": ["slack.com"]
      }
    },
    "pricing": {
      "model": "per_run",
      "amount_minor": 10,
      "currency": "USD"
    },
    "host_requirements": {
      "level": "L1",
      "webhook": {
        "url": "http://host.k3d.internal:5679/webhook/summarize",
        "timeout_ms": 30000
      }
    },
    "guardrails": {
      "data_classes": ["pii_read"]
    },
    "receipt": { "redact": [] }
  }'::jsonb,
  'published'
)
ON CONFLICT (helper_id, version) DO UPDATE SET manifest = EXCLUDED.manifest;

-- ─────────────────────────────────────────────────────────────────────────────
-- Installs
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO installs (install_id, tenant_id, helper_id, surface)
VALUES ('inst_console_invoice', 'demo-tenant', 'invoice-helper', 'console')
ON CONFLICT (install_id) DO NOTHING;

INSERT INTO installs (install_id, tenant_id, helper_id, surface)
VALUES ('inst_console_slack_summarizer', 'demo-tenant', 'slack-summarizer', 'console')
ON CONFLICT (install_id) DO NOTHING;

INSERT INTO installs (install_id, tenant_id, helper_id, surface)
VALUES ('inst_slack_summarizer', 'demo-tenant', 'slack-summarizer', 'slack')
ON CONFLICT (install_id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- Demo Slack Installation (for local development only)
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO slack_installations (
  slack_installation_id,
  team_id,
  team_name,
  bot_user_id,
  bot_access_token,
  installed_by_user_id,
  app_id,
  scopes,
  tenant_id,
  is_active
)
VALUES (
  'si_demo_installation',
  'T_DEMO_TEAM',
  'Demo Slack Workspace',
  'U_DEMO_BOT',
  'xoxb-demo-token-placeholder',
  'U_DEMO_INSTALLER',
  'A_DEMO_APP',
  ARRAY['commands', 'chat:write', 'chat:write.public', 'app_mentions:read', 'im:history', 'im:read', 'im:write'],
  'demo-tenant',
  true
)
ON CONFLICT (slack_installation_id) DO NOTHING;

INSERT INTO slack_helper_installs (
  slack_helper_install_id,
  slack_installation_id,
  install_id,
  helper_id,
  slash_command,
  is_default,
  is_active
)
VALUES (
  'shi_demo_summarizer',
  'si_demo_installation',
  'inst_slack_summarizer',
  'slack-summarizer',
  'summarize',
  true,
  true
)
ON CONFLICT (slack_helper_install_id) DO NOTHING;

-- ═══════════════════════════════════════════════════════════════════════════════
-- Success message
-- ═══════════════════════════════════════════════════════════════════════════════
DO $$
BEGIN
  RAISE NOTICE '✅ Console demo data (k8s-local) seeded successfully';
END $$;

