'use client';

import { useEffect, useState } from 'react';
import { getCourses, setCourseArchived } from '@/lib/api/courses.api';
import {
  ArchivedCoursesView,
  toArchivedCourseItem,
  type ArchivedCourseItem,
} from '@/app/components/archived-courses';
import { actionErrors } from '@/lib/notifications';

const actionError = actionErrors('archived-courses');

async function loadArchivedCoursesData(): Promise<ArchivedCourseItem[]> {
  const res = await getCourses({ archived: true });
  if (!res.success || !res.data) {
    throw new Error(res.error?.message ?? 'Failed to load archived courses');
  }
  return res.data.map(toArchivedCourseItem);
}

export default function ArchivedCoursesPage() {
  const [courses, setCourses] = useState<ArchivedCourseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Changing it loads the courses again
  const [reloadKey, setReloadKey] = useState(0);
  const [busyCourseId, setBusyCourseId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadArchivedCoursesData()
      .then((loaded) => {
        if (!cancelled) setCourses(loaded);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load archived courses');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    setReloadKey((key) => key + 1);
  };

  const handleUnarchive = async (courseId: number) => {
    actionError.clear();
    setBusyCourseId(courseId);
    try {
      const res = await setCourseArchived(courseId, false);
      if (res.success) {
        setCourses((current) => current.filter((course) => course.id !== courseId));
        // Puts the course back in the sidebar
        window.dispatchEvent(new Event('courses-updated'));
      } else {
        actionError.show(res.error.message);
      }
    } finally {
      setBusyCourseId(null);
    }
  };

  return (
    <ArchivedCoursesView
      courses={courses}
      loading={loading}
      error={error}
      onRetry={handleRetry}
      busyCourseId={busyCourseId}
      onUnarchive={handleUnarchive}
    />
  );
}
