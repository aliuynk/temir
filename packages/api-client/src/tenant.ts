/**
 * Tenant API Client
 *
 * Provides typed functions for tenant management and onboarding.
 */

const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
const baseUrl = rawBaseUrl.replace(/\/$/, '');
const API_BASE = baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`;

// ============================================================================
// Types
// ============================================================================

export type TenantRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface TenantSummary {
  tenantId: string;
  name: string;
  role: TenantRole;
}

export interface TenantDetails {
  tenantId: string;
  name: string;
  slug: string;
  createdAt: string;
  memberCount: number;
  currentUserRole: TenantRole;
}

export interface CreateTenantRequest {
  name: string;
  slug?: string;
}

export interface CreateTenantResponse {
  tenantId: string;
  name: string;
  slug: string;
  role: TenantRole;
  createdAt: string;
}

export interface OnboardingStatus {
  hasAnyTenant: boolean;
  tenants: Array<{
    tenantId: string;
    name: string;
    role: TenantRole;
  }>;
  pendingInvites: Array<{
    inviteId: string;
    tenantName: string;
    role: TenantRole;
    invitedBy: string;
    expiresAt: string;
    token?: string;
  }>;
}

export interface InviteMemberRequest {
  email: string;
  role: TenantRole;
  message?: string;
}

export interface Invitation {
  inviteId: string;
  email: string;
  role: TenantRole;
  expiresAt: string;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  /** The invitation token (only returned on creation) */
  token?: string;
  /** The full invitation URL (only returned on creation) */
  inviteUrl?: string;
}

export interface TenantMember {
  userId: string;
  tenantId: string;
  role: TenantRole;
  createdAt: string;
  updatedAt: string;
}

export interface AcceptInviteResponse {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  role: TenantRole;
}

/**
 * Response from invitation preview.
 */
export interface InvitePreview {
  valid: boolean;
  tenantName?: string;
  role?: TenantRole;
  expiresAt?: string;
  status?: 'pending' | 'accepted' | 'expired' | 'revoked';
  message?: string;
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
// Onboarding Endpoints
// ============================================================================

/**
 * Get onboarding status for the current user.
 * Returns their tenants and any pending invitations.
 */
export async function getOnboardingStatus(token: string): Promise<OnboardingStatus> {
  return authFetch<OnboardingStatus>('/onboarding/status', {}, token);
}

/**
 * Create a new tenant with the current user as owner.
 */
export async function createTenant(
  data: CreateTenantRequest,
  token: string,
): Promise<CreateTenantResponse> {
  return authFetch<CreateTenantResponse>(
    '/onboarding/tenants',
    {
      method: 'POST',
      body: JSON.stringify(data),
    },
    token,
  );
}

/**
 * List all tenants the current user has access to.
 */
export async function listTenants(token: string): Promise<TenantSummary[]> {
  return authFetch<TenantSummary[]>('/onboarding/tenants', {}, token);
}

/**
 * Get details of a specific tenant.
 */
export async function getTenantDetails(
  tenantId: string,
  token: string,
): Promise<TenantDetails> {
  return authFetch<TenantDetails>(`/onboarding/tenants/${tenantId}`, {}, token);
}

// ============================================================================
// Invitation Endpoints
// ============================================================================

/**
 * Invite a user to a tenant.
 */
export async function inviteMember(
  tenantId: string,
  data: InviteMemberRequest,
  token: string,
): Promise<Invitation> {
  return authFetch<Invitation>(
    `/onboarding/tenants/${tenantId}/invites`,
    {
      method: 'POST',
      body: JSON.stringify(data),
    },
    token,
  );
}

/**
 * List invitations for a tenant.
 */
export async function listInvitations(
  tenantId: string,
  token: string,
  status?: 'pending' | 'accepted' | 'expired' | 'revoked',
): Promise<Invitation[]> {
  const params = status ? `?status=${status}` : '';
  return authFetch<Invitation[]>(
    `/onboarding/tenants/${tenantId}/invites${params}`,
    {},
    token,
  );
}

/**
 * Revoke a pending invitation.
 */
export async function revokeInvitation(
  tenantId: string,
  inviteId: string,
  token: string,
): Promise<{ success: boolean }> {
  return authFetch<{ success: boolean }>(
    `/onboarding/tenants/${tenantId}/invites/${inviteId}`,
    { method: 'DELETE' },
    token,
  );
}

/**
 * Preview an invitation without accepting it.
 * Shows workspace name, role, and validity status.
 * Does not require authentication.
 */
export async function previewInvitation(inviteToken: string): Promise<InvitePreview> {
  const response = await fetch(
    `${API_BASE}/onboarding/invites/preview?token=${encodeURIComponent(inviteToken)}`,
    {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    },
  );

  if (!response.ok) {
    return { valid: false, message: 'Failed to load invitation details' };
  }

  return response.json();
}

/**
 * Accept an invitation using the token.
 */
export async function acceptInvitation(
  inviteToken: string,
  authToken: string,
): Promise<AcceptInviteResponse> {
  return authFetch<AcceptInviteResponse>(
    '/onboarding/invites/accept',
    {
      method: 'POST',
      body: JSON.stringify({ token: inviteToken }),
    },
    authToken,
  );
}

// ============================================================================
// Member Management Endpoints
// ============================================================================

/**
 * Get members of a tenant.
 */
export async function getTenantMembers(
  tenantId: string,
  token: string,
): Promise<TenantMember[]> {
  return authFetch<TenantMember[]>(`/tenants/${tenantId}/members`, {}, token);
}

/**
 * Add a member to a tenant.
 */
export async function addTenantMember(
  tenantId: string,
  userId: string,
  role: TenantRole,
  token: string,
): Promise<TenantMember> {
  return authFetch<TenantMember>(
    `/tenants/${tenantId}/members`,
    {
      method: 'POST',
      body: JSON.stringify({ userId, role }),
    },
    token,
  );
}

/**
 * Update a member's role.
 */
export async function updateMemberRole(
  tenantId: string,
  userId: string,
  role: TenantRole,
  token: string,
): Promise<TenantMember> {
  return authFetch<TenantMember>(
    `/tenants/${tenantId}/members/${userId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    },
    token,
  );
}

/**
 * Remove a member from a tenant.
 */
export async function removeTenantMember(
  tenantId: string,
  userId: string,
  token: string,
): Promise<{ success: boolean }> {
  return authFetch<{ success: boolean }>(
    `/tenants/${tenantId}/members/${userId}`,
    { method: 'DELETE' },
    token,
  );
}

// ============================================================================
// Install Endpoints
// ============================================================================

export type RunSurface = 'console' | 'hosted' | 'embed' | 'slack' | 'api';

export interface InstallPricing {
  mode: 'free' | 'trial' | 'paid';
  paidPriceMinor?: number;
  currency: string;
  trial?: {
    runsLimit?: number;
    creditsLimitMinor?: number;
    until?: string;
  };
}

export interface TrialUsage {
  runsUsed: number;
  creditsUsedMinor: number;
}

export interface Install {
  installId: string;
  tenantId: string;
  helperId: string;
  helperVersion: string;
  surface: RunSurface;
  helperName: string;
  pricing?: InstallPricing;
  trialUsage?: TrialUsage;
  createdAt: string;
}

export interface InstallListResponse {
  installs: Install[];
  total: number;
}

export interface CreateInstallRequest {
  helperId: string;
  surface: RunSurface;
}

export interface UpdateInstallPricingRequest {
  mode: 'free' | 'trial' | 'paid';
  paidPriceMinor?: number;
  currency?: string;
  trial?: {
    runsLimit?: number;
    creditsLimitMinor?: number;
    until?: string;
  };
}

/**
 * List all installs for a tenant.
 */
export async function listInstalls(
  tenantId: string,
  token: string,
  options?: { surface?: RunSurface; helperId?: string },
): Promise<InstallListResponse> {
  const params = new URLSearchParams({ tenantId });
  if (options?.surface) params.append('surface', options.surface);
  if (options?.helperId) params.append('helperId', options.helperId);

  return authFetch<InstallListResponse>(`/installs?${params.toString()}`, {}, token);
}

/**
 * Get a specific install by ID.
 */
export async function getInstall(
  installId: string,
  tenantId: string,
  token: string,
): Promise<Install> {
  return authFetch<Install>(`/installs/${installId}?tenantId=${tenantId}`, {}, token);
}

/**
 * Create a new install (add helper to workspace).
 */
export async function createInstall(
  tenantId: string,
  data: CreateInstallRequest,
  token: string,
): Promise<Install> {
  return authFetch<Install>(
    `/installs?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'POST',
      body: JSON.stringify(data),
    },
    token,
  );
}

/**
 * Delete an install (remove helper from workspace).
 */
export async function deleteInstall(
  installId: string,
  tenantId: string,
  token: string,
): Promise<{ success: boolean }> {
  return authFetch<{ success: boolean }>(
    `/installs/${installId}?tenantId=${tenantId}`,
    { method: 'DELETE' },
    token,
  );
}

/**
 * Update install pricing configuration.
 */
export async function updateInstallPricing(
  installId: string,
  tenantId: string,
  data: UpdateInstallPricingRequest,
  token: string,
): Promise<Install> {
  return authFetch<Install>(
    `/installs/${installId}/pricing?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(data),
    },
    token,
  );
}

/**
 * Reset trial usage for an install.
 */
export async function resetInstallTrialUsage(
  installId: string,
  tenantId: string,
  token: string,
): Promise<{ success: boolean }> {
  return authFetch<{ success: boolean }>(
    `/installs/${installId}/trial/reset?tenantId=${encodeURIComponent(tenantId)}`,
    { method: 'POST' },
    token,
  );
}

// ============================================================================
// Install Helpers
// ============================================================================

/**
 * Format pricing mode to display format.
 */
export function formatPricingMode(mode: 'free' | 'trial' | 'paid'): string {
  switch (mode) {
    case 'free':
      return 'Free';
    case 'trial':
      return 'Trial';
    case 'paid':
      return 'Paid';
    default:
      return mode;
  }
}

/**
 * Get pricing mode badge variant.
 */
export function getPricingModeVariant(
  mode: 'free' | 'trial' | 'paid',
): 'success' | 'warning' | 'default' {
  switch (mode) {
    case 'free':
      return 'success';
    case 'trial':
      return 'warning';
    case 'paid':
      return 'default';
    default:
      return 'default';
  }
}

/**
 * Calculate trial usage percentage.
 */
export function calculateTrialProgress(
  usage: TrialUsage,
  pricing?: InstallPricing,
): { runsPercent: number | null; creditsPercent: number | null } {
  if (!pricing?.trial) {
    return { runsPercent: null, creditsPercent: null };
  }

  const runsPercent =
    pricing.trial.runsLimit !== undefined
      ? (usage.runsUsed / pricing.trial.runsLimit) * 100
      : null;

  const creditsPercent =
    pricing.trial.creditsLimitMinor !== undefined
      ? (usage.creditsUsedMinor / pricing.trial.creditsLimitMinor) * 100
      : null;

  return { runsPercent, creditsPercent };
}
