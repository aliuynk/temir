# Implementation Status

Status: Active  
Owner: Platform  
Last Updated: November 2024

This document tracks the implementation status of all major platform features against the project specification (README.md) and roadmap. It serves as the single source of truth for what's built, what's in progress, and what remains.

---

## Executive Summary

| Phase | Feature | Status | Doc Reference |
|-------|---------|--------|---------------|
| **Week 1** | Tenant Isolation & RBAC | ✅ Complete | [tenant-isolation.md](#tenant-isolation) |
| **Week 2** | Slack Surface Integration | ✅ Complete | [slack-integration.md](./slack-integration.md) |
| **Week 3** | SSE for Run Events | ✅ Complete | [sse-run-events.md](./sse-run-events.md) |
| **Week 4** | File Upload Pipeline | ✅ Complete | [file-uploads.md](./file-uploads.md) |
| Deferred | Payment Integration | 🔄 Deferred | Stripe vs LemonSqueezy TBD |

---

## 1. Tenant Isolation & Multi-Tenancy

**Status:** ✅ Complete  
**Spec Reference:** README §11 (Technical Architecture), §2 (Core Concepts)

### What Was Built

| Component | Location | Description |
|-----------|----------|-------------|
| `user_tenants` table | `db/migrations/V11__user_tenants.sql` | Many-to-many user↔tenant with roles |
| `UserTenantsTable` | `apps/api/src/database/control-db.types.ts` | Kysely type definitions |
| `UserTenantsRepository` | `apps/api/src/modules/tenant/user-tenants.repository.ts` | Data access layer |
| `TenantService` | `apps/api/src/modules/tenant/tenant.service.ts` | Business logic with permission checks |
| `TenantGuard` | `apps/api/src/modules/tenant/tenant.guard.ts` | NestJS guard for route protection |
| `TenantDecorators` | `apps/api/src/modules/tenant/tenant.decorators.ts` | `@TenantContext`, `@TenantParam`, `@RequiresTenantAction` |
| `TenantController` | `apps/api/src/modules/tenant/tenant.controller.ts` | Member management endpoints |
| `TenantDevController` | `apps/api/src/modules/tenant/tenant-dev.controller.ts` | Dev-friendly join/leave endpoints |

### Role Hierarchy

```
owner > admin > member > viewer
```

| Role | Permissions |
|------|-------------|
| `owner` | All actions including `delete_tenant`, `manage_billing` |
| `admin` | `read`, `run`, `manage_installs`, `manage_members`, `manage_integrations` |
| `member` | `read`, `run` |
| `viewer` | `read` only |

### API Endpoints

```
POST   /v1/tenants/:tenantId/members          # Add member
GET    /v1/tenants/:tenantId/members          # List members
PATCH  /v1/tenants/:tenantId/members/:userId  # Update role
DELETE /v1/tenants/:tenantId/members/:userId  # Remove member
```

### Alignment with Spec

✅ **README §11**: "RBAC for tenants, builders, and host operators"  
✅ **README §12**: "Clear architecture, DI, decorators" (NestJS)  
✅ **Roadmap §1**: "Implement identity and RBAC for tenants"

---

## 2. Slack Surface Integration

**Status:** ✅ Complete  
**Spec Reference:** README §5.1 (Surfaces), §4.1 (Experience Narrative)

### What Was Built

| Component | Location | Description |
|-----------|----------|-------------|
| `slack_installations` table | `db/migrations/V12__slack_installations.sql` | Workspace installations |
| `slack_helper_installs` table | Same migration | Helper→Slack workspace mapping |
| `slack_events` table | Same migration | Event audit log |
| `SlackInstallationsRepository` | `apps/api/src/modules/slack/repositories/` | Data access |
| `SlackHelperInstallsRepository` | Same directory | Helper install management |
| `SlackEventsRepository` | Same directory | Event logging |
| `SlackService` | `apps/api/src/modules/slack/slack.service.ts` | Core Slack business logic |
| `SlackOAuthController` | `apps/api/src/modules/slack/slack-oauth.controller.ts` | OAuth install flow |
| `SlackEventsController` | `apps/api/src/modules/slack/slack-events.controller.ts` | Events, commands, interactions |
| `SlackManagementController` | `apps/api/src/modules/slack/slack-management.controller.ts` | Helper configuration |
| `SlackSignatureGuard` | `apps/api/src/modules/slack/slack-signature.guard.ts` | HMAC-SHA256 verification |
| Kong routes | `apps/gateway/kong.yaml` | API gateway routing |

### OAuth Flow

```
1. GET /v1/slack/oauth/install?tenantId=xxx
   → Redirects to Slack OAuth with state encoding
   
2. Slack redirects to /v1/slack/oauth/callback?code=xxx&state=xxx
   → Exchanges code for access token
   → Stores installation in DB
   → Redirects to success page
```

### Event Handling

| Event Type | Endpoint | Handler |
|------------|----------|---------|
| URL Verification | `POST /v1/slack/events` | Echo challenge |
| Slash Commands | `POST /v1/slack/commands` | Trigger runs |
| App Mentions | `POST /v1/slack/events` | Trigger runs |
| Direct Messages | `POST /v1/slack/events` | Trigger runs |
| Button Clicks | `POST /v1/slack/interactions` | Handle actions |

### Alignment with Spec

✅ **README §5.1**: "Slack: OAuth install; commands/actions; result messages include View Receipt"  
✅ **README §4.1**: "In Slack: upload a file or type a command → bot posts result + View Receipt"  
✅ **Roadmap §2**: "Complete Slack integration as the first external surface"

---

## 3. SSE for Run Events

**Status:** ✅ Complete  
**Spec Reference:** Roadmap §2 (Run Orchestration & Surfaces)

### What Was Built

| Component | Location | Description |
|-----------|----------|-------------|
| `RunEventsEmitter` | `apps/api/src/modules/runs/run-events.emitter.ts` | EventEmitter-based pub/sub |
| `RunsSseController` | `apps/api/src/modules/runs/runs-sse.controller.ts` | SSE streaming endpoints |
| `useRunSse` hook | `apps/web/src/features/run-engine/use-run-sse.ts` | React hook for single run |
| `useTenantRunSse` hook | Same file | React hook for tenant-wide events |

### Event Flow

```
Temporal Worker
    │
    ▼
POST /internal/runs/:id/transition
    │
    ▼
RunsService.transitionStatus()
    │
    ├──► Database update
    │
    └──► RunEventsEmitter.emit()
              │
              ▼
        SSE Subscribers
              │
              ▼
        GET /runs/:id/events (client)
```

### SSE Endpoints

```
GET /v1/runs/:runId/events?tenantId=xxx   # Per-run stream
GET /v1/runs/events?tenantId=xxx          # Tenant-wide stream
```

### Event Types

| Event | Description |
|-------|-------------|
| `status` | Run status changed |
| `complete` | Run reached terminal state |
| `connected` | Tenant stream connected |

### Scalability Path

Current: In-memory EventEmitter (single instance)  
Future: Redis pub/sub for horizontal scaling

### Alignment with Spec

✅ **Roadmap §2**: "Add streaming updates for runs (SSE/WebSocket) to complement the current polling model"

---

## 4. File Upload Pipeline

**Status:** ✅ Complete  
**Spec Reference:** README §18 (Security & Compliance), Roadmap §3

### What Was Built

| Component | Location | Description |
|-----------|----------|-------------|
| `uploads` table | `db/migrations/V13__uploads.sql` | File upload tracking |
| `run_outputs` table | Same migration | Run output files |
| `UploadsTable` | `apps/api/src/database/control-db.types.ts` | Kysely types |
| `StorageService` | `apps/api/src/modules/uploads/storage.service.ts` | S3 presigned URLs |
| `UploadsRepository` | `apps/api/src/modules/uploads/repositories/` | Data access |
| `UploadsService` | `apps/api/src/modules/uploads/uploads.service.ts` | Business logic |
| `UploadsController` | `apps/api/src/modules/uploads/uploads.controller.ts` | Public API |
| `UploadsInternalController` | `apps/api/src/modules/uploads/uploads-internal.controller.ts` | Host API |
| `useFileUpload` hook | `apps/web/src/features/uploads/use-file-upload.ts` | Single file upload |
| `useMultiFileUpload` hook | Same file | Parallel uploads |

### Upload Flow

```
1. POST /v1/uploads/presign
   → Returns presigned PUT URL + uploadId
   
2. PUT <presignedUrl>
   → Client uploads directly to S3
   
3. POST /v1/uploads/:id/confirm
   → Verifies file exists
   → Computes SHA-256 hash
   → Marks as ready
   
4. POST /v1/runs
   inputs: { "file": "upload:upl_xxx" }
   → API resolves file reference
```

### Storage Structure

```
s3://ac-uploads/
├── uploads/{tenantId}/{uploadId}/{filename}
└── outputs/{tenantId}/{runId}/{outputName}/{filename}
```

### Security Features

- Presigned URLs expire in 5 minutes
- SHA-256 hashes for integrity
- Tenant-scoped storage keys
- MIME type validation
- Size limits (512 MB max)

### Alignment with Spec

✅ **README §12**: "Blobs: S3‑compatible — Receipts JSON/PDF, uploads"  
✅ **README §18**: "Redaction: sensitive fields omitted from receipts; hashes stored for integrity"  
✅ **Roadmap**: "file upload orchestration with presigned URLs/redaction"

---

## 5. Payment Integration

**Status:** 🔄 Deferred  
**Reason:** Stripe vs LemonSqueezy decision pending

### Planned Implementation

- Payment provider integration (Stripe/LemonSqueezy)
- Checkout flow for credits/subscriptions
- Webhook handling for payment events
- Reconciliation with ledger entries
- Builder payout scheduling

### Spec Reference

✅ **README §17**: "Pricing models: per‑run; subscription (credit buckets); hybrid"  
✅ **Roadmap §3**: "Integrate a payments provider for checkout, webhooks, and reconciliation"

---

## Database Schema Summary

### app_control Schema

| Table | Migration | Purpose |
|-------|-----------|---------|
| `tenants` | V1 | Tenant organizations |
| `helpers` | V2 | Helper definitions |
| `helper_versions` | V2 | Versioned manifests |
| `installs` | V3 | Helper installations |
| `runs` | V4 | Run execution records |
| `run_events` | V4 | Run status history |
| `receipts` | V5 | Signed receipts |
| `refunds` | V6 | Refund requests |
| `hosted_apps` | V9 | White-label apps |
| `user_tenants` | V11 | User↔tenant membership |
| `slack_installations` | V12 | Slack workspace installs |
| `slack_helper_installs` | V12 | Helper→Slack mapping |
| `slack_events` | V12 | Slack event audit log |
| `uploads` | V13 | File uploads |
| `run_outputs` | V13 | Run output files |

### app_ledger Schema

| Table | Migration | Purpose |
|-------|-----------|---------|
| `ledger_accounts` | V7 | Account definitions |
| `ledger_entries` | V7 | Double-entry transactions |
| `installs.install_pricing` | V14 | Per-install pricing config (mode, trial limits) |
| `installs.trial_runs_used` | V14 | Trial runs consumed |
| `installs.trial_credits_used_minor` | V14 | Trial credits consumed |

---

## API Module Structure

```
apps/api/src/modules/
├── auth/              # Clerk JWT authentication
├── catalog/           # Helper catalog & marketplace
├── health/            # Health checks
├── identity/          # User identity
├── install/           # Helper installations
├── ledger/            # Double-entry accounting
├── payments/          # Payment integration (deferred)
├── policy/            # Policy enforcement
├── receipt/           # Receipt generation
├── runs/              # Run orchestration + SSE
├── slack/             # Slack surface integration
├── tenant/            # Multi-tenancy & RBAC
└── uploads/           # File upload pipeline
```

---

## Frontend Feature Structure

```
apps/web/src/features/
├── auth/              # Authentication components
├── console/           # Console runner UI
├── hosted/            # Hosted app UI
├── manifest-form/     # Dynamic form generation
├── marketplace/       # Marketplace browser
├── run-engine/        # Run lifecycle + SSE hooks
└── uploads/           # File upload hooks
```

---

## Security & Proxies (Recent)

- **Host Agent**: Enforces Run Token surface/currency/budget and blocks outbound webhook domains not in `allow_domains`.
- **Slack Proxy**: Verifies Run Tokens via JWKS, requires Slack connector permission, enforces Slack-domain allowlist, strips internal headers before forwarding.
- **HTTP Proxy (new)**: A generic external HTTP Tool Proxy that verifies Run Tokens, enforces `allow_domains`, requires HTTPS (unless explicitly allowed), strips internal headers, caps body size, and times out requests.
- **Dependency**: `apps/proxies/slack-proxy` and `apps/proxies/http-proxy` depend on `jose` for JWT/JWKS verification.

## Pricing Modes (New)

- Install-level pricing configuration (`install_pricing` jsonb) supports modes: `free`, `trial`, `paid`.
- Policy computes `charged_price_minor` per run based on mode, trial limits, builder resale floor, and platform floor.
- Trials track usage via `trial_runs_used` and `trial_credits_used_minor`; trial-eligible runs are charged 0, otherwise price is enforced above floors.

---

## Configuration Requirements

### Environment Variables (New)

```bash
# Slack Integration
SLACK_ENABLED=true                     # set to false to disable; auto-disables if required vars are missing
SLACK_CLIENT_ID=xxx
SLACK_CLIENT_SECRET=xxx
SLACK_SIGNING_SECRET=xxx
SLACK_REDIRECT_URI=https://api.example.com/v1/slack/oauth/callback

# S3 Storage
S3_BUCKET=ac-uploads
S3_REGION=us-east-1
S3_ENDPOINT=                    # For S3-compatible services
S3_FORCE_PATH_STYLE=false
S3_ACCESS_KEY_ID=xxx
S3_SECRET_ACCESS_KEY=xxx

# Internal Auth / Run Tokens (API, host-agent, proxies)
INTERNAL_API_TOKEN=dev-internal-token          # override in all environments
RUN_TOKEN_JWKS_URL=http://api:4000/v1/internal/keys/jwks

# Host Agent
HOST_AGENT_ID=host-local
N8N_HMAC_SECRET=dev-n8n-hmac-secret

# HTTP Proxy (External HTTP tool proxy)
ALLOW_INSECURE_HTTP=false          # set true only in trusted dev networks
MAX_BODY_BYTES=1000000             # cap request/response bodies
DEFAULT_TIMEOUT_MS=10000           # per-request cap inside proxy
```

---

## Test Coverage

| Feature | Unit Tests | Integration Tests |
|---------|------------|-------------------|
| Tenant Isolation | ✅ tenant.guard.spec.ts | ⏳ Planned |
| Slack Integration | ⏳ Planned | ⏳ Planned |
| SSE Events | ⏳ Planned | ⏳ Planned |
| File Uploads | ⏳ Planned | ⏳ Planned |

---

## Next Steps (Prioritized)

1. **Payment Integration** — Once Stripe vs LemonSqueezy decided
2. **Hosted Apps & Embed** — Phase 2 per roadmap
3. **Tool Proxies** — Level-1 n8n/external HTTP
4. **Quality Gates** — Acceptance tests, canary, ranking
5. **Builder Console** — Helper creation UI

---

## Changelog

| Date | Change |
|------|--------|
| Nov 2024 | Initial document covering Week 1-4 implementations |
