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
  // One that fails leaves its part of the page empty
  const [membersRes, assignmentsRes, gradingRes] = await Promise.all([
    getCourseMemberCounts(courseId).catch(() => null),
    getAssignments(courseId).catch(() => null),
    getGraderQueueCounts({ courseId }).catch(() => null),
  ]);
  const assignments = (assignmentsRes?.success ? assignmentsRes.data : []).map(
    (assignment): TaAssignmentItem => ({
      id: assignment.id,
      title: assignment.title,
      dueDateText: formatDueDate(assignment.due_date),
      dueDate: assignment.due_date ?? null,
      visableToStudents: assignment.visableToStudents ?? false,
    })
  );

  return {
    assignments: sortByDueDate(assignments),
    stats: {
      enrolledStudentsCount: membersRes?.success ? membersRes.data.students : 0,
      taCount: membersRes?.success ? membersRes.data.teachingAssistants : 0,
      needsGradingCount: gradingRes?.success ? gradingRes.data.needsGrading : 0,
    },
  };
}

export default function TaCoursePage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const today = useToday();

  const [course, setCourse] = useState<CourseHeaderLabels>(EMPTY_COURSE_LABELS);
  const [stats, setStats] = useState<TaCourseStats>({
    enrolledStudentsCount: 0,
    taCount: 0,
    needsGradingCount: 0,
  });
  const [assignments, setAssignments] = useState<TaAssignmentItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    // Separate, so the header shows without waiting for the counts
    loadTaCourse(courseId).then((loaded) => {
      if (cancelled || !loaded) return;
      setCourse(loaded.labels);
    });
    loadTaCourseData(courseId)
      .then((loaded) => {
        if (cancelled) return;
        setAssignments(loaded.assignments);
        setStats(loaded.stats);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  return (
    <TaCourseView
      courseId={courseId}
      course={course}
      stats={stats}
      today={today}
      assignments={assignments}
      loading={loading}
    />
  );
}
