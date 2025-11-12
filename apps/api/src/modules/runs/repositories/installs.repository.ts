import { Injectable, NotFoundException } from '@nestjs/common';
import type { QueryResultRow } from 'pg';

import { ControlDbService, DbExecutor } from '../../../database';
import { RunSurface } from '../dto/create-run.dto';

interface InstallRow extends QueryResultRow {
  install_id: string;
  tenant_id: string;
  helper_id: string;
  surface: RunSurface;
}

@Injectable()
export class InstallsRepository {
  constructor(private readonly db: ControlDbService) {}

  async findById(installId: string, executor?: DbExecutor): Promise<InstallRow> {
    const q = executor ?? this.db;
    const result = await q.query<InstallRow>(
      `
        select install_id, tenant_id, helper_id, surface
        from app_control.installs
        where install_id = $1
        limit 1
      `,
      [installId],
    );
    if (result.rowCount === 0 || !result.rows[0]) {
      throw new NotFoundException(`Install ${installId} not registered`);
    }
    const [row] = result.rows;
    return row;
  }
}
