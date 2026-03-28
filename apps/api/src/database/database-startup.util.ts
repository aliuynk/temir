import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Pool, PoolClient } from 'pg';

type StartupRetrySettings = {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
};

type StartupLogger = Pick<Logger, 'log' | 'warn' | 'error'>;

type VerifyPoolConnectionParams = {
  pool: Pick<Pool, 'connect'>;
  logger: StartupLogger;
  label: string;
  settings: StartupRetrySettings;
  sleep?: (delayMs: number) => Promise<void>;
};

function readPositiveNumber(
  config: ConfigService,
  primaryKey: string,
  fallbackKey: string,
  fallbackValue: number,
): number {
  const rawValue = config.get<string>(primaryKey) ?? config.get<string>(fallbackKey);
  if (!rawValue) {
    return fallbackValue;
  }

  const parsed = Number(rawValue);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackValue;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function resolveStartupRetrySettings(
  config: ConfigService,
  prefix: 'CONTROL_DB' | 'LEDGER_DB',
): StartupRetrySettings {
  return {
    maxAttempts: Math.trunc(
      readPositiveNumber(config, `${prefix}_STARTUP_MAX_ATTEMPTS`, 'DB_STARTUP_MAX_ATTEMPTS', 6),
    ),
    baseDelayMs: Math.trunc(
      readPositiveNumber(config, `${prefix}_STARTUP_BASE_DELAY_MS`, 'DB_STARTUP_BASE_DELAY_MS', 1000),
    ),
    maxDelayMs: Math.trunc(
      readPositiveNumber(config, `${prefix}_STARTUP_MAX_DELAY_MS`, 'DB_STARTUP_MAX_DELAY_MS', 10000),
    ),
  };
}

export function calculateRetryDelay(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
): number {
  return Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attempt - 1));
}

function extractErrorSummary(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code ? `${code}: ${error.message}` : error.message;
  }

  return String(error);
}

export async function verifyPoolConnection({
  pool,
  logger,
  label,
  settings,
  sleep = delay,
}: VerifyPoolConnectionParams): Promise<void> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= settings.maxAttempts; attempt += 1) {
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query('SELECT current_database(), current_user');
      logger.log(
        `${label} database connected: ${result.rows[0].current_database} as ${result.rows[0].current_user}`,
      );
      client.release();
      return;
    } catch (error) {
      lastError = error;
      if (client) {
        client.release(error instanceof Error ? error : true);
      }

      if (attempt >= settings.maxAttempts) {
        break;
      }

      const retryDelayMs = calculateRetryDelay(
        attempt,
        settings.baseDelayMs,
        settings.maxDelayMs,
      );
      logger.warn(
        `${label} database connection attempt ${attempt}/${settings.maxAttempts} failed (${extractErrorSummary(
          error,
        )}). Retrying in ${retryDelayMs}ms`,
      );
      await sleep(retryDelayMs);
    }
  }

  logger.error(
    `Failed to connect to ${label} database after ${settings.maxAttempts} attempts`,
    lastError instanceof Error ? lastError.stack : undefined,
  );
  throw lastError;
}
