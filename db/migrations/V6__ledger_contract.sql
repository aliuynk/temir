alter table app_ledger.ledger_entries
  alter column run_id drop not null;

alter table app_ledger.ledger_entries
  add column if not exists account_type text default 'asset';

alter table app_ledger.ledger_entries
  alter column account_type set not null;

alter table app_ledger.ledger_entries
  alter column account_type drop default;

alter table app_ledger.ledger_entries
  add column if not exists description text;

alter table app_ledger.ledger_entries
  add column if not exists metadata jsonb default '{}'::jsonb;

alter table app_ledger.ledger_entries
  alter column metadata set not null;

create unique index if not exists idx_ledger_entries_idempotency
  on app_ledger.ledger_entries (idempotency_key);


