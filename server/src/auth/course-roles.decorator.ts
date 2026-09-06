import { SetMetadata } from '@nestjs/common';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';

export const COURSE_ROLES_KEY = 'courseRoles';
export const CourseRoles = (...roles: CourseMembershipRole[]) =>
  SetMetadata(COURSE_ROLES_KEY, roles);
