'use client';

import { useEffect, useMemo, useCallback, useState } from 'react';
import { getSubmissions, type SubmissionResponseDto } from '@/lib/api/submissions.api';
import { getSteps, type StepResponseDto } from '@/lib/api/steps.api';
import { getAssignments } from '@/lib/api/assignments.api';
import { getCourseMembers, getCourses, type CourseResponseDto } from '@/lib/api/courses.api';
import {
  buildStudentMap,
  extractId,
  memberIdSet,
  type StudentInfo,
  type StepSubmissionItem,
} from '@/app/components/assignment-grader/types';
import type { GraderSortOption } from '@/app/components/assignment-grader/graderDisplay';
import type { GraderFilterTab } from '@/app/components/assignment-grader/types';
import { useSubmissionGrading } from './useSubmissionGrading';

/** An assignment with its course, labeled "Course · Assignment" so names can repeat across courses */
interface GraderAssignment {
  id: number;
  title: string;
  courseId: number;
}

function isStaffCourse(course: CourseResponseDto): boolean {
  const role = (course.role ?? 'TEACHER').toUpperCase();
  return role === 'TEACHER' || role === 'TEACHING_ASSISTANT';
}

/** One grader for every course the user teaches or TAs. */
export function useAllCoursesGrader() {
  const [courses, setCourses] = useState<CourseResponseDto[]>([]);
  const [assignments, setAssignments] = useState<GraderAssignment[]>([]);
  const [steps, setSteps] = useState<StepResponseDto[]>([]);
  const [stepToAssignment, setStepToAssignment] = useState<Map<number, GraderAssignment>>(new Map());
  const [studentMap, setStudentMap] = useState<Map<number, StudentInfo>>(new Map());
  const [authorIdsByCourse, setAuthorIdsByCourse] = useState<Map<number, Set<number> | null>>(new Map());
  const [loading, setLoading] = useState(true);

  const [filterTab, setFilterTab] = useState<GraderFilterTab>('needs-grading');
  const [sortBy, setSortBy] = useState<GraderSortOption>('recent');

  const grading = useSubmissionGrading();
  const { loadSubmissions } = grading;

  // Returns the submissions to grade; the effect hands them to the shared grading state
  const loadData = useCallback(async (): Promise<SubmissionResponseDto[]> => {
    try {
      const [coursesRes, assignmentsRes, subsRes] = await Promise.all([
        getCourses(),
        getAssignments(),
        getSubmissions(),
      ]);

      const staffCourses = coursesRes.success && coursesRes.data ? coursesRes.data.filter(isStaffCourse) : [];
      const courseById = new Map(staffCourses.map((course) => [course.id, course]));
      const loadedAssignments: GraderAssignment[] = (
        assignmentsRes.success && assignmentsRes.data ? assignmentsRes.data : []
      )
        .filter((assignment) => assignment.course?.id !== undefined && courseById.has(assignment.course.id))
        .map((assignment) => ({
          id: assignment.id,
          title: `${courseById.get(assignment.course.id)!.title} · ${assignment.title}`,
          courseId: assignment.course.id,
        }))
        .sort((a, b) => a.title.localeCompare(b.title));

      const [stepResults, rosterResults] = await Promise.all([
        Promise.all(loadedAssignments.map((assignment) => getSteps(assignment.id).catch(() => null))),
        Promise.all(staffCourses.map((course) => getCourseMembers(course.id).catch(() => null))),
      ]);

      const allSteps: StepResponseDto[] = [];
      const stepMap = new Map<number, GraderAssignment>();
      stepResults.forEach((res, index) => {
        if (res?.success && res.data) {
          res.data.forEach((step) => {
            allSteps.push(step);
            stepMap.set(step.id, loadedAssignments[index]);
          });
        }
      });

      const rosters = rosterResults.map((res) => (res?.success && res.data ? res.data : null));
      setCourses(staffCourses);
      setAssignments(loadedAssignments);
      setSteps(allSteps);
      setStepToAssignment(stepMap);
      setStudentMap(buildStudentMap(rosters.flatMap((members) => members ?? [])));
      setAuthorIdsByCourse(
        new Map(staffCourses.map((course, index) => [course.id, memberIdSet(rosters[index], course.teacher_id)]))
      );

      return subsRes.success && subsRes.data
        ? subsRes.data.filter((s) => s.solution && stepMap.has(extractId(s.solution.step)))
        : [];
    } catch {
      return [];
    }
  }, []);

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

  // One queue item per student per step, across every course
  const submissionItems = useMemo<StepSubmissionItem[]>(() => {
    const stepById = new Map(steps.map((step) => [step.id, step]));
    const groups = new Map<string, SubmissionResponseDto[]>();
    grading.submissions.forEach((sub) => {
      const stepId = extractId(sub.solution?.step);
      const userId = extractId(sub.solution?.user);
      const assignment = stepToAssignment.get(stepId);
      if (!stepId || !userId || !assignment) return;
      // Students removed from a course keep their work, but it leaves the queues
      const authorIds = authorIdsByCourse.get(assignment.courseId);
      if (authorIds && !authorIds.has(userId)) return;
      const key = `${stepId}_${userId}`;
      groups.set(key, [...(groups.get(key) ?? []), sub]);
    });

    const items: StepSubmissionItem[] = [];
    groups.forEach((subs, key) => {
      subs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || b.id - a.id);
      const [stepId, userId] = key.split('_').map(Number);
      const assignment = stepToAssignment.get(stepId)!;
      const student = studentMap.get(userId) ?? { name: `Student #${userId}`, email: 'Email unavailable' };
      items.push({
        id: key,
        stepId,
        step: stepById.get(stepId)!,
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        studentUserId: userId,
        studentName: student.name,
        studentEmail: student.email,
        latestSubmission: subs[0],
        allSubmissions: subs,
      });
    });
    return items;
  }, [grading.submissions, steps, stepToAssignment, studentMap, authorIdsByCourse]);

  return {
    courses,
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
