import { Test, TestingModule } from '@nestjs/testing';
import { EntityManager } from '@mikro-orm/postgresql';
import type { Request } from 'express';
import { describe, it, expect, beforeEach } from 'vitest';
import { CourseAccessService } from './course-access.service';
import {
  asEntityManager,
  createMockEntityManager,
  type MockEntityManager,
} from '../test-utils/mock-entity-manager';
import { Assignment } from '../assignments/entities/assignment.entity';
import { Step } from '../steps/entities/step.entity';
import { Submission } from '../submissions/entities/submission.entity';
import { Course } from '../courses/entities/course.entity';
import { CourseMembership } from '../courses/entities/course-membership.entity';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { NotFoundException } from '@nestjs/common';
import { stub } from '../test-utils/stub';

interface FakeRequestInit {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  originalUrl?: string;
}

function makeRequest(
  path: string,
  params: Record<string, string | undefined> = {},
  init: FakeRequestInit = {},
): Request {
  return stub<Request>({
    path,
    params,
    body: init.body,
    query: init.query ?? {},
    originalUrl: init.originalUrl ?? path,
  });
}

const assignmentWithCourse = (courseId: number) => ({
  course: { id: courseId },
});
const stepWithCourse = (courseId: number) => ({
  assignment: { course: { id: courseId } },
});
const submissionWithCourse = (courseId: number) => ({
  solution: { step: { assignment: { course: { id: courseId } } } },
});

describe('CourseAccessService', () => {
  let service: CourseAccessService;
  let em: MockEntityManager;

  beforeEach(async () => {
    em = createMockEntityManager();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CourseAccessService,
        { provide: EntityManager, useValue: asEntityManager(em) },
      ],
    }).compile();

    service = module.get<CourseAccessService>(CourseAccessService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('resolveCourseIdFromRequest', () => {
    it('reads a course id straight from /courses/:id', async () => {
      em.findOne.mockResolvedValue({ id: 9 });

      await expect(
        service.resolveCourseIdFromRequest(
          makeRequest('/api/courses/9/member', { id: '9' }),
        ),
      ).resolves.toBe(9);
      expect(em.findOne).toHaveBeenCalledWith(Course, { id: 9 });
    });

    it('finds the course of an assignment', async () => {
      em.findOne.mockResolvedValue(assignmentWithCourse(4));

      await expect(
        service.resolveCourseIdFromRequest(
          makeRequest('/api/assignments/12/students/3/steps', {
            id: '12',
            studentId: '3',
          }),
        ),
      ).resolves.toBe(4);
      expect(em.findOne).toHaveBeenCalledWith(
        Assignment,
        { id: 12 },
        { populate: ['course'] },
      );
    });

    it('finds the course of a step', async () => {
      em.findOne.mockResolvedValue(stepWithCourse(5));

      await expect(
        service.resolveCourseIdFromRequest(
          makeRequest('/api/steps/30/complete', { id: '30' }),
        ),
      ).resolves.toBe(5);
      expect(em.findOne).toHaveBeenCalledWith(
        Step,
        { id: 30 },
        { populate: ['assignment.course'] },
      );
    });

    it.each([
      ['/api/submissions/40', { id: '40' }],
      ['/api/submissions/40/regrade', { id: '40' }],
      ['/api/submissions/checkoff/40', { submissionId: '40' }],
    ])('finds the course of a submission for %s', async (path, params) => {
      em.findOne.mockResolvedValue(submissionWithCourse(6));

      await expect(
        service.resolveCourseIdFromRequest(makeRequest(path, params)),
      ).resolves.toBe(6);
      expect(em.findOne).toHaveBeenCalledWith(
        Submission,
        { id: 40 },
        { populate: ['solution.step.assignment.course'] },
      );
    });

    it('ignores course ids in the query and body', async () => {
      em.findOne.mockResolvedValue(submissionWithCourse(6));

      await expect(
        service.resolveCourseIdFromRequest(
          makeRequest(
            '/api/submissions/40',
            { id: '40' },
            {
              query: { courseId: '99', course_id: '99' },
              body: { courseId: 99 },
            },
          ),
        ),
      ).resolves.toBe(6);
    });

    it('is not fooled by a resource name in the query string', async () => {
      em.findOne.mockResolvedValue(submissionWithCourse(6));

      // originalUrl contains "/courses", but the route is a submission route
      const req = makeRequest(
        '/api/submissions/40',
        { id: '40' },
        { originalUrl: '/api/submissions/40?next=/courses' },
      );
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(6);
      expect(em.findOne).toHaveBeenCalledWith(
        Submission,
        expect.anything(),
        expect.anything(),
      );
    });

    it('throws NotFound when the resource does not exist', async () => {
      em.findOne.mockResolvedValue(null);

      await expect(
        service.resolveCourseIdFromRequest(
          makeRequest('/api/assignments/12', { id: '12' }),
        ),
      ).rejects.toThrow(new NotFoundException('assignment 12 not found'));
    });

    it('returns null for a route that names no course resource', async () => {
      await expect(
        service.resolveCourseIdFromRequest(
          makeRequest('/api/grading-runs/3', { id: '3' }),
        ),
      ).resolves.toBeNull();
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it.each([undefined, 'abc', '1.5', '-2', ''])(
      'returns null when the id is %j',
      async (id) => {
        await expect(
          service.resolveCourseIdFromRequest(
            makeRequest('/api/assignments/x', { id }),
          ),
        ).resolves.toBeNull();
        expect(em.findOne).not.toHaveBeenCalled();
      },
    );

    it('copes with a request that has no path', async () => {
      const req = makeRequest('', { id: '3' });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });
  });

  describe('userHasRoleForCourse', () => {
    it('returns false without querying when no roles are required', async () => {
      await expect(service.userHasRoleForCourse(1, 2, [])).resolves.toBe(false);
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it('returns true when a matching membership exists', async () => {
      em.findOne.mockResolvedValue({ id: 99 });
      const roles = [
        CourseMembershipRole.STUDENT,
        CourseMembershipRole.TEACHING_ASSISTANT,
      ];

      await expect(service.userHasRoleForCourse(1, 2, roles)).resolves.toBe(
        true,
      );
      expect(em.findOne).toHaveBeenCalledWith(CourseMembership, {
        user: 1,
        course: 2,
        role: { $in: roles },
      });
    });

    it('returns false when no matching membership exists', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(
        service.userHasRoleForCourse(1, 2, [
          CourseMembershipRole.TEACHING_ASSISTANT,
        ]),
      ).resolves.toBe(false);
    });
  });

  describe('userOwnsCourse', () => {
    it('returns true when the user teaches the course', async () => {
      em.findOne.mockResolvedValue({ id: 2 });
      await expect(service.userOwnsCourse(1, 2)).resolves.toBe(true);
      expect(em.findOne).toHaveBeenCalledWith(Course, {
        id: 2,
        teacher: { id: 1 },
      });
    });

    it('returns false when the user does not teach the course', async () => {
      em.findOne.mockResolvedValue(null);
      await expect(service.userOwnsCourse(1, 2)).resolves.toBe(false);
    });

    it('propagates database errors', async () => {
      em.findOne.mockRejectedValue(new Error('db down'));
      await expect(service.userOwnsCourse(1, 2)).rejects.toThrow('db down');
    });
  });
});
