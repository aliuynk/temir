create table if not exists app_control.runs (
  run_id text primary key,
  tenant_id text not null references app_control.tenants(tenant_id),
  install_id text not null references app_control.installs(install_id),
  helper_id text not null references app_control.helpers(helper_id),
  helper_version text not null,
  surface text not null check (surface in ('slack','hosted','embed','api')),
  status text not null check (status in ('pending','running','succeeded','failed','cancelled','refunded')),
  price_minor integer not null default 0,
  currency text not null default 'USD',
  inputs jsonb not null default '{}'::jsonb,
  error jsonb,
  policy_snapshot jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_runs_install on app_control.runs(install_id);
create index if not exists idx_runs_helper on app_control.runs(helper_id);
create index if not exists idx_runs_tenant on app_control.runs(tenant_id);


