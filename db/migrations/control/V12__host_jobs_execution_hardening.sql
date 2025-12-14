-- ═══════════════════════════════════════════════════════════════════════════════
-- V12: Host Job Execution Hardening
-- ═══════════════════════════════════════════════════════════════════════════════
--
-- Goals:
-- 1) Persist host job lifecycle state (no in-memory tracking)
-- 2) Persist structured outputs + signed output artifact metadata
-- 3) Enable idempotent completion + cleanup retries
--
-- Notes:
-- - This migration is idempotent (safe to re-run).
-- - All tables live in the app_control schema (see V11__app_control_schema.sql).
--
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Extend host_jobs for persisted outputs + artifact metadata + cleanup tracking
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE IF EXISTS app_control.host_jobs
  ADD COLUMN IF NOT EXISTS tenant_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS builder_tenant_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS helper_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS helper_version VARCHAR(64),
  ADD COLUMN IF NOT EXISTS profile VARCHAR(32),
  ADD COLUMN IF NOT EXISTS image TEXT,
  ADD COLUMN IF NOT EXISTS outputs JSONB,
  ADD COLUMN IF NOT EXISTS platform_cost_minor INTEGER,
  ADD COLUMN IF NOT EXISTS error_details JSONB,
  ADD COLUMN IF NOT EXISTS outputs_artifact_bucket TEXT,
  ADD COLUMN IF NOT EXISTS outputs_artifact_key TEXT,
  ADD COLUMN IF NOT EXISTS outputs_artifact_content_type TEXT,
  ADD COLUMN IF NOT EXISTS outputs_artifact_size_bytes BIGINT,
  ADD COLUMN IF NOT EXISTS outputs_artifact_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS outputs_artifact_signature_alg TEXT,
  ADD COLUMN IF NOT EXISTS outputs_artifact_signature_kid TEXT,
  ADD COLUMN IF NOT EXISTS outputs_artifact_signature_jws TEXT,
  ADD COLUMN IF NOT EXISTS cleanup_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cleanup_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cleanup_error TEXT,
  ADD COLUMN IF NOT EXISTS k8s_job_uid VARCHAR(64);

-- Ensure one host job per run (idempotency).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'app_control' AND table_name = 'host_jobs'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = 'app_control'
        AND t.relname = 'host_jobs'
        AND c.conname = 'uq_host_jobs_run_id'
    ) THEN
      ALTER TABLE app_control.host_jobs
        ADD CONSTRAINT uq_host_jobs_run_id UNIQUE (run_id);
    END IF;
  END IF;
END $$;

-- Indexes to support polling and cleanup sweepers.
CREATE INDEX IF NOT EXISTS idx_host_jobs_cleanup_pending
  ON app_control.host_jobs (updated_at)
  WHERE cleanup_completed_at IS NULL
    AND status IN ('succeeded', 'failed', 'cancelled');

CREATE INDEX IF NOT EXISTS idx_host_jobs_outputs_artifact_key
  ON app_control.host_jobs (outputs_artifact_key)
  WHERE outputs_artifact_key IS NOT NULL;

