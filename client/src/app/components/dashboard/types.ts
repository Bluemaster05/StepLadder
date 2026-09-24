import type { CourseResponseDto } from "@/lib/api/courses.api";
import type { AssignmentResponseDto } from "@/lib/api/assignments.api";
import type { SubmissionResponseDto } from "@/lib/api/submissions.api";

export type DashboardRole = "student" | "ta" | "teacher";

export type SubmissionStatus = "complete" | "incomplete" | "overdue" | "not-started";

export interface CourseItem {
  id: number;
  title: string;
  sequence: string;
  role: DashboardRole;
}

export interface InProgressAssignment {
  id: number;
  courseId: number;
  name: string;
  currentStep: string;
  progressPercent: number;
  courseRole: DashboardRole;
}

export interface RecentSubmission {
  id: number;
  assignmentId: number;
  courseId: number;
  assignmentName: string;
  stepName: string;
  submittedDate: string;
  status: SubmissionStatus;
  statusLabel: string;
  courseRole: DashboardRole;
}

export const DEFAULT_USER_NAME = "User";

export function createPlaceholderInProgress(role: DashboardRole): InProgressAssignment {
  return {
    id: 1,
    courseId: 1,
    name: "Assignment 1",
    currentStep: "Step 2",
    progressPercent: 50,
    courseRole: role,
  };
}

export function createPlaceholderRecentSubmission(role: DashboardRole): RecentSubmission {
  return {
    id: 1,
    assignmentId: 1,
    courseId: 1,
    assignmentName: "Assignment 1",
    stepName: "Step 2",
    submittedDate: "Sep 13, 2026",
    status: "complete",
    statusLabel: "Complete",
    courseRole: role,
  };
}

export function formatUserName(email?: string | null): string {
  const handle = (email || "").split("@")[0] || DEFAULT_USER_NAME;
  return handle.charAt(0).toUpperCase() + handle.slice(1);
}

export function toCourseItem(course: CourseResponseDto): CourseItem {
  const rawRole = (course.role ?? "STUDENT").toUpperCase();
  let roleType: DashboardRole = "student";
  if (rawRole === "TEACHER") roleType = "teacher";
  else if (rawRole === "TEACHING_ASSISTANT") roleType = "ta";

  const seqText = course.sequence_number
    ? `Sequence ${course.sequence_number}`
    : course.semester && course.year
    ? `${course.semester} ${course.year}`
    : "Sequence 465";

  return {
    id: course.id,
    title: course.title,
    sequence: seqText,
    role: roleType,
  };
}

export function toInProgressAssignment(
  assignment: AssignmentResponseDto,
  courses: CourseItem[],
  fallbackRole: DashboardRole
): InProgressAssignment {
  const courseId = assignment.course?.id ?? 1;
  const foundCourse = courses.find((c) => c.id === courseId);
  const courseRole = foundCourse?.role || fallbackRole;

  return {
    id: assignment.id,
    courseId,
    name: assignment.title,
    currentStep: "Step 1",
    progressPercent: 0,
    courseRole,
  };
}

export function toRecentSubmission(
  submission: SubmissionResponseDto,
  role: DashboardRole
): RecentSubmission {
  const dateStr = submission.createdAt
    ? new Date(submission.createdAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Sep 13, 2026";

  const isGraded = submission.grade !== undefined && submission.grade !== null;

  return {
    id: submission.id,
    assignmentId: 1,
    courseId: 1,
    assignmentName: "Assignment 1",
    stepName: `Step ${submission.solution?.step ?? 2}`,
    submittedDate: dateStr,
    status: isGraded ? "complete" : "incomplete",
    statusLabel: isGraded ? "Complete" : "Incomplete",
    courseRole: role,
  };
}
