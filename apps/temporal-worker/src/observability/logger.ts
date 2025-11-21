import pino from 'pino';
import type { LogLevel, LogMetadata, Logger as TemporalLogger } from '@temporalio/common';
import type { RunWorkflowInput } from '@ac/temporal-contracts';

const level = process.env.LOG_LEVEL ?? 'info';

export const logger = pino({
  level,
  base: { service: 'ac-temporal-worker' },
  redact: {
    paths: ['req.headers.authorization', '*.runToken', '*.inputs', '*.metadata'],
    censor: '[redacted]',
  },
});

const levelMap: Record<LogLevel, pino.Level> = {
  TRACE: 'trace',
  DEBUG: 'debug',
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
  FATAL: 'fatal',
};

export const temporalLogger: TemporalLogger = {
  log(logLevel: LogLevel, message: string, meta?: LogMetadata) {
    const pinoLevel = levelMap[logLevel] ?? 'info';
    (logger[pinoLevel] ?? logger.info).call(logger, meta ?? {}, message);
  },
  trace(message: string, meta?: LogMetadata) {
    logger.trace(meta ?? {}, message);
  },
  debug(message: string, meta?: LogMetadata) {
    logger.debug(meta ?? {}, message);
  },
  info(message: string, meta?: LogMetadata) {
    logger.info(meta ?? {}, message);
  },
  warn(message: string, meta?: LogMetadata) {
    logger.warn(meta ?? {}, message);
  },
  error(message: string, meta?: LogMetadata) {
    logger.error(meta ?? {}, message);
  },
};

export function withRun(run: Partial<RunWorkflowInput>) {
  return logger.child({
    run_id: run.runId,
    install_id: run.installId,
    helper_id: run.helperId,
    helper_version: run.helperVersion,
    surface: run.surface,
    source: run.source,
    tenant_id: run.tenantId,
  });
}
