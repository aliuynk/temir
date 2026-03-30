import type { RunStatus } from './run-status';

export interface Run {
  runId: string;
  tenantId: string;
  installId: string;
  helperId: string;
  helperVersion: string;
  surface: string;
  status: RunStatus;
  priceMinor: number;
  currency: string;
  platformCostMinor: number;
  integrationKeyId: string | null;
  inputs: Record<string, unknown>;
  policySnapshot: Record<string, unknown> | null;
  error: Record<string, unknown> | null;
  outputs: Record<string, unknown>;
  receiptId: string | null;
  hostId: string | null;
  parentRunId: string | null;
  runGroupId: string | null;
  runDepth: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface RunEvent {
  eventId: string;
  runId: string;
  status: RunStatus;
  detail: Record<string, unknown> | null;
  createdAt: Date;
}
