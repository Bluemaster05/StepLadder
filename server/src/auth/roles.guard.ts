import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { Reflector } from '@nestjs/core';
import { hasAnyRole, hasRole, Role } from '../users/enums/role.enum';
import { COURSE_ROLES_KEY } from './course-roles.decorator';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { CourseAccessService } from './course-access.service';
import { ROLES_KEY } from './roles.decorator';
import { JwtPayload } from '../common/types/JwtPayload.interface';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly courseAccessService: CourseAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredCourseRoles = this.reflector.getAllAndOverride<
      CourseMembershipRole[]
    >(COURSE_ROLES_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredRoles && !requiredCourseRoles) {
      return true;
    }

    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: JwtPayload }>();
    const { user } = req;
    // A role-restricted route that was also marked @Public has no user to check
    if (!user) {
      throw new UnauthorizedException();
    }

    if (requiredRoles && hasAnyRole(user, ...requiredRoles)) {
      return true;
    }

    if (requiredCourseRoles) {
      const method = req.method;
      const path = req.path || req.baseUrl;

      // For POST to /submissions (creating one), allow it through - let DTO validation handle missing fields.
      // Only the collection route: /submissions/:id/regrade and /submissions/checkoff/:id need the role check.
      if (method === 'POST' && /\/submissions\/?$/.test(path ?? '')) {
        return true;
      }

      const courseId =
        await this.courseAccessService.resolveCourseIdFromRequest(req);
      if (!courseId) {
        throw new ForbiddenException(
          'Unable to determine course context for this request',
        );
      }

      if (hasRole(user, Role.TEACHER)) {
        const isOwner = await this.courseAccessService.userOwnsCourse(
          user.id,
          courseId,
        );
        if (isOwner) {
          return true;
        }
        throw new ForbiddenException(
          'You do not have permission to access this resource',
        );
      }

      const hasCourseRole = await this.courseAccessService.userHasRoleForCourse(
        user.id,
        courseId,
        requiredCourseRoles,
      );
      if (hasCourseRole) {
        return true;
      }
    }

    throw new ForbiddenException(
      'You do not have permission to access this resource',
    );
  }
}
