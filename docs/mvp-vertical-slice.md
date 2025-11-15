# MVP Vertical Slice — Slack → n8n Helper Run

## Goal

Deliver the first end-to-end helper run that matches the README’s Level‑1 n8n integration:

- Slack slash command triggers helper run.
- Control plane issues Run Token, enforces price floor, and records the run.
- Temporal workflow orchestrates n8n webhook call via host agent.
- Host agent signs receipt, uploads JSON/PDF, and posts result back to Slack.
- Ledger records the double-entry split; refunds can be requested manually.
- Console Runner uses the same pipeline so builders can exercise helpers before Slack integration ships.

This slice validates critical platform promises: trust (receipts), guardrails (policies, tokens), monetization (ledger), and multi-surface parity (Slack path, reusable for hosted/app/API).

## End-to-End Flow

1. **Slack Command**
   - Slack app receives `/invoice` command (via Events API + slash command).
   - Slack proxy verifies request signature, enriches with install context, forwards to API `/v1/runs`.
2. **API Intake (`RunsController.start`)**
   - Authenticates install (tenant/helper/surface) and loads manifest + policy (resale price, budgets).
   - Validates inputs; checks price floor via `PolicyService`.
   - Persists `runs` row (new table) with `run_id`, status=`pending`.
   - Calls Temporal client to start `RunWorkflow` with run metadata.
3. **Temporal Workflow (`RunWorkflow`)**
   - Activity: `MintRunToken` (JWT) using manifest constraints.
   - Activity: `SelectHost` (platform host only for MVP).
   - Activity: `DispatchRun` (HTTP to host agent `/runs` with Run Token + inputs).
   - Wait for host response (success/error).
   - Activity: `PersistResult` (update run status, store outputs pointer).
   - Activity: `InvokeLedger` (enqueue ledger write).
4. **Host Agent**
   - Receives `/runs` request with Run Token; validates signature using control-plane public key.
   - Executes adapter that POSTs to builder-provided n8n webhook URL with required headers/body.
   - Collects result, assembles receipt payload (`ac.receipt.v1` subset).
   - Signs receipt using host key (Ed25519); uploads JSON to S3; calls Receipt Service to render PDF.
   - Returns run result + receipt pointer to Temporal workflow.
5. **Ledger Service**
   - On success: write two entries (debit tenant receivable, credit helper owner) using `app_ledger`.
   - On failure before execution: no ledger entries; mark run as failed.
6. **Slack Response**
   - API completes slash command: posts ephemeral confirmation + `View Receipt` URL to Slack using proxy.

## Component Responsibilities

### API (`apps/api`)

- **New tables needed:**
  - `app_control.runs` (run metadata, status, surface, helper version, install ID).
  - `app_control.run_events` (timeline/audit optional for MVP).
- **Services:**
  - `RunsController` orchestrates intake (validations, DB writes, Temporal start).
  - `RunsService` encapsulates manifest fetch, run token request, DB persistence.
  - `ReceiptsService` handles listing/fetching receipts (later).
- **Integrations:**
  - Postgres via Prisma/TypeORM/Kysely (choose) for control DB.
  - Temporal client SDK for workflow start.
  - Slack Web API through proxy (HTTP POST).

### Temporal Worker (`apps/temporal-worker`)

- Add `run.workflow.ts` implementing steps above.
- Activities:
  - `mintRunToken` (calls API service or signs locally using shared secret).
  - `postToHost` (HTTP call to host agent with retries/backoff).
  - `recordRunResult` (DB update via API RPC or direct DB connection).
  - `enqueueLedger` (publish to queue or direct API call).
- Configure task queue `runs.default`.

### Host Agent (`apps/host-agent`)

- Extend server with:
  - `POST /runs`: accepts payload `{ runId, installId, helperId, manifestVersion, inputs, runToken }`.
  - Validate Run Token (JWT verification using control-plane public key).
  - Generate `trace_id`, handle HTTP call to n8n (HMAC header per README).
  - Build receipt object (JSON) and sign via local Ed25519 key (seed from env or file).
  - Upload JSON to blob store (S3-compatible; for local use MinIO).
  - Call API `/v1/receipts` to register receipt metadata (or publish on queue).
  - Return `status`, `outputs`, `receipt_url`, `receipt_id`.
- Add `/health` retains.

### Receipts Service (`apps/api/modules/receipt`)

- Implement endpoints `GET /v1/receipts/:id`, `GET /v1/runs/:id/receipt`.
- Store metadata table `app_control.receipts` (run_id, host_id, json_url, pdf_url, signature_kid).
- Rendering: for MVP, generate PDF via HTML template (can stub to static string or postpone but set contract).

### Ledger Service (`apps/api/modules/ledger`)

- Provide function `recordRunLedger(runId, minor, currency, splits)` using existing migrations.
- For MVP allow static split: 100% to helper owner, platform take 0.
- Ensure idempotency via `idempotency_key = runId`.

### Slack Proxy (`apps/proxies/slack-proxy`)

- Verify Slack signing secret.
- Attach install metadata headers (e.g., `x-ac-install-id`).
- Forward to API with minimal additional logic.

## Data Contracts

- **Run Token (JWT):** claims from README §14.3. For MVP sign using API private key, verify in host agent.
- **Run Payload to n8n:** matches README §7. Provide `X-AC-*` headers + JSON body.
- **Receipt JSON:** follow README §14.2 subset (steps array with single `external_flow`).

## Dependencies & Configuration

- **Secrets:** Slack signing secret, Slack bot token, Temporal address, Postgres DSNs, n8n webhook secret, Ed25519 keys, S3 credentials, Stripe test keys (placeholder).
- **Environment:** docker-compose for local stack (Temporal, Postgres, MinIO, Redis optional).
- **Libraries:** JWT (EdDSA) for Run Token; OpenPGP/Ed25519 libs for signing; HTTP clients (axios/fetch).

## Phased Implementation

1. **Scaffold Persistence**
   - Add DB client (Prisma/Kysely) to API; create repositories for tenants/helpers/installs/runs/receipts.
   - Seed sample tenant/helper/install for demo.
2. **Run Intake & Temporal**
   - Implement `RunsService` storing runs, generating `run_id`, kicking off Temporal.
   - Build new workflow + activities; integrate with API for updates.
3. **Host Agent Execution**
   - Implement `POST /runs` handler performing n8n call and receipt generation (JSON only initially).
   - Provide local keypair generation and storage.
4. **Ledger & Receipts**
   - Ledger writing service (append two entries) triggered at workflow completion.
   - Receipt metadata endpoint storing S3 URLs; optional PDF stub.
5. **Slack Loop Closure**
   - Slack proxy verifying signatures; API method to post results (ephemeral + receipt link).
6. **Testing**
   - End-to-end integration test hitting Slack equivalent (HTTP POST) to ensure run completes, ledger populated, receipt accessible.

## Acceptance Criteria

- Slash-command simulation results in persisted `app_control.runs` row with status `succeeded` or `failed`.
- Receipt JSON stored with valid Ed25519 signature; accessible via API.
- Ledger entries created with zero-sum enforcement; idempotent on retries.
- Temporal workflow retries transient host/n8n failures once with exponential backoff.
- Slack response includes receipt URL referencing stored receipt.
