'use client';

import { useEffect, useState } from 'react';
import { getAssignmentStudentBreakdown } from '@/lib/api/assignments.api';
import { getSubmissions } from '@/lib/api/submissions.api';
import { listGradingRuns } from '@/lib/api/grading-runs.api';
import {
  EMPTY_ASSIGNMENT_OVERVIEW,
  toStepRunSummaries,
  type AssignmentOverview,
} from '@/app/components/assignment/types';

const GRADING_RUN_LIMIT = 100;

/** Class progress, per-step submission counts and recent grading runs for the staff views. */
export function useAssignmentOverview(assignmentId: number): AssignmentOverview {
  const [overview, setOverview] = useState<AssignmentOverview>(EMPTY_ASSIGNMENT_OVERVIEW);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const [breakdownRes, submissionsRes, runsRes] = await Promise.all([
        getAssignmentStudentBreakdown(assignmentId).catch(() => null),
        getSubmissions().catch(() => null),
        listGradingRuns({ assignmentId, limit: GRADING_RUN_LIMIT }).catch(() => null),
      ]);
      if (cancelled) return;

      const students =
        breakdownRes?.success
          ? breakdownRes.data.filter((row) => (row.student.role ?? 'STUDENT') === 'STUDENT')
          : null;

      const studentsByStep = new Map<number, Set<number>>();
      if (submissionsRes?.success) {
        for (const submission of submissionsRes.data) {
          const stepId = submission.solution?.step;
          const userId = submission.solution?.user;
          if (stepId === undefined || userId === undefined) continue;
          studentsByStep.set(stepId, (studentsByStep.get(stepId) ?? new Set()).add(userId));
        }
      }

      const completed = students?.filter((row) => row.isComplete).length ?? 0;
      const notStarted =
        students?.filter(
          (row) => !row.isComplete && row.completedSteps === 0 && !row.pointsEarned
        ).length ?? 0;

      setOverview({
        studentCount: students ? students.length : null,
        completed,
        inProgress: students ? students.length - completed - notStarted : 0,
        notStarted,
        submittedByStep: submissionsRes?.success
          ? Object.fromEntries([...studentsByStep].map(([stepId, users]) => [stepId, users.size]))
          : null,
        runs: runsRes?.success ? toStepRunSummaries(runsRes.data.items) : [],
      });
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  return overview;
}
