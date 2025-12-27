import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Insertable, Kysely, Selectable, Updateable } from 'kysely';

import type { AppControlDatabase } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

export type HostJobRow = Selectable<AppControlDatabase['host_jobs']>;
export type HostJobStatus = HostJobRow['status'];

export type NewHostJob = Pick<
  Insertable<AppControlDatabase['host_jobs']>,
  | 'job_id'
  | 'run_id'
  | 'host_id'
  | 'status'
  | 'tenant_id'
  | 'builder_tenant_id'
  | 'helper_id'
  | 'helper_version'
  | 'profile'
  | 'image'
  | 'outputs_artifact_bucket'
  | 'outputs_artifact_key'
  | 'outputs_artifact_content_type'
>;

export type UpdateHostJob = Updateable<AppControlDatabase['host_jobs']>;

@Injectable()
export class HostJobsRepository {
  private readonly logger = new Logger(HostJobsRepository.name);

  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  private q() {
    return this.db.withSchema('app_control');
  }

  async findByJobId(jobId: string): Promise<HostJobRow | undefined> {
    return this.q()
      .selectFrom('host_jobs')
      .selectAll()
      .where('job_id', '=', jobId)
      .executeTakeFirst();
  }

  async findByRunId(runId: string): Promise<HostJobRow | undefined> {
    return this.q()
      .selectFrom('host_jobs')
      .selectAll()
      .where('run_id', '=', runId)
      .executeTakeFirst();
  }

  /**
   * Idempotent "create-or-return" for host jobs.
   *
   * This is designed to tolerate Temporal retries and duplicated calls.
   */
  async getOrCreate(job: NewHostJob): Promise<HostJobRow> {
    const inserted = await this.q()
      .insertInto('host_jobs')
      .values(job)
      .onConflict((oc) => oc.column('job_id').doNothing())
      .returningAll()
      .executeTakeFirst();

    if (inserted) return inserted;

    const existing = await this.findByJobId(job.job_id);
    if (!existing) {
      // Extremely unlikely (race or replica lag); treat as error.
      this.logger.error({ msg: 'Host job missing after conflict', jobId: job.job_id });
      throw new Error('host_job_missing_after_conflict');
    }

    return existing;
  }

  async update(jobId: string, patch: UpdateHostJob): Promise<HostJobRow | undefined> {
    return this.q()
      .updateTable('host_jobs')
      .set(patch)
      .where('job_id', '=', jobId)
      .returningAll()
      .executeTakeFirst();
  }

  async findCleanupPending(limit: number): Promise<HostJobRow[]> {
    return this.q()
      .selectFrom('host_jobs')
      .selectAll()
      .where('cleanup_completed_at', 'is', null)
      .where('status', 'in', ['succeeded', 'failed', 'cancelled'])
      .orderBy('updated_at', 'asc')
      .limit(limit)
      .execute();
  }

  async list(options?: {
    tenantId?: string;
    helperId?: string;
    status?: HostJobStatus[];
    limit?: number;
  }): Promise<HostJobRow[]> {
    let query = this.q().selectFrom('host_jobs').selectAll().orderBy('created_at', 'desc');

    if (options?.tenantId) query = query.where('tenant_id', '=', options.tenantId);
    if (options?.helperId) query = query.where('helper_id', '=', options.helperId);
    if (options?.status?.length) query = query.where('status', 'in', options.status);
    if (options?.limit) query = query.limit(options.limit);

    return query.execute();
  }
}
