create schema if not exists app_control;

create table if not exists app_control.tenants (
  tenant_id text primary key,
  name text not null,
  created_at timestamptz default now()
);

create table if not exists app_control.helpers (
  helper_id text primary key,
  owner_tenant_id text references app_control.tenants(tenant_id),
  created_at timestamptz default now()
);

create table if not exists app_control.helper_versions (
  helper_id text references app_control.helpers(helper_id),
  version text not null,
  manifest jsonb not null,
  created_at timestamptz default now(),
  primary key (helper_id, version)
);

create table if not exists app_control.installs (
  install_id text primary key,
  tenant_id text references app_control.tenants(tenant_id),
  helper_id text references app_control.helpers(helper_id),
  surface text not null,
  created_at timestamptz default now()
);


