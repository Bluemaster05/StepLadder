"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { getSubmissions, type SubmissionResponseDto } from "@/lib/api/submissions.api";
import { getStepById, StepResponseDto } from "@/lib/api/steps.api";
import { getAssignmentById, AssignmentResponseDto } from "@/lib/api/assignments.api";
import { getCourseById, getCourseMembers, CourseResponseDto } from "@/lib/api/courses.api";
import {
  buildStudentMap,
  groupSubmissionsByStudent,
  extractId,
  type StudentInfo,
} from "@/app/components/grading/types";
import { memberIdSet } from "@/app/components/assignment-grader/types";
import { useSubmissionGrading } from "./useSubmissionGrading";

/**
 * Container logic shared by the teacher and TA step grading pages.
 * Both roles load the same data and perform the same grading mutations.
 */
export function useStepGrading(courseId: number, assignmentId: number, stepId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignment, setAssignment] = useState<AssignmentResponseDto | null>(null);
  const [step, setStep] = useState<StepResponseDto | null>(null);
  const [studentMap, setStudentMap] = useState<Map<number, StudentInfo>>(new Map());
  const [authorIds, setAuthorIds] = useState<Set<number> | null>(null);
  const [loading, setLoading] = useState(true);

  const grading = useSubmissionGrading();
  const { loadSubmissions } = grading;

  // Returns the submissions to grade; the effect hands them to the shared grading state
  const loadStepGradingData = useCallback(async (): Promise<SubmissionResponseDto[]> => {
    try {
      const [courseRes, assignRes, stepRes, membersRes, subsRes] = await Promise.all([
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

      const members = membersRes.success && membersRes.data ? membersRes.data : null;
      setStudentMap(buildStudentMap(members ?? []));
      setAuthorIds(memberIdSet(members, courseRes.success ? courseRes.data?.teacher_id : null));

      // Only this step's submissions
      return subsRes.success && subsRes.data
        ? subsRes.data.filter((s) => s.solution && extractId(s.solution.step) === stepId)
        : [];
    } catch {
      return [];
    }
  }, [courseId, assignmentId, stepId]);

  useEffect(() => {
    let cancelled = false;
    // State is only set after the requests resolve, in the callback below
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadStepGradingData().then((loaded) => {
      if (cancelled) return;
      loadSubmissions(loaded);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadStepGradingData, loadSubmissions]);

  // Students removed from the course keep their work, but it leaves the queue
  const studentGroups = useMemo(
    () =>
      groupSubmissionsByStudent(
        authorIds
          ? grading.submissions.filter((s) => authorIds.has(extractId(s.solution?.user)))
          : grading.submissions,
        studentMap
      ),
    [grading.submissions, studentMap, authorIds]
  );

  return {
    course,
    assignment,
    step,
    loading,
    studentMap,
    studentGroups,
    gradeDrafts: grading.gradeDrafts,
    savingSubIds: grading.savingSubIds,
    saveSuccessIds: grading.saveSuccessIds,
    saveErrors: grading.saveErrors,
    gradingTimelines: grading.gradingTimelines,
    gradingClockOffsetMs: grading.gradingClockOffsetMs,
    regradingSubIds: grading.regradingSubIds,
    regradeErrors: grading.regradeErrors,
    onDraftChange: grading.handleDraftChange,
    onSaveGrade: grading.handleSaveGrade,
    onRegrade: grading.handleRegrade,
  };
}
