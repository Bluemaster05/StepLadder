'use client';

import { useCallback, useEffect, useState } from 'react';
import { getCourseById, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  getStudentAssignmentSteps,
  getStudentCourseProgress,
  type StudentCourseProgressDto,
  type StudentStepDetailDto,
} from '@/lib/api/assignments.api';
import { overrideAssignmentGrade, overrideStepGrade } from '@/lib/api/grade-overrides.api';
import {
  overrideAssignmentDueDate,
  overrideStepAttempts,
} from '@/lib/api/student-overrides.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import {
  stepProgressStatus,
  type StudentStepProgressItem,
} from '@/app/components/grade-overview';
import type { StudentAssignmentGradeItem } from '@/app/components/student-grades/types';
import { formatUserName } from '@/lib/userName';
import { loadErrorMessage, required } from '@/lib/api/required';

function mapStepDetail(st: StudentStepDetailDto): StudentStepProgressItem {
  return {
    id: st.id,
    order: st.order,
    title: st.title || `Step ${st.order}`,
    points: st.points,
    score: st.score ?? (st.isComplete ? st.points : 0),
    gradeOverride: st.gradeOverride ?? null,
    attemptOverride: st.attemptOverride ?? null,
    status: stepProgressStatus(st),
    isComplete: st.isComplete,
    isUnlocked: st.isUnlocked,
    isCurrent: st.isCurrent,
    attemptsCount: st.attempts,
    maxAttempts: st.max_attempts,
    gradingType: st.gradingType?.type,
    submissionType: st.submissionType?.type,
    completionCriterion: st.completionCriterion,
    submissions: (st.submissions || []).map((sub) => ({
      id: sub.id,
      content: sub.content ?? null,
      grade: sub.grade ?? null,
      feedbackHtml: sub.feedback_html ?? null,
      status: sub.status,
      gradingError: sub.gradingError ?? null,
      gradedBy: sub.gradedBy ?? null,
      createdAt: String(sub.createdAt),
      updatedAt: String(sub.updatedAt),
    })),
  };
}

/** One student's grades in a course. An assignment's steps and attempts load when it is opened. */
export function useStudentGrades(courseId: number, studentId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [progress, setProgress] = useState<StudentCourseProgressDto | null>(null);
  // Steps of the assignments opened so far; null when loading them failed
  const [stepsByAssignment, setStepsByAssignment] = useState<Record<number, StudentStepProgressItem[] | null>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads the grades again
  const [reloadKey, setReloadKey] = useState(0);

  const [expandedAssignmentIds, setExpandedAssignmentIds] = useState<Set<number>>(new Set());
  const [expandedStepIds, setExpandedStepIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getCourseById(courseId).catch(() => null),
      getStudentCourseProgress(courseId, studentId),
    ])
      .then(([courseRes, progressRes]) => {
        if (cancelled) return;
        if (courseRes?.success) setCourse(courseRes.data);
        setProgress(required(progressRes));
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
  }, [courseId, studentId, reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  };

  const loadSteps = useCallback(
    async (assignmentId: number) => {
      const res = await getStudentAssignmentSteps(assignmentId, studentId).catch(() => null);
      setStepsByAssignment((prev) => ({
        ...prev,
        [assignmentId]: res?.success ? res.data.steps.map(mapStepDetail) : null,
      }));
    },
    [studentId]
  );

  // An override can change the points, the steps done and which are unlocked
  const refreshAssignment = useCallback(
    async (assignmentId: number) => {
      const [progressRes] = await Promise.all([
        getStudentCourseProgress(courseId, studentId).catch(() => null),
        loadSteps(assignmentId),
      ]);
      if (progressRes?.success) setProgress(progressRes.data);
    },
    [courseId, studentId, loadSteps]
  );

  // Both resolve to what went wrong, or null
  const handleOverrideStepGrade = useCallback(
    async (assignmentId: number, stepId: number, grade: number | null) => {
      const res = await overrideStepGrade(stepId, studentId, grade).catch(() => null);
      if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
      await refreshAssignment(assignmentId);
      return null;
    },
    [studentId, refreshAssignment]
  );

  const handleOverrideAssignmentGrade = useCallback(
    async (assignmentId: number, grade: number | null) => {
      const res = await overrideAssignmentGrade(assignmentId, studentId, grade).catch(() => null);
      if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
      await refreshAssignment(assignmentId);
      return null;
    },
    [studentId, refreshAssignment]
  );

  const handleOverrideStepAttempts = useCallback(
    async (assignmentId: number, stepId: number, extraAttempts: number | null) => {
      const res = await overrideStepAttempts(stepId, studentId, extraAttempts).catch(() => null);
      if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
      await refreshAssignment(assignmentId);
      return null;
    },
    [studentId, refreshAssignment]
  );

  const handleOverrideAssignmentDueDate = useCallback(
    async (assignmentId: number, dueDate: string | null) => {
      const res = await overrideAssignmentDueDate(assignmentId, studentId, dueDate).catch(() => null);
      if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
      await refreshAssignment(assignmentId);
      return null;
    },
    [studentId, refreshAssignment]
  );

  const assignments: StudentAssignmentGradeItem[] = (progress?.items ?? []).map((item) => ({
    id: item.assignmentId,
    title: item.assignmentTitle,
    pointsEarned: item.pointsEarned,
    gradeOverride: item.gradeOverride ?? null,
    dueDate: item.dueDate ?? null,
    dueDateOverride: item.dueDateOverride ?? null,
    totalPoints: item.totalPoints,
    completedSteps: item.completedSteps,
    totalSteps: item.totalSteps,
    progressPercent: item.progressPercent,
    isComplete: item.isComplete && item.totalSteps > 0,
    isStarted: item.isStarted,
    steps: stepsByAssignment[item.assignmentId] ?? [],
    isLoadingSteps: stepsByAssignment[item.assignmentId] === undefined,
    stepsFailed: stepsByAssignment[item.assignmentId] === null,
  }));

  const handleToggleAssignment = (assignmentId: number) => {
    // Opening it again after a failure tries again
    if (!expandedAssignmentIds.has(assignmentId) && !stepsByAssignment[assignmentId]) {
      void loadSteps(assignmentId);
    }
    setExpandedAssignmentIds((prev) => {
      const next = new Set(prev);
      if (next.has(assignmentId)) next.delete(assignmentId);
      else next.add(assignmentId);
      return next;
    });
  };

  const handleToggleStep = useCallback((assignmentId: number, stepId: number) => {
    const key = `${assignmentId}_${stepId}`;
    setExpandedStepIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  return {
    course,
    studentName: progress ? formatUserName(progress.student, 'Student') : loading ? '' : `Student #${studentId}`,
    studentEmail: progress?.student.email ?? '',
    assignments,
    loading,
    loadError,
    onRetry: handleRetry,
    expandedAssignmentIds,
    expandedStepIds,
    onToggleAssignment: handleToggleAssignment,
    onToggleStep: handleToggleStep,
    onOverrideStepGrade: handleOverrideStepGrade,
    onOverrideAssignmentGrade: handleOverrideAssignmentGrade,
    onOverrideStepAttempts: handleOverrideStepAttempts,
    onOverrideAssignmentDueDate: handleOverrideAssignmentDueDate,
  };
}
