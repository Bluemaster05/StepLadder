'use client';

import { useEffect, useMemo, useState } from 'react';
import { getAssignmentStudentBreakdown } from '@/lib/api/assignments.api';
import type { GraderQueueCountsDto } from '@/lib/api/grader-queue.api';
import { listGradingRunGroups } from '@/lib/api/grading-runs.api';
import {
  EMPTY_ASSIGNMENT_OVERVIEW,
  toStepRunSummaries,
  type AssignmentOverview,
} from '@/app/components/assignment/types';

/**
 * Class progress, per-step submission counts and how grading stands, for the staff views.
 * The counts come from `useAssignmentGradingCounts`, so the page fetches them once.
 */
export function useAssignmentOverview(
  assignmentId: number,
  counts: GraderQueueCountsDto | null
): AssignmentOverview {
  const [base, setBase] = useState<AssignmentOverview>(EMPTY_ASSIGNMENT_OVERVIEW);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const [breakdownRes, groupsRes] = await Promise.all([
        getAssignmentStudentBreakdown(assignmentId).catch(() => null),
        listGradingRunGroups({ by: 'step', assignmentId, limit: 100 }).catch(() => null),
      ]);
      if (cancelled) return;

      const students =
        breakdownRes?.success
          ? breakdownRes.data.filter((row) => (row.student.role ?? 'STUDENT') === 'STUDENT')
          : null;
      const completed = students?.filter((row) => row.isComplete).length ?? 0;
      const notStarted =
        students?.filter(
          (row) => !row.isComplete && row.completedSteps === 0 && !row.pointsEarned
        ).length ?? 0;

      setBase({
        studentCount: students ? students.length : null,
        completed,
        inProgress: students ? students.length - completed - notStarted : 0,
        notStarted,
        submittedByStep: null,
        runs: groupsRes?.success ? toStepRunSummaries(groupsRes.data) : [],
      });
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  return useMemo(
    () => ({
      ...base,
      submittedByStep:
        counts && Object.fromEntries(counts.steps.map((step) => [step.stepId, step.studentsSubmitted])),
    }),
    [base, counts]
  );
}
