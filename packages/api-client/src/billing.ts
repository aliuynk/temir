/**
 * Billing API Client
 *
 * Provides typed functions for billing, balance, and usage management.
 */

const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const baseUrl = rawBaseUrl.replace(/\/$/, '');
const API_BASE = baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`;

// ============================================================================
// Types
// ============================================================================

export interface TenantBalance {
  tenantId: string;
  balanceMinor: number;
  currency: string;
  lastUpdated: string;
}

export interface UsageEntry {
  entryId: string;
  runId: string | null;
  description: string | null;
  amountMinor: number;
  direction: 'credit' | 'debit';
  currency: string;
  createdAt: string;
}

export interface UsageHistory {
  entries: UsageEntry[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  summary: {
    totalCredits: number;
    totalDebits: number;
    netChange: number;
    currency: string;
  };
}

export interface UsageSummary {
  tenantId: string;
  period: {
    startDate: string;
    endDate: string;
  };
  totalSpendMinor: number;
  totalCreditsMinor: number;
  runCount: number;
  currency: string;
  dailyUsage: Array<{
    date: string;
    spendMinor: number;
    runCount: number;
  }>;
  byHelper: Array<{
    helperId: string;
    helperName?: string;
    spendMinor: number;
    runCount: number;
  }>;
}

export interface UsageHistoryParams {
  tenantId: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
  [key: string]: unknown; // Index signature for query key compatibility
}

export interface UsageSummaryParams {
  tenantId: string;
  startDate?: string;
  endDate?: string;
  [key: string]: unknown; // Index signature for query key compatibility
}

// Stripe config
export interface StripeConfig {
  publishableKey: string;
}

// Subscription
export interface Subscription {
  subscriptionId: string;
  status: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  creditsRemaining: number;
}

// Checkout
export interface CheckoutSession {
  sessionId: string;
  url: string;
  expiresAt: string;
}

export interface CreateCheckoutParams {
  tenantId: string;
  mode: 'payment' | 'subscription';
  successUrl: string;
  cancelUrl: string;
  priceId?: string;
  amountMinor?: number;
}

// ============================================================================
// API Functions
// ============================================================================

async function authFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const text = await response.text();
    let message = `Request failed with status ${response.status}`;
    try {
      const json = JSON.parse(text);
      message = json.message || json.error || message;
    } catch {
      if (text) message = text;
    }
    throw new Error(message);
  }

  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return response.json();
  }

  return response.text() as unknown as T;
}

// ============================================================================
// Balance Endpoints
// ============================================================================

/**
 * Get the current balance for a tenant.
 */
export async function getTenantBalance(
  tenantId: string,
  token: string,
): Promise<TenantBalance> {
  return authFetch<TenantBalance>(`/billing/balance?tenantId=${tenantId}`, {}, token);
}

// ============================================================================
// Usage Endpoints
// ============================================================================

/**
 * Get usage history (ledger entries) for a tenant.
 */
export async function getUsageHistory(
  params: UsageHistoryParams,
  token: string,
): Promise<UsageHistory> {
  const searchParams = new URLSearchParams();
  
  searchParams.set('tenantId', params.tenantId);
  if (params.startDate) searchParams.set('startDate', params.startDate);
  if (params.endDate) searchParams.set('endDate', params.endDate);
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit));
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset));

  return authFetch<UsageHistory>(`/billing/usage/history?${searchParams.toString()}`, {}, token);
}

/**
 * Get usage summary with daily and per-helper breakdown.
 */
export async function getUsageSummary(
  params: UsageSummaryParams,
  token: string,
): Promise<UsageSummary> {
  const searchParams = new URLSearchParams();
  
  searchParams.set('tenantId', params.tenantId);
  if (params.startDate) searchParams.set('startDate', params.startDate);
  if (params.endDate) searchParams.set('endDate', params.endDate);

  return authFetch<UsageSummary>(`/billing/usage/summary?${searchParams.toString()}`, {}, token);
}

// ============================================================================
// Payments Endpoints
// ============================================================================

/**
 * Get Stripe publishable key.
 */
export async function getStripeConfig(): Promise<StripeConfig> {
  return authFetch<StripeConfig>('/payments/config', {});
}

/**
 * Get active subscription for a tenant.
 */
export async function getActiveSubscription(
  token: string,
): Promise<Subscription | null> {
  return authFetch<Subscription | null>('/payments/subscriptions/active', {}, token);
}

/**
 * Create a checkout session.
 */
export async function createCheckout(
  params: CreateCheckoutParams,
  token: string,
): Promise<CheckoutSession> {
  return authFetch<CheckoutSession>(
    '/payments/checkout',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    token,
  );
}

/**
 * Cancel a subscription.
 */
export async function cancelSubscription(
  subscriptionId: string,
  cancelAtPeriodEnd: boolean,
  reason: string,
  token: string,
): Promise<Subscription> {
  return authFetch<Subscription>(
    `/payments/subscriptions/${subscriptionId}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify({ cancelAtPeriodEnd, reason }),
    },
    token,
  );
}

