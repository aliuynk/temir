-- Add platform hosting cost tracking on runs
alter table app_control.runs
  add column if not exists platform_cost_minor bigint default 0;

