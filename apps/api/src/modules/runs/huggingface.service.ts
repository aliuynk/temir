import { Injectable } from '@nestjs/common';

export interface HuggingFaceInvokeArgs {
  modelId: string;
  task: string;
  inputs: unknown;
  parameters?: Record<string, unknown>;
  options?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface HuggingFaceInvokeResult {
  status: 'ok' | 'error';
  outputs?: Record<string, unknown>;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    computeTimeMs?: number;
  };
  traceId?: string;
  error?: {
    reason: string;
    message: string;
    retryable?: boolean;
    details?: Record<string, unknown>;
  };
}

/**
 * HuggingFaceService acts as the seam between the run orchestrator and HF Level-1 helpers.
 * TODO:
 * - Call HF Inference API / custom endpoints with builder credentials.
 * - Capture usage headers (x-compute-time) for receipts & budgeting.
 * - Normalize per-task outputs to manifest schema.
 * - Map HF errors to retry/refund behaviour.
 */
@Injectable()
export class HuggingFaceService {
  async invoke(args: HuggingFaceInvokeArgs): Promise<HuggingFaceInvokeResult> {
    // Placeholder: simply echo inputs until the HF integration is wired up.
    return {
      status: 'ok',
      outputs: {
        model_id: args.modelId,
        task: args.task,
        payload: args.inputs,
      },
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        computeTimeMs: 0,
      },
      traceId: `hf_${args.modelId}`,
    };
  }
}

