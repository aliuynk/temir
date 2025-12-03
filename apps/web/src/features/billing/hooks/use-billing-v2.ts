/**
 * Billing v2 Query Hooks
 *
 * React Query hooks for enhanced billing features:
 * - Invoice history
 * - Stripe Customer Portal
 * - Spend alerts
 * - Usage breakdown
 */

import { useAuth } from '@clerk/nextjs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuthStore } from '@/stores';

// ============================================================================
// Shared Types (needed by query keys)
// ============================================================================

export type UsageGroupBy = 'day' | 'week' | 'month' | 'helper' | 'surface';

export interface UseUsageBreakdownParams {
  startDate?: string;
  endDate?: string;
  groupBy?: UsageGroupBy;
}

// ============================================================================
// Query Keys
// ============================================================================

export const billingV2Keys = {
  all: ['billing-v2'] as const,
  invoices: (tenantId: string) => [...billingV2Keys.all, 'invoices', tenantId] as const,
  upcomingInvoice: (tenantId: string) => [...billingV2Keys.all, 'upcoming-invoice', tenantId] as const,
  paymentMethods: (tenantId: string) => [...billingV2Keys.all, 'payment-methods', tenantId] as const,
  spendAlerts: (tenantId: string) => [...billingV2Keys.all, 'spend-alerts', tenantId] as const,
  usageBreakdown: (tenantId: string, params?: UseUsageBreakdownParams) =>
    [...billingV2Keys.all, 'usage-breakdown', tenantId, params] as const,
};

// ============================================================================
// Types
// ============================================================================

export interface Invoice {
  invoiceId: string;
  invoiceNumber: string | null;
  status: 'draft' | 'open' | 'paid' | 'uncollectible' | 'void';
  amountDueMinor: number;
  amountPaidMinor: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  hostedInvoiceUrl: string | null;
  invoicePdfUrl: string | null;
  periodStart: string;
  periodEnd: string;
  dueDate: string | null;
  paidAt: string | null;
  lineItems: InvoiceLineItem[];
  createdAt: string;
}

export interface InvoiceLineItem {
  id: string;
  description: string | null;
  amountMinor: number;
  currency: string;
  quantity: number;
  periodStart: string;
  periodEnd: string;
}

export interface ListInvoicesResponse {
  invoices: Invoice[];
  hasMore: boolean;
}

export interface UpcomingInvoiceResponse {
  amountDueMinor: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  periodStart: string;
  periodEnd: string;
  lineItems: InvoiceLineItem[];
}

export interface PaymentMethod {
  paymentMethodId: string;
  type: string;
  isDefault: boolean;
  card?: {
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
    fingerprint: string;
  };
  billingDetails: {
    name: string | null;
    email: string | null;
    address: {
      city: string | null;
      country: string | null;
      postalCode: string | null;
    } | null;
  };
  createdAt: string;
}

export interface ListPaymentMethodsResponse {
  paymentMethods: PaymentMethod[];
  defaultPaymentMethodId: string | null;
}

export interface PortalSessionResponse {
  url: string;
  expiresAt: string;
}

export type SpendAlertStatus = 'ok' | 'warning' | 'exceeded';

export interface SpendAlertsConfigType {
  tenantId: string;
  enabled: boolean;
  monthlyLimitMinor: number | null;
  warningThresholdPercent: number;
  currentMonthSpendMinor: number;
  percentUsed: number;
  hardLimit: boolean;
  emailAlerts: boolean;
  alertStatus: SpendAlertStatus;
  updatedAt: string;
}

export interface UpdateSpendAlertsParams {
  enabled: boolean;
  monthlyLimitMinor?: number;
  warningThresholdPercent?: number;
  hardLimit?: boolean;
  emailAlerts?: boolean;
}

export interface UsageBreakdownItem {
  key: string;
  label: string;
  runCount: number;
  successCount: number;
  failedCount: number;
  spendMinor: number;
  avgDurationMs: number;
  percentOfTotal: number;
}

export interface UsageBreakdownResponse {
  tenantId: string;
  period: {
    startDate: string;
    endDate: string;
  };
  groupBy: string;
  totalSpendMinor: number;
  totalRuns: number;
  currency: string;
  breakdown: UsageBreakdownItem[];
  comparison: {
    previousPeriodSpendMinor: number;
    spendChangePercent: number;
    previousPeriodRuns: number;
    runsChangePercent: number;
  };
}

export interface UseBillingOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

// ============================================================================
// API Base URL
// ============================================================================

const getApiBaseUrl = () => {
  return process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
};

// ============================================================================
// Invoice Hooks
// ============================================================================

/**
 * Fetch invoice history for the tenant.
 */
export function useInvoices(
  options: UseBillingOptions & { limit?: number } = {},
) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<ListInvoicesResponse, Error>({
    queryKey: billingV2Keys.invoices(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const params = new URLSearchParams({ tenantId });
      if (options.limit) {
        params.set('limit', options.limit.toString());
      }

      const response = await fetch(
        `${getApiBaseUrl()}/v1/billing/invoices?${params}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch invoices');
      }

      return response.json();
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

/**
 * Fetch upcoming invoice for subscription.
 */
export function useUpcomingInvoice(options: UseBillingOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<UpcomingInvoiceResponse | null, Error>({
    queryKey: billingV2Keys.upcomingInvoice(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const response = await fetch(
        `${getApiBaseUrl()}/v1/billing/invoices/upcoming?tenantId=${tenantId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (response.status === 404) {
        return null;
      }

      if (!response.ok) {
        throw new Error('Failed to fetch upcoming invoice');
      }

      return response.json();
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 5 * 60 * 1000,
  });
}

// ============================================================================
// Payment Methods Hook
// ============================================================================

/**
 * Fetch payment methods for the tenant.
 */
export function usePaymentMethods(options: UseBillingOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<ListPaymentMethodsResponse, Error>({
    queryKey: billingV2Keys.paymentMethods(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const response = await fetch(
        `${getApiBaseUrl()}/v1/billing/payment-methods?tenantId=${tenantId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch payment methods');
      }

      return response.json();
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 5 * 60 * 1000,
  });
}

// ============================================================================
// Customer Portal Hook
// ============================================================================

/**
 * Create a Stripe Customer Portal session.
 */
export function useCreatePortalSession() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();

  return useMutation({
    mutationFn: async (params: {
      returnUrl?: string;
      flowType?: 'payment_method_update' | 'subscription_cancel' | 'subscription_update';
    }) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const response = await fetch(`${getApiBaseUrl()}/v1/billing/portal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          tenantId,
          returnUrl: params.returnUrl ?? window.location.href,
          flowType: params.flowType,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to create portal session');
      }

      return response.json() as Promise<PortalSessionResponse>;
    },
  });
}

// ============================================================================
// Spend Alerts Hooks
// ============================================================================

/**
 * Fetch spend alerts configuration.
 */
export function useSpendAlerts(options: UseBillingOptions = {}) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<SpendAlertsConfigType, Error>({
    queryKey: billingV2Keys.spendAlerts(tenantId ?? ''),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const response = await fetch(
        `${getApiBaseUrl()}/v1/billing/spend-alerts?tenantId=${tenantId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch spend alerts');
      }

      return response.json();
    },
    enabled: !!tenantId && options.enabled !== false,
    refetchInterval: options.refetchInterval ?? 60000, // 1 minute
    staleTime: 30000, // 30 seconds
  });
}

/**
 * Update spend alerts configuration.
 */
export function useUpdateSpendAlerts() {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: UpdateSpendAlertsParams) => {
      const tenantId = currentTenant?.id;
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const response = await fetch(`${getApiBaseUrl()}/v1/billing/spend-alerts`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          tenantId,
          ...params,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update spend alerts');
      }

      return response.json() as Promise<SpendAlertsConfigType>;
    },
    onSuccess: (data) => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.setQueryData(billingV2Keys.spendAlerts(tenantId), data);
      }
    },
  });
}

// ============================================================================
// Usage Breakdown Hook
// ============================================================================

/**
 * Fetch detailed usage breakdown.
 */
export function useUsageBreakdown(
  params: UseUsageBreakdownParams = {},
  options: UseBillingOptions = {},
) {
  const { getToken } = useAuth();
  const { currentTenant } = useAuthStore();
  const tenantId = currentTenant?.id;

  return useQuery<UsageBreakdownResponse, Error>({
    queryKey: billingV2Keys.usageBreakdown(tenantId ?? '', params),
    queryFn: async () => {
      if (!tenantId) {
        throw new Error('No tenant selected');
      }

      const token = await getToken();
      if (!token) {
        throw new Error('Not authenticated');
      }

      const searchParams = new URLSearchParams({ tenantId });
      if (params.startDate) searchParams.set('startDate', params.startDate);
      if (params.endDate) searchParams.set('endDate', params.endDate);
      if (params.groupBy) searchParams.set('groupBy', params.groupBy);

      const response = await fetch(
        `${getApiBaseUrl()}/v1/billing/usage/breakdown?${searchParams}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error('Failed to fetch usage breakdown');
      }

      return response.json();
    },
    enabled: !!tenantId && options.enabled !== false,
    staleTime: 60000, // 1 minute
  });
}

// ============================================================================
// Invalidation
// ============================================================================

/**
 * Invalidate billing v2 cache.
 */
export function useInvalidateBillingV2() {
  const queryClient = useQueryClient();
  const { currentTenant } = useAuthStore();

  return {
    invalidateAll: () => {
      queryClient.invalidateQueries({ queryKey: billingV2Keys.all });
    },
    invalidateInvoices: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: billingV2Keys.invoices(tenantId) });
      }
    },
    invalidatePaymentMethods: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: billingV2Keys.paymentMethods(tenantId) });
      }
    },
    invalidateSpendAlerts: () => {
      const tenantId = currentTenant?.id;
      if (tenantId) {
        queryClient.invalidateQueries({ queryKey: billingV2Keys.spendAlerts(tenantId) });
      }
    },
  };
}

