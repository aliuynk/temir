import type { RunWorkflowDispatchResult } from '@temir/temporal-contracts';
import { runWorkflowDispatchResultSchema } from '@temir/temporal-contracts';
import { Context } from '@temporalio/activity';

import { getInternalApiToken } from '../config/internal-token';
import { bindRunCorrelation } from '../observability/correlation';
import { withRun } from '../observability/logger';
import {
  injectActiveTraceContext,
  type TraceContextCarrier,
  withTraceContext,
} from '../observability/trace-context';

/**
 * Configuration for Universal Model Adapter dispatch.
 *
 * This activity invokes AI models through the adapter protocol,
 * handling any model type (text-to-image, audio-to-text, multimodal, etc.)
 * via the Universal Model Adapter interface.
 */
export interface ModelAdapterDispatchInput {
  runId: string;
  installId: string;
  helperId: string;
  helperVersion: string;
  tenantId: string;
  surface: string;
  priceMinor: number;
  currency: string;
  source: string;
  inputs: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  runToken: string;
  traceContext?: TraceContextCarrier;

  /** Adapter configuration from manifest */
  adapterConfig: {
    type: string;
    endpoint?: string;
    provider?: string;
    modelId?: string;
    auth?: Record<string, unknown>;
    inputMapping?: Record<string, string>;
    outputMapping?: Record<string, string>;
    timeoutMs?: number;
    retryPolicy?: {
      maxRetries?: number;
      backoffMs?: number;
    };
    headers?: Record<string, string>;
  };

  /** Budget ceiling for this invocation */
  budgetCeilingMinor: number;
}

const API_BASE_URL = process.env.RUNS_API_BASE_URL ?? 'http://localhost:4000';
const INTERNAL_TOKEN = getInternalApiToken('temporal-worker/model-adapter');
const HEARTBEAT_INTERVAL_MS = 10_000;
const COST_EVENT_INTERVAL_MS = 2_000;

/**
 * Dispatch a run through the Universal Model Adapter.
 *
 * This activity:
 * 1. Resolves the adapter type and configuration
 * 2. Builds the request using input mappings
 * 3. Invokes the model endpoint (HTTP, streaming, etc.)
 * 4. Emits cost events to the live receipt stream
 * 5. Tracks progress via heartbeats
 * 6. Registers the receipt on completion
 * 7. Returns the dispatch result with output and cost data
 *
 * For streaming adapters, intermediate results are forwarded to the
 * event bus so the user sees progressive output.
 */
export async function dispatchModelAdapter(
  input: ModelAdapterDispatchInput,
): Promise<RunWorkflowDispatchResult> {
  bindRunCorrelation(input);
  const log = withRun({
    runId: input.runId,
    installId: input.installId,
    helperId: input.helperId,
    helperVersion: input.helperVersion,
    surface: input.surface,
    tenantId: input.tenantId,
    priceMinor: input.priceMinor,
    currency: input.currency,
    source: input.source,
    inputs: input.inputs,
    runToken: input.runToken,
  });

  const { adapterConfig } = input;
  const adapterType = adapterConfig.type;
  const endpoint = adapterConfig.endpoint;
  const timeoutMs = adapterConfig.timeoutMs ?? 30000;

  log.info(
    { adapterType, endpoint, modelId: adapterConfig.modelId, timeoutMs },
    'Dispatching via model adapter',
  );

  const controller = new AbortController();
  let heartbeatCount = 0;
  let cumulativeCostMinor = 0;

  const heartbeatInterval = setInterval(() => {
    heartbeatCount += 1;
    try {
      Context.current().heartbeat({
        runId: input.runId,
        stage: `model_adapter_${adapterType}`,
        heartbeats: heartbeatCount,
        elapsedMs: heartbeatCount * HEARTBEAT_INTERVAL_MS,
        costMinor: cumulativeCostMinor,
      });
    } catch {
      controller.abort();
    }
  }, HEARTBEAT_INTERVAL_MS);

  const timeout = setTimeout(() => {
    log.warn({ timeoutMs }, 'Model adapter request timing out');
    controller.abort();
  }, timeoutMs);

  const startTime = Date.now();

  try {
    Context.current().heartbeat({ runId: input.runId, stage: 'adapter_starting' });

    await emitCostEvent(
      input.runId,
      input.tenantId,
      {
        type: 'cost_session_started',
        cost_minor: 0,
        metadata: {
          budget_ceiling_minor: input.budgetCeilingMinor,
          estimated_total_minor: input.priceMinor,
          currency: input.currency,
        },
      },
      input.traceContext,
    );

    await emitCostEvent(
      input.runId,
      input.tenantId,
      {
        type: 'cost_milestone',
        event: 'invocation_started',
        source_model: adapterConfig.modelId ?? input.helperId,
        adapter_type: adapterType,
      },
      input.traceContext,
    );

    let result: {
      outputs: Record<string, unknown>;
      costMinor: number;
      durationMs: number;
      contentType?: string;
    };

    switch (adapterType) {
      case 'http':
        result = await dispatchHttp(input, controller.signal, log);
        break;
      case 'streaming':
        result = await dispatchStreaming(input, controller.signal, log);
        break;
      case 'async_job':
        result = await dispatchAsyncJob(input, controller.signal, log);
        break;
      default:
        result = await dispatchHttp(input, controller.signal, log);
        break;
    }

    cumulativeCostMinor = result.costMinor;

    await emitCostEvent(
      input.runId,
      input.tenantId,
      {
        type: 'cost_milestone',
        event: 'invocation_completed',
        source_model: adapterConfig.modelId ?? input.helperId,
        cost_minor: result.costMinor,
        duration_ms: result.durationMs,
      },
      input.traceContext,
    );

    await emitCostEvent(
      input.runId,
      input.tenantId,
      {
        type: 'cost_session_completed',
        cost_minor: result.costMinor,
      },
      input.traceContext,
    );

    // Register receipt
    let receiptId: string | undefined;
    try {
      const receiptResult = await registerAdapterReceipt(
        input, result.outputs, result.costMinor, result.durationMs, input.traceContext,
      );
      receiptId = receiptResult.receiptId;
    } catch (receiptError) {
      log.error({ err: receiptError }, 'Failed to register adapter receipt');
    }

    log.info(
      {
        durationMs: result.durationMs,
        costMinor: result.costMinor,
        receiptId,
        contentType: result.contentType,
      },
      'Model adapter dispatch succeeded',
    );

    return runWorkflowDispatchResultSchema.parse({
      status: 'succeeded',
      outputs: result.outputs,
      receiptId,
      hostId: `adapter-${adapterType}`,
      durationMs: result.durationMs,
      platformCostMinor: result.costMinor,
    });
  } catch (error) {
    const durationMs = Date.now() - startTime;

    await emitCostEvent(
      input.runId,
      input.tenantId,
      {
        type: 'cost_milestone',
        event: 'invocation_failed',
        source_model: adapterConfig.modelId ?? input.helperId,
        cost_minor: cumulativeCostMinor,
        duration_ms: durationMs,
      },
      input.traceContext,
    );

    await emitCostEvent(
      input.runId,
      input.tenantId,
      {
        type: 'cost_session_completed',
        cost_minor: cumulativeCostMinor,
      },
      input.traceContext,
    );

    if ((error as Error).name === 'AbortError') {
      return {
        status: 'failed',
        error: {
          reason: 'adapter_timeout',
          message: `Model adapter timed out after ${timeoutMs}ms`,
          retryable: true,
        },
        platformCostMinor: cumulativeCostMinor,
      };
    }

    log.error({ err: error, durationMs }, 'Model adapter dispatch failed');
    return {
      status: 'failed',
      error: {
        reason: 'adapter_error',
        message: `Model adapter failed: ${(error as Error).message}`,
        retryable: isRetryableError(error as Error),
      },
      platformCostMinor: cumulativeCostMinor,
    };
  } finally {
    clearInterval(heartbeatInterval);
    clearTimeout(timeout);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Adapter Type Handlers
// ─────────────────────────────────────────────────────────────────────────────

async function dispatchHttp(
  input: ModelAdapterDispatchInput,
  signal: AbortSignal,
  log: ReturnType<typeof withRun>,
): Promise<{ outputs: Record<string, unknown>; costMinor: number; durationMs: number; contentType?: string }> {
  const { adapterConfig } = input;
  const endpoint = adapterConfig.endpoint!;
  const requestBody = applyInputMapping(input.inputs, adapterConfig.inputMapping);
  const headers = buildHeaders(adapterConfig);

  const startTime = Date.now();

  const response = await withTraceContext(input.traceContext, async () => {
    const hdrs: Record<string, string> = {
      ...headers,
      'X-Temir-Run-Id': input.runId,
      'X-Temir-Run-Token': input.runToken,
    };
    injectActiveTraceContext(hdrs);
    return await fetch(endpoint, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify(requestBody),
      signal,
    });
  });

  const durationMs = Date.now() - startTime;

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Model API returned HTTP ${response.status}: ${text.slice(0, 500)}`);
  }

  const contentType = response.headers.get('content-type') ?? 'application/json';
  let outputs: Record<string, unknown>;

  if (contentType.includes('application/json')) {
    const rawResponse = await response.json() as Record<string, unknown>;
    outputs = applyOutputMapping(rawResponse, adapterConfig.outputMapping);
  } else if (contentType.startsWith('image/') || contentType.startsWith('audio/') || contentType.startsWith('video/')) {
    const buffer = await response.arrayBuffer();
    const base64 = Buffer.from(buffer).toString('base64');
    outputs = {
      content_type: contentType,
      data: { kind: 'inline', value: base64 },
    };
  } else {
    const text = await response.text();
    outputs = { content_type: 'text/plain', data: { kind: 'inline', value: text } };
  }

  const costMinor = estimateCost(input, durationMs);

  return { outputs, costMinor, durationMs, contentType };
}

async function dispatchStreaming(
  input: ModelAdapterDispatchInput,
  signal: AbortSignal,
  log: ReturnType<typeof withRun>,
): Promise<{ outputs: Record<string, unknown>; costMinor: number; durationMs: number; contentType?: string }> {
  const { adapterConfig } = input;
  const endpoint = adapterConfig.endpoint!;
  const requestBody = applyInputMapping(input.inputs, adapterConfig.inputMapping);

  // Force stream=true in the request
  if (typeof requestBody === 'object' && requestBody !== null) {
    (requestBody as Record<string, unknown>).stream = true;
  }

  const headers = buildHeaders(adapterConfig);
  const startTime = Date.now();
  let assembledText = '';
  let totalTokens = 0;
  let emittedCostMinor = 0;
  let sseBuffer = '';

  const response = await withTraceContext(input.traceContext, async () => {
    const hdrs: Record<string, string> = {
      ...headers,
      Accept: 'text/event-stream',
      'X-Temir-Run-Id': input.runId,
      'X-Temir-Run-Token': input.runToken,
    };
    injectActiveTraceContext(hdrs);
    return await fetch(endpoint, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify(requestBody),
      signal,
    });
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Streaming API returned HTTP ${response.status}: ${text.slice(0, 500)}`);
  }

  if (!response.body) {
    throw new Error('Streaming response has no body');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let lastCostEmitMs = Date.now();

  try {
    while (true) {
      if (signal.aborted) break;

      const { done, value } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });

      for (const frame of parseSseFrames(sseBuffer)) {
        sseBuffer = frame.remainder;

        if (!frame.data || frame.data === '[DONE]') {
          continue;
        }

        try {
          const chunk = JSON.parse(frame.data) as Record<string, unknown>;
          const delta = extractTextDelta(chunk);
          if (delta) {
            assembledText += delta;
            totalTokens += Math.max(1, Math.ceil(delta.length / 4));
          }

          const usage = extractUsage(chunk);
          if (usage) {
            totalTokens = (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0);
          }
        } catch {
          // Ignore incomplete or provider-specific non-JSON frames.
        }
      }

      // Emit periodic cost events during streaming
      const now = Date.now();
      if (now - lastCostEmitMs > COST_EVENT_INTERVAL_MS) {
        const currentCost = estimateTokenCost(totalTokens);
        await emitCostEvent(
          input.runId,
          input.tenantId,
          {
            type: 'cost_tick',
            source_model: adapterConfig.modelId ?? input.helperId,
            cumulative_minor: currentCost,
            delta_minor: Math.max(0, currentCost - emittedCostMinor),
            resource: 'tokens',
            quantity: totalTokens,
          },
          input.traceContext,
        );
        emittedCostMinor = currentCost;
        lastCostEmitMs = now;
      }
    }
  } finally {
    reader.releaseLock();
  }

  const durationMs = Date.now() - startTime;
  const costMinor = estimateTokenCost(totalTokens);

  if (costMinor > emittedCostMinor) {
    await emitCostEvent(
      input.runId,
      input.tenantId,
      {
        type: 'cost_tick',
        source_model: adapterConfig.modelId ?? input.helperId,
        cumulative_minor: costMinor,
        delta_minor: costMinor - emittedCostMinor,
        resource: 'tokens',
        quantity: totalTokens,
      },
      input.traceContext,
    );
  }

  return {
    outputs: {
      text: assembledText,
      content_type: 'text/plain',
      metadata: { total_tokens: totalTokens },
    },
    costMinor,
    durationMs,
    contentType: 'text/plain',
  };
}

async function dispatchAsyncJob(
  input: ModelAdapterDispatchInput,
  signal: AbortSignal,
  log: ReturnType<typeof withRun>,
): Promise<{ outputs: Record<string, unknown>; costMinor: number; durationMs: number; contentType?: string }> {
  const { adapterConfig } = input;
  const endpoint = adapterConfig.endpoint!;
  const requestBody = applyInputMapping(input.inputs, adapterConfig.inputMapping);
  const headers = buildHeaders(adapterConfig);
  const startTime = Date.now();

  // Submit the job
  const submitResponse = await fetch(endpoint, {
    method: 'POST',
    headers: { ...headers, 'X-Temir-Run-Id': input.runId },
    body: JSON.stringify(requestBody),
    signal,
  });

  if (!submitResponse.ok) {
    throw new Error(`Async job submission failed: HTTP ${submitResponse.status}`);
  }

  const submitResult = await submitResponse.json() as Record<string, unknown>;
  const jobId = submitResult.id ?? submitResult.job_id ?? submitResult.prediction_id;

  if (!jobId) {
    throw new Error('Async job submission did not return a job ID');
  }

  log.info({ jobId }, 'Async job submitted, polling for result');

  // Poll for completion
  const pollIntervalMs = adapterConfig.retryPolicy?.backoffMs ?? 2000;
  const statusUrl = `${endpoint}/${jobId}`;

  let lastStatus = 'submitted';
  let pollCount = 0;

  while (!signal.aborted) {
    await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
    pollCount += 1;

    Context.current().heartbeat({
      runId: input.runId,
      stage: 'async_polling',
      pollCount,
      jobId,
      lastStatus,
    });

    const statusResponse = await fetch(statusUrl, { headers, signal });

    if (!statusResponse.ok) {
      if (statusResponse.status === 404 && pollCount < 3) continue;
      throw new Error(`Job status check failed: HTTP ${statusResponse.status}`);
    }

    const status = await statusResponse.json() as Record<string, unknown>;
    lastStatus = (status.status as string) ?? 'unknown';

    const progressPct = status.progress as number | undefined;
    if (typeof progressPct === 'number') {
      await emitCostEvent(input.runId, input.tenantId, {
        type: 'cost_tick',
        source_model: adapterConfig.modelId ?? input.helperId,
        cumulative_minor: estimateCost(input, Date.now() - startTime),
        resource: 'compute_seconds',
        quantity: (Date.now() - startTime) / 1000,
      }, input.traceContext);
    }

    if (lastStatus === 'succeeded' || lastStatus === 'completed') {
      const outputs = applyOutputMapping(
        status as Record<string, unknown>,
        adapterConfig.outputMapping,
      );
      const durationMs = Date.now() - startTime;
      return { outputs, costMinor: estimateCost(input, durationMs), durationMs };
    }

    if (lastStatus === 'failed' || lastStatus === 'error') {
      throw new Error(`Async job failed: ${status.error ?? status.message ?? 'unknown error'}`);
    }
  }

  throw new Error('Async job polling aborted');
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function buildHeaders(config: ModelAdapterDispatchInput['adapterConfig']): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (config.headers) {
    Object.assign(headers, config.headers);
  }

  const auth = config.auth;
  if (auth?.type === 'api_key') {
    const envVar = auth.env_var as string | undefined;
    const apiKey = envVar ? process.env[envVar] ?? '' : '';
    if (apiKey) {
      const headerName = (auth.header as string) ?? 'Authorization';
      const prefix = (auth.prefix as string) ?? 'Bearer';
      headers[headerName] = prefix ? `${prefix} ${apiKey}` : apiKey;
    }
  }

  return headers;
}

function applyInputMapping(
  inputs: Record<string, unknown>,
  mapping?: Record<string, string>,
): Record<string, unknown> {
  if (!mapping) return inputs;
  const mapped: Record<string, unknown> = {};
  for (const [target, source] of Object.entries(mapping)) {
    const value = inputs[source] ?? inputs[target];
    if (value !== undefined) mapped[target] = value;
  }
  return mapped;
}

function applyOutputMapping(
  response: Record<string, unknown>,
  mapping?: Record<string, string>,
): Record<string, unknown> {
  if (!mapping) return response;
  const mapped: Record<string, unknown> = {};
  for (const [target, source] of Object.entries(mapping)) {
    const value = getNestedValue(response, source);
    if (value !== undefined) mapped[target] = value;
  }
  return mapped;
}

function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.replace('$.', '').split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function extractTextDelta(chunk: Record<string, unknown>): string {
  // OpenAI format
  const choices = chunk.choices as Array<{ delta?: { content?: string } }> | undefined;
  if (choices?.[0]?.delta?.content) return choices[0].delta.content;

  // Anthropic format
  if (chunk.type === 'content_block_delta') {
    const delta = chunk.delta as { text?: string } | undefined;
    return delta?.text ?? '';
  }

  return (chunk.text as string) ?? (chunk.content as string) ?? '';
}

function extractUsage(
  chunk: Record<string, unknown>,
): { prompt_tokens?: number; completion_tokens?: number } | null {
  const usage = chunk.usage as Record<string, number> | undefined;
  if (usage) return usage;

  if (chunk.type === 'message_delta') {
    return chunk.usage as { prompt_tokens?: number; completion_tokens?: number } | null;
  }

  return null;
}

function parseSseFrames(buffer: string): Array<{ data: string; remainder: string }> {
  const frames: Array<{ data: string; remainder: string }> = [];
  let working = buffer;

  while (true) {
    const delimiterIndex = working.indexOf('\n\n');
    if (delimiterIndex === -1) {
      break;
    }

    const rawFrame = working.slice(0, delimiterIndex);
    working = working.slice(delimiterIndex + 2);

    const data = rawFrame
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
      .trim();

    frames.push({ data, remainder: working });
  }

  return frames;
}

function estimateCost(input: ModelAdapterDispatchInput, durationMs: number): number {
  // Use run price as base cost estimate
  return Math.max(1, Math.floor(input.priceMinor * (durationMs / 30000)));
}

function estimateTokenCost(totalTokens: number): number {
  return Math.max(1, Math.ceil(totalTokens / 100));
}

function isRetryableError(error: Error): boolean {
  const message = error.message.toLowerCase();
  return message.includes('timeout') ||
    message.includes('connection') ||
    message.includes('500') ||
    message.includes('502') ||
    message.includes('503') ||
    message.includes('429');
}

async function emitCostEvent(
  runId: string,
  tenantId: string,
  event: Record<string, unknown>,
  traceContext?: TraceContextCarrier,
): Promise<void> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-temir-internal-token': INTERNAL_TOKEN,
    };

    await withTraceContext(traceContext, async () => {
      injectActiveTraceContext(headers);
      return await fetch(`${API_BASE_URL}/v1/internal/runs/${runId}/cost-events`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          tenantId,
          ...event,
          timestamp: new Date().toISOString(),
        }),
      });
    });
  } catch {
    // Cost events are best-effort — don't fail the run
  }
}

async function registerAdapterReceipt(
  input: ModelAdapterDispatchInput,
  outputs: Record<string, unknown>,
  costMinor: number,
  durationMs: number,
  traceContext?: TraceContextCarrier,
): Promise<{ receiptId: string }> {
  const now = new Date();
  const startTime = new Date(now.getTime() - durationMs);

  const receiptPayload = {
    runId: input.runId,
    hostId: `adapter-${input.adapterConfig.type}`,
    json: {
      schema: 'temir.receipt.v1',
      run_id: input.runId,
      helper: { id: input.helperId, version: input.helperVersion },
      tenant_id: input.tenantId,
      surface: input.surface,
      timestamps: {
        start: startTime.toISOString(),
        end: now.toISOString(),
      },
      inputs: sanitizeInputs(input.inputs),
      steps: [
        {
          name: 'model_adapter',
          system: input.adapterConfig.provider ?? input.adapterConfig.modelId ?? 'model',
          adapter_type: input.adapterConfig.type,
          model_id: input.adapterConfig.modelId,
          duration_ms: durationMs,
          summary: `Model invocation via ${input.adapterConfig.type} adapter`,
        },
      ],
      result: { status: 'ok', outputs },
      costs: {
        run_minor: costMinor,
        tool_minor: 0,
        platform_take_minor: 0,
        currency: input.currency,
      },
      royalties: [],
      host: {
        id: `adapter-${input.adapterConfig.type}`,
        runtime: 'temporal-worker',
      },
    },
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-temir-internal-token': INTERNAL_TOKEN,
  };

  const response = await withTraceContext(traceContext, async () => {
    injectActiveTraceContext(headers);
    return await fetch(`${API_BASE_URL}/v1/internal/receipts`, {
      method: 'POST',
      headers,
      body: JSON.stringify(receiptPayload),
    });
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Receipt registration failed: ${response.status} - ${text}`);
  }

  const result = (await response.json()) as { receiptId?: string };
  return { receiptId: result.receiptId ?? `rcpt_${input.runId}` };
}

function sanitizeInputs(inputs: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(inputs)) {
    if (typeof value === 'string' && value.length > 10000) {
      sanitized[key] = `[TRUNCATED: ${value.length} chars]`;
    } else if (typeof value === 'object' && value !== null && 'presigned_url' in value) {
      sanitized[key] = { hash: (value as { hash?: string }).hash ?? 'redacted', presigned_url: '[REDACTED]' };
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}
