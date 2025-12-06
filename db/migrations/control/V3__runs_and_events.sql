-- ═══════════════════════════════════════════════════════════════════════════════
-- V3: Runs and Run Events
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Runs (Helper Execution Records)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS runs (
    run_id VARCHAR(64) PRIMARY KEY DEFAULT 'run_' || gen_random_uuid()::TEXT,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    install_id VARCHAR(64) NOT NULL REFERENCES installs(install_id) ON DELETE CASCADE,
    helper_id VARCHAR(128) NOT NULL,
    helper_version VARCHAR(32) NOT NULL,
    
    -- Execution context
    surface VARCHAR(32) NOT NULL,
    status VARCHAR(32) DEFAULT 'pending' NOT NULL,
    
    -- Execution level (L1=webhook, L2=container, L3=trusted)
    execution_level VARCHAR(2) DEFAULT 'L1' CHECK (execution_level IN ('L1', 'L2', 'L3')),
    builder_tenant_id VARCHAR(64),
    
    -- Pricing & costs
    price_minor BIGINT DEFAULT 0 NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD' NOT NULL,
    platform_cost_minor BIGINT DEFAULT 0 NOT NULL,
    estimated_cost_minor BIGINT DEFAULT 0 NOT NULL,
    actual_cost_minor BIGINT DEFAULT 0 NOT NULL,
    
    -- Input/Output
    inputs JSONB DEFAULT '{}'::JSONB NOT NULL,
    outputs JSONB DEFAULT '{}'::JSONB NOT NULL,
    error JSONB,
    
    -- Execution metadata
    host_id VARCHAR(64),
    resource_profile VARCHAR(32),
    container_image TEXT,
    execution_metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    policy_snapshot JSONB,
    
    -- Receipt linkage
    receipt_id VARCHAR(64),
    
    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

-- Primary access patterns
CREATE INDEX idx_runs_tenant ON runs(tenant_id);
CREATE INDEX idx_runs_install ON runs(install_id);
CREATE INDEX idx_runs_helper ON runs(helper_id);
CREATE INDEX idx_runs_status ON runs(status);
CREATE INDEX idx_runs_created ON runs(created_at DESC);

-- For builder hosting credits queries
CREATE INDEX idx_runs_builder_tenant ON runs(builder_tenant_id) WHERE builder_tenant_id IS NOT NULL;

-- For finding pending/running runs
CREATE INDEX idx_runs_status_builder ON runs(status, builder_tenant_id)
    WHERE status IN ('pending', 'running');

-- Composite index for common queries
CREATE INDEX idx_runs_tenant_status_created ON runs(tenant_id, status, created_at DESC);

COMMENT ON TABLE runs IS 'Helper execution records';
COMMENT ON COLUMN runs.execution_level IS 'L1=webhook, L2=native container, L3=trusted container';

CREATE TRIGGER trg_runs_updated_at
    BEFORE UPDATE ON runs
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Run Events (Status Transitions for SSE)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS run_events (
    event_id VARCHAR(64) PRIMARY KEY DEFAULT 'evt_' || gen_random_uuid()::TEXT,
    run_id VARCHAR(64) NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    status VARCHAR(32) NOT NULL,
    detail JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_run_events_run ON run_events(run_id);
CREATE INDEX idx_run_events_created ON run_events(created_at DESC);

-- Composite for SSE polling
CREATE INDEX idx_run_events_run_created ON run_events(run_id, created_at DESC);

COMMENT ON TABLE run_events IS 'Run status transitions for SSE streaming';

