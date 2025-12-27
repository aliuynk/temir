import { randomUUID } from 'crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely, Selectable } from 'kysely';

import type { AppControlDatabase } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

export type SlackInstallationRow = Selectable<AppControlDatabase['slack_installations']>;

type NewSlackInstallation = {
  team_id: string;
  team_name: string;
  bot_user_id: string;
  bot_access_token: string;
  installed_by_user_id: string;
  app_id: string;
  scopes: string[];
  tenant_id: string;
};

type UpdateSlackInstallation = Partial<
  Pick<SlackInstallationRow, 'team_name' | 'bot_access_token' | 'scopes' | 'is_active'>
>;

@Injectable()
export class SlackInstallationsRepository {
  private readonly logger = new Logger(SlackInstallationsRepository.name);

  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  private q() {
    return this.db.withSchema('app_control');
  }

  /**
   * Find installation by Slack team ID and tenant.
   */
  async findByTeamAndTenant(
    teamId: string,
    tenantId: string,
  ): Promise<SlackInstallationRow | undefined> {
    return this.q()
      .selectFrom('slack_installations')
      .selectAll()
      .where('team_id', '=', teamId)
      .where('tenant_id', '=', tenantId)
      .executeTakeFirst();
  }

  /**
   * Find installation by Slack team ID (any tenant).
   * Useful for incoming Slack events where we only have team_id.
   */
  async findByTeamId(teamId: string): Promise<SlackInstallationRow | undefined> {
    return this.q()
      .selectFrom('slack_installations')
      .selectAll()
      .where('team_id', '=', teamId)
      .where('is_active', '=', true)
      .executeTakeFirst();
  }

  /**
   * Find installation by ID.
   */
  async findById(slackInstallationId: string): Promise<SlackInstallationRow | undefined> {
    return this.q()
      .selectFrom('slack_installations')
      .selectAll()
      .where('slack_installation_id', '=', slackInstallationId)
      .executeTakeFirst();
  }

  /**
   * Find all installations for a tenant.
   */
  async findByTenantId(tenantId: string): Promise<SlackInstallationRow[]> {
    return this.q()
      .selectFrom('slack_installations')
      .selectAll()
      .where('tenant_id', '=', tenantId)
      .where('is_active', '=', true)
      .orderBy('created_at', 'desc')
      .execute();
  }

  /**
   * Create or update a Slack installation (upsert on team_id + tenant_id).
   */
  async upsert(data: NewSlackInstallation): Promise<SlackInstallationRow> {
    const existing = await this.findByTeamAndTenant(data.team_id, data.tenant_id);

    if (existing) {
      // Update existing installation with new tokens
      this.logger.log(
        `Updating existing Slack installation ${existing.slack_installation_id} for team ${data.team_id}`,
      );

      const result = await this.q()
        .updateTable('slack_installations')
        .set({
          team_name: data.team_name,
          bot_user_id: data.bot_user_id,
          bot_access_token: data.bot_access_token,
          scopes: data.scopes,
          is_active: true,
          updated_at: new Date(),
        })
        .where('slack_installation_id', '=', existing.slack_installation_id)
        .returningAll()
        .executeTakeFirstOrThrow();

      return result;
    }

    // Create new installation
    const slackInstallationId = `si_${randomUUID()}`;

    this.logger.log(
      `Creating new Slack installation ${slackInstallationId} for team ${data.team_id}`,
    );

    return this.q()
      .insertInto('slack_installations')
      .values({
        ...data,
        slack_installation_id: slackInstallationId,
        is_active: true,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  /**
   * Update an existing installation.
   */
  async update(
    slackInstallationId: string,
    data: UpdateSlackInstallation,
  ): Promise<SlackInstallationRow | undefined> {
    return this.q()
      .updateTable('slack_installations')
      .set({
        ...data,
        updated_at: new Date(),
      })
      .where('slack_installation_id', '=', slackInstallationId)
      .returningAll()
      .executeTakeFirst();
  }

  /**
   * Deactivate an installation (soft delete).
   */
  async deactivate(slackInstallationId: string): Promise<void> {
    await this.q()
      .updateTable('slack_installations')
      .set({
        is_active: false,
        updated_at: new Date(),
      })
      .where('slack_installation_id', '=', slackInstallationId)
      .execute();
  }

  /**
   * Check if a team has an active installation.
   */
  async hasActiveInstallation(teamId: string): Promise<boolean> {
    const result = await this.q()
      .selectFrom('slack_installations')
      .select('slack_installation_id')
      .where('team_id', '=', teamId)
      .where('is_active', '=', true)
      .executeTakeFirst();

    return !!result;
  }
}
