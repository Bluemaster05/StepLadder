import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { EntityManager as AnyEntityManager } from '@mikro-orm/core';
import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/postgresql';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { Submission } from '../submissions/entities/submission.entity';
import { openToStudents } from '../assignments/assignment-opening.rule';
import { Assignment } from '../assignments/entities/assignment.entity';
import { AssignmentGradeOverride } from '../grade-overrides/entities/assignment-grade-override.entity';
import { Step } from '../steps/entities/step.entity';
import { Solution } from '../submissions/entities/solution.entity';
import { assignmentGradeSummary } from './assignmentGradeSummary';
import { MailService } from '../mail/mail.service';
import { appLink } from '../mail/mailConfig';
import { stackOf } from '../logging/stackOf';
import { NotificationPreference } from './entities/notification-preference.entity';
import { jobPath, studentAssignmentPath } from './clientPaths';
import { InAppNotificationsService } from './in-app-notifications.service';
import { inAppMessages } from './inAppMessages';
import { NotificationSent } from './entities/notification-sent.entity';
import {
  NOTIFICATION_TYPES,
  NotificationType,
  notificationTypeInfo,
  type NotificationAudience,
} from './notificationTypes';
import {
  NotificationSettingsDto,
  UpdateNotificationPreferencesDto,
} from './dto/notification-preference.dto';

/** Where notification emails send people to turn them off */
export const settingsLink = () => appLink('/settings', {}, process.env);

/** How a notification went out */
export interface Delivery {
  email: boolean;
  inApp: boolean;
}

/**
 * Each user's choices of which notifications they get, and sending the ones that go out both
 * by email and in the app as work is graded or jobs fail. The scheduled ones (due reminders,
 * grading digest) are platform jobs in ./jobs, and the ones that only show in the app are in
 * EventNotificationsService.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly mail: MailService,
    private readonly inApp: InAppNotificationsService,
  ) {}

  private async audienceOf(user: User): Promise<NotificationAudience> {
    const taCourses = await this.em.count(CourseMembership, {
      user: user.id,
      role: CourseMembershipRole.TEACHING_ASSISTANT,
    });
    return { roles: user.roles, isTeachingAssistant: taCourses > 0 };
  }

  /** The notifications that apply to the user, and whether each is on. */
  async getSettings(userId: number): Promise<NotificationSettingsDto> {
    const user = await this.em.findOneOrFail(User, { id: userId });
    const audience = await this.audienceOf(user);
    const saved = await this.em.find(NotificationPreference, { user: userId });
    const choices = new Map(saved.map((p) => [p.type, p]));
    return {
      emailVerified: !!user.emailVerifiedAt,
      preferences: NOTIFICATION_TYPES.filter((t) => t.appliesTo(audience)).map(
        (t) => ({
          type: t.type,
          label: t.label,
          description: t.description,
          inAppEnabled: choices.get(t.type)?.inAppEnabled ?? t.defaultEnabled,
          emailEnabled: t.hasEmail
            ? (choices.get(t.type)?.emailEnabled ?? t.defaultEnabled)
            : null,
        }),
      ),
    };
  }

  async updateSettings(
    userId: number,
    { preferences }: UpdateNotificationPreferencesDto,
  ): Promise<NotificationSettingsDto> {
    const current = await this.getSettings(userId);
    const applies = new Set(current.preferences.map((p) => p.type));
    const refused = preferences.find((p) => !applies.has(p.type));
    if (refused) {
      throw new BadRequestException(
        `"${notificationTypeInfo(refused.type).label}" is not available for your account.`,
      );
    }
    const neverEmailed = preferences.find(
      (p) =>
        p.emailEnabled !== undefined && !notificationTypeInfo(p.type).hasEmail,
    );
    if (neverEmailed) {
      throw new BadRequestException(
        `"${notificationTypeInfo(neverEmailed.type).label}" is not sent by email.`,
      );
    }
    // Only what was sent, so changing one channel can't undo a change to the other
    for (const { type, inAppEnabled, emailEnabled } of preferences) {
      const changes = {
        ...(inAppEnabled !== undefined && { inAppEnabled }),
        ...(emailEnabled !== undefined && { emailEnabled }),
      };
      if (Object.keys(changes).length === 0) continue;
      await this.em.upsert(
        NotificationPreference,
        { user: userId, type, ...changes, updatedAt: new Date() },
        { onConflictFields: ['user', 'type'] },
      );
    }
    return await this.getSettings(userId);
  }

  /**
   * Of `userIds`, the users who get `type` by email: a verified address (so we only write to
   * people who showed it is theirs) and the notification on.
   */
  async recipients(
    userIds: number[],
    type: NotificationType,
    em: AnyEntityManager = this.em,
  ): Promise<User[]> {
    if (userIds.length === 0) return [];
    const [users, saved] = await Promise.all([
      em.find(User, {
        id: { $in: [...new Set(userIds)] },
        emailVerifiedAt: { $ne: null },
      }),
      em.find(NotificationPreference, { user: { $in: userIds }, type }),
    ]);
    const choice = new Map(saved.map((p) => [p.user.id, p.emailEnabled]));
    const byDefault = notificationTypeInfo(type).defaultEnabled;
    return users.filter((u) => choice.get(u.id) ?? byDefault);
  }

  /**
   * Records that a send-once email about `key` is going to the user. False when it
   * already went, so a job that runs again (or twice at once) sends it only once.
   */
  async claimSend(
    em: AnyEntityManager,
    user: User,
    type: NotificationType,
    key: string,
  ): Promise<boolean> {
    // Postgres logs an error for every insert that hits the unique key, and changing a grade
    // after the email went is common, so only a race gets as far as that
    if (await em.count(NotificationSent, { user, type, key })) return false;
    try {
      await em.insert(NotificationSent, {
        user,
        type,
        key,
        sentAt: new Date(),
      });
      return true;
    } catch (err) {
      if (err instanceof UniqueConstraintViolationException) return false;
      throw err;
    }
  }

  /**
   * Tells the student a teacher or TA graded, checked off or commented on their
   * submission. When that was the last step to grade, they get the assignment's notification
   * instead of both. A side task: it never fails the grading request.
   */
  async notifyGradePosted(submissionId: number): Promise<void> {
    try {
      const submission = await this.em.findOneOrFail(
        Submission,
        { id: submissionId },
        { populate: ['solution.user', 'solution.step.assignment.course'] },
      );
      const student = submission.solution.user;
      const { step } = submission.solution;
      const { assignment } = step;
      const { course } = assignment;
      const stepTitle = step.title || `Step ${step.order}`;
      const work = {
        grade: submission.solution.gradeOverride ?? submission.grade ?? null,
        points: step.points ?? null,
        hasFeedback: stripTags(submission.feedback_html ?? '') !== '',
      };
      const path = studentAssignmentPath(course.id, assignment.id);
      const told = await this.notifyAssignmentGraded(assignment.id, student.id);

      if (!told.inApp) {
        await this.inApp.tryDeliver(NotificationType.GRADE_POSTED, [
          {
            ...inAppMessages.gradePosted({
              step: stepTitle,
              assignment: assignment.title,
              ...work,
            }),
            userId: student.id,
            courseId: course.id,
            link: path,
          },
        ]);
      }

      if (told.email) return;
      const [recipient] = await this.recipients(
        [student.id],
        NotificationType.GRADE_POSTED,
      );
      if (!recipient) return;
      await this.mail.send({
        template: 'grade-posted',
        to: recipient.email,
        data: {
          firstName: recipient.firstName,
          assignmentTitle: assignment.title,
          stepTitle,
          courseTitle: course.title,
          ...work,
          link: appLink(path),
          settingsLink: settingsLink(),
        },
      });
    } catch (err) {
      this.logger.error(
        `Could not notify the student of the grade for submission ${submissionId}`,
        stackOf(err),
      );
    }
  }

  /**
   * Tells the student every step of an assignment is graded, once per assignment. Call it
   * after any grade is saved; it checks whether that was the last one. Returns how they
   * were told, if they were. A side task: it never throws, so it can't fail the grading.
   */
  async notifyAssignmentGraded(
    assignmentId: number,
    studentId: number,
  ): Promise<Delivery> {
    const told: Delivery = { email: false, inApp: false };
    try {
      // Its own copy, so steps the caller loaded before grading aren't stale here
      const em = this.em.fork();
      const assignment = await em.findOne(
        Assignment,
        {
          id: assignmentId,
          ...openToStudents(),
          course: { archivedAt: null },
        },
        { populate: ['course'] },
      );
      if (!assignment) return told;
      // Teachers and TAs try steps too, and their own runs aren't grades
      const enrolled = await em.count(CourseMembership, {
        course: assignment.course.id,
        user: studentId,
        role: CourseMembershipRole.STUDENT,
      });
      if (enrolled === 0) return told;

      const steps = await em.find(
        Step,
        { assignment: assignmentId, isDraft: false },
        { populate: ['gradingType'], orderBy: { order: 'asc' } },
      );
      const solutions = await em.find(
        Solution,
        { user: studentId, step: { $in: steps.map((s) => s.id) } },
        {
          populate: ['submissions'],
          // What they handed in and the feedback can be large, and aren't needed
          fields: [
            'step',
            'attempts',
            'isComplete',
            'gradeOverride',
            'submissions.grade',
            'submissions.status',
            'submissions.createdAt',
          ],
        },
      );
      const summary = assignmentGradeSummary(
        steps,
        new Map(solutions.map((s) => [s.step.id, s])),
      );
      if (!summary) return told;
      const override = await em.findOne(AssignmentGradeOverride, {
        assignment: assignmentId,
        user: studentId,
      });

      const grade = override?.grade ?? summary.grade;
      const path = studentAssignmentPath(assignment.course.id, assignmentId);
      const key = `assignment:${assignmentId}`;

      const reached = await this.inApp.tryDeliver(
        NotificationType.ASSIGNMENT_GRADED,
        [
          {
            ...inAppMessages.assignmentGraded(
              assignment.title,
              grade,
              summary.points,
            ),
            userId: studentId,
            courseId: assignment.course.id,
            link: path,
            onceKey: key,
          },
        ],
      );
      told.inApp = reached.has(studentId);

      const [recipient] = await this.recipients(
        [studentId],
        NotificationType.ASSIGNMENT_GRADED,
        em,
      );
      if (!recipient) return told;
      if (
        !(await this.claimSend(
          em,
          recipient,
          NotificationType.ASSIGNMENT_GRADED,
          key,
        ))
      ) {
        return told;
      }
      told.email = await this.mail.send({
        template: 'assignment-graded',
        to: recipient.email,
        data: {
          firstName: recipient.firstName,
          assignmentTitle: assignment.title,
          courseTitle: assignment.course.title,
          ...summary,
          grade,
          link: appLink(path),
          settingsLink: settingsLink(),
        },
      });
      if (!told.email) {
        // It never got into the queue, so let the next grade try again
        await em.nativeDelete(NotificationSent, {
          user: studentId,
          type: NotificationType.ASSIGNMENT_GRADED,
          key,
        });
      }
      return told;
    } catch (err) {
      this.logger.error(
        `Could not notify user ${studentId} that assignment ${assignmentId} is fully graded`,
        stackOf(err),
      );
      return told;
    }
  }

  /** Tells the platform admins a job failed. Never throws. */
  async notifyJobFailed(
    jobKey: string,
    jobName: string,
    error: string,
  ): Promise<void> {
    try {
      const em = this.em.fork();
      const admins = await em.find(
        User,
        { roles: { $contains: [Role.PLATFORM_ADMIN] } },
        { fields: ['id'] },
      );
      await this.inApp.tryDeliver(
        NotificationType.JOB_FAILED,
        admins.map(({ id }) => ({
          ...inAppMessages.jobFailed(jobName, error),
          userId: id,
          link: jobPath(jobKey),
        })),
      );
      const recipients = await this.recipients(
        admins.map((a) => a.id),
        NotificationType.JOB_FAILED,
        em,
      );
      await this.mail.sendMany(
        recipients.map((admin) => ({
          template: 'job-failed' as const,
          to: admin.email,
          data: {
            firstName: admin.firstName,
            jobName,
            error,
            link: appLink(jobPath(jobKey)),
            settingsLink: settingsLink(),
          },
        })),
      );
    } catch (err) {
      this.logger.error(
        `Could not tell admins that job ${jobKey} failed`,
        stackOf(err),
      );
    }
  }
}

function stripTags(html: string): string {
  return html
    .replace(/<[^<>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
}
