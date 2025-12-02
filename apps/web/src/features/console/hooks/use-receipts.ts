/**
 * Receipts Query Hooks
 *
 * React Query hooks for fetching and managing receipt data.
 */

import { useAuth } from '@clerk/nextjs';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores';
import {
  getReceipt,
  listReceipts,
  type ListReceiptsParams,
  type ListReceiptsResponse,
  type ReceiptResponse,
  type ReceiptSummary,
} from '@ac/api-client';
import type { ReceiptJsonV1 } from '@ac/types';

// ============================================================================
// Types
// ============================================================================

export interface UseReceiptsParams {
  helperId?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}

export interface UseReceiptsOptions {
  enabled?: boolean;
}

export interface ReceiptListItem {
  receiptId: string;
  hostId: string;
  createdAt: string;
  pdfUrl?: string | null;
  helperId: string;
  helperVersion: string;
  helperName?: string;
  surface?: string;
  priceMinor: number;
  currency: string;
  verified: boolean;
}

export interface ReceiptsListResult {
  receipts: ReceiptListItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

function mapSummaryToListItem(summary: ReceiptSummary): ReceiptListItem {
  const json = summary.json as unknown as ReceiptJsonV1 | undefined;

  const helperId = json?.helper?.id ?? 'unknown';
  const helperVersion = json?.helper?.version ?? '';
  const helperName = json?.helper?.id ?? undefined;
  const surface = json?.surface;
  const priceMinor = json?.costs?.run_minor ?? 0;
  const currency = json?.costs?.currency ?? 'USD';
  const verified = Boolean(json?.signature?.jws);

  return {
    receiptId: summary.receiptId ?? '',
    hostId: summary.hostId ?? '',
    createdAt: summary.createdAt ?? new Date().toISOString(),
    pdfUrl: summary.pdfUrl ?? null,
    helperId,
    helperVersion,
    helperName,
    surface,
    priceMinor,
    currency,
    verified,
  };
}

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch a paginated list of receipts for the current tenant.
 */
export function useReceipts(params: UseReceiptsParams = {}, options: UseReceiptsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  const queryParams: ListReceiptsParams | null = tenantId
    ? {
      tenantId,
      ...params,
    }
    : null;

  return useQuery<ReceiptsListResult, Error>({
    queryKey: queryKeys.receipts.list(queryParams ?? {}),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await listReceipts(
        {
          tenantId,
          ...params,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const receipts = (data.receipts ?? []).map(mapSummaryToListItem);

      return {
        receipts,
        total: data.total ?? receipts.length,
        limit: data.limit ?? params.limit ?? receipts.length,
        offset: data.offset ?? params.offset ?? 0,
        hasMore: data.hasMore ?? false,
      };
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 60 * 1000, // 1 minute for receipts list
  });
}

/**
 * Fetch a single receipt by ID.
 */
export function useReceipt(receiptId: string | undefined, options: UseReceiptsOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<ReceiptResponse, Error>({
    queryKey: queryKeys.receipts.detail(receiptId ?? ''),
    queryFn: async () => {
      if (!receiptId) {
        throw new Error('No receipt ID provided');
      }
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const { data } = await getReceipt(
        receiptId,
        { tenantId },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      return data;
    },
    enabled: !!receiptId && !!tenantId && options.enabled !== false,
    staleTime: 5 * 60 * 1000, // 5 minutes for receipt detail (receipts are immutable)
  });
}

/**
 * Invalidate receipts cache.
 */
export function useInvalidateReceipts() {
  const queryClient = useQueryClient();

  return {
    invalidateAll: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.receipts.all });
    },
    invalidateLists: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.receipts.lists() });
    },
    invalidateReceipt: (receiptId: string) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.receipts.detail(receiptId) });
    },
  };
}
