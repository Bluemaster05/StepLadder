'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { getSubmissions, type SubmissionResponseDto } from '@/lib/api/submissions.api';
import { getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import { getAssignments, type AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getCourseById, getCourseMembers, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  buildStudentMap,
  extractId,
  memberIdSet,
  type StudentInfo,
  type StepSubmissionItem,
} from '@/app/components/assignment-grader/types';
import type { CourseGraderFilterTab, CourseGraderSortOption } from '@/app/components/course-grader/types';
import { useSubmissionGrading } from './useSubmissionGrading';

export function useCourseGrader(courseId: number) {
  const [course, setCourse] = useState<CourseResponseDto | null>(null);
  const [assignments, setAssignments] = useState<AssignmentResponseDto[]>([]);
  const [steps, setSteps] = useState<StepResponseDto[]>([]);
  const [stepToAssignmentMap, setStepToAssignmentMap] = useState<Map<number, AssignmentResponseDto>>(
    new Map()
  );
  const [studentMap, setStudentMap] = useState<Map<number, StudentInfo>>(new Map());
  const [authorIds, setAuthorIds] = useState<Set<number> | null>(null);
  const [loading, setLoading] = useState(true);

  // Tabs & Sorting state
  const [filterTab, setFilterTab] = useState<CourseGraderFilterTab>('needs-grading');
  const [sortBy, setSortBy] = useState<CourseGraderSortOption>('recent');

  const grading = useSubmissionGrading();
  const { loadSubmissions } = grading;

  // Returns the submissions to grade; the effect hands them to the shared grading state
  const loadData = useCallback(async (): Promise<SubmissionResponseDto[]> => {
    try {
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

      const members = membersRes.success && membersRes.data ? membersRes.data : null;
      setStudentMap(buildStudentMap(members ?? []));
      setAuthorIds(memberIdSet(members, courseRes.success ? courseRes.data?.teacher_id : null));

      // Fetch steps for all assignments in parallel
      const stepResults = await Promise.all(loadedAssignments.map((a) => getSteps(a.id)));

      const allSteps: StepResponseDto[] = [];
      const stepToAssign = new Map<number, AssignmentResponseDto>();
      stepResults.forEach((res, idx) => {
        if (res.success && res.data) {
          res.data.forEach((st) => {
            allSteps.push(st);
            stepToAssign.set(st.id, loadedAssignments[idx]);
          });
        }
      });
      setSteps(allSteps);
      setStepToAssignmentMap(stepToAssign);

      // Only submissions to steps in this course's assignments
      return subsRes.success && subsRes.data
        ? subsRes.data.filter((s) => s.solution && stepToAssign.has(extractId(s.solution.step)))
        : [];
    } catch {
      return [];
    }
  }, [courseId]);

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

  // Group submissions by step and student, attaching assignment metadata
  const submissionItems = useMemo<StepSubmissionItem[]>(() => {
    const stepMap = new Map<number, StepResponseDto>();
    steps.forEach((st) => stepMap.set(st.id, st));

    const groupMap = new Map<string, SubmissionResponseDto[]>();
    grading.submissions.forEach((sub) => {
      const sId = extractId(sub.solution?.step);
      const uId = extractId(sub.solution?.user);
      if (!sId || !uId || !stepMap.has(sId)) return;
      // Students removed from the course keep their work, but it leaves the queues
      if (authorIds && !authorIds.has(uId)) return;

      const key = `${sId}_${uId}`;
      groupMap.set(key, [...(groupMap.get(key) ?? []), sub]);
    });

    const items: StepSubmissionItem[] = [];
    groupMap.forEach((subs, key) => {
      // Newest first
      subs.sort((a, b) => {
        const timeA = new Date(a.createdAt).getTime();
        const timeB = new Date(b.createdAt).getTime();
        return timeB - timeA || b.id - a.id;
      });

      const [sIdStr, uIdStr] = key.split('_');
      const sId = Number(sIdStr);
      const uId = Number(uIdStr);
      const assign = stepToAssignmentMap.get(sId);
      const studentInfo = studentMap.get(uId) || {
        name: `Student #${uId}`,
        email: 'Email unavailable',
      };

      items.push({
        id: key,
        stepId: sId,
        step: stepMap.get(sId)!,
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
  }, [grading.submissions, steps, studentMap, stepToAssignmentMap, authorIds]);

  return {
    course,
    assignments,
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
