create table if not exists app_control.refunds (
  refund_id uuid primary key default gen_random_uuid(),
  run_id text not null references app_control.runs(run_id) on delete cascade,
  amount_minor bigint not null,
  currency text not null,
  reason text,
  status text not null default 'succeeded',
  idempotency_key text unique,
  metadata jsonb default '{}'::jsonb not null,
  created_at timestamptz default now()
);

create index if not exists idx_refunds_run on app_control.refunds(run_id);
