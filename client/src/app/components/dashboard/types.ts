import type { CourseResponseDto } from "@/lib/api/courses.api";
import type { AssignmentResponseDto } from "@/lib/api/assignments.api";
import type { SubmissionResponseDto } from "@/lib/api/submissions.api";
import type { StepProgressInfoDto } from "@/lib/api/steps.api";
import { feedbackToPlainText } from "@/lib/sanitizeFeedback";
import { formatUserName } from "@/lib/userName";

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

export type StudentAssignmentStatus = "in-progress" | "not-started";

export interface StudentCourse {
  id: number;
  title: string;
  /** Sequence number, or the term when there is none */
  label: string;
  /** The term, when the label is the sequence number */
  term: string;
  role: DashboardRole;
}

export interface StudentAssignment {
  id: number;
  title: string;
  courseId: number;
  courseTitle: string;
  courseRole: DashboardRole;
  dueDate: string | null;
  /** Null when the student's progress couldn't be loaded */
  status: StudentAssignmentStatus | null;
}

export interface StudentFeedback {
  assignmentId: number;
  courseId: number;
  courseRole: DashboardRole;
  assignmentTitle: string;
  graderName: string;
  excerpt: string;
  date: string;
}

export function toStudentCourse(course: CourseResponseDto): StudentCourse {
  const term = course.semester && course.year ? `${course.semester} ${course.year}` : "";
  const sequence = course.sequence_number ? `Sequence ${course.sequence_number}` : "";
  return {
    id: course.id,
    title: course.title,
    label: sequence || term,
    term: sequence ? term : "",
    role: toCourseItem(course).role,
  };
}

/** Finished assignments return null: the dashboard only lists remaining work. */
export function toStudentAssignment(
  assignment: AssignmentResponseDto,
  course: StudentCourse,
  progress: StepProgressInfoDto | null
): StudentAssignment | null {
  if (progress?.isComplete) return null;

  let status: StudentAssignmentStatus | null = null;
  if (progress) {
    const started = progress.steps.some((step) => step.isComplete || step.attemptsMade > 0);
    status = started ? "in-progress" : "not-started";
  }

  return {
    id: assignment.id,
    title: assignment.title,
    courseId: course.id,
    courseTitle: course.title,
    courseRole: course.role,
    dueDate: assignment.due_date ?? null,
    status,
  };
}

/** Earliest due first, which puts overdue work on top; undated work goes last. */
export function sortByDueDate(assignments: StudentAssignment[]): StudentAssignment[] {
  const dueTime = (assignment: StudentAssignment) =>
    assignment.dueDate ? new Date(assignment.dueDate).getTime() : Number.POSITIVE_INFINITY;
  return [...assignments].sort((a, b) => dueTime(a) - dueTime(b));
}

/** The newest feedback across the given assignments, if there is any. */
export function findLatestFeedback(
  entries: { assignment: AssignmentResponseDto; course: StudentCourse; progress: StepProgressInfoDto | null }[]
): StudentFeedback | null {
  let latest: StudentFeedback | null = null;
  let latestTime = Number.NEGATIVE_INFINITY;

  for (const { assignment, course, progress } of entries) {
    for (const step of progress?.steps ?? []) {
      for (const attempt of step.attempts) {
        if (!attempt.feedbackHtml) continue;
        const date = attempt.gradingFinishedAt ?? attempt.submittedAt;
        const time = new Date(date).getTime();
        if (time <= latestTime) continue;
        const excerpt = feedbackToPlainText(attempt.feedbackHtml);
        if (!excerpt) continue;
        latestTime = time;
        latest = {
          assignmentId: assignment.id,
          courseId: course.id,
          courseRole: course.role,
          assignmentTitle: assignment.title,
          graderName: attempt.gradedBy ? formatUserName(attempt.gradedBy) : "Autograder",
          excerpt,
          date,
        };
      }
    }
  }

  return latest;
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
