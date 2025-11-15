-- Ensure pgcrypto for UUIDs
create extension if not exists pgcrypto;

alter table app_control.runs
  add column if not exists outputs jsonb not null default '{}'::jsonb,
  add column if not exists receipt_id uuid,
  add column if not exists host_id text;

create table if not exists app_control.receipts (
  receipt_id uuid primary key default gen_random_uuid(),
  run_id text not null unique references app_control.runs(run_id) on delete cascade,
  host_id text not null,
  json jsonb not null,
  pdf_url text,
  signature_alg text,
  signature_kid text,
  created_at timestamptz default now()
);

alter table app_control.runs
  add constraint runs_receipt_fk foreign key (receipt_id) references app_control.receipts(receipt_id);

create index if not exists idx_receipts_run on app_control.receipts(run_id);

