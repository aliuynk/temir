-- app_ledger schema (append-only)
create table if not exists ledger_accounts (
  account_id text primary key,
  type text not null
);

create table if not exists ledger_entries (
  entry_id uuid default gen_random_uuid() primary key,
  run_id text not null,
  account_id text references ledger_accounts(account_id),
  minor bigint not null,
  currency text not null,
  ts timestamptz default now(),
  direction text not null check (direction in ('debit','credit')),
  idempotency_key text not null
);

create index if not exists idx_ledger_entries_run on ledger_entries(run_id);


