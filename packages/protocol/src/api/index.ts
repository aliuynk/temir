import { z } from 'zod';

import {
  CurrencyCodeSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
  HelperManifestSchema,
} from '../manifest';

/**
 * Run status values (API surface).
 */
export const RunStatusSchema = z.enum([
  'pending',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'refunded',
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

/**
 * Run error payload (API surface).
 */
export const RunErrorSchema = z.object({
  reason: z.string().optional(),
  message: z.string().optional(),
  retryable: z.boolean().optional(),
  details: z.record(z.unknown()).optional(),
});
export type RunError = z.infer<typeof RunErrorSchema>;

/**
 * Run event payload (API surface).
 */
export const RunEventSchema = z.object({
  eventId: NonEmptyStringSchema,
  runId: NonEmptyStringSchema,
  status: RunStatusSchema,
  detail: z.record(z.unknown()).nullable().optional(),
  createdAt: IsoDateTimeSchema,
});
export type RunEvent = z.infer<typeof RunEventSchema>;

/**
 * Receipt summary (API surface).
 */
export const ReceiptSummarySchema = z.object({
  receiptId: NonEmptyStringSchema,
  runId: NonEmptyStringSchema,
  hostId: NonEmptyStringSchema,
  createdAt: IsoDateTimeSchema,
  json: z.record(z.unknown()).optional(),
  pdfUrl: z.string().nullable().optional(),
});
export type ReceiptSummary = z.infer<typeof ReceiptSummarySchema>;
export type ReceiptSummaryDto = ReceiptSummary;

/**
 * Run response (used by createRun and getRun).
 */
export const RunResponseSchema = z.object({
  runId: NonEmptyStringSchema,
  hostId: z.string().nullable().optional(),
  status: RunStatusSchema,
  surface: z.string(),
  priceMinor: z.number().int(),
  platformCostMinor: z.number().int().optional(),
  currency: CurrencyCodeSchema.optional(),
  outputs: z.record(z.unknown()).optional(),
  receiptId: z.string().nullable().optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  receipt: ReceiptSummarySchema.optional(),
  events: z.array(RunEventSchema).optional(),
  error: RunErrorSchema.optional(),
});
export type RunResponse = z.infer<typeof RunResponseSchema>;

export const CreateRunResponseSchema = RunResponseSchema;
export type CreateRunResponseDto = z.infer<typeof CreateRunResponseSchema>;

export const GetRunResponseSchema = z.object({
  run: RunResponseSchema,
  receipt: ReceiptSummarySchema.nullable().optional(),
  events: z.array(RunEventSchema),
});
export type GetRunResponseDto = z.infer<typeof GetRunResponseSchema>;

/**
 * Catalog helper (API surface).
 */
export const CatalogHelperSchema = z.object({
  helperId: NonEmptyStringSchema,
  version: z.string(),
  manifest: HelperManifestSchema,
  createdAt: IsoDateTimeSchema.optional(),
});
export type CatalogHelper = z.infer<typeof CatalogHelperSchema>;
export type CatalogHelperDto = CatalogHelper;

/**
 * Hosted app (API surface).
 */
export const HostedAppSchema = z.object({
  hostedAppId: NonEmptyStringSchema,
  subdomain: z.string().optional().nullable(),
  installId: NonEmptyStringSchema,
  tenantId: NonEmptyStringSchema,
  helperId: NonEmptyStringSchema,
  helperVersion: z.string(),
  manifest: HelperManifestSchema,
  priceMinor: z.number().int(),
  currency: CurrencyCodeSchema.optional(),
  theme: z.record(z.unknown()).optional(),
  published: z.boolean().optional(),
});
export type HostedApp = z.infer<typeof HostedAppSchema>;
export type HostedAppDto = HostedApp;

// ─────────────────────────────────────────────────────────────────────────────
// Agent Interaction Events (Layer 1-3 API surface)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extended run status values including interaction states.
 */
export const AgentRunStatusSchema = z.enum([
  'pending',
  'running',
  'awaiting_interaction',
  'awaiting_sub_agent',
  'succeeded',
  'failed',
  'cancelled',
  'refunded',
]);
export type AgentRunStatus = z.infer<typeof AgentRunStatusSchema>;

/**
 * Interaction event — emitted when a run requests or receives interaction.
 */
export const InteractionEventSchema = z.object({
  eventId: NonEmptyStringSchema,
  runId: NonEmptyStringSchema,
  type: z.enum([
    'interaction_requested',
    'interaction_responded',
    'interaction_timeout',
    'interaction_skipped',
  ]),
  interactionId: NonEmptyStringSchema,
  interactionName: NonEmptyStringSchema,
  prompt: z.string().optional(),
  inputs: z.array(z.record(z.unknown())).optional(),
  response: z.record(z.unknown()).optional(),
  responderType: z.enum(['human', 'agent']).optional(),
  responderId: z.string().optional(),
  priority: z.enum(['low', 'normal', 'high', 'critical']).optional(),
  deadline: IsoDateTimeSchema.optional(),
  createdAt: IsoDateTimeSchema,
});
export type InteractionEvent = z.infer<typeof InteractionEventSchema>;

/**
 * Sub-agent event — emitted for agent-to-agent delegation lifecycle.
 */
export const SubAgentEventSchema = z.object({
  eventId: NonEmptyStringSchema,
  parentRunId: NonEmptyStringSchema,
  childRunId: NonEmptyStringSchema.optional(),
  runGroupId: NonEmptyStringSchema,
  type: z.enum([
    'sub_agent_requested',
    'sub_agent_started',
    'sub_agent_succeeded',
    'sub_agent_failed',
    'sub_agent_timeout',
    'negotiation_started',
    'negotiation_completed',
  ]),
  targetHelperId: NonEmptyStringSchema,
  depth: z.number().int().min(1),
  budgetMinor: z.number().int().min(0).optional(),
  costMinor: z.number().int().min(0).optional(),
  detail: z.record(z.unknown()).optional(),
  createdAt: IsoDateTimeSchema,
});
export type SubAgentEvent = z.infer<typeof SubAgentEventSchema>;

/**
 * Extended run response with agent evolution fields.
 */
export const AgentRunResponseSchema = RunResponseSchema.extend({
  status: AgentRunStatusSchema,
  parentRunId: z.string().nullable().optional(),
  runGroupId: z.string().nullable().optional(),
  runDepth: z.number().int().min(0).optional(),
  activeInteraction: InteractionEventSchema.nullable().optional(),
  subAgentRuns: z
    .array(
      z.object({
        runId: NonEmptyStringSchema,
        helperId: NonEmptyStringSchema,
        status: AgentRunStatusSchema,
        costMinor: z.number().int().min(0).optional(),
      }),
    )
    .optional(),
  interactionCount: z.number().int().min(0).optional(),
  memoryContextTokens: z.number().int().min(0).optional(),
});
export type AgentRunResponse = z.infer<typeof AgentRunResponseSchema>;
export type AgentRunResponseDto = AgentRunResponse;
