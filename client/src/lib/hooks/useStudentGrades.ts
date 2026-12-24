'use client';

import { useCallback, useEffect, useState } from 'react';
import { getCourseById, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  getStudentAssignmentSteps,
  getStudentCourseProgress,
  type StudentCourseProgressDto,
  type StudentStepDetailDto,
} from '@/lib/api/assignments.api';
import {
  type StepProgressStatus,
  type StudentStepProgressItem,
} from '@/app/components/grade-overview';
import type { StudentAssignmentGradeItem } from '@/app/components/student-grades/types';
import { formatUserName } from '@/lib/userName';

function mapStepDetail(st: StudentStepDetailDto, index: number): StudentStepProgressItem {
  let status: StepProgressStatus = 'Not started';
  if (st.isComplete) {
    status = 'Completed';
  } else if (
    st.isCurrent ||
    (st.isUnlocked && (st.attempts > 0 || index === 0))
  ) {
    status = 'In progress';
  } else {
    status = 'Not started';
  }

  return {
    id: st.id,
    order: st.order,
    title: st.title || `Step ${st.order}`,
    points: st.points,
    score: st.score ?? (st.isComplete ? st.points : 0),
    status,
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

  const [expandedAssignmentIds, setExpandedAssignmentIds] = useState<Set<number>>(new Set());
  const [expandedStepIds, setExpandedStepIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getCourseById(courseId).catch(() => null),
      getStudentCourseProgress(courseId, studentId).catch(() => null),
    ]).then(([courseRes, progressRes]) => {
      if (cancelled) return;
      if (courseRes?.success) setCourse(courseRes.data);
      if (progressRes?.success) setProgress(progressRes.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [courseId, studentId]);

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

  const assignments: StudentAssignmentGradeItem[] = (progress?.items ?? []).map((item) => ({
    id: item.assignmentId,
    title: item.assignmentTitle,
    pointsEarned: item.pointsEarned,
    totalPoints: item.totalPoints,
    completedSteps: item.completedSteps,
    totalSteps: item.totalSteps,
    progressPercent: item.progressPercent,
    isComplete: item.isComplete && item.totalSteps > 0,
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
    expandedAssignmentIds,
    expandedStepIds,
    onToggleAssignment: handleToggleAssignment,
    onToggleStep: handleToggleStep,
  };
}
