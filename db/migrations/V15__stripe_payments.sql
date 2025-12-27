-- ─────────────────────────────────────────────────────────────────────────────
-- V15: Stripe Payments & Connect Integration
-- ─────────────────────────────────────────────────────────────────────────────
--
-- This migration adds tables for:
-- 1. Stripe customers (linked to tenants)
-- 2. Stripe connected accounts (for builders/publishers)
-- 3. Payment intents (per-run payments)
-- 4. Subscriptions (credit buckets)
-- 5. Payouts & Transfers (builder earnings)
-- 6. Webhook events (idempotent processing)
--
-- ─────────────────────────────────────────────────────────────────────────────

-- ─────────────────────────────────────────────────────────────────────────────
-- Stripe Customers (linked to tenants)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.stripe_customers (
    customer_id TEXT PRIMARY KEY,                           -- Stripe customer ID (cus_xxx)
    tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
    email TEXT,
    name TEXT,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT uq_stripe_customers_tenant UNIQUE (tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_stripe_customers_tenant ON app_control.stripe_customers(tenant_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Stripe Connected Accounts (for builders/publishers)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.stripe_connected_accounts (
    account_id TEXT PRIMARY KEY,                            -- Stripe account ID (acct_xxx)
    user_id TEXT NOT NULL,                                  -- Our internal user ID (builder)
    tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
    account_type TEXT NOT NULL DEFAULT 'express',           -- 'express' | 'standard' | 'custom'
    business_type TEXT,                                     -- 'individual' | 'company'
    
    -- Onboarding status
    charges_enabled BOOLEAN DEFAULT FALSE NOT NULL,
    payouts_enabled BOOLEAN DEFAULT FALSE NOT NULL,
    details_submitted BOOLEAN DEFAULT FALSE NOT NULL,
    onboarding_complete BOOLEAN DEFAULT FALSE NOT NULL,
    
    -- Verification
    requirements_currently_due JSONB DEFAULT '[]'::JSONB,
    requirements_eventually_due JSONB DEFAULT '[]'::JSONB,
    requirements_disabled_reason TEXT,
    
    -- Payout settings
    default_currency TEXT DEFAULT 'USD',
    payout_schedule JSONB DEFAULT '{"interval": "daily"}'::JSONB,
    
    -- Metadata
    email TEXT,
    country TEXT,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stripe_connected_accounts_user ON app_control.stripe_connected_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_stripe_connected_accounts_tenant ON app_control.stripe_connected_accounts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_stripe_connected_accounts_onboarding ON app_control.stripe_connected_accounts(onboarding_complete);

-- ─────────────────────────────────────────────────────────────────────────────
-- Payment Intents (per-run and on-demand payments)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.payment_intents (
    payment_intent_id TEXT PRIMARY KEY,                     -- Stripe payment intent ID (pi_xxx)
    customer_id TEXT REFERENCES app_control.stripe_customers(customer_id),
    tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
    
    -- Payment details
    amount_minor BIGINT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL,                                   -- 'requires_payment_method' | 'requires_confirmation' | 'processing' | 'succeeded' | 'canceled'
    
    -- Linked resources
    run_id TEXT REFERENCES app_control.runs(run_id) ON DELETE SET NULL,
    install_id TEXT,
    subscription_id TEXT,                                   -- If part of a subscription
    
    -- Capture mode
    capture_method TEXT DEFAULT 'automatic',                -- 'automatic' | 'manual'
    
    -- Platform fees (for Connect)
    application_fee_minor BIGINT DEFAULT 0,
    transfer_data JSONB,                                    -- {destination: acct_xxx, amount: xxx}
    
    -- Metadata
    description TEXT,
    idempotency_key TEXT UNIQUE,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    stripe_metadata JSONB DEFAULT '{}'::JSONB NOT NULL,     -- Full Stripe response
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_intents_tenant ON app_control.payment_intents(tenant_id);
CREATE INDEX IF NOT EXISTS idx_payment_intents_customer ON app_control.payment_intents(customer_id);
CREATE INDEX IF NOT EXISTS idx_payment_intents_run ON app_control.payment_intents(run_id);
CREATE INDEX IF NOT EXISTS idx_payment_intents_status ON app_control.payment_intents(status);
CREATE INDEX IF NOT EXISTS idx_payment_intents_created ON app_control.payment_intents(created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- Subscriptions (credit buckets / recurring billing)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.subscriptions (
    subscription_id TEXT PRIMARY KEY,                       -- Stripe subscription ID (sub_xxx)
    customer_id TEXT NOT NULL REFERENCES app_control.stripe_customers(customer_id),
    tenant_id TEXT NOT NULL REFERENCES app_control.tenants(tenant_id) ON DELETE CASCADE,
    
    -- Subscription details
    status TEXT NOT NULL,                                   -- 'active' | 'past_due' | 'canceled' | 'incomplete' | 'trialing'
    price_id TEXT NOT NULL,                                 -- Stripe price ID (price_xxx)
    product_id TEXT,                                        -- Stripe product ID (prod_xxx)
    
    -- Billing
    current_period_start TIMESTAMPTZ NOT NULL,
    current_period_end TIMESTAMPTZ NOT NULL,
    cancel_at_period_end BOOLEAN DEFAULT FALSE,
    canceled_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    
    -- Trial
    trial_start TIMESTAMPTZ,
    trial_end TIMESTAMPTZ,
    
    -- Credit allocation
    credits_included BIGINT DEFAULT 0,                      -- Credits included in this tier
    credits_remaining BIGINT DEFAULT 0,                     -- Credits remaining this period
    
    -- Metadata
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    stripe_metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant ON app_control.subscriptions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer ON app_control.subscriptions(customer_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON app_control.subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_period_end ON app_control.subscriptions(current_period_end);

-- ─────────────────────────────────────────────────────────────────────────────
-- Transfers (payments to connected accounts)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.stripe_transfers (
    transfer_id TEXT PRIMARY KEY,                           -- Stripe transfer ID (tr_xxx)
    destination_account_id TEXT NOT NULL REFERENCES app_control.stripe_connected_accounts(account_id),
    
    -- Transfer details
    amount_minor BIGINT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT 'pending',                 -- 'pending' | 'paid' | 'failed' | 'canceled'
    
    -- Source
    source_type TEXT NOT NULL,                              -- 'run' | 'payout_batch' | 'manual'
    run_id TEXT REFERENCES app_control.runs(run_id) ON DELETE SET NULL,
    payout_batch_id TEXT,
    
    -- Linked payment
    source_transaction TEXT,                                -- Original charge/payment_intent that funded this
    
    -- Metadata
    description TEXT,
    idempotency_key TEXT UNIQUE,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    stripe_metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stripe_transfers_destination ON app_control.stripe_transfers(destination_account_id);
CREATE INDEX IF NOT EXISTS idx_stripe_transfers_run ON app_control.stripe_transfers(run_id);
CREATE INDEX IF NOT EXISTS idx_stripe_transfers_status ON app_control.stripe_transfers(status);
CREATE INDEX IF NOT EXISTS idx_stripe_transfers_created ON app_control.stripe_transfers(created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- Payout Batches (scheduled payouts to builders)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.payout_batches (
    batch_id TEXT PRIMARY KEY DEFAULT 'batch_' || gen_random_uuid()::TEXT,
    
    -- Batch details
    status TEXT NOT NULL DEFAULT 'pending',                 -- 'pending' | 'processing' | 'completed' | 'failed'
    total_amount_minor BIGINT NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'USD',
    transfer_count INT NOT NULL DEFAULT 0,
    
    -- Processing
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    error_message TEXT,
    
    -- Metadata
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payout_batches_status ON app_control.payout_batches(status);
CREATE INDEX IF NOT EXISTS idx_payout_batches_created ON app_control.payout_batches(created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- Webhook Events (idempotent processing)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.stripe_webhook_events (
    event_id TEXT PRIMARY KEY,                              -- Stripe event ID (evt_xxx)
    event_type TEXT NOT NULL,                               -- e.g., 'payment_intent.succeeded'
    api_version TEXT,
    
    -- Processing status
    processed BOOLEAN DEFAULT FALSE NOT NULL,
    processed_at TIMESTAMPTZ,
    processing_error TEXT,
    retry_count INT DEFAULT 0,
    
    -- Event data
    data JSONB NOT NULL,                                    -- Full event payload
    
    -- Metadata
    livemode BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_type ON app_control.stripe_webhook_events(event_type);
CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_processed ON app_control.stripe_webhook_events(processed);
CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_created ON app_control.stripe_webhook_events(created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- Publisher Balances (cached balance for quick queries)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS app_control.publisher_balances (
    publisher_id TEXT PRIMARY KEY,                          -- publisher:{user_id} or publisher:{helper_id}
    connected_account_id TEXT REFERENCES app_control.stripe_connected_accounts(account_id),
    
    -- Balance (computed from ledger, cached here)
    available_balance_minor BIGINT DEFAULT 0 NOT NULL,      -- Available for payout
    pending_balance_minor BIGINT DEFAULT 0 NOT NULL,        -- Pending from recent runs
    lifetime_earnings_minor BIGINT DEFAULT 0 NOT NULL,      -- Total earned
    lifetime_payouts_minor BIGINT DEFAULT 0 NOT NULL,       -- Total paid out
    
    -- Currency
    currency TEXT NOT NULL DEFAULT 'USD',
    
    -- Last sync
    last_synced_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_publisher_balances_connected ON app_control.publisher_balances(connected_account_id);
CREATE INDEX IF NOT EXISTS idx_publisher_balances_available ON app_control.publisher_balances(available_balance_minor DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- Functions
-- ─────────────────────────────────────────────────────────────────────────────

-- Trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION app_control.update_stripe_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to relevant tables
DROP TRIGGER IF EXISTS trg_stripe_customers_updated ON app_control.stripe_customers;
CREATE TRIGGER trg_stripe_customers_updated
    BEFORE UPDATE ON app_control.stripe_customers
    FOR EACH ROW EXECUTE FUNCTION app_control.update_stripe_updated_at();

DROP TRIGGER IF EXISTS trg_stripe_connected_accounts_updated ON app_control.stripe_connected_accounts;
CREATE TRIGGER trg_stripe_connected_accounts_updated
    BEFORE UPDATE ON app_control.stripe_connected_accounts
    FOR EACH ROW EXECUTE FUNCTION app_control.update_stripe_updated_at();

DROP TRIGGER IF EXISTS trg_payment_intents_updated ON app_control.payment_intents;
CREATE TRIGGER trg_payment_intents_updated
    BEFORE UPDATE ON app_control.payment_intents
    FOR EACH ROW EXECUTE FUNCTION app_control.update_stripe_updated_at();

DROP TRIGGER IF EXISTS trg_subscriptions_updated ON app_control.subscriptions;
CREATE TRIGGER trg_subscriptions_updated
    BEFORE UPDATE ON app_control.subscriptions
    FOR EACH ROW EXECUTE FUNCTION app_control.update_stripe_updated_at();

DROP TRIGGER IF EXISTS trg_stripe_transfers_updated ON app_control.stripe_transfers;
CREATE TRIGGER trg_stripe_transfers_updated
    BEFORE UPDATE ON app_control.stripe_transfers
    FOR EACH ROW EXECUTE FUNCTION app_control.update_stripe_updated_at();

DROP TRIGGER IF EXISTS trg_publisher_balances_updated ON app_control.publisher_balances;
CREATE TRIGGER trg_publisher_balances_updated
    BEFORE UPDATE ON app_control.publisher_balances
    FOR EACH ROW EXECUTE FUNCTION app_control.update_stripe_updated_at();










