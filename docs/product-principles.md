Status: Active
Owner: Product / Platform
Last Updated: March 2026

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
  - **Controlled mid-run interaction**: Helpers can declare interaction points — moments where execution pauses and requests external input (human confirmations, clarifications, steering). Interactions are bounded (timeouts, defaults), auditable (recorded in receipts), and declarative (defined in the manifest). Pre-run wizards remain the primary path for input resolution; mid-run interactions handle what cannot be determined in advance. See `docs/interaction-streams.md` and `docs/interactive-wizards.md`.

- **Agent evolution (trust-first)**
  - Temir's trust infrastructure (receipts, tokens, budgets, ledger) becomes **more valuable** as helpers become more autonomous, not less.
  - **Interaction Streams** (Layer 1): Bidirectional, mid-run communication with bounded timeouts and auditable responses.
  - **Agent Protocol** (Layer 2): Dynamic delegation between helpers with cascading budgets, scoped tokens, and chained receipts.
  - **Memory & Adaptation** (Layer 3): Scoped, auditable persistence across runs with feedback-driven learning.
  - **Universal Model Adapter (UMA)**: Protocol-agnostic abstraction for invoking any AI model (HTTP, streaming, WebSocket, gRPC, async job). Every adapter invocation produces a receipt fragment and cost events. See `docs/universal-model-adapter.md`.
  - **Director Mode**: Real-time multi-model orchestration where Temir AI manages live sessions with concurrent model invocations, progressive rendering, and user steering. Trust invariants (receipts, budgets, cost events) apply to every model invocation. See `docs/temir-ai-vision.md`.
  - **Render Engine**: Surface-adaptive presentation of any AI output type (text, image, video, audio, 3D, interactive, composite). Renderers are pluggable but presentation logic never bypasses receipt and cost tracking. See `docs/render-engine.md`.
  - **Live Receipt Stream**: Real-time cost transparency during orchestration — streaming cost ticks, budget warnings, and per-source breakdowns to the UI as models execute. Backed by the same double-entry ledger. See `docs/live-receipt-stream.md`.
  - Every new capability preserves the core invariants: signed receipts, balanced ledger postings, tenant isolation, and explicit permission grants.
  - See `docs/agent-interaction-protocol.md` for the architectural decision record.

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

- **The "last mile" of integration**
  - Raw AI outputs still need to be pushed into Slack, CRMs, ERPs, and ticketing tools.
  - Helpers combine AI + connectors so common workflows ("read invoice → create bill → notify channel") ship as one product, without custom glue code or DIY automations.

- **Safe adoption of third-party AI logic**
  - Organizations are wary of running unknown code and workflows directly in their own infrastructure.
  - Temir acts as a curated, sandboxed environment where external workflows and models run under strict policies, Tool Proxies, and signed receipts.

- **Agent autonomy without loss of control**
  - Autonomous AI agents need guardrails — budget limits, approval gates, scoped permissions, and auditable decision trails.
  - Temir provides the **trust and settlement layer** that makes agent autonomy safe: every action has a receipt, every delegation has a budget, every interaction is recorded.

## What we deliberately do **not** build (for now)

- **We are not a general workflow editor**
  - Full-featured composition belongs in systems like n8n and OpenAI Agents.
  - Builders should compose complex flows there, then expose them as helpers on Temir.
  - Our value is wrapping those flows with manifests, trust (receipts), multi-surface distribution, and monetization—not re-implementing their editors.
  - The Agent Protocol (Layer 2) enables runtime composition between helpers, but this is **delegation** (one agent invoking another), not visual workflow editing.

- **Composition is delegation, not a DAG editor**
  - Runtime agent-to-agent delegation replaces the earlier "Simple Composition UI" concept.
  - Agents compose dynamically through the Agent Protocol with allow-lists, budgets, and receipt chaining.
  - There is no generic node-graph editor or arbitrary DAG builder. Composition happens at runtime, governed by manifest declarations and tenant policy.

- **External HTTP helper ≠ unrestricted HTTP client**
  - Even though we allow builders to register arbitrary HTTPS endpoints as Level-1 sources, every domain must be declared, auth handled via Vault, and request/response schemas validated. This is not a "proxy anything" feature.

- **Memory is not a database**
  - Agent memory (Layer 3) is a context layer for AI agents, not a general-purpose data store.
  - It is scoped, bounded (TTLs, max entries), and designed for context injection — not application state management.
  - Tenants can audit, export, and delete their memory data at any time.

## How this affects day-to-day decisions

- When a use case requires complex branching/loops/multi-step logic:
  - Prefer: "Build this flow in n8n/OpenAI, then publish it as a helper here."
  - For simple delegation chains, use the Agent Protocol (Layer 2) — one agent invoking others.
  - Only if delegation is clearly insufficient should we consider extending our own composition capabilities.

- When designing agent interactions:
  - Interactions must be **declarative** (in the manifest), **bounded** (timeouts), and **auditable** (in receipts).
  - Ask: "Can this be resolved pre-run?" If yes, use wizards. If genuinely unknown until mid-run, use interaction streams.

- When designing new UI:
  - Prioritise experiences that highlight our differentiators:
    - Marketplace and helper detail pages that make trust/permissions/pricing clear.
    - Builder Console for defining manifests, tests, pricing, and surfaces.
    - Surfaces (Slack/hosted/embed/API/Console Runner) that make helpers easy to install and run.
    - **Interaction panels** that render mid-run requests clearly and with urgency.
    - **Execution tree views** that show agent delegation cascades with per-node receipts.
    - **Director Mode dashboard**: Orchestration timeline, output gallery, live cost ticker, and receipt chain — all in a single view for multi-model runs.
    - **Adaptive output rendering**: Use the Render Engine to display AI outputs in the most appropriate format for the content type and surface (e.g., images with zoom, streaming text, composites with grid layout).

- When in doubt about scope:
  - Ask: "Does this deepen **trust**, **multi-surface distribution**, **monetization**, or **agent autonomy** for helpers?"
    - If yes, it is likely in-scope.
    - If it primarily competes with workflow builders on editing UX, it is likely out-of-scope.
