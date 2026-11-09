'use client';

import { notifySubmissionGraded } from '@/lib/submissionEvents';

import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  getSubmissions,
  getSubmissionById,
  updateSubmission,
  regradeSubmission,
  type SubmissionResponseDto,
  type GradingStatusResponseDto,
} from '@/lib/api/submissions.api';
import { getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import { getAssignmentById, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getCourseById, getCourseMembers, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  buildStudentMap,
  createGradeDrafts,
  groupAssignmentSubmissions,
  extractId,
  type GradeDraft,
  type GraderFilterTab,
  type NeedsGradingSortOption,
  type StudentInfo,
} from '@/app/components/assignment-grader/types';
import { isAutogradeActive } from '@/app/components/grading-status/types';
import { useGradingStatusPolling } from './useGradingStatusPolling';

const SAVE_ERROR_MESSAGE = "Couldn't save this grade. Try again.";

export function useAssignmentGrader(courseId: number, assignmentId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [steps, setSteps] = useState<StepResponseDto[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionResponseDto[]>([]);
  const [studentMap, setStudentMap] = useState<Map<number, StudentInfo>>(new Map());
  const [loading, setLoading] = useState(true);

  // Tabs & Sorting state
  const [filterTab, setFilterTab] = useState<GraderFilterTab>('needs-grading');
  const [sortBy, setSortBy] = useState<NeedsGradingSortOption>('recent');

  // Inline grading drafts: submissionId -> { grade, feedback }
  const [gradeDrafts, setGradeDrafts] = useState<Record<number, GradeDraft>>({});
  const [savingSubIds, setSavingSubIds] = useState<Set<number>>(new Set());
  const [saveSuccessIds, setSaveSuccessIds] = useState<Set<number>>(new Set());
  const [saveErrors, setSaveErrors] = useState<Record<number, string>>({});
  const [regradingSubIds, setRegradingSubIds] = useState<Set<number>>(new Set());
  const [regradeErrors, setRegradeErrors] = useState<Record<number, string>>({});

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const [courseRes, assignRes, stepsRes, membersRes, subsRes] =
        await Promise.all([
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

      const loadedStudentMap = buildStudentMap(
        membersRes.success && membersRes.data ? membersRes.data : []
      );
      setStudentMap(loadedStudentMap);

      const stepIds = new Set(loadedSteps.map((st) => st.id));

      if (subsRes.success && subsRes.data) {
        const assignmentSubs = subsRes.data.filter(
          (s) => s.solution && stepIds.has(extractId(s.solution.step))
        );
        setSubmissions(assignmentSubs);
        setGradeDrafts(createGradeDrafts(assignmentSubs));
      } else {
        setSubmissions([]);
      }
    } catch {
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  }, [courseId, assignmentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Grouped submission items for assignment
  const submissionItems = useMemo(
    () => groupAssignmentSubmissions(submissions, steps, studentMap),
    [submissions, steps, studentMap]
  );

  // Autograding status polling
  const activeAutogradeIds = useMemo(
    () =>
      submissions
        .filter((s) => isAutogradeActive(s.status))
        .map((s) => s.id),
    [submissions]
  );

  const handleAutogradeSettled = useCallback(
    async (settled: GradingStatusResponseDto[]) => {
      const settledIds = new Set(settled.map((s) => s.submissionId));
      const results = await Promise.all(
        Array.from(settledIds).map((id) => getSubmissionById(id))
      );
      const updatedMap = new Map<number, SubmissionResponseDto>();
      results.forEach((r) => {
        if (r.success && r.data) {
          updatedMap.set(r.data.id, r.data);
        }
      });
      if (updatedMap.size > 0) {
        setSubmissions((prev) =>
          prev.map((s) => updatedMap.get(s.id) ?? s)
        );
        setGradeDrafts((prev) => {
          const next = { ...prev };
          updatedMap.forEach((updated, id) => {
            if (!next[id] || !next[id].grade) {
              next[id] = {
                grade: updated.grade !== null && updated.grade !== undefined ? String(updated.grade) : '',
                feedback: updated.feedbackHtml || '',
              };
            }
          });
          return next;
        });
      }
    },
    []
  );

  const { timelines: gradingTimelines, clockOffsetMs: gradingClockOffsetMs } =
    useGradingStatusPolling(activeAutogradeIds, handleAutogradeSettled);

  // Mutations
  const handleDraftChange = useCallback(
    (subId: number, field: 'grade' | 'feedback', value: string) => {
      setGradeDrafts((prev) => ({
        ...prev,
        [subId]: {
          grade: field === 'grade' ? value : prev[subId]?.grade || '',
          feedback: field === 'feedback' ? value : prev[subId]?.feedback || '',
        },
      }));
    },
    []
  );

  const handleSaveGrade = useCallback(
    async (subId: number) => {
      const draft = gradeDrafts[subId];
      if (!draft) return;

      const sub = submissions.find((s) => s.id === subId);
      const defaultGrade =
        sub && sub.grade !== null && sub.grade !== undefined ? sub.grade : 0;
      const parsedGrade =
        draft.grade.trim() === '' ? defaultGrade : Number(draft.grade);
      if (isNaN(parsedGrade)) return;

      if (draft.grade.trim() === '') {
        setGradeDrafts((prev) => ({
          ...prev,
          [subId]: { ...draft, grade: String(parsedGrade) },
        }));
      }

      try {
        setSavingSubIds((prev) => new Set(prev).add(subId));

        setSaveErrors((prev) => {
          const next = { ...prev };
          delete next[subId];
          return next;
        });

        const res = await updateSubmission(subId, {
          grade: parsedGrade,
          feedback_html: draft.feedback,
        });

        if (res.success && res.data) {
          notifySubmissionGraded(subId);
          const updatedSub = res.data;
          setSubmissions((prev) =>
            prev.map((s) => {
              if (s.id !== subId) return s;
              return {
                ...s,
                ...updatedSub,
                grade: parsedGrade,
                feedbackHtml: draft.feedback,
                solution: s.solution
                  ? {
                      ...s.solution,
                      ...(updatedSub.solution ?? {}),
                      step:
                        extractId(updatedSub.solution?.step) ||
                        extractId(s.solution.step),
                      user:
                        extractId(updatedSub.solution?.user) ||
                        extractId(s.solution.user),
                    }
                  : updatedSub.solution,
              };
            })
          );
          setSaveSuccessIds((prev) => new Set(prev).add(subId));
          setTimeout(() => {
            setSaveSuccessIds((prev) => {
              const next = new Set(prev);
              next.delete(subId);
              return next;
            });
          }, 3000);
        } else {
          setSaveErrors((prev) => ({
            ...prev,
            [subId]: res.error?.message || SAVE_ERROR_MESSAGE,
          }));
        }
      } catch (err: unknown) {
        setSaveErrors((prev) => ({
          ...prev,
          [subId]: err instanceof Error ? err.message : SAVE_ERROR_MESSAGE,
        }));
      } finally {
        setSavingSubIds((prev) => {
          const next = new Set(prev);
          next.delete(subId);
          return next;
        });
      }
    },
    [gradeDrafts, submissions]
  );

  const handleRegrade = useCallback(
    async (subId: number) => {
      try {
        setRegradingSubIds((prev) => new Set(prev).add(subId));
        setRegradeErrors((prev) => {
          const next = { ...prev };
          delete next[subId];
          return next;
        });

        const res = await regradeSubmission(subId);
        if (res.success && res.data) {
          const updated = res.data;
          setSubmissions((prev) =>
            prev.map((s) => (s.id === subId ? updated : s))
          );
        } else {
          setRegradeErrors((prev) => ({
            ...prev,
            [subId]: res.error?.message || 'Failed to regrade submission',
          }));
        }
      } catch (err: unknown) {
        setRegradeErrors((prev) => ({
          ...prev,
          [subId]: err instanceof Error ? err.message : 'Failed to regrade submission',
        }));
      } finally {
        setRegradingSubIds((prev) => {
          const next = new Set(prev);
          next.delete(subId);
          return next;
        });
      }
    },
    []
  );

  return {
    course,
    assignment,
    steps,
    loading,
    submissionItems,
    studentMap,
    gradeDrafts,
    savingSubIds,
    saveSuccessIds,
    saveErrors,
    gradingTimelines,
    gradingClockOffsetMs,
    regradingSubIds,
    regradeErrors,
    filterTab,
    setFilterTab,
    sortBy,
    setSortBy,
    handleDraftChange,
    handleSaveGrade,
    handleRegrade,
  };
}
