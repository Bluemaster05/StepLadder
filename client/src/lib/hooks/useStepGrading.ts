"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import {
  getSubmissions,
  updateSubmission,
  checkoffSubmission,
  SubmissionResponseDto,
} from "@/lib/api/submissions.api";
import { getStepById, StepResponseDto } from "@/lib/api/steps.api";
import { getAssignmentById, AssignmentResponseDto } from "@/lib/api/assignments.api";
import { getCourseById, getCourseMembers, CourseResponseDto } from "@/lib/api/courses.api";
import {
  buildStudentMap,
  createGradeDrafts,
  groupSubmissionsByStudent,
  type GradeDraft,
  type StudentInfo,
} from "@/app/components/grading/types";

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

  const loadStepGradingData = useCallback(async () => {
    try {
      setLoading(true);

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
          (s) => s.solution && Number(s.solution.step) === stepId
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
    loadStepGradingData();
  }, [loadStepGradingData]);

  const studentGroups = useMemo(
    () => groupSubmissionsByStudent(submissions, studentMap),
    [submissions, studentMap]
  );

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

    try {
      const res = await updateSubmission(subId, {
        grade: parsedGrade,
        feedback_html: draft.feedback,
      });

      if (res.success && res.data) {
        // Update local submissions list
        setSubmissions((prev) =>
          prev.map((s) => (s.id === subId ? { ...s, grade: parsedGrade, feedbackHtml: draft.feedback } : s))
        );

        setSaveSuccessIds((prev) => new Set([...prev, subId]));
        setTimeout(() => {
          setSaveSuccessIds((prev) => {
            const next = new Set(prev);
            next.delete(subId);
            return next;
          });
        }, 2500);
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

  // Checkoff step action
  const handleCheckoff = async (subId: number) => {
    setSavingSubIds((prev) => new Set([...prev, subId]));
    try {
      const res = await checkoffSubmission(subId, { approve: true });
      if (res.success && res.data) {
        setSubmissions((prev) =>
          prev.map((s) => (s.id === subId ? { ...s, grade: step?.points ?? 10 } : s))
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

  return {
    course,
    assignment,
    step,
    loading,
    studentGroups,
    gradeDrafts,
    savingSubIds,
    saveSuccessIds,
    onDraftChange: handleDraftChange,
    onSaveGrade: handleSaveGrade,
    onCheckoff: handleCheckoff,
  };
}
