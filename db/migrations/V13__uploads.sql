-- File uploads for helper inputs and outputs
-- Supports presigned URL workflow with direct S3 upload

CREATE TABLE IF NOT EXISTS app_control.uploads (
  upload_id TEXT PRIMARY KEY,
  
  -- Ownership
  tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
  created_by_user_id TEXT,  -- Clerk user ID who initiated upload
  
  -- File metadata
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  
  -- Storage location
  storage_bucket TEXT NOT NULL,
  storage_key TEXT NOT NULL,  -- S3 key path
  storage_region TEXT,
  
  -- Integrity
  sha256_hash TEXT,  -- Computed after upload confirmed
  
  -- Lifecycle
  status TEXT NOT NULL DEFAULT 'pending' 
    CHECK (status IN ('pending', 'uploading', 'ready', 'expired', 'deleted')),
  
  -- Optional: link to run (if upload was for a specific run)
  run_id TEXT REFERENCES app_control.runs(run_id) ON DELETE SET NULL,
  
  -- Optional: manifest input name this upload is for
  input_name TEXT,
  
  -- Expiry for presigned URL
  presign_expires_at TIMESTAMPTZ NOT NULL,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

-- Index for tenant lookups
CREATE INDEX IF NOT EXISTS idx_uploads_tenant 
  ON app_control.uploads(tenant_id, created_at DESC);

-- Index for run lookups
CREATE INDEX IF NOT EXISTS idx_uploads_run 
  ON app_control.uploads(run_id) WHERE run_id IS NOT NULL;

-- Index for cleanup of expired pending uploads
CREATE INDEX IF NOT EXISTS idx_uploads_pending_expiry 
  ON app_control.uploads(presign_expires_at) 
  WHERE status = 'pending';

-- Index for storage key lookups (for S3 operations)
CREATE INDEX IF NOT EXISTS idx_uploads_storage 
  ON app_control.uploads(storage_bucket, storage_key);

-- File output references (files produced by runs)
CREATE TABLE IF NOT EXISTS app_control.run_outputs (
  run_output_id TEXT PRIMARY KEY,
  
  -- Parent run
  run_id TEXT NOT NULL REFERENCES app_control.runs(run_id) ON DELETE CASCADE,
  
  -- Output metadata (from manifest)
  output_name TEXT NOT NULL,
  
  -- File info
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT,
  
  -- Storage
  storage_bucket TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  
  -- Integrity
  sha256_hash TEXT,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  -- Ensure unique output per run
  CONSTRAINT uq_run_output UNIQUE (run_id, output_name)
);

-- Index for run lookups
CREATE INDEX IF NOT EXISTS idx_run_outputs_run 
  ON app_control.run_outputs(run_id);

-- Comments
COMMENT ON TABLE app_control.uploads IS 'File uploads for helper inputs. Supports presigned URL workflow.';
COMMENT ON TABLE app_control.run_outputs IS 'File outputs produced by runs. Stored for download/viewing.';
COMMENT ON COLUMN app_control.uploads.status IS 'pending=URL issued, uploading=started, ready=confirmed, expired=TTL passed, deleted=soft delete';
COMMENT ON COLUMN app_control.uploads.sha256_hash IS 'Computed after upload confirmed. Used in receipts for integrity.';

