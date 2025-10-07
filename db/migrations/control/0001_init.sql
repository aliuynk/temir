-- app_control schema
create table if not exists tenants (
  tenant_id text primary key,
  name text not null,
  created_at timestamptz default now()
);

create table if not exists helpers (
  helper_id text primary key,
  owner_tenant_id text references tenants(tenant_id),
  created_at timestamptz default now()
);

create table if not exists helper_versions (
  helper_id text references helpers(helper_id),
  version text not null,
  manifest jsonb not null,
  created_at timestamptz default now(),
  primary key (helper_id, version)
);

create table if not exists installs (
  install_id text primary key,
  tenant_id text references tenants(tenant_id),
  helper_id text references helpers(helper_id),
  surface text not null,
  created_at timestamptz default now()
);


