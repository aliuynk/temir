-- V22: Universal Model Adapter support
--
-- Adds model type taxonomy, adapter configuration tracking, and
-- cost event storage for the live receipt stream.
--
-- Part of the "One to Rule Them All" vision — enabling Temir to
-- interact with any kind of AI model (text, image, video, audio,
-- 3D, interactive, etc.) and track costs in real-time.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Model type on helpers (for catalog filtering)
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE app_control.helpers
  ADD COLUMN IF NOT EXISTS model_type TEXT;

COMMENT ON COLUMN app_control.helpers.model_type IS
  'Primary modality: text-to-text, text-to-image, text-to-video, etc.';

CREATE INDEX IF NOT EXISTS idx_helpers_model_type
  ON app_control.helpers(model_type)
  WHERE model_type IS NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Adapter configuration on helper versions
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE app_control.helper_versions
  ADD COLUMN IF NOT EXISTS adapter_config JSONB,
  ADD COLUMN IF NOT EXISTS model_capabilities JSONB;

COMMENT ON COLUMN app_control.helper_versions.adapter_config IS
  'Universal Model Adapter config: type, endpoint, auth, mappings';
COMMENT ON COLUMN app_control.helper_versions.model_capabilities IS
  'Model capabilities: input/output types, interaction modes, streaming support';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Model type and adapter tracking on runs
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE app_control.runs
  ADD COLUMN IF NOT EXISTS model_type TEXT,
  ADD COLUMN IF NOT EXISTS adapter_type TEXT;

COMMENT ON COLUMN app_control.runs.model_type IS
  'Model type used for this run (text-to-image, etc.)';
COMMENT ON COLUMN app_control.runs.adapter_type IS
  'Adapter transport used (http, streaming, websocket, async_job, etc.)';

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Cost events for live receipt stream
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS app_control.cost_events (
  event_id       TEXT PRIMARY KEY,
  run_id         TEXT NOT NULL REFERENCES app_control.runs(run_id),
  tenant_id      TEXT NOT NULL,
  event_type     TEXT NOT NULL,
  source_model   TEXT,
  source_helper  TEXT,
  source_builder TEXT,
  cumulative_minor INT NOT NULL DEFAULT 0,
  delta_minor      INT NOT NULL DEFAULT 0,
  resource         TEXT,
  quantity         NUMERIC,
  metadata         JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT valid_cost_event_type CHECK (event_type IN (
    'session_started', 'estimate', 'tick', 'milestone', 'warning', 'session_completed'
  ))
);

CREATE INDEX IF NOT EXISTS idx_cost_events_run
  ON app_control.cost_events(run_id);

CREATE INDEX IF NOT EXISTS idx_cost_events_tenant
  ON app_control.cost_events(tenant_id, created_at);

CREATE INDEX IF NOT EXISTS idx_cost_events_builder
  ON app_control.cost_events(source_builder, created_at)
  WHERE source_builder IS NOT NULL;

COMMENT ON TABLE app_control.cost_events IS
  'Real-time cost events for the live receipt stream. Each model invocation, token, and compute second is tracked here.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Adapter invocations (receipt fragments)
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS app_control.adapter_invocations (
  invocation_id   TEXT PRIMARY KEY,
  run_id          TEXT NOT NULL REFERENCES app_control.runs(run_id),
  tenant_id       TEXT NOT NULL,
  model_id        TEXT NOT NULL,
  helper_id       TEXT,
  builder_id      TEXT,
  adapter_type    TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'running',
  input_hash      TEXT,
  output_hash     TEXT,
  cost_minor      INT NOT NULL DEFAULT 0,
  duration_ms     INT,
  line_items      JSONB DEFAULT '[]'::JSONB,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,

  CONSTRAINT valid_invocation_status CHECK (status IN (
    'running', 'succeeded', 'failed', 'cancelled'
  ))
);

CREATE INDEX IF NOT EXISTS idx_adapter_invocations_run
  ON app_control.adapter_invocations(run_id);

CREATE INDEX IF NOT EXISTS idx_adapter_invocations_model
  ON app_control.adapter_invocations(model_id, created_at)
  WHERE status = 'succeeded';

COMMENT ON TABLE app_control.adapter_invocations IS
  'Receipt fragments — one row per model adapter invocation within a run. Assembled into the final receipt chain.';
