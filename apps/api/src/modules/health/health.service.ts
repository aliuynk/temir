import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

import { ControlDbService } from '../../database/control-db.service';
import { LedgerDbService } from '../../database/ledger-db.service';

type DependencyHealth = {
  status: 'ok' | 'error';
};

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly controlDb: ControlDbService,
    private readonly ledgerDb: LedgerDbService,
  ) {}

  live() {
    return { status: 'ok' as const };
  }

  async ready() {
    const [controlDb, ledgerDb] = await Promise.all([
      this.checkDependency('controlDb', () => this.controlDb.query('SELECT 1')),
      this.checkDependency('ledgerDb', () => this.ledgerDb.query('SELECT 1')),
    ]);

    const checks = { controlDb, ledgerDb };
    if (controlDb.status === 'ok' && ledgerDb.status === 'ok') {
      return {
        status: 'ok' as const,
        checks,
      };
    }

    throw new ServiceUnavailableException({
      status: 'error' as const,
      checks,
    });
  }

  private async checkDependency(
    label: string,
    check: () => Promise<unknown>,
  ): Promise<DependencyHealth> {
    try {
      await check();
      return { status: 'ok' };
    } catch (error) {
      this.logger.warn(`${label} readiness check failed`, error instanceof Error ? error.stack : undefined);
      return { status: 'error' };
    }
  }
}
