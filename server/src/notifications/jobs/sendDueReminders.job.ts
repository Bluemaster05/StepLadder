import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { JobDefinition } from '../../jobs/jobDefinition';
import { Assignment } from '../../assignments/entities/assignment.entity';
import { CourseMembership } from '../../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';
import { Step } from '../../steps/entities/step.entity';
import { Solution } from '../../submissions/entities/solution.entity';
import { isSolutionComplete } from '../../steps/step-completion.rule';
import { MailService } from '../../mail/mail.service';
import { appLink } from '../../mail/mailConfig';
import type { EmailMessage } from '../../mail/emailMessage';
import { NotificationsService, settingsLink } from '../notifications.service';
import { NotificationType } from '../notificationTypes';

const HOUR_MS = 60 * 60 * 1000;
/** How far ahead of the due date the reminder goes out */
export const DUE_REMINDER_WINDOW_MS = 24 * HOUR_MS;

/**
 * Emails each student who hasn't finished an assignment due within the next day. Each
 * student gets one reminder per due date, however often the job runs; moving the due date
 * sends a new one.
 */
@Injectable()
export class SendDueRemindersJob implements JobDefinition {
  readonly key = 'send-due-reminders';
  readonly name = 'Send due date reminders';
  readonly description =
    "Emails students about assignments due within a day that they haven't finished, if they have due date reminders on.";
  readonly defaultEveryMinutes = 60;

  constructor(
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
  ) {}

  async run(em: EntityManager, now = new Date()) {
    const assignments = await em.find(
      Assignment,
      {
        visableToStudents: true,
        due_date: {
          $gt: now,
          $lte: new Date(now.getTime() + DUE_REMINDER_WINDOW_MS),
        },
        course: { archivedAt: null },
      },
      { populate: ['course'] },
    );

    let emails = 0;
    for (const assignment of assignments) {
      const unfinished = await this.studentsWithWorkLeft(em, assignment);
      const recipients = await this.notifications.recipients(
        unfinished,
        NotificationType.DUE_REMINDER,
        em,
      );
      const dueAt = assignment.due_date!.toISOString();
      const messages: EmailMessage[] = [];
      for (const student of recipients) {
        const key = `assignment:${assignment.id}:${dueAt}`;
        if (
          !(await this.notifications.claimSend(
            em,
            student,
            NotificationType.DUE_REMINDER,
            key,
          ))
        ) {
          continue;
        }
        messages.push({
          template: 'due-reminder',
          to: student.email,
          data: {
            firstName: student.firstName,
            assignmentTitle: assignment.title,
            courseTitle: assignment.course.title,
            dueAt,
            link: appLink(
              `/student/courses/${assignment.course.id}/assignments/${assignment.id}`,
            ),
            settingsLink: settingsLink(),
          },
        });
      }
      emails += await this.mail.sendMany(messages);
    }
    return { assignments: assignments.length, emails };
  }

  /** The ids of the course's students who haven't completed every step. */
  private async studentsWithWorkLeft(
    em: EntityManager,
    assignment: Assignment,
  ): Promise<number[]> {
    const [memberships, steps] = await Promise.all([
      em.find(CourseMembership, {
        course: assignment.course.id,
        role: CourseMembershipRole.STUDENT,
      }),
      em.find(Step, { assignment: assignment.id }),
    ]);
    if (memberships.length === 0 || steps.length === 0) return [];

    const studentIds = memberships.map((m) => m.user.id);
    const solutions = await em.find(
      Solution,
      {
        user: { $in: studentIds },
        step: { $in: steps.map((s) => s.id) },
      },
      { populate: ['submissions'] },
    );
    const complete = new Map<number, number>();
    const stepsById = new Map(steps.map((s) => [s.id, s]));
    for (const solution of solutions) {
      const step = stepsById.get(solution.step.id);
      if (step && isSolutionComplete(step, solution)) {
        complete.set(
          solution.user.id,
          (complete.get(solution.user.id) ?? 0) + 1,
        );
      }
    }
    return studentIds.filter((id) => (complete.get(id) ?? 0) < steps.length);
  }
}
