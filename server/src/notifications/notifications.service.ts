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
import { MailService } from '../mail/mail.service';
import { appLink } from '../mail/mailConfig';
import { stackOf } from '../logging/stackOf';
import { NotificationPreference } from './entities/notification-preference.entity';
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

/**
 * Notification emails: each user's choices of which they get, and sending the ones that
 * happen as people use the app (grades, failed jobs). The scheduled ones (due reminders,
 * grading digest) are platform jobs in ./jobs.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly mail: MailService,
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
    const enabled = new Map(saved.map((p) => [p.type, p.enabled]));
    return {
      emailVerified: !!user.emailVerifiedAt,
      preferences: NOTIFICATION_TYPES.filter((t) => t.appliesTo(audience)).map(
        (t) => ({
          type: t.type,
          label: t.label,
          description: t.description,
          enabled: enabled.get(t.type) ?? t.defaultEnabled,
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
        `The ${notificationTypeInfo(refused.type).label} notification is not for your account`,
      );
    }
    if (preferences.length > 0) {
      await this.em.upsertMany(
        NotificationPreference,
        preferences.map((p) => ({
          user: userId,
          type: p.type,
          enabled: p.enabled,
          updatedAt: new Date(),
        })),
        { onConflictFields: ['user', 'type'] },
      );
    }
    return await this.getSettings(userId);
  }

  /**
   * Of `userIds`, the users who get `type`: a verified email (so we only write to people
   * who showed the address is theirs) and the notification on.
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
    const choice = new Map(saved.map((p) => [p.user.id, p.enabled]));
    const byDefault = notificationTypeInfo(type).defaultEnabled;
    return users.filter((u) => choice.get(u.id) ?? byDefault);
  }

  /**
   * Records that a scheduled notification about `key` is going to the user. False when it
   * already went, so a job that runs again (or twice at once) sends it only once.
   */
  async claimSend(
    em: AnyEntityManager,
    user: User,
    type: NotificationType,
    key: string,
  ): Promise<boolean> {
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
   * submission. A side task: it never fails the grading request.
   */
  async notifyGradePosted(submissionId: number): Promise<void> {
    try {
      const submission = await this.em.findOneOrFail(
        Submission,
        { id: submissionId },
        { populate: ['solution.user', 'solution.step.assignment.course'] },
      );
      const student = submission.solution.user;
      const [recipient] = await this.recipients(
        [student.id],
        NotificationType.GRADE_POSTED,
      );
      if (!recipient) return;
      const step = submission.solution.step;
      const assignment = step.assignment;
      const course = assignment.course;
      await this.mail.send({
        template: 'grade-posted',
        to: recipient.email,
        data: {
          firstName: recipient.firstName,
          assignmentTitle: assignment.title,
          stepTitle: step.title || `Step ${step.order}`,
          courseTitle: course.title,
          grade: submission.solution.gradeOverride ?? submission.grade ?? null,
          points: step.points ?? null,
          hasFeedback: stripTags(submission.feedback_html ?? '') !== '',
          link: appLink(
            `/student/courses/${course.id}/assignments/${assignment.id}`,
          ),
          settingsLink: settingsLink(),
        },
      });
    } catch (err) {
      this.logger.error(
        `Could not send the grade email for submission ${submissionId}`,
        stackOf(err),
      );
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
            link: appLink(`/teacher/jobs/${encodeURIComponent(jobKey)}`),
            settingsLink: settingsLink(),
          },
        })),
      );
    } catch (err) {
      this.logger.error(
        `Could not email admins that job ${jobKey} failed`,
        stackOf(err),
      );
    }
  }
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
}
