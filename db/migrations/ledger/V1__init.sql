-- ═══════════════════════════════════════════════════════════════════════════════
-- V1: Ledger Database Initialization
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- Database: temir_ledger
-- Purpose: Append-only double-entry ledger for financial data
--
-- Design Principles:
--   - Append-only: Entries are never updated or deleted
--   - Double-entry: Every transaction has balanced debits and credits
--   - Idempotent: All entries have unique idempotency keys
--   - Auditable: Full history preserved with timestamps
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ─────────────────────────────────────────────────────────────────────────────
-- Ledger Accounts (Chart of Accounts)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ledger_accounts (
    account_id VARCHAR(255) PRIMARY KEY,
    type VARCHAR(32) NOT NULL,
    description TEXT,
    currency VARCHAR(3) DEFAULT 'USD',
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    -- Account types follow standard accounting
    CONSTRAINT chk_account_type CHECK (type IN ('asset', 'liability', 'equity', 'revenue', 'expense'))
);

CREATE INDEX idx_ledger_accounts_type ON ledger_accounts(type);

COMMENT ON TABLE ledger_accounts IS 'Chart of accounts for the double-entry ledger';
COMMENT ON COLUMN ledger_accounts.account_id IS 'Hierarchical account ID (e.g., balance:tenant:tenant_123)';
COMMENT ON COLUMN ledger_accounts.type IS 'Account type: asset, liability, equity, revenue, expense';

-- ─────────────────────────────────────────────────────────────────────────────
-- Ledger Entries (Append-Only Transactions)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ledger_entries (
    entry_id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    
    -- Account reference
    account_id VARCHAR(255) NOT NULL REFERENCES ledger_accounts(account_id),
    account_type VARCHAR(32) NOT NULL,
    
    -- Transaction details
    direction VARCHAR(8) NOT NULL,
    minor BIGINT NOT NULL,
    currency VARCHAR(3) NOT NULL,
    
    -- Context
    run_id VARCHAR(64),
    description TEXT,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    -- Idempotency
    idempotency_key VARCHAR(255) NOT NULL,
    
    -- Timestamp (immutable)
    ts TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT chk_entry_direction CHECK (direction IN ('debit', 'credit')),
    CONSTRAINT chk_entry_minor_positive CHECK (minor >= 0),
    CONSTRAINT chk_entry_account_type CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense'))
);

-- Idempotency enforcement
CREATE UNIQUE INDEX idx_ledger_entries_idempotency ON ledger_entries(idempotency_key);

-- Query optimization indexes
CREATE INDEX idx_ledger_entries_account_id ON ledger_entries(account_id);
CREATE INDEX idx_ledger_entries_run_id ON ledger_entries(run_id) WHERE run_id IS NOT NULL;
CREATE INDEX idx_ledger_entries_ts ON ledger_entries(ts DESC);
CREATE INDEX idx_ledger_entries_account_ts ON ledger_entries(account_id, ts DESC);
CREATE INDEX idx_ledger_entries_account_currency_ts ON ledger_entries(account_id, currency, ts DESC);

COMMENT ON TABLE ledger_entries IS 'Append-only double-entry ledger transactions';
COMMENT ON COLUMN ledger_entries.idempotency_key IS 'Unique key for idempotent entry creation';
COMMENT ON COLUMN ledger_entries.direction IS 'debit or credit following double-entry accounting';
COMMENT ON COLUMN ledger_entries.minor IS 'Amount in minor currency units (cents)';

-- ─────────────────────────────────────────────────────────────────────────────
-- Seed Default Accounts
-- ─────────────────────────────────────────────────────────────────────────────

-- Platform revenue account
INSERT INTO ledger_accounts (account_id, type, description) 
VALUES ('platform_revenue', 'revenue', 'Platform fee revenue from runs')
ON CONFLICT (account_id) DO NOTHING;

-- Platform cost recovery account
INSERT INTO ledger_accounts (account_id, type, description) 
VALUES ('platform_cost_recovery', 'revenue', 'Hosting cost recovery from builders')
ON CONFLICT (account_id) DO NOTHING;

-- Pending settlements
INSERT INTO ledger_accounts (account_id, type, description) 
VALUES ('pending_settlements', 'liability', 'Pending payouts to builders')
ON CONFLICT (account_id) DO NOTHING;

-- Cash account
INSERT INTO ledger_accounts (account_id, type, description) 
VALUES ('stripe_cash', 'asset', 'Cash held in Stripe')
ON CONFLICT (account_id) DO NOTHING;

