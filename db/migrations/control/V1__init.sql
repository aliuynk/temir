-- ═══════════════════════════════════════════════════════════════════════════════
-- V1: Control Database Initialization
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- Database: temir_control
-- Purpose: Operational control plane data
--
-- Tables:
--   - tenants: Multi-tenant organizations
--   - helpers: Published helper definitions
--   - helper_versions: Versioned helper manifests
--   - installs: Helper installations per tenant
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ─────────────────────────────────────────────────────────────────────────────
-- Tenants (Multi-tenant Organizations)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tenants (
    tenant_id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(63) UNIQUE,
    plan VARCHAR(32) DEFAULT 'free',
    settings JSONB DEFAULT '{}'::JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_tenants_slug ON tenants(slug);
CREATE INDEX idx_tenants_plan ON tenants(plan);

COMMENT ON TABLE tenants IS 'Multi-tenant organizations';
COMMENT ON COLUMN tenants.slug IS 'URL-safe identifier for subdomain routing';

-- ─────────────────────────────────────────────────────────────────────────────
-- Helpers (Published Helper Definitions)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS helpers (
    helper_id VARCHAR(128) PRIMARY KEY,
    owner_tenant_id VARCHAR(64) REFERENCES tenants(tenant_id) ON DELETE SET NULL,
    name VARCHAR(255),
    status VARCHAR(32) DEFAULT 'active',
    visibility VARCHAR(32) DEFAULT 'public',
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_helpers_owner ON helpers(owner_tenant_id);
CREATE INDEX idx_helpers_status ON helpers(status);

COMMENT ON TABLE helpers IS 'Published helper definitions';

-- ─────────────────────────────────────────────────────────────────────────────
-- Helper Versions (Versioned Manifests)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS helper_versions (
    helper_id VARCHAR(128) REFERENCES helpers(helper_id) ON DELETE CASCADE,
    version VARCHAR(32) NOT NULL,
    manifest JSONB NOT NULL,
    status VARCHAR(32) DEFAULT 'published',
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    published_at TIMESTAMPTZ,
    
    PRIMARY KEY (helper_id, version)
);

CREATE INDEX idx_helper_versions_status ON helper_versions(status);
CREATE INDEX idx_helper_versions_created ON helper_versions(created_at DESC);

-- Index for querying by execution level
CREATE INDEX idx_helper_versions_execution_level 
    ON helper_versions ((manifest->'host_requirements'->>'level'));

COMMENT ON TABLE helper_versions IS 'Versioned helper manifests following temir.manifest.v1 schema';

-- ─────────────────────────────────────────────────────────────────────────────
-- Installs (Helper Installations per Tenant)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS installs (
    install_id VARCHAR(64) PRIMARY KEY DEFAULT 'inst_' || gen_random_uuid()::TEXT,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    helper_id VARCHAR(128) NOT NULL REFERENCES helpers(helper_id) ON DELETE CASCADE,
    surface VARCHAR(32) NOT NULL,
    install_pricing JSONB DEFAULT '{}'::JSONB NOT NULL,
    trial_runs_used INTEGER DEFAULT 0 NOT NULL,
    trial_credits_used_minor BIGINT DEFAULT 0 NOT NULL,
    config JSONB DEFAULT '{}'::JSONB NOT NULL,
    status VARCHAR(32) DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT uq_installs_tenant_helper_surface UNIQUE (tenant_id, helper_id, surface)
);

CREATE INDEX idx_installs_tenant ON installs(tenant_id);
CREATE INDEX idx_installs_helper ON installs(helper_id);
CREATE INDEX idx_installs_surface ON installs(surface);

COMMENT ON TABLE installs IS 'Helper installations linking tenants to helpers';

-- ─────────────────────────────────────────────────────────────────────────────
-- Trigger: Auto-update updated_at
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_tenants_updated_at
    BEFORE UPDATE ON tenants
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_helpers_updated_at
    BEFORE UPDATE ON helpers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trg_installs_updated_at
    BEFORE UPDATE ON installs
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

