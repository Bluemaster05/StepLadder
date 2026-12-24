import { SetMetadata } from '@nestjs/common';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';

export const COURSE_ROLES_KEY = 'courseRoles';
/**
 * Opens a route on a course's resource to its teacher, and to members with one of these
 * roles. With no roles it is for the course's teacher only.
 */
export const CourseRoles = (...roles: CourseMembershipRole[]) =>
  SetMetadata(COURSE_ROLES_KEY, roles);
