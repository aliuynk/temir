Status: Draft  
Owner: Platform / Engineering  
Created: December 2025  
Last Updated: December 2025

# Engineering Implementation Plan — 2026 H2 (Declarative Apps Layer)

This document defines the **execution plan for the platform-rendered declarative Apps layer**.
It assumes H1 priorities (receipts correctness, refunds determinism, Console Runner stability, observability) are met first.

Reference specs:

- `docs/declarative-apps.md` — Apps layer contract and invariants
- `docs/product-principles.md` — scope guardrails (no workflow editor, no arbitrary code in control plane)
- `docs/picker-registry.md` + `docs/interactive-wizards.md` — dynamic inputs and multi-step UX without interactive runs

---

## 1) Outcomes (what “done” means)

By end of H2 2026:

1. **Apps are first-class marketplace products**
   - Builder can publish `temir.app.v1` versions with validation gates.
   - Tenants can install apps with version pinning and per-install configuration.

2. **Console Apps are production-ready**
   - Platform-rendered pages, navigation, and actions.
   - App actions trigger helper runs with consistent receipts, billing, and timelines.

3. **Governed extensibility exists without plugin-runtime risk**
   - Pickers are the only dynamic-option system; no arbitrary builder code executes in pre-run UX.
   - Apps remain declarative; any future “custom UI” is sandboxed and governed (explicitly not required for H2).

4. **Pricing and entitlements are enforceable**
   - App-level pricing intent (`free|subscription`) maps to real entitlements.
   - Enforcement is tenant-safe, idempotent, observable, and reversible.

---

## 2) Sequencing (phased delivery)

### Phase A — Contract + Control Plane Foundation (done / in-progress)

- `temir.app.v1` schema in `@temir/schemas`.
- Control DB tables: `app_control.apps`, `app_control.app_versions`.
- Builder endpoints for apps: create/list/version/publish/validate.

### Phase B — Console App Runtime (platform-rendered)

Goal: make apps usable in Console without custom UI code.

- App renderer:
  - Route group for Console apps (e.g. `/console/apps/:appId/*`).
  - Navigation rendering from `navigation.pages[]`.
  - Page types: start with `dashboard` and `runs_list` only.
- Action runner:
  - “Run action” button triggers helper run via a deterministic mapping.
  - Run receipts/events show in the standard Console timeline.
- Security:
  - Strict separation between app metadata and tenant secrets.
  - No arbitrary HTML injection; markdown rendering must be sanitized.

### Phase C — App Installs + Version Pinning

Goal: install apps per tenant like Shopify/Slack.

- Add `app_control.app_installs`:
  - `(tenant_id, app_id, surface)` uniqueness
  - pinned `app_version`
  - install-level config JSON (non-secret references only)
  - pricing mode / entitlement state
- APIs:
  - install/list/get/update pin/revoke
  - audit events on install changes
- RBAC:
  - only `admin/owner` can install or update app installs.

### Phase D — App Actions → Helper Runs (multi-run orchestration)

Goal: apps can orchestrate multiple helpers safely.

- Action mapping:
  - map app inputs → helper inputs
  - support constants and derived fields (pure transforms only)
- Multi-run flows (strictly non-interactive runs):
  - “suggested next actions” pattern: outputs drive the next run creation.
  - optional: run-group id for linking related runs in UI and receipts.
- Policy:
  - app install budgets and connector requirements enforced at run creation.

### Phase E — Pricing + Entitlements Enforcement

Goal: app pricing is real, not just metadata.

- Subscription:
  - tenant-level subscription to an app install
  - seat-based flag supported but optional
  - billing integration gates access to actions/pages
- Ledger:
  - deterministic postings with idempotency keys
  - refunds and cancellations for app subscriptions follow the same reversal approach as runs.

### Phase F — Hosted/Embed Expansion (after Console stability)

- Hosted sessions + end-user actor binding.
- Hosted/Embed app routing tied to app installs and subdomains.
- Rate limits, abuse controls, and receipt redaction defaults for end users.

### Phase G — Slack Expansion (after pickers + OAuth flows are stable)

- Slack app installs map to tenant app installs.
- Slack commands/modals render app actions and pickers with strict latency constraints.

---

## 3) Quality Gates (non-negotiable)

- **Security**
  - No arbitrary builder code in app rendering or picker execution.
  - No secrets in app manifests; secrets live in Vault/secret store and are referenced by name only.
  - Tenant isolation enforced for app CRUD and installs.
- **Correctness**
  - App installs are version-pinned; upgrades are explicit and reversible.
  - Action → run mapping is deterministic and produces receipts for every side effect.
- **Performance**
  - Pickers meet SLO class requirements; caching and rate limits are mandatory.
- **Observability**
  - Correlation fields always present: `app_id`, `app_version`, `run_id`, `tenant_id`, `surface`.
- **CI**
  - Schema and contract drift checks (schemas, OpenAPI, DB migrations) are enforced.

