import type { EventNotificationsService } from '../notifications/event-notifications.service';
import { onAlias, visibleToStudents } from './assignment-opening.rule';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { AssignmentsService } from './assignments.service';
import { CoursesService } from '../courses/courses.service';
import { Assignment } from './entities/assignment.entity';
import { Course } from '../courses/entities/course.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { Role } from '../users/enums/role.enum';
import { JwtPayload } from '../common/types/JwtPayload.interface';
import { StepProgressionModeEnum } from '../steps/enums/stepProgressionMode.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { Step } from '../steps/entities/step.entity';
import { Solution } from '../submissions/entities/solution.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { User } from '../users/entities/user.entity';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';
import { stub } from '../test-utils/stub';

vi.mock('@mikro-orm/postgresql', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mikro-orm/postgresql')>();
  return {
    ...actual,
    wrap: <T extends object>(entity: T) => ({
      assign: (data: Partial<T>) => Object.assign(entity, data),
    }),
  };
});

describe('AssignmentsService', () => {
  const teacher: JwtPayload = {
    id: 2,
    email: 't@test.local',
    roles: [Role.TEACHER],
  };
  const student: JwtPayload = {
    id: 7,
    email: 's@test.local',
    roles: [Role.STUDENT],
  };
  const admin: JwtPayload = {
    id: 1,
    email: 'a@test.local',
    roles: [Role.PLATFORM_ADMIN],
  };

  let em: MockEntityManager;
  let coursesFindOne: ReturnType<typeof vi.fn>;
  let service: AssignmentsService;
  const qb = {
    joinAndSelect: vi.fn(),
    leftJoin: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    getResult: vi.fn().mockResolvedValue([]),
    getSingleResult: vi.fn(),
  };

  const assignmentIn = (teacherId: number) =>
    Object.assign(new Assignment(), {
      id: 4,
      title: 'Lab',
      stepProgressionMode: StepProgressionModeEnum.FREE,
      course: Object.assign(new Course(), {
        id: 9,
        teacher: { id: teacherId },
      }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    em = createMockEntityManager();
    for (const fn of [qb.joinAndSelect, qb.leftJoin, qb.where, qb.andWhere]) {
      fn.mockReturnValue(qb);
    }
    em.createQueryBuilder.mockReturnValue(qb);
    coursesFindOne = vi.fn((id: number) => Promise.resolve({ id }));
    service = new AssignmentsService(
      asEntityManager(em),
      stub<CoursesService>({ findOne: coursesFindOne }),
      stub<EventNotificationsService>({
        announceAssignment: vi.fn(),
        notifyDueDateChanged: vi.fn(),
      }),
    );
  });

  describe('create', () => {
    it('checks the course and fills in defaults', async () => {
      const assignment = await service.create(
        { title: 'Lab', course_id: 9 },
        teacher,
      );

      expect(coursesFindOne).toHaveBeenCalledWith(9, teacher);
      expect(assignment).toMatchObject({
        title: 'Lab',
        course: { id: 9 },
        visableToStudents: false,
        stepProgressionMode: StepProgressionModeEnum.FREE,
      });
      expect(em.flush).toHaveBeenCalled();
    });

    it('keeps the chosen visibility and progression mode', async () => {
      const assignment = await service.create(
        {
          title: 'Lab',
          course_id: 9,
          visableToStudents: true,
          step_progression_mode: StepProgressionModeEnum.SEQUENTIAL,
        },
        teacher,
      );
      expect(assignment).toMatchObject({
        visableToStudents: true,
        stepProgressionMode: StepProgressionModeEnum.SEQUENTIAL,
      });
    });

    it('does not create anything when the course check fails', async () => {
      coursesFindOne.mockRejectedValue(new NotFoundException());
      await expect(
        service.create({ title: 'Lab', course_id: 9 }, teacher),
      ).rejects.toThrow(NotFoundException);
      expect(em.persist).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('gives platform admins nothing', async () => {
      await expect(service.findAll(admin)).resolves.toEqual([]);
      expect(em.createQueryBuilder).not.toHaveBeenCalled();
    });

    it("limits teachers to their own courses' assignments", async () => {
      await service.findAll(teacher);
      expect(qb.where).toHaveBeenCalledWith({ 'c.teacher': teacher.id });
    });

    it('limits others to courses they belong to, hiding drafts unless they TA', async () => {
      await service.findAll(student);
      expect(qb.where).toHaveBeenCalledWith({
        $and: [
          { 'cm.id': { $ne: null } },
          {
            $or: [
              { 'cm.role': CourseMembershipRole.TEACHING_ASSISTANT },
              onAlias('a', visibleToStudents(expect.any(Date) as Date)),
            ],
          },
        ],
      });
    });

    it('filters by course when asked', async () => {
      await service.findAll(student, 9);
      expect(qb.andWhere).toHaveBeenCalledWith({ 'c.id': 9 });
      expect(qb.andWhere).not.toHaveBeenCalledWith({ 'c.archivedAt': null });
    });

    it('leaves out archived courses when not filtering by course', async () => {
      await service.findAll(student);
      expect(qb.andWhere).toHaveBeenCalledWith({ 'c.archivedAt': null });
    });
  });

  describe('findOne', () => {
    it('hides every assignment from platform admins', async () => {
      await expect(service.findOne(4, admin)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws NotFound when the query finds nothing', async () => {
      qb.getSingleResult.mockResolvedValue(null);
      await expect(service.findOne(4, teacher)).rejects.toThrow(
        'Assignment with id 4 not found',
      );
    });
  });

  describe('update', () => {
    it('moves the assignment to another course after checking it', async () => {
      const assignment = assignmentIn(teacher.id);
      qb.getSingleResult.mockResolvedValue(assignment);

      await service.update(4, { course_id: 12, title: 'Renamed' }, teacher);

      expect(coursesFindOne).toHaveBeenCalledWith(12, teacher);
      expect(assignment.course).toEqual({ id: 12 });
      expect(assignment.title).toBe('Renamed');
    });

    it('does not let a TA move an assignment to another course', async () => {
      const assignment = assignmentIn(teacher.id);
      qb.getSingleResult.mockResolvedValue(assignment);
      const ta: JwtPayload = {
        id: 50,
        email: 'ta@test.local',
        roles: [Role.STUDENT],
      };

      await expect(service.update(4, { course_id: 12 }, ta)).rejects.toThrow(
        ForbiddenException,
      );
      expect(coursesFindOne).not.toHaveBeenCalled();
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('maps step_progression_mode onto the entity field', async () => {
      const assignment = assignmentIn(teacher.id);
      qb.getSingleResult.mockResolvedValue(assignment);

      await service.update(
        4,
        { step_progression_mode: StepProgressionModeEnum.SEQUENTIAL },
        teacher,
      );

      expect(assignment.stepProgressionMode).toBe(
        StepProgressionModeEnum.SEQUENTIAL,
      );
      expect(coursesFindOne).not.toHaveBeenCalled();
    });
  });

  it('turns a failed delete into a conflict', async () => {
    qb.getSingleResult.mockResolvedValue(assignmentIn(teacher.id));
    em.flush.mockRejectedValue(new Error('fk violation'));

    await expect(service.remove(4, teacher)).rejects.toThrow(ConflictException);
  });

  describe('archived course read-only', () => {
    const archivedAt = new Date('2026-12-01T00:00:00.000Z');

    it('rejects creating an assignment in an archived course', async () => {
      coursesFindOne.mockResolvedValue({ id: 9, archivedAt });
      await expect(
        service.create({ title: 'HW', course_id: 9 }, teacher),
      ).rejects.toThrow(ConflictException);
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('rejects updating or deleting an assignment in an archived course', async () => {
      const assignment = assignmentIn(teacher.id);
      assignment.course.archivedAt = archivedAt;
      qb.getSingleResult.mockResolvedValue(assignment);

      await expect(
        service.update(4, { title: 'Edited' }, teacher),
      ).rejects.toThrow(ConflictException);
      await expect(service.remove(4, teacher)).rejects.toThrow(
        ConflictException,
      );
      expect(em.flush).not.toHaveBeenCalled();
    });

    it('rejects moving an assignment into an archived course', async () => {
      qb.getSingleResult.mockResolvedValue(assignmentIn(teacher.id));
      coursesFindOne.mockResolvedValue({ id: 12, archivedAt });

      await expect(
        service.update(4, { course_id: 12 }, teacher),
      ).rejects.toThrow(ConflictException);
      expect(em.flush).not.toHaveBeenCalled();
    });
  });

  // The route guard rejects these first, so the service's own checks are only reachable here
  describe('student progress access', () => {
    it('hides it from platform admins', async () => {
      await expect(service.getStudentBreakdown(4, admin)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws NotFound for a missing assignment', async () => {
      await expect(service.getStudentBreakdown(4, teacher)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("refuses a teacher who doesn't own the course", async () => {
      em.findOne.mockResolvedValue(assignmentIn(99));
      await expect(service.getStudentBreakdown(4, teacher)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('refuses a member who is not a TA', async () => {
      em.findOne
        .mockResolvedValueOnce(assignmentIn(99))
        .mockResolvedValueOnce(null);

      await expect(service.getStudentSteps(4, 7, student)).rejects.toThrow(
        ForbiddenException,
      );
      expect(em.findOne).toHaveBeenLastCalledWith(CourseMembership, {
        course: { id: 9 },
        user: { id: student.id },
        role: CourseMembershipRole.TEACHING_ASSISTANT,
      });
    });

    it('calculates pointsEarned using highest grade among submissions in getStudentBreakdown', async () => {
      const assignment = assignmentIn(teacher.id);
      em.findOne.mockResolvedValue(assignment);

      const step = Object.assign(new Step(), {
        id: 1,
        points: 10,
        order: 1,
        gradingType: { id: 1, type: 'CHECKOFF' },
        submissionType: { id: 1, type: 'TEXT' },
      });
      const studentUser = Object.assign(new User(), {
        id: 7,
        email: 's@test.local',
        firstName: 'Test',
        lastName: 'Student',
      });
      const membership = Object.assign(new CourseMembership(), {
        id: 10,
        user: studentUser,
        role: CourseMembershipRole.STUDENT,
        course: assignment.course,
      });

      const sub1 = Object.assign(new Submission(), {
        id: 1,
        grade: 8,
        createdAt: new Date('2026-01-01T10:00:00Z'),
      });
      const sub2 = Object.assign(new Submission(), {
        id: 2,
        grade: 4,
        createdAt: new Date('2026-01-01T11:00:00Z'),
      });
      const solution = Object.assign(new Solution(), {
        id: 1,
        step,
        user: studentUser,
        isComplete: true,
      });
      solution.submissions.getItems = () => [sub1, sub2];

      em.find
        .mockResolvedValueOnce([step])
        .mockResolvedValueOnce([membership])
        .mockResolvedValueOnce([solution]);

      const breakdown = await service.getStudentBreakdown(4, teacher);

      expect(breakdown[0].pointsEarned).toBe(8);
    });

    it('calculates step score and pointsEarned using highest grade in getStudentSteps', async () => {
      const assignment = assignmentIn(teacher.id);
      em.findOne.mockResolvedValueOnce(assignment).mockResolvedValueOnce(
        Object.assign(new CourseMembership(), {
          id: 10,
          user: Object.assign(new User(), { id: 7 }),
          role: CourseMembershipRole.STUDENT,
        }),
      );

      const step = Object.assign(new Step(), {
        id: 1,
        points: 10,
        order: 1,
        gradingType: { id: 1, type: 'CHECKOFF' },
        submissionType: { id: 1, type: 'TEXT' },
      });

      const sub1 = Object.assign(new Submission(), {
        id: 1,
        grade: 7,
        createdAt: new Date('2026-01-01T10:00:00Z'),
      });
      const sub2 = Object.assign(new Submission(), {
        id: 2,
        grade: 3,
        createdAt: new Date('2026-01-01T11:00:00Z'),
      });
      const solution = Object.assign(new Solution(), {
        id: 1,
        step,
        isComplete: true,
      });
      solution.submissions.getItems = () => [sub1, sub2];

      em.find.mockResolvedValueOnce([step]).mockResolvedValueOnce([solution]);

      const progress = await service.getStudentSteps(4, 7, teacher);

      expect(progress.steps[0].score).toBe(7);
      expect(progress.pointsEarned).toBe(7);
    });
  });
});
