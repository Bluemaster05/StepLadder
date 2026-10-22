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
    getResult: vi.fn(),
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
    coursesFindOne = vi.fn(async (id: number) => ({ id }));
    service = new AssignmentsService(
      asEntityManager(em),
      stub<CoursesService>({ findOne: coursesFindOne }),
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
              { 'a.visableToStudents': true },
            ],
          },
        ],
      });
    });

    it('filters by course when asked', async () => {
      await service.findAll(student, 9);
      expect(qb.andWhere).toHaveBeenCalledWith({ 'c.id': 9 });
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
  });
});
