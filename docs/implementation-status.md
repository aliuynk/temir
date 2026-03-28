# Implementation Status

Status: Active  
Owner: Platform  
Last Updated: March 2026

This document tracks the implementation status of major platform features against the project specification (README.md) and roadmap, with concrete pointers into the codebase.
For the current high-level platform state and priorities, see `docs/roadmap.md` (Last Updated: February 2026).
For the Temir AI vision and long-range sequencing, see `docs/temir-ai-vision.md` and `docs/roadmap.md` §9.

---

## Executive Summary

| Phase        | Feature                    | Status      | Doc Reference                                      |
| ------------ | -------------------------- | ----------- | -------------------------------------------------- |
| **Week 1**   | Tenant Isolation & RBAC    | ✅ Complete | [tenant-isolation.md](#tenant-isolation)           |
| **Week 2**   | Slack Surface Integration  | ✅ Complete | [slack-integration.md](./slack-integration.md)     |
| **Week 3**   | SSE for Run Events         | ✅ Complete | [sse-run-events.md](./sse-run-events.md)           |
| **Week 4**   | File Upload Pipeline       | ✅ Complete | [file-uploads.md](./file-uploads.md)               |
| **Phase 2**  | Stripe Payment Integration | ✅ Complete | [payments.md](./payments.md)                       |
| **Phase 2**  | Tenant Onboarding System   | ✅ Complete | [tenant-onboarding.md](./tenant-onboarding.md)     |
| **Phase 2**  | Web UI Design System       | ✅ Complete | [design-system.md](./design-system.md)             |
| **Phase 2B** | Billing & Pricing UI       | ✅ Complete | [billing-and-credits.md](./billing-and-credits.md) |

---

## 1. Tenant Isolation & Multi-Tenancy

**Status:** ✅ Complete  
**Spec Reference:** README §11 (Technical Architecture), §2 (Core Concepts)

### What Was Built

| Component               | Location                                                 | Description                                               |
| ----------------------- | -------------------------------------------------------- | --------------------------------------------------------- |
| `user_tenants` table    | `db/migrations/V11__user_tenants.sql`                    | Many-to-many user↔tenant with roles                      |
| `UserTenantsTable`      | `apps/api/src/database/control-db.types.ts`              | Kysely type definitions                                   |
| `UserTenantsRepository` | `apps/api/src/modules/tenant/user-tenants.repository.ts` | Data access layer                                         |
| `TenantService`         | `apps/api/src/modules/tenant/tenant.service.ts`          | Business logic with permission checks                     |
| `TenantGuard`           | `apps/api/src/modules/tenant/tenant.guard.ts`            | NestJS guard for route protection                         |
| `TenantDecorators`      | `apps/api/src/modules/tenant/tenant.decorators.ts`       | `@TenantContext`, `@TenantParam`, `@RequiresTenantAction` |
| `TenantController`      | `apps/api/src/modules/tenant/tenant.controller.ts`       | Member management endpoints                               |
| `TenantDevController`   | `apps/api/src/modules/tenant/tenant-dev.controller.ts`   | Dev-friendly join/leave endpoints                         |

### Role Hierarchy

```
owner > admin > member > viewer
```

| Role     | Permissions                                                               |
| -------- | ------------------------------------------------------------------------- |
| `owner`  | All actions including `delete_tenant`, `manage_billing`                   |
| `admin`  | `read`, `run`, `manage_installs`, `manage_members`, `manage_integrations` |
| `member` | `read`, `run`                                                             |
| `viewer` | `read` only                                                               |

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

## 1b. Tenant Onboarding System

**Status:** ✅ Complete  
**Spec Reference:** README §2 (Core Concepts), Roadmap §1

### What Was Built

| Component                  | Location                                                | Description               |
| -------------------------- | ------------------------------------------------------- | ------------------------- |
| `tenant_invitations` table | `db/migrations/V16__tenant_invitations.sql`             | Invitation tracking       |
| `TenantsRepository`        | `apps/api/src/modules/tenant/tenants.repository.ts`     | Tenant CRUD               |
| `InvitationsRepository`    | `apps/api/src/modules/tenant/invitations.repository.ts` | Invitation management     |
| `OnboardingService`        | `apps/api/src/modules/tenant/onboarding.service.ts`     | Onboarding business logic |
| `OnboardingController`     | `apps/api/src/modules/tenant/onboarding.controller.ts`  | REST API                  |
| `UserEmail` decorator      | `apps/api/src/modules/auth/user-email.decorator.ts`     | Extract email from JWT    |
| Tenant API Client          | `packages/api-client/src/tenant.ts`                     | Frontend API client       |
| Onboarding Page            | `apps/web/src/app/onboarding/page.tsx`                  | Onboarding UI             |
| OnboardingFlow             | `apps/web/src/features/onboarding/components/`          | Create/join tenant UI     |
| TenantSwitcher             | Same directory                                          | Workspace dropdown        |
| Team Settings              | `apps/web/src/app/console/settings/team/page.tsx`       | Member management         |
| useTenantInit hook         | `apps/web/src/features/onboarding/hooks/`               | Tenant initialization     |

### API Endpoints

```
GET    /v1/onboarding/status                           # Onboarding status
POST   /v1/onboarding/tenants                          # Create tenant
GET    /v1/onboarding/tenants                          # List user's tenants
GET    /v1/onboarding/tenants/:tenantId                # Tenant details
POST   /v1/onboarding/tenants/:tenantId/invites        # Invite member
GET    /v1/onboarding/tenants/:tenantId/invites        # List invitations
DELETE /v1/onboarding/tenants/:tenantId/invites/:id    # Revoke invitation
POST   /v1/onboarding/invites/accept                   # Accept invitation
```

### User Flows

1. **New User**: Signs up → Redirected to `/onboarding` → Creates workspace → Owner
2. **Invited User**: Receives invite → Signs up → Accepts invite → Member
3. **Existing User**: Opens console → Tenant auto-selected from store

### Alignment with Spec

✅ **README §2**: "Tenants: Organizations that purchase and install helpers"  
✅ **Roadmap §1**: "Implement identity and RBAC for tenants"  
✅ **Multi-tenant**: Users can belong to multiple tenants with different roles

---

## 1c. Install System

**Status:** ✅ Complete  
**Spec Reference:** README §2 (Core Concepts), §5 (Surfaces)

### What Was Built

| Component              | Location                                                 | Description                     |
| ---------------------- | -------------------------------------------------------- | ------------------------------- |
| `InstallsController`   | `apps/api/src/modules/install/installs.controller.ts`    | CRUD API for installs           |
| `TenantInstallService` | `apps/api/src/modules/install/tenant-install.service.ts` | Auto-install on tenant creation |
| Install API Client     | `packages/api-client/src/tenant.ts`                      | Frontend API functions          |
| `useInstalls` hook     | `apps/web/src/features/console/hooks/use-installs.ts`    | Install state management        |

### API Endpoints

```
GET    /v1/installs?tenantId=xxx                    # List installs
GET    /v1/installs/:installId?tenantId=xxx         # Get install
POST   /v1/installs                                 # Create install
DELETE /v1/installs/:installId?tenantId=xxx         # Delete install
```

### Key Features

1. **Auto-Install**: When a tenant is created, all catalog helpers are automatically installed for the console surface
2. **Tenant Isolation**: Installs are scoped to tenants; RunsController verifies `install.tenant_id === ctx.tenantId`
3. **No Hardcoding**: Removed `DEFAULT_INSTALLS` mapping; installs are fetched from API
4. **Demo-Tenant Removal**: Removed all fallbacks to `demo-tenant`

### Alignment with Spec

✅ **README §5**: "Installs bridge catalog helpers to tenant workspaces"  
✅ **Multi-surface**: Installs support console, slack, hosted, embed, api surfaces  
✅ **RBAC**: `manage_installs` permission required for create/delete

---

## 2. Slack Surface Integration

**Status:** ✅ Complete  
**Spec Reference:** README §5.1 (Surfaces), §4.1 (Experience Narrative)

### What Was Built

| Component                       | Location                                                    | Description                    |
| ------------------------------- | ----------------------------------------------------------- | ------------------------------ |
| `slack_installations` table     | `db/migrations/V12__slack_installations.sql`                | Workspace installations        |
| `slack_helper_installs` table   | Same migration                                              | Helper→Slack workspace mapping |
| `slack_events` table            | Same migration                                              | Event audit log                |
| `SlackInstallationsRepository`  | `apps/api/src/modules/slack/repositories/`                  | Data access                    |
| `SlackHelperInstallsRepository` | Same directory                                              | Helper install management      |
| `SlackEventsRepository`         | Same directory                                              | Event logging                  |
| `SlackService`                  | `apps/api/src/modules/slack/slack.service.ts`               | Core Slack business logic      |
| `SlackOAuthController`          | `apps/api/src/modules/slack/slack-oauth.controller.ts`      | OAuth install flow             |
| `SlackEventsController`         | `apps/api/src/modules/slack/slack-events.controller.ts`     | Events, commands, interactions |
| `SlackManagementController`     | `apps/api/src/modules/slack/slack-management.controller.ts` | Helper configuration           |
| `SlackSignatureGuard`           | `apps/api/src/modules/slack/slack-signature.guard.ts`       | HMAC-SHA256 verification       |
| Kong routes                     | `apps/gateway/kong.yaml`                                    | API gateway routing            |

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

| Event Type         | Endpoint                      | Handler                                 |
| ------------------ | ----------------------------- | --------------------------------------- |
| URL Verification   | `POST /v1/slack/events`       | Echo challenge                          |
| Slash Commands     | `POST /v1/slack/commands`     | `/temir` wizard + legacy direct trigger |
| App Mentions       | `POST /v1/slack/events`       | Trigger runs (default helper)           |
| Direct Messages    | `POST /v1/slack/events`       | Trigger runs (default helper)           |
| Modal Submissions  | `POST /v1/slack/interactions` | Wizard submit → validate → create run   |
| Select Suggestions | `POST /v1/slack/interactions` | `external_select` option loading        |
| Button Clicks      | `POST /v1/slack/interactions` | Handle actions                          |

### Alignment with Spec

✅ **README §5.1**: "Slack: OAuth install; commands/actions; result messages include View Receipt"  
✅ **README §4.1**: "In Slack: run `/temir` → pick helper → fill inputs → bot posts result + Console links"  
✅ **Roadmap §2**: "Complete Slack integration as the first external surface"

---

## 3. SSE for Run Events

**Status:** ✅ Complete (with Redis Scaling Support)  
**Spec Reference:** Roadmap §2 (Run Orchestration & Surfaces)

### What Was Built

| Component              | Location                                                         | Description                               |
| ---------------------- | ---------------------------------------------------------------- | ----------------------------------------- |
| `IRunEventBus`         | `apps/api/src/modules/runs/event-bus/run-event-bus.interface.ts` | Abstract event bus interface              |
| `InMemoryRunEventBus`  | `apps/api/src/modules/runs/event-bus/in-memory-event-bus.ts`     | Local EventEmitter impl (single instance) |
| `RedisRunEventBus`     | `apps/api/src/modules/runs/event-bus/redis-event-bus.ts`         | Redis pub/sub impl (horizontal scaling)   |
| `EventBusModule`       | `apps/api/src/modules/runs/event-bus/event-bus.module.ts`        | Auto-configuring module                   |
| `RunEventsEmitter`     | `apps/api/src/modules/runs/run-events.emitter.ts`                | Facade over event bus                     |
| `RunsSseController`    | `apps/api/src/modules/runs/runs-sse.controller.ts`               | SSE streaming endpoints                   |
| `useRunSse` hook       | `apps/web/src/features/run-engine/use-run-sse.ts`                | React hook for single run                 |
| `useTenantRunSse` hook | Same file                                                        | React hook for tenant-wide events         |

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
        IRunEventBus (Memory or Redis)
              │
              ▼
        SSE Subscribers (any API instance)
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

| Event       | Description                |
| ----------- | -------------------------- |
| `status`    | Run status changed         |
| `complete`  | Run reached terminal state |
| `connected` | Tenant stream connected    |

### Horizontal Scaling (Redis Pub/Sub)

The event bus now supports Redis pub/sub for horizontal scaling across multiple API instances:

```bash
# Auto mode (default): Uses Redis if REDIS_URL is set
EVENT_BUS_MODE=auto

# Force Redis
REDIS_URL=redis://localhost:6379
EVENT_BUS_MODE=redis

# Force in-memory (for local dev)
EVENT_BUS_MODE=memory
```

**Redis Channel Structure:**

- `ac:run:{runId}` - Per-run events
- `ac:tenant:{tenantId}` - Tenant-wide events

**Fallback Behavior:** If Redis connection fails, the bus gracefully falls back to local-only delivery and logs warnings.

### Alignment with Spec

✅ **Roadmap §2**: "Add streaming updates for runs (SSE/WebSocket) to complement the current polling model"  
✅ **Scalability**: Redis pub/sub enables SSE across multiple API pods

---

## 4. File Upload Pipeline

**Status:** ✅ Complete  
**Spec Reference:** README §18 (Security & Compliance), Roadmap §3

### What Was Built

| Component                   | Location                                                      | Description          |
| --------------------------- | ------------------------------------------------------------- | -------------------- |
| `uploads` table             | `db/migrations/V13__uploads.sql`                              | File upload tracking |
| `run_outputs` table         | Same migration                                                | Run output files     |
| `UploadsTable`              | `apps/api/src/database/control-db.types.ts`                   | Kysely types         |
| `StorageService`            | `apps/api/src/modules/uploads/storage.service.ts`             | S3 presigned URLs    |
| `UploadsRepository`         | `apps/api/src/modules/uploads/repositories/`                  | Data access          |
| `UploadsService`            | `apps/api/src/modules/uploads/uploads.service.ts`             | Business logic       |
| `UploadsController`         | `apps/api/src/modules/uploads/uploads.controller.ts`          | Public API           |
| `UploadsInternalController` | `apps/api/src/modules/uploads/uploads-internal.controller.ts` | Host API             |
| `useFileUpload` hook        | `apps/web/src/features/uploads/use-file-upload.ts`            | Single file upload   |
| `useMultiFileUpload` hook   | Same file                                                     | Parallel uploads     |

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
s3://temir-uploads/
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

## 5. Payment Integration (Stripe)

**Status:** ✅ Complete  
**Spec Reference:** README §17 (Monetization), Roadmap §3 (Payments)

### What Was Built

| Component                         | Location                                                            | Description                     |
| --------------------------------- | ------------------------------------------------------------------- | ------------------------------- |
| `stripe_customers` table          | `db/migrations/V15__stripe_payments.sql`                            | Tenant↔Stripe customer mapping |
| `stripe_connected_accounts` table | Same migration                                                      | Builder Connect accounts        |
| `payment_intents` table           | Same migration                                                      | Per-run payments                |
| `subscriptions` table             | Same migration                                                      | Credit bucket subscriptions     |
| `stripe_transfers` table          | Same migration                                                      | Builder payouts                 |
| `stripe_webhook_events` table     | Same migration                                                      | Idempotent webhook processing   |
| `publisher_balances` table        | Same migration                                                      | Cached balance for builders     |
| `StripeProvider`                  | `apps/api/src/modules/payments/providers/stripe.provider.ts`        | Low-level Stripe SDK wrapper    |
| `PaymentsService`                 | `apps/api/src/modules/payments/payments.service.ts`                 | Business logic orchestration    |
| `PaymentsRepository`              | `apps/api/src/modules/payments/repositories/payments.repository.ts` | Data access layer               |
| `StripeWebhookHandler`            | `apps/api/src/modules/payments/stripe-webhook.handler.ts`           | Webhook processing              |
| `PaymentsController`              | `apps/api/src/modules/payments/payments.controller.ts`              | REST API                        |
| DTOs                              | `apps/api/src/modules/payments/dto/payments.dto.ts`                 | Request/response validation     |
| Types                             | `apps/api/src/modules/payments/types/payment.types.ts`              | Comprehensive type definitions  |

### Payment Flows

**Per-Run Payment:**

```
1. POST /payments/checkout/run → Stripe Checkout Session
2. User pays on Stripe-hosted page
3. Webhook: payment_intent.succeeded
   → Record in ledger
   → If builder has Connect account: transfer calculated
4. Run proceeds
```

**Subscription (Credit Bucket):**

```
1. POST /payments/checkout/subscription → Checkout for subscription
2. Webhook: customer.subscription.created → Record subscription
3. Webhook: invoice.paid → Replenish credits
4. Runs deduct from credits_remaining
```

**Connect Onboarding (Builders):**

```
1. POST /payments/connect/accounts → Create Express account
2. POST /payments/connect/accounts/me/onboarding-link → Get Stripe-hosted onboarding URL
3. Builder completes onboarding on Stripe
4. Webhook: account.updated → Update onboarding_complete
5. Transfers enabled when chargesEnabled && payoutsEnabled
```

### API Endpoints

```
# Checkout
POST /payments/checkout/run           # Create run checkout
POST /payments/checkout/subscription  # Create subscription checkout

# Payment Intents (Custom Flow)
POST /payments/intents                # Create payment intent
GET  /payments/intents/:id            # Get payment intent

# Subscriptions
GET  /payments/subscriptions/active   # Get active subscription
POST /payments/subscriptions/:id/cancel

# Connect (Builders)
POST /payments/connect/accounts                   # Create connected account
GET  /payments/connect/accounts/me                # Get own account
POST /payments/connect/accounts/me/onboarding-link
GET  /payments/connect/accounts/me/dashboard-link
GET  /payments/connect/accounts/me/balance

# Webhooks
POST /payments/webhooks/stripe         # Main webhook
POST /payments/webhooks/stripe/connect # Connect webhook

# Refunds
POST /payments/refunds

# Config
GET  /payments/config                  # Get publishable key
```

### Webhook Events Handled

| Event                                   | Handler                       |
| --------------------------------------- | ----------------------------- |
| `payment_intent.succeeded`              | Record payment, update ledger |
| `payment_intent.payment_failed`         | Mark payment failed           |
| `checkout.session.completed`            | Log completion                |
| `customer.subscription.created/updated` | Sync subscription             |
| `customer.subscription.deleted`         | Mark canceled                 |
| `invoice.paid`                          | Replenish credits             |
| `invoice.payment_failed`                | Log failure                   |
| `account.updated`                       | Sync Connect account status   |
| `transfer.created`                      | Record transfer               |
| `charge.refunded`                       | Update payment status         |

### Ledger Integration

```
# Payment Received
Debit:  asset:cash:stripe          $10.00
Credit: balance:tenant:abc         $10.00

# Refund
Credit: asset:cash:stripe          $10.00
Debit:  [original entries reversed]
```

### Configuration

```bash
STRIPE_SECRET_KEY=sk_xxx
STRIPE_PUBLISHABLE_KEY=pk_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
STRIPE_CONNECT_WEBHOOK_SECRET=whsec_xxx
STRIPE_APPLICATION_FEE_PERCENT=20
STRIPE_ENABLE_CONNECT=true
STRIPE_ENABLE_SUBSCRIPTIONS=true
```

### Alignment with Spec

✅ **README §17**: "Pricing models: per‑run; subscription (credit buckets)"  
✅ **README §17**: "Royalty splits... Stripe Connect payouts"  
✅ **Roadmap §3**: "Integrate a payments provider... checkout, webhooks, reconciliation"

---

## 6. Phase 2B: Billing & Pricing UI

**Status:** ✅ Complete  
**Spec Reference:** README §9 (Pricing & Billing), Roadmap §3

### What Was Built

| Component             | Location                                                             | Description                    |
| --------------------- | -------------------------------------------------------------------- | ------------------------------ |
| `CreditsController`   | `apps/api/src/modules/payments/credits.controller.ts`                | Credits checkout and balance   |
| `BuilderController`   | `apps/api/src/modules/payments/builder.controller.ts`                | Builder earnings and Connect   |
| Credits API Client    | `packages/api-client/src/credits.ts`                                 | Frontend API client            |
| Builder API Client    | `packages/api-client/src/builder.ts`                                 | Builder API client             |
| TanStack Query Setup  | `apps/web/src/lib/query-client.ts`                                   | React Query configuration      |
| Credits Hooks         | `apps/web/src/features/console/hooks/use-credits.ts`                 | Balance, packages, checkout    |
| Builder Hooks         | `apps/web/src/features/console/hooks/use-builder.ts`                 | Earnings, Connect, transfers   |
| Billing Hooks         | `apps/web/src/features/console/hooks/use-billing.ts`                 | Usage history and summary      |
| Install Hooks         | `apps/web/src/features/console/hooks/use-installs.ts`                | Install pricing management     |
| `CreditsTopUpDialog`  | `apps/web/src/features/billing/components/credits-topup-dialog.tsx`  | Package selection and checkout |
| `BalanceWidget`       | `apps/web/src/features/billing/components/balance-widget.tsx`        | Sidebar balance display        |
| `EarningsDashboard`   | `apps/web/src/features/builder/components/earnings-dashboard.tsx`    | Builder earnings overview      |
| `ConnectOnboarding`   | `apps/web/src/features/builder/components/connect-onboarding.tsx`    | Stripe Connect wizard          |
| `PricingConfigDialog` | `apps/web/src/features/console/components/pricing-config-dialog.tsx` | Install pricing editor         |
| Billing Page          | `apps/web/src/app/console/settings/billing/page.tsx`                 | Full billing management        |
| Earnings Page         | `apps/web/src/app/console/settings/earnings/page.tsx`                | Builder earnings page          |
| Installs Page         | `apps/web/src/app/console/settings/installs/page.tsx`                | Install management             |
| Runs List Page        | `apps/web/src/app/console/runs/page.tsx`                             | Paginated runs table           |
| Run Detail Page       | `apps/web/src/app/console/runs/[runId]/page.tsx`                     | Run detail with SSE            |
| Receipts Page         | `apps/web/src/app/console/receipts/page.tsx`                         | Receipt listing                |
| Receipt Detail        | `apps/web/src/app/console/receipts/[receiptId]/page.tsx`             | Receipt viewer                 |

### API Endpoints Added

**Credits:**

```
GET    /v1/credits/balance?tenantId=xxx
GET    /v1/credits/packages
POST   /v1/credits/checkout
```

**Builder:**

```
GET    /v1/builder/account/status
POST   /v1/builder/account/create
POST   /v1/builder/account/onboarding-link
GET    /v1/builder/account/dashboard-link
GET    /v1/builder/earnings
GET    /v1/builder/dashboard
GET    /v1/builder/transfers
```

**Installs:**

```
PATCH  /v1/installs/:id/pricing?tenantId=xxx
POST   /v1/installs/:id/trial/reset?tenantId=xxx
```

**Runs:**

```
GET    /v1/runs?tenantId=xxx&limit=20&offset=0
```

**Stats:**

```
GET    /v1/stats/dashboard?tenantId=xxx
GET    /v1/stats/tenant?tenantId=xxx
```

**Billing:**

```
GET    /v1/billing/balance?tenantId=xxx
GET    /v1/billing/usage/history?tenantId=xxx
GET    /v1/billing/usage/summary?tenantId=xxx
```

### Webhook Handler Updates

The `StripeWebhookHandler` was enhanced to properly handle credits top-up:

```typescript
// When payment_intent.succeeded with type=credits_topup:
if (paymentType === 'credits_topup') {
  // Credit tenant balance with total (base + bonus)
  await this.ledger.recordPosting([
    { account_id: 'asset:cash:stripe', direction: 'debit', minor: baseAmount },
    { account_id: `balance:tenant:${tenantId}`, direction: 'credit', minor: totalCredits },
  ]);

  // Record promotional credits separately if bonus > 0
  if (bonusMinor > 0) {
    await this.ledger.recordPosting([
      { account_id: 'expense:promotions', direction: 'debit', minor: bonusMinor },
      { account_id: 'liability:promotional_credits', direction: 'credit', minor: bonusMinor },
    ]);
  }
}
```

### Console Navigation Updates

Added new sidebar items:

- **Earnings** (`/console/settings/earnings`) - Builder payouts
- **Installs** (`/console/settings/installs`) - Install pricing

### Data Fetching Migration

Migrated from raw `useEffect` + `useState` to TanStack Query:

- Consistent caching and stale-while-revalidate
- Background refetching
- Query key invalidation
- 30s default polling for balances

### Alignment with Spec

✅ **README §9**: "Per-run billing, credit buckets, resale margins"  
✅ **README §12**: "Builder earnings and Stripe Connect"  
✅ **Roadmap §3**: "Production-grade billing UI"

---

## Database Schema Summary

### app_control Schema

| Table                   | Migration | Purpose                  |
| ----------------------- | --------- | ------------------------ |
| `tenants`               | V1        | Tenant organizations     |
| `helpers`               | V2        | Helper definitions       |
| `helper_versions`       | V2        | Versioned manifests      |
| `installs`              | V3        | Helper installations     |
| `runs`                  | V4        | Run execution records    |
| `run_events`            | V4        | Run status history       |
| `receipts`              | V5        | Signed receipts          |
| `refunds`               | V6        | Refund requests          |
| `hosted_apps`           | V9        | White-label apps         |
| `user_tenants`          | V11       | User↔tenant membership  |
| `slack_installations`   | V12       | Slack workspace installs |
| `slack_helper_installs` | V12       | Helper→Slack mapping     |
| `slack_events`          | V12       | Slack event audit log    |
| `uploads`               | V13       | File uploads             |
| `run_outputs`           | V13       | Run output files         |

### app_ledger Schema

| Table                               | Migration | Purpose                                         |
| ----------------------------------- | --------- | ----------------------------------------------- |
| `ledger_accounts`                   | V7        | Account definitions                             |
| `ledger_entries`                    | V7        | Double-entry transactions                       |
| `installs.install_pricing`          | V14       | Per-install pricing config (mode, trial limits) |
| `installs.trial_runs_used`          | V14       | Trial runs consumed                             |
| `installs.trial_credits_used_minor` | V14       | Trial credits consumed                          |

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

- **L1 Webhook Dispatch (Temporal Worker)**: Direct HTTP dispatch to manifest webhook URLs + receipt registration via internal API.
- **Host Controller (Platform L2/L3)**: Creates per-run Kubernetes Jobs, injects run context, extracts outputs from logs, cleans up resources.
- **Host Agent (BYOH / optional)**: Enforces Run Token surface/currency/budget and blocks outbound webhook domains not in `allow_domains` when used.
- **Slack Proxy**: Verifies Run Tokens via JWKS, requires Slack connector permission, enforces Slack-domain allowlist, strips internal headers before forwarding.
- **HTTP Proxy (new)**: A generic external HTTP Tool Proxy that verifies Run Tokens, enforces `allow_domains`, requires HTTPS (unless explicitly allowed), strips internal headers, caps body size, and times out requests.
- **Dependency**: `apps/proxies/slack-proxy` and `apps/proxies/http-proxy` depend on `jose` for JWT/JWKS verification.

## Pricing Modes (New)

- Install-level pricing configuration (`install_pricing` jsonb) supports modes: `free`, `trial`, `paid`.
- Policy computes `charged_price_minor` per run based on mode, trial limits, builder resale floor, and platform floor (currently USD-only).
- Trials track usage via `trial_runs_used` and `trial_credits_used_minor`; trial-eligible runs are charged 0, otherwise price is enforced above floors.
- Control plane snapshots both the requested price and enforced pricing decision into `runs.policy_snapshot` for audit.
- See `docs/pricing-and-policy.md` for the full pricing and policy specification (list price vs charged price, surfaces, and hosted app behaviour).

---

## Configuration Requirements

### Environment Variables

```bash
# ─────────────────────────────────────────────────────────────────────────
# Core Services
# ─────────────────────────────────────────────────────────────────────────

# Database
CONTROL_DB_URL=postgres://user:pass@host:5432/temir_control
LEDGER_DB_URL=postgres://user:pass@host:5433/temir_ledger

# Redis (SSE horizontal scaling)
REDIS_URL=redis://localhost:6379       # Optional: enables Redis event bus
EVENT_BUS_MODE=auto                     # auto | redis | memory

# ─────────────────────────────────────────────────────────────────────────
# Slack Integration
# ─────────────────────────────────────────────────────────────────────────
SLACK_ENABLED=true                     # set to false to disable
SLACK_CLIENT_ID=xxx
SLACK_CLIENT_SECRET=xxx
SLACK_SIGNING_SECRET=xxx
SLACK_REDIRECT_URI=https://api.temir.ai/v1/slack/oauth/callback

# ─────────────────────────────────────────────────────────────────────────
# S3 Storage
# ─────────────────────────────────────────────────────────────────────────
S3_BUCKET=temir-uploads
S3_REGION=us-east-1
S3_ENDPOINT=                           # For S3-compatible services
S3_FORCE_PATH_STYLE=false
S3_ACCESS_KEY_ID=xxx
S3_SECRET_ACCESS_KEY=xxx

# ─────────────────────────────────────────────────────────────────────────
# Internal Auth / Run Tokens
# ─────────────────────────────────────────────────────────────────────────
INTERNAL_API_TOKEN=dev-internal-token  # Override in all environments!
RUN_TOKEN_JWKS_URL=http://api:4000/v1/internal/keys/jwks

# ─────────────────────────────────────────────────────────────────────────
# Temporal Worker
# ─────────────────────────────────────────────────────────────────────────
TEMPORAL_ADDRESS=localhost:7233
RUNS_API_BASE_URL=http://localhost:4000
HOST_CONTROLLER_POLL_INTERVAL_MS=2000

# Optional (BYOH / legacy host-agent dispatch path)
HOST_AGENT_URL=http://localhost:4200
HOST_AGENT_TIMEOUT_MS=45000

# ─────────────────────────────────────────────────────────────────────────
# Host Agent
# ─────────────────────────────────────────────────────────────────────────
HOST_AGENT_ID=host-local
N8N_HMAC_SECRET=dev-n8n-hmac-secret

# ─────────────────────────────────────────────────────────────────────────
# HTTP Proxy
# ─────────────────────────────────────────────────────────────────────────
ALLOW_INSECURE_HTTP=false              # true only in trusted dev networks
MAX_BODY_BYTES=1000000
DEFAULT_TIMEOUT_MS=10000

# ─────────────────────────────────────────────────────────────────────────
# Policy
# ─────────────────────────────────────────────────────────────────────────
POLICY_PLATFORM_MIN_USD=0.10           # Minimum price on hosted surface
POLICY_ALLOW_ZERO_PLATFORM_HOSTED=false
```

### CI/CD Secrets (GitHub Actions)

```bash
# Required for CI
TURBO_TOKEN=xxx                        # Turbo remote cache
TURBO_TEAM=xxx

# Required for Deploy
CONTAINER_REGISTRY=ghcr.io/temir
CONTAINER_REGISTRY_TOKEN=xxx
CLERK_SECRET_KEY=xxx
SLACK_WEBHOOK_URL=xxx                  # Deploy notifications

# Per-environment secrets (staging/production)
CONTROL_DB_URL=xxx
LEDGER_DB_URL=xxx
DB_USER=xxx
DB_PASSWORD=xxx
```

---

## Test Coverage

| Feature           | Unit Tests                                      | Integration Tests |
| ----------------- | ----------------------------------------------- | ----------------- |
| Tenant Isolation  | ✅ tenant.guard.spec.ts, tenant.service.spec.ts | ⏳ Planned        |
| Policy Service    | ✅ policy.service.spec.ts (29 tests)            | —                 |
| Ledger Builder    | ✅ run-ledger.builder.spec.ts (25 tests)        | —                 |
| Runs Service      | ✅ runs.service.spec.ts (lifecycle tests)       | ⏳ E2E planned    |
| Slack Integration | ⏳ Planned                                      | ⏳ Planned        |
| SSE Events        | ✅ Covered via RunsService tests                | ⏳ Planned        |
| File Uploads      | ⏳ Planned                                      | ⏳ Planned        |

### Test Details

**PolicyService Tests** (`apps/api/src/modules/policy/policy.service.spec.ts`):

- Price floor enforcement (platform minimum, resale floors)
- Paid/Free/Trial mode transitions
- Surface-specific restrictions
- Trial limits (runs, credits, time)
- Edge cases (null inputs, rounding)

**Ledger Builder Tests** (`apps/api/src/modules/runs/run-ledger.builder.spec.ts`):

- Double-entry balance invariant (debits = credits)
- Platform take calculation
- Helper owner accrual
- Dependency royalty splits with normalization
- Idempotency key uniqueness
- Rounding error correction

**RunsService Tests** (`apps/api/src/modules/runs/runs.service.spec.ts`):

- Run creation with validation
- Price floor enforcement
- Token minting and Temporal dispatch
- Status transitions (pending → running → succeeded/failed)
- Ledger recording on success only
- SSE event emission

---

## 6. CI/CD Pipeline

**Status:** ✅ Complete  
**Files:** `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`

### CI Pipeline (ci.yml)

| Job                | Description                  |
| ------------------ | ---------------------------- |
| `lint`             | ESLint + Prettier check      |
| `typecheck`        | TypeScript compilation       |
| `test-api`         | Jest unit tests for API      |
| `test-web`         | Vitest unit tests for Web    |
| `test-packages`    | Tests for shared packages    |
| `test-host-agent`  | Go tests for Host Agent      |
| `validate-schema`  | Flyway migration validation  |
| `validate-openapi` | Spectral OpenAPI linting     |
| `build`            | Build all apps and packages  |
| `docker`           | Build and push Docker images |

**Features:**

- Parallel job execution
- Turbo remote caching
- Docker layer caching
- Codecov integration
- Artifact uploads

### Deploy Pipeline (deploy.yml)

| Stage          | Description                       |
| -------------- | --------------------------------- |
| `migrate`      | Run Flyway migrations             |
| `build-images` | Build multi-service Docker images |
| `deploy`       | Helm deployment to K8s            |
| `verify`       | Health check + Slack notification |

**Environments:**

- `staging` (manual workflow dispatch)
- `production` (manual workflow dispatch)

---

## 7. Infrastructure & Deployment

**Status:** ✅ Complete  
**Location:** `infra/`, `docs/deployment/single-node.md`, `docs/deployment/hetzner-k3s-two-node.md`

### Deployment Strategy

Temir is designed for **Hetzner Cloud** or **Hetzner Dedicated Servers**:

| Option     | Use Case            | Stack                         |
| ---------- | ------------------- | ----------------------------- |
| Local Dev  | Engineering         | Docker Compose (local only)   |
| Production | MVP + scale-up path | K3s (Kubernetes) + Helm chart |

### Directory Structure

```
infra/
├── helm/                            # Helm chart (source of truth)
│   ├── Chart.yaml
│   ├── values.yaml
│   ├── values-staging.yaml
│   ├── values-production.yaml
│   └── templates/
└── k8s/
    └── runners/                     # Legacy/reference manifests (Helm is source of truth)
        ├── namespace.yaml
        ├── network-policy.yaml
        ├── priority-classes.yaml
        └── rbac.yaml
```

Note: the `docker-compose.prod.yml` and `Caddyfile.example` production path is **not used** in the current deployment model.
Use the Helm/K3s deployment flow in `infra/` with either `docs/deployment/single-node.md` (MVP start) or
`docs/deployment/hetzner-k3s-two-node.md` (runner separation).

### K3s Cluster (MVP Production)

| Component   | Spec (current recommendation) | Count |
| ----------- | ----------------------------- | ----- |
| System node | CPX32                         | 1     |
| Runner node | CPX32                         | 1     |

Managed dependencies (outside the cluster):

- Supabase Pro (Postgres)
- Temporal Cloud
- Upstash Redis

---

## 8. Temporal Workflow Hardening

**Status:** ✅ Complete  
**Files:** `apps/temporal-worker/src/workflows/run.ts`, `apps/temporal-worker/src/activities/run.ts`

### Workflow Improvements

| Feature              | Description                                 |
| -------------------- | ------------------------------------------- |
| Retry Policies       | Separate policies for short/long activities |
| Cancellation         | `cancelRunSignal` for graceful stop         |
| Backoff              | Exponential with jitter (5s → 30s)          |
| Error Classification | Non-retryable: BadRequest, NotFound, etc.   |
| Visibility           | `ApplicationFailure` for Temporal UI        |

### Activity Heartbeats

| Feature      | Description                             |
| ------------ | --------------------------------------- |
| Interval     | Every 10 seconds during dispatch        |
| Payload      | Progress tracking (stage, elapsed time) |
| Cancellation | Detected via heartbeat failure          |
| Timeout      | 30s heartbeat timeout                   |

---

## 9. Web UI Design System & Infrastructure

**Status:** ✅ Complete (Phase 1)  
**Spec Reference:** Roadmap §4 (Web UI), README §5 (Surfaces)

### What Was Built

#### Design System (`packages/ui`)

| Component Category | Count | Examples                                                                                                                                |
| ------------------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Primitives (Radix) | 14    | Dialog, DropdownMenu, Popover, Tooltip, Select, Checkbox, Switch, RadioGroup, Accordion, Collapsible, ScrollArea, Sheet, Tabs, Progress |
| Form Components    | 8     | Button, Input, Textarea, Label, Form, FormField, FormItem, FormMessage                                                                  |
| Data Display       | 8     | Badge, Card, Table, DataTable, Avatar, StatusBadge, Separator, EmptyState                                                               |
| Feedback           | 5     | Alert, Skeleton, Spinner, Toaster (Sonner), Progress                                                                                    |
| Navigation         | 3     | Breadcrumb, Sidebar, Command (⌘K)                                                                                                       |
| Layout             | 5     | Page, PageHeader, PageTitle, PageShell, PageActions                                                                                     |

**Total: 36 production-ready components**

#### State Management (`apps/web/src/stores`)

| Store          | File            | Purpose                                   |
| -------------- | --------------- | ----------------------------------------- |
| `useAuthStore` | `auth-store.ts` | Tenant context, persisted to localStorage |
| `useUiStore`   | `ui-store.ts`   | Sidebar state, command menu               |
| `useRunStore`  | `run-store.ts`  | Active runs, SSE events                   |

#### Application Infrastructure

| Component              | Location                                    | Purpose                         |
| ---------------------- | ------------------------------------------- | ------------------------------- |
| `Providers`            | `src/components/providers.tsx`              | Centralized provider hierarchy  |
| `ErrorBoundary`        | `src/components/error-boundary.tsx`         | Global error catching           |
| `FeatureErrorBoundary` | Same file                                   | Feature-isolated error handling |
| `ConsoleLayout`        | `src/components/console/console-layout.tsx` | Console shell with sidebar      |

#### Console Pages

| Page        | Route                   | Features                                      |
| ----------- | ----------------------- | --------------------------------------------- |
| Dashboard   | `/console`              | Stats cards, recent runs, quick actions       |
| Runs List   | `/console/runs`         | DataTable with sorting, filtering, pagination |
| Run Details | `/console/runs/[runId]` | Status, I/O viewers, event timeline           |

### Design Tokens

```css
/* Primary Brand (Deep Violet) */
--primary: 262 83% 58%;

/* Semantic Colors */
--success: 142 76% 36%;
--warning: 38 92% 50%;
--destructive: 0 84% 60%;

/* Glass Effects */
--glass-bg: 0 0% 100% / 0.7;
--glass-border: 0 0% 100% / 0.1;

/* Brand Gradient */
--brand-gradient-start: 263 70% 50%;
--brand-gradient-end: 280 65% 45%;
```

### Provider Stack

```
ErrorBoundary
  └── ClerkProvider
        └── ThemeProvider
              └── QueryClientProvider
                    └── CommandMenuProvider
                          └── {children}
                          └── Toaster
```

### Documentation

| Document                   | Content                                                     |
| -------------------------- | ----------------------------------------------------------- |
| `docs/design-system.md`    | Complete component API, usage examples, theming             |
| `docs/web-architecture.md` | State management, providers, error handling, console layout |

### Alignment with Spec

✅ **Roadmap §4**: "Production-grade web UI with design system"  
✅ **README §5.1**: "Console: Dense, functional, dashboard-style"  
✅ **README §11**: "Feature-based architecture, shared UI components"

---

## 10. Native/Containerized Execution (L2/L3)

**Status:** ✅ Core Complete  
**Spec Reference:** README §7 (Integrations), §15 (Key Services)

### What Was Built

| Component               | Location                                                          | Description                                                                        |
| ----------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Extended Schema         | `packages/schemas/src/index.ts`                                   | `HostProfile`, `ContainerConfig`, `WebhookConfig`, `HostJobSpec`, `DispatchTarget` |
| Temporal Contracts      | `packages/temporal-contracts/src/index.ts`                        | Extended with `executionLevel`, `dispatchTarget`, `platformCostMinor`              |
| Hosting Credits Service | `apps/api/src/modules/ledger/hosting-credits.service.ts`          | Balance, validation, charging                                                      |
| Host Controller Service | `apps/api/src/modules/host-controller/`                           | K8s job orchestration, cost computation                                            |
| Dispatch Router         | `apps/api/src/modules/host-controller/dispatch-router.service.ts` | Multi-level routing                                                                |
| K8s Infrastructure      | `infra/k8s/runners/`                                              | Namespace, RBAC, NetworkPolicy, ResourceQuota                                      |
| K8s Runner Manifests    | `infra/k8s/runners/`                                              | Runner namespace, RBAC, NetworkPolicy                                              |
| Database Migration      | `db/migrations/V20__native_execution.sql`                         | Execution metadata, host registry, job tracking                                    |

### Execution Levels

| Level | Description                        | Host          | Status           |
| ----- | ---------------------------------- | ------------- | ---------------- |
| L1    | External webhook (n8n, OpenAI)     | External      | ✅ Complete      |
| L2    | Native container on K8s            | Platform      | ✅ Core Complete |
| L3    | Trusted container with attestation | Platform/BYOH | 🚧 Schema only   |

### Resource Profiles

| Profile            | CPU   | Memory | Timeout | Cost/sec |
| ------------------ | ----- | ------ | ------- | -------- |
| `container_small`  | 250m  | 256Mi  | 60s     | $0.001   |
| `container_medium` | 1000m | 1Gi    | 300s    | $0.005   |
| `container_large`  | 4000m | 8Gi    | 600s    | $0.020   |
| `job_medium`       | 2000m | 4Gi    | 1800s   | $0.010   |
| `job_large`        | 4000m | 16Gi   | 3600s   | $0.030   |
| `gpu_small`        | 2000m | 8Gi    | 600s    | $0.100   |

### Hosting Credits Flow

```
Builder Top-Up:
  Dr asset:cash:stripe         +$50.00
  Cr hosting:tenant:<builder>  +$50.00

Run Execution (L2):
  # Pricing (buyer pays)
  Dr balance:tenant:<buyer>    -$1.00
  Cr platform_revenue          +$0.10
  Cr publisher:<helper_owner>  +$0.90

  # Hosting (builder pays infra)
  Dr hosting:tenant:<builder>  -$0.15
  Cr platform_cost_recovery    +$0.15
```

### Configuration

```bash
# Hosting Credits
HOSTING_BALANCE_ENFORCEMENT_ENABLED=true
HOSTING_MIN_BALANCE_MINOR=100      # $1.00 minimum
HOSTING_DEFAULT_COST_MINOR=10      # $0.10 default estimate

# Host Controller
HOST_CONTROLLER_DRY_RUN=true       # Enable for testing without K8s
K8S_RUNNER_NAMESPACE=temir-runners
K8S_RUNNER_SERVICE_ACCOUNT=temir-runner
MAX_CONCURRENT_JOBS=100
JOB_CLEANUP_TTL_SECONDS=300
```

### Documentation

- [Native Execution Architecture](./native-execution.md) - Full architecture documentation
- [Pricing & Policy](./pricing-and-policy.md) - Hosting credits integration

---

## 11. Temir AI — Agent Evolution

**Status:** ✅ Core Complete  
**Spec Reference:** `docs/temir-ai.md`, `docs/agent-interaction-protocol.md`

### What Was Built

| Component | Location | Description |
| --- | --- | --- |
| Temir AI Agent | `agents/temir-ai/agent.py` | Flagship orchestrator agent (v0.2.0) with Director Mode |
| LLM Providers | `packages/sdk-python/temir/llm/` | Multi-model LLM abstraction (OpenAI, Anthropic, Gemini, Kimi, DeepSeek) |
| Agent Protocol schemas | `packages/protocol/src/agent/index.ts` | Interaction, delegation, memory Zod schemas |
| Manifest extensions | `packages/protocol/src/manifest/index.ts` | `interactions`, `agent`, `memory` manifest fields |

---

## 12. Universal Model Adapter (UMA) & Live Receipt Stream

**Status:** 🚧 In Progress (Phase 2 per roadmap §9)  
**Spec Reference:** `docs/universal-model-adapter.md`, `docs/live-receipt-stream.md`, `docs/temir-ai-vision.md`

### What Was Built

#### Protocol Schemas

| Component | Location | Description |
| --- | --- | --- |
| Adapter schemas (TS) | `packages/protocol/src/adapter/index.ts` | `AdapterType`, `ModelType`, `ModelCapabilities`, `AdapterOutput`, adapter events, `ModelAdapterConfig`, `ReceiptFragment` |
| Cost event schemas (TS) | `packages/protocol/src/cost/index.ts` | `CostEvent` union (started/tick/estimate/warning/completed), `CostLineItem`, `CostTrackerState`, `BuilderEarningEvent` |
| Python SDK types | `packages/sdk-python/temir/types.py` | Mirrored Python enums and dataclasses for UMA and cost events |

#### Python Adapters

| Component | Location | Description |
| --- | --- | --- |
| `BaseAdapter` | `packages/sdk-python/temir/adapters/base.py` | Abstract adapter with lifecycle events, cost tracking, receipt fragments, cancellation |
| `HttpAdapter` | `packages/sdk-python/temir/adapters/http_adapter.py` | REST API adapter with auth, retries, input/output mapping |
| `StreamingAdapter` | `packages/sdk-python/temir/adapters/streaming_adapter.py` | SSE/streaming adapter with chunk parsing (OpenAI/Anthropic/generic) |
| `AdapterRegistry` | `packages/sdk-python/temir/adapters/registry.py` | Registry for dynamically selecting adapters |

#### Temporal & API Integration

| Component | Location | Description |
| --- | --- | --- |
| `dispatchModelAdapter` activity | `apps/temporal-worker/src/activities/model-adapter.ts` | Temporal activity for model invocation via UMA |
| Workflow router update | `apps/temporal-worker/src/workflows/run.ts` | Routes to adapter dispatch when `adapterConfig` present |
| `CostTrackerService` | `apps/api/src/modules/runs/cost-tracker.service.ts` | In-memory per-run cost accumulation, budget warnings, event emission |
| Internal cost endpoint | `apps/api/src/modules/runs/runs.internal.controller.ts` | `POST /v1/internal/runs/:id/cost-events` |

#### Database

| Table | Migration | Description |
| --- | --- | --- |
| `helpers.model_type` | `V22__universal_model_adapter.sql` | Model type column on helpers |
| `helper_versions.adapter_config` | V22 | JSONB adapter configuration |
| `helper_versions.model_capabilities` | V22 | JSONB model capabilities |
| `runs.model_type`, `runs.adapter_type` | V22 | Model/adapter tracking per run |
| `cost_events` | V22 | Real-time cost event storage |
| `adapter_invocations` | V22 | Receipt fragment persistence |

#### Frontend — Director Mode UI

| Component | Location | Description |
| --- | --- | --- |
| `DirectorRunView` | `apps/web/src/features/director/components/director-run-view.tsx` | Flagship Director Mode dashboard |
| `OrchestrationTimeline` | `apps/web/src/features/director/components/orchestration-timeline.tsx` | Real-time model invocation timeline |
| `OutputGallery` | `apps/web/src/features/director/components/output-gallery.tsx` | Multi-model output curation |
| `ReceiptChainView` | `apps/web/src/features/director/components/receipt-chain-view.tsx` | Cost breakdown with builder attribution |
| `CostTicker` | `apps/web/src/features/cost-stream/components/cost-ticker.tsx` | Live cost accumulation display |
| `useCostStream` | `apps/web/src/features/cost-stream/use-cost-stream.ts` | React hook for SSE cost events |
| `OutputRenderer` | `apps/web/src/features/render-engine/components/output-renderer.tsx` | Content-type-adaptive output rendering |
| Renderers | `apps/web/src/features/render-engine/renderers/` | Text, markdown, image, media, JSON, composite renderers |
| Run detail integration | `apps/web/src/app/console/runs/[runId]/page.tsx` | Director Mode detection and routing |
| CSS animations | `apps/web/src/app/globals.css` | `glow-pulse`, `cost-increment`, `node-appear`, `progress-stream`, `.glass-panel` |

### Alignment with Spec

✅ **Roadmap §9 Phase 2**: UMA protocol schemas, Python adapters, Temporal activity, manifest extensions  
✅ **Roadmap §9 Phase 3**: Director Mode UI, live cost stream, orchestration timeline  
✅ **Roadmap §9 Phase 4**: Render Engine with content detection and surface-adaptive rendering  
🔄 **Remaining**: WebSocket adapter, end-to-end integration testing, database repository layer for cost_events

---

## Database Schema Summary (Updated)

### app_control Schema (additions)

| Table | Migration | Purpose |
| --- | --- | --- |
| `helpers.model_type` | V22 | AI model type categorization |
| `helper_versions.adapter_config` | V22 | JSONB adapter configuration |
| `helper_versions.model_capabilities` | V22 | JSONB model capability flags |
| `runs.model_type` | V22 | Model type tracking per run |
| `runs.adapter_type` | V22 | Adapter type tracking per run |
| `cost_events` | V22 | Real-time cost event storage |
| `adapter_invocations` | V22 | Adapter invocation receipt fragments |

---

## Frontend Feature Structure (Updated)

```
apps/web/src/features/
├── auth/              # Authentication components
├── billing/           # Credits top-up, balance widget
├── builder/           # Earnings dashboard, Connect onboarding
├── console/           # Console runner UI
├── cost-stream/       # Live cost ticker + SSE hook (NEW)
├── director/          # Director Mode dashboard (NEW)
├── hosted/            # Hosted app UI
├── manifest-form/     # Dynamic form generation
├── marketplace/       # Marketplace browser
├── render-engine/     # Adaptive output rendering (NEW)
├── run-engine/        # Run lifecycle + SSE hooks
└── uploads/           # File upload hooks
```

---

## Next Steps (Prioritized)

1. **End-to-end adapter integration** — Connect `RunsService.createRun()` to extract `adapterConfig` from manifests
2. **Database repository layer** — Repository classes for `cost_events` and `adapter_invocations` tables
3. **K8s Integration** — Connect HostControllerService to actual K8s cluster
4. **WebSocket adapter** — Bidirectional adapter for interactive/real-time AI models
5. **Marketplace UI** — Search, filters, install flows
6. **Builder Console** — Helper creation UI + adapter configuration
7. **Quality Gates** — Acceptance tests, canary, ranking
8. **BYOH Protocol** — Third-party host registration
9. **L3 Attestation** — TPM/SGX support

---

## Changelog

| Date     | Change                                                                                                   |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Nov 2024 | Initial document covering Week 1-4 implementations                                                       |
| Nov 2024 | Added: Redis SSE scaling, Temporal hardening, CI/CD, K8s manifests, test coverage                        |
| Nov 2024 | Added: Stripe payment integration with Connect for builder payouts                                       |
| Nov 2025 | Added Web UI Design System section                                                                       |
| Nov 2025 | Added Tenant Onboarding & Install Management section                                                     |
| Nov 2025 | Added invite preview endpoint and refined invite UX                                                      |
| Nov 2025 | Added manifest `onboarding` schema for auto-install control                                              |
| Nov 2025 | Added production auto-install policy                                                                     |
| Nov 2025 | Added Marketplace "Add to Workspace" flow                                                                |
| Nov 2025 | Added: Web UI Design System (36 components), Zustand stores, providers, error boundaries, console layout |
| Dec 2025 | Added: Native/Containerized Execution (L2/L3) - schemas, hosting credits, host controller, K8s infra     |
| Mar 2026 | Added: Temir AI agent evolution (§11), UMA & Live Receipt Stream (§12), Director Mode UI, updated schema summary |
