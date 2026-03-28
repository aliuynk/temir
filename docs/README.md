## Temir Docs

This directory contains the core engineering and product documentation for the platform. Documents are either **Active** (kept up to date) or **Archived** (historical reference only).

### Quick Links

| Document                                                                | Description                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------- |
| [Implementation Status](./implementation-status.md)                     | **Start here** — What's built, in progress, and planned |
| [Agent Interaction Protocol](./agent-interaction-protocol.md)           | **ADR** — Three-layer evolution to dynamic agents       |
| [Roadmap](./roadmap.md)                                                 | High-level feature roadmap                              |
| [Engineering Plan 2026 H1](./engineering-implementation-plan-2026H1.md) | Phased engineering implementation plan                  |
| [Technical Deep-Dive](./technical-deep-dive.md)                         | **Architecture analysis** — Critical systems deep-dive  |
| [Builder Runtime Config](./builder-runtime-configuration.md)            | **Builder guide** — L1 webhook configuration            |
| [Deployment (Hetzner K3s)](./deployment/hetzner-k3s-two-node.md)        | First production deployment guide (two-node start)      |
| [README.md](../README.md)                                               | Full project specification                              |

---

### Active — Core

- **Implementation Status** (`implementation-status.md`) — Single source of truth for what's built
- **Roadmap** (`roadmap.md`) — High-level feature roadmap
- **Engineering Implementation Plan** (`engineering-implementation-plan-2026H1.md`) — Phased execution plan for the next 6 months
- **Product principles** (`product-principles.md`) — Scope guardrails and design principles
- **Data contracts** (`data-contracts.md`) — Zod schemas for manifest, receipt, run-token, ledger

### Active — Architecture

- **Temir AI** (`temir-ai.md`) — **Flagship agent**: Universal orchestrator with multi-model LLM support
- **Temir AI Vision** (`temir-ai-vision.md`) — **Strategic north star**: "One to Rule Them All" — universal AI director, Director Mode, Render Engine
- **Universal Model Adapter** (`universal-model-adapter.md`) — **Protocol spec**: How Temir talks to any AI model (HTTP, streaming, WebSocket, gRPC, async)
- **Render Engine** (`render-engine.md`) — **Output rendering**: Surface-adaptive presentation of any AI output type
- **Live Receipt Stream** (`live-receipt-stream.md`) — **Cost transparency**: Real-time cost streaming during AI orchestration
- **Open Protocol Spec** (`protocol-spec.md`) — **Open standard**: Receipt, Interaction, Delegation, Adapter, and Cost protocols (RFC-style)
- **Agent Interaction Protocol** (`agent-interaction-protocol.md`) — **ADR**: Three-layer evolution from static helpers to dynamic agents
- **Interaction Streams (Layer 1)** (`interaction-streams.md`) — Mid-run bidirectional communication with humans and agents
- **Agent Protocol (Layer 2)** (`agent-protocol.md`) — Dynamic delegation, sub-agent invocation, receipt chaining
- **Agent Memory (Layer 3)** (`agent-memory.md`) — Context retention, feedback loops, adaptive behavior
- **Technical Deep-Dive** (`technical-deep-dive.md`) — Critical systems analysis (Temporal, Ledger, Security, Proxies, Adapters, Observability)
- **Web UI architecture** (`web-architecture.md`) — Frontend structure and patterns
- **Data access strategy** (`data-access.md`) — Kysely patterns, repository layer
- **Observability** (`observability.md`) — Logging, tracing, metrics standards

### Active — Features

- **Builder Runtime Configuration** (`builder-runtime-configuration.md`) — L1 webhook configuration, execution levels
- **Slack Integration** (`slack-integration.md`) — OAuth, commands, events, bot responses
- **MCP Gateway** (`mcp-gateway.md`) — Future surface: expose installed helpers as MCP tools for external AI clients
- **Connectors & Grants** (`connectors-and-grants.md`) — Per-user OAuth2, connector grants, Tool Proxy resolution
- **OAuth2 Surface Flows** (`oauth2-surface-flows.md`) — Console/Slack/Hosted OAuth2 end-to-end flows
- **Interactive Wizards** (`interactive-wizards.md`) — Multi-step inputs/outputs without interactive runs
- **Picker Registry** (`picker-registry.md`) — Tiered openness for dynamic connector pickers (platform, private declarative, reviewed community)
- **Sub-Runs** (`sub-runs.md`) — Dynamic delegation (helper/app starts additional runs safely)
- **Approvals** (`approvals.md`) — Human-in-the-loop pattern (propose → approve → execute)
- **SSE Run Events** (`sse-run-events.md`) — Real-time status updates via Server-Sent Events
- **File Uploads** (`file-uploads.md`) — Presigned URLs, S3 storage, integrity hashes
- **Payments** (`payments.md`) — Stripe integration, checkout, webhooks, Connect
- **Billing & Credits** (`billing-and-credits.md`) — Credits top-up, builder earnings, install pricing
- **Tenant Onboarding** (`tenant-onboarding.md`) — Tenant creation, invitations, member management
- **Pricing & Policy** (`pricing-and-policy.md`) — Pricing models, trial configuration, policy resolution
- **Design System** (`design-system.md`) — UI components, theme, patterns

### Active — Development

- **Local development** (`local-development.md`) — Setup, Docker, running services
- **Environment Configuration** (`environment-configuration.md`) — Complete env var reference for all services
- **Deployment (Hetzner K3s)** (`deployment/hetzner-k3s-two-node.md`) — Two-node runner separation, K3s, CI/CD wiring
- **Testing guide** (`testing.md`) — Unit, integration, E2E testing patterns

---

### Archived

Historical MVP planning and gap analysis documents are kept under `docs/archive` and are not maintained:

- MVP gap analysis
- MVP vertical slice — Slack → n8n helper run
- Ops & DevEx readiness (MVP)
- Receipts & ledger foundations (MVP)

---

### Documentation Standards

1. **Status header** — Every doc starts with `Status: Active|Draft|Archived` and `Owner: <team>`
2. **Spec alignment** — Reference README sections where applicable
3. **Code references** — Link to actual file paths, not vague descriptions
4. **Changelog** — Major docs include a changelog at the bottom
