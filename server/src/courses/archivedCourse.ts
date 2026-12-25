import { ConflictException } from '@nestjs/common';

export const ARCHIVED_COURSE_MESSAGE = 'This course is archived and read-only.';

/** Rejects changes to an archived course with 409 Conflict. */
export function assertCourseNotArchived(
  course: { archivedAt?: Date | string | null } | null | undefined,
): void {
  if (course?.archivedAt) {
    throw new ConflictException(ARCHIVED_COURSE_MESSAGE);
  }
}
