# Billing & Credits System

Status: Active  
Owner: Platform  
Last Updated: November 2024

This document covers the complete billing and credits system, including tenant credits, builder earnings, and install-level pricing configuration.

---

## Overview

Agent Commons uses a **prepaid credits model** with a **double-entry ledger** for full financial auditability:

| Account Type            | Account ID Pattern              | Description                 |
| ----------------------- | ------------------------------- | --------------------------- |
| **Tenant Balance**      | `balance:tenant:{tenantId}`     | Prepaid credits (liability) |
| **Builder Earnings**    | `publisher:{userId}`            | Pending payouts (liability) |
| **Platform Revenue**    | `revenue:platform_take`         | Platform's share of runs    |
| **Cash Asset**          | `asset:cash:stripe`             | Funds received via Stripe   |
| **Promotional Credits** | `liability:promotional_credits` | Bonus credits issued        |
| **Promo Expense**       | `expense:promotions`            | Cost of promotional credits |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                           Frontend (Next.js)                         │
├──────────────────┬───────────────────┬──────────────────────────────┤
│ Credits Top-Up   │ Balance Widget    │ Pricing Config Dialog        │
│ Dialog           │ (Sidebar)         │                              │
└────────┬─────────┴─────────┬─────────┴────────────────┬─────────────┘
         │                   │                          │
         ▼                   ▼                          ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      @ac/api-client                                  │
│  • getCreditsBalance()  • createCreditsCheckout()                   │
│  • updateInstallPricing() • getBuilderDashboardStats()              │
└────────────────────────────────────┬────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         Backend (NestJS)                             │
├──────────────────┬───────────────────┬──────────────────────────────┤
│ CreditsController│ BuilderController │ InstallsController           │
│ /v1/credits/*    │ /v1/builder/*     │ /v1/installs/:id/pricing     │
└────────┬─────────┴─────────┬─────────┴────────────────┬─────────────┘
         │                   │                          │
         ▼                   ▼                          ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    Double-Entry Ledger (PostgreSQL)                  │
│              app_ledger.ledger_entries                              │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Credits Top-Up Flow

### 1. User Interface

| Component            | Location                                                            | Description                            |
| -------------------- | ------------------------------------------------------------------- | -------------------------------------- |
| `CreditsTopUpDialog` | `apps/web/src/features/billing/components/credits-topup-dialog.tsx` | Package selection and checkout         |
| `BalanceWidget`      | `apps/web/src/features/billing/components/balance-widget.tsx`       | Sidebar balance display with quick add |
| Billing Page         | `apps/web/src/app/console/settings/billing/page.tsx`                | Full billing management                |

### 2. Credit Packages

Pre-defined packages with bonus credits:

| Package    | Amount | Bonus | Total Credits |
| ---------- | ------ | ----- | ------------- |
| Starter    | $10    | 0%    | $10.00        |
| Pro        | $50    | 10%   | $55.00        |
| Business   | $200   | 15%   | $230.00       |
| Enterprise | $1000  | 20%   | $1,200.00     |

Custom amounts supported ($1 minimum, $1M maximum).

### 3. API Endpoints

```bash
# Get current balance
GET /v1/credits/balance?tenantId=xxx

# Get available packages
GET /v1/credits/packages

# Create checkout session
POST /v1/credits/checkout
{
  "tenantId": "tenant_xxx",
  "amountMinor": 5000,
  "packageId": "pro",
  "successUrl": "https://app.example.com/billing?credits=success",
  "cancelUrl": "https://app.example.com/billing?credits=cancelled"
}

# Response
{
  "sessionId": "cs_xxx",
  "url": "https://checkout.stripe.com/...",
  "expiresAt": "2024-11-30T12:00:00Z"
}
```

### 4. Webhook Processing

When `payment_intent.succeeded` is received with `metadata.type === 'credits_topup'`:

```typescript
// Ledger entries created:
[
  // 1. Record cash received
  {
    account_id: 'asset:cash:stripe',
    direction: 'debit',
    minor: baseAmount,  // What Stripe charged
  },
  // 2. Credit tenant balance with TOTAL (base + bonus)
  {
    account_id: `balance:tenant:${tenantId}`,
    direction: 'credit',
    minor: totalCreditsMinor,  // Includes bonus
  },
]

// If bonus > 0, additional entries:
[
  {
    account_id: 'expense:promotions',
    direction: 'debit',
    minor: bonusMinor,
  },
  {
    account_id: 'liability:promotional_credits',
    direction: 'credit',
    minor: bonusMinor,
  },
]
```

### 5. Real-Time Balance Updates

| Method            | Implementation                                                |
| ----------------- | ------------------------------------------------------------- |
| Automatic Polling | `useCreditsBalance()` hook with 30s `refetchInterval`         |
| Success Redirect  | `invalidateBalance()` called when `?credits=success` detected |
| Manual Refresh    | Button in `BalanceWidget` to force refetch                    |

---

## Builder Earnings System

### 1. API Endpoints

```bash
# Get account status (Stripe Connect)
GET /v1/builder/account/status

# Create connected account
POST /v1/builder/account/create
{
  "email": "builder@example.com",
  "country": "US",
  "businessType": "individual"
}

# Get onboarding link
POST /v1/builder/account/onboarding-link
{
  "refreshUrl": "https://app.example.com/earnings",
  "returnUrl": "https://app.example.com/earnings?onboarding=complete"
}

# Get Stripe Express Dashboard link
GET /v1/builder/account/dashboard-link

# Get earnings summary
GET /v1/builder/earnings

# Get comprehensive dashboard stats
GET /v1/builder/dashboard

# Get transfer history
GET /v1/builder/transfers?limit=50&offset=0
```

### 2. Dashboard Response

```typescript
interface BuilderDashboardStats {
  earnings: {
    availableBalanceMinor: number;
    pendingBalanceMinor: number;
    lifetimeEarningsMinor: number;
    lifetimePayoutsMinor: number;
    currency: string;
    lastSyncedAt: string;
  };
  account: {
    hasAccount: boolean;
    onboardingComplete: boolean;
    chargesEnabled: boolean;
    payoutsEnabled: boolean;
    requirementsCurrentlyDue: string[];
  };
  recentTransfers: TransferSummary[];
  helperStats: HelperEarningsStats[];
  periodComparison: {
    currentPeriodEarningsMinor: number;
    previousPeriodEarningsMinor: number;
    changePercent: number;
  };
}
```

### 3. UI Components

| Component           | Location                                                          | Description                 |
| ------------------- | ----------------------------------------------------------------- | --------------------------- |
| `EarningsDashboard` | `apps/web/src/features/builder/components/earnings-dashboard.tsx` | Full earnings overview      |
| `ConnectOnboarding` | `apps/web/src/features/builder/components/connect-onboarding.tsx` | Stripe Connect setup wizard |
| Earnings Page       | `apps/web/src/app/console/settings/earnings/page.tsx`             | Main earnings page          |
| Transfer History    | `apps/web/src/app/console/settings/earnings/history/page.tsx`     | Payout history table        |

### 4. Onboarding States

| State                  | Description                        | Action                       |
| ---------------------- | ---------------------------------- | ---------------------------- |
| `not_started`          | No connected account               | Show "Get Started" button    |
| `incomplete`           | Account created, details missing   | Show "Continue Setup" button |
| `pending_verification` | Details submitted, awaiting Stripe | Show pending indicator       |
| `complete`             | Ready to receive payouts           | Show earnings dashboard      |

---

## Install-Level Pricing Configuration

Tenants can override pricing for installed helpers.

### 1. Pricing Modes

| Mode    | Description         | Use Case              |
| ------- | ------------------- | --------------------- |
| `free`  | No charge for runs  | Internal tools, demos |
| `trial` | Limited free usage  | Onboarding users      |
| `paid`  | Fixed price per run | Production usage      |

### 2. Trial Configuration

```typescript
interface InstallPricing {
  mode: 'free' | 'trial' | 'paid';
  paidPriceMinor?: number;
  currency: string;
  trial?: {
    runsLimit?: number; // Max free runs
    creditsLimitMinor?: number; // Max free credits
    until?: string; // ISO date expiry
  };
}
```

### 3. API Endpoints

```bash
# Update install pricing
PATCH /v1/installs/:installId/pricing?tenantId=xxx
{
  "mode": "trial",
  "paidPriceMinor": 100,
  "currency": "USD",
  "trial": {
    "runsLimit": 10,
    "creditsLimitMinor": 500
  }
}

# Reset trial usage
POST /v1/installs/:installId/trial/reset?tenantId=xxx
```

### 4. Policy Resolution

When a run is created, `PolicyService.computeRunPricing()` determines the final price:

```
1. Check install pricing mode
2. If trial: verify limits not exceeded
3. If paid: apply max(installPrice, platformFloor)
4. Return { mode, chargedPriceMinor, trialDeltas }
```

### 5. UI Components

| Component             | Location                                                             | Description        |
| --------------------- | -------------------------------------------------------------------- | ------------------ |
| `PricingConfigDialog` | `apps/web/src/features/console/components/pricing-config-dialog.tsx` | Pricing editor     |
| Installs Page         | `apps/web/src/app/console/settings/installs/page.tsx`                | Install management |

---

## React Query Hooks

### Credits Hooks

```typescript
import {
  useCreditsBalance,
  useCreditPackages,
  useCreditsCheckout,
  useInvalidateCredits,
} from '@/features/console/hooks/use-credits';

// Get balance with auto-refresh
const { data: balance, isLoading } = useCreditsBalance({
  refetchInterval: 30000,
});

// Create checkout
const checkout = useCreditsCheckout();
await checkout.mutateAsync({
  amountMinor: 5000,
  packageId: 'pro',
  successUrl: '...',
  cancelUrl: '...',
});
```

### Builder Hooks

```typescript
import {
  useAccountStatus,
  useBuilderDashboard,
  useCreateConnectedAccount,
  useOnboardingLink,
  useDashboardLink,
  useTransfers,
} from '@/features/console/hooks/use-builder';

// Get dashboard stats
const { data, isLoading } = useBuilderDashboard({
  refetchInterval: 60000,
});
```

### Install Hooks

```typescript
import {
  useInstalls,
  useUpdateInstallPricing,
  useResetTrialUsage,
} from '@/features/console/hooks/use-installs';

// Update pricing
const updatePricing = useUpdateInstallPricing();
await updatePricing.mutateAsync({
  installId: 'inst_xxx',
  mode: 'trial',
  trial: { runsLimit: 10 },
});
```

---

## Console Navigation

| Menu Item | Path                         | Description                   |
| --------- | ---------------------------- | ----------------------------- |
| Billing   | `/console/settings/billing`  | Credits, usage, transactions  |
| Earnings  | `/console/settings/earnings` | Builder payouts and Connect   |
| Installs  | `/console/settings/installs` | Install pricing configuration |

---

## Security Considerations

1. **Tenant Isolation**: All billing endpoints enforce tenant context via `TenantGuard`
2. **Permission Checks**: Pricing updates require `manage_installs` permission
3. **Idempotency**: Webhook events are deduplicated by `event_id`
4. **Audit Trail**: All ledger entries include `idempotency_key` and metadata
