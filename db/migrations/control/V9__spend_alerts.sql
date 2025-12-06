-- ═══════════════════════════════════════════════════════════════════════════════
-- V9: Spend Alerts Configuration
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS spend_alert_configs (
    tenant_id VARCHAR(64) PRIMARY KEY REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    
    enabled BOOLEAN DEFAULT FALSE NOT NULL,
    monthly_limit_minor BIGINT,
    warning_threshold_percent INTEGER DEFAULT 80 NOT NULL,
    hard_limit BOOLEAN DEFAULT FALSE NOT NULL,
    email_alerts BOOLEAN DEFAULT TRUE NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT chk_warning_threshold CHECK (warning_threshold_percent >= 0 AND warning_threshold_percent <= 100)
);

CREATE INDEX idx_spend_alert_configs_enabled ON spend_alert_configs(enabled) WHERE enabled = TRUE;

COMMENT ON TABLE spend_alert_configs IS 'Per-tenant spend alert and budget configuration';
COMMENT ON COLUMN spend_alert_configs.monthly_limit_minor IS 'Monthly spending limit in minor units (cents). NULL means unlimited.';
COMMENT ON COLUMN spend_alert_configs.warning_threshold_percent IS 'Percentage of limit at which to trigger warning alerts (default 80%)';
COMMENT ON COLUMN spend_alert_configs.hard_limit IS 'If true, block runs when limit is exceeded';

CREATE TRIGGER trg_spend_alert_configs_updated_at
    BEFORE UPDATE ON spend_alert_configs
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

