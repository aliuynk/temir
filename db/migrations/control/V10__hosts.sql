-- ═══════════════════════════════════════════════════════════════════════════════
-- V10: Host Registry and Job Tracking
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Hosts (Execution Endpoints)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS hosts (
    host_id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    endpoint TEXT NOT NULL,
    
    public_key TEXT,
    attestation_level VARCHAR(16) DEFAULT 'none',
    
    regions TEXT[] DEFAULT '{}',
    capabilities TEXT[] DEFAULT '{}',
    
    status VARCHAR(16) DEFAULT 'active',
    last_heartbeat_at TIMESTAMPTZ,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    CONSTRAINT chk_host_attestation CHECK (attestation_level IN ('none', 'tpm', 'sgx')),
    CONSTRAINT chk_host_status CHECK (status IN ('active', 'inactive', 'maintenance'))
);

CREATE INDEX idx_hosts_status ON hosts(status);
CREATE INDEX idx_hosts_attestation ON hosts(attestation_level);

COMMENT ON TABLE hosts IS 'Registry of available execution hosts (platform and BYOH)';
COMMENT ON COLUMN hosts.attestation_level IS 'Level of hardware attestation support';
COMMENT ON COLUMN hosts.regions IS 'Geographic regions this host serves';
COMMENT ON COLUMN hosts.capabilities IS 'Supported capabilities (gpu, high_memory, etc.)';

CREATE TRIGGER trg_hosts_updated_at
    BEFORE UPDATE ON hosts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Insert default platform host
INSERT INTO hosts (host_id, name, endpoint, attestation_level, regions, capabilities, status)
VALUES (
    'platform-default',
    'Platform Default Host',
    'internal://host-controller',
    'none',
    ARRAY['us-east-1', 'eu-west-1'],
    ARRAY['container_small', 'container_medium', 'container_large', 'job_medium', 'job_large'],
    'active'
) ON CONFLICT (host_id) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────────
-- Host Jobs (K8s Job Tracking)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS host_jobs (
    job_id VARCHAR(64) PRIMARY KEY,
    run_id VARCHAR(64) NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    host_id VARCHAR(64) NOT NULL,
    
    status VARCHAR(16) DEFAULT 'pending',
    
    k8s_job_name VARCHAR(255),
    k8s_namespace VARCHAR(64),
    k8s_pod_name VARCHAR(255),
    k8s_node_name VARCHAR(255),
    
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    duration_ms BIGINT,
    
    exit_code INTEGER,
    error_message TEXT,
    resource_usage JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT chk_host_job_status CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'cancelled'))
);

CREATE INDEX idx_host_jobs_run ON host_jobs(run_id);
CREATE INDEX idx_host_jobs_status ON host_jobs(status) WHERE status IN ('pending', 'running');
CREATE INDEX idx_host_jobs_host ON host_jobs(host_id);

COMMENT ON TABLE host_jobs IS 'Tracking table for K8s job execution';

CREATE TRIGGER trg_host_jobs_updated_at
    BEFORE UPDATE ON host_jobs
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

