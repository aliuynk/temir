-- V19: Spend Alerts Configuration
-- Stores per-tenant spend alert and budget configuration

CREATE TABLE IF NOT EXISTS app_control.spend_alert_configs (
    tenant_id TEXT PRIMARY KEY REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT false,
    monthly_limit_minor BIGINT,
    warning_threshold_percent INTEGER NOT NULL DEFAULT 80 CHECK (warning_threshold_percent >= 0 AND warning_threshold_percent <= 100),
    hard_limit BOOLEAN NOT NULL DEFAULT false,
    email_alerts BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for quick lookup
CREATE INDEX IF NOT EXISTS idx_spend_alert_configs_enabled 
    ON app_control.spend_alert_configs(enabled) 
    WHERE enabled = true;

-- Add comment
COMMENT ON TABLE app_control.spend_alert_configs IS 'Per-tenant spend alert and budget configuration';
COMMENT ON COLUMN app_control.spend_alert_configs.monthly_limit_minor IS 'Monthly spending limit in minor units (cents). NULL means unlimited.';
COMMENT ON COLUMN app_control.spend_alert_configs.warning_threshold_percent IS 'Percentage of limit at which to trigger warning alerts (default 80%)';
COMMENT ON COLUMN app_control.spend_alert_configs.hard_limit IS 'If true, block runs when limit is exceeded';
COMMENT ON COLUMN app_control.spend_alert_configs.email_alerts IS 'If true, send email notifications for alerts';

