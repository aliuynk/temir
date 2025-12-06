-- ═══════════════════════════════════════════════════════════════════════════════
-- V2: Hosted Apps (White-Label Deployments)
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS hosted_apps (
    hosted_app_id VARCHAR(64) PRIMARY KEY DEFAULT 'hosted_' || gen_random_uuid()::TEXT,
    install_id VARCHAR(64) NOT NULL REFERENCES installs(install_id) ON DELETE CASCADE,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    helper_id VARCHAR(128) NOT NULL REFERENCES helpers(helper_id) ON DELETE CASCADE,
    
    -- Routing
    subdomain VARCHAR(63) UNIQUE,
    custom_domain VARCHAR(255) UNIQUE,
    
    -- Configuration
    theme JSONB DEFAULT '{}'::JSONB NOT NULL,
    branding JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    -- Pricing override
    price_minor BIGINT DEFAULT 0 NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD' NOT NULL,
    
    -- Status
    published BOOLEAN DEFAULT FALSE NOT NULL,
    
    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_hosted_apps_install ON hosted_apps(install_id);
CREATE INDEX idx_hosted_apps_tenant ON hosted_apps(tenant_id);
CREATE INDEX idx_hosted_apps_subdomain ON hosted_apps(subdomain) WHERE subdomain IS NOT NULL;
CREATE INDEX idx_hosted_apps_custom_domain ON hosted_apps(custom_domain) WHERE custom_domain IS NOT NULL;
CREATE INDEX idx_hosted_apps_published ON hosted_apps(published) WHERE published = TRUE;

COMMENT ON TABLE hosted_apps IS 'White-label hosted deployments of helpers';

CREATE TRIGGER trg_hosted_apps_updated_at
    BEFORE UPDATE ON hosted_apps
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

