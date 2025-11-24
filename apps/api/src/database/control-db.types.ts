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
  created_at: Date;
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
}
