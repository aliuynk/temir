import { randomUUID } from 'crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Kysely, Selectable } from 'kysely';

import type { AppControlDatabase, SlackEventStatus } from '../../../database';
import { CONTROL_DB_KYSELY } from '../../../database';

export type SlackEventRow = Selectable<AppControlDatabase['slack_events']>;

type NewSlackEvent = {
  team_id: string;
  event_type: string;
  event_ts: string | null;
  payload: unknown;
  error_message: string | null;
  run_id: string | null;
};

@Injectable()
export class SlackEventsRepository {
  private readonly logger = new Logger(SlackEventsRepository.name);

  constructor(@Inject(CONTROL_DB_KYSELY) private readonly db: Kysely<AppControlDatabase>) {}

  private q() {
    return this.db.withSchema('app_control');
  }

  /**
   * Log a new Slack event.
   */
  async create(data: NewSlackEvent): Promise<SlackEventRow> {
    const eventId = `se_${randomUUID()}`;

    return this.q()
      .insertInto('slack_events')
      .values({
        ...data,
        event_id: eventId,
        status: 'received',
      })
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  /**
   * Update event status.
   */
  async updateStatus(
    eventId: string,
    status: SlackEventStatus,
    updates?: { error_message?: string; run_id?: string },
  ): Promise<void> {
    await this.q()
      .updateTable('slack_events')
      .set({
        status,
        ...updates,
      })
      .where('event_id', '=', eventId)
      .execute();
  }

  /**
   * Find event by ID.
   */
  async findById(eventId: string): Promise<SlackEventRow | undefined> {
    return this.q()
      .selectFrom('slack_events')
      .selectAll()
      .where('event_id', '=', eventId)
      .executeTakeFirst();
  }

  /**
   * Find recent events for a team.
   */
  async findRecentByTeam(teamId: string, limit: number = 50): Promise<SlackEventRow[]> {
    return this.q()
      .selectFrom('slack_events')
      .selectAll()
      .where('team_id', '=', teamId)
      .orderBy('created_at', 'desc')
      .limit(limit)
      .execute();
  }

  /**
   * Find event by event_ts for deduplication.
   */
  async findByEventTs(teamId: string, eventTs: string): Promise<SlackEventRow | undefined> {
    return this.q()
      .selectFrom('slack_events')
      .selectAll()
      .where('team_id', '=', teamId)
      .where('event_ts', '=', eventTs)
      .executeTakeFirst();
  }

  /**
   * Check if an event has already been processed (deduplication).
   */
  async isEventProcessed(teamId: string, eventTs: string): Promise<boolean> {
    const event = await this.findByEventTs(teamId, eventTs);
    return !!event;
  }

  /**
   * Clean up old events (for scheduled cleanup job).
   */
  async deleteOlderThan(days: number): Promise<number> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);

    const result = await this.q()
      .deleteFrom('slack_events')
      .where('created_at', '<', cutoff)
      .executeTakeFirst();

    const count = Number(result.numDeletedRows ?? 0);
    this.logger.log(`Cleaned up ${count} Slack events older than ${days} days`);

    return count;
  }
}
