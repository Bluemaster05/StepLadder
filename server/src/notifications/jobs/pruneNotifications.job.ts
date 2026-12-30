import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { JobDefinition } from '../../jobs/jobDefinition';
import { Notification } from '../entities/notification.entity';

const DAY_MS = 24 * 60 * 60 * 1000;
/** About a semester */
export const NOTIFICATION_RETENTION_DAYS = 120;

/** Deletes in-app notifications, read or not, once they are too old to matter. */
@Injectable()
export class PruneNotificationsJob implements JobDefinition {
  readonly key = 'prune-notifications';
  readonly name = 'Delete old notifications';
  readonly description = `Deletes in-app notifications older than ${NOTIFICATION_RETENTION_DAYS} days.`;
  readonly defaultEveryMinutes = 24 * 60;

  async run(em: EntityManager, now = new Date()) {
    const notifications = await em.nativeDelete(Notification, {
      createdAt: {
        $lt: new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS),
      },
    });
    return { notifications };
  }
}
