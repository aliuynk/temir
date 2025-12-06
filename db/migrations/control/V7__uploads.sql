-- ═══════════════════════════════════════════════════════════════════════════════
-- V7: File Uploads
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS uploads (
    upload_id VARCHAR(64) PRIMARY KEY DEFAULT 'upl_' || gen_random_uuid()::TEXT,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    created_by_user_id VARCHAR(64),
    
    -- File metadata
    filename VARCHAR(255) NOT NULL,
    mime_type VARCHAR(128) NOT NULL,
    size_bytes BIGINT NOT NULL,
    
    -- Storage location
    storage_bucket VARCHAR(128) NOT NULL,
    storage_key TEXT NOT NULL,
    storage_region VARCHAR(32),
    
    -- Integrity
    sha256_hash VARCHAR(64),
    
    -- Status
    status VARCHAR(32) DEFAULT 'pending' NOT NULL,
    
    -- Linkage to run
    run_id VARCHAR(64) REFERENCES runs(run_id) ON DELETE SET NULL,
    input_name VARCHAR(128),
    
    -- Timestamps
    presign_expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    confirmed_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    
    CONSTRAINT chk_upload_status CHECK (status IN ('pending', 'uploading', 'ready', 'expired', 'deleted'))
);

CREATE INDEX idx_uploads_tenant ON uploads(tenant_id);
CREATE INDEX idx_uploads_status ON uploads(status);
CREATE INDEX idx_uploads_run ON uploads(run_id) WHERE run_id IS NOT NULL;
CREATE INDEX idx_uploads_expires ON uploads(presign_expires_at) WHERE status = 'pending';

COMMENT ON TABLE uploads IS 'File uploads for helper inputs';
COMMENT ON COLUMN uploads.presign_expires_at IS 'When the presigned upload URL expires';

