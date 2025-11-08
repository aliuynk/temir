-- hosted apps metadata attached to installs (surface = 'hosted')
create table if not exists app_control.hosted_apps (
  hosted_app_id text primary key,
  install_id text not null references app_control.installs(install_id) on delete cascade,
  tenant_id text not null references app_control.tenants(tenant_id),
  helper_id text not null references app_control.helpers(helper_id),
  subdomain text unique,
  custom_domain text unique,
  theme jsonb not null default '{}'::jsonb,
  price_minor integer not null default 0,
  currency text not null default 'USD',
  published boolean not null default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz
);

create index if not exists idx_hosted_apps_install on app_control.hosted_apps(install_id);
create index if not exists idx_hosted_apps_tenant on app_control.hosted_apps(tenant_id);
create index if not exists idx_hosted_apps_helper on app_control.hosted_apps(helper_id);


