import { z } from 'zod';
import {
  CurrencyCodeSchema,
  IsoDateTimeSchema,
  MinorCurrencySchema,
  NonEmptyStringSchema,
} from '../manifest';

// ─────────────────────────────────────────────────────────────────────────────
// Live Receipt Stream — Cost Events
//
// Real-time cost events streamed to users during orchestration.
// Every model invocation, every token, every second of compute produces
// a cost event that feeds the live receipt UI and enables budget enforcement.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Identifies which model/helper generated a cost.
 */
export const CostSourceSchema = z.object({
  model_id: NonEmptyStringSchema,
  model_name: z.string().optional(),
  helper_id: NonEmptyStringSchema.optional(),
  builder_id: NonEmptyStringSchema.optional(),
  builder_name: z.string().optional(),
  invocation_id: NonEmptyStringSchema,
});
export type CostSource = z.infer<typeof CostSourceSchema>;

/**
 * A single cost line item for granular breakdown.
 */
export const CostLineItemSchema = z.object({
  resource: NonEmptyStringSchema,
  quantity: z.number().min(0),
  unit_label: NonEmptyStringSchema,
  unit_cost_minor: z.number().min(0),
  total_minor: MinorCurrencySchema,
});
export type CostLineItem = z.infer<typeof CostLineItemSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Cost Event Types
// ─────────────────────────────────────────────────────────────────────────────

export const CostSessionStartedSchema = z.object({
  type: z.literal('cost_session_started'),
  timestamp: IsoDateTimeSchema,
  run_id: NonEmptyStringSchema,
  run_group_id: NonEmptyStringSchema.optional(),
  estimated_total_minor: MinorCurrencySchema,
  budget_ceiling_minor: MinorCurrencySchema,
  currency: CurrencyCodeSchema.default('USD'),
});
export type CostSessionStarted = z.infer<typeof CostSessionStartedSchema>;

export const CostEstimateSchema = z.object({
  type: z.literal('cost_estimate'),
  timestamp: IsoDateTimeSchema,
  model_id: NonEmptyStringSchema,
  estimated_cost_minor: MinorCurrencySchema,
  confidence: z.enum(['low', 'medium', 'high']),
  breakdown: z.array(CostLineItemSchema).optional(),
});
export type CostEstimate = z.infer<typeof CostEstimateSchema>;

export const CostTickSchema = z.object({
  type: z.literal('cost_tick'),
  timestamp: IsoDateTimeSchema,
  source: CostSourceSchema,
  /** Total cost across all sources for this run. */
  cumulative_minor: MinorCurrencySchema,
  /** Cost delta since the previous tick. */
  delta_minor: MinorCurrencySchema,
  /** Cost for this source only. */
  source_minor: MinorCurrencySchema,
  /** Resource being consumed (e.g., "tokens_output", "compute_seconds"). */
  resource: NonEmptyStringSchema.optional(),
  /** Quantity consumed. */
  quantity: z.number().min(0).optional(),
});
export type CostTick = z.infer<typeof CostTickSchema>;

export const CostMilestoneSchema = z.object({
  type: z.literal('cost_milestone'),
  timestamp: IsoDateTimeSchema,
  source: CostSourceSchema,
  event: z.enum([
    'invocation_started',
    'invocation_completed',
    'invocation_failed',
    'invocation_cancelled',
  ]),
  cost_minor: MinorCurrencySchema,
  duration_ms: z.number().int().min(0).optional(),
  receipt_fragment_id: NonEmptyStringSchema.optional(),
});
export type CostMilestone = z.infer<typeof CostMilestoneSchema>;

export const CostWarningSchema = z.object({
  type: z.literal('cost_warning'),
  timestamp: IsoDateTimeSchema,
  warning_type: z.enum([
    'approaching_budget',
    'exceeding_estimate',
    'high_burn_rate',
    'budget_exceeded',
  ]),
  message: z.string(),
  current_minor: MinorCurrencySchema,
  threshold_minor: MinorCurrencySchema,
  suggested_action: z.enum(['continue', 'pause', 'cancel']).optional(),
});
export type CostWarning = z.infer<typeof CostWarningSchema>;

export const CostSessionCompletedSchema = z.object({
  type: z.literal('cost_session_completed'),
  timestamp: IsoDateTimeSchema,
  run_id: NonEmptyStringSchema,
  total_cost_minor: MinorCurrencySchema,
  currency: CurrencyCodeSchema.default('USD'),
  breakdown: z.array(z.object({
    model_id: NonEmptyStringSchema,
    model_name: z.string().optional(),
    helper_id: NonEmptyStringSchema.optional(),
    builder_id: NonEmptyStringSchema.optional(),
    builder_name: z.string().optional(),
    cost_minor: MinorCurrencySchema,
    builder_earning_minor: MinorCurrencySchema.optional(),
    line_items: z.array(CostLineItemSchema).default([]),
  })).default([]),
  platform_fee_minor: MinorCurrencySchema.default(0),
  receipt_id: NonEmptyStringSchema.optional(),
  receipt_signature: z.string().optional(),
});
export type CostSessionCompleted = z.infer<typeof CostSessionCompletedSchema>;

/**
 * Union of all cost events.
 */
export const CostEventSchema = z.discriminatedUnion('type', [
  CostSessionStartedSchema,
  CostEstimateSchema,
  CostTickSchema,
  CostMilestoneSchema,
  CostWarningSchema,
  CostSessionCompletedSchema,
]);
export type CostEvent = z.infer<typeof CostEventSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Builder Earnings Events
// ─────────────────────────────────────────────────────────────────────────────

export const BuilderEarningEventSchema = z.object({
  type: z.literal('builder_earning'),
  timestamp: IsoDateTimeSchema,
  helper_id: NonEmptyStringSchema,
  builder_id: NonEmptyStringSchema,
  run_id: NonEmptyStringSchema,
  earning_minor: MinorCurrencySchema,
  cumulative_today_minor: MinorCurrencySchema,
  currency: CurrencyCodeSchema.default('USD'),
  invocation_details: z.object({
    resource: NonEmptyStringSchema,
    quantity: z.number().min(0),
  }).optional(),
});
export type BuilderEarningEvent = z.infer<typeof BuilderEarningEventSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Cost Tracker State
//
// Server-side accumulator that tracks cost during a run and emits events.
// ─────────────────────────────────────────────────────────────────────────────

export const CostTrackerStateSchema = z.object({
  run_id: NonEmptyStringSchema,
  tenant_id: NonEmptyStringSchema,
  budget_ceiling_minor: MinorCurrencySchema,
  cumulative_minor: MinorCurrencySchema.default(0),
  source_costs: z.record(MinorCurrencySchema).default({}),
  event_count: z.number().int().min(0).default(0),
  started_at: IsoDateTimeSchema,
  last_tick_at: IsoDateTimeSchema.optional(),
  status: z.enum(['active', 'paused', 'completed', 'exceeded']).default('active'),
});
export type CostTrackerState = z.infer<typeof CostTrackerStateSchema>;
