'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getCourses } from '@/lib/api/courses.api';
import {
  getAssignments,
  type AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import { getStepProgress } from '@/lib/api/steps.api';
import { sortByDueDate } from '@/app/components/dashboard';
import { useToday } from '@/lib/hooks/useToday';
import {
  EMPTY_COURSE_LABELS,
  StudentCourseView,
  formatDueDate,
  toCourseHeaderLabels,
  type CourseHeaderLabels,
  type StudentAssignmentItem,
} from '@/app/components/course';

async function loadStudentCourseHeader(courseId: number): Promise<CourseHeaderLabels | null> {
  const res = await getCourses().catch(() => null);
  const found = res?.success ? res.data.find((c) => c.id === courseId) : undefined;
  return found ? toCourseHeaderLabels(found) : null;
}

async function loadStudentCourseData(courseId: number): Promise<StudentAssignmentItem[]> {
  const res = await getAssignments(courseId);
  if (!res.success || !res.data) return [];

  const itemsWithProgress: StudentAssignmentItem[] = await Promise.all(
    res.data.map(async (assignment: AssignmentResponseDto) => {
      const dueDateText = formatDueDate(assignment.due_date);

      const rawAssignment = assignment as Record<string, unknown>;
      const isExplicitlyLocked =
        rawAssignment.isLocked === true ||
        rawAssignment.isOpen === false ||
        assignment.visableToStudents === false;

      let completedSteps = 0;
      let totalSteps = 0;
      let allStepsLocked = false;

      try {
        const progressRes = await getStepProgress(assignment.id);
        if (progressRes.success && progressRes.data) {
          totalSteps = progressRes.data.totalSteps ?? 0;
          const stepEntries = progressRes.data.steps ?? [];
          completedSteps = stepEntries.filter((s) => s.isComplete).length;
          if (stepEntries.length > 0 && stepEntries.every((s) => !s.isUnlocked)) {
            allStepsLocked = true;
          }
        }
      } catch {
        // Ignore progress failure for unstarted/inaccessible steps
      }

      const isUpcoming = isExplicitlyLocked || allStepsLocked;
      let progressPercent = 0;
      let statusLabel = 'Not started';

      if (isUpcoming) {
        statusLabel = 'Upcoming';
        progressPercent = 0;
      } else if (totalSteps > 0) {
        progressPercent = Math.round((completedSteps / totalSteps) * 100);
        if (completedSteps === 0) {
          statusLabel = 'Not started';
        } else {
          statusLabel = `${progressPercent}% complete`;
        }
      } else {
        statusLabel = 'Not started';
        progressPercent = 0;
      }

      return {
        id: assignment.id,
        title: assignment.title,
        dueDateText,
        dueDate: assignment.due_date ?? null,
        progressPercent,
        statusLabel,
        isUpcoming,
        visableToStudents: assignment.visableToStudents ?? false,
      };
    })
  );

  return sortByDueDate(itemsWithProgress);
}

export default function StudentCoursePage() {
  const params = useParams();
  const courseId = params?.courseId ? Number(params.courseId) : 1;
  const today = useToday();

  const [course, setCourse] = useState<CourseHeaderLabels>(EMPTY_COURSE_LABELS);
  const [assignments, setAssignments] = useState<StudentAssignmentItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    // Separate, so the header shows without waiting for every assignment's progress
    loadStudentCourseHeader(courseId).then((loaded) => {
      if (!cancelled && loaded) setCourse(loaded);
    });
    loadStudentCourseData(courseId)
      .then((loaded) => {
        if (!cancelled) setAssignments(loaded);
      })
      .catch(() => {
        if (!cancelled) setAssignments([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  return (
    <StudentCourseView
      courseId={courseId}
      course={course}
      assignments={assignments}
      loading={loading}
      today={today}
    />
  );
}
