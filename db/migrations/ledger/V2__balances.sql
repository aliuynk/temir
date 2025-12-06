-- ═══════════════════════════════════════════════════════════════════════════════
-- V2: Balance Aggregation Views
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Materialized View: Account Balances
-- ─────────────────────────────────────────────────────────────────────────────
-- 
-- Pre-aggregated balances for fast reads. Refresh via cron/Temporal.
-- 
-- Balance Calculation Rules:
--   Asset/Expense accounts: Debits increase, Credits decrease
--   Liability/Revenue/Equity accounts: Credits increase, Debits decrease
-- ─────────────────────────────────────────────────────────────────────────────

CREATE MATERIALIZED VIEW IF NOT EXISTS ledger_account_balances AS
SELECT
    account_id,
    currency,
    SUM(
        CASE
            -- For liability, revenue, equity: credit increases, debit decreases
            WHEN account_type IN ('liability', 'revenue', 'equity') THEN
                CASE direction WHEN 'credit' THEN minor WHEN 'debit' THEN -minor ELSE 0 END
            -- For asset, expense: debit increases, credit decreases
            ELSE
                CASE direction WHEN 'debit' THEN minor WHEN 'credit' THEN -minor ELSE 0 END
        END
    ) AS balance_minor,
    COUNT(*) AS entry_count,
    MAX(ts) AS last_entry_at
FROM ledger_entries
GROUP BY account_id, currency;

-- Unique index for REFRESH CONCURRENTLY
CREATE UNIQUE INDEX idx_ledger_account_balances_pk 
    ON ledger_account_balances(account_id, currency);

COMMENT ON MATERIALIZED VIEW ledger_account_balances IS 'Pre-aggregated account balances for fast reads';

-- ─────────────────────────────────────────────────────────────────────────────
-- View: Tenant Balances
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW vw_tenant_balances AS
SELECT
    SUBSTRING(account_id FROM 'balance:tenant:(.+)') AS tenant_id,
    balance_minor,
    currency,
    last_entry_at
FROM ledger_account_balances
WHERE account_id LIKE 'balance:tenant:%';

COMMENT ON VIEW vw_tenant_balances IS 'Tenant credit balances for quick lookup';

-- ─────────────────────────────────────────────────────────────────────────────
-- View: Hosting Credits (Builder Balances)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW vw_hosting_balances AS
SELECT
    SUBSTRING(account_id FROM 'hosting:tenant:(.+)') AS builder_tenant_id,
    balance_minor,
    currency,
    last_entry_at
FROM ledger_account_balances
WHERE account_id LIKE 'hosting:tenant:%';

COMMENT ON VIEW vw_hosting_balances IS 'Builder hosting credit balances';

-- ─────────────────────────────────────────────────────────────────────────────
-- View: Publisher Earnings
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW vw_publisher_earnings AS
SELECT
    SUBSTRING(account_id FROM 'earnings:publisher:(.+)') AS publisher_id,
    balance_minor,
    currency,
    last_entry_at
FROM ledger_account_balances
WHERE account_id LIKE 'earnings:publisher:%';

COMMENT ON VIEW vw_publisher_earnings IS 'Publisher pending earnings balances';

-- ─────────────────────────────────────────────────────────────────────────────
-- View: Hosting Usage by Helper
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW vw_hosting_usage_by_helper AS
SELECT
    SUBSTRING(account_id FROM 'hosting:tenant:(.+)') AS builder_tenant_id,
    metadata->>'helper_id' AS helper_id,
    COUNT(*) AS run_count,
    SUM(minor) AS total_cost_minor,
    AVG(minor) AS avg_cost_minor,
    MAX(currency) AS currency,
    MAX(ts) AS last_run_at
FROM ledger_entries
WHERE account_id LIKE 'hosting:tenant:%'
  AND direction = 'debit'
  AND metadata->>'type' = 'hosting_charge'
GROUP BY account_id, metadata->>'helper_id';

COMMENT ON VIEW vw_hosting_usage_by_helper IS 'Hosting usage breakdown by helper for each builder';

-- ─────────────────────────────────────────────────────────────────────────────
-- Function: Refresh Account Balances
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION refresh_ledger_account_balances()
RETURNS VOID AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY ledger_account_balances;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION refresh_ledger_account_balances IS 'Refreshes the materialized balance view. Call via cron or Temporal.';

