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

export interface HelperManifestInput {
  name: string;
  label?: string;
  description?: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'file' | 'json';
  required?: boolean;
  default?: unknown;
  ui?: {
    placeholder?: string;
    helper_text?: string;
  };
  // Type-specific fields
  multiline?: boolean;
  min_length?: number;
  max_length?: number;
  pattern?: { regex: string; message?: string };
  options?: Array<{ value: string; label?: string }>;
  min?: number;
  max?: number;
  step?: number;
  accept?: string[];
  max_size_mb?: number;
  schema_ref?: string;
}

export interface HelperManifestOutput {
  name: string;
  label?: string;
  description?: string;
  type: 'string' | 'number' | 'boolean' | 'file' | 'json';
  mime_type?: string;
  schema_ref?: string;
}

export interface HelperManifestPricing {
  model: 'per_run' | 'credit_bucket' | 'hybrid';
  amount_minor?: number;
  package_minor?: number;
  credits?: number;
  overage_minor?: number;
  base_minor?: number;
  per_run_minor?: number;
  currency?: string;
  platform_take_pct?: number;
}

export interface HelperManifestPermissions {
  slack?: { scopes: string[]; bot_user?: string };
  notion?: { capabilities: string[] };
  network?: { allow_domains: string[]; deny_domains?: string[] };
  connectors?: Array<{ name: string; scopes?: string[]; doc_url?: string }>;
  secrets?: Array<{ name: string; description?: string; optional?: boolean }>;
}

export interface HelperManifest {
  schema: 'ac.manifest.v1';
  name: string;
  version: string;
  description: string;
  long_description?: string;
  categories?: string[];
  surfaces: Array<'slack' | 'notion' | 'hosted' | 'embed' | 'api'>;
  owner_account_id: string;
  inputs?: HelperManifestInput[];
  outputs?: HelperManifestOutput[];
  permissions?: HelperManifestPermissions;
  pricing: HelperManifestPricing;
  resale?: {
    allowed?: boolean;
    min_price_minor?: number;
    currency?: string;
    policy_url?: string;
  };
  dependencies?: Array<{
    artifact: string;
    version: string;
    split_pct: number;
    required?: boolean;
  }>;
  guardrails?: {
    budgets?: { max_budget_minor?: number; currency?: string };
    data_classes?: string[];
    dry_run_supported?: boolean;
  };
  host_requirements?: {
    level?: 'L1' | 'L2' | 'L3';
    regions?: string[];
    runtime?: string;
    profile?: string;
  };
  receipt?: {
    redact?: string[];
    sample_url?: string;
  };
  onboarding?: {
    auto_install?: boolean;
    auto_install_surfaces?: string[];
    featured?: boolean;
    setup_instructions?: string;
    setup_url?: string;
  };
}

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
  manifest: HelperManifest;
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
  manifest: HelperManifest;
  draft?: boolean;
}

export interface CreateHelperResponse {
  helperId: string;
  version: string;
  status: 'draft' | 'published';
  createdAt: string;
}

export interface UpdateHelperRequest {
  manifest: HelperManifest;
  draft?: boolean;
}

export interface CreateVersionRequest {
  version: string;
  manifest: HelperManifest;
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
  const rawBaseUrl = typeof window !== 'undefined' 
    ? (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000')
    : (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000');
  return rawBaseUrl.replace(/\/$/, '').replace(/\/v1$/, '');
};

interface FetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

async function builderFetch<T>(
  path: string,
  options: FetchOptions = {},
): Promise<T> {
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
export async function listHelpers(
  tenantId: string,
  token: string,
): Promise<HelperSummary[]> {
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
  return builderFetch(`/helpers/${encodeURIComponent(helperId)}?tenantId=${encodeURIComponent(tenantId)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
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
  return builderFetch(`/helpers/${encodeURIComponent(helperId)}?tenantId=${encodeURIComponent(tenantId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: request,
  });
}

/**
 * Delete a helper and all its versions.
 */
export async function deleteHelper(
  helperId: string,
  tenantId: string,
  token: string,
): Promise<{ success: boolean }> {
  return builderFetch(`/helpers/${encodeURIComponent(helperId)}?tenantId=${encodeURIComponent(tenantId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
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
  return builderFetch(`/helpers/${encodeURIComponent(helperId)}/versions?tenantId=${encodeURIComponent(tenantId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: request,
  });
}

/**
 * List all versions of a helper.
 */
export async function listVersions(
  helperId: string,
  tenantId: string,
  token: string,
): Promise<HelperVersionSummary[]> {
  return builderFetch(`/helpers/${encodeURIComponent(helperId)}/versions?tenantId=${encodeURIComponent(tenantId)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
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
  
  const [major, minor, patch] = parts.map(Number);
  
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
): HelperManifest {
  return {
    schema: 'ac.manifest.v1',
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


