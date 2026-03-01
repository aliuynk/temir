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
  status: string;
  visibility: string;
  updated_at: ColumnType<Date, Date | undefined, Date>;
  created_at: Date;
}

export interface HelperVersionsTable {
  helper_id: string;
  version: string;
  manifest: unknown;
  status: string;
  published_at: Date | null;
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
  integration_key_id: string | null;
  error: unknown | null;
  policy_snapshot: unknown | null;
  outputs: unknown;
  receipt_id: string | null;
  host_id: string | null;
  parent_run_id: string | null;
  run_group_id: string | null;
  run_depth: number;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

export interface IntegrationKeysTable {
  integration_key_id: string;
  tenant_id: string;
  name: string;
  token_hash: string;
  token_prefix: string;
  actor_id: string;
  allowed_helper_ids: string[];
  daily_budget_minor: number | null;
  currency: string;
  status: 'active' | 'revoked';
  created_by_user_id: string;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
  revoked_at: Date | null;
  last_used_at: Date | null;
  expires_at: Date | null;
  metadata: ColumnType<unknown, unknown | undefined, unknown>;
}

export interface IntegrationKeyDailyUsageTable {
  integration_key_id: string;
  day: ColumnType<string, string, string>;
  spent_minor: number;
  currency: string;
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
 * Execution hosts registry (platform and BYOH).
 */
export interface HostsTable {
  host_id: string;
  name: string;
  endpoint: string;
  public_key: string | null;
  attestation_level: string | null;
  regions: string[];
  capabilities: string[];
  status: string;
  last_heartbeat_at: Date | null;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
  metadata: ColumnType<unknown, unknown | undefined, unknown>;
}

/**
 * Persisted Kubernetes job execution tracking.
 *
 * NOTE: This is a control-plane table (app_control.host_jobs). It is intentionally
 * minimal and focuses on the columns the API reads/writes.
 */
export interface HostJobsTable {
  job_id: string;
  run_id: string;
  host_id: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';

  tenant_id: string | null;
  builder_tenant_id: string | null;
  helper_id: string | null;
  helper_version: string | null;
  profile: string | null;
  image: string | null;

  k8s_job_name: string | null;
  k8s_job_uid: string | null;
  k8s_namespace: string | null;
  k8s_pod_name: string | null;
  k8s_node_name: string | null;

  started_at: Date | null;
  completed_at: Date | null;
  duration_ms: number | null;
  platform_cost_minor: number | null;

  exit_code: number | null;
  error_message: string | null;
  error_details: unknown | null;

  outputs: unknown | null;
  resource_usage: ColumnType<unknown, unknown | undefined, unknown>;

  outputs_artifact_bucket: string | null;
  outputs_artifact_key: string | null;
  outputs_artifact_content_type: string | null;
  outputs_artifact_size_bytes: number | null;
  outputs_artifact_sha256: string | null;
  outputs_artifact_signature_alg: string | null;
  outputs_artifact_signature_kid: string | null;
  outputs_artifact_signature_jws: string | null;

  cleanup_started_at: Date | null;
  cleanup_completed_at: Date | null;
  cleanup_error: string | null;

  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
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

// ─────────────────────────────────────────────────────────────────────────────
// Agent Evolution Tables (V21)
// ─────────────────────────────────────────────────────────────────────────────

export type InteractionStatus = 'pending' | 'responded' | 'timed_out' | 'skipped';

export interface RunInteractionsTable {
  interaction_id: string;
  run_id: string;
  tenant_id: string;
  interaction_name: string;
  status: InteractionStatus;
  prompt: string | null;
  context: unknown | null;
  inputs_schema: unknown;
  dynamic_options: unknown | null;
  response_data: unknown | null;
  response_action: 'respond' | 'skip' | 'abort' | null;
  responder_type: 'human' | 'agent' | null;
  responder_id: string | null;
  priority: 'low' | 'normal' | 'high' | 'critical';
  requires_approval: boolean;
  sequence: number;
  deadline: ColumnType<Date, Date, never>;
  created_at: ColumnType<Date, Date | undefined, never>;
  responded_at: Date | null;
}

export type NegotiationStatus = 'proposing' | 'countering' | 'accepted' | 'rejected' | 'timed_out';

export interface AgentNegotiationsTable {
  negotiation_id: string;
  parent_run_id: string;
  target_helper_id: string;
  status: NegotiationStatus;
  rounds: number;
  terms: unknown | null;
  created_at: ColumnType<Date, Date | undefined, never>;
  resolved_at: Date | null;
}

export type MemoryScope = 'global' | 'tenant' | 'user' | 'session';

export interface AgentMemoriesTable {
  entry_id: string;
  helper_id: string;
  namespace: string;
  scope: MemoryScope;
  scope_id: string;
  key: string;
  value: unknown;
  source_run_id: string | null;
  confidence: number | null;
  created_at: ColumnType<Date, Date | undefined, never>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
  expires_at: Date | null;
}

export type FeedbackType = 'rating' | 'thumbs' | 'text' | 'correction';

export interface RunFeedbackTable {
  feedback_id: string;
  run_id: string;
  helper_id: string;
  tenant_id: string;
  actor_id: string;
  type: FeedbackType;
  rating: number | null;
  thumbs: 'up' | 'down' | null;
  text_content: string | null;
  corrections: unknown | null;
  created_at: ColumnType<Date, Date | undefined, never>;
}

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
  hosts: HostsTable;
  host_jobs: HostJobsTable;
  integration_keys: IntegrationKeysTable;
  integration_key_daily_usage: IntegrationKeyDailyUsageTable;
  user_tenants: UserTenantsTable;
  tenant_invitations: TenantInvitationsTable;
  slack_installations: SlackInstallationsTable;
  slack_helper_installs: SlackHelperInstallsTable;
  slack_events: SlackEventsTable;
  uploads: UploadsTable;
  run_outputs: RunOutputsTable;
  run_interactions: RunInteractionsTable;
  agent_negotiations: AgentNegotiationsTable;
  agent_memories: AgentMemoriesTable;
  run_feedback: RunFeedbackTable;
}
