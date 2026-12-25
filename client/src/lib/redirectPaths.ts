import type { components } from '@/lib/api/client-settings/schema';
import { courseSection, firstCoursePath, type CourseSection } from './coursePaths';

type CourseResponseDto = components['schemas']['CourseResponseDto'];
type AssignmentResponseDto = components['schemas']['AssignmentResponseDto'];

/**
 * What the short addresses (/courses, /courses/:id, /assignments/:id) look up to find the page
 * they stand for. The server uses it before sending a page, and the browser when the server
 * couldn't. Each returns null when the API didn't give an answer.
 */
export interface RedirectLookup {
  courses: () => Promise<CourseResponseDto[] | null>;
  course: (id: number) => Promise<CourseResponseDto | null>;
  assignment: (id: number) => Promise<AssignmentResponseDto | null>;
}

/** The first course's page, or a dashboard for someone without a course to open. */
export async function findCoursesPath(lookup: RedirectLookup, section?: CourseSection): Promise<string | null> {
  const courses = await lookup.courses();
  if (!courses) return null;
  const path = firstCoursePath(courses, section);
  if (path) return path;
  if (!section) return '/dashboard';
  return section === 'teacher' ? '/teacher/dashboard' : '/student/dashboard';
}

/** The course in the section for the user's role in it. */
export async function findCoursePath(lookup: RedirectLookup, courseId: number): Promise<string | null> {
  const section = courseSection(await lookup.course(courseId));
  return section && `/${section}/courses/${courseId}`;
}

/** The assignment in its course, in the section for the user's role there. */
export async function findAssignmentPath(lookup: RedirectLookup, assignmentId: number): Promise<string | null> {
  const assignment = await lookup.assignment(assignmentId);
  if (!assignment?.course) return null;
  const coursePath = await findCoursePath(lookup, assignment.course.id);
  return coursePath && `${coursePath}/assignments/${assignmentId}`;
}
