-- ═══════════════════════════════════════════════════════════════════════════════
-- V4: Receipts and Refunds
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Receipts (Signed Execution Records)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS receipts (
    receipt_id VARCHAR(64) PRIMARY KEY DEFAULT 'rcpt_' || gen_random_uuid()::TEXT,
    run_id VARCHAR(64) NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    host_id VARCHAR(64) NOT NULL,
    
    -- Receipt content (JSON following temir.receipt.v1 schema)
    json JSONB NOT NULL,
    
    -- Optional PDF rendering
    pdf_url TEXT,
    
    -- Cryptographic signature (EdDSA)
    signature_alg VARCHAR(16),
    signature_kid VARCHAR(64),
    signature_jws TEXT,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_receipts_run ON receipts(run_id);
CREATE INDEX idx_receipts_host ON receipts(host_id);
CREATE INDEX idx_receipts_created ON receipts(created_at DESC);

COMMENT ON TABLE receipts IS 'Signed execution receipts following temir.receipt.v1 schema';

-- ─────────────────────────────────────────────────────────────────────────────
-- Refunds
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refunds (
    refund_id VARCHAR(64) PRIMARY KEY DEFAULT 'rfnd_' || gen_random_uuid()::TEXT,
    run_id VARCHAR(64) NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    
    amount_minor BIGINT NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD' NOT NULL,
    
    reason TEXT,
    status VARCHAR(32) DEFAULT 'pending' NOT NULL,
    
    idempotency_key VARCHAR(128) UNIQUE,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    processed_at TIMESTAMPTZ
);

CREATE INDEX idx_refunds_run ON refunds(run_id);
CREATE INDEX idx_refunds_status ON refunds(status);

COMMENT ON TABLE refunds IS 'Refund requests for failed or cancelled runs';

-- ─────────────────────────────────────────────────────────────────────────────
-- Run Outputs (File Outputs)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS run_outputs (
    run_output_id VARCHAR(64) PRIMARY KEY DEFAULT 'out_' || gen_random_uuid()::TEXT,
    run_id VARCHAR(64) NOT NULL REFERENCES runs(run_id) ON DELETE CASCADE,
    
    output_name VARCHAR(128) NOT NULL,
    filename VARCHAR(255) NOT NULL,
    mime_type VARCHAR(128) NOT NULL,
    size_bytes BIGINT,
    
    storage_bucket VARCHAR(128) NOT NULL,
    storage_key TEXT NOT NULL,
    sha256_hash VARCHAR(64),
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_run_outputs_run ON run_outputs(run_id);

COMMENT ON TABLE run_outputs IS 'File outputs produced by helper runs';

