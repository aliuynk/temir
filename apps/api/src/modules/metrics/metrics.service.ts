import { Injectable, OnModuleInit } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

import type { JobCompletionResult } from '../host-controller/host-controller.types';
import type { Run } from '../runs/domain/run.entity';
import { TerminalRunStatuses } from '../runs/domain/run-status';

type HttpMetricLabels = {
  method: string;
  route: string;
  status_class: string;
};
type HttpMetricLabelNames = keyof HttpMetricLabels;

type RunMetricLabels = {
  status: string;
  surface: string;
  execution_scope: 'l2' | 'non_l2';
  error_reason: string;
};
type RunMetricLabelNames = keyof RunMetricLabels;

type HostJobMetricLabels = {
  status: 'succeeded' | 'failed';
  source: 'callback' | 'poll';
  reason: string;
};
type HostJobMetricLabelNames = keyof HostJobMetricLabels;

@Injectable()
export class ApiMetricsService implements OnModuleInit {
  private readonly registry = new Registry();
  private defaultMetricsInitialized = false;

  private readonly httpRequestsTotal = new Counter<HttpMetricLabelNames>({
    name: 'temir_api_http_requests_total',
    help: 'Total HTTP requests served by the Temir API',
    labelNames: ['method', 'route', 'status_class'],
    registers: [this.registry],
  });

  private readonly httpRequestDurationSeconds = new Histogram<HttpMetricLabelNames>({
    name: 'temir_api_http_request_duration_seconds',
    help: 'HTTP request latency for the Temir API',
    labelNames: ['method', 'route', 'status_class'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [this.registry],
  });

  private readonly runTransitionsTotal = new Counter<RunMetricLabelNames>({
    name: 'temir_run_status_transitions_total',
    help: 'Run status transitions recorded by the control plane',
    labelNames: ['status', 'surface', 'execution_scope', 'error_reason'],
    registers: [this.registry],
  });

  private readonly runTerminalTotal = new Counter<RunMetricLabelNames>({
    name: 'temir_run_terminal_total',
    help: 'Terminal run outcomes recorded by the control plane',
    labelNames: ['status', 'surface', 'execution_scope', 'error_reason'],
    registers: [this.registry],
  });

  private readonly runTerminalDurationSeconds = new Histogram<
    keyof Omit<RunMetricLabels, 'error_reason'>
  >({
    name: 'temir_run_terminal_duration_seconds',
    help: 'End-to-end run duration for terminal runs',
    labelNames: ['status', 'surface', 'execution_scope'],
    buckets: [0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300, 600],
    registers: [this.registry],
  });

  private readonly hostJobTerminalTotal = new Counter<HostJobMetricLabelNames>({
    name: 'temir_host_controller_job_terminal_total',
    help: 'Terminal host-controller job outcomes (L2 execution)',
    labelNames: ['status', 'source', 'reason'],
    registers: [this.registry],
  });

  private readonly hostJobDurationSeconds = new Histogram<
    keyof Omit<HostJobMetricLabels, 'reason'>
  >({
    name: 'temir_host_controller_job_duration_seconds',
    help: 'Host-controller job execution duration (L2 execution)',
    labelNames: ['status', 'source'],
    buckets: [0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300],
    registers: [this.registry],
  });

  private readonly hostArtifactPersistFailuresTotal = new Counter<'required'>({
    name: 'temir_host_controller_artifact_persist_failures_total',
    help: 'Host-controller structured outputs artifact persistence failures',
    labelNames: ['required'],
    registers: [this.registry],
  });

  onModuleInit(): void {
    if (this.defaultMetricsInitialized) return;
    collectDefaultMetrics({
      register: this.registry,
      prefix: 'temir_api_process_',
    });
    this.defaultMetricsInitialized = true;
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  httpMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const path = req.originalUrl ?? req.url ?? '';
      if (this.shouldSkipHttpMetrics(path)) {
        next();
        return;
      }

      const startedNs = process.hrtime.bigint();
      res.on('finish', () => {
        const durationSeconds = Number(process.hrtime.bigint() - startedNs) / 1_000_000_000;
        const labels: HttpMetricLabels = {
          method: this.normalizeMethod(req.method),
          route: this.routeLabel(req),
          status_class: this.statusClass(res.statusCode),
        };
        this.httpRequestsTotal.inc(labels);
        this.httpRequestDurationSeconds.observe(labels, durationSeconds);
      });

      next();
    };
  }

  recordRunTransition(run: Run): void {
    const errorReason = this.extractRunErrorReason(run.error);
    const labels: RunMetricLabels = {
      status: this.safeLabel(run.status),
      surface: this.safeLabel(run.surface),
      execution_scope: this.runExecutionScope(run, errorReason),
      error_reason: errorReason,
    };

    this.runTransitionsTotal.inc(labels);

    if (!TerminalRunStatuses.has(run.status as any)) {
      return;
    }

    this.runTerminalTotal.inc(labels);

    const durationSeconds = Math.max(0, run.updatedAt.getTime() - run.createdAt.getTime()) / 1000;
    this.runTerminalDurationSeconds.observe(
      {
        status: labels.status,
        surface: labels.surface,
        execution_scope: labels.execution_scope,
      },
      durationSeconds,
    );
  }

  recordHostJobTerminal(result: JobCompletionResult, source: 'callback' | 'poll'): void {
    const status = result.phase === 'succeeded' ? 'succeeded' : 'failed';
    const reason =
      result.phase === 'failed'
        ? this.safeReasonLabel(result.error?.reason ?? 'unknown_error')
        : 'none';

    this.hostJobTerminalTotal.inc({ status, source, reason });
    this.hostJobDurationSeconds.observe({ status, source }, Math.max(0, result.durationMs) / 1000);
  }

  recordHostArtifactPersistFailure(required: boolean): void {
    this.hostArtifactPersistFailuresTotal.inc({ required: required ? 'true' : 'false' });
  }

  private shouldSkipHttpMetrics(path: string): boolean {
    const normalized = (path.split('?')[0] ?? path).toLowerCase();
    return normalized === '/health' || normalized === '/metrics';
  }

  private normalizeMethod(method: string | undefined): string {
    if (!method) return 'UNKNOWN';
    const upper = method.toUpperCase();
    return /^[A-Z]+$/.test(upper) ? upper : 'UNKNOWN';
  }

  private statusClass(statusCode: number): string {
    const code = Number.isFinite(statusCode) ? Math.trunc(statusCode) : 0;
    if (code < 100 || code > 999) return 'unknown';
    return `${Math.trunc(code / 100)}xx`;
  }

  private routeLabel(req: Request): string {
    const routePath = typeof req.route?.path === 'string' ? req.route.path : null;
    const baseUrl = typeof req.baseUrl === 'string' ? req.baseUrl : '';
    if (routePath) {
      return this.safeRoute(`${baseUrl}${routePath}` || '/');
    }
    return this.safeRoute(this.normalizeFallbackPath(req.originalUrl ?? req.url ?? '/'));
  }

  private normalizeFallbackPath(path: string): string {
    const raw = path.split('?')[0] ?? '/';
    const segments = raw.split('/').filter(Boolean);
    const normalized = segments.map((segment) => {
      const lower = segment.toLowerCase();
      if (/^\d+$/.test(lower)) return ':id';
      if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment)) return ':id';
      if (/^(run|inst|rcpt|evt|rfnd|out|job)_[a-z0-9-]+$/i.test(segment)) return ':id';
      if (segment.length > 64 && /[0-9]/.test(segment)) return ':id';
      return lower;
    });
    return `/${normalized.join('/')}`.replace(/\/+/g, '/') || '/';
  }

  private safeRoute(route: string): string {
    const normalized = route.startsWith('/') ? route : `/${route}`;
    return normalized.length <= 160 ? normalized : normalized.slice(0, 160);
  }

  private safeLabel(value: string | undefined | null): string {
    if (!value) return 'unknown';
    const normalized = value.toLowerCase().replace(/[^a-z0-9_:-]/g, '_');
    return normalized.length > 64 ? normalized.slice(0, 64) : normalized;
  }

  private safeReasonLabel(value: string): string {
    const normalized = this.safeLabel(value);
    if (!/^[a-z0-9_:-]+$/.test(normalized)) return 'other';
    return normalized || 'other';
  }

  private extractRunErrorReason(error: Run['error']): string {
    if (!error || typeof error !== 'object') return 'none';
    const reason = (error as Record<string, unknown>).reason;
    return typeof reason === 'string' ? this.safeReasonLabel(reason) : 'unknown_error';
  }

  private runExecutionScope(run: Run, errorReason: string): 'l2' | 'non_l2' {
    if (typeof run.hostId === 'string' && run.hostId.startsWith('k8s-job:')) {
      return 'l2';
    }
    if (
      errorReason.startsWith('host_controller_') ||
      errorReason.startsWith('artifact_') ||
      errorReason.startsWith('runner_') ||
      errorReason.startsWith('receipt_') ||
      errorReason.startsWith('outputs_')
    ) {
      return 'l2';
    }
    return 'non_l2';
  }
}
