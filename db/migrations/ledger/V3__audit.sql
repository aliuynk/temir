-- ═══════════════════════════════════════════════════════════════════════════════
-- V3: Audit and Integrity Features
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Ledger Audit Log
-- ─────────────────────────────────────────────────────────────────────────────
-- 
-- Records all attempts to modify the ledger, including rejected operations.
-- This table IS allowed to be updated (for status tracking).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS ledger_audit_log (
    audit_id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    
    operation VARCHAR(32) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'success',
    
    -- Context
    user_id VARCHAR(64),
    service VARCHAR(64),
    ip_address INET,
    
    -- Details
    account_ids TEXT[],
    entry_ids UUID[],
    idempotency_key VARCHAR(255),
    
    error_message TEXT,
    request_payload JSONB,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT chk_audit_operation CHECK (operation IN ('create_entry', 'create_account', 'refresh_balances', 'manual_adjustment')),
    CONSTRAINT chk_audit_status CHECK (status IN ('success', 'failed', 'rejected'))
);

CREATE INDEX idx_ledger_audit_log_created ON ledger_audit_log(created_at DESC);
CREATE INDEX idx_ledger_audit_log_status ON ledger_audit_log(status) WHERE status != 'success';
CREATE INDEX idx_ledger_audit_log_idempotency ON ledger_audit_log(idempotency_key) WHERE idempotency_key IS NOT NULL;

COMMENT ON TABLE ledger_audit_log IS 'Audit trail for all ledger operations';

-- ─────────────────────────────────────────────────────────────────────────────
-- Balance Checkpoints
-- ─────────────────────────────────────────────────────────────────────────────
-- 
-- Periodic snapshots for faster balance reconstruction and integrity verification.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS balance_checkpoints (
    checkpoint_id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    
    account_id VARCHAR(255) NOT NULL REFERENCES ledger_accounts(account_id),
    currency VARCHAR(3) NOT NULL,
    
    balance_minor BIGINT NOT NULL,
    entry_count BIGINT NOT NULL,
    
    -- The last entry included in this checkpoint
    last_entry_id UUID NOT NULL,
    last_entry_ts TIMESTAMPTZ NOT NULL,
    
    -- Verification
    checksum VARCHAR(64),
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_balance_checkpoints_account ON balance_checkpoints(account_id, currency);
CREATE INDEX idx_balance_checkpoints_created ON balance_checkpoints(created_at DESC);

COMMENT ON TABLE balance_checkpoints IS 'Periodic balance snapshots for fast reconstruction';

-- ─────────────────────────────────────────────────────────────────────────────
-- Function: Verify Ledger Integrity
-- ─────────────────────────────────────────────────────────────────────────────
-- 
-- Checks that all accounts balance correctly (debits = credits across system)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION verify_ledger_integrity()
RETURNS TABLE (
    currency VARCHAR(3),
    total_debits BIGINT,
    total_credits BIGINT,
    difference BIGINT,
    is_balanced BOOLEAN
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        le.currency,
        SUM(CASE WHEN direction = 'debit' THEN minor ELSE 0 END) AS total_debits,
        SUM(CASE WHEN direction = 'credit' THEN minor ELSE 0 END) AS total_credits,
        SUM(CASE WHEN direction = 'debit' THEN minor ELSE -minor END) AS difference,
        SUM(CASE WHEN direction = 'debit' THEN minor ELSE -minor END) = 0 AS is_balanced
    FROM ledger_entries le
    GROUP BY le.currency;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION verify_ledger_integrity IS 'Verifies that total debits equal total credits (double-entry integrity)';

-- ─────────────────────────────────────────────────────────────────────────────
-- Function: Get Account Balance (Real-Time)
-- ─────────────────────────────────────────────────────────────────────────────
-- 
-- Calculates real-time balance from entries. Use for critical operations.
-- For dashboard/reporting, use the materialized view instead.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION get_account_balance(
    p_account_id VARCHAR(255),
    p_currency VARCHAR(3) DEFAULT 'USD'
)
RETURNS BIGINT AS $$
DECLARE
    v_balance BIGINT;
    v_account_type VARCHAR(32);
BEGIN
    -- Get account type
    SELECT type INTO v_account_type
    FROM ledger_accounts
    WHERE account_id = p_account_id;
    
    IF v_account_type IS NULL THEN
        RETURN 0;
    END IF;
    
    -- Calculate balance based on account type
    SELECT COALESCE(SUM(
        CASE
            WHEN v_account_type IN ('liability', 'revenue', 'equity') THEN
                CASE direction WHEN 'credit' THEN minor WHEN 'debit' THEN -minor ELSE 0 END
            ELSE
                CASE direction WHEN 'debit' THEN minor WHEN 'credit' THEN -minor ELSE 0 END
        END
    ), 0) INTO v_balance
    FROM ledger_entries
    WHERE account_id = p_account_id
      AND currency = p_currency;
    
    RETURN v_balance;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION get_account_balance IS 'Calculates real-time balance for an account';

-- ─────────────────────────────────────────────────────────────────────────────
-- Immutability Enforcement
-- ─────────────────────────────────────────────────────────────────────────────
-- 
-- Prevent any updates or deletes on ledger_entries
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION prevent_ledger_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Ledger entries are immutable. Updates and deletes are not permitted.';
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ledger_entries_immutable_update
    BEFORE UPDATE ON ledger_entries
    FOR EACH ROW
    EXECUTE FUNCTION prevent_ledger_modification();

CREATE TRIGGER trg_ledger_entries_immutable_delete
    BEFORE DELETE ON ledger_entries
    FOR EACH ROW
    EXECUTE FUNCTION prevent_ledger_modification();

-- Note: These triggers ensure append-only behavior at the database level.
-- For maintenance operations (e.g., archival), use superuser to disable triggers.

