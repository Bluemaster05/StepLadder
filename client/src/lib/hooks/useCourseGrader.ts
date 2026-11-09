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
import { getAssignments, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getCourseById, getCourseMembers, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  buildStudentMap,
  createGradeDrafts,
  extractId,
  type GradeDraft,
  type StudentInfo,
  type StepSubmissionItem,
} from '@/app/components/assignment-grader/types';
import { isAutogradeActive } from '@/app/components/grading-status/types';
import type { CourseGraderFilterTab, CourseGraderSortOption } from '@/app/components/course-grader/types';
import { useGradingStatusPolling } from './useGradingStatusPolling';

const SAVE_ERROR_MESSAGE = "Couldn't save this grade. Try again.";

export function useCourseGrader(courseId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignments, setAssignments] = useState<AssignmentResponseDto[]>([]);
  const [steps, setSteps] = useState<StepResponseDto[]>([]);
  const [stepToAssignmentMap, setStepToAssignmentMap] = useState<Map<number, AssignmentResponseDto>>(
    new Map()
  );
  const [submissions, setSubmissions] = useState<SubmissionResponseDto[]>([]);
  const [studentMap, setStudentMap] = useState<Map<number, StudentInfo>>(new Map());
  const [loading, setLoading] = useState(true);

  // Tabs & Sorting state
  const [filterTab, setFilterTab] = useState<CourseGraderFilterTab>('needs-grading');
  const [sortBy, setSortBy] = useState<CourseGraderSortOption>('recent');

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

      const [courseRes, membersRes, assignRes, subsRes] = await Promise.all([
        getCourseById(courseId),
        getCourseMembers(courseId),
        getAssignments(courseId),
        getSubmissions(),
      ]);

      if (courseRes.success && courseRes.data) {
        setCourse(courseRes.data);
      }

      const loadedAssignments = assignRes.success && assignRes.data ? assignRes.data : [];
      setAssignments(loadedAssignments);

      const loadedStudentMap = buildStudentMap(
        membersRes.success && membersRes.data ? membersRes.data : []
      );
      setStudentMap(loadedStudentMap);

      // Fetch steps for all assignments in parallel
      const stepResults = await Promise.all(
        loadedAssignments.map((a) => getSteps(a.id))
      );

      const allSteps: StepResponseDto[] = [];
      const stepToAssign = new Map<number, AssignmentResponseDto>();

      stepResults.forEach((res, idx) => {
        const assign = loadedAssignments[idx];
        if (res.success && res.data) {
          res.data.forEach((st) => {
            allSteps.push(st);
            stepToAssign.set(st.id, assign);
          });
        }
      });

      setSteps(allSteps);
      setStepToAssignmentMap(stepToAssign);

      if (subsRes.success && subsRes.data) {
        // Filter submissions to steps that belong to this course's assignments
        const courseSubs = subsRes.data.filter(
          (s) => s.solution && stepToAssign.has(extractId(s.solution.step))
        );
        setSubmissions(courseSubs);
        setGradeDrafts(createGradeDrafts(courseSubs));
      } else {
        setSubmissions([]);
      }
    } catch {
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Group submissions by step and student, attaching assignment metadata
  const submissionItems = useMemo<StepSubmissionItem[]>(() => {
    const stepMap = new Map<number, StepResponseDto>();
    steps.forEach((st) => stepMap.set(st.id, st));

    // Group by `${stepId}_${userId}`
    const groupMap = new Map<string, SubmissionResponseDto[]>();

    submissions.forEach((sub) => {
      const sId = extractId(sub.solution?.step);
      const uId = extractId(sub.solution?.user);
      if (!sId || !uId || !stepMap.has(sId)) return;

      const key = `${sId}_${uId}`;
      const existing = groupMap.get(key) || [];
      existing.push(sub);
      groupMap.set(key, existing);
    });

    const items: StepSubmissionItem[] = [];

    groupMap.forEach((subs, key) => {
      // Sort newest first
      subs.sort((a, b) => {
        const timeA = new Date(a.createdAt).getTime();
        const timeB = new Date(b.createdAt).getTime();
        return timeB - timeA || b.id - a.id;
      });

      const [sIdStr, uIdStr] = key.split('_');
      const sId = Number(sIdStr);
      const uId = Number(uIdStr);
      const step = stepMap.get(sId)!;
      const assign = stepToAssignmentMap.get(sId);
      const studentInfo = studentMap.get(uId) || {
        name: `Student #${uId}`,
        email: 'Email unavailable',
      };

      items.push({
        id: key,
        stepId: sId,
        step,
        assignmentId: assign?.id,
        assignmentTitle: assign?.title,
        studentUserId: uId,
        studentName: studentInfo.name,
        studentEmail: studentInfo.email,
        latestSubmission: subs[0],
        allSubmissions: subs,
      });
    });

    return items;
  }, [submissions, steps, studentMap, stepToAssignmentMap]);

  // Autograding polling
  const activeAutogradeIds = useMemo(() => {
    return submissions
      .filter((s) => isAutogradeActive(s.status))
      .map((s) => s.id);
  }, [submissions]);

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
                grade:
                  updated.grade !== null && updated.grade !== undefined
                    ? String(updated.grade)
                    : '',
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
        setSaveSuccessIds((prev) => {
          const next = new Set(prev);
          next.delete(subId);
          return next;
        });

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
          setSubmissions((prev) =>
            prev.map((s) => (s.id === subId ? res.data! : s))
          );
        } else {
          setRegradeErrors((prev) => ({
            ...prev,
            [subId]: res.error?.message || 'Failed to trigger regrade.',
          }));
        }
      } catch (err: unknown) {
        setRegradeErrors((prev) => ({
          ...prev,
          [subId]: err instanceof Error ? err.message : 'Failed to trigger regrade.',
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
    assignments,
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
