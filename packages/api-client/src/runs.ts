/**
 * Runs API Client
 *
 * Provides typed functions for runs management and analytics.
 */

const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const baseUrl = rawBaseUrl.replace(/\/$/, '');
const API_BASE = baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`;

// ============================================================================
// Types
// ============================================================================

export type RunStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface RunSummary {
  runId: string;
  tenantId: string;
  installId: string;
  helperId: string;
  helperVersion: string;
  helperName?: string;
  surface: string;
  status: RunStatus;
  priceMinor: number;
  currency: string;
  receiptId: string | null;
  createdAt: string;
  updatedAt: string;
  durationMs?: number;
  error?: {
    code?: string;
    message?: string;
  } | null;
}

export interface ListRunsParams {
  tenantId: string;
  helperId?: string;
  installId?: string;
  status?: RunStatus;
  surface?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
  sortBy?: 'createdAt' | 'updatedAt' | 'status';
  sortOrder?: 'asc' | 'desc';
  [key: string]: unknown; // Index signature for query key compatibility
}

export interface ListRunsResponse {
  runs: RunSummary[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface DashboardStats {
  totalRuns: number;
  runsToday: number;
  successRate: number;
  activeHelpers: number;
  totalSpendMinor: number;
  currency: string;
  runsTrend: number;
  successRateTrend: number;
  recentRuns: Array<{
    runId: string;
    helperId: string;
    helperName: string;
    status: string;
    createdAt: string;
    durationMs?: number;
  }>;
}

export interface TenantStats {
  tenantId: string;
  period: {
    startDate: string;
    endDate: string;
  };
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  pendingRuns: number;
  runningRuns: number;
  cancelledRuns: number;
  successRate: number;
  totalSpendMinor: number;
  currency: string;
  avgDurationMs: number;
  p95DurationMs: number;
  topHelpers: Array<{
    helperId: string;
    helperName: string;
    runCount: number;
    successRate: number;
    spendMinor: number;
  }>;
  dailyTrend: Array<{
    date: string;
    runs: number;
    successful: number;
    failed: number;
    spendMinor: number;
  }>;
  comparison: {
    runsChange: number;
    successRateChange: number;
    spendChange: number;
  };
}

export interface RunDetail {
  runId: string;
  tenantId: string;
  installId: string;
  helperId: string;
  helperVersion: string;
  surface: string;
  status: RunStatus;
  priceMinor: number;
  currency: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  error: Record<string, unknown> | null;
  receiptId: string | null;
  hostId: string | null;
  createdAt: string;
  updatedAt: string;
  events?: RunEventItem[];
}

export interface RunEventItem {
  eventId: string;
  runId: string;
  status: string;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

// ============================================================================
// API Functions
// ============================================================================

/**
 * Helper to make authenticated requests.
 */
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
// Runs Endpoints
// ============================================================================

/**
 * List runs for a tenant with pagination and filtering.
 */
export async function listRuns(
  params: ListRunsParams,
  token: string,
): Promise<ListRunsResponse> {
  const searchParams = new URLSearchParams();
  
  searchParams.set('tenantId', params.tenantId);
  if (params.helperId) searchParams.set('helperId', params.helperId);
  if (params.installId) searchParams.set('installId', params.installId);
  if (params.status) searchParams.set('status', params.status);
  if (params.surface) searchParams.set('surface', params.surface);
  if (params.startDate) searchParams.set('startDate', params.startDate);
  if (params.endDate) searchParams.set('endDate', params.endDate);
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit));
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset));
  if (params.sortBy) searchParams.set('sortBy', params.sortBy);
  if (params.sortOrder) searchParams.set('sortOrder', params.sortOrder);

  return authFetch<ListRunsResponse>(`/runs?${searchParams.toString()}`, {}, token);
}

/**
 * Get a single run by ID.
 */
export async function getRunById(
  runId: string,
  tenantId: string,
  token: string,
): Promise<RunDetail> {
  return authFetch<RunDetail>(`/runs/${runId}?tenantId=${tenantId}`, {}, token);
}

// ============================================================================
// Stats Endpoints
// ============================================================================

/**
 * Get dashboard stats for a tenant.
 */
export async function getDashboardStats(
  tenantId: string,
  token: string,
): Promise<DashboardStats> {
  return authFetch<DashboardStats>(`/stats/dashboard?tenantId=${tenantId}`, {}, token);
}

/**
 * Get detailed stats for a tenant with filtering.
 */
export async function getTenantStats(
  params: {
    tenantId: string;
    startDate?: string;
    endDate?: string;
  },
  token: string,
): Promise<TenantStats> {
  const searchParams = new URLSearchParams();
  searchParams.set('tenantId', params.tenantId);
  if (params.startDate) searchParams.set('startDate', params.startDate);
  if (params.endDate) searchParams.set('endDate', params.endDate);

  return authFetch<TenantStats>(`/stats?${searchParams.toString()}`, {}, token);
}

