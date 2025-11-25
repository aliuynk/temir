-- Slack workspace installations for the Slack surface
-- Each row represents a Slack app installation in a workspace

CREATE TABLE IF NOT EXISTS app_control.slack_installations (
  slack_installation_id TEXT PRIMARY KEY,
  
  -- Slack workspace info
  team_id TEXT NOT NULL,
  team_name TEXT NOT NULL,
  
  -- Bot credentials (encrypted at rest in production)
  bot_user_id TEXT NOT NULL,
  bot_access_token TEXT NOT NULL,
  
  -- User who installed (for audit)
  installed_by_user_id TEXT NOT NULL,
  
  -- App info
  app_id TEXT NOT NULL,
  
  -- Scopes granted
  scopes TEXT[] NOT NULL DEFAULT '{}',
  
  -- Link to our tenant
  tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
  
  -- Status
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  -- Ensure one installation per team per tenant
  CONSTRAINT uq_slack_team_tenant UNIQUE (team_id, tenant_id)
);

-- Index for looking up installation by team (most common query from Slack events)
CREATE INDEX IF NOT EXISTS idx_slack_installations_team_id 
  ON app_control.slack_installations(team_id) WHERE is_active = TRUE;

-- Index for tenant lookups
CREATE INDEX IF NOT EXISTS idx_slack_installations_tenant_id 
  ON app_control.slack_installations(tenant_id);

-- Slack helper installs - links a helper to a Slack installation
-- Each row means "this helper is available in this Slack workspace"
CREATE TABLE IF NOT EXISTS app_control.slack_helper_installs (
  slack_helper_install_id TEXT PRIMARY KEY,
  
  -- Parent Slack installation
  slack_installation_id TEXT NOT NULL 
    REFERENCES app_control.slack_installations(slack_installation_id) ON DELETE CASCADE,
  
  -- Base install record
  install_id TEXT NOT NULL 
    REFERENCES app_control.installs(install_id) ON DELETE CASCADE,
  
  -- Helper being installed
  helper_id TEXT NOT NULL 
    REFERENCES app_control.helpers(helper_id) ON DELETE CASCADE,
  
  -- Slack-specific config
  slash_command TEXT,           -- e.g., "/invoice" (without the /)
  default_channel_id TEXT,      -- Default channel for responses
  
  -- Is this the default helper for the workspace?
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  
  -- Status
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  -- Ensure one install per helper per Slack installation
  CONSTRAINT uq_slack_helper_per_installation UNIQUE (slack_installation_id, helper_id)
);

-- Index for looking up helpers in a Slack installation
CREATE INDEX IF NOT EXISTS idx_slack_helper_installs_installation 
  ON app_control.slack_helper_installs(slack_installation_id) WHERE is_active = TRUE;

-- Index for looking up by slash command
CREATE INDEX IF NOT EXISTS idx_slack_helper_installs_command 
  ON app_control.slack_helper_installs(slack_installation_id, slash_command) 
  WHERE slash_command IS NOT NULL AND is_active = TRUE;

-- Slack event log for debugging and audit
CREATE TABLE IF NOT EXISTS app_control.slack_events (
  event_id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  
  -- Event metadata
  team_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_ts TEXT,
  
  -- Request data (redacted where sensitive)
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  
  -- Processing status
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processing', 'completed', 'failed')),
  error_message TEXT,
  
  -- Linked run if triggered
  run_id TEXT REFERENCES app_control.runs(run_id) ON DELETE SET NULL,
  
  -- Timestamp
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for recent events by team
CREATE INDEX IF NOT EXISTS idx_slack_events_team_ts 
  ON app_control.slack_events(team_id, created_at DESC);

-- Partition-friendly index for cleanup
CREATE INDEX IF NOT EXISTS idx_slack_events_created 
  ON app_control.slack_events(created_at);

-- Comments
COMMENT ON TABLE app_control.slack_installations IS 'Slack workspace installations. Each row is a Slack app install.';
COMMENT ON TABLE app_control.slack_helper_installs IS 'Helpers installed in Slack workspaces. Links helpers to Slack installations.';
COMMENT ON TABLE app_control.slack_events IS 'Audit log of Slack events received. Used for debugging and monitoring.';

