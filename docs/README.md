## Agent Commons Docs

This directory contains the core engineering and product documentation for the platform. Documents are either **Active** (kept up to date) or **Archived** (historical reference only).

### Quick Links

| Document                                            | Description                                             |
| --------------------------------------------------- | ------------------------------------------------------- |
| [Implementation Status](./implementation-status.md) | **Start here** — What's built, in progress, and planned |
| [Roadmap](./roadmap.md)                             | High-level feature roadmap                              |
| [README.md](../README.md)                           | Full project specification                              |

---

### Active — Core

- **Implementation Status** (`implementation-status.md`) — Single source of truth for what's built
- **Roadmap** (`roadmap.md`) — High-level feature roadmap
- **Product principles** (`product-principles.md`) — Scope guardrails and design principles
- **Data contracts** (`data-contracts.md`) — Zod schemas for manifest, receipt, run-token, ledger

### Active — Architecture

- **Web UI architecture** (`web-architecture.md`) — Frontend structure and patterns
- **Data access strategy** (`data-access.md`) — Kysely patterns, repository layer
- **Observability** (`observability.md`) — Logging, tracing, metrics standards

### Active — Features

- **Slack Integration** (`slack-integration.md`) — OAuth, commands, events, bot responses
- **SSE Run Events** (`sse-run-events.md`) — Real-time status updates via Server-Sent Events
- **File Uploads** (`file-uploads.md`) — Presigned URLs, S3 storage, integrity hashes
- **Payments** (`payments.md`) — Stripe integration, checkout, webhooks, Connect
- **Billing & Credits** (`billing-and-credits.md`) — Credits top-up, builder earnings, install pricing
- **Tenant Onboarding** (`tenant-onboarding.md`) — Tenant creation, invitations, member management
- **Pricing & Policy** (`pricing-and-policy.md`) — Pricing models, trial configuration, policy resolution
- **Design System** (`design-system.md`) — UI components, theme, patterns

### Active — Development

- **Local development** (`local-development.md`) — Setup, Docker, running services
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
