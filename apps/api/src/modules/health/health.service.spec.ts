import { ServiceUnavailableException } from '@nestjs/common';

import { HealthService } from './health.service';

describe('HealthService', () => {
  it('returns ok when both databases respond', async () => {
    const controlDb = { query: jest.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }) };
    const ledgerDb = { query: jest.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }) };
    const service = new HealthService(controlDb as any, ledgerDb as any);

    await expect(service.ready()).resolves.toEqual({
      status: 'ok',
      checks: {
        controlDb: { status: 'ok' },
        ledgerDb: { status: 'ok' },
      },
    });
  });

  it('throws when a dependency is unavailable', async () => {
    const controlDb = { query: jest.fn().mockRejectedValue(new Error('control down')) };
    const ledgerDb = { query: jest.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }) };
    const service = new HealthService(controlDb as any, ledgerDb as any);

    await expect(service.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
