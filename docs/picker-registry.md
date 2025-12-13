Status: Active  
Owner: Platform / Product  
Last Updated: December 2025

# Picker Registry: Dynamic Inputs at Scale (Tiered Openness)

This document defines a **standard, scalable** way for helpers to present dynamic, dependent input pickers (e.g., GA4 property → metrics → dimensions) across **Console, Slack, Hosted, and Embed**.

The goal is to unlock a large ecosystem of “connector pickers” **without** expanding the platform attack surface or compromising reliability.

This is a design‑level contract; implementation should follow the security and SLO requirements here.

Related docs:

- `docs/connectors-and-grants.md` — Actors + per‑user OAuth2 Connector Grants (token handling and Tool Proxy resolution)
- `docs/interactive-wizards.md` — Wizards and dynamic inputs without “interactive runs”
- `docs/oauth2-surface-flows.md` — OAuth2 connect sessions and cross-surface flows

---

## 1) Definitions

### Picker

A **Picker** is a read-only data discovery operation that returns a list of options for an input field.

Examples:

- `ga4.properties` → list GA4 properties the user can access
- `ga4.metrics` (depends on `property_id`) → list metrics available for a property
- `ga4.dimensions` (depends on `property_id`) → list dimensions available for a property

### Picker Registry

The **Picker Registry** is a versioned catalog of pickers (definitions + SLO class + permissions) that:

- is used by Builder Console to attach dynamic pickers to manifest inputs
- is used by Slack/Hosted/Console surfaces to render pickers consistently
- is operated by the platform (governed openness; no arbitrary runtime code)

### Private Picker

A **Private Picker** is a tenant-scoped, declarative composition of an existing registry picker (filters, mapping, sorting, limiting). Private pickers are **not code**.

---

## 2) Design Constraints (non-negotiable)

Pickers are in the **pre-run path**:

- Slack option loading (`external_select`) is latency-sensitive.
- Hosted/Console wizards must feel instantaneous and resilient.

Therefore:

- **No arbitrary builder code runs in picker execution.**
- Pickers must be **fast, cacheable, rate-limited, and observable**.
- Pickers must be **read-only** (no side effects).
- Pickers must never expose secrets or raw OAuth tokens.

---

## 3) Tiered Openness Model

### Tier 1 — Platform-owned pickers (default)

The platform ships and operates the picker implementation and contracts.

Examples:

- GA4: properties, metrics, dimensions, audiences
- Notion: workspaces, databases, pages
- Xero: tenants, accounts, tracking categories

Characteristics:

- Uses per-user Connector Grants (OAuth) safely.
- Meets strict SLOs for Slack and web.
- Receives full observability, caching, and abuse protection.

### Tier 2 — Tenant “private pickers” (declarative compositions, not code)

Tenants/builders can create private pickers by composing existing registry pickers:

- filter options (regex, contains, allowlist/denylist)
- map labels (templates)
- sort and limit
- optionally preselect defaults

Characteristics:

- No new provider calls are introduced; they wrap an approved picker.
- No code execution and no access to secrets.
- Safe to offer broadly because blast radius is bounded.

### Tier 3 — Community contributions (reviewed inclusion, not runtime execution)

People can “add pickers” by contributing to the platform picker library via a governed process:

- PR or signed package submission (platform-owned repository)
- security review + schema review
- performance tests against SLO class
- canary rollout + rollback

Characteristics:

- Maintains openness (ecosystem scale) while protecting trust boundaries.
- Avoids becoming a plugin sandbox company.

**Explicit non-goal:** “upload arbitrary picker code that runs in our control plane.” That is an unacceptable security and reliability risk.

---

## 4) Picker Contract (recommended)

### 4.1 Picker definition

Pickers should be represented as versioned definitions:

```ts
type PickerId = string; // e.g. "ga4.properties"

type PickerDefinitionV1 = {
  schema: 'ac.picker.v1';
  id: PickerId;
  version: string;                  // semver
  connector: string;                // "ga4"
  title: string;
  description?: string;

  // Dependencies: values required to execute this picker (e.g., property_id)
  dependsOn: string[];              // manifest input names

  // Permissions required (scopes are connector-specific)
  requiredScopes: string[];         // e.g. ["https://www.googleapis.com/auth/analytics.readonly"]

  // Output shape contract
  output: {
    maxItems: number;               // hard cap (e.g., 1000)
    supportsSearch: boolean;
  };

  // Performance expectations
  sloClass: 'S1' | 'S2' | 'S3';
  cacheTtlSeconds: number;          // default TTL
};
```

### 4.2 Picker execution response (canonical)

Surfaces should consume a canonical option format and adapt it as needed:

```ts
type PickerOption = {
  value: string;                    // stable ID
  label: string;                    // human display
  description?: string;
  group?: string;
  metadata?: Record<string, unknown>;
};

type PickerResponseV1 = {
  schema: 'ac.picker_response.v1';
  options: PickerOption[];
  nextPageToken?: string;           // if paging is required
};
```

Slack external selects can be derived from `label/value`.

---

## 5) Security Model (how pickers access data)

Pickers often require per-user OAuth2 access. They must use:

- `tenant_id`
- `actor_id`
- `connector`

to resolve a **Connector Grant** (see `docs/connectors-and-grants.md`).

**Important:** pickers are invoked before a run exists, so they cannot rely on the Run Token.

Recommended approach:

- Surface authenticates request (Clerk / Slack signature / hosted session).
- Control plane resolves `(tenant_id, actor_id)` and loads the relevant connector grant.
- Control plane calls the connector client (or a dedicated connector service) using the grant.
- Return a sanitized option list (no PII by default).

This keeps helper execution isolated while still supporting interactive discovery.

---

## 6) SLO Classes (recommended)

Define SLO classes to prevent “slow picker” regressions:

- **S1 (Slack-critical)**: p95 < 400ms, p99 < 1s, aggressive caching, strict limits
- **S2 (Web wizard)**: p95 < 800ms, p99 < 2s
- **S3 (Background / large lists)**: p95 < 2s, paging required

All pickers must:

- support timeouts
- degrade gracefully (fallback messaging + “continue in browser” link for Slack)

---

## 7) Private Pickers (Tier 2) — Composition DSL

Private pickers must be strictly declarative and sandbox-safe.

Recommended composition operators:

- `filter.contains(field, value)`
- `filter.regex(field, pattern)`
- `filter.in(field, allowlist[])`
- `map.labelTemplate("{label} — {metadata.category}")`
- `sort.by(field, asc|desc)`
- `limit(n)`

**Non-negotiable rules**

- No network calls.
- No custom code execution.
- No access to token material or secret store.
- Total result size remains capped by the base picker’s caps.

Store private picker definitions tenant-scoped (control plane) and reference them by id.

---

## 8) Community Contributions (Tier 3) — Governance Process

To keep the platform open and high-quality:

1) Contribution is submitted as a new picker definition + implementation + tests.
2) Automated checks enforce:
   - schema compliance
   - connector scope correctness
   - latency and correctness tests
   - caching and rate-limit hints
3) Human review enforces:
   - security posture (no PII leakage, correct redaction)
   - product semantics (stable IDs, good labels)
4) Canary rollout with metrics + automatic rollback thresholds.

This is how we get “thousands of pickers” without turning pre-run UX into a fragile plugin marketplace.

---

## 9) Builder Console UX (what builders see)

Builders should not think in Slack Block Kit or per-surface flows.

Builder Console should offer:

- Input type: `enum`
  - Option source: **Static list** | **Picker Registry** | **Private picker**
  - Dependencies: select other input(s) (e.g., metrics depends on property)
  - UI hints: step grouping, helper text, search enabled

Console/Hosted render a stepper; Slack renders a modal using `external_select` automatically.

---

## 10) Roadmap Notes

Phase order (recommended):

1) Tier 1 pickers for 1–2 flagship connectors (GA4 first).
2) Tier 2 private picker composition (filters/mapping) for tenant builders.
3) Tier 3 governance pipeline (reviewed inclusion) once internal pickers are mature.

