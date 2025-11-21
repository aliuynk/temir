-- Seed data for Hosted/Embed surfaces using the same helper as Console demo
insert into app_control.installs (install_id, tenant_id, helper_id, surface)
values ('inst_hosted_invoice', 'demo-tenant', 'invoice-helper', 'hosted')
on conflict (install_id) do nothing;

insert into app_control.hosted_apps (
  hosted_app_id,
  install_id,
  tenant_id,
  helper_id,
  subdomain,
  custom_domain,
  theme,
  price_minor,
  currency,
  published,
  created_at,
  updated_at,
  deleted_at
)
values (
  'ha_demo_invoice',
  'inst_hosted_invoice',
  'demo-tenant',
  'invoice-helper',
  'demo-invoice',
  null,
  '{"name":"Invoice Ops","primary":"#5b21b6"}',
  50,
  'USD',
  true,
  now(),
  now(),
  null
)
on conflict (hosted_app_id) do nothing;
