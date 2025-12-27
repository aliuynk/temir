# Receipts & Ledger Foundations (MVP) — Archived

Status: Archived
Owner: Platform
Original: `docs/mvp-receipts-ledger.md`

> This document described an initial receipts and ledger plan for the MVP. The live contracts are defined by `packages/schemas` and the latest API/ledger implementations; this file is a historical snapshot only.

## Objectives (Historical)

- Produce a verifiable receipt for every helper run in the MVP slice.
- Persist double-entry ledger entries that reflect the run’s economic events.
- Support manual refunds by reversing ledger entries and flagging receipts.

## Receipt Pipeline (Historical)

- Receipt assembly in the host agent using `temir.receipt.v1` JSON with hashed inputs and external workflow steps.
- Signature generation using Ed25519 and storage of JSON receipts in object storage.
- Registration of receipts in `app_control.receipts` and optional PDF rendering.

## Ledger Pipeline (Historical)

- Bootstrap of ledger accounts for platform revenue, publisher liabilities, and tenant receivables.
- Posting on run success using idempotent entries keyed by `run_id`.
- Manual refund flow inserting inverse ledger entries and updating run status.
