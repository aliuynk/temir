import { createHmac } from 'crypto';

import type { DispatchTarget, RunWorkflowDispatchResult } from '@temir/temporal-contracts';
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
 * Configuration for L1 webhook dispatch.
 */
export interface L1WebhookDispatchInput {
  /** Run ID */
  runId: string;
  /** Install ID */
  installId: string;
  /** Helper ID */
  helperId: string;
  /** Helper version */
  helperVersion: string;
  /** Tenant ID */
  tenantId: string;
  /** Run surface */
  surface: string;
  /** Price in minor units */
  priceMinor: number;
  /** Currency code */
  currency: string;
  /** Run source */
  source: string;
  /** Run inputs */
  inputs: Record<string, unknown>;
  /** Run metadata */
  metadata?: Record<string, unknown>;
  /** Run Token JWT */
  runToken: string;
  /** W3C trace context carrier from workflow start */
  traceContext?: TraceContextCarrier;
  /** Dispatch target (resolved from manifest) */
  dispatchTarget: DispatchTarget & { type: 'external_webhook' };
}

/**
 * External webhook response structure.
 *
 * Webhooks should return JSON matching this structure.
 * The system is lenient and will adapt to common variations.
 */
interface WebhookResponse {
  status?: 'ok' | 'error' | 'success' | 'failed';
  outputs?: Record<string, unknown>;
  error?: {
    reason?: string;
    message?: string;
    code?: string;
  };
  // Common n8n response fields
  executionId?: string;
  execution_id?: string;
  summary?: string;
}

// Constants
const API_BASE_URL = process.env.RUNS_API_BASE_URL ?? 'http://localhost:4000';
const INTERNAL_TOKEN = getInternalApiToken('temporal-worker/l1-webhook');
const HEARTBEAT_INTERVAL_MS = 10_000; // 10 seconds

/**
 * Register a receipt with the control plane.
 */
async function registerReceipt(
  runId: string,
  helperId: string,
  helperVersion: string,
  tenantId: string,
  surface: string,
  inputs: Record<string, unknown>,
  outputs: Record<string, unknown>,
  priceMinor: number,
  currency: string,
  durationMs: number,
  webhookUrl: string,
  executionId?: string,
  traceContext?: TraceContextCarrier,
): Promise<{ receiptId: string }> {
  const now = new Date();
  const startTime = new Date(now.getTime() - durationMs);

  const receiptPayload = {
    runId,
    hostId: 'l1-webhook-dispatcher',
    json: {
      schema: 'temir.receipt.v1',
      run_id: runId,
      helper: { id: helperId, version: helperVersion },
      tenant_id: tenantId,
      surface,
      timestamps: {
        start: startTime.toISOString(),
        end: now.toISOString(),
      },
      inputs: sanitizeInputsForReceipt(inputs),
      steps: [
        {
          name: 'external_webhook',
          system: extractSystemFromUrl(webhookUrl),
          workflow_url: webhookUrl,
          execution_id: executionId,
          duration_ms: durationMs,
          summary: 'External webhook invocation',
        },
      ],
      result: {
        status: 'ok',
        outputs,
      },
      costs: {
        run_minor: priceMinor,
        tool_minor: 0,
        platform_take_minor: 0,
        currency,
      },
      royalties: [],
      privacy: {
        redacted_fields: [],
      },
      host: {
        id: 'l1-webhook-dispatcher',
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
  return { receiptId: result.receiptId ?? `rcpt_${runId}` };
}

/**
 * Sanitize inputs for receipt (redact sensitive data).
 */
function sanitizeInputsForReceipt(inputs: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(inputs)) {
    // Redact file presigned URLs
    if (typeof value === 'object' && value !== null && 'presigned_url' in value) {
      sanitized[key] = {
        hash: (value as { hash?: string }).hash ?? 'redacted',
        presigned_url: '[REDACTED]',
      };
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

/**
 * Extract system name from webhook URL.
 */
function extractSystemFromUrl(url: string): string {
  try {
    const hostname = new URL(url).hostname.toLowerCase();

    if (hostname.includes('n8n')) return 'n8n';
    if (hostname.includes('make.com') || hostname.includes('integromat')) return 'make';
    if (hostname.includes('zapier')) return 'zapier';
    if (hostname.includes('openai')) return 'openai';
    if (hostname.includes('huggingface')) return 'huggingface';
    if (hostname.includes('anthropic')) return 'anthropic';
    if (hostname.includes('cohere')) return 'cohere';

    return 'external_webhook';
  } catch {
    return 'external_webhook';
  }
}

/**
 * Sign request body with HMAC-SHA256.
 */
function signRequest(body: string, secret: string): string {
  const hmac = createHmac('sha256', secret);
  hmac.update(body, 'utf8');
  return `sha256=${hmac.digest('hex')}`;
}

/**
 * Normalize webhook response to our standard format.
 */
function normalizeResponse(raw: WebhookResponse): {
  status: 'ok' | 'error';
  outputs: Record<string, unknown>;
  executionId?: string;
  error?: { reason: string; message: string };
} {
  // Determine status
  let status: 'ok' | 'error' = 'ok';
  if (raw.status === 'error' || raw.status === 'failed') {
    status = 'error';
  }

  // Extract execution ID (common in n8n responses)
  const executionId = raw.executionId ?? raw.execution_id;

  // Extract outputs
  const outputs = raw.outputs ?? {};

  // If there's a summary but no outputs, put it in outputs
  if (raw.summary && Object.keys(outputs).length === 0) {
    outputs.summary = raw.summary;
  }

  // Extract error
  let error: { reason: string; message: string } | undefined;
  if (status === 'error' && raw.error) {
    error = {
      reason: raw.error.reason ?? raw.error.code ?? 'webhook_error',
      message: raw.error.message ?? 'External webhook returned error',
    };
  }

  return { status, outputs, executionId, error };
}

/**
 * Dispatch a run to an L1 external webhook.
 *
 * This activity:
 * 1. Builds the request payload
 * 2. Signs the request with HMAC if configured
 * 3. Sends the request to the webhook URL
 * 4. Handles timeouts and retries
 * 5. Registers the receipt on success
 * 6. Returns the dispatch result
 */
export async function dispatchL1Webhook(
  input: L1WebhookDispatchInput,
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

  const { dispatchTarget } = input;
  const webhookUrl = dispatchTarget.url;
  const timeoutMs = dispatchTarget.timeoutMs ?? 30000;
  const hmacSecret = dispatchTarget.hmacSecret;
  const customHeaders = dispatchTarget.headers ?? {};

  log.info({ webhookUrl, timeoutMs, hasHmac: !!hmacSecret }, 'Dispatching L1 webhook');

  // Set up abort controller and heartbeat
  const controller = new AbortController();
  let heartbeatCount = 0;

  const heartbeatInterval = setInterval(() => {
    heartbeatCount += 1;
    try {
      Context.current().heartbeat({
        runId: input.runId,
        stage: 'l1_webhook',
        heartbeats: heartbeatCount,
        elapsedMs: heartbeatCount * HEARTBEAT_INTERVAL_MS,
      });
      log.debug({ heartbeats: heartbeatCount }, 'L1 webhook heartbeat sent');
    } catch (error) {
      log.warn({ err: error }, 'Heartbeat failed - activity may be cancelled');
      controller.abort();
    }
  }, HEARTBEAT_INTERVAL_MS);

  const timeout = setTimeout(() => {
    log.warn({ timeoutMs }, 'L1 webhook request timing out');
    controller.abort();
  }, timeoutMs);

  const startTime = Date.now();

  try {
    // Initial heartbeat
    Context.current().heartbeat({ runId: input.runId, stage: 'l1_starting' });

    // Build request payload
    const payload = {
      helper: {
        id: input.helperId,
        version: input.helperVersion,
      },
      run_id: input.runId,
      install_id: input.installId,
      tenant_id: input.tenantId,
      surface: input.surface,
      inputs: input.inputs,
      metadata: input.metadata ?? {},
    };

    const bodyString = JSON.stringify(payload);

    // Build headers
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Temir-Run-Id': input.runId,
      'X-Temir-Install-Id': input.installId,
      'X-Temir-Helper-Id': input.helperId,
      'X-Temir-Run-Token': input.runToken,
      'X-Temir-Deadline': new Date(Date.now() + timeoutMs).toISOString(),
      'Idempotency-Key': `${input.runId}-${Date.now()}`,
      ...customHeaders,
    };

    // Sign with HMAC if secret is provided
    if (hmacSecret) {
      headers['X-Temir-Signature'] = signRequest(bodyString, hmacSecret);
    }

    log.debug({ url: webhookUrl, headers: Object.keys(headers) }, 'Sending L1 webhook request');

    // Make the request
    const response = await withTraceContext(input.traceContext, async () => {
      injectActiveTraceContext(headers);
      return await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: bodyString,
        signal: controller.signal,
      });
    });

    // Heartbeat after response received
    Context.current().heartbeat({ runId: input.runId, stage: 'l1_response_received' });

    const durationMs = Date.now() - startTime;
    const rawBody = await response.text();

    log.debug(
      { status: response.status, durationMs, bodyLength: rawBody.length },
      'L1 webhook response received',
    );

    // Handle HTTP errors
    if (!response.ok) {
      log.warn({ status: response.status, body: rawBody }, 'L1 webhook returned error status');
      return {
        status: 'failed',
        error: {
          reason: 'webhook_http_error',
          message: `Webhook returned HTTP ${response.status}`,
          retryable: response.status >= 500 || response.status === 429,
          details: {
            httpStatus: response.status,
            responseBody: rawBody.slice(0, 1000), // Limit for logging
          },
        },
      };
    }

    // Parse response
    let webhookResponse: WebhookResponse;
    try {
      webhookResponse = rawBody ? (JSON.parse(rawBody) as WebhookResponse) : { status: 'ok' };
    } catch (parseError) {
      log.warn({ err: parseError, rawBody }, 'Failed to parse webhook response JSON');
      // Treat non-JSON 200 response as success with raw body as output
      webhookResponse = {
        status: 'ok',
        outputs: { raw_response: rawBody },
      };
    }

    // Normalize response
    const normalized = normalizeResponse(webhookResponse);

    if (normalized.status === 'error') {
      log.warn({ error: normalized.error }, 'L1 webhook returned error status');
      return {
        status: 'failed',
        error: {
          reason: normalized.error?.reason ?? 'webhook_error',
          message: normalized.error?.message ?? 'Webhook returned error',
          retryable: false,
        },
      };
    }

    // Register receipt
    log.info({ durationMs, executionId: normalized.executionId }, 'Registering L1 webhook receipt');

    let receiptId: string | undefined;
    try {
      const receiptResult = await registerReceipt(
        input.runId,
        input.helperId,
        input.helperVersion,
        input.tenantId,
        input.surface,
        input.inputs,
        normalized.outputs,
        input.priceMinor,
        input.currency,
        durationMs,
        webhookUrl,
        normalized.executionId,
        input.traceContext,
      );
      receiptId = receiptResult.receiptId;
    } catch (receiptError) {
      log.error({ err: receiptError }, 'Failed to register receipt, but webhook succeeded');
      // Continue - don't fail the run just because receipt registration failed
    }

    log.info(
      { durationMs, receiptId, outputKeys: Object.keys(normalized.outputs) },
      'L1 webhook dispatch succeeded',
    );

    return runWorkflowDispatchResultSchema.parse({
      status: 'succeeded',
      outputs: normalized.outputs,
      receiptId,
      receiptUrl: receiptId ? `${API_BASE_URL}/v1/receipts/${receiptId}` : undefined,
      hostId: 'l1-webhook-dispatcher',
      durationMs,
    });
  } catch (error) {
    const durationMs = Date.now() - startTime;

    if ((error as Error).name === 'AbortError') {
      log.error({ timeoutMs, durationMs }, 'L1 webhook request timed out or cancelled');
      return {
        status: 'failed',
        error: {
          reason: 'webhook_timeout',
          message: `Webhook request timed out after ${timeoutMs}ms`,
          retryable: true,
        },
      };
    }

    log.error({ err: error, durationMs }, 'L1 webhook request failed');
    return {
      status: 'failed',
      error: {
        reason: 'webhook_unreachable',
        message: `Failed to reach webhook: ${(error as Error).message}`,
        retryable: true,
        details: {
          errorName: (error as Error).name,
          errorMessage: (error as Error).message,
        },
      },
    };
  } finally {
    clearInterval(heartbeatInterval);
    clearTimeout(timeout);
  }
}
