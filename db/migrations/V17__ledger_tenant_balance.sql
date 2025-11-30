-- Normalize tenant balance account naming and add performance helpers.
-- Canonical account id: balance:tenant:<tenant_id> (liability; credit = top-up, debit = spend)
-- Legacy alias: receivables:tenant:<tenant_id> (maintained via compatibility view)

-- 1) Ensure canonical ledger accounts exist as liabilities
insert into app_ledger.ledger_accounts (account_id, type)
select distinct replace(account_id, 'receivables:tenant:', 'balance:tenant:'), 'liability'
from app_ledger.ledger_accounts
where account_id like 'receivables:tenant:%'
on conflict (account_id) do update set type = excluded.type;

insert into app_ledger.ledger_accounts (account_id, type)
select distinct replace(account_id, 'receivables:tenant:', 'balance:tenant:'), 'liability'
from app_ledger.ledger_entries
where account_id like 'receivables:tenant:%'
on conflict (account_id) do update set type = excluded.type;

-- 2) Migrate existing entries from receivables -> balance and flip to liability type
update app_ledger.ledger_entries
set account_id = replace(account_id, 'receivables:tenant:', 'balance:tenant:'),
    account_type = 'liability'
where account_id like 'receivables:tenant:%';

-- Ensure ledger_accounts reflects liability for tenant balances (canonical + legacy)
update app_ledger.ledger_accounts
set type = 'liability'
where account_id like 'balance:tenant:%' or account_id like 'receivables:tenant:%';

-- 3) Compatibility view for legacy consumers still expecting receivables:* ids
create or replace view app_ledger.vw_tenant_receivables_compat as
select
  entry_id,
  run_id,
  replace(account_id, 'balance:tenant:', 'receivables:tenant:') as account_id,
  account_type,
  direction,
  minor,
  currency,
  ts,
  description,
  idempotency_key,
  metadata
from app_ledger.ledger_entries
where account_id like 'balance:tenant:%';

-- 4) Partition-aware indexes for hot-path balance queries and rollups
create index if not exists idx_ledger_entries_account_ts
  on app_ledger.ledger_entries (account_id, ts desc);

create index if not exists idx_ledger_entries_account_currency_ts
  on app_ledger.ledger_entries (account_id, currency, ts desc);

create index if not exists idx_ledger_entries_account_month
  on app_ledger.ledger_entries (account_id, date_trunc('month', ts));

-- 5) Materialized view to support faster balance reads (refresh via cron/Temporal)
do $$
begin
  if not exists (
    select 1 from pg_matviews where schemaname = 'app_ledger' and matviewname = 'ledger_account_balances'
  ) then
    create materialized view app_ledger.ledger_account_balances as
    select
      account_id,
      currency,
      sum(
        case
          when account_type in ('liability','revenue','equity') then
            case direction when 'credit' then minor when 'debit' then -minor else 0 end
          else
            case direction when 'debit' then minor when 'credit' then -minor else 0 end
        end
      ) as balance_minor,
      count(*) as entry_count,
      max(ts) as last_entry_at
    from app_ledger.ledger_entries
    group by account_id, currency
    with data;

    create unique index idx_ledger_account_balances_pk
      on app_ledger.ledger_account_balances (account_id, currency);
  else
    create unique index if not exists idx_ledger_account_balances_pk
      on app_ledger.ledger_account_balances (account_id, currency);

    refresh materialized view app_ledger.ledger_account_balances;
  end if;
end $$;
