'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  getCourseById,
  getCourses,
  getCourseMemberCounts,
  type CourseResponseDto,
} from '@/lib/api/courses.api';
import { getAssignments } from '@/lib/api/assignments.api';
import { getGraderQueueCounts } from '@/lib/api/grader-queue.api';
import { sortByDueDate } from '@/app/components/dashboard';
import { useCourseMute } from '@/lib/hooks/useCourseMute';
import { useToday } from '@/lib/hooks/useToday';
import {
  TaCourseView,
  formatDueDate,
  EMPTY_COURSE_LABELS,
  toCourseHeaderLabels,
  type CourseHeaderLabels,
  type TaAssignmentItem,
  type TaCourseStats,
} from '@/app/components/course';
import { isAssignmentClosed, opensAt } from '@/app/components/assignment/types';
import { loadErrorMessage, required } from '@/lib/api/required';

interface TaCourse {
  labels: CourseHeaderLabels;
  /** Null when only the course list could be read */
  details: CourseResponseDto | null;
}

interface TaCourseData {
  assignments: TaAssignmentItem[];
  stats: TaCourseStats;
}

async function loadTaCourse(courseId: number): Promise<TaCourse | null> {
  const courseRes = await getCourseById(courseId).catch(() => null);
  if (courseRes?.success && courseRes.data) {
    return { labels: toCourseHeaderLabels(courseRes.data), details: courseRes.data };
  }
  const allCoursesRes = await getCourses().catch(() => null);
  const found = allCoursesRes?.success ? allCoursesRes.data?.find((c) => c.id === courseId) : undefined;
  return found ? { labels: toCourseHeaderLabels(found), details: null } : null;
}

async function loadTaCourseData(courseId: number): Promise<TaCourseData> {
  const [assignmentsRes, membersRes, countsRes] = await Promise.all([
    getAssignments(courseId),
    getCourseMemberCounts(courseId),
    getGraderQueueCounts({ courseId }),
  ]);
  const assignments = required(assignmentsRes).map((assignment): TaAssignmentItem => ({
    id: assignment.id,
    title: assignment.title,
    dueDateText: formatDueDate(assignment.due_date),
    dueDate: assignment.due_date ?? null,
    isClosed: isAssignmentClosed(assignment),
    opensAt: opensAt(assignment),
    visableToStudents: assignment.visableToStudents ?? false,
  }));

  return {
    assignments: sortByDueDate(assignments),
    stats: {
      // Without these the page still works; their numbers show as a dash
      enrolledStudentsCount: membersRes.success ? membersRes.data.students : null,
      taCount: membersRes.success ? membersRes.data.teachingAssistants : null,
      needsGradingCount: countsRes.success ? countsRes.data.needsGrading : null,
    },
  };
}

export default function TaCoursePage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const today = useToday();
  const mute = useCourseMute(courseId);

  const [course, setCourse] = useState<CourseHeaderLabels>(EMPTY_COURSE_LABELS);
  const [archived, setArchived] = useState(false);
  const [stats, setStats] = useState<TaCourseStats>({
    enrolledStudentsCount: null,
    taCount: null,
    needsGradingCount: null,
  });
  const [assignments, setAssignments] = useState<TaAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // Separate, so the header shows without waiting for the counts
    loadTaCourse(courseId).then((loaded) => {
      if (cancelled || !loaded) return;
      setCourse(loaded.labels);
      setArchived(Boolean(loaded.details?.archivedAt));
    });
    loadTaCourseData(courseId)
      .then((loaded) => {
        if (cancelled) return;
        setAssignments(loaded.assignments);
        setStats(loaded.stats);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(loadErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  };

  return (
    <TaCourseView
      courseId={courseId}
      course={course}
      stats={stats}
      today={today}
      mute={mute}
      archived={archived}
      assignments={assignments}
      loading={loading}
      loadError={loadError}
      onRetry={handleRetry}
    />
  );
}
