/**
 * Builder API Client
 *
 * Provides typed API functions for helper creation and management.
 * These functions are manually defined until the OpenAPI spec is updated
 * to include builder endpoints.
 */

// ============================================================================
// Types
// ============================================================================

import type { HelperManifest, HelperManifestInput as HelperManifestDraft } from '@temir/types';

/**
 * Manifest input field definition (discriminated union).
 *
 * This matches the `ManifestInputSchema` in `@temir/schemas` via `@temir/types`,
 * enabling correct narrowing (e.g. `Extract<..., { type: 'string' }>`).
 */
export type HelperManifestInput = HelperManifest['inputs'][number];

/**
 * Manifest output field definition (discriminated union).
 */
export type HelperManifestOutput = HelperManifest['outputs'][number];

/**
 * Manifest pricing block (discriminated union).
 */
export type HelperManifestPricing = HelperManifest['pricing'];

/**
 * Manifest permissions block.
 */
export type HelperManifestPermissions = HelperManifest['permissions'];

export interface HelperSummary {
  helperId: string;
  ownerTenantId: string;
  latestVersion: string | null;
  draftVersion: string | null;
  name: string;
  description: string;
  categories: string[];
  surfaces: string[];
  createdAt: string;
  updatedAt: string;
}

export interface HelperVersionSummary {
  helperId: string;
  version: string;
  status: 'draft' | 'published' | 'deprecated';
  manifest: HelperManifestDraft;
  createdAt: string;
  publishedAt: string | null;
}

export interface HelperDetail {
  helperId: string;
  ownerTenantId: string;
  latestVersion: HelperVersionSummary | null;
  draftVersion: HelperVersionSummary | null;
  versions: HelperVersionSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateHelperRequest {
  helperId: string;
  tenantId: string;
  manifest: HelperManifestDraft;
  draft?: boolean;
}

export interface CreateHelperResponse {
  helperId: string;
  version: string;
  status: 'draft' | 'published';
  createdAt: string;
}

export interface UpdateHelperRequest {
  manifest: HelperManifestDraft;
  draft?: boolean;
}

export interface CreateVersionRequest {
  version: string;
  manifest: HelperManifestDraft;
  publish?: boolean;
}

export interface PublishResponse {
  helperId: string;
  version: string;
  publishedAt: string;
}

export interface ManifestValidationError {
  path: string;
  code: string;
  message: string;
}

export interface ManifestValidationWarning {
  path: string;
  code: string;
  message: string;
  suggestion?: string;
}

export interface ManifestValidationResult {
  valid: boolean;
  errors: ManifestValidationError[];
  warnings: ManifestValidationWarning[];
}

// ============================================================================
// API Client Configuration
// ============================================================================

const getBaseUrl = (): string => {
  const rawBaseUrl =
    typeof window !== 'undefined'
      ? (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000')
      : (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000');
  return rawBaseUrl.replace(/\/$/, '').replace(/\/v1$/, '');
};

interface FetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

async function builderFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const url = `${getBaseUrl()}/v1/builder${path}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    const contentType = response.headers.get('content-type');
    if (contentType?.includes('application/json')) {
      const json = await response.json();
      const errorMessage = json.message || json.error || JSON.stringify(json);
      throw new Error(errorMessage);
    }
    throw new Error(`Request failed with status ${response.status}`);
  }

  return response.json();
}

// ============================================================================
// API Functions
// ============================================================================

/**
 * Create a new helper.
 */
export async function createHelper(
  request: CreateHelperRequest,
  token: string,
): Promise<CreateHelperResponse> {
  return builderFetch('/helpers', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: request,
  });
}

/**
 * List all helpers owned by a tenant.
 */
export async function listHelpers(tenantId: string, token: string): Promise<HelperSummary[]> {
  return builderFetch(`/helpers?tenantId=${encodeURIComponent(tenantId)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}

/**
 * Get detailed information about a helper.
 */
export async function getHelper(
  helperId: string,
  tenantId: string,
  token: string,
): Promise<HelperDetail> {
  return builderFetch(
    `/helpers/${encodeURIComponent(helperId)}?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

/**
 * Update a helper's manifest.
 */
export async function updateHelper(
  helperId: string,
  tenantId: string,
  request: UpdateHelperRequest,
  token: string,
): Promise<HelperVersionSummary> {
  return builderFetch(
    `/helpers/${encodeURIComponent(helperId)}?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: request,
    },
  );
}

/**
 * Delete a helper and all its versions.
 */
export async function deleteHelper(
  helperId: string,
  tenantId: string,
  token: string,
): Promise<{ success: boolean }> {
  return builderFetch(
    `/helpers/${encodeURIComponent(helperId)}?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

/**
 * Create a new version of a helper.
 */
export async function createVersion(
  helperId: string,
  tenantId: string,
  request: CreateVersionRequest,
  token: string,
): Promise<HelperVersionSummary> {
  return builderFetch(
    `/helpers/${encodeURIComponent(helperId)}/versions?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: request,
    },
  );
}

/**
 * List all versions of a helper.
 */
export async function listVersions(
  helperId: string,
  tenantId: string,
  token: string,
): Promise<HelperVersionSummary[]> {
  return builderFetch(
    `/helpers/${encodeURIComponent(helperId)}/versions?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

/**
 * Get a specific version of a helper.
 */
export async function getVersion(
  helperId: string,
  version: string,
  tenantId: string,
  token: string,
): Promise<HelperVersionSummary> {
  return builderFetch(
    `/helpers/${encodeURIComponent(helperId)}/versions/${encodeURIComponent(version)}?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

/**
 * Publish a helper version.
 */
export async function publishVersion(
  helperId: string,
  version: string,
  tenantId: string,
  token: string,
): Promise<PublishResponse> {
  return builderFetch(
    `/helpers/${encodeURIComponent(helperId)}/versions/${encodeURIComponent(version)}/publish?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {},
    },
  );
}

/**
 * Deprecate a helper version.
 */
export async function deprecateVersion(
  helperId: string,
  version: string,
  tenantId: string,
  token: string,
): Promise<{ success: boolean }> {
  return builderFetch(
    `/helpers/${encodeURIComponent(helperId)}/versions/${encodeURIComponent(version)}/deprecate?tenantId=${encodeURIComponent(tenantId)}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {},
    },
  );
}

/**
 * Validate a manifest without creating a helper.
 */
export async function validateManifest(
  manifest: Record<string, unknown>,
  token: string,
): Promise<ManifestValidationResult> {
  return builderFetch('/validate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: { manifest },
  });
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Generate a helper ID from a name.
 */
export function generateHelperId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Increment a semver version string.
 */
export function incrementVersion(
  version: string,
  type: 'major' | 'minor' | 'patch' = 'patch',
): string {
  const parts = version.split('.');
  if (parts.length !== 3) {
    return '1.0.0';
  }

  const [majorRaw, minorRaw, patchRaw] = parts;
  const major = Number(majorRaw);
  const minor = Number(minorRaw);
  const patch = Number(patchRaw);

  if (![major, minor, patch].every(Number.isFinite)) {
    return '1.0.0';
  }

  switch (type) {
    case 'major':
      return `${major + 1}.0.0`;
    case 'minor':
      return `${major}.${minor + 1}.0`;
    case 'patch':
    default:
      return `${major}.${minor}.${patch + 1}`;
  }
}

/**
 * Create a default manifest template.
 */
export function createDefaultManifest(
  helperId: string,
  ownerAccountId: string,
): HelperManifestDraft {
  return {
    schema: 'temir.manifest.v1',
    name: helperId,
    version: '0.1.0',
    description: '',
    surfaces: ['api'],
    owner_account_id: ownerAccountId,
    inputs: [],
    outputs: [],
    pricing: {
      model: 'per_run',
      amount_minor: 10, // $0.10 default
      currency: 'USD',
      platform_take_pct: 20,
    },
    host_requirements: {
      level: 'L1',
    },
  };
}
