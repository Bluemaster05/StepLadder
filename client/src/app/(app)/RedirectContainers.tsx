'use client';

import { RedirectError } from '@/app/components/load-error';
import { getAssignmentById } from '@/lib/api/assignments.api';
import { getProfile } from '@/lib/api/auth.api';
import { getCourseById, getCourses } from '@/lib/api/courses.api';
import { isRefused } from '@/lib/api/errorMessage';
import { required } from '@/lib/api/required';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import type { CourseSection } from '@/lib/coursePaths';
import { useRedirect } from '@/lib/hooks/useRedirect';
import {
  findAssignmentPath,
  findCoursePath,
  findCoursesPath,
  type RedirectLookup,
} from '@/lib/redirectPaths';
import { dashboardPathFor, isStaffAccount } from '@/lib/routeAccess';

// What the redirect pages fall back to when the server couldn't tell where to send someone,
// usually because their access token has expired: requests from the browser renew it.

/** Null when the API says it isn't there for the user. Throws when it didn't answer. */
async function dataOf<T>(request: Promise<ApiResponse<T>>): Promise<T | null> {
  const res = await request;
  return !res.success && isRefused(res.error.code) ? null : required(res);
}

const browserLookup: RedirectLookup = {
  courses: () => dataOf(getCourses()),
  course: (id) => dataOf(getCourseById(id)),
  assignment: (id) => dataOf(getAssignmentById(id)),
};

const accountRoles = async () => required(await getProfile())?.roles ?? [];

export function DashboardRedirect() {
  const redirect = useRedirect('dashboard', async () => dashboardPathFor(await accountRoles()));
  return <RedirectError {...redirect} />;
}

export function CoursesRedirect({ section }: { section?: CourseSection }) {
  const redirect = useRedirect(`courses:${section}`, async () => (await findCoursesPath(browserLookup, section)) ?? '/dashboard');
  return <RedirectError {...redirect} />;
}

export function CourseRedirect({ courseId }: { courseId: number }) {
  const redirect = useRedirect(`course:${courseId}`, async () => {
    const path = await findCoursePath(browserLookup, courseId);
    // Refused: that section's own check sends them to not-found
    return path ?? `/${isStaffAccount(await accountRoles()) ? 'teacher' : 'student'}/courses/${courseId}`;
  });
  return <RedirectError {...redirect} />;
}

export function AssignmentRedirect({ assignmentId }: { assignmentId: number }) {
  const redirect = useRedirect(
    `assignment:${assignmentId}`,
    async () => (await findAssignmentPath(browserLookup, assignmentId)) ?? '/not-found'
  );
  return <RedirectError {...redirect} />;
}
