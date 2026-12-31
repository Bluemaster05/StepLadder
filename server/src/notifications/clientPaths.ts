import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';

/** The pages notifications open, as paths in the client. `appLink` makes them absolute for emails. */

export const studentAssignmentPath = (courseId: number, assignmentId: number) =>
  `/student/courses/${courseId}/assignments/${assignmentId}`;

export const teacherAssignmentPath = (courseId: number, assignmentId: number) =>
  `/teacher/courses/${courseId}/assignments/${assignmentId}`;

export const coursePath = (
  section: 'teacher' | 'ta' | 'student',
  courseId: number,
) => `/${section}/courses/${courseId}`;

export const submissionPath = (section: 'teacher' | 'ta', id: number) =>
  `/${section}/submissions/${id}`;

export const jobPath = (jobKey: string) =>
  `/teacher/jobs/${encodeURIComponent(jobKey)}`;

/** The course page for a student or TA. */
export function courseMemberPath(
  courseId: number,
  role: CourseMembershipRole,
): string {
  return coursePath(
    role === CourseMembershipRole.TEACHING_ASSISTANT ? 'ta' : 'student',
    courseId,
  );
}
