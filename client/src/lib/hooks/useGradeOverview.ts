'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getCourseById, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  getAssignmentById,
  getAssignmentStudentBreakdown,
  getStudentAssignmentSteps,
  type AssignmentResponseDto,
} from '@/lib/api/assignments.api';
import { overrideAssignmentGrade, overrideStepGrade } from '@/lib/api/grade-overrides.api';
import {
  overrideAssignmentDueDate,
  overrideStepAttempts,
} from '@/lib/api/student-overrides.api';
import { getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import {
  stepProgressStatus,
  type StudentOverviewItem,
  type StudentStepProgressItem,
} from '@/app/components/grade-overview/types';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { formatUserName } from '@/lib/userName';
import { loadErrorMessage, required } from '@/lib/api/required';

interface LoadedGradeOverview {
  /** Null when it couldn't be read, which leaves what is on screen as it was */
  course: CourseResponseDto | null;
  assignment: AssignmentResponseDto | null;
  steps: StepResponseDto[];
  students: StudentOverviewItem[];
}

async function loadGradeOverview(courseId: number, assignmentId: number): Promise<LoadedGradeOverview> {
  const [courseRes, assignRes, stepsRes, breakdownRes] = await Promise.all([
    getCourseById(courseId),
    getAssignmentById(assignmentId),
    getSteps(assignmentId),
    getAssignmentStudentBreakdown(assignmentId),
  ]);

  const steps = required(stepsRes);
  const totalPoints = steps.reduce((sum, s) => sum + (s.points ?? 0), 0);
  const breakdown = required(breakdownRes);

  return {
    course: courseRes.success && courseRes.data ? courseRes.data : null,
    assignment: assignRes.success && assignRes.data ? assignRes.data : null,
    steps,
    students: breakdown.map((b) => ({
      id: b.student.id,
      name: formatUserName(b.student, 'Student'),
      email: b.student.email,
      completedSteps: b.completedSteps,
      totalSteps: b.totalSteps,
      progressPercent: b.progressPercent,
      isComplete: b.isComplete,
      isStarted: b.isStarted,
      pointsEarned: b.pointsEarned ?? 0,
      gradeOverride: b.gradeOverride ?? null,
      dueDateOverride: b.dueDateOverride ?? null,
      totalPoints: b.totalPoints ?? totalPoints,
    })),
  };
}

export function useGradeOverview(courseId: number, assignmentId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepResponseDto[]>([]);
  const [students, setStudents] = useState<StudentOverviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Changing it loads everything again
  const [reloadKey, setReloadKey] = useState(0);

  // Expanded student and step tracking
  const [expandedStudentIds, setExpandedStudentIds] = useState<Set<number>>(new Set());
  const [expandedStepIds, setExpandedStepIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');

  // Total possible points for assignment
  const totalPossiblePoints = useMemo(() => {
    return steps.reduce((sum, s) => sum + (s.points ?? 0), 0);
  }, [steps]);

  const applyLoaded = useCallback((loaded: LoadedGradeOverview) => {
    if (loaded.course) setCourse(loaded.course);
    if (loaded.assignment) setAssignment(loaded.assignment);
    setSteps(loaded.steps);
    setStudents(loaded.students);
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadGradeOverview(courseId, assignmentId)
      .then((loaded) => {
        if (!cancelled) applyLoaded(loaded);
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
  }, [courseId, assignmentId, applyLoaded, reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  };

  // Lazy-load steps for a student when their row is expanded
  const loadStudentSteps = useCallback(
    async (studentId: number, isRefresh = false) => {
      // A refresh keeps the steps on screen until the new ones are in
      if (!isRefresh) {
        setStudents((prev) =>
          prev.map((s) => (s.id === studentId ? { ...s, isLoadingSteps: true, stepsFailed: false } : s))
        );
      }

      try {
        const res = await getStudentAssignmentSteps(assignmentId, studentId);
        if (res.success && res.data) {
          const loadedSteps: StudentStepProgressItem[] = res.data.steps.map(
            (st) => {
              return {
                id: st.id,
                order: st.order,
                title: st.title || `Step ${st.order}`,
                points: st.points,
                score:
                  st.score ??
                  (st.isComplete &&
                  (st.submissionType?.type?.toLowerCase() === 'none' ||
                    st.gradingType?.type === 'NONE')
                    ? st.points
                    : 0),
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
          );

          setStudents((prev) =>
            prev.map((s) =>
              s.id === studentId
                ? {
                    ...s,
                    steps: loadedSteps,
                    completedSteps: res.data.completedSteps,
                    progressPercent: res.data.progressPercent,
                    isComplete: res.data.isComplete,
                    pointsEarned: res.data.pointsEarned ?? s.pointsEarned,
                    gradeOverride: res.data.gradeOverride ?? null,
                    dueDateOverride: res.data.dueDateOverride ?? null,
                    totalPoints: res.data.totalPoints ?? s.totalPoints,
                    isLoadingSteps: false,
                  }
                : s
            )
          );
        } else if (!isRefresh) {
          setStudents((prev) =>
            prev.map((s) =>
              s.id === studentId ? { ...s, isLoadingSteps: false, stepsFailed: true } : s
            )
          );
        }
      } catch {
        if (isRefresh) return;
        setStudents((prev) =>
          prev.map((s) =>
            s.id === studentId ? { ...s, isLoadingSteps: false, stepsFailed: true } : s
          )
        );
      }
    },
    [assignmentId]
  );

  // Both resolve to what went wrong, or null
  const handleOverrideStepGrade = useCallback(
    async (studentId: number, stepId: number, grade: number | null) => {
      const res = await overrideStepGrade(stepId, studentId, grade).catch(() => null);
      if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
      await loadStudentSteps(studentId, true);
      return null;
    },
    [loadStudentSteps]
  );

  const handleOverrideAssignmentGrade = useCallback(
    async (studentId: number, grade: number | null) => {
      const res = await overrideAssignmentGrade(assignmentId, studentId, grade).catch(() => null);
      if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
      await loadStudentSteps(studentId, true);
      return null;
    },
    [assignmentId, loadStudentSteps]
  );

  const handleOverrideStepAttempts = useCallback(
    async (studentId: number, stepId: number, extraAttempts: number | null) => {
      const res = await overrideStepAttempts(stepId, studentId, extraAttempts).catch(() => null);
      if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
      await loadStudentSteps(studentId, true);
      return null;
    },
    [loadStudentSteps]
  );

  const handleOverrideAssignmentDueDate = useCallback(
    async (studentId: number, dueDate: string | null) => {
      const res = await overrideAssignmentDueDate(assignmentId, studentId, dueDate).catch(() => null);
      if (!res?.success) return res?.error.message ?? SERVER_UNREACHABLE_MESSAGE;
      await loadStudentSteps(studentId, true);
      return null;
    },
    [assignmentId, loadStudentSteps]
  );

  // Toggle student expanded
  const handleToggleStudent = useCallback(
    (studentId: number) => {
      setExpandedStudentIds((prev) => {
        const next = new Set(prev);
        if (next.has(studentId)) {
          next.delete(studentId);
        } else {
          next.add(studentId);
          // If steps haven't been loaded yet, load them
          const target = students.find((s) => s.id === studentId);
          if (target && !target.steps && !target.isLoadingSteps) {
            loadStudentSteps(studentId);
          }
        }
        return next;
      });
    },
    [students, loadStudentSteps]
  );

  // Toggle step expanded inside student
  const handleToggleStep = useCallback(
    (studentId: number, stepId: number) => {
      const key = `${studentId}_${stepId}`;
      setExpandedStepIds((prev) => {
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        return next;
      });
    },
    []
  );

  return {
    course,
    assignment,
    steps,
    students,
    loading,
    loadError,
    onRetry: handleRetry,
    totalPossiblePoints,
    expandedStudentIds,
    expandedStepIds,
    searchQuery,
    setSearchQuery,
    onToggleStudent: handleToggleStudent,
    onToggleStep: handleToggleStep,
    onOverrideStepGrade: handleOverrideStepGrade,
    onOverrideAssignmentGrade: handleOverrideAssignmentGrade,
    onOverrideStepAttempts: handleOverrideStepAttempts,
    onOverrideAssignmentDueDate: handleOverrideAssignmentDueDate,
  };
}

export const useProgressOverview = useGradeOverview;
