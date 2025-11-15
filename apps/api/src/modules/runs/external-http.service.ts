import { Injectable } from '@nestjs/common';

export interface ExternalHttpInvokeArgs {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  retry?: boolean;
}

export interface ExternalHttpInvokeResult {
  status: 'ok' | 'error';
  outputs?: Record<string, unknown>;
  httpStatus?: number;
  responseHeaders?: Record<string, string>;
  error?: {
    reason: string;
    message: string;
    retryable?: boolean;
    details?: Record<string, unknown>;
  };
}

/**
 * ExternalHttpService is a placeholder for the future Level-1 HTTP helper runtime.
 * TODO:
 * - Enforce domain allow-lists + Run Token metadata.
 * - Inject Vault-sourced auth secrets.
 * - Stream request/response metadata to Receipt Service.
 * - Apply retry/backoff & refund mapping.
 */
@Injectable()
export class ExternalHttpService {
  async invoke(args: ExternalHttpInvokeArgs): Promise<ExternalHttpInvokeResult> {
    // Placeholder implementation until the real HTTP dispatcher lands.
    return {
      status: 'ok',
      outputs: {
        echo: args.body ?? null,
        method: args.method,
        url: args.url,
      },
      httpStatus: 200,
      responseHeaders: {},
    };
  }
}

