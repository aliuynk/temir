/**
 * Credits API Client
 *
 * Provides typed functions for credits management and top-up.
 */

const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const baseUrl = rawBaseUrl.replace(/\/$/, '');
const API_BASE = baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`;

// ============================================================================
// Types
// ============================================================================

export interface CreditPackage {
  id: string;
  name: string;
  amountMinor: number;
  currency: string;
  bonusPercent: number;
  popular?: boolean;
}

export interface CreditPackagesResponse {
  packages: CreditPackage[];
  currency: string;
  minimumAmountMinor: number;
  maximumAmountMinor: number;
}

export interface CreditsBalance {
  tenantId: string;
  balanceMinor: number;
  currency: string;
  lastUpdated: string;
  estimatedRuns?: number;
  averageRunCostMinor?: number;
}

export interface CreateCreditsCheckoutParams {
  tenantId: string;
  amountMinor: number;
  successUrl: string;
  cancelUrl: string;
  packageId?: string;
}

export interface CreditsCheckoutResponse {
  sessionId: string;
  url: string;
  expiresAt: string;
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Format minor currency units to display format.
 */
export function formatCredits(amountMinor: number, currency = 'USD'): string {
  const amount = amountMinor / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(amount);
}

/**
 * Calculate bonus credits for a package.
 */
export function calculateBonus(pkg: CreditPackage): number {
  return Math.floor((pkg.amountMinor * pkg.bonusPercent) / 100);
}

/**
 * Calculate total credits (base + bonus) for a package.
 */
export function calculateTotalCredits(pkg: CreditPackage): number {
  return pkg.amountMinor + calculateBonus(pkg);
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

/**
 * Get current credit balance for a tenant.
 */
export async function getCreditsBalance(
  tenantId: string,
  token: string,
): Promise<CreditsBalance> {
  return authFetch<CreditsBalance>(
    `/credits/balance?tenantId=${tenantId}`,
    {},
    token,
  );
}

/**
 * Get available credit packages.
 */
export async function getCreditPackages(
  token: string,
): Promise<CreditPackagesResponse> {
  return authFetch<CreditPackagesResponse>('/credits/packages', {}, token);
}

/**
 * Create a Stripe Checkout session for purchasing credits.
 */
export async function createCreditsCheckout(
  params: CreateCreditsCheckoutParams,
  token: string,
): Promise<CreditsCheckoutResponse> {
  return authFetch<CreditsCheckoutResponse>(
    '/credits/checkout',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    token,
  );
}

