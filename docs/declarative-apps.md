Status: Draft  
Owner: Platform / Product  
Created: December 2025  
Last Updated: December 2025

# Declarative Apps Layer — `temir.app.v1`

This document defines the **Apps layer** for Temir as **platform-rendered declarative apps**.

Temir’s core differentiators remain unchanged:

- **Trust:** every execution produces a signed receipt.
- **Monetization:** deterministic pricing and ledger postings.
- **Multi-surface distribution:** Console / Hosted / Embed / Slack drive the same run pipeline.

The Apps layer is a **packaging and UX orchestration layer** on top of helpers. It exists so Temir can feel like a
Shopify/Slack-style app platform **without turning Temir into a plugin runtime company**.

---

## 1) Why an Apps layer (and what it is)

A helper is intentionally a **task app with a contract**:

> typed inputs → execution → typed outputs + signed receipt

That contract is the unit of billing, auditability, refunds, and reliability (runs stay atomic).

However, buyers expect “apps”:

- multi-step UX (wizards, confirmations, navigation)
- saved state/configuration per tenant
- dashboards and “views”, not just one form
- app-level pricing and entitlement (optional subscription) plus usage-based actions

An **App** provides those expectations while keeping execution safe.

**Definition**

- **App**: a versioned, declarative product definition that Temir renders and serves.
- **App action**: a user-triggered action inside an app that creates one (or multiple) helper runs.
- **App install**: tenant-scoped configuration and entitlements for an app.

---

## 2) Non-negotiable invariants

1. **Runs stay atomic**
   - No long-lived “interactive runs” waiting for humans.
   - Interactivity happens pre-run via surface-native UX and pickers.

2. **No secrets in app definitions**
   - Apps and helpers declare required connectors/secrets.
   - Tokens and secrets live in a secret store (Vault/manager) and are resolved via Actor + grants + Run Tokens.

3. **No arbitrary builder code in the control plane**
   - The app UI is declarative, platform-rendered.
   - Pickers (dynamic options) are governed, read-only, cached, and rate-limited.

These constraints preserve Temir’s trust boundary and prevent the platform from becoming unmaintainable.

---

## 3) Relationship: Apps vs Helpers vs Pickers

**Helpers**

- Own execution semantics, receipts, costs, and tool permissions.
- Receive fully-resolved input values (stable IDs), not “choose from UI” interactions.

**Apps**

- Own the UI/UX and navigation.
- Decide which helper actions to expose and how to map inputs/outputs to views.
- Drive pre-run flows (wizards) and post-run experiences (timelines, receipts, saved artifacts).

**Pickers**

- Are a platform capability for **pre-run discovery** (e.g., GA4 properties).
- Used by Apps (and also optionally declared on helper inputs for auto-generated UIs).
- Must not execute arbitrary builder code.

Rule of thumb:

- If it has **side effects** → it is a helper action/run and must produce a receipt.
- If it is **read-only discovery** → it is a picker and must be fast/cached/governed.

---

## 4) App distribution model (how buyers “use apps”)

Apps are installed and used inside Temir surfaces:

- **Console apps**: authenticated, tenant-scoped apps used by teams.
- **Hosted apps** (Phase 2): public-ish end-user surfaces, session-bound, brandable.
- **Embed apps** (Phase 2): iframe surfaces driven by hosted installs/subdomains.
- **Slack apps** (Phase 2): Slack entrypoints that render app “actions” as commands/modals.

The app definition is shared; the surface changes presentation and auth mechanics.

---

## 5) Production lifecycle (builder workflow)

Apps must support production-grade procedures similar to helpers:

1. **Draft**: builders iterate on the app manifest (`temir.app.v1`).
2. **Validation**: schema validation + semantic checks (picker SLO class, action mapping completeness).
3. **Acceptance tests (Phase 2)**: run scripted app actions against fixtures and assert receipts/outputs.
4. **Publish**: publish a version into the catalog.
5. **Canary rollout (Phase 2)**: limit exposure to N tenants or N runs before general availability.
6. **Deprecation / rollback**: hide a version from new installs while existing installs remain pinned.

**Pinning rule**

App installs pin to a specific version by default. Automatic upgrades must be explicit and reversible.

---

## 6) Data model (control plane)

Recommended entities (control DB):

- `apps`: app identity (owner tenant, metadata)
- `app_versions`: versioned manifests + status (draft/published/deprecated)
- `app_installs` (Phase 2): tenant installs, pricing mode, config, entitlements, and surface bindings

Apps do not replace helper installs; apps typically reference helper installs or declare required helper dependencies.

---

## 7) `temir.app.v1` (high-level contract)

The app manifest is a versioned JSON/YAML document stored as `JSONB` and validated via `@temir/schemas`.

It must specify:

- **identity**: `name`, `version`, `description`, `owner_account_id`
- **surfaces**: where this app can run (console/hosted/embed/slack)
- **navigation**: app pages and sidebar tabs (platform-rendered)
- **actions**: mapping from UI interactions → helper runs
- **inputs** (optional): app-level inputs, including picker-backed dynamic selections
- **policies** (optional): budgets/timeouts/connector requirements at the app layer
- **pricing** (metadata for now): app-level subscription/access pricing (Phase 2 enforcement)

### Example (illustrative)

```json
{
  "schema": "temir.app.v1",
  "name": "ga4-insights",
  "version": "0.1.0",
  "description": "A GA4 insights app for weekly reporting.",
  "owner_account_id": "publisher:acme",
  "surfaces": ["console", "hosted"],
  "navigation": {
    "pages": [
      { "id": "home", "title": "Overview", "type": "dashboard" },
      { "id": "reports", "title": "Reports", "type": "runs_list", "filters": { "helper_id": "ga4-report" } }
    ]
  },
  "actions": [
    {
      "id": "run-report",
      "title": "Generate report",
      "helper": { "id": "ga4-report", "version": "1.2.0" },
      "input_mapping": { "property_id": "property_id", "date_range": "date_range" },
      "result_page_id": "reports"
    }
  ],
  "inputs": [
    {
      "name": "property_id",
      "type": "enum",
      "label": "GA4 Property",
      "options": { "picker_id": "ga4.properties" }
    }
  ]
}
```

This example shows:

- UI pages are declarative (no custom JS).
- Actions trigger helper runs.
- Dynamic options use picker IDs.

---

## 8) Explicit non-goals

- A general workflow editor or DAG builder.
- Arbitrary builder-uploaded frontend code executed in the control plane.
- “Interactive runs” that block on user input mid-flight.

If/when custom UI is introduced, it must be sandboxed (iframe), signed, versioned, and governed; it is not part of v1.

