/**
 * Receipts API Client
 *
 * Provides typed functions for receipts management.
 */

const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const baseUrl = rawBaseUrl.replace(/\/$/, '');
const API_BASE = baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`;

// ============================================================================
// Types
// ============================================================================

export interface ReceiptListItem {
  receiptId: string;
  runId: string;
  hostId: string;
  helperId: string;
  helperName?: string;
  helperVersion: string;
  status: string;
  priceMinor: number;
  currency: string;
  surface: string;
  verified: boolean;
  pdfUrl: string | null;
  createdAt: string;
}

export interface ReceiptDetailResponse {
  receiptId: string;
  runId: string;
  hostId: string;
  json: Record<string, unknown>;
  pdfUrl: string | null;
  signature: {
    alg: string;
    kid: string;
    jws: string;
  } | null;
  createdAt: string;
}

export interface ListReceiptsParams {
  tenantId: string;
  helperId?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
  [key: string]: unknown; // Index signature for query key compatibility
}

export interface ListReceiptsResponse {
  receipts: ReceiptListItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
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
// Receipts Endpoints
// ============================================================================

/**
 * List receipts for a tenant with pagination and filtering.
 */
export async function listReceipts(
  params: ListReceiptsParams,
  token: string,
): Promise<ListReceiptsResponse> {
  const searchParams = new URLSearchParams();
  
  searchParams.set('tenantId', params.tenantId);
  if (params.helperId) searchParams.set('helperId', params.helperId);
  if (params.startDate) searchParams.set('startDate', params.startDate);
  if (params.endDate) searchParams.set('endDate', params.endDate);
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit));
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset));

  return authFetch<ListReceiptsResponse>(`/receipts?${searchParams.toString()}`, {}, token);
}

/**
 * Get a single receipt by ID.
 */
export async function getReceiptById(
  receiptId: string,
  tenantId: string,
  token: string,
): Promise<ReceiptDetailResponse> {
  return authFetch<ReceiptDetailResponse>(`/receipts/${receiptId}?tenantId=${tenantId}`, {}, token);
}

/**
 * Get receipt for a specific run.
 */
export async function getReceiptByRunId(
  runId: string,
  token: string,
): Promise<ReceiptDetailResponse> {
  return authFetch<ReceiptDetailResponse>(`/runs/${runId}/receipt`, {}, token);
}

