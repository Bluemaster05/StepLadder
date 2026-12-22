'use client';

import { useCallback, useEffect, useState } from 'react';
import { getCourseById, getCourseMembers, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  getAssignments,
  getStudentAssignmentSteps,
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

interface LoadedStudentGrades {
  /** Null when it couldn't be read, which leaves what is on screen as it was */
  course: CourseResponseDto | null;
  student: { name: string; email: string } | null;
  assignments: StudentAssignmentGradeItem[];
}

async function loadStudentGrades(courseId: number, studentId: number): Promise<LoadedStudentGrades> {
  const [courseRes, membersRes, assignmentsRes] = await Promise.all([
    getCourseById(courseId),
    getCourseMembers(courseId),
    getAssignments(courseId),
  ]);
  const course = courseRes.success && courseRes.data ? courseRes.data : null;

  let resolvedUserId = studentId;
  let student: LoadedStudentGrades['student'] = null;
  if (membersRes.success && membersRes.data) {
    const member = membersRes.data.find((m) => m.user?.id === studentId || m.id === studentId);
    resolvedUserId = member?.user?.id ?? studentId;
    student = member
      ? { name: formatUserName(member.user, 'Student'), email: member.user?.email || '' }
      : { name: `Student #${studentId}`, email: '' };
  }

  if (!assignmentsRes.success || !assignmentsRes.data) return { course, student, assignments: [] };

  // Fetch student steps & progress for each assignment in parallel
  const assignmentItems: StudentAssignmentGradeItem[] = await Promise.all(
    assignmentsRes.data.map(async (assign) => {
      try {
        const stepsRes = await getStudentAssignmentSteps(assign.id, resolvedUserId);
        if (stepsRes.success && stepsRes.data) {
          const data = stepsRes.data;
          const mappedSteps = (data.steps || []).map(mapStepDetail);
          return {
            id: assign.id,
            title: assign.title,
            pointsEarned: data.pointsEarned ?? 0,
            totalPoints: data.totalPoints ?? mappedSteps.reduce((s, st) => s + st.points, 0),
            completedSteps: data.completedSteps ?? 0,
            totalSteps: data.totalSteps ?? mappedSteps.length,
            progressPercent: data.progressPercent ?? 0,
            isComplete: data.isComplete ?? false,
            steps: mappedSteps,
          };
        }
      } catch {
        // Ignore failure for individual assignment
      }

      return {
        id: assign.id,
        title: assign.title,
        pointsEarned: 0,
        totalPoints: 0,
        completedSteps: 0,
        totalSteps: 0,
        progressPercent: 0,
        isComplete: false,
        steps: [],
      };
    })
  );

  return { course, student, assignments: assignmentItems };
}

export function useStudentGrades(courseId: number, studentId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [studentName, setStudentName] = useState<string>('');
  const [studentEmail, setStudentEmail] = useState<string>('');
  const [assignments, setAssignments] = useState<StudentAssignmentGradeItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [expandedAssignmentIds, setExpandedAssignmentIds] = useState<Set<number>>(new Set());
  const [expandedStepIds, setExpandedStepIds] = useState<Set<string>>(new Set());

  const applyLoaded = useCallback((loaded: LoadedStudentGrades) => {
    if (loaded.course) setCourse(loaded.course);
    if (loaded.student) {
      setStudentName(loaded.student.name);
      setStudentEmail(loaded.student.email);
    }
    setAssignments(loaded.assignments);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      applyLoaded(await loadStudentGrades(courseId, studentId));
    } catch {
      setAssignments([]);
    } finally {
      setLoading(false);
    }
  }, [courseId, studentId, applyLoaded]);

  useEffect(() => {
    let cancelled = false;
    loadStudentGrades(courseId, studentId)
      .then((loaded) => {
        if (!cancelled) applyLoaded(loaded);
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
  }, [courseId, studentId, applyLoaded]);

  const handleToggleAssignment = useCallback((assignmentId: number) => {
    setExpandedAssignmentIds((prev) => {
      const next = new Set(prev);
      if (next.has(assignmentId)) {
        next.delete(assignmentId);
      } else {
        next.add(assignmentId);
      }
      return next;
    });
  }, []);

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
    studentName,
    studentEmail,
    assignments,
    loading,
    expandedAssignmentIds,
    expandedStepIds,
    onToggleAssignment: handleToggleAssignment,
    onToggleStep: handleToggleStep,
    reload,
  };
}
