'use client';

import { useEffect, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { getAssignmentById } from '@/lib/api/assignments.api';
import { getCourseById } from '@/lib/api/courses.api';
import type { AccessStatus } from '@/app/components/guarded-content';
import { courseSection, routeId, type CourseSection } from '@/lib/coursePaths';

const NOT_FOUND = '/not-found';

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
  const own = courseSection(res.data);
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

/**
 * Allowed once `check` finds nowhere to redirect to. `key` names what was checked, and
 * `isPossible` is false when the URL alone rules it out.
 */
function useRouteCheck(key: string, isPossible: boolean, check: () => Promise<string | null>): AccessStatus {
  const router = useRouter();
  const [checked, setChecked] = useState<{ key: string; status: AccessStatus } | null>(null);

  useEffect(() => {
    let cancelled = false;
    check()
      .catch(() => null)
      .then((redirect) => {
        if (cancelled) return;
        setChecked({ key, status: redirect ? 'denied' : 'allowed' });
        if (redirect) router.replace(redirect);
      });
    return () => {
      cancelled = true;
    };
    // `check` is new on every render; `key` changes when its answer would
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, router]);

  if (!isPossible) return 'denied';
  return checked?.key === key ? checked.status : 'checking';
}

/**
 * For the pages under /teacher, /ta and /student courses/[courseId]: allowed once the user is
 * known to have that role in the course. Others are sent to the not-found page, or to their
 * own version of the page. The API checks every call too; this keeps people from getting an
 * empty page with controls that can't work.
 */
export function useCourseRouteGuard(section: CourseSection): AccessStatus {
  const params = useParams();
  const pathname = usePathname();
  const courseId = routeId(params?.courseId);
  return useRouteCheck(`${section}:${String(params?.courseId)}`, courseId !== null, () =>
    courseRedirect(section, courseId, pathname)
  );
}

/** Like useCourseRouteGuard, for an assignment: it must exist and be in the course in the URL. */
export function useAssignmentRouteGuard(): AccessStatus {
  const params = useParams();
  const pathname = usePathname();
  const courseId = routeId(params?.courseId);
  const assignmentId = routeId(params?.assignmentId);
  return useRouteCheck(
    `${String(params?.courseId)}:${String(params?.assignmentId)}`,
    courseId !== null && assignmentId !== null,
    () => assignmentRedirect(courseId, assignmentId, pathname)
  );
}
