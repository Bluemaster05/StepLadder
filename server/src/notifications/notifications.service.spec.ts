import type { MockInstance } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { UniqueConstraintViolationException } from '@mikro-orm/postgresql';
import { NotificationsService } from './notifications.service';
import type { InAppNotificationsService } from './in-app-notifications.service';
import { NotificationPreference } from './entities/notification-preference.entity';
import { NotificationSent } from './entities/notification-sent.entity';
import { NotificationType } from './notificationTypes';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import type { MailService } from '../mail/mail.service';
import { stub } from '../test-utils/stub';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

describe('NotificationsService', () => {
  let em: MockEntityManager;
  let service: NotificationsService;
  const mail = { send: vi.fn(), sendMany: vi.fn() };
  const tryDeliver = vi.fn<InAppNotificationsService['tryDeliver']>();

  const user = (id: number, roles: Role[], verified = true) =>
    Object.assign(new User(), {
      id,
      email: `u${id}@example.com`,
      firstName: `U${id}`,
      roles,
      emailVerifiedAt: verified ? new Date() : null,
    });
  const pref = (
    userId: number,
    type: NotificationType,
    emailEnabled: boolean,
  ) =>
    Object.assign(new NotificationPreference(), {
      user: { id: userId },
      type,
      emailEnabled,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    tryDeliver.mockResolvedValue(new Set());
    em = createMockEntityManager();
    service = new NotificationsService(
      asEntityManager(em),
      stub<MailService>(mail),
      stub<InAppNotificationsService>({ tryDeliver }),
    );
  });

  describe('getSettings', () => {
    it("lists only a student's notifications, on by default", async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      em.count.mockResolvedValue(0);

      const settings = await service.getSettings(1);

      expect(settings.emailVerified).toBe(true);
      // Null: never sent by email
      expect(
        settings.preferences.map((p) => [
          p.type,
          p.inAppEnabled,
          p.emailEnabled,
        ]),
      ).toEqual([
        [NotificationType.DUE_REMINDER, true, true],
        [NotificationType.GRADE_POSTED, true, true],
        [NotificationType.ASSIGNMENT_GRADED, true, true],
        [NotificationType.NEW_ASSIGNMENT, true, null],
        [NotificationType.DUE_DATE_CHANGED, true, null],
        [NotificationType.COURSE_ADDED, true, null],
      ]);
    });

    it('adds the grading summary for a TA, and shows saved choices', async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      em.count.mockResolvedValue(1);
      em.find.mockResolvedValue([
        pref(1, NotificationType.GRADE_POSTED, false),
      ]);

      const settings = await service.getSettings(1);

      const byType = new Map(settings.preferences.map((p) => [p.type, p]));
      expect(byType.get(NotificationType.GRADE_POSTED)).toMatchObject({
        inAppEnabled: true,
        emailEnabled: false,
      });
      expect([...byType.keys()]).toEqual(
        expect.arrayContaining([
          NotificationType.GRADING_DIGEST,
          NotificationType.GRADING_FAILED,
        ]),
      );
    });

    it('gives a teacher-admin the grading summary and failed jobs', async () => {
      em.findOneOrFail.mockResolvedValue(
        user(1, [Role.TEACHER, Role.PLATFORM_ADMIN]),
      );
      const settings = await service.getSettings(1);
      expect(settings.preferences.map((p) => p.type)).toEqual([
        NotificationType.GRADING_DIGEST,
        NotificationType.GRADING_FAILED,
        NotificationType.JOB_FAILED,
      ]);
    });
  });

  describe('updateSettings', () => {
    it('saves only the channel that was sent', async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      await service.updateSettings(1, {
        preferences: [
          { type: NotificationType.DUE_REMINDER, emailEnabled: false },
        ],
      });
      expect(em.upsert).toHaveBeenCalledExactlyOnceWith(
        NotificationPreference,
        {
          user: 1,
          type: NotificationType.DUE_REMINDER,
          emailEnabled: false,
          updatedAt: expect.any(Date) as Date,
        },
        { onConflictFields: ['user', 'type'] },
      );
    });

    it('refuses to email a notification that only shows in the app', async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      await expect(
        service.updateSettings(1, {
          preferences: [
            { type: NotificationType.NEW_ASSIGNMENT, emailEnabled: true },
          ],
        }),
      ).rejects.toThrow('not sent by email');
      expect(em.upsert).not.toHaveBeenCalled();
    });

    it("refuses a notification that isn't for the account", async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      await expect(
        service.updateSettings(1, {
          preferences: [
            { type: NotificationType.JOB_FAILED, inAppEnabled: true },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(em.upsert).not.toHaveBeenCalled();
    });
  });

  describe('recipients', () => {
    it('keeps verified users with the notification on, by choice or default', async () => {
      const on = user(1, [Role.STUDENT]);
      const off = user(2, [Role.STUDENT]);
      const byDefault = user(3, [Role.STUDENT]);
      em.find
        .mockResolvedValueOnce([on, off, byDefault])
        .mockResolvedValueOnce([
          pref(1, NotificationType.DUE_REMINDER, true),
          pref(2, NotificationType.DUE_REMINDER, false),
        ]);

      await expect(
        service.recipients([1, 2, 3, 4], NotificationType.DUE_REMINDER),
      ).resolves.toEqual([on, byDefault]);
      expect(em.find).toHaveBeenCalledWith(User, {
        id: { $in: [1, 2, 3, 4] },
        emailVerifiedAt: { $ne: null },
      });
    });

    it('asks for nobody when given nobody', async () => {
      await expect(
        service.recipients([], NotificationType.DUE_REMINDER),
      ).resolves.toEqual([]);
      expect(em.find).not.toHaveBeenCalled();
    });
  });

  describe('claimSend', () => {
    it('records the send once', async () => {
      const u = user(1, [Role.STUDENT]);
      await expect(
        service.claimSend(
          asEntityManager(em),
          u,
          NotificationType.DUE_REMINDER,
          'assignment:1',
        ),
      ).resolves.toBe(true);
      expect(em.insert).toHaveBeenCalledWith(
        NotificationSent,
        expect.objectContaining({ user: u, key: 'assignment:1' }),
      );

      em.insert.mockRejectedValueOnce(
        new UniqueConstraintViolationException(new Error('duplicate')),
      );
      await expect(
        service.claimSend(
          asEntityManager(em),
          u,
          NotificationType.DUE_REMINDER,
          'assignment:1',
        ),
      ).resolves.toBe(false);
    });

    it('does not try to record a send that already went', async () => {
      em.count.mockResolvedValueOnce(1);
      await expect(
        service.claimSend(
          asEntityManager(em),
          user(1, [Role.STUDENT]),
          NotificationType.DUE_REMINDER,
          'assignment:1',
        ),
      ).resolves.toBe(false);
      expect(em.insert).not.toHaveBeenCalled();
    });
  });

  describe('notifyGradePosted', () => {
    // Whether it was the last step to grade is covered in notifications.e2e-spec
    let assignmentGraded: MockInstance<
      NotificationsService['notifyAssignmentGraded']
    >;
    beforeEach(() => {
      assignmentGraded = vi
        .spyOn(service, 'notifyAssignmentGraded')
        .mockResolvedValue({ email: false, inApp: false });
    });

    it("sends only the assignment's notification for the last step", async () => {
      em.findOneOrFail.mockResolvedValue(
        submission(user(1, [Role.STUDENT]), ''),
      );
      assignmentGraded.mockResolvedValue({ email: true, inApp: true });

      await service.notifyGradePosted(5);

      expect(assignmentGraded).toHaveBeenCalledWith(4, 1);
      expect(mail.send).not.toHaveBeenCalled();
      expect(tryDeliver).not.toHaveBeenCalled();
    });

    it("uses the step's notification where the assignment's is turned off", async () => {
      const student = user(1, [Role.STUDENT]);
      em.findOneOrFail.mockResolvedValue(submission(student, ''));
      em.find.mockResolvedValueOnce([student]).mockResolvedValueOnce([]);
      assignmentGraded.mockResolvedValue({ email: false, inApp: true });

      await service.notifyGradePosted(5);

      expect(tryDeliver).not.toHaveBeenCalled();
      expect(mail.send).toHaveBeenCalledWith(
        expect.objectContaining({ template: 'grade-posted' }),
      );
    });

    const submission = (student: User, feedback: string) => ({
      id: 5,
      grade: 8,
      feedback_html: feedback,
      solution: {
        user: student,
        step: {
          title: 'Write tests',
          order: 2,
          points: 10,
          assignment: {
            id: 4,
            title: 'Lab 3',
            course: { id: 3, title: 'CS 101' },
          },
        },
      },
    });

    it('emails the student their grade and a link to the assignment', async () => {
      const student = user(1, [Role.STUDENT]);
      em.findOneOrFail.mockResolvedValue(submission(student, '<p>Nice</p>'));
      em.find.mockResolvedValueOnce([student]).mockResolvedValueOnce([]);

      await service.notifyGradePosted(5);

      expect(mail.send).toHaveBeenCalledWith({
        template: 'grade-posted',
        to: 'u1@example.com',
        data: expect.objectContaining({
          grade: 8,
          points: 10,
          hasFeedback: true,
          stepTitle: 'Write tests',
          link: expect.stringMatching(
            /\/student\/courses\/3\/assignments\/4$/,
          ) as string,
        }) as unknown,
      });
      expect(tryDeliver).toHaveBeenCalledWith(NotificationType.GRADE_POSTED, [
        expect.objectContaining({
          userId: 1,
          courseId: 3,
          link: '/student/courses/3/assignments/4',
        }),
      ]);
    });

    it('skips a student who turned it off, and never throws', async () => {
      const student = user(1, [Role.STUDENT]);
      em.findOneOrFail.mockResolvedValue(submission(student, '<p></p>'));
      em.find
        .mockResolvedValueOnce([student])
        .mockResolvedValueOnce([pref(1, NotificationType.GRADE_POSTED, false)]);
      await service.notifyGradePosted(5);
      expect(mail.send).not.toHaveBeenCalled();

      em.findOneOrFail.mockRejectedValue(new Error('db down'));
      await expect(service.notifyGradePosted(5)).resolves.toBeUndefined();
    });
  });

  it('tells the admins a job failed, by email if they want', async () => {
    const admin = user(9, [Role.PLATFORM_ADMIN]);
    em.find
      .mockResolvedValueOnce([{ id: 9 }])
      .mockResolvedValueOnce([admin])
      .mockResolvedValueOnce([]);

    await service.notifyJobFailed('prune-old-logs', 'Delete old logs', 'boom');

    expect(mail.sendMany).toHaveBeenCalledWith([
      expect.objectContaining({
        template: 'job-failed',
        to: 'u9@example.com',
        data: expect.objectContaining({
          jobName: 'Delete old logs',
          error: 'boom',
          link: expect.stringMatching(
            /\/teacher\/jobs\/prune-old-logs$/,
          ) as string,
        }) as unknown,
      }),
    ]);
    expect(tryDeliver).toHaveBeenCalledWith(NotificationType.JOB_FAILED, [
      expect.objectContaining({
        userId: 9,
        link: '/teacher/jobs/prune-old-logs',
      }),
    ]);
  });
});
