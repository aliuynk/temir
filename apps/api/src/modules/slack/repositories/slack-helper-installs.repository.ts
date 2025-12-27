import { randomUUID } from 'crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely, Selectable } from 'kysely';

import type { AppControlDatabase } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

export type SlackHelperInstallRow = Selectable<AppControlDatabase['slack_helper_installs']>;

type NewSlackHelperInstall = {
  slack_installation_id: string;
  install_id: string;
  helper_id: string;
  slash_command: string | null;
  default_channel_id: string | null;
  is_default: boolean;
};

type UpdateSlackHelperInstall = Partial<
  Pick<SlackHelperInstallRow, 'slash_command' | 'default_channel_id' | 'is_default' | 'is_active'>
>;

@Injectable()
export class SlackHelperInstallsRepository {
  private readonly logger = new Logger(SlackHelperInstallsRepository.name);

  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  private q() {
    return this.db.withSchema('app_control');
  }

  /**
   * Find helper install by Slack installation and helper.
   */
  async findByInstallationAndHelper(
    slackInstallationId: string,
    helperId: string,
  ): Promise<SlackHelperInstallRow | undefined> {
    return this.q()
      .selectFrom('slack_helper_installs')
      .selectAll()
      .where('slack_installation_id', '=', slackInstallationId)
      .where('helper_id', '=', helperId)
      .where('is_active', '=', true)
      .executeTakeFirst();
  }

  /**
   * Find all helpers installed in a Slack workspace.
   */
  async findByInstallation(slackInstallationId: string): Promise<SlackHelperInstallRow[]> {
    return this.q()
      .selectFrom('slack_helper_installs')
      .selectAll()
      .where('slack_installation_id', '=', slackInstallationId)
      .where('is_active', '=', true)
      .orderBy('created_at', 'desc')
      .execute();
  }

  /**
   * Find helper by slash command in a Slack workspace.
   */
  async findByCommand(
    slackInstallationId: string,
    command: string,
  ): Promise<SlackHelperInstallRow | undefined> {
    // Normalize command (remove leading slash if present)
    const normalizedCommand = command.replace(/^\//, '');

    return this.q()
      .selectFrom('slack_helper_installs')
      .selectAll()
      .where('slack_installation_id', '=', slackInstallationId)
      .where('slash_command', '=', normalizedCommand)
      .where('is_active', '=', true)
      .executeTakeFirst();
  }

  /**
   * Find the default helper for a Slack workspace.
   */
  async findDefault(slackInstallationId: string): Promise<SlackHelperInstallRow | undefined> {
    return this.q()
      .selectFrom('slack_helper_installs')
      .selectAll()
      .where('slack_installation_id', '=', slackInstallationId)
      .where('is_default', '=', true)
      .where('is_active', '=', true)
      .executeTakeFirst();
  }

  /**
   * Create a new helper install in Slack.
   */
  async create(data: NewSlackHelperInstall): Promise<SlackHelperInstallRow> {
    const slackHelperInstallId = `shi_${randomUUID()}`;

    this.logger.log(
      `Creating Slack helper install ${slackHelperInstallId} for helper ${data.helper_id}`,
    );

    // If this is being set as default, clear any existing default
    if (data.is_default) {
      await this.clearDefault(data.slack_installation_id);
    }

    return this.q()
      .insertInto('slack_helper_installs')
      .values({
        ...data,
        slack_helper_install_id: slackHelperInstallId,
        is_active: true,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  /**
   * Update a helper install.
   */
  async update(
    slackHelperInstallId: string,
    data: UpdateSlackHelperInstall,
  ): Promise<SlackHelperInstallRow | undefined> {
    // If setting as default, clear existing default first
    if (data.is_default) {
      const existing = await this.findById(slackHelperInstallId);
      if (existing) {
        await this.clearDefault(existing.slack_installation_id);
      }
    }

    return this.q()
      .updateTable('slack_helper_installs')
      .set({
        ...data,
        updated_at: new Date(),
      })
      .where('slack_helper_install_id', '=', slackHelperInstallId)
      .returningAll()
      .executeTakeFirst();
  }

  /**
   * Find by ID.
   */
  async findById(slackHelperInstallId: string): Promise<SlackHelperInstallRow | undefined> {
    return this.q()
      .selectFrom('slack_helper_installs')
      .selectAll()
      .where('slack_helper_install_id', '=', slackHelperInstallId)
      .executeTakeFirst();
  }

  /**
   * Deactivate a helper install.
   */
  async deactivate(slackHelperInstallId: string): Promise<void> {
    await this.q()
      .updateTable('slack_helper_installs')
      .set({
        is_active: false,
        updated_at: new Date(),
      })
      .where('slack_helper_install_id', '=', slackHelperInstallId)
      .execute();
  }

  /**
   * Clear the default flag for all helpers in an installation.
   */
  private async clearDefault(slackInstallationId: string): Promise<void> {
    await this.q()
      .updateTable('slack_helper_installs')
      .set({
        is_default: false,
        updated_at: new Date(),
      })
      .where('slack_installation_id', '=', slackInstallationId)
      .where('is_default', '=', true)
      .execute();
  }
}
