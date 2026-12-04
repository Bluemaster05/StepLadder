import type { CourseResponseDto } from '@/lib/api/courses.api';

export interface ArchivedCourseItem {
  id: number;
  title: string;
  /** e.g. "Sequence 465 · Fall 2026 · Teacher" */
  details: string;
  /** e.g. "Archived Dec 4, 2026" */
  archivedText: string;
  /** The course page for the user's role in it */
  href: string;
  /** Only the course's teacher can unarchive it */
  canUnarchive: boolean;
}

interface RoleRoute {
  path: 'teacher' | 'ta' | 'student';
  label: string;
}

const STUDENT_ROUTE: RoleRoute = { path: 'student', label: 'Student' };

const ROLE_ROUTES: Record<string, RoleRoute> = {
  TEACHER: { path: 'teacher', label: 'Teacher' },
  TEACHING_ASSISTANT: { path: 'ta', label: 'TA' },
  STUDENT: STUDENT_ROUTE,
};

export function toArchivedCourseItem(course: CourseResponseDto): ArchivedCourseItem {
  const role = ROLE_ROUTES[(course.role ?? 'STUDENT').toUpperCase()] ?? STUDENT_ROUTE;
  const archivedAt = course.archivedAt ? new Date(course.archivedAt) : null;
  return {
    id: course.id,
    title: course.title,
    details: [
      course.sequence_number ? `Sequence ${course.sequence_number}` : '',
      course.semester && course.year ? `${course.semester} ${course.year}` : '',
      role.label,
    ]
      .filter(Boolean)
      .join(' · '),
    archivedText: archivedAt
      ? `Archived ${archivedAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : 'Archived',
    href: `/${role.path}/courses/${course.id}`,
    canUnarchive: role.path === 'teacher',
  };
}
