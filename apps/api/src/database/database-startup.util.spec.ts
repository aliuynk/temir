import { Logger } from '@nestjs/common';

import { calculateRetryDelay, verifyPoolConnection } from './database-startup.util';

describe('database-startup.util', () => {
  it('caps retry delay at the configured max', () => {
    expect(calculateRetryDelay(1, 1000, 10000)).toBe(1000);
    expect(calculateRetryDelay(2, 1000, 10000)).toBe(2000);
    expect(calculateRetryDelay(5, 1000, 10000)).toBe(10000);
  });

  it('retries failed connections before succeeding', async () => {
    const logger: Pick<Logger, 'log' | 'warn' | 'error'> = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const query = jest.fn().mockResolvedValue({
      rows: [{ current_database: 'postgres', current_user: 'postgres' }],
    });
    const release = jest.fn();
    const pool = {
      connect: jest
        .fn()
        .mockRejectedValueOnce(Object.assign(new Error('tenant not found'), { code: 'XX000' }))
        .mockResolvedValueOnce({ query, release }),
    };

    await verifyPoolConnection({
      pool: pool as any,
      logger,
      label: 'ledger',
      settings: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 1 },
      sleep: async () => undefined,
    });

    expect(pool.connect).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.error).not.toHaveBeenCalled();
    expect(logger.log).toHaveBeenCalledWith('ledger database connected: postgres as postgres');
  });

  it('throws after exhausting retries', async () => {
    const logger: Pick<Logger, 'log' | 'warn' | 'error'> = {
      log: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const pool = {
      connect: jest.fn().mockRejectedValue(Object.assign(new Error('still down'), { code: 'XX000' })),
    };

    await expect(
      verifyPoolConnection({
        pool: pool as any,
        logger,
        label: 'control',
        settings: { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 1 },
        sleep: async () => undefined,
      }),
    ).rejects.toThrow('still down');

    expect(pool.connect).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
