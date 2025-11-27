-- Install-level pricing configuration and trial usage counters
-- This enables pricing modes (free/trial/paid) and per-install trial accounting.

ALTER TABLE app_control.installs
  ADD COLUMN IF NOT EXISTS install_pricing jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS trial_runs_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trial_credits_used_minor integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN app_control.installs.install_pricing IS 'Per-install pricing config (mode, trial limits, paid overrides)';
COMMENT ON COLUMN app_control.installs.trial_runs_used IS 'Number of trial runs already consumed for this install';
COMMENT ON COLUMN app_control.installs.trial_credits_used_minor IS 'Trial credits consumed (minor units) for this install';
