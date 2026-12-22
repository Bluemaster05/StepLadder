'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  getCourseById,
  getCourses,
  getCourseMembers,
  type CourseResponseDto,
} from '@/lib/api/courses.api';
import {
  getAssignments,
  type AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import { getSubmissions } from '@/lib/api/submissions.api';
import { getSteps } from '@/lib/api/steps.api';
import { sortByDueDate } from '@/app/components/dashboard';
import { useToday } from '@/lib/hooks/useToday';
import {
  TaCourseView,
  formatDueDate,
  EMPTY_COURSE_LABELS,
  toCourseHeaderLabels,
  type CourseHeaderLabels,
  calculateCourseNeedsGradingCount,
  type TaAssignmentItem,
  type TaCourseStats,
} from '@/app/components/course';
import { memberIdSet } from '@/app/components/assignment-grader/types';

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

async function loadTaCourseData(courseId: number, teacherId: number | null): Promise<TaCourseData> {
  // Fetch Course Members (students & TAs enrolled)
  let enrolledCount = 0;
  let taCount = 0;
  // Current members and the teacher; removed students' work isn't counted as needing grading
  let authorIds: Set<number> | null = null;
  try {
    const membersRes = await getCourseMembers(courseId);
    if (membersRes.success && membersRes.data) {
      authorIds = memberIdSet(membersRes.data, teacherId);
      enrolledCount = membersRes.data.filter((m) => m.role === 'STUDENT').length;
      taCount = membersRes.data.filter((m) => m.role === 'TEACHING_ASSISTANT').length;
    }
  } catch {
    // Leave counts at 0 on error
  }

  // Fetch Assignments & Steps for course
  let mappedAssignments: TaAssignmentItem[] = [];
  const courseStepIds = new Set<number>();
  try {
    const assignRes = await getAssignments(courseId);
    if (assignRes.success && assignRes.data) {
      mappedAssignments = assignRes.data.map(
        (assignment: AssignmentResponseDto) => ({
          id: assignment.id,
          title: assignment.title,
          dueDateText: formatDueDate(assignment.due_date),
          dueDate: assignment.due_date ?? null,
          visableToStudents: assignment.visableToStudents ?? false,
        })
      );

      // Get steps for all assignments to accurately identify this course's steps
      const stepResults = await Promise.all(
        assignRes.data.map((a) => getSteps(a.id))
      );
      stepResults.forEach((sRes) => {
        if (sRes.success && sRes.data) {
          sRes.data.forEach((st) => courseStepIds.add(st.id));
        }
      });
    }
  } catch {
    mappedAssignments = [];
  }

  // Fetch Submissions (accurate needs-grading count for TA in this course)
  let ungradedCount = 0;
  try {
    const subsRes = await getSubmissions();
    if (subsRes.success && subsRes.data) {
      ungradedCount = calculateCourseNeedsGradingCount(subsRes.data, courseStepIds, authorIds);
    }
  } catch {
    // Leave ungraded count at 0 on error
  }

  return {
    assignments: sortByDueDate(mappedAssignments),
    stats: {
      enrolledStudentsCount: enrolledCount,
      taCount,
      needsGradingCount: ungradedCount,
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
    async function load() {
      const loadedCourse = await loadTaCourse(courseId);
      if (cancelled) return;
      if (loadedCourse) {
        setCourse(loadedCourse.labels);
      }
      const loaded = await loadTaCourseData(courseId, loadedCourse?.details?.teacher_id ?? null);
      if (cancelled) return;
      setAssignments(loaded.assignments);
      setStats(loaded.stats);
    }
    load()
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
