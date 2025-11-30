/**
 * Builder API Client
 *
 * Provides typed functions for builder/publisher operations:
 * - Stripe Connect account management
 * - Earnings tracking
 * - Transfer/payout history
 */

const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const baseUrl = rawBaseUrl.replace(/\/$/, '');
const API_BASE = baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`;

// ============================================================================
// Types
// ============================================================================

export interface ConnectedAccountStatus {
  hasAccount: boolean;
  accountId: string | null;
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirementsCurrentlyDue: string[];
  requirementsEventuallyDue: string[];
  country: string | null;
  email: string | null;
  createdAt: string | null;
}

export interface BuilderEarnings {
  availableBalanceMinor: number;
  pendingBalanceMinor: number;
  lifetimeEarningsMinor: number;
  lifetimePayoutsMinor: number;
  currency: string;
  lastSyncedAt: string;
}

export interface TransferSummary {
  transferId: string;
  amountMinor: number;
  currency: string;
  status: string;
  runId: string | null;
  description: string | null;
  createdAt: string;
}

export interface TransferListResponse {
  transfers: TransferSummary[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface HelperEarningsStats {
  helperId: string;
  helperName: string;
  totalEarningsMinor: number;
  runCount: number;
  currency: string;
}

export interface BuilderDashboardStats {
  earnings: BuilderEarnings;
  account: ConnectedAccountStatus;
  recentTransfers: TransferSummary[];
  helperStats: HelperEarningsStats[];
  periodComparison: {
    currentPeriodEarningsMinor: number;
    previousPeriodEarningsMinor: number;
    changePercent: number;
  };
}

export interface CreateConnectedAccountParams {
  email: string;
  country: string;
  businessType?: 'individual' | 'company';
}

export interface OnboardingLinkParams {
  refreshUrl: string;
  returnUrl: string;
}

export interface OnboardingLinkResponse {
  url: string;
  expiresAt: string;
}

export interface ListTransfersParams {
  limit?: number;
  offset?: number;
  [key: string]: unknown;
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Format minor currency to display format.
 */
export function formatEarnings(amountMinor: number, currency = 'USD'): string {
  const amount = amountMinor / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

/**
 * Get onboarding status label.
 */
export function getBuilderOnboardingStatus(
  account: ConnectedAccountStatus,
): 'not_started' | 'incomplete' | 'pending_verification' | 'complete' {
  if (!account.hasAccount) return 'not_started';
  if (!account.detailsSubmitted) return 'incomplete';
  if (!account.onboardingComplete) return 'pending_verification';
  return 'complete';
}


/**
 * Get human-readable onboarding status message.
 */
export function getOnboardingMessage(account: ConnectedAccountStatus): string {
  const status = getBuilderOnboardingStatus(account);
  switch (status) {
    case 'not_started':
      return 'Set up your payout account to receive earnings';
    case 'incomplete':
      return 'Complete your account setup to receive payouts';
    case 'pending_verification':
      return 'Your account is being verified by Stripe';
    case 'complete':
      return 'Your account is ready to receive payouts';
  }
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
// Account Status
// ============================================================================

/**
 * Get the current user's connected account status.
 */
export async function getAccountStatus(
  token: string,
): Promise<ConnectedAccountStatus> {
  return authFetch<ConnectedAccountStatus>('/builder/account/status', {}, token);
}

/**
 * Create a connected account for the current user.
 */
export async function createConnectedAccount(
  params: CreateConnectedAccountParams,
  token: string,
): Promise<ConnectedAccountStatus> {
  return authFetch<ConnectedAccountStatus>(
    '/builder/account/create',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    token,
  );
}

/**
 * Get onboarding link to complete Stripe Express setup.
 */
export async function getOnboardingLink(
  params: OnboardingLinkParams,
  token: string,
): Promise<OnboardingLinkResponse> {
  return authFetch<OnboardingLinkResponse>(
    '/builder/account/onboarding-link',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    token,
  );
}

/**
 * Get Stripe Express Dashboard link.
 */
export async function getDashboardLink(token: string): Promise<{ url: string }> {
  return authFetch<{ url: string }>('/builder/account/dashboard-link', {}, token);
}

// ============================================================================
// Earnings
// ============================================================================

/**
 * Get earnings summary for the current user.
 */
export async function getEarnings(token: string): Promise<BuilderEarnings> {
  return authFetch<BuilderEarnings>('/builder/earnings', {}, token);
}

/**
 * Get comprehensive dashboard stats for the builder.
 */
export async function getBuilderDashboardStats(
  token: string,
): Promise<BuilderDashboardStats> {
  return authFetch<BuilderDashboardStats>('/builder/dashboard', {}, token);
}

// ============================================================================
// Transfers
// ============================================================================

/**
 * Get transfer history for the current user.
 */
export async function getTransfers(
  params: ListTransfersParams = {},
  token: string,
): Promise<TransferListResponse> {
  const searchParams = new URLSearchParams();
  if (params.limit) searchParams.set('limit', String(params.limit));
  if (params.offset) searchParams.set('offset', String(params.offset));

  const query = searchParams.toString();
  return authFetch<TransferListResponse>(
    `/builder/transfers${query ? `?${query}` : ''}`,
    {},
    token,
  );
}

