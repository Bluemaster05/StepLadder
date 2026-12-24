'use client';

import { useEffect, useState } from 'react';
import { getCourses, setCourseArchived } from '@/lib/api/courses.api';
import {
  ArchivedCoursesView,
  toArchivedCourseItem,
  type ArchivedCourseItem,
} from '@/app/components/archived-courses';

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
  }, []);

  const handleUnarchive = async (courseId: number) => {
    setError(null);
    setBusyCourseId(courseId);
    try {
      const res = await setCourseArchived(courseId, false);
      if (res.success) {
        setCourses((current) => current.filter((course) => course.id !== courseId));
        // Puts the course back in the sidebar
        window.dispatchEvent(new Event('courses-updated'));
      } else {
        setError(res.error?.message ?? 'Could not unarchive the course.');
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
      busyCourseId={busyCourseId}
      onUnarchive={handleUnarchive}
    />
  );
}
