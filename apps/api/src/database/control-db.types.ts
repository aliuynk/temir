import type { ColumnType } from 'kysely';

import type { RunStatus } from '../modules/runs/domain/run-status';

/**
 * Kysely table definitions for the app_control database.
 *
 * These types intentionally model only the core columns we read/write from the
 * API. Defaults, constraints, and full schema remain owned by Flyway SQL
 * migrations under db/migrations.
 */

export interface TenantsTable {
  tenant_id: string;
  name: string;
  created_at: ColumnType<Date, Date | undefined, never>;
}

export interface HelpersTable {
  helper_id: string;
  owner_tenant_id: string | null;
  created_at: Date;
}

export interface HelperVersionsTable {
  helper_id: string;
  version: string;
  manifest: unknown;
  created_at: Date;
}

export interface InstallsTable {
  install_id: string;
  tenant_id: string;
  helper_id: string;
  surface: string;
  // Defaults are applied in SQL (V14__install_pricing.sql); mark insert types optional so DB defaults are used.
  install_pricing: ColumnType<unknown, unknown | undefined, unknown>;
  trial_runs_used: ColumnType<number, number | undefined, number>;
  trial_credits_used_minor: ColumnType<number, number | undefined, number>;
  created_at: ColumnType<Date, Date | undefined, never>;
}

export interface HostedAppsTable {
  hosted_app_id: string;
  install_id: string;
  tenant_id: string;
  helper_id: string;
  subdomain: string | null;
  custom_domain: string | null;
  theme: unknown;
  price_minor: number;
  currency: string;
  published: boolean;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
  deleted_at: Date | null;
}

export interface RunsTable {
  run_id: string;
  tenant_id: string;
  install_id: string;
  helper_id: string;
  helper_version: string;
  surface: string;
  status: RunStatus;
  price_minor: number;
  currency: string;
  inputs: unknown;
  platform_cost_minor: number;
  error: unknown | null;
  policy_snapshot: unknown | null;
  outputs: unknown;
  receipt_id: string | null;
  host_id: string | null;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

export interface RunEventsTable {
  event_id: ColumnType<string, string | undefined, never>;
  run_id: string;
  status: RunStatus;
  detail: unknown | null;
  created_at: ColumnType<Date, Date | undefined, never>;
}

export interface ReceiptsTable {
  receipt_id: ColumnType<string, string | undefined, never>;
  run_id: string;
  host_id: string;
  json: unknown;
  pdf_url: string | null;
  signature_alg: string | null;
  signature_kid: string | null;
  signature_jws: string | null;
  created_at: ColumnType<Date, Date | undefined, never>;
}

export interface RefundsTable {
  refund_id: ColumnType<string, string | undefined, never>;
  run_id: string;
  amount_minor: number;
  currency: string;
  reason: string | null;
  status: string;
  idempotency_key: string | null;
  metadata: unknown;
  created_at: ColumnType<Date, Date | undefined, never>;
  processed_at: Date | null;
}

/**
 * User-tenant membership for multi-tenancy isolation.
 * Each user can belong to multiple tenants with different roles.
 */
export interface UserTenantsTable {
  user_id: string;
  tenant_id: string;
  role: 'owner' | 'admin' | 'member' | 'viewer';
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

export type TenantRole = UserTenantsTable['role'];

/**
 * Slack workspace installations.
 * Each row represents a Slack app installation in a workspace.
 */
export interface SlackInstallationsTable {
  slack_installation_id: string;
  team_id: string;
  team_name: string;
  bot_user_id: string;
  bot_access_token: string;
  installed_by_user_id: string;
  app_id: string;
  scopes: string[];
  tenant_id: string;
  is_active: boolean;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

/**
 * Helpers installed in Slack workspaces.
 * Links helpers to Slack installations with optional slash commands.
 */
export interface SlackHelperInstallsTable {
  slack_helper_install_id: string;
  slack_installation_id: string;
  install_id: string;
  helper_id: string;
  slash_command: string | null;
  default_channel_id: string | null;
  is_default: boolean;
  is_active: boolean;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

/**
 * Slack event audit log.
 */
export interface SlackEventsTable {
  event_id: ColumnType<string, string | undefined, never>;
  team_id: string;
  event_type: string;
  event_ts: string | null;
  payload: unknown;
  status: 'received' | 'processing' | 'completed' | 'failed';
  error_message: string | null;
  run_id: string | null;
  created_at: ColumnType<Date, Date | undefined, never>;
}

export type SlackEventStatus = SlackEventsTable['status'];

/**
 * File uploads for helper inputs.
 * Supports presigned URL workflow with direct S3 upload.
 */
export interface UploadsTable {
  upload_id: string;
  tenant_id: string;
  created_by_user_id: string | null;
  filename: string;
  mime_type: string;
  size_bytes: number;
  storage_bucket: string;
  storage_key: string;
  storage_region: string | null;
  sha256_hash: string | null;
  status: 'pending' | 'uploading' | 'ready' | 'expired' | 'deleted';
  run_id: string | null;
  input_name: string | null;
  presign_expires_at: Date;
  created_at: ColumnType<Date, Date | undefined, never>;
  confirmed_at: Date | null;
  deleted_at: Date | null;
}

export type UploadStatus = UploadsTable['status'];

/**
 * File outputs produced by runs.
 */
export interface RunOutputsTable {
  run_output_id: string;
  run_id: string;
  output_name: string;
  filename: string;
  mime_type: string;
  size_bytes: number | null;
  storage_bucket: string;
  storage_key: string;
  sha256_hash: string | null;
  created_at: ColumnType<Date, Date | undefined, never>;
}

/**
 * Tenant invitations for onboarding new members.
 */
export interface TenantInvitationsTable {
  invite_id: string;
  tenant_id: string;
  email: string;
  role: TenantRole;
  token_hash: string;
  invited_by_user_id: string;
  message: string | null;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  expires_at: Date;
  accepted_by_user_id: string | null;
  accepted_at: Date | null;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

export type InviteStatus = TenantInvitationsTable['status'];

export interface AppControlDatabase {
  tenants: TenantsTable;
  helpers: HelpersTable;
  helper_versions: HelperVersionsTable;
  installs: InstallsTable;
  hosted_apps: HostedAppsTable;
  runs: RunsTable;
  run_events: RunEventsTable;
  receipts: ReceiptsTable;
  refunds: RefundsTable;
  user_tenants: UserTenantsTable;
  tenant_invitations: TenantInvitationsTable;
  slack_installations: SlackInstallationsTable;
  slack_helper_installs: SlackHelperInstallsTable;
  slack_events: SlackEventsTable;
  uploads: UploadsTable;
  run_outputs: RunOutputsTable;
}
