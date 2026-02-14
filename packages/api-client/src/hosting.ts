import { customFetch } from './custom-fetch';

// ============================================================================
// Types
// ============================================================================

export interface HostingCreditPackage {
  id: string;
  name: string;
  amountMinor: number;
  currency: string;
  bonusPercent: number;
  estimatedRuns: number;
  popular?: boolean;
}

export interface HostingBalance {
  tenantId: string;
  balanceMinor: number;
  reservedMinor: number;
  availableMinor: number;
  currency: string;
  lastUpdated: string;
  estimatedRuns: number;
  minimumRequired: number;
  enforcementEnabled: boolean;
}

export interface HostingUsageEntry {
  runId: string | null;
  costMinor: number;
  currency: string;
  helperId: string | null;
  profile: string | null;
  durationMs: number | null;
  timestamp: string;
}

export interface HostingUsageResponse {
  tenantId: string;
  entries: HostingUsageEntry[];
  totalSpendMinor: number;
  currency: string;
}

export interface HostingPackagesResponse {
  packages: HostingCreditPackage[];
  currency: string;
  minimumAmountMinor: number;
  maximumAmountMinor: number;
}

export interface CreateHostingCheckoutRequest {
  tenantId: string;
  amountMinor: number;
  successUrl: string;
  cancelUrl: string;
  packageId?: string;
}

export interface CreateHostingCheckoutResponse {
  sessionId: string;
  url: string;
  expiresAt: string;
}

export interface HostingSpendSummary {
  totalMinor: number;
  currency: string;
  startDate: string;
  endDate: string;
}

// ============================================================================
// API Functions
// ============================================================================

type GetAuthToken = () => Promise<string | null | undefined>;
const TENANT_HEADER = 'x-temir-tenant-id';

const getAuthHeaders = async (
  getToken: GetAuthToken,
  tenantId?: string,
): Promise<HeadersInit> => {
  const headers: Record<string, string> = {};
  const token = await getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (tenantId) {
    headers[TENANT_HEADER] = tenantId;
  }
  return headers;
};

/**
 * Get hosting credits balance for a tenant.
 */
export const getHostingBalance = async (
  tenantId: string,
  getToken: GetAuthToken,
): Promise<HostingBalance> => {
  const headers = await getAuthHeaders(getToken);
  return customFetch<HostingBalance>(`/v1/hosting/balance?tenantId=${tenantId}`, {
    method: 'GET',
    headers,
  });
};

/**
 * Get hosting usage history.
 */
export const getHostingUsage = async (
  tenantId: string,
  limit: number = 50,
  getToken: GetAuthToken,
): Promise<HostingUsageResponse> => {
  const headers = await getAuthHeaders(getToken);
  return customFetch<HostingUsageResponse>(
    `/v1/hosting/usage?tenantId=${tenantId}&limit=${limit}`,
    {
      method: 'GET',
      headers,
    },
  );
};

/**
 * Get available hosting credit packages.
 */
export const getHostingPackages = async (
  getToken: GetAuthToken,
  tenantId?: string,
): Promise<HostingPackagesResponse> => {
  const headers = await getAuthHeaders(getToken, tenantId);
  return customFetch<HostingPackagesResponse>('/v1/hosting/packages', {
    method: 'GET',
    headers,
  });
};

/**
 * Create a Stripe checkout session for hosting credits.
 */
export const createHostingCheckout = async (
  request: CreateHostingCheckoutRequest,
  getToken: GetAuthToken,
): Promise<CreateHostingCheckoutResponse> => {
  const headers = await getAuthHeaders(getToken);
  return customFetch<CreateHostingCheckoutResponse>('/v1/hosting/checkout', {
    method: 'POST',
    headers,
    body: JSON.stringify(request),
  });
};

/**
 * Get hosting spend summary for a period.
 */
export const getHostingSpend = async (
  tenantId: string,
  startDate?: Date,
  endDate?: Date,
  getToken?: GetAuthToken,
): Promise<HostingSpendSummary> => {
  const headers = getToken ? await getAuthHeaders(getToken) : {};
  const params = new URLSearchParams({ tenantId });
  if (startDate) params.set('startDate', startDate.toISOString());
  if (endDate) params.set('endDate', endDate.toISOString());

  return customFetch<HostingSpendSummary>(`/v1/hosting/spend?${params.toString()}`, {
    method: 'GET',
    headers,
  });
};

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Format minor currency to display string.
 */
export function formatMinorCurrency(minor: number, currency: string = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

/**
 * Calculate estimated runs based on average cost per run.
 */
export function calculateEstimatedRuns(
  balanceMinor: number,
  avgCostPerRunMinor: number = 6, // Default: $0.06 for container_small
): number {
  if (avgCostPerRunMinor <= 0) return 0;
  return Math.floor(balanceMinor / avgCostPerRunMinor);
}

/**
 * Get profile display name.
 */
export function getProfileDisplayName(profile: string | null): string {
  if (!profile) return 'Unknown';

  const names: Record<string, string> = {
    container_small: 'Small',
    container_medium: 'Medium',
    container_large: 'Large',
    job_medium: 'Job (Medium)',
    job_large: 'Job (Large)',
    gpu_small: 'GPU',
  };

  return names[profile] ?? profile;
}

/**
 * Format duration in milliseconds to human-readable string.
 */
export function formatDuration(durationMs: number | null): string {
  if (durationMs === null) return '-';

  const seconds = Math.floor(durationMs / 1000);
  if (seconds < 60) return `${seconds}s`;

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}m ${remainingSeconds}s`;
}
