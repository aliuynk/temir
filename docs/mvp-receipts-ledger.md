# Receipts & Ledger Foundations (MVP)

## Objectives

- Produce a verifiable receipt for every helper run in the MVP slice.
- Persist double-entry ledger entries that reflect the run’s economic events.
- Support manual refunds by reversing ledger entries and flagging receipts.

## Receipt Pipeline

1. **Receipt Assembly (Host Agent)**
   - Build JSON per `ac.receipt.v1` schema (subset) with:
     - `run_id`, `helper`, `tenant_id`, `surface`, `timestamps`.
     - `inputs` hashes (exclude raw values).
     - `steps` array with single `external_flow` entry (n8n).
     - `result` (status, outputs summary).
     - `costs` (run_minor, currency).
     - `royalties` split (helper owner only for MVP).
     - `host` (id, runtime version).
   - Sign with Ed25519 private key stored on host (`HOST_AGENT_RECEIPT_KEY_PATH`).
   - Upload JSON to object store at `receipts/{run_id}.json`.
2. **Receipt Registration (API Receipt Service)**
   - Endpoint `POST /v1/receipts` accepts metadata `{ run_id, host_id, json_url, signature, kid }`.
   - Persists to `app_control.receipts`:
     ```sql
     create table app_control.receipts (
       receipt_id uuid primary key default gen_random_uuid(),
       run_id text not null unique references app_control.runs(run_id),
       host_id text not null,
       json_url text not null,
       pdf_url text,
       signature_alg text not null,
       signature_kid text not null,
       created_at timestamptz default now()
     );
     ```
   - Triggers asynchronous PDF rendering job (Temporal activity or queue).
3. **PDF Rendering**
   - For MVP, render single-page HTML template using handlebars + `pdfkit` (or store HTML).
   - Upload to `receipts/{run_id}.pdf`; update `pdf_url`.
4. **Receipt Retrieval**
   - Extend `/v1/runs/:id` to include receipt metadata (URLs, signature).
   - Add `/v1/receipts/:run_id/download` streaming the PDF.
5. **Verification Utilities**
   - `packages/receipt` exposes helper to verify signatures using host public keys (publish via JWKS-like endpoint).

## Ledger Pipeline

1. **Accounts Bootstrap**
   - Seed accounts in `app_ledger.ledger_accounts`:
     - `platform_revenue`
     - `publisher:{helper_owner}`
     - `receivables:tenant:{tenant_id}`
   - For MVP, store seed script or migration snippet.
2. **Posting on Run Success**
   - Temporal activity `recordLedgerEntries(run_id, amount_minor, currency)` performs:
     - Debit `receivables:tenant:{tenant_id}` (+amount).
     - Credit `publisher:{helper_owner}` (−amount).
     - Optional platform take (0 for MVP).
   - All entries use `idempotency_key = run_id`.
3. **Failure Handling**
   - If host returns technical failure before charge: no ledger write.
   - If charge occurs but result invalid: manual refund endpoint will reverse (below).
4. **Refund Flow**
   - `POST /v1/refunds` triggers:
     - Verify run status and reason.
     - Insert inverse ledger entries (credit receivable, debit publisher).
     - Update `app_control.runs.status = 'refunded'`.
     - Mark receipt metadata with `refund_reason`.
5. **Reporting**
   - Provide simple `/v1/ledger/runs/:run_id` endpoint returning entries for debugging.

## Dependencies & Secrets

- **Ed25519 Keys:** API publishes host agent public keys (table `app_control.host_keys`).
- **Object Store:** MinIO/S3 credentials distributed to host agent + receipt renderer.
- **Stripe:** Not required for first slice; ledger assumes eventual payout via manual process.

## Open Questions

- How to manage host key rotation for platform-hosted agent? (Proposed: store in Vault, rotate monthly.)
- Should PDF rendering live in Temporal or a separate queue worker? (Lean option: Temporal activity.)
- How will tenants retrieve receipts in bulk? (Deferred; plan CSV export later per roadmap.)




