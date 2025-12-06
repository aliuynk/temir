-- ═══════════════════════════════════════════════════════════════════════════════
-- V8: Stripe Payments Integration
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Stripe Customers (Linked to Tenants)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stripe_customers (
    customer_id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    
    email VARCHAR(320),
    name VARCHAR(255),
    
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    
    CONSTRAINT uq_stripe_customers_tenant UNIQUE (tenant_id)
);

CREATE INDEX idx_stripe_customers_tenant ON stripe_customers(tenant_id);

COMMENT ON TABLE stripe_customers IS 'Stripe customer records linked to tenants';

CREATE TRIGGER trg_stripe_customers_updated_at
    BEFORE UPDATE ON stripe_customers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Stripe Connected Accounts (For Builders)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stripe_connected_accounts (
    account_id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    
    account_type VARCHAR(32) DEFAULT 'express' NOT NULL,
    business_type VARCHAR(32),
    
    -- Onboarding status
    charges_enabled BOOLEAN DEFAULT FALSE NOT NULL,
    payouts_enabled BOOLEAN DEFAULT FALSE NOT NULL,
    details_submitted BOOLEAN DEFAULT FALSE NOT NULL,
    onboarding_complete BOOLEAN DEFAULT FALSE NOT NULL,
    
    -- Verification requirements
    requirements_currently_due JSONB DEFAULT '[]'::JSONB NOT NULL,
    requirements_eventually_due JSONB DEFAULT '[]'::JSONB NOT NULL,
    requirements_disabled_reason TEXT,
    
    -- Payout settings
    default_currency VARCHAR(3) DEFAULT 'USD',
    payout_schedule JSONB DEFAULT '{"interval": "daily"}'::JSONB NOT NULL,
    
    email VARCHAR(320),
    country VARCHAR(2),
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_stripe_connected_accounts_user ON stripe_connected_accounts(user_id);
CREATE INDEX idx_stripe_connected_accounts_tenant ON stripe_connected_accounts(tenant_id);
CREATE INDEX idx_stripe_connected_accounts_onboarding ON stripe_connected_accounts(onboarding_complete);

COMMENT ON TABLE stripe_connected_accounts IS 'Stripe Connect accounts for builders receiving payouts';

CREATE TRIGGER trg_stripe_connected_accounts_updated_at
    BEFORE UPDATE ON stripe_connected_accounts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Payment Intents
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payment_intents (
    payment_intent_id VARCHAR(64) PRIMARY KEY,
    customer_id VARCHAR(64) REFERENCES stripe_customers(customer_id),
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    
    amount_minor BIGINT NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD' NOT NULL,
    status VARCHAR(32) NOT NULL,
    
    run_id VARCHAR(64) REFERENCES runs(run_id) ON DELETE SET NULL,
    install_id VARCHAR(64),
    subscription_id VARCHAR(64),
    
    capture_method VARCHAR(16) DEFAULT 'automatic',
    application_fee_minor BIGINT DEFAULT 0,
    transfer_data JSONB,
    
    description TEXT,
    idempotency_key VARCHAR(128) UNIQUE,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    stripe_metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_payment_intents_tenant ON payment_intents(tenant_id);
CREATE INDEX idx_payment_intents_customer ON payment_intents(customer_id);
CREATE INDEX idx_payment_intents_run ON payment_intents(run_id) WHERE run_id IS NOT NULL;
CREATE INDEX idx_payment_intents_status ON payment_intents(status);
CREATE INDEX idx_payment_intents_created ON payment_intents(created_at DESC);

COMMENT ON TABLE payment_intents IS 'Stripe payment intents for purchases';

CREATE TRIGGER trg_payment_intents_updated_at
    BEFORE UPDATE ON payment_intents
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Subscriptions (Credit Buckets)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS subscriptions (
    subscription_id VARCHAR(64) PRIMARY KEY,
    customer_id VARCHAR(64) NOT NULL REFERENCES stripe_customers(customer_id),
    tenant_id VARCHAR(64) NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    
    status VARCHAR(32) NOT NULL,
    price_id VARCHAR(64) NOT NULL,
    product_id VARCHAR(64),
    
    current_period_start TIMESTAMPTZ NOT NULL,
    current_period_end TIMESTAMPTZ NOT NULL,
    cancel_at_period_end BOOLEAN DEFAULT FALSE,
    canceled_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    
    trial_start TIMESTAMPTZ,
    trial_end TIMESTAMPTZ,
    
    credits_included BIGINT DEFAULT 0,
    credits_remaining BIGINT DEFAULT 0,
    
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    stripe_metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_subscriptions_tenant ON subscriptions(tenant_id);
CREATE INDEX idx_subscriptions_customer ON subscriptions(customer_id);
CREATE INDEX idx_subscriptions_status ON subscriptions(status);
CREATE INDEX idx_subscriptions_period_end ON subscriptions(current_period_end);

COMMENT ON TABLE subscriptions IS 'Stripe subscriptions for credit bucket billing';

CREATE TRIGGER trg_subscriptions_updated_at
    BEFORE UPDATE ON subscriptions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Stripe Transfers
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stripe_transfers (
    transfer_id VARCHAR(64) PRIMARY KEY,
    destination_account_id VARCHAR(64) NOT NULL REFERENCES stripe_connected_accounts(account_id),
    
    amount_minor BIGINT NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD' NOT NULL,
    status VARCHAR(32) DEFAULT 'pending' NOT NULL,
    
    source_type VARCHAR(32) NOT NULL,
    run_id VARCHAR(64) REFERENCES runs(run_id) ON DELETE SET NULL,
    payout_batch_id VARCHAR(64),
    source_transaction VARCHAR(64),
    
    description TEXT,
    idempotency_key VARCHAR(128) UNIQUE,
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    stripe_metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_stripe_transfers_destination ON stripe_transfers(destination_account_id);
CREATE INDEX idx_stripe_transfers_run ON stripe_transfers(run_id) WHERE run_id IS NOT NULL;
CREATE INDEX idx_stripe_transfers_status ON stripe_transfers(status);
CREATE INDEX idx_stripe_transfers_created ON stripe_transfers(created_at DESC);

COMMENT ON TABLE stripe_transfers IS 'Transfers to connected accounts for builder payouts';

CREATE TRIGGER trg_stripe_transfers_updated_at
    BEFORE UPDATE ON stripe_transfers
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- Payout Batches
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payout_batches (
    batch_id VARCHAR(64) PRIMARY KEY DEFAULT 'batch_' || gen_random_uuid()::TEXT,
    
    status VARCHAR(32) DEFAULT 'pending' NOT NULL,
    total_amount_minor BIGINT DEFAULT 0 NOT NULL,
    currency VARCHAR(3) DEFAULT 'USD' NOT NULL,
    transfer_count INTEGER DEFAULT 0 NOT NULL,
    
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    error_message TEXT,
    
    metadata JSONB DEFAULT '{}'::JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_payout_batches_status ON payout_batches(status);
CREATE INDEX idx_payout_batches_created ON payout_batches(created_at DESC);

COMMENT ON TABLE payout_batches IS 'Scheduled payout batches for builder earnings';

-- ─────────────────────────────────────────────────────────────────────────────
-- Stripe Webhook Events (Idempotent Processing)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS stripe_webhook_events (
    event_id VARCHAR(64) PRIMARY KEY,
    event_type VARCHAR(64) NOT NULL,
    api_version VARCHAR(16),
    
    processed BOOLEAN DEFAULT FALSE NOT NULL,
    processed_at TIMESTAMPTZ,
    processing_error TEXT,
    retry_count INTEGER DEFAULT 0,
    
    data JSONB NOT NULL,
    livemode BOOLEAN DEFAULT TRUE,
    
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_stripe_webhook_events_type ON stripe_webhook_events(event_type);
CREATE INDEX idx_stripe_webhook_events_processed ON stripe_webhook_events(processed) WHERE processed = FALSE;
CREATE INDEX idx_stripe_webhook_events_created ON stripe_webhook_events(created_at DESC);

COMMENT ON TABLE stripe_webhook_events IS 'Stripe webhook events for idempotent processing';

-- ─────────────────────────────────────────────────────────────────────────────
-- Publisher Balances (Cached)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS publisher_balances (
    publisher_id VARCHAR(128) PRIMARY KEY,
    connected_account_id VARCHAR(64) REFERENCES stripe_connected_accounts(account_id),
    
    available_balance_minor BIGINT DEFAULT 0 NOT NULL,
    pending_balance_minor BIGINT DEFAULT 0 NOT NULL,
    lifetime_earnings_minor BIGINT DEFAULT 0 NOT NULL,
    lifetime_payouts_minor BIGINT DEFAULT 0 NOT NULL,
    
    currency VARCHAR(3) DEFAULT 'USD' NOT NULL,
    
    last_synced_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_publisher_balances_connected ON publisher_balances(connected_account_id);
CREATE INDEX idx_publisher_balances_available ON publisher_balances(available_balance_minor DESC);

COMMENT ON TABLE publisher_balances IS 'Cached publisher balances for quick queries';

CREATE TRIGGER trg_publisher_balances_updated_at
    BEFORE UPDATE ON publisher_balances
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

