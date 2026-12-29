import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { JobDefinition } from '../../jobs/jobDefinition';
import { Assignment } from '../../assignments/entities/assignment.entity';
import {
  EventNotificationsService,
  toAnnounce,
} from '../event-notifications.service';

/**
 * Tells students about assignments whose open date came. Ones that are open as soon as
 * they are published are announced right then, by AssignmentsService.
 */
@Injectable()
export class AnnounceAssignmentsJob implements JobDefinition {
  readonly key = 'announce-assignments';
  readonly name = 'Announce new assignments';
  readonly description =
    'Notifies students in the app when a scheduled assignment opens.';
  readonly defaultEveryMinutes = 15;

  constructor(private readonly notifications: EventNotificationsService) {}

  async run(em: EntityManager, now = new Date()) {
    const assignments = await em.find(Assignment, toAnnounce(now), {
      fields: ['id'],
    });
    for (const { id } of assignments) {
      await this.notifications.announceAssignment(id, now);
    }
    return { assignments: assignments.length };
  }
}
