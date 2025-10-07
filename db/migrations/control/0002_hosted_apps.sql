-- hosted apps metadata attached to installs (surface = 'hosted')
create table if not exists hosted_apps (
  hosted_app_id text primary key,
  install_id text not null references installs(install_id) on delete cascade,
  tenant_id text not null references tenants(tenant_id),
  helper_id text not null references helpers(helper_id),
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

create index if not exists idx_hosted_apps_install on hosted_apps(install_id);
create index if not exists idx_hosted_apps_tenant on hosted_apps(tenant_id);
create index if not exists idx_hosted_apps_helper on hosted_apps(helper_id);


