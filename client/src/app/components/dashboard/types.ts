import type { CourseResponseDto } from "@/lib/api/courses.api";
import type { AssignmentResponseDto } from "@/lib/api/assignments.api";
import type { StepProgressInfoDto } from "@/lib/api/steps.api";
import type { GradingRunListItemDto } from "@/lib/api/grading-runs.api";
import type { GraderConfigResponseDto } from "@/lib/api/grader-configs.api";
import { feedbackToPlainText } from "@/lib/sanitizeFeedback";
import { formatUserName } from "@/lib/userName";

export type DashboardRole = "student" | "ta" | "teacher";

export const DEFAULT_USER_NAME = "User";

export const DAY_MS = 24 * 60 * 60 * 1000;

/** How many rows the teacher's upcoming assignments table shows. */
export const TEACHER_UPCOMING_LIMIT = 4;

export function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function relativeDay(date: Date, today: Date): string {
  const days = Math.round((startOfDay(today) - startOfDay(date)) / DAY_MS);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "Sequence 465" when the course has one, otherwise its term. */
function courseLabels(course: CourseResponseDto): { label: string; term: string } {
  const term = course.semester && course.year ? `${course.semester} ${course.year}` : "";
  const sequence = course.sequence_number ? `Sequence ${course.sequence_number}` : "";
  return { label: sequence || term, term: sequence ? term : "" };
}

/** Earliest due first; undated work goes last. */
export function sortByDueDate<T extends { dueDate: string | null }>(items: T[]): T[] {
  const dueTime = (item: T) =>
    item.dueDate ? new Date(item.dueDate).getTime() : Number.POSITIVE_INFINITY;
  return [...items].sort((a, b) => dueTime(a) - dueTime(b));
}

// --- Student dashboard ---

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

function toDashboardRole(course: CourseResponseDto): DashboardRole {
  const rawRole = (course.role ?? "STUDENT").toUpperCase();
  if (rawRole === "TEACHER") return "teacher";
  if (rawRole === "TEACHING_ASSISTANT") return "ta";
  return "student";
}

export function toStudentCourse(course: CourseResponseDto): StudentCourse {
  return {
    id: course.id,
    title: course.title,
    ...courseLabels(course),
    role: toDashboardRole(course),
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

// --- Teacher dashboard ---

export interface TeacherCourse {
  id: number;
  title: string;
  label: string;
  /** Null when the roster couldn't be loaded */
  studentCount: number | null;
  activeAssignments: number;
}

export interface TeacherAssignment {
  id: number;
  title: string;
  courseId: number;
  courseTitle: string;
  dueDate: string | null;
  /** Students who finished every step; null when not loaded */
  submitted: number | null;
  totalStudents: number | null;
}

export type GradingRunGroupStatus = "running" | "completed" | "needs-retry";

export interface GradingRunGroup {
  assignmentId: number;
  courseId: number;
  title: string;
  courseTitle: string;
  status: GradingRunGroupStatus;
  graded: number;
  total: number;
  detail: string;
}

export interface GradeConfigSummary {
  id: number;
  name: string;
  detail: string;
}

export interface TeacherDashboardStats {
  /** Null values couldn't be loaded */
  students: number | null;
  needsGrading: number | null;
  activeAssignments: number;
  deadlinesToday: number;
  runs: number | null;
  running: number;
  failed: number;
}

export function toTeacherCourse(
  course: CourseResponseDto,
  studentCount: number | null,
  activeAssignments: number
): TeacherCourse {
  return {
    id: course.id,
    title: course.title,
    label: courseLabels(course).label,
    studentCount,
    activeAssignments,
  };
}

function gradingRunDetail(group: GradingRunListItemDto[], now: Date, failed: number, active: number): string {
  if (active > 0) {
    const started = group.flatMap((run) =>
      run.status === "RUNNING" && run.startedAt ? [new Date(run.startedAt).getTime()] : []
    );
    if (started.length === 0) return "Queued";
    const minutes = Math.max(0, Math.round((now.getTime() - Math.max(...started)) / 60000));
    return minutes === 0 ? "Started just now" : `Started ${minutes} min ago`;
  }
  if (failed > 0) return `${failed} failed`;
  const finished = group.flatMap((run) => (run.finishedAt ? [new Date(run.finishedAt).getTime()] : []));
  if (finished.length === 0) return "";
  const last = new Date(Math.max(...finished));
  return `${relativeDay(last, now)}, ${formatTime(last)}`;
}

/** Groups individual runs by assignment, keeping the order of each assignment's newest run. */
export function toGradingRunGroups(runs: GradingRunListItemDto[], now: Date): GradingRunGroup[] {
  const byAssignment = new Map<number, GradingRunListItemDto[]>();
  for (const run of runs) {
    byAssignment.set(run.assignmentId, [...(byAssignment.get(run.assignmentId) ?? []), run]);
  }

  return [...byAssignment.values()].map((group) => {
    const failed = group.filter((run) => run.status === "ERROR").length;
    const active = group.filter((run) => run.status === "QUEUED" || run.status === "RUNNING").length;
    const graded = group.filter((run) => run.status === "GRADED" || run.status === "AWAITING_REVIEW").length;
    let status: GradingRunGroupStatus = "completed";
    if (active > 0) status = "running";
    else if (failed > 0) status = "needs-retry";

    return {
      assignmentId: group[0].assignmentId,
      courseId: group[0].courseId,
      title: group[0].assignmentTitle,
      courseTitle: group[0].courseTitle,
      status,
      graded,
      total: group.length,
      detail: gradingRunDetail(group, now, failed, active),
    };
  });
}

export function toGradeConfigSummary(config: GraderConfigResponseDto): GradeConfigSummary {
  const usage = `Used by ${config.usageCount} ${config.usageCount === 1 ? "step" : "steps"}`;
  return { id: config.id, name: config.name, detail: config.description || usage };
}
