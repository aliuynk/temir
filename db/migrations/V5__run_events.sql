create type app_control.run_status as enum (
  'pending',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'refunded'
);

alter table app_control.runs
  alter column status type app_control.run_status using status::app_control.run_status;

create table if not exists app_control.run_events (
  event_id uuid primary key default gen_random_uuid(),
  run_id text not null references app_control.runs(run_id) on delete cascade,
  status app_control.run_status not null,
  detail jsonb,
  created_at timestamptz default now()
);

create index if not exists idx_run_events_run on app_control.run_events(run_id);

