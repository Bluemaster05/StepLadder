import type { EntityManager } from '@mikro-orm/postgresql';
import { CourseVisit } from './entities/course-visit.entity';

/**
 * The user's courses, most recently opened first. A course they haven't opened counts from
 * when they got it, so a new course starts near the top instead of below every old one.
 */
export async function orderByLastVisit<T>(
  em: EntityManager,
  userId: number,
  items: T[],
  courseOf: (item: T) => { id: number; addedAt: Date },
): Promise<T[]> {
  if (items.length < 2) return items;
  const visits = await em.find(CourseVisit, {
    user: userId,
    course: { $in: items.map((item) => courseOf(item).id) },
  });
  const visitedAt = new Map(
    visits.map((visit) => [visit.course.id, visit.visitedAt]),
  );
  return items
    .map((item) => {
      const { id, addedAt } = courseOf(item);
      return { item, id, time: (visitedAt.get(id) ?? addedAt).getTime() };
    })
    .sort((a, b) => b.time - a.time || b.id - a.id)
    .map(({ item }) => item);
}
