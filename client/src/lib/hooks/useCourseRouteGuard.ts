'use client';

import { useEffect, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { getAssignmentById } from '@/lib/api/assignments.api';
import { getCourseById } from '@/lib/api/courses.api';

export type CourseSection = 'teacher' | 'ta' | 'student';

const NOT_FOUND = '/not-found';

const SECTION_BY_ROLE: Record<string, CourseSection> = {
  TEACHER: 'teacher',
  TEACHING_ASSISTANT: 'ta',
  STUDENT: 'student',
};

/** The id in a route segment, or null when it isn't one (e.g. /courses/abc). */
export function routeId(segment: string | string[] | undefined): number | null {
  return typeof segment === 'string' && /^[1-9]\d{0,8}$/.test(segment) ? Number(segment) : null;
}

/** The API answered that this isn't here for the user, rather than failing to answer. */
function isRefused(code: string): boolean {
  return ['400', '403', '404'].includes(code);
}

/**
 * Where to send someone who opened a course page in `section`, or null to show it. Someone
 * with another role in the course goes to their own version of the page.
 */
async function courseRedirect(
  section: CourseSection,
  courseId: number | null,
  pathname: string
): Promise<string | null> {
  if (courseId === null) return NOT_FOUND;
  const res = await getCourseById(courseId);
  // An outage isn't a missing course: the page shows what it can
  if (!res.success) return isRefused(res.error.code) ? NOT_FOUND : null;
  const own = SECTION_BY_ROLE[(res.data?.role ?? '').toUpperCase()];
  if (!own || own === section) return null;
  const assignment = /\/assignments\/\d+/.exec(pathname)?.[0] ?? '';
  return `/${own}/courses/${courseId}${assignment}`;
}

/** Where to send someone whose URL names an assignment that is missing or in another course. */
async function assignmentRedirect(
  courseId: number | null,
  assignmentId: number | null,
  pathname: string
): Promise<string | null> {
  if (courseId === null || assignmentId === null) return NOT_FOUND;
  const res = await getAssignmentById(assignmentId);
  if (!res.success) return isRefused(res.error.code) ? NOT_FOUND : null;
  const actualCourseId = res.data?.course?.id;
  if (actualCourseId === undefined || actualCourseId === courseId) return null;
  return pathname.replace(/\/courses\/\d+/, `/courses/${actualCourseId}`);
}

/** True once `check` finds nowhere to redirect to. `key` names what was checked. */
function useRouteCheck(key: string, check: () => Promise<string | null>): boolean {
  const router = useRouter();
  const [allowedKey, setAllowedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    check()
      .catch(() => null)
      .then((redirect) => {
        if (cancelled) return;
        if (redirect) router.replace(redirect);
        else setAllowedKey(key);
      });
    return () => {
      cancelled = true;
    };
    // `check` is new on every render; `key` changes when its answer would
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, router]);

  return allowedKey === key;
}

/**
 * For the pages under /teacher, /ta and /student courses/[courseId]: true once the user is
 * known to have that role in the course. Others are sent to the not-found page, or to their
 * own version of the page. The API checks every call too; this keeps people from getting an
 * empty page with controls that can't work.
 */
export function useCourseRouteGuard(section: CourseSection): boolean {
  const params = useParams();
  const pathname = usePathname();
  const courseId = routeId(params?.courseId);
  return useRouteCheck(`${section}:${String(params?.courseId)}`, () =>
    courseRedirect(section, courseId, pathname)
  );
}

/** Like useCourseRouteGuard, for an assignment: it must exist and be in the course in the URL. */
export function useAssignmentRouteGuard(): boolean {
  const params = useParams();
  const pathname = usePathname();
  const courseId = routeId(params?.courseId);
  const assignmentId = routeId(params?.assignmentId);
  return useRouteCheck(`${String(params?.courseId)}:${String(params?.assignmentId)}`, () =>
    assignmentRedirect(courseId, assignmentId, pathname)
  );
}
