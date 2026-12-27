import type { MockInstance } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { UniqueConstraintViolationException } from '@mikro-orm/postgresql';
import { NotificationsService } from './notifications.service';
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

  const user = (id: number, roles: Role[], verified = true) =>
    Object.assign(new User(), {
      id,
      email: `u${id}@example.com`,
      firstName: `U${id}`,
      roles,
      emailVerifiedAt: verified ? new Date() : null,
    });
  const pref = (userId: number, type: NotificationType, enabled: boolean) =>
    Object.assign(new NotificationPreference(), {
      user: { id: userId },
      type,
      enabled,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    em = createMockEntityManager();
    service = new NotificationsService(
      asEntityManager(em),
      stub<MailService>(mail),
    );
  });

  describe('getSettings', () => {
    it("lists only a student's notifications, on by default", async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      em.count.mockResolvedValue(0);

      const settings = await service.getSettings(1);

      expect(settings.emailVerified).toBe(true);
      expect(settings.preferences.map((p) => [p.type, p.enabled])).toEqual([
        [NotificationType.DUE_REMINDER, true],
        [NotificationType.GRADE_POSTED, true],
        [NotificationType.ASSIGNMENT_GRADED, true],
      ]);
    });

    it('adds the grading summary for a TA, and shows saved choices', async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      em.count.mockResolvedValue(1);
      em.find.mockResolvedValue([
        pref(1, NotificationType.GRADE_POSTED, false),
      ]);

      const settings = await service.getSettings(1);

      expect(settings.preferences.map((p) => [p.type, p.enabled])).toEqual([
        [NotificationType.DUE_REMINDER, true],
        [NotificationType.GRADE_POSTED, false],
        [NotificationType.ASSIGNMENT_GRADED, true],
        [NotificationType.GRADING_DIGEST, true],
      ]);
    });

    it('gives a teacher-admin the grading summary and failed jobs', async () => {
      em.findOneOrFail.mockResolvedValue(
        user(1, [Role.TEACHER, Role.PLATFORM_ADMIN]),
      );
      const settings = await service.getSettings(1);
      expect(settings.preferences.map((p) => p.type)).toEqual([
        NotificationType.GRADING_DIGEST,
        NotificationType.JOB_FAILED,
      ]);
    });
  });

  describe('updateSettings', () => {
    it('saves the choices', async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      await service.updateSettings(1, {
        preferences: [{ type: NotificationType.DUE_REMINDER, enabled: false }],
      });
      expect(em.upsertMany).toHaveBeenCalledWith(
        NotificationPreference,
        [
          expect.objectContaining({
            user: 1,
            type: NotificationType.DUE_REMINDER,
            enabled: false,
          }),
        ],
        { onConflictFields: ['user', 'type'] },
      );
    });

    it("refuses a notification that isn't for the account", async () => {
      em.findOneOrFail.mockResolvedValue(user(1, [Role.STUDENT]));
      await expect(
        service.updateSettings(1, {
          preferences: [{ type: NotificationType.JOB_FAILED, enabled: true }],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(em.upsertMany).not.toHaveBeenCalled();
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
    let assignmentEmail: MockInstance<
      NotificationsService['notifyAssignmentGraded']
    >;
    beforeEach(() => {
      assignmentEmail = vi
        .spyOn(service, 'notifyAssignmentGraded')
        .mockResolvedValue(false);
    });

    it("sends only the assignment's email for the last step", async () => {
      em.findOneOrFail.mockResolvedValue(
        submission(user(1, [Role.STUDENT]), ''),
      );
      assignmentEmail.mockResolvedValue(true);

      await service.notifyGradePosted(5);

      expect(assignmentEmail).toHaveBeenCalledWith(4, 1);
      expect(mail.send).not.toHaveBeenCalled();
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

  it('emails the admins who want failed-job emails', async () => {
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
  });
});
