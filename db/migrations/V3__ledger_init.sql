-- app_ledger schema (append-only)
-- Ensure pgcrypto is available for gen_random_uuid()
create extension if not exists pgcrypto;

create schema if not exists app_ledger;

create table if not exists app_ledger.ledger_accounts (
  account_id text primary key,
  type text not null
);

create table if not exists app_ledger.ledger_entries (
  entry_id uuid default gen_random_uuid() primary key,
  run_id text not null,
  account_id text references app_ledger.ledger_accounts(account_id),
  minor bigint not null,
  currency text not null,
  ts timestamptz default now(),
  direction text not null check (direction in ('debit','credit')),
  idempotency_key text not null
);

create index if not exists idx_ledger_entries_run on app_ledger.ledger_entries(run_id);


