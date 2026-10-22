import { Test, TestingModule } from '@nestjs/testing';
import {
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { RolesGuard } from './roles.guard';
import { CourseAccessService } from './course-access.service';
import { ROLES_KEY } from './roles.decorator';
import { COURSE_ROLES_KEY } from './course-roles.decorator';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { Role } from '../users/enums/role.enum';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { type JwtPayload } from '../common/types/JwtPayload.interface';

interface FakeRequest {
  user?: JwtPayload;
  method?: string;
  path?: string;
  baseUrl?: string;
}

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let metadata: Record<string, unknown>;

  const mockCourseAccessService = {
    resolveCourseIdFromRequest: vi.fn(),
    userOwnsCourse: vi.fn(),
    userHasRoleForCourse: vi.fn(),
  };

  const mockReflector = {
    getAllAndOverride: vi.fn((key: string) => metadata[key]),
  };

  const handler = () => undefined;
  class FakeController {}

  const student: JwtPayload = {
    id: 1,
    email: 's@x.com',
    roles: [Role.STUDENT],
  };
  const teacher: JwtPayload = {
    id: 2,
    email: 't@x.com',
    roles: [Role.TEACHER],
  };
  const admin: JwtPayload = {
    id: 3,
    email: 'a@x.com',
    roles: [Role.PLATFORM_ADMIN],
  };
  const teacherAdmin: JwtPayload = {
    id: 4,
    email: 'ta@x.com',
    roles: [Role.TEACHER, Role.PLATFORM_ADMIN],
  };

  function makeContext(req: FakeRequest): ExecutionContext {
    const ctx = {
      getHandler: () => handler,
      getClass: () => FakeController,
      switchToHttp: () => ({ getRequest: () => req }),
    };
    return ctx as unknown as ExecutionContext;
  }

  const courseReq = (user: JwtPayload): FakeRequest => ({
    user,
    method: 'GET',
    path: '/courses/10',
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    metadata = {};
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesGuard,
        { provide: Reflector, useValue: mockReflector },
        { provide: CourseAccessService, useValue: mockCourseAccessService },
      ],
    }).compile();

    guard = module.get<RolesGuard>(RolesGuard);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  describe('no metadata', () => {
    it('allows the request when neither roles nor course roles are set', async () => {
      await expect(
        guard.canActivate(makeContext({ user: student })),
      ).resolves.toBe(true);
      expect(
        mockCourseAccessService.resolveCourseIdFromRequest,
      ).not.toHaveBeenCalled();
    });

    it('reads both metadata keys from the handler and class', async () => {
      await guard.canActivate(makeContext({ user: student }));
      expect(mockReflector.getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
        handler,
        FakeController,
      ]);
      expect(mockReflector.getAllAndOverride).toHaveBeenCalledWith(
        COURSE_ROLES_KEY,
        [handler, FakeController],
      );
    });

    it('allows unauthenticated requests when no roles are required', async () => {
      await expect(guard.canActivate(makeContext({}))).resolves.toBe(true);
    });

    it('does not itself consult @Public: a public route without roles passes', async () => {
      metadata[IS_PUBLIC_KEY] = true;
      await expect(guard.canActivate(makeContext({}))).resolves.toBe(true);
      expect(mockReflector.getAllAndOverride).not.toHaveBeenCalledWith(
        IS_PUBLIC_KEY,
        expect.anything(),
      );
    });
  });

  describe('global roles', () => {
    it('allows a user whose global role is listed', async () => {
      metadata[ROLES_KEY] = [Role.TEACHER, Role.PLATFORM_ADMIN];
      await expect(
        guard.canActivate(makeContext({ user: teacher })),
      ).resolves.toBe(true);
    });

    it('allows a platform admin when PLATFORM_ADMIN is listed', async () => {
      metadata[ROLES_KEY] = [Role.PLATFORM_ADMIN];
      await expect(
        guard.canActivate(makeContext({ user: admin })),
      ).resolves.toBe(true);
    });

    it('allows a teacher who is also an admin on teacher-only and admin-only routes', async () => {
      metadata[ROLES_KEY] = [Role.TEACHER];
      await expect(
        guard.canActivate(makeContext({ user: teacherAdmin })),
      ).resolves.toBe(true);
      metadata[ROLES_KEY] = [Role.PLATFORM_ADMIN];
      await expect(
        guard.canActivate(makeContext({ user: teacherAdmin })),
      ).resolves.toBe(true);
    });

    it('denies a teacher who is also an admin when neither role is listed', async () => {
      metadata[ROLES_KEY] = [Role.STUDENT];
      await expect(
        guard.canActivate(makeContext({ user: teacherAdmin })),
      ).rejects.toThrow(ForbiddenException);
    });

    it('denies a platform admin when only other roles are listed (no implicit superuser)', async () => {
      metadata[ROLES_KEY] = [Role.TEACHER];
      await expect(
        guard.canActivate(makeContext({ user: admin })),
      ).rejects.toThrow(ForbiddenException);
    });

    it('denies a user whose global role is not listed and no course roles exist', async () => {
      metadata[ROLES_KEY] = [Role.TEACHER];
      await expect(
        guard.canActivate(makeContext({ user: student })),
      ).rejects.toThrow('You do not have permission to access this resource');
      expect(
        mockCourseAccessService.resolveCourseIdFromRequest,
      ).not.toHaveBeenCalled();
    });

    it('denies everyone for an empty roles list', async () => {
      metadata[ROLES_KEY] = [];
      await expect(
        guard.canActivate(makeContext({ user: admin })),
      ).rejects.toThrow(ForbiddenException);
    });

    it('short-circuits course checks when the global role matches', async () => {
      metadata[ROLES_KEY] = [Role.PLATFORM_ADMIN];
      metadata[COURSE_ROLES_KEY] = [CourseMembershipRole.TEACHING_ASSISTANT];
      await expect(
        guard.canActivate(makeContext(courseReq(admin))),
      ).resolves.toBe(true);
      expect(
        mockCourseAccessService.resolveCourseIdFromRequest,
      ).not.toHaveBeenCalled();
    });

    it.each([
      [ROLES_KEY, [Role.TEACHER]],
      [COURSE_ROLES_KEY, [CourseMembershipRole.TEACHING_ASSISTANT]],
    ])(
      'rejects a request with no user as Unauthorized when %s is required',
      async (key, roles) => {
        metadata[key] = roles;
        await expect(guard.canActivate(makeContext({}))).rejects.toThrow(
          UnauthorizedException,
        );
        expect(
          mockCourseAccessService.resolveCourseIdFromRequest,
        ).not.toHaveBeenCalled();
      },
    );
  });

  describe('course roles', () => {
    beforeEach(() => {
      metadata[COURSE_ROLES_KEY] = [CourseMembershipRole.TEACHING_ASSISTANT];
    });

    it('passes on NotFound when the resource in the path does not exist', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockRejectedValue(
        new NotFoundException('assignment 99 not found'),
      );
      await expect(
        guard.canActivate(
          makeContext({
            user: student,
            method: 'GET',
            path: '/assignments/99',
          }),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lets POST /submissions through without resolving a course', async () => {
      const req: FakeRequest = {
        user: student,
        method: 'POST',
        path: '/submissions',
      };
      await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
      expect(
        mockCourseAccessService.resolveCourseIdFromRequest,
      ).not.toHaveBeenCalled();
    });

    it('lets POST /submissions/ (trailing slash) through', async () => {
      const req: FakeRequest = {
        user: student,
        method: 'POST',
        path: '/submissions/',
      };
      await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
    });

    it('uses baseUrl when path is empty for the POST /submissions bypass', async () => {
      const req: FakeRequest = {
        user: student,
        method: 'POST',
        path: '',
        baseUrl: '/api/submissions',
      };
      await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
    });

    it('does not bypass POST to a nested submissions route', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userHasRoleForCourse.mockResolvedValue(true);
      const req: FakeRequest = {
        user: student,
        method: 'POST',
        path: '/submissions/5/regrade',
      };
      await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
      expect(
        mockCourseAccessService.resolveCourseIdFromRequest,
      ).toHaveBeenCalledWith(req);
    });

    it('does not bypass GET /submissions', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(
        null,
      );
      const req: FakeRequest = {
        user: student,
        method: 'GET',
        path: '/submissions',
      };
      await expect(guard.canActivate(makeContext(req))).rejects.toThrow(
        'Unable to determine course context for this request',
      );
    });

    it('handles a request with neither path nor baseUrl', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(
        null,
      );
      const req: FakeRequest = { user: student, method: 'POST' };
      await expect(guard.canActivate(makeContext(req))).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws Forbidden when no course can be resolved', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(
        null,
      );
      await expect(
        guard.canActivate(makeContext(courseReq(student))),
      ).rejects.toThrow('Unable to determine course context for this request');
      expect(
        mockCourseAccessService.userHasRoleForCourse,
      ).not.toHaveBeenCalled();
    });

    it('allows a teacher who owns the course', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userOwnsCourse.mockResolvedValue(true);

      await expect(
        guard.canActivate(makeContext(courseReq(teacher))),
      ).resolves.toBe(true);
      expect(mockCourseAccessService.userOwnsCourse).toHaveBeenCalledWith(
        2,
        10,
      );
      expect(
        mockCourseAccessService.userHasRoleForCourse,
      ).not.toHaveBeenCalled();
    });

    it('denies a teacher who does not own the course, without checking membership', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userOwnsCourse.mockResolvedValue(false);

      await expect(
        guard.canActivate(makeContext(courseReq(teacher))),
      ).rejects.toThrow(ForbiddenException);
      expect(
        mockCourseAccessService.userHasRoleForCourse,
      ).not.toHaveBeenCalled();
    });

    it('checks course ownership for a teacher who is also an admin', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userOwnsCourse.mockResolvedValue(false);

      await expect(
        guard.canActivate(makeContext(courseReq(teacherAdmin))),
      ).rejects.toThrow(ForbiddenException);
      expect(mockCourseAccessService.userOwnsCourse).toHaveBeenCalledWith(
        4,
        10,
      );
    });

    it('allows a TA with the required course role', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userHasRoleForCourse.mockResolvedValue(true);

      await expect(
        guard.canActivate(makeContext(courseReq(student))),
      ).resolves.toBe(true);
      expect(mockCourseAccessService.userHasRoleForCourse).toHaveBeenCalledWith(
        1,
        10,
        [CourseMembershipRole.TEACHING_ASSISTANT],
      );
      expect(mockCourseAccessService.userOwnsCourse).not.toHaveBeenCalled();
    });

    it('denies a student-member on a TA-only route (no role hierarchy beyond the listed roles)', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userHasRoleForCourse.mockResolvedValue(false);

      await expect(
        guard.canActivate(makeContext(courseReq(student))),
      ).rejects.toThrow('You do not have permission to access this resource');
    });

    it('passes every listed course role through to the membership check', async () => {
      metadata[COURSE_ROLES_KEY] = [
        CourseMembershipRole.STUDENT,
        CourseMembershipRole.TEACHING_ASSISTANT,
      ];
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userHasRoleForCourse.mockResolvedValue(true);

      await expect(
        guard.canActivate(makeContext(courseReq(student))),
      ).resolves.toBe(true);
      expect(mockCourseAccessService.userHasRoleForCourse).toHaveBeenCalledWith(
        1,
        10,
        [CourseMembershipRole.STUDENT, CourseMembershipRole.TEACHING_ASSISTANT],
      );
    });

    it('treats a platform admin without a matching global role like any member', async () => {
      metadata[ROLES_KEY] = [Role.TEACHER];
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userHasRoleForCourse.mockResolvedValue(false);

      await expect(
        guard.canActivate(makeContext(courseReq(admin))),
      ).rejects.toThrow(ForbiddenException);
      expect(mockCourseAccessService.userOwnsCourse).not.toHaveBeenCalled();
      expect(mockCourseAccessService.userHasRoleForCourse).toHaveBeenCalled();
    });

    it('falls back to course roles when the global role does not match', async () => {
      metadata[ROLES_KEY] = [Role.TEACHER];
      mockCourseAccessService.resolveCourseIdFromRequest.mockResolvedValue(10);
      mockCourseAccessService.userHasRoleForCourse.mockResolvedValue(true);

      await expect(
        guard.canActivate(makeContext(courseReq(student))),
      ).resolves.toBe(true);
    });

    it('propagates errors from course resolution', async () => {
      mockCourseAccessService.resolveCourseIdFromRequest.mockRejectedValue(
        new Error('db down'),
      );
      await expect(
        guard.canActivate(makeContext(courseReq(student))),
      ).rejects.toThrow('db down');
    });
  });
});
