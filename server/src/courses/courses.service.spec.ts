import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Collection } from '@mikro-orm/core';
import { UniqueConstraintViolationException } from '@mikro-orm/postgresql';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { CoursesService } from './courses.service';
import { Course } from './entities/course.entity';
import { CourseMembership } from './entities/course-membership.entity';
import { CourseMembershipRole } from './enums/course-membership-role.enum';
import { CourseRole } from './enums/course-role.enum';
import { Semester } from './enums/semester.enum';
import { UsersService } from '../users/users.service';
import type { SignUpDomainsService } from '../sign-up/sign-up-domains.service';
import { AccountEmailsService } from '../auth/account-emails.service';
import { User } from '../users/entities/user.entity';
import { Role } from '../users/enums/role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import {
  asEntityManager,
  createMockEntityManager,
} from '../test-utils/mock-entity-manager';
import { stub } from '../test-utils/stub';
import { CourseInvite } from './entities/course-invite.entity';
import { CourseVisit } from './entities/course-visit.entity';
import { CourseInviteStatus } from './enums/course-invite-status.enum';
import type { EventNotificationsService } from '../notifications/event-notifications.service';

// The entities here are plain objects, not managed by an EntityManager, so assign() just copies
vi.mock('@mikro-orm/postgresql', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mikro-orm/postgresql')>();
  return {
    ...actual,
    wrap: <T extends object>(entity: T) => ({
      assign: (data: Partial<T>) => Object.assign(entity, data),
    }),
  };
});

describe('CoursesService', () => {
  const teacher: JwtPayload = {
    id: 5,
    email: 'teacher@test.local',
    roles: [Role.TEACHER],
  };
  const student: JwtPayload = {
    id: 7,
    email: 'student@test.local',
    roles: [Role.STUDENT],
  };
  const admin: JwtPayload = {
    id: 1,
    email: 'admin@test.local',
    roles: [Role.PLATFORM_ADMIN],
  };
  const createdAt = new Date('2026-08-01T00:00:00.000Z');

  const makeCourse = (overrides: Partial<Course> = {}): Course =>
    Object.assign(new Course(), {
      id: 3,
      title: 'Web Services',
      sequence_number: 465,
      semester: Semester.Fall,
      year: 2026,
      createdAt,
      updatedAt: createdAt,
      teacher: Object.assign(new User(), { id: teacher.id }),
      ...overrides,
    });

  const makeMembership = (
    role: CourseMembershipRole,
    course = makeCourse(),
  ): CourseMembership =>
    Object.assign(new CourseMembership(), {
      id: 40,
      role,
      course,
      user: Object.assign(new User(), { id: student.id }),
    });

  let em: ReturnType<typeof createMockEntityManager>;
  let usersFindOne: ReturnType<typeof vi.fn>;
  const sendCourseInvites = vi.fn();
  const notifyCourseAdded = vi.fn();
  const notifyCourseRoleChanged = vi.fn();
  let service: CoursesService;

  beforeEach(() => {
    vi.clearAllMocks();
    em = createMockEntityManager();
    usersFindOne = vi.fn();
    service = new CoursesService(
      asEntityManager(em),
      stub<UsersService>({ findOne: usersFindOne }),
      stub<AccountEmailsService>({ sendCourseInvites }),
      stub<SignUpDomainsService>({
        refused: () => Promise.resolve(new Set<string>()),
      }),
      stub<EventNotificationsService>({
        notifyCourseAdded,
        notifyCourseRoleChanged,
      }),
    );
  });

  describe('findCourseEntity', () => {
    it("finds a teacher's own course", async () => {
      const course = makeCourse();
      em.findOne.mockResolvedValue(course);
      await expect(service.findCourseEntity(3, teacher)).resolves.toEqual({
        course,
        role: CourseRole.TEACHER,
      });
      expect(em.findOne).toHaveBeenCalledWith(
        Course,
        { id: 3, teacher: { id: teacher.id } },
        { populate: ['teacher'] },
      );
    });

    it("404s a course the teacher doesn't teach", async () => {
      await expect(service.findCourseEntity(3, teacher)).rejects.toThrow(
        'Course with id 3 not found',
      );
    });

    it('404s every course for a platform admin without querying', async () => {
      await expect(service.findCourseEntity(3, admin)).rejects.toThrow(
        NotFoundException,
      );
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it('maps memberships to student and TA roles', async () => {
      em.findOne.mockResolvedValueOnce(
        makeMembership(CourseMembershipRole.STUDENT),
      );
      await expect(service.findCourseEntity(3, student)).resolves.toMatchObject(
        { role: CourseRole.STUDENT },
      );
      em.findOne.mockResolvedValueOnce(
        makeMembership(CourseMembershipRole.TEACHING_ASSISTANT),
      );
      await expect(service.findCourseEntity(3, student)).resolves.toMatchObject(
        { role: CourseRole.TEACHING_ASSISTANT },
      );
    });

    it('404s a course the user is not a member of', async () => {
      await expect(service.findCourseEntity(3, student)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('DTO teacher_id', () => {
    it('reads the id from a populated teacher', async () => {
      em.findOne.mockResolvedValue(makeCourse());
      await expect(service.findOne(3, teacher)).resolves.toEqual({
        id: 3,
        title: 'Web Services',
        sequence_number: 465,
        semester: Semester.Fall,
        year: 2026,
        createdAt,
        updatedAt: createdAt,
        archivedAt: null,
        teacher_id: teacher.id,
        role: CourseRole.TEACHER,
      });
    });

    it('accepts a bare foreign key number', async () => {
      const course = makeCourse();
      Object.assign(course, { teacher: 12 });
      em.findOne.mockResolvedValue(course);
      await expect(service.findOne(3, teacher)).resolves.toMatchObject({
        teacher_id: 12,
      });
    });

    it('falls back to 0 for a teacher without a numeric id', async () => {
      const course = makeCourse();
      Object.assign(course, { teacher: { id: 'x' } });
      em.findOne.mockResolvedValue(course);
      await expect(service.findOne(3, teacher)).resolves.toMatchObject({
        teacher_id: 0,
      });
      Object.assign(course, { teacher: null });
      await expect(service.findOne(3, teacher)).resolves.toMatchObject({
        teacher_id: 0,
      });
    });
  });

  describe('create', () => {
    it('creates the course owned by the teacher', async () => {
      em.create.mockImplementation((_entity: unknown, data: object) =>
        Object.assign(makeCourse(), data),
      );
      const result = await service.create(
        { title: 'New', year: 2027 },
        teacher,
      );
      expect(em.create).toHaveBeenCalledWith(Course, {
        title: 'New',
        year: 2027,
        teacher: { id: teacher.id },
      });
      expect(em.persist).toHaveBeenCalled();
      expect(em.flush).toHaveBeenCalled();
      expect(result).toMatchObject({
        title: 'New',
        teacher_id: teacher.id,
        role: CourseRole.TEACHER,
      });
    });
  });

  describe('findAll', () => {
    const makeVisit = (course: Course, visitedAt: string): CourseVisit =>
      Object.assign(new CourseVisit(), {
        course,
        visitedAt: new Date(visitedAt),
      });

    it("lists a teacher's courses", async () => {
      em.find
        .mockResolvedValueOnce([makeCourse(), makeCourse({ id: 4 })])
        .mockResolvedValueOnce([]);
      const result = await service.findAll(teacher);
      expect(em.find).toHaveBeenCalledWith(
        Course,
        { teacher: { id: teacher.id }, archivedAt: null },
        { populate: ['teacher'] },
      );
      // Never opened and added at the same time: the newer id first
      expect(result.map((c) => [c.id, c.role])).toEqual([
        [4, CourseRole.TEACHER],
        [3, CourseRole.TEACHER],
      ]);
    });

    it('puts the most recently opened course first', async () => {
      const [first, second, neverOpened] = [3, 4, 5].map((id) =>
        makeCourse({ id }),
      );
      const brandNew = makeCourse({
        id: 6,
        createdAt: new Date('2026-09-15T00:00:00.000Z'),
      });
      em.find
        .mockResolvedValueOnce([neverOpened, first, second, brandNew])
        .mockResolvedValueOnce([
          makeVisit(first, '2026-09-10T00:00:00.000Z'),
          makeVisit(second, '2026-09-20T00:00:00.000Z'),
        ]);
      const result = await service.findAll(teacher);
      expect(em.find).toHaveBeenLastCalledWith(CourseVisit, {
        user: teacher.id,
        course: { $in: [5, 3, 4, 6] },
      });
      expect(result.map((c) => c.id)).toEqual([4, 6, 3, 5]);
    });

    it('returns nothing for a platform admin', async () => {
      await expect(service.findAll(admin)).resolves.toEqual([]);
      expect(em.find).not.toHaveBeenCalled();
    });

    it("lists a member's courses with their role in each", async () => {
      const course = makeCourse();
      em.find
        .mockResolvedValueOnce([
          makeMembership(
            CourseMembershipRole.TEACHING_ASSISTANT,
            makeCourse({ id: 4 }),
          ),
          makeMembership(CourseMembershipRole.STUDENT, course),
        ])
        // Opened after they joined, so it moves ahead of the other
        .mockResolvedValueOnce([makeVisit(course, '2999-01-01T00:00:00.000Z')]);
      const result = await service.findAll(student);
      expect(em.find).toHaveBeenCalledWith(
        CourseMembership,
        { user: { id: student.id }, course: { archivedAt: null } },
        { populate: ['course', 'course.teacher'] },
      );
      expect(result.map((c) => [c.id, c.role])).toEqual([
        [3, CourseRole.STUDENT],
        [4, CourseRole.TEACHING_ASSISTANT],
      ]);
    });

    it("lists only a teacher's archived courses when asked", async () => {
      const archivedAt = new Date('2026-12-01T00:00:00.000Z');
      em.find.mockResolvedValue([makeCourse({ archivedAt })]);
      const result = await service.findAll(teacher, true);
      expect(em.find).toHaveBeenCalledWith(
        Course,
        { teacher: { id: teacher.id }, archivedAt: { $ne: null } },
        { populate: ['teacher'] },
      );
      expect(result[0].archivedAt).toEqual(archivedAt);
    });

    it("lists only a member's archived courses when asked", async () => {
      em.find.mockResolvedValue([]);
      await service.findAll(student, true);
      expect(em.find).toHaveBeenCalledWith(
        CourseMembership,
        { user: { id: student.id }, course: { archivedAt: { $ne: null } } },
        { populate: ['course', 'course.teacher'] },
      );
    });
  });

  describe('recordVisit', () => {
    it('saves when the user opened the course', async () => {
      em.findOne.mockResolvedValue(makeCourse());
      await service.recordVisit(3, teacher);
      expect(em.upsert).toHaveBeenCalledWith(
        CourseVisit,
        { user: teacher.id, course: 3, visitedAt: expect.any(Date) as Date },
        { onConflictFields: ['user', 'course'] },
      );
    });

    it("404s a course that isn't theirs, saving nothing", async () => {
      await expect(service.recordVisit(3, student)).rejects.toThrow(
        NotFoundException,
      );
      expect(em.upsert).not.toHaveBeenCalled();
    });
  });

  describe('findAllMembers', () => {
    const withMembers = (members: CourseMembership[]) =>
      makeCourse({
        memberships: stub<Collection<CourseMembership>>({
          getItems: () => members,
        }),
      });

    it('returns the members for the teacher and TAs', async () => {
      const members = [makeMembership(CourseMembershipRole.STUDENT)];
      em.findOne
        .mockResolvedValueOnce(makeCourse())
        .mockResolvedValueOnce(withMembers(members));
      await expect(service.findAllMembers(3, teacher)).resolves.toBe(members);
      expect(em.findOne).toHaveBeenLastCalledWith(
        Course,
        { id: 3 },
        { populate: ['memberships', 'memberships.user'] },
      );

      em.findOne
        .mockResolvedValueOnce(
          makeMembership(CourseMembershipRole.TEACHING_ASSISTANT),
        )
        .mockResolvedValueOnce(withMembers(members));
      await expect(service.findAllMembers(3, student)).resolves.toBe(members);
    });

    it('forbids students', async () => {
      em.findOne.mockResolvedValueOnce(
        makeMembership(CourseMembershipRole.STUDENT),
      );
      await expect(service.findAllMembers(3, student)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('404s if the course is gone by the time members are loaded', async () => {
      em.findOne
        .mockResolvedValueOnce(makeCourse())
        .mockResolvedValueOnce(null);
      await expect(service.findAllMembers(3, teacher)).rejects.toThrow(
        'Course with id 3 not found',
      );
    });
  });

  describe('findOneMember', () => {
    it('returns the membership after checking course access', async () => {
      const membership = makeMembership(CourseMembershipRole.STUDENT);
      em.findOne
        .mockResolvedValueOnce(membership)
        .mockResolvedValueOnce(makeCourse());
      await expect(service.findOneMember(40, teacher)).resolves.toBe(
        membership,
      );
      expect(em.findOne).toHaveBeenLastCalledWith(
        Course,
        { id: 3, teacher: { id: teacher.id } },
        { populate: ['teacher'] },
      );
    });

    it('404s an unknown membership', async () => {
      await expect(service.findOneMember(40, teacher)).rejects.toThrow(
        'Membership not found',
      );
    });

    it("404s a membership in another teacher's course", async () => {
      em.findOne.mockResolvedValueOnce(
        makeMembership(CourseMembershipRole.STUDENT),
      );
      await expect(service.findOneMember(40, teacher)).rejects.toThrow(
        'Course with id 3 not found',
      );
    });
  });

  describe('addMember', () => {
    const dto = { userId: student.id, role: CourseMembershipRole.STUDENT };

    it('adds the user to the course', async () => {
      const course = makeCourse();
      const user = Object.assign(new User(), {
        id: student.id,
        roles: [Role.STUDENT],
      });
      em.findOne.mockResolvedValueOnce(course).mockResolvedValueOnce(null);
      usersFindOne.mockResolvedValue(user);

      await expect(service.addMember(3, dto, teacher)).resolves.toEqual({
        course,
        user,
        role: CourseMembershipRole.STUDENT,
      });
      expect(usersFindOne).toHaveBeenCalledWith(student.id);
      expect(em.findOne).toHaveBeenLastCalledWith(CourseMembership, {
        course: { id: 3 },
        user: { id: student.id },
      });
      expect(em.flush).toHaveBeenCalled();
      expect(notifyCourseAdded).toHaveBeenCalledWith(
        student.id,
        3,
        CourseMembershipRole.STUDENT,
      );
    });

    it('refuses to enroll a platform admin', async () => {
      em.findOne.mockResolvedValueOnce(makeCourse());
      usersFindOne.mockResolvedValue(
        Object.assign(new User(), { id: 1, roles: [Role.PLATFORM_ADMIN] }),
      );
      await expect(service.addMember(3, dto, teacher)).rejects.toThrow(
        'Platform admins cannot be assigned to course memberships',
      );
      expect(em.create).not.toHaveBeenCalled();
    });

    it('refuses a duplicate membership', async () => {
      em.findOne
        .mockResolvedValueOnce(makeCourse())
        .mockResolvedValueOnce(makeMembership(CourseMembershipRole.STUDENT));
      usersFindOne.mockResolvedValue(
        Object.assign(new User(), { id: student.id, roles: [Role.STUDENT] }),
      );
      await expect(service.addMember(3, dto, teacher)).rejects.toThrow(
        ConflictException,
      );
      expect(em.create).not.toHaveBeenCalled();
    });
  });

  describe('findAllInvites', () => {
    it('lists the invites by email for the teacher and TAs', async () => {
      const invites = [Object.assign(new CourseInvite(), { id: 1 })];
      em.findOne.mockResolvedValueOnce(makeCourse());
      em.find.mockResolvedValueOnce(invites);
      await expect(service.findAllInvites(3, teacher)).resolves.toBe(invites);
      expect(em.find).toHaveBeenCalledWith(
        CourseInvite,
        { course: 3 },
        { orderBy: { email: 'asc' } },
      );

      em.findOne.mockResolvedValueOnce(
        makeMembership(CourseMembershipRole.TEACHING_ASSISTANT),
      );
      em.find.mockResolvedValueOnce(invites);
      await expect(service.findAllInvites(3, student)).resolves.toBe(invites);
    });

    it('forbids students', async () => {
      em.findOne.mockResolvedValueOnce(
        makeMembership(CourseMembershipRole.STUDENT),
      );
      await expect(service.findAllInvites(3, student)).rejects.toThrow(
        ForbiddenException,
      );
      expect(em.find).not.toHaveBeenCalled();
    });
  });

  describe('inviteByEmail', () => {
    // The first find is users with these emails, the second the course's existing invites
    const existing = (users: string[], invites: string[]) => {
      em.find
        .mockResolvedValueOnce(users.map((email) => ({ email })))
        .mockResolvedValueOnce(invites.map((email) => ({ email })));
    };

    it('invites new emails, lowercased and trimmed', async () => {
      const course = makeCourse();
      em.findOne.mockResolvedValueOnce(course);
      existing([], []);

      await expect(
        service.inviteByEmail(3, ['  Ada@Example.COM '], teacher),
      ).resolves.toEqual([
        { email: 'Ada@Example.COM', status: CourseInviteStatus.INVITED },
      ]);
      expect(em.find).toHaveBeenCalledWith(
        User,
        { email: { $in: ['ada@example.com'] } },
        { fields: ['email'] },
      );
      expect(em.create).toHaveBeenCalledWith(CourseInvite, {
        course,
        email: 'ada@example.com',
        invitedBy: { id: teacher.id },
      });
      expect(em.flush).toHaveBeenCalledTimes(1);
      expect(sendCourseInvites).toHaveBeenCalledWith(
        ['ada@example.com'],
        course.title,
        null,
      );
    });

    it('reports each email on its own and invites only the new ones', async () => {
      em.findOne.mockResolvedValueOnce(makeCourse());
      existing(['has@example.com'], ['pending@example.com']);

      await expect(
        service.inviteByEmail(
          3,
          [
            'new@example.com',
            'has@example.com',
            'pending@example.com',
            'not-an-email',
            'NEW@example.com',
            '   ',
          ],
          teacher,
        ),
      ).resolves.toEqual([
        { email: 'new@example.com', status: CourseInviteStatus.INVITED },
        { email: 'has@example.com', status: CourseInviteStatus.HAS_ACCOUNT },
        {
          email: 'pending@example.com',
          status: CourseInviteStatus.ALREADY_INVITED,
        },
        { email: 'not-an-email', status: CourseInviteStatus.INVALID },
      ]);
      expect(em.create).toHaveBeenCalledTimes(1);
      expect(em.create).toHaveBeenCalledWith(
        CourseInvite,
        expect.objectContaining({ email: 'new@example.com' }),
      );
      // Only the new email is told about the course
      expect(sendCourseInvites).toHaveBeenCalledWith(
        ['new@example.com'],
        expect.any(String),
        null,
      );
    });

    it('refuses an email longer than the column', async () => {
      em.findOne.mockResolvedValueOnce(makeCourse());
      existing([], []);
      const long = `${'a'.repeat(250)}@example.com`;

      await expect(service.inviteByEmail(3, [long], teacher)).resolves.toEqual([
        { email: long, status: CourseInviteStatus.INVALID },
      ]);
      expect(em.create).not.toHaveBeenCalled();
      expect(sendCourseInvites).not.toHaveBeenCalled();
    });

    it('turns a unique violation into Conflict, for two requests racing', async () => {
      em.findOne.mockResolvedValueOnce(makeCourse());
      existing([], []);
      em.flush.mockRejectedValueOnce(
        new UniqueConstraintViolationException(new Error('duplicate key')),
      );
      await expect(
        service.inviteByEmail(3, ['ada@example.com'], teacher),
      ).rejects.toThrow(ConflictException);
    });

    it("404s another teacher's course without inviting", async () => {
      await expect(
        service.inviteByEmail(3, ['ada@example.com'], teacher),
      ).rejects.toThrow(NotFoundException);
      expect(em.create).not.toHaveBeenCalled();
    });
  });

  describe('removeInvite', () => {
    const invite = () =>
      Object.assign(new CourseInvite(), { id: 9, course: makeCourse() });

    it('deletes the invite after checking course access', async () => {
      const found = invite();
      em.findOne
        .mockResolvedValueOnce(found)
        .mockResolvedValueOnce(makeCourse());
      await expect(service.removeInvite(9, teacher)).resolves.toBe(found);
      expect(em.remove).toHaveBeenCalledWith(found);
      expect(em.flush).toHaveBeenCalled();
    });

    it('404s an unknown invite', async () => {
      await expect(service.removeInvite(9, teacher)).rejects.toThrow(
        'Invite not found',
      );
    });

    it("404s an invite in another teacher's course", async () => {
      em.findOne.mockResolvedValueOnce(invite());
      await expect(service.removeInvite(9, teacher)).rejects.toThrow(
        'Course with id 3 not found',
      );
      expect(em.remove).not.toHaveBeenCalled();
    });
  });

  describe('updateMember', () => {
    it("changes the member's role", async () => {
      const membership = makeMembership(CourseMembershipRole.STUDENT);
      em.findOne
        .mockResolvedValueOnce(membership)
        .mockResolvedValueOnce(makeCourse());
      const result = await service.updateMember(
        40,
        CourseMembershipRole.TEACHING_ASSISTANT,
        teacher,
      );
      expect(result.role).toBe(CourseMembershipRole.TEACHING_ASSISTANT);
      expect(notifyCourseRoleChanged).toHaveBeenCalledWith(
        membership.user.id,
        3,
        CourseMembershipRole.TEACHING_ASSISTANT,
      );
      expect(em.flush).toHaveBeenCalled();
    });
  });

  describe('removeMember', () => {
    it('removes the membership and flushes', async () => {
      const membership = makeMembership(CourseMembershipRole.STUDENT);
      em.findOne
        .mockResolvedValueOnce(membership)
        .mockResolvedValueOnce(makeCourse());
      const result = await service.removeMember(40, teacher);
      expect(result).toBe(membership);
      expect(em.remove).toHaveBeenCalledWith(membership);
      expect(em.flush).toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('assigns the changes and returns the DTO', async () => {
      const course = makeCourse();
      em.findOne.mockResolvedValue(course);
      await expect(
        service.update(3, { title: 'Renamed' }, teacher),
      ).resolves.toMatchObject({ title: 'Renamed', role: CourseRole.TEACHER });
      expect(course.title).toBe('Renamed');
      expect(em.flush).toHaveBeenCalled();
    });

    it('leaves fields that were not sent as they were', async () => {
      const course = makeCourse();
      em.findOne.mockResolvedValue(course);
      // The validation pipe builds the DTO with every field, unsent ones undefined
      await service.update(
        3,
        {
          title: 'Renamed',
          sequence_number: null,
          semester: undefined,
          year: undefined,
        },
        teacher,
      );
      expect(course).toMatchObject({
        title: 'Renamed',
        sequence_number: null,
        semester: Semester.Fall,
        year: 2026,
      });
    });

    it('clears the optional details when sent null', async () => {
      const course = makeCourse();
      em.findOne.mockResolvedValue(course);
      await service.update(
        3,
        { sequence_number: null, semester: null, year: null },
        teacher,
      );
      expect(course).toMatchObject({
        sequence_number: null,
        semester: null,
        year: null,
      });
    });
  });

  describe('setArchived', () => {
    it('archives the course', async () => {
      const course = makeCourse();
      em.findOne.mockResolvedValue(course);
      const result = await service.setArchived(3, true, teacher);
      expect(course.archivedAt).toBeInstanceOf(Date);
      expect(result.archivedAt).toBe(course.archivedAt);
      expect(em.flush).toHaveBeenCalled();
    });

    it('keeps the first archive date when archived again', async () => {
      const archivedAt = new Date('2026-12-01T00:00:00.000Z');
      const course = makeCourse({ archivedAt });
      em.findOne.mockResolvedValue(course);
      await service.setArchived(3, true, teacher);
      expect(course.archivedAt).toBe(archivedAt);
    });

    it('unarchives the course', async () => {
      const course = makeCourse({ archivedAt: new Date() });
      em.findOne.mockResolvedValue(course);
      await expect(
        service.setArchived(3, false, teacher),
      ).resolves.toMatchObject({ archivedAt: null });
      expect(course.archivedAt).toBeNull();
    });

    it('forbids a TA who is also a teacher elsewhere from archiving', async () => {
      em.findOne.mockResolvedValue(
        makeMembership(CourseMembershipRole.TEACHING_ASSISTANT),
      );
      await expect(service.setArchived(3, true, student)).rejects.toThrow(
        ForbiddenException,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });

    it("404s a course the teacher doesn't teach", async () => {
      await expect(service.setArchived(3, true, teacher)).rejects.toThrow(
        NotFoundException,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('removes the course', async () => {
      const course = makeCourse();
      em.findOne.mockResolvedValue(course);
      await expect(service.remove(3, teacher)).resolves.toMatchObject({
        id: 3,
      });
      expect(em.remove).toHaveBeenCalledWith(course);
      expect(em.flush).toHaveBeenCalled();
    });

    it('reports a 409 when references block the delete', async () => {
      em.findOne.mockResolvedValue(makeCourse());
      em.flush.mockRejectedValue(new Error('foreign key violation'));
      await expect(service.remove(3, teacher)).rejects.toThrow(
        new ConflictException(
          'Course with id 3 cannot be removed due to existing references',
        ),
      );
    });

    it("404s a course the user can't see without trying to delete", async () => {
      await expect(service.remove(3, teacher)).rejects.toThrow(
        NotFoundException,
      );
      expect(em.remove).not.toHaveBeenCalled();
    });
  });

  describe('archived course read-only', () => {
    const archived = () =>
      makeCourse({ archivedAt: new Date('2026-12-01T00:00:00.000Z') });

    it('rejects editing or deleting an archived course', async () => {
      em.findOne.mockResolvedValue(archived());
      await expect(
        service.update(3, { title: 'Renamed' }, teacher),
      ).rejects.toThrow(ConflictException);
      await expect(service.remove(3, teacher)).rejects.toThrow(
        ConflictException,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('rejects roster and invite changes on an archived course', async () => {
      const course = archived();
      em.findOne.mockResolvedValue(course);
      await expect(
        service.addMember(
          3,
          { userId: 7, role: CourseMembershipRole.STUDENT },
          teacher,
        ),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.inviteByEmail(3, ['new@test.local'], teacher),
      ).rejects.toThrow(ConflictException);

      const membership = makeMembership(CourseMembershipRole.STUDENT);
      membership.course = course;
      em.findOne
        .mockResolvedValueOnce(membership)
        .mockResolvedValueOnce(course)
        .mockResolvedValueOnce(membership)
        .mockResolvedValueOnce(course);
      await expect(
        service.updateMember(
          10,
          CourseMembershipRole.TEACHING_ASSISTANT,
          teacher,
        ),
      ).rejects.toThrow(ConflictException);
      await expect(service.removeMember(10, teacher)).rejects.toThrow(
        ConflictException,
      );

      const invite = Object.assign(new CourseInvite(), { id: 12, course });
      em.findOne.mockResolvedValueOnce(invite).mockResolvedValueOnce(course);
      await expect(service.removeInvite(12, teacher)).rejects.toThrow(
        ConflictException,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });
  });
});
