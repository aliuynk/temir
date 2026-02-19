-- ═══════════════════════════════════════════════════════════════════════════════
-- V17: Normalize Helper Publication + Visibility Lifecycle Columns
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- Some environments were provisioned across multiple migration eras and may
-- have schema drift around helper lifecycle fields.
--
-- This migration is idempotent and enforces the baseline required by:
-- - catalog visibility (public + active + published)
-- - tenant-accessible draft handling for owners
-- - builder publish/deprecate workflows
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Helpers lifecycle fields
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS app_control.helpers
  ADD COLUMN IF NOT EXISTS status VARCHAR(32);

ALTER TABLE IF EXISTS app_control.helpers
  ADD COLUMN IF NOT EXISTS visibility VARCHAR(32);

ALTER TABLE IF EXISTS app_control.helpers
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE app_control.helpers
SET status = 'active'
WHERE status IS NULL;

UPDATE app_control.helpers
SET visibility = 'public'
WHERE visibility IS NULL;

UPDATE app_control.helpers
SET updated_at = COALESCE(updated_at, created_at, NOW())
WHERE updated_at IS NULL;

ALTER TABLE app_control.helpers
  ALTER COLUMN status SET DEFAULT 'active';

ALTER TABLE app_control.helpers
  ALTER COLUMN status SET NOT NULL;

ALTER TABLE app_control.helpers
  ALTER COLUMN visibility SET DEFAULT 'public';

ALTER TABLE app_control.helpers
  ALTER COLUMN visibility SET NOT NULL;

ALTER TABLE app_control.helpers
  ALTER COLUMN updated_at SET DEFAULT NOW();

ALTER TABLE app_control.helpers
  ALTER COLUMN updated_at SET NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- Helper versions lifecycle fields
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS app_control.helper_versions
  ADD COLUMN IF NOT EXISTS status VARCHAR(32);

ALTER TABLE IF EXISTS app_control.helper_versions
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

UPDATE app_control.helper_versions
SET status = 'published'
WHERE status IS NULL;

UPDATE app_control.helper_versions
SET published_at = created_at
WHERE status = 'published' AND published_at IS NULL;

ALTER TABLE app_control.helper_versions
  ALTER COLUMN status SET DEFAULT 'published';

ALTER TABLE app_control.helper_versions
  ALTER COLUMN status SET NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- Constraints (idempotent)
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_helpers_status'
      AND conrelid = 'app_control.helpers'::regclass
  ) THEN
    ALTER TABLE app_control.helpers
      ADD CONSTRAINT chk_helpers_status
      CHECK (status IN ('active', 'archived', 'suspended'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_helpers_visibility'
      AND conrelid = 'app_control.helpers'::regclass
  ) THEN
    ALTER TABLE app_control.helpers
      ADD CONSTRAINT chk_helpers_visibility
      CHECK (visibility IN ('public', 'private', 'unlisted'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_helper_versions_status'
      AND conrelid = 'app_control.helper_versions'::regclass
  ) THEN
    ALTER TABLE app_control.helper_versions
      ADD CONSTRAINT chk_helper_versions_status
      CHECK (status IN ('draft', 'published', 'deprecated'));
  END IF;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Indexes
-- ─────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_helpers_status
  ON app_control.helpers(status);

CREATE INDEX IF NOT EXISTS idx_helpers_visibility
  ON app_control.helpers(visibility);

CREATE INDEX IF NOT EXISTS idx_helper_versions_status
  ON app_control.helper_versions(status);

CREATE INDEX IF NOT EXISTS idx_helper_versions_published_at
  ON app_control.helper_versions(published_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- updated_at trigger on helpers (if trigger function exists)
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'app_control' AND p.proname = 'update_updated_at_column'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'app_control'
      AND c.relname = 'helpers'
      AND t.tgname = 'trg_helpers_updated_at'
  ) THEN
    CREATE TRIGGER trg_helpers_updated_at
      BEFORE UPDATE ON app_control.helpers
      FOR EACH ROW
      EXECUTE FUNCTION app_control.update_updated_at_column();
  END IF;
END $$;
