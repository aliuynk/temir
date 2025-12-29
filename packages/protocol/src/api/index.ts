import { z } from 'zod';

import {
  CurrencyCodeSchema,
  IsoDateTimeSchema,
  NonEmptyStringSchema,
  type HelperManifest,
  HelperManifestSchema,
} from '../manifest/index.js';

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

/**
 * Helper manifest type re-export for convenience.
 */
export type { HelperManifest };
