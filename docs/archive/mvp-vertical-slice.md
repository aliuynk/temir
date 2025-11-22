# MVP Vertical Slice — Slack → n8n Helper Run (Archived)

Status: Archived
Owner: Platform
Original: `docs/mvp-vertical-slice.md`

> This document described the first Slack → n8n vertical slice concept for the platform. It is retained as a design reference only and does not reflect the current implementation in detail.

## Goal

Deliver the first end-to-end helper run that matches the README’s Level‑1 n8n integration:

- Slack slash command triggers helper run.
- Control plane issues Run Token, enforces price floor, and records the run.
- Temporal workflow orchestrates n8n webhook call via host agent.
- Host agent signs receipt, uploads JSON/PDF, and posts result back to Slack.
- Ledger records the double-entry split; refunds can be requested manually.
- Console Runner uses the same pipeline so builders can exercise helpers before Slack integration ships.

## End-to-End Flow (Conceptual)

1. **Slack Command**
   - Slack app receives `/invoice` command (via Events API + slash command).
   - Slack proxy verifies request signature, enriches with install context, forwards to API `/v1/runs`.
2. **API Intake (`RunsController.start`)**
   - Authenticates install (tenant/helper/surface) and loads manifest + policy (resale price, budgets).
   - Validates inputs; checks price floor via `PolicyService`.
   - Persists `runs` row with `run_id`, status=`pending`.
   - Calls Temporal client to start `RunWorkflow` with run metadata.
3. **Temporal Workflow (`RunWorkflow`)**
   - Activities for minting run token, selecting host, dispatching run to host agent, persisting results, and invoking ledger.
4. **Host Agent**
   - Validates Run Token, POSTs to builder-provided n8n webhook, builds receipt payload, signs it, uploads JSON to object store, and registers metadata with API.
5. **Ledger Service**
   - Writes debit/credit entries into `app_ledger` tied to `run_id`.
6. **Slack Response**
   - API posts confirmation and `View Receipt` link back to Slack via the proxy.

## Dependencies & Configuration (Historical)

- Slack signing secret and bot token.
- Temporal address and task queue configuration.
- Postgres DSNs for control and ledger databases.
- n8n webhook secret and endpoint.
- Ed25519 keys and S3-compatible object store.

