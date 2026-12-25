'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getAssignmentById } from '@/lib/api/assignments.api';
import { getProfile } from '@/lib/api/auth.api';
import { getCourseById, getCourses } from '@/lib/api/courses.api';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import type { CourseSection } from '@/lib/coursePaths';
import {
  findAssignmentPath,
  findCoursePath,
  findCoursesPath,
  type RedirectLookup,
} from '@/lib/redirectPaths';
import { dashboardPathFor, isStaffAccount } from '@/lib/routeAccess';

// What the redirect pages fall back to when the server couldn't tell where to send someone,
// usually because their access token has expired: requests from the browser renew it.

async function dataOf<T>(request: Promise<ApiResponse<T>>): Promise<T | null> {
  const res = await request.catch(() => null);
  return res?.success ? res.data : null;
}

const browserLookup: RedirectLookup = {
  courses: () => dataOf(getCourses()),
  course: (id) => dataOf(getCourseById(id)),
  assignment: (id) => dataOf(getAssignmentById(id)),
};

const accountRoles = async () => (await dataOf(getProfile()))?.roles ?? [];

/** Goes to where `find` says. `key` names what it looks for. */
function useRedirect(key: string, find: () => Promise<string>) {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    void find().then((path) => {
      if (!cancelled) router.replace(path);
    });
    return () => {
      cancelled = true;
    };
    // `find` is new on every render; `key` changes when its answer would
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, router]);
}

export function DashboardRedirect() {
  useRedirect('dashboard', async () => dashboardPathFor(await accountRoles()));
  return null;
}

export function CoursesRedirect({ section }: { section?: CourseSection }) {
  useRedirect(`courses:${section}`, async () => (await findCoursesPath(browserLookup, section)) ?? '/dashboard');
  return null;
}

export function CourseRedirect({ courseId }: { courseId: number }) {
  useRedirect(`course:${courseId}`, async () => {
    const path = await findCoursePath(browserLookup, courseId);
    // The page itself tells a missing course from an API that's down
    return path ?? `/${isStaffAccount(await accountRoles()) ? 'teacher' : 'student'}/courses/${courseId}`;
  });
  return null;
}

export function AssignmentRedirect({ assignmentId }: { assignmentId: number }) {
  useRedirect(
    `assignment:${assignmentId}`,
    async () => (await findAssignmentPath(browserLookup, assignmentId)) ?? '/not-found'
  );
  return null;
}
