'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { getSubmissions, type SubmissionResponseDto } from '@/lib/api/submissions.api';
import { getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import { getAssignmentById, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getCourseById, getCourseMembers, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  buildStudentMap,
  groupAssignmentSubmissions,
  extractId,
  memberIdSet,
  type GraderFilterTab,
  type NeedsGradingSortOption,
  type StudentInfo,
} from '@/app/components/assignment-grader/types';
import { useSubmissionGrading } from './useSubmissionGrading';

export function useAssignmentGrader(courseId: number, assignmentId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepResponseDto[]>([]);
  const [studentMap, setStudentMap] = useState<Map<number, StudentInfo>>(new Map());
  const [authorIds, setAuthorIds] = useState<Set<number> | null>(null);
  const [loading, setLoading] = useState(true);

  // Tabs & Sorting state
  const [filterTab, setFilterTab] = useState<GraderFilterTab>('needs-grading');
  const [sortBy, setSortBy] = useState<NeedsGradingSortOption>('recent');

  const grading = useSubmissionGrading();
  const { loadSubmissions } = grading;

  // Returns the submissions to grade; the effect hands them to the shared grading state
  const loadData = useCallback(async (): Promise<SubmissionResponseDto[]> => {
    try {
      const [courseRes, assignRes, stepsRes, membersRes, subsRes] = await Promise.all([
        getCourseById(courseId),
        getAssignmentById(assignmentId),
        getSteps(assignmentId),
        getCourseMembers(courseId),
        getSubmissions(),
      ]);

      if (courseRes.success && courseRes.data) {
        setCourse(courseRes.data);
      }
      if (assignRes.success && assignRes.data) {
        setAssignment(assignRes.data);
      }
      const loadedSteps = stepsRes.success && stepsRes.data ? stepsRes.data : [];
      setSteps(loadedSteps);

      const members = membersRes.success && membersRes.data ? membersRes.data : null;
      setStudentMap(buildStudentMap(members ?? []));
      setAuthorIds(memberIdSet(members, courseRes.success ? courseRes.data?.teacher_id : null));

      const stepIds = new Set(loadedSteps.map((st) => st.id));
      return subsRes.success && subsRes.data
        ? subsRes.data.filter((s) => s.solution && stepIds.has(extractId(s.solution.step)))
        : [];
    } catch {
      return [];
    }
  }, [courseId, assignmentId]);

  useEffect(() => {
    let cancelled = false;
    // State is only set after the requests resolve, in the callback below
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().then((loaded) => {
      if (cancelled) return;
      loadSubmissions(loaded);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadData, loadSubmissions]);

  const submissionItems = useMemo(
    () => groupAssignmentSubmissions(grading.submissions, steps, studentMap, authorIds),
    [grading.submissions, steps, studentMap, authorIds]
  );

  return {
    course,
    assignment,
    steps,
    loading,
    submissionItems,
    studentMap,
    gradeDrafts: grading.gradeDrafts,
    savingSubIds: grading.savingSubIds,
    saveSuccessIds: grading.saveSuccessIds,
    saveErrors: grading.saveErrors,
    gradingTimelines: grading.gradingTimelines,
    gradingClockOffsetMs: grading.gradingClockOffsetMs,
    regradingSubIds: grading.regradingSubIds,
    regradeErrors: grading.regradeErrors,
    filterTab,
    setFilterTab,
    sortBy,
    setSortBy,
    handleDraftChange: grading.handleDraftChange,
    handleSaveGrade: grading.handleSaveGrade,
    handleRegrade: grading.handleRegrade,
  };
}
