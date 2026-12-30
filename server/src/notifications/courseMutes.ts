import type { EntityManager } from '@mikro-orm/core';
import { CourseMute } from './entities/course-mute.entity';

/** Who of `userIds` muted which of `courseIds`. */
export async function courseMutes(
  em: EntityManager,
  userIds: number[],
  courseIds: number[],
): Promise<{ has(userId: number, courseId: number): boolean }> {
  const mutes =
    userIds.length === 0 || courseIds.length === 0
      ? []
      : await em.find(CourseMute, {
          user: { $in: userIds },
          course: { $in: courseIds },
        });
  const muted = new Set(mutes.map((m) => `${m.user.id} ${m.course.id}`));
  return {
    has: (userId, courseId) => muted.has(`${userId} ${courseId}`),
  };
}
