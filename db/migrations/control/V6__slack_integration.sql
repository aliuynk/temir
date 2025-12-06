-- ═══════════════════════════════════════════════════════════════════════════════
-- V6: Slack Integration
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Slack Installations (Workspace Connections)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS slack_installations (
    slack_installation_id VARCHAR(64) PRIMARY KEY DEFAULT 'slack_' || gen_random_uuid()::TEXT,
    
    -- Slack workspace info
    team_id VARCHAR(32) NOT NULL,
    team_name VARCHAR(255) NOT NULL,
    
    -- Bot credentials
    bot_user_id VARCHAR(32) NOT NULL,
    bot_access_token TEXT NOT NULL,
    
    -- Installation metadata
    installed_by_user_id VARCHAR(64) NOT NULL,
    app_id VARCHAR(32) NOT NULL,
    scopes TEXT[] DEFAULT '{}' NOT NULL,
    
    -- Tenant linkage
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT uq_slack_installation_team UNIQUE (team_id)
);

CREATE INDEX idx_slack_installations_tenant ON slack_installations(tenant_id);
CREATE INDEX idx_slack_installations_team ON slack_installations(team_id);
CREATE INDEX idx_slack_installations_active ON slack_installations(is_active) WHERE is_active = TRUE;

COMMENT ON TABLE slack_installations IS 'Slack workspace OAuth installations';

CREATE TRIGGER trg_slack_installations_updated_at
    BEFORE UPDATE ON slack_installations
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Slack Helper Installs (Helper-to-Workspace Mappings)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS slack_helper_installs (
    slack_helper_install_id VARCHAR(64) PRIMARY KEY DEFAULT 'shi_' || gen_random_uuid()::TEXT,
    
    slack_installation_id VARCHAR(64) NOT NULL REFERENCES slack_installations(slack_installation_id) ON DELETE CASCADE,
    install_id VARCHAR(64) NOT NULL REFERENCES installs(install_id) ON DELETE CASCADE,
    helper_id VARCHAR(128) NOT NULL,
    
    -- Slack-specific config
    slash_command VARCHAR(64),
    default_channel_id VARCHAR(32),
    
    is_default BOOLEAN DEFAULT FALSE NOT NULL,
    is_active BOOLEAN DEFAULT TRUE NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_slack_helper_installs_installation ON slack_helper_installs(slack_installation_id);
CREATE INDEX idx_slack_helper_installs_install ON slack_helper_installs(install_id);
CREATE INDEX idx_slack_helper_installs_slash ON slack_helper_installs(slash_command) WHERE slash_command IS NOT NULL;

COMMENT ON TABLE slack_helper_installs IS 'Helpers installed in Slack workspaces';

CREATE TRIGGER trg_slack_helper_installs_updated_at
    BEFORE UPDATE ON slack_helper_installs
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Slack Events (Audit Log)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS slack_events (
    event_id VARCHAR(64) PRIMARY KEY DEFAULT 'sev_' || gen_random_uuid()::TEXT,
    
    team_id VARCHAR(32) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    event_ts VARCHAR(32),
    
    payload JSONB NOT NULL,
    
    status VARCHAR(32) DEFAULT 'received' NOT NULL,
    error_message TEXT,
    run_id VARCHAR(64) REFERENCES runs(run_id) ON DELETE SET NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT chk_slack_event_status CHECK (status IN ('received', 'processing', 'completed', 'failed'))
);

CREATE INDEX idx_slack_events_team ON slack_events(team_id);
CREATE INDEX idx_slack_events_type ON slack_events(event_type);
CREATE INDEX idx_slack_events_status ON slack_events(status);
CREATE INDEX idx_slack_events_created ON slack_events(created_at DESC);

COMMENT ON TABLE slack_events IS 'Slack event audit log for debugging and replay';

