/**
 * Slack Integration API Client
 *
 * Provides typed functions for interacting with the Slack integration endpoints.
 * Handles OAuth flow initiation, installation management, and helper configuration.
 *
 * @module @temir/api-client/slack
 */

import { customFetch } from './custom-fetch';
const TENANT_HEADER = 'x-temir-tenant-id';

const getTenantHeaders = (
  token: string,
  tenantId: string,
  includeJsonContentType: boolean = false,
): Record<string, string> => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    [TENANT_HEADER]: tenantId,
  };

  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }

  return headers;
};

// =============================================================================
// Types
// =============================================================================

/**
 * Slack workspace installation details.
 */
export interface SlackInstallation {
  /** Internal installation ID */
  slackInstallationId: string;
  /** Slack workspace ID */
  teamId: string;
  /** Slack workspace name */
  teamName: string;
  /** Slack app ID */
  appId: string;
  /** Granted OAuth scopes */
  scopes: string[];
  /** Whether installation is active */
  isActive: boolean;
  /** ISO 8601 timestamp */
  createdAt: string;
}

/**
 * Detailed installation with configured helpers.
 */
export interface SlackInstallationDetails extends SlackInstallation {
  /** Helpers configured for this installation */
  helpers: SlackHelperConfig[];
}

/**
 * Helper configuration for a Slack installation.
 */
export interface SlackHelperConfig {
  /** Internal helper install ID */
  slackHelperInstallId: string;
  /** Helper ID */
  helperId: string;
  /** Slash command (without leading /) */
  slashCommand: string | null;
  /** Default channel for responses */
  defaultChannelId: string | null;
  /** Whether this is the default helper for the workspace */
  isDefault: boolean;
  /** Whether this configuration is active */
  isActive: boolean;
}

/**
 * Request to configure a helper for Slack.
 */
export interface ConfigureSlackHelperRequest {
  /** Helper ID to configure */
  helperId: string;
  /** Slash command (without leading /) */
  slashCommand?: string;
  /** Default channel ID for responses */
  defaultChannelId?: string;
  /** Set as default helper for workspace */
  isDefault?: boolean;
}

/**
 * Request to update helper configuration.
 */
export interface UpdateSlackHelperRequest {
  /** Slash command (without leading /) */
  slashCommand?: string;
  /** Default channel ID for responses */
  defaultChannelId?: string;
  /** Set as default helper for workspace */
  isDefault?: boolean;
}

/**
 * List installations response.
 */
export interface ListInstallationsResponse {
  installations: SlackInstallation[];
}

/**
 * Get installation details response.
 */
export interface GetInstallationResponse {
  installation: SlackInstallation;
  helpers: SlackHelperConfig[];
}

/**
 * OAuth initialization response.
 */
export interface SlackOAuthInitResponse {
  /** Authorization URL to redirect user to */
  authUrl: string;
}

/**
 * Slack event from audit log.
 */
export interface SlackEvent {
  eventId: string;
  teamId: string;
  eventType: string;
  status: 'received' | 'processing' | 'completed' | 'failed';
  runId: string | null;
  errorMessage: string | null;
  createdAt: string;
}

/**
 * Helper availability for Slack.
 */
export interface SlackAvailableHelper {
  helperId: string;
  name: string;
  description: string;
  version: string;
  surfaces: string[];
  /** Whether already configured for this installation */
  isConfigured: boolean;
  /** Current slash command if configured */
  currentCommand: string | null;
}

// =============================================================================
// API Functions
// =============================================================================

/**
 * Get the OAuth authorization URL for Slack app installation.
 *
 * The returned URL should be used to redirect the user to Slack's OAuth flow.
 * After authorization, Slack will redirect back to the callback URL.
 *
 * @param token - Authentication token
 * @returns Authorization URL
 */
export async function getSlackOAuthUrl(token: string): Promise<string> {
  // The actual endpoint redirects, so we need to use a different approach
  // We'll construct the URL client-side based on environment config
  const rawApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000';
  const apiBaseUrl = rawApiBaseUrl.replace(/\/$/, '').replace(/\/v1$/, '');
  return `${apiBaseUrl}/v1/slack/oauth/authorize`;
}

/**
 * List all Slack installations for the current tenant.
 *
 * @param token - Authentication token
 * @param tenantId - Current tenant ID
 * @returns List of installations
 */
export async function listSlackInstallations(
  token: string,
  tenantId: string,
): Promise<ListInstallationsResponse> {
  return customFetch<ListInstallationsResponse>('/v1/slack/installations', {
    method: 'GET',
    headers: getTenantHeaders(token, tenantId),
  });
}

/**
 * Get details of a specific Slack installation including configured helpers.
 *
 * @param installationId - Slack installation ID
 * @param token - Authentication token
 * @param tenantId - Current tenant ID
 * @returns Installation details with helpers
 */
export async function getSlackInstallation(
  installationId: string,
  token: string,
  tenantId: string,
): Promise<GetInstallationResponse> {
  return customFetch<GetInstallationResponse>(`/v1/slack/installations/${installationId}`, {
    method: 'GET',
    headers: getTenantHeaders(token, tenantId),
  });
}

/**
 * Configure a helper for a Slack installation.
 *
 * @param installationId - Slack installation ID
 * @param request - Helper configuration
 * @param token - Authentication token
 * @param tenantId - Current tenant ID
 * @returns Configured helper details
 */
export async function configureSlackHelper(
  installationId: string,
  request: ConfigureSlackHelperRequest,
  token: string,
  tenantId: string,
): Promise<SlackHelperConfig> {
  return customFetch<SlackHelperConfig>(`/v1/slack/installations/${installationId}/helpers`, {
    method: 'POST',
    headers: getTenantHeaders(token, tenantId, true),
    body: JSON.stringify(request),
  });
}

/**
 * Update a helper's Slack configuration.
 *
 * @param installationId - Slack installation ID
 * @param helperInstallId - Slack helper install ID
 * @param request - Updated configuration
 * @param token - Authentication token
 * @param tenantId - Current tenant ID
 * @returns Updated helper configuration
 */
export async function updateSlackHelper(
  installationId: string,
  helperInstallId: string,
  request: UpdateSlackHelperRequest,
  token: string,
  tenantId: string,
): Promise<SlackHelperConfig> {
  return customFetch<SlackHelperConfig>(
    `/v1/slack/installations/${installationId}/helpers/${helperInstallId}`,
    {
      method: 'PUT',
      headers: getTenantHeaders(token, tenantId, true),
      body: JSON.stringify(request),
    },
  );
}

/**
 * Remove a helper from a Slack installation.
 *
 * @param installationId - Slack installation ID
 * @param helperInstallId - Slack helper install ID
 * @param token - Authentication token
 * @param tenantId - Current tenant ID
 */
export async function removeSlackHelper(
  installationId: string,
  helperInstallId: string,
  token: string,
  tenantId: string,
): Promise<{ success: boolean }> {
  return customFetch<{ success: boolean }>(
    `/v1/slack/installations/${installationId}/helpers/${helperInstallId}`,
    {
      method: 'DELETE',
      headers: getTenantHeaders(token, tenantId),
    },
  );
}

/**
 * Disconnect (deactivate) a Slack installation.
 *
 * This does not uninstall the Slack app from the workspace.
 * Users can reinstall later to reconnect.
 *
 * @param installationId - Slack installation ID
 * @param token - Authentication token
 * @param tenantId - Current tenant ID
 */
export async function disconnectSlackInstallation(
  installationId: string,
  token: string,
  tenantId: string,
): Promise<{ success: boolean }> {
  return customFetch<{ success: boolean }>(`/v1/slack/installations/${installationId}`, {
    method: 'DELETE',
    headers: getTenantHeaders(token, tenantId),
  });
}

// =============================================================================
// Utility Functions
// =============================================================================

/**
 * Format a slash command for display (adds leading /).
 */
export function formatSlashCommand(command: string | null): string {
  if (!command) return '';
  return command.startsWith('/') ? command : `/${command}`;
}

/**
 * Normalize a slash command (removes leading /).
 */
export function normalizeSlashCommand(command: string): string {
  return command.replace(/^\//, '').toLowerCase().trim();
}

/**
 * Validate a slash command format.
 */
export function isValidSlashCommand(command: string): boolean {
  const normalized = normalizeSlashCommand(command);
  // Must be 1-32 characters, alphanumeric with underscores/hyphens
  return /^[a-z0-9_-]{1,32}$/.test(normalized);
}

/**
 * Get Slack workspace icon URL.
 * Slack doesn't provide icons via API, so we use a placeholder.
 */
export function getWorkspaceIconUrl(teamId: string): string {
  // In production, you might fetch this from Slack's team.info API
  // For now, return a generic Slack icon
  return `https://api.dicebear.com/7.x/initials/svg?seed=${teamId}&backgroundColor=4A154B`;
}

/**
 * Check if a helper supports Slack surface.
 */
export function helperSupportsSlack(surfaces: string[]): boolean {
  return surfaces.includes('slack');
}
