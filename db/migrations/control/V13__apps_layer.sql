-- ═══════════════════════════════════════════════════════════════════════════════
-- V13: Declarative Apps Layer (app_control.apps + app_control.app_versions)
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- Adds first-class "App" entities as a packaging layer above helpers.
-- Apps are platform-rendered declarative experiences that orchestrate helper runs.
--
-- Notes:
-- - This migration is idempotent (safe to re-run).
-- - Tables live in the app_control schema (see V11__app_control_schema.sql).
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Apps (identity + ownership)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.apps (
    app_id VARCHAR(128) PRIMARY KEY,
    owner_tenant_id VARCHAR(64) REFERENCES app_control.tenants(tenant_id) ON DELETE SET NULL,
    name VARCHAR(255),
    status VARCHAR(32) DEFAULT 'active',
    visibility VARCHAR(32) DEFAULT 'public',
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_apps_owner ON app_control.apps(owner_tenant_id);
CREATE INDEX IF NOT EXISTS idx_apps_status ON app_control.apps(status);

COMMENT ON TABLE app_control.apps IS 'Declarative apps (platform-rendered) as a packaging layer above helpers';

-- Auto-update updated_at (reuses shared trigger function from control init).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'app_control' AND table_name = 'apps'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app_control'
        AND c.relname = 'apps'
        AND t.tgname = 'trg_apps_updated_at'
    ) THEN
      CREATE TRIGGER trg_apps_updated_at
        BEFORE UPDATE ON app_control.apps
        FOR EACH ROW
        EXECUTE FUNCTION app_control.update_updated_at_column();
    END IF;
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- App Versions (versioned app manifests)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.app_versions (
    app_id VARCHAR(128) REFERENCES app_control.apps(app_id) ON DELETE CASCADE,
    version VARCHAR(32) NOT NULL,
    manifest JSONB NOT NULL,
    status VARCHAR(32) DEFAULT 'published',
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    published_at TIMESTAMPTZ,

    PRIMARY KEY (app_id, version)
);

CREATE INDEX IF NOT EXISTS idx_app_versions_status ON app_control.app_versions(status);
CREATE INDEX IF NOT EXISTS idx_app_versions_created ON app_control.app_versions(created_at DESC);

COMMENT ON TABLE app_control.app_versions IS 'Versioned app manifests following temir.app.v1 schema';

