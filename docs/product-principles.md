Status: Active
Owner: Product / Platform

# Product Principles & Scope Guardrails

This document records a few explicit decisions about what Temir is **and is not**, so we don't drift as we add features.

## What we are optimising for

- **Trust**
  - Every run produces a signed, human-readable receipt.
  - Buyers can see what happened, which systems were touched, what it cost, and who got paid.
  - Hosts and Tool Proxies enforce policy via run tokens and audited connectors/domains.

- **Source flexibility without chaos**
  - First-class Level-1 sources (n8n workflows, OpenAI workflows/agents, External HTTP helpers, Hugging Face models, native/containerised helpers) all plug into the same run/receipt/ledger pipeline.
  - New source types must document builder UX, security posture, and receipt semantics before code ships.

- **Multi-surface distribution**
  - A helper is a product, not a single UI.
  - The same helper should be usable from Slack, hosted apps, embedded widgets, and direct API calls, with consistent receipts and billing.
  - New surfaces (e.g. a Console Runner) plug into the same run/receipt/ledger pipeline.
  - **No Apps layer**: Temir surfaces render helpers directly (inputs → run → outputs + receipt). If a team needs complex dashboards or custom UI, they build it externally and call the Temir API.
  - **Interactivity is pre-run, not mid-run**: OAuth consent, pickers, and confirmations happen in surface-native wizards (Console stepper, Slack modals, Hosted stepper). A run is created only when inputs are fully resolved. See `docs/interactive-wizards.md`.

- **Monetization**
  - Automatic per-run royalties for helpers and parts.
  - Support for resale/white-label, with clear price floors and splits.
  - A ledger that finance teams can trust (double-entry, idempotent, auditable).

- **Per-user connectors without secret sprawl**
  - Connectors (GA4, Notion, Xero, etc.) are first-class and satisfy helper permissions via **per-user OAuth2 Connector Grants** stored server-side (Vault/secret store).
  - Helpers never carry OAuth secrets; Tool Proxies resolve grants via Run Token + Actor identity and enforce policy. See `docs/connectors-and-grants.md`.
  - Dynamic connector pickers (properties, metrics, etc.) are governed through the **Picker Registry**: platform-owned by default, tenant-defined via declarative compositions, and community contributions via reviewed inclusion. See `docs/picker-registry.md`.

## Market pains we explicitly solve

- **Subscription sprawl and waste**
  - Many small SaaS tools are used only a few times per month but charged as fixed subscriptions.
  - Helpers are pay-per-run, so spend is naturally aligned with actual usage and easier for finance teams to justify.

- **AI usability for non-experts**
  - Most employees are not prompt engineers; free-form chat UIs lead to inconsistent, low-trust results.
  - Helpers package stable prompts, tools, and validation behind structured inputs and predictable outputs.

- **The “last mile” of integration**
  - Raw AI outputs still need to be pushed into Slack, CRMs, ERPs, and ticketing tools.
  - Helpers combine AI + connectors so common workflows (“read invoice → create bill → notify channel”) ship as one product, without custom glue code or DIY automations.

- **Safe adoption of third-party AI logic**
  - Organizations are wary of running unknown code and workflows directly in their own infrastructure.
  - Temir acts as a curated, sandboxed environment where external workflows and models run under strict policies, Tool Proxies, and signed receipts.

## What we deliberately do **not** build (for now)

- **We are not a general workflow editor**
  - Full-featured composition belongs in systems like n8n and OpenAI Agents.
  - Builders should compose complex flows there, then expose them as helpers on Temir.
  - Our value is wrapping those flows with manifests, trust (receipts), multi-surface distribution, and monetization—not re-implementing their editors.

- **Composition UI is strictly scoped**
  - The README mentions a "Simple Composition UI (optional): chain a few parts/helpers into a new helper (not a full workflow editor)".
  - We treat this as a **later, narrow feature**, focused on small, linear chains or simple fan-out, if real demand appears.
  - Anything that looks like a generic node-graph editor or arbitrary DAG builder is out of scope.

- **External HTTP helper ≠ unrestricted HTTP client**
  - Even though we allow builders to register arbitrary HTTPS endpoints as Level-1 sources, every domain must be declared, auth handled via Vault, and request/response schemas validated. This is not a “proxy anything” feature.

## How this affects day-to-day decisions

- When a use case requires complex branching/loops/multi-step logic:
  - Prefer: "Build this flow in n8n/OpenAI, then publish it as a helper here."
  - Only if that is clearly impossible or painful should we consider extending our own composition capabilities.

- When designing new UI:
  - Prioritise experiences that highlight our differentiators:
    - Marketplace and helper detail pages that make trust/permissions/pricing clear.
    - Builder Console for defining manifests, tests, pricing, and surfaces.
    - Surfaces (Slack/hosted/embed/API/Console Runner) that make helpers easy to install and run.

- When in doubt about scope:
  - Ask: "Does this deepen **trust**, **multi-surface distribution**, or **monetization** for helpers and parts?"
    - If yes, it is likely in-scope.
    - If it primarily competes with workflow builders on editing UX, it is likely out-of-scope.
