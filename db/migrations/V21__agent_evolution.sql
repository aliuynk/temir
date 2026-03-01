-- V21: Agent Evolution — Interaction Streams, Agent Protocol, Memory & Adaptation
--
-- This migration adds the database primitives for the three-layer agent evolution:
--   Layer 1: run_interactions (mid-run human/agent communication)
--   Layer 2: parent_run_id, run_group_id, run_depth on runs + agent_negotiations
--   Layer 3: agent_memories + run_feedback

-- =============================================================================
-- Layer 1: Interaction Streams
-- =============================================================================

CREATE TABLE app_control.run_interactions (
  interaction_id  TEXT PRIMARY KEY,
  run_id          TEXT NOT NULL REFERENCES app_control.runs(run_id),
  tenant_id       TEXT NOT NULL,
  interaction_name TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'responded', 'timed_out', 'skipped')),
  prompt          TEXT,
  context         JSONB,
  inputs_schema   JSONB NOT NULL DEFAULT '[]',
  dynamic_options JSONB,
  response_data   JSONB,
  response_action TEXT CHECK (response_action IN ('respond', 'skip', 'abort')),
  responder_type  TEXT CHECK (responder_type IN ('human', 'agent')),
  responder_id    TEXT,
  priority        TEXT NOT NULL DEFAULT 'normal'
                    CHECK (priority IN ('low', 'normal', 'high', 'critical')),
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  sequence        INT NOT NULL,
  deadline        TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at    TIMESTAMPTZ
);

COMMENT ON TABLE app_control.run_interactions IS 'Mid-run interaction requests and responses (Layer 1)';

CREATE INDEX idx_run_interactions_run ON app_control.run_interactions(run_id);
CREATE INDEX idx_run_interactions_tenant_pending
  ON app_control.run_interactions(tenant_id, status)
  WHERE status = 'pending';

-- =============================================================================
-- Layer 2: Agent Protocol — Delegation fields on runs
-- =============================================================================

ALTER TABLE app_control.runs
  ADD COLUMN IF NOT EXISTS parent_run_id TEXT REFERENCES app_control.runs(run_id),
  ADD COLUMN IF NOT EXISTS run_group_id  TEXT,
  ADD COLUMN IF NOT EXISTS run_depth     INT NOT NULL DEFAULT 0;

COMMENT ON COLUMN app_control.runs.parent_run_id IS 'Parent run ID for sub-agent delegation (NULL for root runs)';
COMMENT ON COLUMN app_control.runs.run_group_id IS 'Shared identifier across all runs in an execution tree';
COMMENT ON COLUMN app_control.runs.run_depth IS 'Depth in the delegation tree (0 = root)';

CREATE INDEX IF NOT EXISTS idx_runs_run_group
  ON app_control.runs(run_group_id)
  WHERE run_group_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_runs_parent
  ON app_control.runs(parent_run_id)
  WHERE parent_run_id IS NOT NULL;

-- Agent negotiation tracking
CREATE TABLE app_control.agent_negotiations (
  negotiation_id   TEXT PRIMARY KEY,
  parent_run_id    TEXT NOT NULL REFERENCES app_control.runs(run_id),
  target_helper_id TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'proposing'
                     CHECK (status IN ('proposing', 'countering', 'accepted', 'rejected', 'timed_out')),
  rounds           INT NOT NULL DEFAULT 0,
  terms            JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at      TIMESTAMPTZ
);

COMMENT ON TABLE app_control.agent_negotiations IS 'Multi-round negotiation tracking for agent delegation (Layer 2)';

CREATE INDEX idx_negotiations_parent ON app_control.agent_negotiations(parent_run_id);

-- =============================================================================
-- Layer 3: Memory & Adaptation
-- =============================================================================

CREATE TABLE app_control.agent_memories (
  entry_id      TEXT PRIMARY KEY,
  helper_id     TEXT NOT NULL,
  namespace     TEXT NOT NULL,
  scope         TEXT NOT NULL CHECK (scope IN ('global', 'tenant', 'user', 'session')),
  scope_id      TEXT NOT NULL,
  key           TEXT NOT NULL,
  value         JSONB NOT NULL,
  source_run_id TEXT,
  confidence    REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ,

  CONSTRAINT uq_memory_key UNIQUE (helper_id, namespace, scope, scope_id, key)
);

COMMENT ON TABLE app_control.agent_memories IS 'Scoped agent memory for context retention across runs (Layer 3)';

CREATE INDEX idx_memories_lookup
  ON app_control.agent_memories(helper_id, namespace, scope, scope_id);
CREATE INDEX idx_memories_expiry
  ON app_control.agent_memories(expires_at)
  WHERE expires_at IS NOT NULL;

CREATE TABLE app_control.run_feedback (
  feedback_id  TEXT PRIMARY KEY,
  run_id       TEXT NOT NULL REFERENCES app_control.runs(run_id),
  helper_id    TEXT NOT NULL,
  tenant_id    TEXT NOT NULL,
  actor_id     TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('rating', 'thumbs', 'text', 'correction')),
  rating       INT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  thumbs       TEXT CHECK (thumbs IS NULL OR thumbs IN ('up', 'down')),
  text_content TEXT,
  corrections  JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE app_control.run_feedback IS 'Post-run feedback for quality signals and adaptive learning (Layer 3)';

CREATE INDEX idx_feedback_helper_tenant
  ON app_control.run_feedback(helper_id, tenant_id);
CREATE INDEX idx_feedback_run
  ON app_control.run_feedback(run_id);
