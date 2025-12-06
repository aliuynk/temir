import { Global, Module, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { Kysely, PostgresDialect } from 'kysely';

import { ControlDbService } from './control-db.service';
import type { AppControlDatabase } from './control-db.types';
import {
  CONTROL_DB_KYSELY,
  CONTROL_DB_POOL,
  LEDGER_DB_POOL,
} from './database.constants';
import { LedgerDbService } from './ledger-db.service';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * Database Module
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Manages connections to TWO SEPARATE PostgreSQL databases:
 *
 *   1. Control Database (ac_control)
 *      - Operational data: tenants, helpers, runs, installs, receipts
 *      - Uses Kysely for type-safe queries
 *      - Standard application pooling
 *
 *   2. Ledger Database (ac_ledger)
 *      - Financial data: ledger_entries, ledger_accounts
 *      - Append-only architecture
 *      - Accessed via raw SQL only (no ORM)
 *      - Stricter transaction controls
 *
 * Architecture:
 *   - Separate connection strings per database
 *   - Independent connection pools with tunable sizes
 *   - SSL configurable per database
 *   - Graceful shutdown with pool draining
 *
 * ═══════════════════════════════════════════════════════════════════════════════
 */

@Global()
@Module({
  providers: [
    // ─────────────────────────────────────────────────────────────────────────
    // Control Database Pool
    // ─────────────────────────────────────────────────────────────────────────
    {
      provide: CONTROL_DB_POOL,
      inject: [ConfigService],
      useFactory: async (config: ConfigService): Promise<Pool> => {
        const logger = new Logger('ControlDbPool');

        const connectionString =
          config.get<string>('CONTROL_DB_URL') ??
          'postgres://ac_control_user:ac_control_pass@localhost:5432/ac_control';

        const sslEnabled = config.get<string>('CONTROL_DB_SSL') === 'true';
        const sslRejectUnauthorized =
          config.get<string>('CONTROL_DB_SSL_REJECT_UNAUTHORIZED') !== 'false';

        const poolConfig = {
          connectionString,
          max: Number(config.get<number>('CONTROL_DB_POOL_MAX') ?? 20),
          min: Number(config.get<number>('CONTROL_DB_POOL_MIN') ?? 2),
          idleTimeoutMillis: Number(
            config.get<number>('CONTROL_DB_IDLE_TIMEOUT_MS') ?? 10000,
          ),
          connectionTimeoutMillis: Number(
            config.get<number>('CONTROL_DB_CONNECTION_TIMEOUT_MS') ?? 5000,
          ),
          ssl: sslEnabled
            ? {
                rejectUnauthorized: sslRejectUnauthorized,
                // Add CA certificate if provided
                ...(config.get<string>('CONTROL_DB_SSL_CA')
                  ? { ca: config.get<string>('CONTROL_DB_SSL_CA') }
                  : {}),
              }
            : undefined,
          application_name: 'ac-api-control',
        };

        const pool = new Pool(poolConfig);

        // Log pool events for observability
        pool.on('connect', () => {
          logger.debug('New client connected to control database');
        });

        pool.on('error', (err) => {
          logger.error('Control database pool error', err);
        });

        // Verify connection on startup
        try {
          const client = await pool.connect();
          const result = await client.query('SELECT current_database(), current_user');
          logger.log(
            `Control database connected: ${result.rows[0].current_database} as ${result.rows[0].current_user}`,
          );
          client.release();
        } catch (error) {
          logger.error('Failed to connect to control database', error);
          throw error;
        }

        return pool;
      },
    },

    // ─────────────────────────────────────────────────────────────────────────
    // Control Database Kysely Instance
    // ─────────────────────────────────────────────────────────────────────────
    {
      provide: CONTROL_DB_KYSELY,
      inject: [CONTROL_DB_POOL],
      useFactory: (pool: Pool) =>
        new Kysely<AppControlDatabase>({
          dialect: new PostgresDialect({ pool }),
        }),
    },

    // ─────────────────────────────────────────────────────────────────────────
    // Ledger Database Pool
    // ─────────────────────────────────────────────────────────────────────────
    {
      provide: LEDGER_DB_POOL,
      inject: [ConfigService],
      useFactory: async (config: ConfigService): Promise<Pool> => {
        const logger = new Logger('LedgerDbPool');

        const connectionString =
          config.get<string>('LEDGER_DB_URL') ??
          'postgres://ac_ledger_user:ac_ledger_pass@localhost:5433/ac_ledger';

        const sslEnabled = config.get<string>('LEDGER_DB_SSL') === 'true';
        const sslRejectUnauthorized =
          config.get<string>('LEDGER_DB_SSL_REJECT_UNAUTHORIZED') !== 'false';

        const poolConfig = {
          connectionString,
          // Ledger pool is smaller - fewer but longer-lived transactions
          max: Number(config.get<number>('LEDGER_DB_POOL_MAX') ?? 10),
          min: Number(config.get<number>('LEDGER_DB_POOL_MIN') ?? 1),
          idleTimeoutMillis: Number(
            config.get<number>('LEDGER_DB_IDLE_TIMEOUT_MS') ?? 30000,
          ),
          connectionTimeoutMillis: Number(
            config.get<number>('LEDGER_DB_CONNECTION_TIMEOUT_MS') ?? 5000,
          ),
          ssl: sslEnabled
            ? {
                rejectUnauthorized: sslRejectUnauthorized,
                ...(config.get<string>('LEDGER_DB_SSL_CA')
                  ? { ca: config.get<string>('LEDGER_DB_SSL_CA') }
                  : {}),
              }
            : undefined,
          application_name: 'ac-api-ledger',
        };

        const pool = new Pool(poolConfig);

        pool.on('connect', () => {
          logger.debug('New client connected to ledger database');
        });

        pool.on('error', (err) => {
          logger.error('Ledger database pool error', err);
        });

        // Verify connection on startup
        try {
          const client = await pool.connect();
          const result = await client.query('SELECT current_database(), current_user');
          logger.log(
            `Ledger database connected: ${result.rows[0].current_database} as ${result.rows[0].current_user}`,
          );
          client.release();
        } catch (error) {
          logger.error('Failed to connect to ledger database', error);
          throw error;
        }

        return pool;
      },
    },

    // ─────────────────────────────────────────────────────────────────────────
    // Database Services
    // ─────────────────────────────────────────────────────────────────────────
    ControlDbService,
    LedgerDbService,
  ],
  exports: [ControlDbService, LedgerDbService, CONTROL_DB_KYSELY],
})
export class DatabaseModule implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseModule.name);

  constructor(
    @Inject(CONTROL_DB_POOL) private readonly controlPool: Pool,
    @Inject(LEDGER_DB_POOL) private readonly ledgerPool: Pool,
  ) {}

  async onApplicationShutdown(signal?: string): Promise<void> {
    this.logger.log(`Shutting down database pools (signal: ${signal})`);

    // Gracefully drain pools before shutdown
    await Promise.all([
      this.controlPool.end().then(() => {
        this.logger.log('Control database pool closed');
      }),
      this.ledgerPool.end().then(() => {
        this.logger.log('Ledger database pool closed');
      }),
    ]);
  }
}

// Re-export for convenience
import { Inject } from '@nestjs/common';
export { Inject };
