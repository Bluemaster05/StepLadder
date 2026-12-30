import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import { JobDefinition } from '../../jobs/jobDefinition';
import { Course } from '../../courses/entities/course.entity';
import { CourseMembership } from '../../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../../courses/enums/course-membership-role.enum';
import { Submission } from '../../submissions/entities/submission.entity';
import { GradingStatusEnum } from '../../submissions/enums/gradingStatus.enum';
import { MailService } from '../../mail/mail.service';
import { appLink, serverTimeZone } from '../../mail/mailConfig';
import { MailSettingsService } from '../../mail/mail-settings.service';
import type { EmailMessage } from '../../mail/emailMessage';
import { coursePath } from '../clientPaths';
import { InAppNotificationsService } from '../in-app-notifications.service';
import { courseMutes } from '../courseMutes';
import { inAppMessages } from '../inAppMessages';
import { NotificationsService, settingsLink } from '../notifications.service';
import { NotificationType } from '../notificationTypes';

/** The day in the Email page's time zone, e.g. "2026-12-21": a digest goes out once per day */
function dayKey(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Each morning, tells teachers and TAs how many submissions are waiting for them to
 * grade, per course. Nobody is told on a day with nothing waiting.
 */
@Injectable()
export class SendGradingDigestJob implements JobDefinition {
  readonly key = 'send-grading-digest';
  readonly name = 'Send grading summary';
  readonly description =
    'Notifies opted-in instructors and TAs daily about submissions awaiting review.';
  readonly defaultEveryMinutes = 24 * 60;
  readonly defaultCron = '0 7 * * *';
  // The server's zone to start with; admins can change it on the Jobs page
  get defaultTimezone() {
    return serverTimeZone();
  }

  constructor(
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
    private readonly mailSettings: MailSettingsService,
    private readonly inApp: InAppNotificationsService,
  ) {}

  async run(em: EntityManager, now = new Date()) {
    const waiting = await this.awaitingReviewByCourse(em);
    if (waiting.size === 0) return { courses: 0, emails: 0, inApp: 0 };

    const courseIds = [...waiting.keys()];
    const [courses, tas] = await Promise.all([
      em.find(Course, { id: { $in: courseIds }, archivedAt: null }),
      em.find(CourseMembership, {
        course: { $in: courseIds },
        role: CourseMembershipRole.TEACHING_ASSISTANT,
      }),
    ]);

    const muted = await courseMutes(
      em,
      [...courses.map((c) => c.teacher.id), ...tas.map((ta) => ta.user.id)],
      courseIds,
    );
    // Each grader's courses with work waiting: the teacher's and the ones they TA, except
    // ones they muted
    const coursesOf = new Map<number, Course[]>();
    const add = (userId: number, course: Course) => {
      if (muted.has(userId, course.id)) return;
      coursesOf.set(userId, [...(coursesOf.get(userId) ?? []), course]);
    };
    const byId = new Map(courses.map((c) => [c.id, c]));
    for (const course of courses) add(course.teacher.id, course);
    for (const ta of tas) {
      const course = byId.get(ta.course.id);
      if (course) add(ta.user.id, course);
    }

    const recipients = await this.notifications.recipients(
      [...coursesOf.keys()],
      NotificationType.GRADING_DIGEST,
      em,
    );
    const { timeZone } = await this.mailSettings.resolve();
    const key = `digest:${dayKey(now, timeZone)}`;
    const pathFor = (graderId: number, course: Course) =>
      coursePath(course.teacher.id === graderId ? 'teacher' : 'ta', course.id);
    const messages: EmailMessage[] = [];
    for (const grader of recipients) {
      if (
        !(await this.notifications.claimSend(
          em,
          grader,
          NotificationType.GRADING_DIGEST,
          key,
        ))
      ) {
        continue;
      }
      const theirs = coursesOf.get(grader.id) ?? [];
      messages.push({
        template: 'grading-digest',
        to: grader.email,
        data: {
          firstName: grader.firstName,
          courses: theirs.map((course) => ({
            title: course.title,
            awaitingReview: waiting.get(course.id) ?? 0,
            link: appLink(pathFor(grader.id, course)),
          })),
          settingsLink: settingsLink(),
        },
      });
    }
    const emails = await this.mail.sendMany(messages);
    const reached = await this.inApp.deliver(
      NotificationType.GRADING_DIGEST,
      [...coursesOf].map(([userId, theirs]) => ({
        ...inAppMessages.gradingDigest(
          theirs.map(({ id, title }) => ({
            title,
            awaitingReview: waiting.get(id) ?? 0,
          })),
        ),
        userId,
        // With several courses, the dashboard lists the ones with work waiting
        ...(theirs.length === 1
          ? { courseId: theirs[0].id, link: pathFor(userId, theirs[0]) }
          : {
              link: theirs.some((c) => c.teacher.id === userId)
                ? '/teacher/dashboard'
                : '/student/dashboard',
            }),
        onceKey: key,
      })),
    );
    return { courses: courses.length, emails, inApp: reached.size };
  }

  /** Course id to the number of submissions waiting on a teacher or TA. */
  private async awaitingReviewByCourse(
    em: EntityManager,
  ): Promise<Map<number, number>> {
    const submissions = await em.find(
      Submission,
      {
        status: GradingStatusEnum.AWAITING_REVIEW,
        solution: { step: { assignment: { course: { archivedAt: null } } } },
      },
      {
        populate: ['solution.step.assignment'],
        fields: ['id', 'solution.step.assignment.course'],
      },
    );
    const counts = new Map<number, number>();
    for (const s of submissions) {
      const courseId = s.solution.step.assignment.course.id;
      counts.set(courseId, (counts.get(courseId) ?? 0) + 1);
    }
    return counts;
  }
}
