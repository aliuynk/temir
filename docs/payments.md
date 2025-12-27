# Payment System

## Overview

Temir uses **Stripe** as its payment provider, with full support for:

- **Per-run payments** - Pay for individual helper executions
- **Subscription billing** - Credit buckets for recurring usage
- **Stripe Connect** - Marketplace payouts to helper builders
- **Double-entry ledger** - Complete financial auditability

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  PaymentsController  │────▶│  PaymentsService  │────▶│  StripeProvider │
└─────────────────┘     └──────────────────┘     └─────────────────┘
                              │         │                    │
                              │         │                    │
                              ▼         ▼                    ▼
                    ┌─────────────┐  ┌────────────┐    ┌────────┐
                    │ LedgerService│  │ Repository │    │ Stripe │
                    └─────────────┘  └────────────┘    │   API  │
                              │              │          └────────┘
                              ▼              ▼
                    ┌───────────────────────────────────┐
                    │         PostgreSQL                 │
                    │  (app_control + app_ledger)        │
                    └───────────────────────────────────┘
```

## Components

### StripeProvider

Low-level wrapper around the Stripe SDK. Handles:

- Customer creation/management
- Connected account (Express) creation
- Payment intents
- Checkout sessions
- Subscriptions
- Transfers to connected accounts
- Webhook signature verification

### PaymentsService

Business logic orchestration:

- Get-or-create customer patterns
- Run-specific checkout flows
- Connect onboarding
- Balance tracking
- Refund processing with ledger reversal

### PaymentsRepository

Data access layer for:

- Stripe customers
- Connected accounts
- Payment intents
- Subscriptions
- Transfers
- Webhook events (idempotency)
- Publisher balances

### StripeWebhookHandler

Processes Stripe webhooks with:

- Signature verification
- Idempotent event storage
- Automatic retry handling
- Ledger reconciliation

## Database Schema

### Core Tables

```sql
-- Stripe customers (linked to tenants)
stripe_customers (
  customer_id TEXT PRIMARY KEY,  -- cus_xxx
  tenant_id TEXT REFERENCES tenants,
  email TEXT,
  name TEXT
)

-- Connected accounts for builders
stripe_connected_accounts (
  account_id TEXT PRIMARY KEY,   -- acct_xxx
  user_id TEXT,
  charges_enabled BOOLEAN,
  payouts_enabled BOOLEAN,
  onboarding_complete BOOLEAN
)

-- Payment intents
payment_intents (
  payment_intent_id TEXT PRIMARY KEY,  -- pi_xxx
  tenant_id TEXT,
  run_id TEXT,
  amount_minor BIGINT,
  status TEXT,
  application_fee_minor BIGINT
)

-- Subscriptions
subscriptions (
  subscription_id TEXT PRIMARY KEY,    -- sub_xxx
  tenant_id TEXT,
  status TEXT,
  credits_remaining BIGINT
)

-- Transfers to connected accounts
stripe_transfers (
  transfer_id TEXT PRIMARY KEY,        -- tr_xxx
  destination_account_id TEXT,
  amount_minor BIGINT,
  run_id TEXT
)
```

### Webhook Events (Idempotency)

```sql
stripe_webhook_events (
  event_id TEXT PRIMARY KEY,   -- evt_xxx
  event_type TEXT,
  processed BOOLEAN,
  retry_count INT
)
```

### Publisher Balances

```sql
publisher_balances (
  publisher_id TEXT PRIMARY KEY,
  available_balance_minor BIGINT,
  pending_balance_minor BIGINT,
  lifetime_earnings_minor BIGINT,
  lifetime_payouts_minor BIGINT
)
```

## API Endpoints

### Checkout

```bash
# Create checkout for a run
POST /payments/checkout/run
{
  "runId": "run_xxx",
  "successUrl": "https://console.temir.ai/success",
  "cancelUrl": "https://console.temir.ai/cancel"
}

# Create subscription checkout
POST /payments/checkout/subscription
{
  "priceId": "price_xxx",
  "successUrl": "https://console.temir.ai/success",
  "cancelUrl": "https://console.temir.ai/cancel"
}
```

### Payment Intents (Direct API)

```bash
# Create payment intent for custom flow
POST /payments/intents
{
  "runId": "run_xxx"
}

# Response includes client_secret for Stripe.js
{
  "paymentIntentId": "pi_xxx",
  "clientSecret": "pi_xxx_secret_xxx",
  "status": "requires_payment_method",
  "amountMinor": 1000,
  "currency": "USD"
}
```

### Subscriptions

```bash
# Get active subscription
GET /payments/subscriptions/active

# Cancel subscription
POST /payments/subscriptions/:id/cancel
{
  "cancelAtPeriodEnd": true,
  "reason": "No longer needed"
}
```

### Connect (Builders)

```bash
# Create connected account
POST /payments/connect/accounts
{
  "email": "builder@example.com",
  "country": "US",
  "businessType": "individual"
}

# Get onboarding link
POST /payments/connect/accounts/me/onboarding-link
{
  "refreshUrl": "https://console.temir.ai/connect/refresh",
  "returnUrl": "https://console.temir.ai/connect/complete"
}

# Get Express Dashboard link
GET /payments/connect/accounts/me/dashboard-link

# Get balance
GET /payments/connect/accounts/me/balance
```

### Webhooks

```bash
# Stripe webhook (configure in Stripe Dashboard)
POST /payments/webhooks/stripe

# Stripe Connect webhook
POST /payments/webhooks/stripe/connect
```

### Refunds

```bash
POST /payments/refunds
{
  "runId": "run_xxx",
  "reason": "Customer requested refund"
}
```

## Payment Flows

### Per-Run Payment Flow

```
1. User triggers helper run
2. System creates run with status=pending_payment
3. Frontend calls POST /payments/checkout/run
4. User completes Stripe Checkout
5. Webhook: payment_intent.succeeded
   - Update payment intent status
   - Record in ledger:
     - Debit: asset:cash:stripe
     - Credit: balance:tenant:{tenantId} (liability; increases prepaid balance)
6. Run proceeds with payment confirmed
7. On run completion:
   - Debit: balance:tenant:{tenantId} (consume prepaid balance)
   - Credit: revenue:runs
   - Credit: revenue:platform_take
   - Debit: liability:builder_payables
8. If builder has Connect account:
   - Transfer created via Stripe API
```

### Subscription Flow

```
1. User initiates subscription checkout
2. Webhook: customer.subscription.created
   - Create subscription record
   - Set credits_included based on tier
3. Webhook: invoice.paid (on each billing cycle)
   - Replenish credits_remaining
4. On helper runs:
   - Deduct from credits_remaining
   - When exhausted: require payment or upgrade
5. Webhook: customer.subscription.deleted
   - Mark subscription inactive
```

### Connect Onboarding Flow

```
1. Builder calls POST /payments/connect/accounts
   - Express account created
   - Publisher balance initialized
2. Builder calls POST /payments/connect/accounts/me/onboarding-link
   - Returns Stripe-hosted onboarding URL
3. Builder completes Stripe onboarding
4. Webhook: account.updated
   - Update charges_enabled, payouts_enabled
   - Mark onboarding_complete when ready
5. Builder can now receive payouts
```

### Payout Flow

```
1. Run completes successfully
2. Builder's share calculated (e.g., 80%)
3. Ledger entries recorded:
   - Debit: liability:builder_payables
   - Credit: publisher:{userId}
4. If immediate transfer enabled:
   - Stripe Transfer created
   - Transfer recorded in DB
5. Otherwise: batched daily
6. Publisher balance updated
```

## Ledger Integration

All payment events create double-entry ledger postings:

### Payment Received

```
Debit:  asset:cash:stripe          $10.00
Credit: balance:tenant:abc         $10.00
```

### Run Revenue Recognition

```
Debit:  balance:tenant:abc         $10.00
Credit: revenue:runs               $8.00
Credit: revenue:platform_take      $2.00
```

### Builder Payout

```
Debit:  liability:builder_payables $8.00
Credit: asset:cash:stripe          $8.00
```

### Refund

```
Credit: asset:cash:stripe          $10.00
Debit:  revenue:runs               $8.00
Debit:  revenue:platform_take      $2.00
```

## Configuration

### Environment Variables

```bash
# Stripe API Keys
STRIPE_SECRET_KEY=sk_live_xxx          # or sk_test_xxx for testing
STRIPE_PUBLISHABLE_KEY=pk_live_xxx

# Webhook Secrets (from Stripe Dashboard)
STRIPE_WEBHOOK_SECRET=whsec_xxx
STRIPE_CONNECT_WEBHOOK_SECRET=whsec_xxx

# Platform Settings
STRIPE_PLATFORM_ACCOUNT_ID=acct_xxx    # Your platform account
STRIPE_APPLICATION_FEE_PERCENT=20      # Platform take (default 20%)

# Feature Flags
STRIPE_ENABLE_CONNECT=true
STRIPE_ENABLE_SUBSCRIPTIONS=true
STRIPE_ENABLE_MANUAL_PAYOUTS=false
```

### Stripe Dashboard Configuration

1. **Webhook Endpoints**
   - Account webhook: `https://api.your-domain.com/payments/webhooks/stripe`
   - Connect webhook: `https://api.your-domain.com/payments/webhooks/stripe/connect`

2. **Events to Subscribe**
   - `payment_intent.succeeded`
   - `payment_intent.payment_failed`
   - `checkout.session.completed`
   - `customer.subscription.*`
   - `invoice.paid`
   - `invoice.payment_failed`
   - `account.updated`
   - `transfer.created`
   - `charge.refunded`

3. **Connect Settings**
   - Account type: Express
   - OAuth: Disabled (we use API-based onboarding)
   - Payout schedule: Daily (configurable per account)

## Security Considerations

1. **Webhook Signature Verification**
   - All webhooks verified with `stripe.webhooks.constructEvent()`
   - Reject invalid signatures with 400

2. **Idempotency**
   - Webhook events stored with unique event_id
   - Duplicate events ignored (no reprocessing)
   - Retry count tracked for failed events

3. **Raw Body Parsing**
   - Webhook endpoints use raw body parser
   - Required for signature verification

4. **Connected Account Isolation**
   - Transfers only to verified accounts
   - User can only access their own account

## Testing

### Test Mode

Use Stripe test keys for development:

- `sk_test_xxx` / `pk_test_xxx`
- Test card: `4242 4242 4242 4242`

### Webhook Testing

```bash
# Install Stripe CLI
brew install stripe/stripe-cli/stripe

# Forward webhooks to local
stripe listen --forward-to localhost:3000/payments/webhooks/stripe

# Trigger test events
stripe trigger payment_intent.succeeded
stripe trigger customer.subscription.created
```

### Unit Tests

```typescript
describe('PaymentsService', () => {
  it('should create checkout session for run', async () => {
    const session = await paymentsService.createRunCheckout({
      tenantId: 'tenant_123',
      runId: 'run_abc',
      amountMinor: 1000,
      successUrl: 'https://example.com/success',
      cancelUrl: 'https://example.com/cancel',
    });

    expect(session.sessionId).toBeDefined();
    expect(session.url).toContain('checkout.stripe.com');
  });
});
```

## Monitoring

### Key Metrics

- Payment success rate
- Webhook processing latency
- Failed webhook retry count
- Connect onboarding completion rate
- Transfer success rate

### Alerts

- Webhook processing failures (retry_count >= 3)
- Payment intent failures
- Connected account disabled
- Balance discrepancies

## Credits Top-Up Flow

### Overview

Credits top-up allows tenants to prepay for runs with optional bonus credits.

### Flow Diagram

```
1. User clicks "Add Credits" on billing page
2. CreditsTopUpDialog opens with package options
3. User selects package or enters custom amount
4. POST /v1/credits/checkout creates Stripe Session
5. User redirected to Stripe Checkout
6. User completes payment
7. Webhook: payment_intent.succeeded
8. Webhook handler credits balance:tenant:{tenantId}
9. User redirected to ?credits=success
10. Success banner shown
```

### Credit Packages

| Package    | Amount | Bonus | Total  |
| ---------- | ------ | ----- | ------ |
| Starter    | $10    | 0%    | $10    |
| Pro        | $50    | 10%   | $55    |
| Business   | $200   | 15%   | $230   |
| Enterprise | $1000  | 20%   | $1,200 |

### Ledger Entries (Pro Package)

| Account                         | Direction | Amount |
| ------------------------------- | --------- | ------ |
| `asset:cash:stripe`             | Debit     | $50    |
| `balance:tenant:xxx`            | Credit    | $55    |
| `expense:promotions`            | Debit     | $5     |
| `liability:promotional_credits` | Credit    | $5     |

See [billing-and-credits.md](./billing-and-credits.md) for full documentation.

---

## Builder Earnings & Connect

See [billing-and-credits.md](./billing-and-credits.md) for comprehensive builder earnings documentation including:

- Stripe Connect onboarding flow
- Earnings dashboard
- Transfer history
- Helper performance analytics

---

## Future Enhancements

- [ ] Multi-currency support
- [ ] Usage-based billing
- [ ] Invoice generation with PDF
- [ ] Stripe Tax integration
- [ ] Stripe Billing portal
- [ ] Advanced fraud detection
- [ ] Split payments to dependencies
