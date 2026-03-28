-- Run lineage columns for agent/delegation support.
--
-- The API already writes these fields when creating runs and the run-groups
-- endpoint reads them. Without this migration, any run creation against a
-- freshly migrated control database fails because app_control.runs is missing
-- parent_run_id, run_group_id, and run_depth.

ALTER TABLE app_control.runs
  ADD COLUMN IF NOT EXISTS parent_run_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS run_group_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS run_depth INTEGER;

UPDATE app_control.runs
SET run_depth = 0
WHERE run_depth IS NULL;

ALTER TABLE app_control.runs
  ALTER COLUMN run_depth SET DEFAULT 0,
  ALTER COLUMN run_depth SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'runs_parent_run_id_fkey'
      AND conrelid = 'app_control.runs'::regclass
  ) THEN
    ALTER TABLE app_control.runs
      ADD CONSTRAINT runs_parent_run_id_fkey
      FOREIGN KEY (parent_run_id)
      REFERENCES app_control.runs(run_id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_runs_parent_run_id
  ON app_control.runs(parent_run_id)
  WHERE parent_run_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_runs_run_group_id
  ON app_control.runs(run_group_id)
  WHERE run_group_id IS NOT NULL;

