import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { JobDefinition } from '../../jobs/jobDefinition';
import { openToStudents } from '../../assignments/assignment-opening.rule';
import { Assignment } from '../../assignments/entities/assignment.entity';
import { AssignmentDueDateOverride } from '../../student-overrides/entities/assignment-due-date-override.entity';
import { CourseMembership } from '../../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';
import { Step } from '../../steps/entities/step.entity';
import { Solution } from '../../submissions/entities/solution.entity';
import { isSolutionComplete } from '../../steps/step-completion.rule';
import { MailService } from '../../mail/mail.service';
import { appLink } from '../../mail/mailConfig';
import type { EmailMessage } from '../../mail/emailMessage';
import { studentAssignmentPath } from '../clientPaths';
import { InAppNotificationsService } from '../in-app-notifications.service';
import { inAppMessages } from '../inAppMessages';
import { NotificationsService, settingsLink } from '../notifications.service';
import { NotificationType } from '../notificationTypes';

const HOUR_MS = 60 * 60 * 1000;
/** How far ahead of the due date the reminder goes out */
export const DUE_REMINDER_WINDOW_MS = 24 * HOUR_MS;

/**
 * Reminds each student who hasn't finished an assignment due within the next day (respecting
 * any per-student due-date extension). Each student gets one reminder per due date, however
 * often the job runs; moving the due date sends a new one. An assignment that hasn't opened
 * yet waits until it does.
 */
@Injectable()
export class SendDueRemindersJob implements JobDefinition {
  readonly key = 'send-due-reminders';
  readonly name = 'Send due date reminders';
  readonly description =
    'Notifies opted-in students about unfinished assignments due within 24 hours.';
  readonly defaultEveryMinutes = 60;

  constructor(
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
    private readonly inApp: InAppNotificationsService,
  ) {}

  async run(em: EntityManager, now = new Date()) {
    const windowEnd = new Date(now.getTime() + DUE_REMINDER_WINDOW_MS);
    const [baseAssignments, dueOverrides] = await Promise.all([
      em.find(
        Assignment,
        {
          ...openToStudents(now),
          isClosed: false,
          due_date: {
            $gt: now,
            $lte: windowEnd,
          },
          course: { archivedAt: null },
        },
        { populate: ['course'] },
      ),
      em.find(
        AssignmentDueDateOverride,
        {
          dueDate: {
            $gt: now,
            $lte: windowEnd,
          },
          assignment: {
            ...openToStudents(now),
            isClosed: false,
            course: { archivedAt: null },
          },
        },
        { populate: ['assignment.course'] },
      ),
    ]);

    const assignmentsById = new Map<number, Assignment>();
    for (const assignment of baseAssignments) {
      assignmentsById.set(assignment.id, assignment);
    }
    for (const override of dueOverrides) {
      assignmentsById.set(override.assignment.id, override.assignment);
    }

    let emails = 0;
    let inApp = 0;
    for (const assignment of assignmentsById.values()) {
      const [unfinished, overrides] = await Promise.all([
        this.studentsWithWorkLeft(em, assignment),
        em.find(AssignmentDueDateOverride, { assignment: assignment.id }),
      ]);
      const overrideByStudent = new Map(
        overrides.map((o) => [o.user.id, o.dueDate]),
      );

      // Only students whose effective due date (override or class due date) falls in the window
      const dueByStudent = new Map<number, Date>();
      for (const studentId of unfinished) {
        const effectiveDue =
          overrideByStudent.get(studentId) ?? assignment.due_date;
        if (effectiveDue && effectiveDue > now && effectiveDue <= windowEnd) {
          dueByStudent.set(studentId, effectiveDue);
        }
      }
      if (dueByStudent.size === 0) continue;

      const recipients = await this.notifications.recipients(
        [...dueByStudent.keys()],
        NotificationType.DUE_REMINDER,
        em,
      );
      const path = studentAssignmentPath(assignment.course.id, assignment.id);
      const onceKey = (dueAt: Date) =>
        `assignment:${assignment.id}:${dueAt.toISOString()}`;
      const messages: EmailMessage[] = [];
      for (const student of recipients) {
        const dueAt = dueByStudent.get(student.id)!;
        if (
          !(await this.notifications.claimSend(
            em,
            student,
            NotificationType.DUE_REMINDER,
            onceKey(dueAt),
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
            dueAt: dueAt.toISOString(),
            link: appLink(path),
            settingsLink: settingsLink(),
          },
        });
      }
      emails += await this.mail.sendMany(messages);
      const reached = await this.inApp.deliver(
        NotificationType.DUE_REMINDER,
        [...dueByStudent].map(([userId, dueAt]) => ({
          ...inAppMessages.dueReminder(assignment.title),
          userId,
          courseId: assignment.course.id,
          dueAt,
          link: path,
          onceKey: onceKey(dueAt),
        })),
      );
      inApp += reached.size;
    }
    return { assignments: assignmentsById.size, emails, inApp };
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
