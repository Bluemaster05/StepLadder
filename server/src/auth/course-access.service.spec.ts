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

interface FakeRequestInit {
  params?: Record<string, string | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  originalUrl?: string;
  path?: string;
  url?: string;
  baseUrl?: string;
}

function makeRequest(init: FakeRequestInit = {}): Request {
  const req = {
    params: init.params ?? {},
    body: init.body,
    query: init.query,
    originalUrl: init.originalUrl ?? '',
    path: init.path ?? '',
    url: init.url ?? '',
    baseUrl: init.baseUrl ?? '',
  };
  return req as unknown as Request;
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

  describe('resolveCourseIdFromRequest - direct course ids', () => {
    it.each<[string, FakeRequestInit]>([
      ['params.courseId', { params: { courseId: '5' } }],
      ['params.course_id', { params: { course_id: '5' } }],
      ['body.courseId (string)', { body: { courseId: '5' } }],
      ['body.courseId (number)', { body: { courseId: 5 } }],
      ['body.course_id', { body: { course_id: 5 } }],
      ['query.courseId', { query: { courseId: '5' } }],
      ['query.course_id', { query: { course_id: '5' } }],
    ])('reads %s without touching the database', async (_label, init) => {
      await expect(
        service.resolveCourseIdFromRequest(makeRequest(init)),
      ).resolves.toBe(5);
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it('prefers params over body over query', async () => {
      const req = makeRequest({
        params: { courseId: '1' },
        body: { courseId: 2 },
        query: { courseId: '3' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(1);
    });

    it('prefers body over query when params are absent', async () => {
      const req = makeRequest({
        body: { course_id: 2 },
        query: { courseId: '3' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(2);
    });

    it('skips non-numeric, blank, non-finite and array values', async () => {
      const req = makeRequest({
        params: { courseId: 'abc', course_id: '   ' },
        body: { courseId: Number.NaN, course_id: Infinity },
        query: { courseId: ['7'], course_id: '9' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(9);
    });

    it('skips a non-finite numeric string', async () => {
      const req = makeRequest({ params: { courseId: '1e400' } });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('treats a course id of 0 as missing', async () => {
      const req = makeRequest({ params: { courseId: '0' } });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('treats a missing body and query as empty', async () => {
      const req = makeRequest({ originalUrl: '/health' });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('treats a null body as empty', async () => {
      const req = makeRequest({ body: null });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });
  });

  describe('resolveCourseIdFromRequest - /courses', () => {
    it('returns params.id for course routes', async () => {
      const req = makeRequest({
        originalUrl: '/courses/12',
        params: { id: '12' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(12);
      expect(em.findOne).not.toHaveBeenCalled();
    });

    it('returns null for /courses with no id', async () => {
      const req = makeRequest({ originalUrl: '/courses' });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('returns null for /courses with a non-numeric id', async () => {
      const req = makeRequest({
        originalUrl: '/courses/abc',
        params: { id: 'abc' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it.each<[string, FakeRequestInit]>([
      ['path', { path: '/courses/3' }],
      ['url', { url: '/courses/3' }],
      ['baseUrl', { baseUrl: '/courses' }],
    ])(
      'falls back to req.%s when originalUrl is empty',
      async (_label, init) => {
        const req = makeRequest({ ...init, params: { id: '3' } });
        await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(3);
      },
    );

    it('treats a request with no url fields as an unknown route', async () => {
      const req = { params: { id: '3' } } as unknown as Request;
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });
  });

  describe('resolveCourseIdFromRequest - /assignments', () => {
    it('looks up the assignment by params.id', async () => {
      em.findOne.mockResolvedValue(assignmentWithCourse(8));
      const req = makeRequest({
        originalUrl: '/assignments/4',
        params: { id: '4' },
      });

      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(8);
      expect(em.findOne).toHaveBeenCalledWith(
        Assignment,
        { id: 4 },
        { populate: ['course'] },
      );
    });

    it('returns null when the assignment is not found', async () => {
      em.findOne.mockResolvedValue(null);
      const req = makeRequest({
        originalUrl: '/assignments/4',
        params: { id: '4' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('returns null when the assignment has no course', async () => {
      em.findOne.mockResolvedValue({ course: null });
      const req = makeRequest({
        originalUrl: '/assignments/4',
        params: { id: '4' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it.each<[string, Record<string, unknown>]>([
      ['assignment_id', { assignment_id: 6 }],
      ['assignmentId', { assignmentId: '6' }],
    ])('looks up body.%s when there is no id', async (_label, body) => {
      em.findOne.mockResolvedValue(assignmentWithCourse(9));
      const req = makeRequest({ originalUrl: '/assignments', body });

      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(9);
      expect(em.findOne).toHaveBeenCalledWith(
        Assignment,
        { id: 6 },
        { populate: ['course'] },
      );
    });

    it('returns null when the body assignment is not found', async () => {
      em.findOne.mockResolvedValue(null);
      const req = makeRequest({
        originalUrl: '/assignments',
        body: { assignment_id: 6 },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('returns null when there is no id or body assignment id', async () => {
      const req = makeRequest({
        originalUrl: '/assignments',
        body: { assignment_id: 'nope' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
      expect(em.findOne).not.toHaveBeenCalled();
    });
  });

  describe('resolveCourseIdFromRequest - /steps', () => {
    it('looks up the step by params.id', async () => {
      em.findOne.mockResolvedValue(stepWithCourse(11));
      const req = makeRequest({ originalUrl: '/steps/2', params: { id: '2' } });

      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(11);
      expect(em.findOne).toHaveBeenCalledWith(
        Step,
        { id: 2 },
        { populate: ['assignment.course'] },
      );
    });

    it('returns null when the step is not found', async () => {
      em.findOne.mockResolvedValue(null);
      const req = makeRequest({ originalUrl: '/steps/2', params: { id: '2' } });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('returns null when the step has no assignment', async () => {
      em.findOne.mockResolvedValue({ assignment: null });
      const req = makeRequest({ originalUrl: '/steps/2', params: { id: '2' } });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it.each<[string, Record<string, unknown>]>([
      ['assignment_id', { assignment_id: '3' }],
      ['assignmentId', { assignmentId: 3 }],
    ])(
      'looks up the assignment from body.%s when there is no id',
      async (_label, body) => {
        em.findOne.mockResolvedValue(assignmentWithCourse(13));
        const req = makeRequest({ originalUrl: '/steps', body });

        await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(13);
        expect(em.findOne).toHaveBeenCalledWith(
          Assignment,
          { id: 3 },
          { populate: ['course'] },
        );
      },
    );

    it('returns null when the body assignment is not found', async () => {
      em.findOne.mockResolvedValue(null);
      const req = makeRequest({
        originalUrl: '/steps',
        body: { assignmentId: 3 },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('prefers body assignment id over body step id', async () => {
      em.findOne.mockResolvedValue(assignmentWithCourse(13));
      const req = makeRequest({
        originalUrl: '/steps',
        body: { assignment_id: 3, step_id: 4 },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(13);
      expect(em.findOne).toHaveBeenCalledTimes(1);
      expect(em.findOne).toHaveBeenCalledWith(
        Assignment,
        { id: 3 },
        expect.anything(),
      );
    });

    it.each<[string, Record<string, unknown>]>([
      ['step_id', { step_id: 4 }],
      ['stepId', { stepId: '4' }],
    ])('looks up body.%s when no assignment id', async (_label, body) => {
      em.findOne.mockResolvedValue(stepWithCourse(14));
      const req = makeRequest({ originalUrl: '/steps/reorder', body });

      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(14);
      expect(em.findOne).toHaveBeenCalledWith(
        Step,
        { id: 4 },
        { populate: ['assignment.course'] },
      );
    });

    it('returns null when the body step is not found', async () => {
      em.findOne.mockResolvedValue(null);
      const req = makeRequest({ originalUrl: '/steps', body: { stepId: 4 } });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('returns null with no usable ids', async () => {
      const req = makeRequest({ originalUrl: '/steps', body: {} });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
      expect(em.findOne).not.toHaveBeenCalled();
    });
  });

  describe('resolveCourseIdFromRequest - /submissions', () => {
    it('looks up the submission by params.id', async () => {
      em.findOne.mockResolvedValue(submissionWithCourse(21));
      const req = makeRequest({
        originalUrl: '/submissions/5/regrade',
        params: { id: '5' },
      });

      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(21);
      expect(em.findOne).toHaveBeenCalledWith(
        Submission,
        { id: 5 },
        { populate: ['solution.step.assignment.course'] },
      );
    });

    it('looks up the submission by params.submissionId', async () => {
      em.findOne.mockResolvedValue(submissionWithCourse(22));
      const req = makeRequest({
        originalUrl: '/submissions/checkoff/6',
        params: { submissionId: '6' },
      });

      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(22);
      expect(em.findOne).toHaveBeenCalledWith(
        Submission,
        { id: 6 },
        expect.anything(),
      );
    });

    it('returns null when the submission is not found', async () => {
      em.findOne.mockResolvedValue(null);
      const req = makeRequest({
        originalUrl: '/submissions/5',
        params: { id: '5' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('returns null when the submission has no full solution chain', async () => {
      em.findOne.mockResolvedValue({ solution: { step: null } });
      const req = makeRequest({
        originalUrl: '/submissions/5',
        params: { id: '5' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it.each<[string, FakeRequestInit]>([
      ['body.step_id', { body: { step_id: 7 } }],
      ['body.stepId', { body: { stepId: '7' } }],
      ['query.step_id', { query: { step_id: '7' } }],
      ['query.stepId', { query: { stepId: '7' } }],
      ['params.step_id', { params: { step_id: '7' } }],
      ['params.stepId', { params: { stepId: '7' } }],
    ])('resolves the step from %s', async (_label, init) => {
      em.findOne.mockResolvedValue(stepWithCourse(23));
      const req = makeRequest({ originalUrl: '/submissions', ...init });

      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBe(23);
      expect(em.findOne).toHaveBeenCalledWith(
        Step,
        { id: 7 },
        { populate: ['assignment.course'] },
      );
    });

    it('prefers body step id over query and params', async () => {
      em.findOne.mockResolvedValue(stepWithCourse(23));
      const req = makeRequest({
        originalUrl: '/submissions',
        body: { step_id: 1 },
        query: { stepId: '2' },
        params: { stepId: '3' },
      });
      await service.resolveCourseIdFromRequest(req);
      expect(em.findOne).toHaveBeenCalledWith(
        Step,
        { id: 1 },
        expect.anything(),
      );
    });

    it('returns null when the step is not found', async () => {
      em.findOne.mockResolvedValue(null);
      const req = makeRequest({
        originalUrl: '/submissions',
        body: { step_id: 7 },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    });

    it('returns null with no usable ids', async () => {
      const req = makeRequest({
        originalUrl: '/submissions',
        params: { id: 'x' },
        query: { stepId: '' },
      });
      await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
      expect(em.findOne).not.toHaveBeenCalled();
    });
  });

  it('returns null for unrelated routes', async () => {
    const req = makeRequest({ originalUrl: '/users/1', params: { id: '1' } });
    await expect(service.resolveCourseIdFromRequest(req)).resolves.toBeNull();
    expect(em.findOne).not.toHaveBeenCalled();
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
