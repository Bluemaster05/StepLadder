"use client";

import { notifySubmissionGraded } from "@/lib/submissionEvents";

import { useEffect, useState, useMemo, useCallback } from "react";
import {
  getSubmissions,
  getSubmissionById,
  updateSubmission,
  checkoffSubmission,
  regradeSubmission,
  SubmissionResponseDto,
} from "@/lib/api/submissions.api";
import { getStepById, StepResponseDto } from "@/lib/api/steps.api";
import { getAssignmentById, AssignmentResponseDto } from "@/lib/api/assignments.api";
import { getCourseById, getCourseMembers, CourseResponseDto } from "@/lib/api/courses.api";
import {
  buildStudentMap,
  createGradeDrafts,
  groupSubmissionsByStudent,
  extractId,
  type GradeDraft,
  type StudentInfo,
} from "@/app/components/grading/types";
import { isAutogradeActive } from "@/app/components/grading-status/types";
import { useGradingStatusPolling } from "./useGradingStatusPolling";

const SAVE_ERROR_MESSAGE = "Couldn't save this grade. Try again.";

/**
 * Container logic shared by the teacher and TA step grading pages.
 * Both roles load the same data and perform the same grading mutations.
 */
export function useStepGrading(courseId: number, assignmentId: number, stepId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [step, setStep] = useState<StepResponseDto | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionResponseDto[]>([]);
  const [studentMap, setStudentMap] = useState<Map<number, StudentInfo>>(new Map());

  const [loading, setLoading] = useState(true);

  // Inline grading drafts: submissionId -> { grade: string, feedback: string }
  const [gradeDrafts, setGradeDrafts] = useState<Record<number, GradeDraft>>({});
  const [savingSubIds, setSavingSubIds] = useState<Set<number>>(new Set());
  const [saveSuccessIds, setSaveSuccessIds] = useState<Set<number>>(new Set());
  const [saveErrors, setSaveErrors] = useState<Record<number, string>>({});
  const [regradingSubIds, setRegradingSubIds] = useState<Set<number>>(new Set());
  const [regradeErrors, setRegradeErrors] = useState<Record<number, string>>({});

  const loadStepGradingData = useCallback(async () => {
    try {

      const [courseRes, assignRes, stepRes, membersRes, subsRes] =
        await Promise.all([
          getCourseById(courseId),
          getAssignmentById(assignmentId),
          getStepById(stepId),
          getCourseMembers(courseId),
          getSubmissions(),
        ]);

      if (courseRes.success && courseRes.data) {
        setCourse(courseRes.data);
      }
      if (assignRes.success && assignRes.data) {
        setAssignment(assignRes.data);
      }
      if (stepRes.success && stepRes.data) {
        setStep(stepRes.data);
      }

      setStudentMap(
        buildStudentMap(membersRes.success && membersRes.data ? membersRes.data : [])
      );

      // Filter submissions for this specific step
      if (subsRes.success && subsRes.data) {
        const stepSubs = subsRes.data.filter(
          (s) => s.solution && extractId(s.solution.step) === stepId
        );
        setSubmissions(stepSubs);

        // Pre-populate drafts for these submissions
        setGradeDrafts(createGradeDrafts(stepSubs));
      } else {
        setSubmissions([]);
      }
    } catch {
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  }, [courseId, assignmentId, stepId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadStepGradingData();
  }, [loadStepGradingData]);

  const studentGroups = useMemo(
    () => groupSubmissionsByStudent(submissions, studentMap),
    [submissions, studentMap]
  );

  // Reload finished submissions so their grade and feedback show up.
  // Only their drafts are reset, so in-progress edits on other cards are kept.
  const refreshSubmissions = useCallback(async (subIds: number[]) => {
    const results = await Promise.all(subIds.map((id) => getSubmissionById(id)));
    const fresh = new Map<number, SubmissionResponseDto>();
    results.forEach((res) => {
      if (res.success && res.data) fresh.set(res.data.id, res.data);
    });
    if (fresh.size === 0) return;

    setSubmissions((prev) => prev.map((s) => fresh.get(s.id) ?? s));
    setGradeDrafts((prev) => ({ ...prev, ...createGradeDrafts([...fresh.values()]) }));
  }, []);

  const autogradingIds = useMemo(
    () => submissions.filter((s) => isAutogradeActive(s.status)).map((s) => s.id),
    [submissions]
  );
  const { timelines: gradingTimelines, clockOffsetMs: gradingClockOffsetMs } =
    useGradingStatusPolling(autogradingIds, (settled) => {
      refreshSubmissions(settled.map((s) => s.submissionId)).catch((err) =>
        console.error("Failed to refresh graded submissions:", err)
      );
    });

  // Handle grade/feedback input change
  const handleDraftChange = (
    subId: number,
    field: "grade" | "feedback",
    value: string
  ) => {
    setGradeDrafts((prev) => ({
      ...prev,
      [subId]: {
        ...(prev[subId] || { grade: "", feedback: "" }),
        [field]: value,
      },
    }));
  };

  // Save / submit grade action
  const handleSaveGrade = async (subId: number) => {
    const draft = gradeDrafts[subId];
    if (!draft) return;

    const defaultGrade =
      step?.completionCriterion === "MANUAL_CHECKOFF" ||
      step?.gradingType?.type === "CHECKOFF"
        ? (step?.points ?? 10)
        : (step?.points ?? 0);
    const parsedGrade =
      draft.grade.trim() === "" ? defaultGrade : Number(draft.grade);
    if (isNaN(parsedGrade)) return;

    if (draft.grade.trim() === "") {
      setGradeDrafts((prev) => ({
        ...prev,
        [subId]: { ...draft, grade: String(parsedGrade) },
      }));
    }

    setSavingSubIds((prev) => new Set([...prev, subId]));

    setSaveErrors((prev) => {
      const next = { ...prev };
      delete next[subId];
      return next;
    });

    try {
      const res = await updateSubmission(subId, {
        grade: parsedGrade,
        feedback_html: draft.feedback,
      });

      if (res.success && res.data) {
        notifySubmissionGraded(subId);
        const updatedSub = res.data;
        // Update local submissions list
        setSubmissions((prev) =>
          prev.map((s) =>
            s.id === subId
              ? {
                  ...s,
                  ...updatedSub,
                  grade: parsedGrade,
                  feedbackHtml: draft.feedback,
                  status: "GRADED",
                  gradingError: null,
                  gradedBy: updatedSub.gradedBy ?? s.gradedBy,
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
                }
              : s
          )
        );

        setSaveSuccessIds((prev) => new Set([...prev, subId]));
        setTimeout(() => {
          setSaveSuccessIds((prev) => {
            const next = new Set(prev);
            next.delete(subId);
            return next;
          });
        }, 2500);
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
  };

  // Checkoff step action
  const handleCheckoff = async (subId: number) => {
    setSavingSubIds((prev) => new Set([...prev, subId]));
    try {
      const res = await checkoffSubmission(subId, { approve: true });
      if (res.success && res.data) {
      notifySubmissionGraded(subId);
        setSubmissions((prev) =>
          prev.map((s) =>
            s.id === subId
              ? {
                  ...s,
                  grade: step?.points ?? 10,
                  status: "GRADED",
                  gradingError: null,
                  gradedBy: res.data.gradedBy ?? s.gradedBy,
                }
              : s
          )
        );
      }
    } catch {
      // Handle error
    } finally {
      setSavingSubIds((prev) => {
        const next = new Set(prev);
        next.delete(subId);
        return next;
      });
    }
  };

  // Re-run the autograder for a submission whose grading failed
  const handleRegrade = async (subId: number) => {
    setRegradingSubIds((prev) => new Set([...prev, subId]));
    setRegradeErrors((prev) => {
      const next = { ...prev };
      delete next[subId];
      return next;
    });
    try {
      const res = await regradeSubmission(subId);
      if (res.success && res.data) {
        const updated = res.data;
        setSubmissions((prev) => prev.map((s) => (s.id === subId ? updated : s)));
      } else {
        setRegradeErrors((prev) => ({
          ...prev,
          [subId]: res.error?.message ?? "Failed to re-run grading.",
        }));
      }
    } catch {
      setRegradeErrors((prev) => ({ ...prev, [subId]: "Failed to re-run grading." }));
    } finally {
      setRegradingSubIds((prev) => {
        const next = new Set(prev);
        next.delete(subId);
        return next;
      });
    }
  };

  return {
    course,
    assignment,
    step,
    loading,
    studentMap,
    studentGroups,
    gradeDrafts,
    savingSubIds,
    saveSuccessIds,
    saveErrors,
    gradingTimelines,
    gradingClockOffsetMs,
    regradingSubIds,
    regradeErrors,
    onDraftChange: handleDraftChange,
    onSaveGrade: handleSaveGrade,
    onCheckoff: handleCheckoff,
    onRegrade: handleRegrade,
  };
}
