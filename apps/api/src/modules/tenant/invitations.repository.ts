import { createHash, randomBytes } from 'crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { nanoid } from 'nanoid';

import type { AppControlDatabase, InviteStatus, TenantRole } from '../../database/control-db.types';
import { CONTROL_DB_KYSELY } from '../../database/database.constants';

type DbOrTx = Kysely<AppControlDatabase> | Transaction<AppControlDatabase>;

export interface CreateInviteParams {
  tenantId: string;
  email: string;
  role: TenantRole;
  invitedByUserId: string;
  message?: string;
  expiresInDays?: number;
}

export interface InviteRecord {
  inviteId: string;
  tenantId: string;
  email: string;
  role: TenantRole;
  invitedByUserId: string;
  message: string | null;
  status: InviteStatus;
  expiresAt: Date;
  acceptedByUserId: string | null;
  acceptedAt: Date | null;
  createdAt: Date;
}

export interface CreateInviteResult {
  invite: InviteRecord;
  /** The raw token to send to the invitee (only returned on creation) */
  token: string;
}

@Injectable()
export class InvitationsRepository {
  private readonly logger = new Logger(InvitationsRepository.name);

  constructor(
    @Inject(CONTROL_DB_KYSELY)
    private readonly db: Kysely<AppControlDatabase>,
  ) {}

  /**
   * Hash a token for storage.
   */
  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Generate a secure random token.
   */
  private generateToken(): string {
    return randomBytes(32).toString('base64url');
  }

  /**
   * Create a new invitation.
   * Returns both the invite record and the raw token (for sending to invitee).
   */
  async create(params: CreateInviteParams, executor?: DbOrTx): Promise<CreateInviteResult> {
    const q = (executor ?? this.db).withSchema('app_control');
    const inviteId = `inv_${nanoid(12)}`;
    const token = this.generateToken();
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (params.expiresInDays ?? 7));

    const row = await q
      .insertInto('tenant_invitations')
      .values({
        invite_id: inviteId,
        tenant_id: params.tenantId,
        email: params.email.toLowerCase(),
        role: params.role,
        token_hash: tokenHash,
        invited_by_user_id: params.invitedByUserId,
        message: params.message ?? null,
        status: 'pending',
        expires_at: expiresAt,
      })
      .returning([
        'invite_id',
        'tenant_id',
        'email',
        'role',
        'invited_by_user_id',
        'message',
        'status',
        'expires_at',
        'accepted_by_user_id',
        'accepted_at',
        'created_at',
      ])
      .executeTakeFirstOrThrow();

    this.logger.log(
      `Created invitation ${inviteId} for ${params.email} to tenant ${params.tenantId}`,
    );

    return {
      invite: this.mapRow(row),
      token,
    };
  }

  /**
   * Find an invitation by token.
   */
  async findByToken(token: string, executor?: DbOrTx): Promise<InviteRecord | null> {
    const q = (executor ?? this.db).withSchema('app_control');
    const tokenHash = this.hashToken(token);

    const row = await q
      .selectFrom('tenant_invitations')
      .select([
        'invite_id',
        'tenant_id',
        'email',
        'role',
        'invited_by_user_id',
        'message',
        'status',
        'expires_at',
        'accepted_by_user_id',
        'accepted_at',
        'created_at',
      ])
      .where('token_hash', '=', tokenHash)
      .executeTakeFirst();

    return row ? this.mapRow(row) : null;
  }

  /**
   * Find an invitation by ID.
   */
  async findById(inviteId: string, executor?: DbOrTx): Promise<InviteRecord | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .selectFrom('tenant_invitations')
      .select([
        'invite_id',
        'tenant_id',
        'email',
        'role',
        'invited_by_user_id',
        'message',
        'status',
        'expires_at',
        'accepted_by_user_id',
        'accepted_at',
        'created_at',
      ])
      .where('invite_id', '=', inviteId)
      .executeTakeFirst();

    return row ? this.mapRow(row) : null;
  }

  /**
   * Find pending invitations for an email address.
   */
  async findPendingByEmail(email: string, executor?: DbOrTx): Promise<InviteRecord[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    const rows = await q
      .selectFrom('tenant_invitations')
      .select([
        'invite_id',
        'tenant_id',
        'email',
        'role',
        'invited_by_user_id',
        'message',
        'status',
        'expires_at',
        'accepted_by_user_id',
        'accepted_at',
        'created_at',
      ])
      .where('email', '=', email.toLowerCase())
      .where('status', '=', 'pending')
      .where('expires_at', '>', new Date())
      .orderBy('created_at', 'desc')
      .execute();

    return rows.map(this.mapRow);
  }

  /**
   * Issue a fresh token for a pending invitation and return the raw token.
   * This allows in-app acceptance without emailing the original token.
   * The previous token is invalidated by updating the stored hash.
   */
  async issueNewToken(inviteId: string, executor?: DbOrTx): Promise<string | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    // Ensure invite exists and is still pending / not expired
    const invite = await q
      .selectFrom('tenant_invitations')
      .select(['invite_id', 'status', 'expires_at'])
      .where('invite_id', '=', inviteId)
      .executeTakeFirst();

    if (!invite) return null;
    if (invite.status !== 'pending') return null;
    if (new Date(invite.expires_at) < new Date()) return null;

    const token = this.generateToken();
    const tokenHash = this.hashToken(token);

    const result = await q
      .updateTable('tenant_invitations')
      .set({
        token_hash: tokenHash,
        updated_at: new Date(),
      })
      .where('invite_id', '=', inviteId)
      .where('status', '=', 'pending')
      .executeTakeFirst();

    if (Number(result.numUpdatedRows) === 0) {
      return null;
    }

    this.logger.log(`Issued new invite token for ${inviteId}`);
    return token;
  }

  /**
   * Find all invitations for a tenant.
   */
  async findByTenantId(
    tenantId: string,
    options?: { status?: InviteStatus },
    executor?: DbOrTx,
  ): Promise<InviteRecord[]> {
    const q = (executor ?? this.db).withSchema('app_control');

    let query = q
      .selectFrom('tenant_invitations')
      .select([
        'invite_id',
        'tenant_id',
        'email',
        'role',
        'invited_by_user_id',
        'message',
        'status',
        'expires_at',
        'accepted_by_user_id',
        'accepted_at',
        'created_at',
      ])
      .where('tenant_id', '=', tenantId);

    if (options?.status) {
      query = query.where('status', '=', options.status);
    }

    const rows = await query.orderBy('created_at', 'desc').execute();

    return rows.map(this.mapRow);
  }

  /**
   * Mark an invitation as accepted.
   */
  async markAccepted(
    inviteId: string,
    acceptedByUserId: string,
    executor?: DbOrTx,
  ): Promise<InviteRecord | null> {
    const q = (executor ?? this.db).withSchema('app_control');

    const row = await q
      .updateTable('tenant_invitations')
      .set({
        status: 'accepted',
        accepted_by_user_id: acceptedByUserId,
        accepted_at: new Date(),
        updated_at: new Date(),
      })
      .where('invite_id', '=', inviteId)
      .where('status', '=', 'pending')
      .returning([
        'invite_id',
        'tenant_id',
        'email',
        'role',
        'invited_by_user_id',
        'message',
        'status',
        'expires_at',
        'accepted_by_user_id',
        'accepted_at',
        'created_at',
      ])
      .executeTakeFirst();

    if (row) {
      this.logger.log(`Invitation ${inviteId} accepted by user ${acceptedByUserId}`);
    }

    return row ? this.mapRow(row) : null;
  }

  /**
   * Revoke an invitation.
   */
  async revoke(inviteId: string, executor?: DbOrTx): Promise<boolean> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .updateTable('tenant_invitations')
      .set({
        status: 'revoked',
        updated_at: new Date(),
      })
      .where('invite_id', '=', inviteId)
      .where('status', '=', 'pending')
      .executeTakeFirst();

    const revoked = Number(result.numUpdatedRows) > 0;

    if (revoked) {
      this.logger.log(`Invitation ${inviteId} revoked`);
    }

    return revoked;
  }

  /**
   * Check if a pending invitation exists for an email in a tenant.
   */
  async hasPendingInvite(tenantId: string, email: string, executor?: DbOrTx): Promise<boolean> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .selectFrom('tenant_invitations')
      .select(q.fn.count('invite_id').as('count'))
      .where('tenant_id', '=', tenantId)
      .where('email', '=', email.toLowerCase())
      .where('status', '=', 'pending')
      .where('expires_at', '>', new Date())
      .executeTakeFirst();

    return Number(result?.count ?? 0) > 0;
  }

  /**
   * Expire old pending invitations.
   * Should be run periodically (e.g., via cron).
   */
  async expireOldInvitations(executor?: DbOrTx): Promise<number> {
    const q = (executor ?? this.db).withSchema('app_control');

    const result = await q
      .updateTable('tenant_invitations')
      .set({
        status: 'expired',
        updated_at: new Date(),
      })
      .where('status', '=', 'pending')
      .where('expires_at', '<', new Date())
      .executeTakeFirst();

    const count = Number(result.numUpdatedRows);

    if (count > 0) {
      this.logger.log(`Expired ${count} old invitations`);
    }

    return count;
  }

  private mapRow(row: {
    invite_id: string;
    tenant_id: string;
    email: string;
    role: TenantRole;
    invited_by_user_id: string;
    message: string | null;
    status: InviteStatus;
    expires_at: Date;
    accepted_by_user_id: string | null;
    accepted_at: Date | null;
    created_at: Date;
  }): InviteRecord {
    return {
      inviteId: row.invite_id,
      tenantId: row.tenant_id,
      email: row.email,
      role: row.role,
      invitedByUserId: row.invited_by_user_id,
      message: row.message,
      status: row.status,
      expiresAt: row.expires_at,
      acceptedByUserId: row.accepted_by_user_id,
      acceptedAt: row.accepted_at,
      createdAt: row.created_at,
    };
  }
}
