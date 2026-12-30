import { describe, it, expect, beforeEach } from 'vitest';
import { claimCourseInvites } from './claimCourseInvites';
import { CourseInvite } from './entities/course-invite.entity';
import { CourseMembership } from './entities/course-membership.entity';
import { CourseMembershipRole } from './enums/course-membership-role.enum';
import { Course } from './entities/course.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { Role } from '../users/enums/role.enum';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';

describe('claimCourseInvites', () => {
  let em: MockEntityManager;

  const student = {
    id: 7,
    email: 'ada@example.com',
    roles: [Role.STUDENT],
    emailVerifiedAt: new Date(),
  };
  const course = (id: number) =>
    Object.assign(new Course(), { id, title: `Course ${id}` });
  const invite = (courseId: number) =>
    Object.assign(new CourseInvite(), {
      id: courseId * 10,
      course: course(courseId),
      email: student.email,
      role: CourseMembershipRole.STUDENT,
    });

  beforeEach(() => {
    em = createMockEntityManager();
  });

  it('does nothing when the email has no invites', async () => {
    await expect(
      claimCourseInvites(asEntityManager(em), student),
    ).resolves.toBe(0);
    expect(em.find).toHaveBeenCalledWith(
      CourseInvite,
      { email: 'ada@example.com', course: { archivedAt: null } },
      { populate: ['course'] },
    );
    expect(em.create).not.toHaveBeenCalled();
    expect(em.flush).not.toHaveBeenCalled();
  });

  it('turns each invite into a membership and deletes the invites', async () => {
    const invites = [invite(3), invite(4)];
    em.find.mockResolvedValueOnce(invites).mockResolvedValueOnce([]);

    await expect(
      claimCourseInvites(asEntityManager(em), student),
    ).resolves.toBe(2);

    expect(em.find).toHaveBeenCalledWith(CourseMembership, {
      user: 7,
      course: { $in: [3, 4] },
    });
    expect(em.create).toHaveBeenCalledTimes(2);
    expect(em.create).toHaveBeenCalledWith(CourseMembership, {
      course: invites[0].course,
      user: { id: 7 },
      role: CourseMembershipRole.STUDENT,
    });
    expect(em.remove).toHaveBeenCalledWith(invites[0]);
    expect(em.remove).toHaveBeenCalledWith(invites[1]);
    expect(em.flush).toHaveBeenCalledTimes(1);
    expect(em.insertMany).toHaveBeenCalledWith(Notification, [
      expect.objectContaining({ user: 7, link: '/student/courses/3' }),
      expect.objectContaining({ user: 7, link: '/student/courses/4' }),
    ]);
  });

  it('skips courses the student is already in, but still deletes those invites', async () => {
    const invites = [invite(3), invite(4)];
    em.find
      .mockResolvedValueOnce(invites)
      .mockResolvedValueOnce([
        Object.assign(new CourseMembership(), { course: course(3) }),
      ]);

    await expect(
      claimCourseInvites(asEntityManager(em), student),
    ).resolves.toBe(1);

    expect(em.create).toHaveBeenCalledTimes(1);
    expect(em.create).toHaveBeenCalledWith(
      CourseMembership,
      expect.objectContaining({ course: invites[1].course }),
    );
    expect(em.remove).toHaveBeenCalledTimes(2);
  });

  it('leaves the invites alone for a student whose email is not verified', async () => {
    await expect(
      claimCourseInvites(
        asEntityManager(em),
        { ...student, emailVerifiedAt: null },
        { dropIfNotStudent: true },
      ),
    ).resolves.toBe(0);

    expect(em.find).not.toHaveBeenCalled();
    expect(em.remove).not.toHaveBeenCalled();
  });

  it.each([
    ['a teacher', [Role.TEACHER]],
    ['a platform admin', [Role.PLATFORM_ADMIN]],
  ])('leaves the invites alone for %s', async (_label, roles) => {
    await expect(
      claimCourseInvites(asEntityManager(em), { ...student, roles }),
    ).resolves.toBe(0);

    expect(em.find).not.toHaveBeenCalled();
    expect(em.remove).not.toHaveBeenCalled();
    expect(em.flush).not.toHaveBeenCalled();
  });

  it.each([
    ['a teacher', [Role.TEACHER]],
    ['a platform admin', [Role.PLATFORM_ADMIN]],
  ])(
    'drops the invites for %s when asked, without joining',
    async (_label, roles) => {
      const invites = [invite(3)];
      em.find.mockResolvedValueOnce(invites);

      await expect(
        claimCourseInvites(
          asEntityManager(em),
          { ...student, roles },
          { dropIfNotStudent: true },
        ),
      ).resolves.toBe(0);

      expect(em.find).toHaveBeenCalledTimes(1);
      expect(em.create).not.toHaveBeenCalled();
      expect(em.remove).toHaveBeenCalledWith(invites[0]);
      expect(em.flush).toHaveBeenCalledTimes(1);
    },
  );
});
