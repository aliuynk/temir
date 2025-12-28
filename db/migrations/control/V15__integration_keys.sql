-- ═══════════════════════════════════════════════════════════════════════════════
-- V15: Tenant Integration Keys (MCP Gateway / External Clients)
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- Adds tenant-scoped integration keys for external clients (e.g. MCP gateway).
-- Keys are stored as HMAC hashes (token_hash) and never stored in plaintext.
--
-- This migration is idempotent (safe to re-run).
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Integration Keys
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.integration_keys (
    integration_key_id VARCHAR(64) PRIMARY KEY,
    tenant_id          VARCHAR(64) NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,

    name               VARCHAR(255) NOT NULL,
    token_hash         TEXT NOT NULL UNIQUE,
    token_prefix       VARCHAR(32) NOT NULL,

    -- Actor identity used for run token user_context (e.g. clerk:user_*, slack:T*:U*)
    actor_id           TEXT NOT NULL,

    -- Default deny: only these helpers can be invoked with this key
    allowed_helper_ids TEXT[] NOT NULL DEFAULT '{}',

    -- Optional per-key daily budget (minor units). Enforced at run creation time.
    daily_budget_minor BIGINT,
    currency           VARCHAR(3) NOT NULL DEFAULT 'USD',

    status             VARCHAR(16) NOT NULL DEFAULT 'active',
    created_by_user_id TEXT NOT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at         TIMESTAMPTZ,
    last_used_at       TIMESTAMPTZ,
    expires_at         TIMESTAMPTZ,
    metadata           JSONB NOT NULL DEFAULT '{}'::JSONB,

    CONSTRAINT chk_integration_key_status CHECK (status IN ('active', 'revoked'))
);

CREATE INDEX IF NOT EXISTS idx_integration_keys_tenant ON app_control.integration_keys(tenant_id);
CREATE INDEX IF NOT EXISTS idx_integration_keys_status ON app_control.integration_keys(status);

COMMENT ON TABLE app_control.integration_keys IS 'Tenant-scoped integration keys for external clients (MCP gateway, API access)';

-- Auto-update updated_at (reuses shared trigger function from control init).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'app_control' AND table_name = 'integration_keys'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app_control'
        AND c.relname = 'integration_keys'
        AND t.tgname = 'trg_integration_keys_updated_at'
    ) THEN
      CREATE TRIGGER trg_integration_keys_updated_at
        BEFORE UPDATE ON app_control.integration_keys
        FOR EACH ROW
        EXECUTE FUNCTION app_control.update_updated_at_column();
    END IF;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Daily usage tracking (for per-key budget enforcement)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.integration_key_daily_usage (
    integration_key_id VARCHAR(64) NOT NULL REFERENCES app_control.integration_keys(integration_key_id) ON DELETE CASCADE,
    day                DATE NOT NULL,
    spent_minor        BIGINT NOT NULL DEFAULT 0,
    currency           VARCHAR(3) NOT NULL DEFAULT 'USD',
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (integration_key_id, day)
);

CREATE INDEX IF NOT EXISTS idx_integration_key_daily_usage_day ON app_control.integration_key_daily_usage(day);

COMMENT ON TABLE app_control.integration_key_daily_usage IS 'Per-integration-key daily spend tracking (minor units)';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'app_control' AND table_name = 'integration_key_daily_usage'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app_control'
        AND c.relname = 'integration_key_daily_usage'
        AND t.tgname = 'trg_integration_key_daily_usage_updated_at'
    ) THEN
      CREATE TRIGGER trg_integration_key_daily_usage_updated_at
        BEFORE UPDATE ON app_control.integration_key_daily_usage
        FOR EACH ROW
        EXECUTE FUNCTION app_control.update_updated_at_column();
    END IF;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Link runs to integration keys (audit + budgeting)
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS app_control.runs
  ADD COLUMN IF NOT EXISTS integration_key_id VARCHAR(64)
    REFERENCES app_control.integration_keys(integration_key_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_runs_integration_key ON app_control.runs(integration_key_id);

