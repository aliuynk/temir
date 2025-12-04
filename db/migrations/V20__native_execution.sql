-- V20: Native Execution Support
-- Adds support for L2/L3 container execution and hosting credits tracking

-- =============================================================================
-- Add execution metadata to runs table
-- =============================================================================

ALTER TABLE app_control.runs
ADD COLUMN IF NOT EXISTS execution_level VARCHAR(2) DEFAULT 'L1' 
  CHECK (execution_level IN ('L1', 'L2', 'L3'));

ALTER TABLE app_control.runs
ADD COLUMN IF NOT EXISTS builder_tenant_id VARCHAR(64);

ALTER TABLE app_control.runs
ADD COLUMN IF NOT EXISTS estimated_cost_minor BIGINT DEFAULT 0;

ALTER TABLE app_control.runs
ADD COLUMN IF NOT EXISTS actual_cost_minor BIGINT DEFAULT 0;

ALTER TABLE app_control.runs
ADD COLUMN IF NOT EXISTS resource_profile VARCHAR(32);

ALTER TABLE app_control.runs
ADD COLUMN IF NOT EXISTS container_image TEXT;

ALTER TABLE app_control.runs
ADD COLUMN IF NOT EXISTS execution_metadata JSONB DEFAULT '{}';

COMMENT ON COLUMN app_control.runs.execution_level IS 'L1=webhook, L2=native container, L3=trusted container';
COMMENT ON COLUMN app_control.runs.builder_tenant_id IS 'Tenant ID of the helper builder (for hosting credits)';
COMMENT ON COLUMN app_control.runs.estimated_cost_minor IS 'Estimated platform cost in minor units before execution';
COMMENT ON COLUMN app_control.runs.actual_cost_minor IS 'Actual platform cost in minor units after execution';
COMMENT ON COLUMN app_control.runs.resource_profile IS 'Resource profile used (container_small, container_medium, etc.)';
COMMENT ON COLUMN app_control.runs.container_image IS 'Container image URL for L2/L3 execution';
COMMENT ON COLUMN app_control.runs.execution_metadata IS 'Additional execution metadata (job_id, node, etc.)';

-- Index for finding runs by builder tenant (for hosting credits queries)
CREATE INDEX IF NOT EXISTS idx_runs_builder_tenant_id ON app_control.runs(builder_tenant_id);

-- Index for finding pending runs (for reserved credits calculation)
CREATE INDEX IF NOT EXISTS idx_runs_status_builder ON app_control.runs(status, builder_tenant_id)
  WHERE status IN ('pending', 'running');

-- =============================================================================
-- Hosting credits ledger accounts
-- =============================================================================

-- Ensure platform_cost_recovery account exists
INSERT INTO app_ledger.ledger_accounts (account_id, type)
VALUES ('platform_cost_recovery', 'revenue')
ON CONFLICT (account_id) DO NOTHING;

-- =============================================================================
-- Helper versions - add container config
-- =============================================================================

-- Note: host_requirements is already in manifest JSONB, 
-- but we add a computed column for querying execution level

-- Add index for finding helpers by execution level
-- (Uses JSONB path expression to extract host_requirements.level)
CREATE INDEX IF NOT EXISTS idx_helper_versions_execution_level 
ON app_control.helper_versions ((manifest->'host_requirements'->>'level'));

-- =============================================================================
-- Host registry (for BYOH support - future)
-- =============================================================================

CREATE TABLE IF NOT EXISTS app_control.hosts (
  host_id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  endpoint TEXT NOT NULL,
  public_key TEXT,
  attestation_level VARCHAR(16) DEFAULT 'none' CHECK (attestation_level IN ('none', 'tpm', 'sgx')),
  regions TEXT[] DEFAULT '{}',
  capabilities TEXT[] DEFAULT '{}',
  status VARCHAR(16) DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'maintenance')),
  last_heartbeat_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  metadata JSONB DEFAULT '{}'
);

COMMENT ON TABLE app_control.hosts IS 'Registry of available execution hosts (platform and BYOH)';
COMMENT ON COLUMN app_control.hosts.attestation_level IS 'Level of hardware attestation support';
COMMENT ON COLUMN app_control.hosts.regions IS 'Geographic regions this host serves';
COMMENT ON COLUMN app_control.hosts.capabilities IS 'Supported capabilities (gpu, high_memory, etc.)';

-- Insert default platform host
INSERT INTO app_control.hosts (host_id, name, endpoint, attestation_level, regions, capabilities, status)
VALUES (
  'platform-default',
  'Platform Default Host',
  'internal://host-controller',
  'none',
  ARRAY['us-east-1', 'eu-west-1'],
  ARRAY['container_small', 'container_medium', 'container_large', 'job_medium', 'job_large'],
  'active'
) ON CONFLICT (host_id) DO NOTHING;

-- =============================================================================
-- Job tracking (for monitoring K8s jobs)
-- =============================================================================

CREATE TABLE IF NOT EXISTS app_control.host_jobs (
  job_id VARCHAR(64) PRIMARY KEY,
  run_id VARCHAR(64) NOT NULL REFERENCES app_control.runs(run_id),
  host_id VARCHAR(64) NOT NULL,
  status VARCHAR(16) DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'cancelled')),
  k8s_job_name VARCHAR(255),
  k8s_namespace VARCHAR(64),
  k8s_pod_name VARCHAR(255),
  k8s_node_name VARCHAR(255),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  duration_ms BIGINT,
  exit_code INTEGER,
  error_message TEXT,
  resource_usage JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

COMMENT ON TABLE app_control.host_jobs IS 'Tracking table for K8s job execution';

CREATE INDEX IF NOT EXISTS idx_host_jobs_run_id ON app_control.host_jobs(run_id);
CREATE INDEX IF NOT EXISTS idx_host_jobs_status ON app_control.host_jobs(status) WHERE status IN ('pending', 'running');
CREATE INDEX IF NOT EXISTS idx_host_jobs_host_id ON app_control.host_jobs(host_id);

-- =============================================================================
-- Hosting credits view (for dashboard)
-- =============================================================================

CREATE OR REPLACE VIEW app_ledger.vw_hosting_balances AS
SELECT 
  SUBSTRING(account_id FROM 'hosting:tenant:(.+)') as builder_tenant_id,
  SUM(CASE WHEN direction = 'credit' THEN minor ELSE -minor END) as balance_minor,
  MAX(currency) as currency,
  MAX(ts) as last_updated
FROM app_ledger.ledger_entries
WHERE account_id LIKE 'hosting:tenant:%'
GROUP BY account_id;

COMMENT ON VIEW app_ledger.vw_hosting_balances IS 'Aggregated hosting credits balances by builder tenant';

-- =============================================================================
-- Hosting usage summary view
-- =============================================================================

CREATE OR REPLACE VIEW app_ledger.vw_hosting_usage_by_helper AS
SELECT 
  SUBSTRING(account_id FROM 'hosting:tenant:(.+)') as builder_tenant_id,
  metadata->>'helper_id' as helper_id,
  COUNT(*) as run_count,
  SUM(minor) as total_cost_minor,
  AVG(minor) as avg_cost_minor,
  MAX(currency) as currency,
  MAX(ts) as last_run_at
FROM app_ledger.ledger_entries
WHERE account_id LIKE 'hosting:tenant:%'
  AND direction = 'debit'
  AND metadata->>'type' = 'hosting_charge'
GROUP BY account_id, metadata->>'helper_id';

COMMENT ON VIEW app_ledger.vw_hosting_usage_by_helper IS 'Hosting usage breakdown by helper for each builder';

-- =============================================================================
-- Trigger to update runs.updated_at
-- =============================================================================

CREATE OR REPLACE FUNCTION app_control.update_runs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_runs_updated_at ON app_control.runs;
CREATE TRIGGER trg_runs_updated_at
  BEFORE UPDATE ON app_control.runs
  FOR EACH ROW
  EXECUTE FUNCTION app_control.update_runs_updated_at();


