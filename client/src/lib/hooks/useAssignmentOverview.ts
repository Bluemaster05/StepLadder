'use client';

import { useEffect, useMemo, useState } from 'react';
import { getAssignmentStudentBreakdown } from '@/lib/api/assignments.api';
import type { SubmissionResponseDto } from '@/lib/api/submissions.api';
import { listGradingRuns } from '@/lib/api/grading-runs.api';
import {
  EMPTY_ASSIGNMENT_OVERVIEW,
  toStepRunSummaries,
  type AssignmentOverview,
} from '@/app/components/assignment/types';

const GRADING_RUN_LIMIT = 100;

/**
 * Class progress, per-step submission counts and recent grading runs for the staff views.
 * The submissions come from `useAssignmentSubmissions`, so the page fetches them once.
 */
export function useAssignmentOverview(
  assignmentId: number,
  submissions: SubmissionResponseDto[] | null,
  authorIds: Set<number> | null
): AssignmentOverview {
  const [base, setBase] = useState<AssignmentOverview>(EMPTY_ASSIGNMENT_OVERVIEW);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const [breakdownRes, runsRes] = await Promise.all([
        getAssignmentStudentBreakdown(assignmentId).catch(() => null),
        listGradingRuns({ assignmentId, limit: GRADING_RUN_LIMIT }).catch(() => null),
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
        runs: runsRes?.success ? toStepRunSummaries(runsRes.data.items) : [],
      });
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  const submittedByStep = useMemo(() => {
    if (!submissions) return null;
    const studentsByStep = new Map<number, Set<number>>();
    for (const submission of submissions) {
      const stepId = submission.solution?.step;
      const userId = submission.solution?.user;
      if (stepId === undefined || userId === undefined) continue;
      // Students removed from the course aren't counted
      if (authorIds && !authorIds.has(userId)) continue;
      studentsByStep.set(stepId, (studentsByStep.get(stepId) ?? new Set()).add(userId));
    }
    return Object.fromEntries([...studentsByStep].map(([stepId, users]) => [stepId, users.size]));
  }, [submissions, authorIds]);

  return useMemo(() => ({ ...base, submittedByStep }), [base, submittedByStep]);
}
