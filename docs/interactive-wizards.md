Status: Active  
Owner: Product / Platform  
Last Updated: February 2026

# Interactive Helpers: Wizards, Dynamic Inputs, and Multi‑Step UX

Temir helpers are intentionally **not** “chatbots”. A helper is a task app with a contract:

> typed inputs → execution → typed outputs + signed receipt

Some helpers still require **interactivity** (OAuth consent, dependent selections, confirmations). This document defines the platform-standard way to implement that interactivity across Console, Slack, and Hosted/Embed **without breaking** the core run/receipt/ledger model.

---

## 1) Design Principle: Keep Runs Atomic

We do **not** run long-lived “interactive runs” that wait for humans mid-flight.

Instead:

- Interactivity happens **before** a run is created (wizard).
- The run is created only when the user hits **Submit** with fully resolved inputs.
- Progress during the run is surfaced via **run events** (SSE in web; message updates in Slack).

This preserves:

- deterministic billing (when the run starts)
- clean receipts (one unit of work)
- operational reliability (no "stuck waiting for user" workflows)

### Evolution: Mid-Run Interactions (February 2026)

The principle above remains the **default and preferred path**: resolve inputs fully before creating a run.

However, some scenarios genuinely cannot resolve all inputs pre-run — the helper must process data first to know what questions to ask (e.g., "I found 3 ambiguous vendor matches, which one is correct?"). For these cases, Temir now supports **Interaction Streams (Layer 1)**:

- Helpers declare interaction points in their manifest (`interactions[]`)
- Interaction points fire mid-run, pausing the workflow via Temporal signals
- Each interaction has a timeout and default action — runs never hang indefinitely
- Interactions are recorded in receipts and run events for full auditability

**Decision framework:**

| Scenario | Approach |
| --- | --- |
| Input is known before the run starts | Pre-run wizard (this doc) |
| Input depends on runtime processing | Mid-run interaction (`docs/interaction-streams.md`) |
| Input requires external approval | Approval flow (`docs/approvals.md`) or interaction with `requires_approval: true` |
| Input comes from another agent | Agent Protocol delegation (`docs/agent-protocol.md`) |

Pre-run wizards and mid-run interactions are complementary, not competing. A helper can use both — wizards for initial input resolution, interactions for mid-run steering.

---

## 2) The Platform Pattern

### 2.1 Phases

1. **Prerequisite check**

- Required connector grant exists? (e.g., GA4 OAuth)
- Required install config exists? (e.g., webhook URL, host profile)

2. **Wizard / input resolution**

- Dependent selections (e.g., property → metrics/dimensions)
- Validation (schema-level + connector-level)

3. **Run**

- Create run with resolved inputs
- Stream run events
- Render outputs + receipt

### 2.2 Where the wizard “lives”

| Surface | Wizard UX                                               |
| ------- | ------------------------------------------------------- |
| Console | Stepper UI (React)                                      |
| Hosted  | Stepper UI (React) with hosted session                  |
| Slack   | Modal(s) using Block Kit (`views.open`, `views.update`) |

All three are wrappers around the same “resolve inputs” API endpoints.

---

## 3) Dynamic Inputs (dependent options)

Some manifest inputs are not static enums. They require remote discovery and dependencies.

### 3.1 Requirements

Dynamic inputs must:

- be **fast** (Slack option loading has tight latency expectations)
- be **cacheable** with short TTL
- be **policy-aware** (only allow access via Tool Proxies / connector APIs)
- never leak secrets

### 3.2 Recommended platform contract (API)

Expose discovery endpoints per connector that are usable by any surface:

- `GET /v1/connectors/ga4/properties`
- `GET /v1/connectors/ga4/properties/:propertyId/metadata` (metrics/dimensions)
- `POST /v1/connectors/ga4/validate-selection`

Authorization is surface-specific, but all resolve to `(tenant_id, actor_id)` and use the per-user grant model described in `docs/connectors-and-grants.md`.

### 3.2.1 Picker Registry (tiered openness)

Dynamic inputs should be backed by the **Picker Registry**: a versioned catalog of platform-defined pickers (Tier 1), tenant-defined declarative compositions (Tier 2), and community contributions via reviewed inclusion (Tier 3).

See `docs/picker-registry.md` for:

- Picker contracts (definition + response shape)
- SLO classes (Slack vs web)
- Governance model (no arbitrary runtime code)

### 3.3 Manifest representation (direction)

Today, manifests support static `enum` inputs. For long-term scalability, we should extend manifest inputs (non-breaking) to declare option sources and dependencies.

Proposed direction (illustrative, not yet implemented in schema):

```json
{
  "name": "property_id",
  "type": "enum",
  "label": "GA4 Property",
  "options": {
    "source": "connector",
    "connector": "ga4",
    "endpoint": "/v1/connectors/ga4/properties",
    "valuePath": "propertyId",
    "labelPath": "displayName"
  }
}
```

```json
{
  "name": "metrics",
  "type": "enum",
  "multi": true,
  "dependsOn": ["property_id"],
  "options": {
    "source": "connector",
    "connector": "ga4",
    "endpoint": "/v1/connectors/ga4/properties/{property_id}/metadata?type=metrics"
  }
}
```

If we do this, the Console/Hosted UI can render a wizard directly from manifest, and Slack can map these inputs to `external_select` and `multi_external_select`.

---

## 4) OAuth2 inside an interactive helper (GA4 example)

GA4 requires the end user to connect their own Google account.

### 4.1 Surface behavior

**Console**

- If no grant → show “Connect GA4” → OAuth → resume wizard

**Hosted**

- If no grant → show “Connect GA4” → OAuth → set hosted session → resume wizard

**Slack**

- If no grant → ephemeral message with “Connect GA4” button (browser OAuth)
- After success → open modal wizard (property → metrics/dimensions) → Submit

### 4.2 What the run receives

The run must receive **resolved, stable IDs**, not display names:

```json
{
  "propertyId": "properties/123456",
  "metrics": ["sessions", "totalUsers"],
  "dimensions": ["date", "sourceMedium"],
  "dateRange": { "start": "2025-12-01", "end": "2025-12-07" }
}
```

The helper can then:

1. fetch the report via the GA4 Tool Proxy
2. analyze the returned data
3. emit outputs (summary + insights + optional CSV artifact)

---

## 5) Multi‑Step Outputs (without “interactive runs”)

Some helpers want iterative refinement (“show me more about insight #2”).

We standardize this as:

- a run output that contains **suggested next actions** (typed)
- UI renders these as buttons/links that start a **new run** with pre-filled inputs

This keeps each run auditable and billable.

### Evolution: Sub-Agent Delegation

With the Agent Protocol (Layer 2), multi-step outputs can go beyond "suggested next actions" buttons. A running agent can:

1. **Automatically delegate** to a sub-agent (if delegation policy allows)
2. **Ask the user** which next action to take (via interaction streams)
3. **Present results and stop** (original behavior, still valid)

The choice between these is determined by the manifest's `agent.delegation` policy and `interactions[]` declarations. Helpers that don't declare either continue to work exactly as before.

---

## 6) Error Semantics (cross-surface)

Standardize these typed errors across all surfaces:

- `connector_grant_required` — user must connect OAuth2
- `connector_scope_insufficient` — re-consent required
- `invalid_selection` — chosen metrics/dimensions not valid for property

Surface mapping:

- Console/Hosted: render CTA + inline guidance
- Slack: ephemeral message + connect button + retry action

---

## 7) Implementation Checklist

- [ ] Add connector grant model + secret storage (`docs/connectors-and-grants.md`)
- [ ] Add discovery endpoints with caching and rate limits
- [ ] Add Slack modal templates for dynamic inputs (external selects)
- [ ] Add hosted session auth + public hosted run endpoint (token-bound, rate-limited)
- [ ] Add receipt redaction defaults for hosted end users (no provider identity leakage)
