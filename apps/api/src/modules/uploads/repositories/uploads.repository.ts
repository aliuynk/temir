import { randomUUID } from 'crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely, Selectable } from 'kysely';

import type { AppControlDatabase, UploadStatus } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

export type UploadRow = Selectable<AppControlDatabase['uploads']>;

type NewUpload = {
  tenant_id: string;
  created_by_user_id: string | null;
  filename: string;
  mime_type: string;
  size_bytes: number;
  storage_bucket: string;
  storage_key: string;
  storage_region: string | null;
  presign_expires_at: Date;
  run_id?: string | null;
  input_name?: string | null;
};

type UpdateUpload = Partial<
  Pick<UploadRow, 'status' | 'sha256_hash' | 'confirmed_at' | 'deleted_at'>
>;

@Injectable()
export class UploadsRepository {
  private readonly logger = new Logger(UploadsRepository.name);

  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  private q() {
    return this.db.withSchema('app_control');
  }

  /**
   * Create a new upload record.
   */
  async create(data: NewUpload): Promise<UploadRow> {
    const uploadId = `upl_${randomUUID()}`;

    this.logger.log(`Creating upload ${uploadId} for tenant ${data.tenant_id}`);

    return this.q()
      .insertInto('uploads')
      .values({
        ...data,
        upload_id: uploadId,
        status: 'pending',
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  /**
   * Find upload by ID.
   */
  async findById(uploadId: string): Promise<UploadRow | undefined> {
    return this.q()
      .selectFrom('uploads')
      .selectAll()
      .where('upload_id', '=', uploadId)
      .executeTakeFirst();
  }

  /**
   * Find upload by ID with tenant verification.
   */
  async findByIdAndTenant(uploadId: string, tenantId: string): Promise<UploadRow | undefined> {
    return this.q()
      .selectFrom('uploads')
      .selectAll()
      .where('upload_id', '=', uploadId)
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();
  }

  /**
   * Find uploads by run ID.
   */
  async findByRunId(runId: string): Promise<UploadRow[]> {
    return this.q()
      .selectFrom('uploads')
      .selectAll()
      .where('run_id', '=', runId)
      .where('status', '=', 'ready')
      .orderBy('created_at', 'asc')
      .execute();
  }

  /**
   * Find uploads for a tenant.
   */
  async findByTenantId(
    tenantId: string,
    options?: { status?: UploadStatus; limit?: number },
  ): Promise<UploadRow[]> {
    let query = this.q()
      .selectFrom('uploads')
      .selectAll()
      .where('tenant_id', '=', tenantId)
      .orderBy('created_at', 'desc');

    if (options?.status) {
      query = query.where('status', '=', options.status);
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    return query.execute();
  }

  /**
   * Update an upload record.
   */
  async update(uploadId: string, data: UpdateUpload): Promise<UploadRow | undefined> {
    return this.q()
      .updateTable('uploads')
      .set(data)
      .where('upload_id', '=', uploadId)
      .returningAll()
      .executeTakeFirst();
  }

  /**
   * Mark upload as confirmed (ready).
   */
  async confirm(uploadId: string, sha256Hash: string): Promise<UploadRow | undefined> {
    return this.update(uploadId, {
      status: 'ready',
      sha256_hash: sha256Hash,
      confirmed_at: new Date(),
    });
  }

  /**
   * Mark upload as deleted (soft delete).
   */
  async softDelete(uploadId: string): Promise<void> {
    await this.update(uploadId, {
      status: 'deleted',
      deleted_at: new Date(),
    });
  }

  /**
   * Find expired pending uploads for cleanup.
   */
  async findExpiredPending(olderThan: Date): Promise<UploadRow[]> {
    return this.q()
      .selectFrom('uploads')
      .selectAll()
      .where('status', '=', 'pending')
      .where('presign_expires_at', '<', olderThan)
      .limit(100)
      .execute();
  }

  /**
   * Mark expired uploads.
   */
  async markExpired(uploadIds: string[]): Promise<number> {
    if (uploadIds.length === 0) return 0;

    const result = await this.q()
      .updateTable('uploads')
      .set({ status: 'expired' })
      .where('upload_id', 'in', uploadIds)
      .executeTakeFirst();

    return Number(result.numUpdatedRows ?? 0);
  }

  /**
   * Link upload to a run.
   */
  async linkToRun(
    uploadId: string,
    runId: string,
    inputName: string,
  ): Promise<UploadRow | undefined> {
    return this.q()
      .updateTable('uploads')
      .set({
        run_id: runId,
        input_name: inputName,
      })
      .where('upload_id', '=', uploadId)
      .returningAll()
      .executeTakeFirst();
  }
}
