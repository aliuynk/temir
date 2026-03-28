Status: Active
Owner: Platform / Architecture
Created: February 2026
Last Updated: March 2026

# Agent Interaction Protocol — Architecture Decision Record

## Context

Temir was designed as a multi-surface App Store for AI helpers with a strict interaction model: **typed inputs → execution → typed outputs + signed receipt**. This "atomic run" model delivers trust, clean billing, and operational simplicity.

However, the AI agent landscape has evolved rapidly. The market now demands:

1. **Mid-run interaction** — Agents that can ask clarifying questions, request confirmations, and present partial results for human steering.
2. **Agent-to-agent composition** — Agents that dynamically delegate work to other agents at runtime, creating execution trees with cascading trust.
3. **Memory and adaptation** — Agents that learn from prior runs, remember tenant-specific context, and improve over time.

Our core infrastructure (Temporal workflows, Redis event bus, SSE, run tokens, signed receipts, double-entry ledger) is well-suited to support these capabilities. The gap is in the **interaction contract** — the manifest schema, event protocol, and workflow patterns that govern how runs communicate with the outside world.

## Decision

We adopt a **three-layer evolution** of the Temir run model, designed to be backward-compatible with existing helpers while enabling progressively more dynamic behavior.

### Layer 1: Interaction Streams

Runs can declare **interaction points** in their manifest — moments where execution pauses and requests external input (from humans or agents). This replaces the "interactivity is pre-run only" constraint with a controlled, auditable mid-run interaction model.

**Key primitives:**
- `InteractionPointSchema` in manifest — declarative interaction contracts
- `INTERACTION_RESPONSE_SIGNAL` in Temporal — workflow signal for resuming paused runs
- Bidirectional event channel (WebSocket upgrade from SSE) — streaming interaction requests/responses
- `awaiting_interaction` run status — visible in UI, queryable, observable

**Trust preservation:** Every interaction is recorded as a run event with actor attribution, timestamps, and (for approval-level interactions) immutable audit records identical to the existing approvals model.

### Layer 2: Agent Protocol

Runs can dynamically invoke other helpers as sub-agents, creating execution trees with cascading budgets, scoped tokens, and chained receipts.

**Key primitives:**
- `AgentCapabilitiesSchema` in manifest — delegation policies, callable flags, protocol declarations
- `SubAgentRequest`/`SubAgentResult` — structured invocation protocol
- `AgentNegotiation` — multi-round negotiation before committing to a sub-run
- `ReceiptChain` — linked receipt tree for auditing execution cascades
- `run_group_id`, `parent_run_id`, `run_depth` — run linking fields

**Trust preservation:** Sub-agent runs produce independent receipts linked via `ReceiptChain`. Budget propagation enforces hard caps. Delegation is restricted to allow-lists declared in the manifest and enforced by tenant policy.

### Layer 3: Memory & Adaptation

Helpers can retain context across runs, learn from feedback, and auto-populate inputs based on historical patterns.

**Key primitives:**
- `MemoryConfigSchema` in manifest — namespaces, scopes, TTLs, feedback config
- `MemoryEntry` — structured memory storage with optional embeddings
- `RunFeedback` — post-run quality signals (ratings, corrections)
- `RunContext` — assembled memory + history injected at run start

**Trust preservation:** Memory is scoped (global/tenant/user/session), encrypted at rest, and governed by manifest declarations. Tenants can audit, export, and delete their memory data. Feedback is never shared across tenants without explicit consent.

## Backward Compatibility

Existing helpers with no `interactions`, `agent`, or `memory` fields in their manifest continue to work exactly as before. The new fields are all optional with safe defaults:

- `interactions: []` — no interaction points, run behaves as atomic
- `agent: undefined` — no agentic capabilities, pure function semantics
- `memory: undefined` — no memory, every run is stateless

The `awaiting_interaction` and `awaiting_sub_agent` run statuses are additive — existing status consumers that don't know about them will see them as non-terminal states (similar to `running`).

## Schema Locations

| Schema | Package | Path |
| --- | --- | --- |
| `InteractionPointSchema` | `@temir/schemas` | `packages/protocol/src/manifest/index.ts` |
| `AgentCapabilitiesSchema` | `@temir/schemas` | `packages/protocol/src/manifest/index.ts` |
| `MemoryConfigSchema` | `@temir/schemas` | `packages/protocol/src/manifest/index.ts` |
| `InteractionRequest/Response` | `@temir/schemas` | `packages/protocol/src/agent/index.ts` |
| `SubAgentRequest/Result` | `@temir/schemas` | `packages/protocol/src/agent/index.ts` |
| `ReceiptChain` | `@temir/schemas` | `packages/protocol/src/agent/index.ts` |
| `MemoryEntry`, `RunFeedback` | `@temir/schemas` | `packages/protocol/src/agent/index.ts` |
| Interaction/Agent events | `@temir/schemas` | `packages/protocol/src/api/index.ts` |
| Temporal signals | `@temir/temporal-contracts` | `packages/temporal-contracts/src/index.ts` |
| **Model Adapter schemas** | `@temir/schemas` | `packages/protocol/src/adapter/index.ts` |
| **Cost Event schemas** | `@temir/schemas` | `packages/protocol/src/cost/index.ts` |

## Relationship to Universal Model Adapter & Cost Events

The agent evolution layers (1–3) defined above govern **inter-agent** communication. Two additional protocol surfaces complement them for **agent-to-model** communication:

- **Universal Model Adapter (UMA)** — Normalizes how agents invoke external AI models (any protocol, any model type). Adapter invocations produce `ReceiptFragment`s linked to the parent receipt and emit `adapter_*` events that can trigger Layer 1 interaction points (e.g., `adapter_interaction_needed` → interaction request to user). See `docs/universal-model-adapter.md` and `packages/protocol/src/adapter/index.ts`.

- **Live Receipt Stream (Cost Events)** — Streams real-time cost transparency during agent execution. Cost events (`cost_tick`, `cost_warning`, etc.) are delivered via the same SSE channel as run status events and are recorded in receipts. See `docs/live-receipt-stream.md` and `packages/protocol/src/cost/index.ts`.

Together, the five protocol surfaces are:

| Surface | Governs | Schema Location |
| --- | --- | --- |
| Layer 1: Interaction | Agent ↔ Human/Agent mid-run I/O | `protocol/src/agent/` |
| Layer 2: Delegation | Agent ↔ Agent invocation | `protocol/src/agent/` |
| Layer 3: Memory | Agent persistence across runs | `protocol/src/agent/` |
| Model Adapter | Agent → External AI model | `protocol/src/adapter/` |
| Cost Events | Real-time cost streaming | `protocol/src/cost/` |

## Implementation Sequence

See `docs/engineering-implementation-plan-2026H1.md` for the phased delivery plan. Summary:

1. **Phase F (H1):** Interaction Streams — Temporal signals, bidirectional channel, manifest interactions
2. **Phase G (H1/H2):** Agent Protocol — sub-agent invocation, receipt chaining, delegation policies
3. **Phase H (H2):** Memory & Adaptation — memory storage, feedback loops, context injection

## Related Documents

- [Interaction Streams (Layer 1)](./interaction-streams.md)
- [Agent Protocol (Layer 2)](./agent-protocol.md)
- [Agent Memory (Layer 3)](./agent-memory.md)
- [Universal Model Adapter](./universal-model-adapter.md) — protocol-agnostic model invocation
- [Render Engine](./render-engine.md) — surface-adaptive output presentation
- [Live Receipt Stream](./live-receipt-stream.md) — real-time cost transparency
- [Temir AI Vision](./temir-ai-vision.md) — long-range "One to Rule Them All" vision
- [Product Principles](./product-principles.md) — updated to reflect agent evolution
- [Sub-Runs](./sub-runs.md) — evolved into Layer 2 agent protocol
- [Approvals](./approvals.md) — integrated with interaction streams
- [Interactive Wizards](./interactive-wizards.md) — extended with mid-run interactions

## Changelog

- March 2026: Added UMA and Cost Event protocol surface references. Updated related documents and schema locations table.
- February 2026: Initial ADR created. Schema additions across manifest, agent protocol, API types, and Temporal contracts.
