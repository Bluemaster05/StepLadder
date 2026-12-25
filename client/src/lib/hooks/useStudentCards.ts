'use client';

import { useState } from 'react';
import { getStudentCourseProgress } from '@/lib/api/assignments.api';
import type { StudentCards, StudentCardSummary } from '@/app/components/student-card';

const keyOf = (courseId: number, studentId: number) => `${courseId}:${studentId}`;

async function loadSummary(courseId: number, studentId: number): Promise<StudentCardSummary | 'failed'> {
  const res = await getStudentCourseProgress(courseId, studentId).catch(() => null);
  if (!res?.success) return 'failed';
  const { items } = res.data;
  return {
    // Counted as on the student's grade overview, where an assignment with no steps isn't complete
    completedAssignments: items.filter((item) => item.isComplete && item.totalSteps > 0).length,
    totalAssignments: items.length,
    pointsEarned: items.reduce((sum, item) => sum + item.pointsEarned, 0),
    totalPoints: items.reduce((sum, item) => sum + item.totalPoints, 0),
  };
}

/**
 * Progress for student cards, one request per card opened. Opening a card again refreshes it
 * behind what it last showed, since grading changes it.
 */
export function useStudentCards(role: 'teacher' | 'ta'): StudentCards {
  const [summaries, setSummaries] = useState<Record<string, StudentCardSummary | 'failed'>>({});

  return {
    summaryFor: (courseId, studentId) => summaries[keyOf(courseId, studentId)],
    onOpen: (courseId, studentId) => {
      void loadSummary(courseId, studentId).then((summary) =>
        setSummaries((prev) => ({ ...prev, [keyOf(courseId, studentId)]: summary }))
      );
    },
    gradesHref: (courseId, studentId) => `/${role}/courses/${courseId}/students/${studentId}/grades`,
  };
}
