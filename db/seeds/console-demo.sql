-- Seed data for Console Runner vertical slice
-- This seed creates a demo tenant with sample helpers and installs for local development.
-- User-tenant mappings should be created via the API or admin console with real Clerk user IDs.

insert into app_control.tenants (tenant_id, name)
values ('demo-tenant', 'Demo Tenant')
on conflict (tenant_id) do nothing;

-- Demo user-tenant mapping for local development
-- Replace 'demo-user' with an actual Clerk user ID in your environment
-- e.g., 'user_2abc123...' from your Clerk dashboard
--
-- To add yourself to the demo tenant, run:
-- INSERT INTO app_control.user_tenants (user_id, tenant_id, role) 
-- VALUES ('your-clerk-user-id', 'demo-tenant', 'owner')
-- ON CONFLICT (user_id, tenant_id) DO UPDATE SET role = 'owner';
--
-- For local dev without Clerk, you can use a placeholder:
insert into app_control.user_tenants (user_id, tenant_id, role)
values ('demo-user', 'demo-tenant', 'owner')
on conflict (user_id, tenant_id) do update set role = 'owner';

insert into app_control.helpers (helper_id, owner_tenant_id)
values ('invoice-helper', 'demo-tenant')
on conflict (helper_id) do nothing;

insert into app_control.helpers (helper_id, owner_tenant_id)
values ('slack-summarizer', 'demo-tenant')
on conflict (helper_id) do nothing;

insert into app_control.helper_versions (helper_id, version, manifest)
values (
  'invoice-helper',
  '0.7.0',
  '{
    "schema": "ac.manifest.v1",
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
        "allow_domains": ["api.n8n.local", "n8n-mock"]
      }
    },
    "pricing": {
      "model": "per_run",
      "amount_minor": 50,
      "currency": "USD"
    },
    "guardrails": {
      "budgets": {
        "max_budget_minor": 150,
        "currency": "USD"
      },
      "data_classes": ["financial"]
    },
    "receipt": { "redact": ["inputs.invoice_pdf"] }
  }'::jsonb
)
on conflict (helper_id, version) do update set manifest = excluded.manifest;

insert into app_control.helper_versions (helper_id, version, manifest)
values (
  'slack-summarizer',
  '1.0.0',
  '{
    "schema": "ac.manifest.v1",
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
    "guardrails": {
      "data_classes": ["pii_read"]
    },
    "receipt": { "redact": [] }
  }'::jsonb
)
on conflict (helper_id, version) do update set manifest = excluded.manifest;

insert into app_control.installs (install_id, tenant_id, helper_id, surface)
values ('inst_console_invoice', 'demo-tenant', 'invoice-helper', 'console')
on conflict (install_id) do nothing;

insert into app_control.installs (install_id, tenant_id, helper_id, surface)
values ('inst_console_slack_summarizer', 'demo-tenant', 'slack-summarizer', 'console')
on conflict (install_id) do nothing;

-- Slack surface install for slack-summarizer
insert into app_control.installs (install_id, tenant_id, helper_id, surface)
values ('inst_slack_summarizer', 'demo-tenant', 'slack-summarizer', 'slack')
on conflict (install_id) do nothing;

-- Demo Slack installation (requires real Slack app credentials in production)
-- This is for local development/testing only
insert into app_control.slack_installations (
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
values (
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
on conflict (team_id, tenant_id) do nothing;

-- Link the slack-summarizer helper to the demo Slack installation
insert into app_control.slack_helper_installs (
  slack_helper_install_id,
  slack_installation_id,
  install_id,
  helper_id,
  slash_command,
  is_default,
  is_active
)
values (
  'shi_demo_summarizer',
  'si_demo_installation',
  'inst_slack_summarizer',
  'slack-summarizer',
  'summarize',
  true,
  true
)
on conflict (slack_installation_id, helper_id) do nothing;
