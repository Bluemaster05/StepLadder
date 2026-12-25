/** The part of the site a course opens in, by the user's role in it. */
export type CourseSection = 'teacher' | 'ta' | 'student';

const SECTION_BY_ROLE: Record<string, CourseSection> = {
  TEACHER: 'teacher',
  TEACHING_ASSISTANT: 'ta',
  STUDENT: 'student',
};

interface CourseWithRole {
  id: number;
  role?: string;
}

/** Null when the API didn't say which role the user has. */
export function courseSection(course: Pick<CourseWithRole, 'role'> | null | undefined): CourseSection | null {
  return SECTION_BY_ROLE[(course?.role ?? '').toUpperCase()] ?? null;
}

/** The page of the first course in the list, or of the first one in `section`. Null if there is none. */
export function firstCoursePath(courses: readonly CourseWithRole[], section?: CourseSection): string | null {
  for (const course of courses) {
    const own = courseSection(course);
    if (own && (!section || own === section)) return `/${own}/courses/${course.id}`;
  }
  return null;
}

/** The id in a route segment, or null when it isn't one (e.g. /courses/abc). */
export function routeId(segment: string | string[] | undefined): number | null {
  return typeof segment === 'string' && /^[1-9]\d{0,8}$/.test(segment) ? Number(segment) : null;
}
