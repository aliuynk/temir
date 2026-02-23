-- Ensure receipt registration upsert (`ON CONFLICT (run_id)`) has a matching
-- unique index in the control database. Historical control migrations created a
-- non-unique index on `receipts.run_id`, so newer API code can fail with 42P10.

-- Keep the newest receipt per run (deterministic by created_at, then receipt_id)
-- before enforcing uniqueness.
with ranked_receipts as (
  select
    receipt_id,
    run_id,
    row_number() over (
      partition by run_id
      order by created_at desc, receipt_id desc
    ) as rn
  from app_control.receipts
),
canonical_receipts as (
  select run_id, receipt_id
  from ranked_receipts
  where rn = 1
),
duplicate_runs as (
  select distinct run_id
  from ranked_receipts
  where rn > 1
)
update app_control.runs as r
set receipt_id = c.receipt_id
from canonical_receipts as c
join duplicate_runs as d on d.run_id = c.run_id
where r.run_id = c.run_id
  and (r.receipt_id is distinct from c.receipt_id);

with ranked_receipts as (
  select
    receipt_id,
    row_number() over (
      partition by run_id
      order by created_at desc, receipt_id desc
    ) as rn
  from app_control.receipts
)
delete from app_control.receipts as r
using ranked_receipts as ranked
where r.receipt_id = ranked.receipt_id
  and ranked.rn > 1;

create unique index if not exists uq_receipts_run_id
  on app_control.receipts (run_id);
