import type { CourseResponseDto } from "@/lib/api/courses.api";
import type {
  AssignmentProgressDto,
  AssignmentResponseDto,
  LatestFeedbackDto,
} from "@/lib/api/assignments.api";
import type { GradingRunGroupDto } from "@/lib/api/grading-runs.api";
import type { GraderConfigResponseDto } from "@/lib/api/grader-configs.api";
import { isAssignmentClosed, opensAt } from "@/app/components/assignment/types";
import { feedbackToPlainText } from "@/lib/sanitizeFeedback";
import { formatUserName } from "@/lib/userName";

export type DashboardRole = "student" | "ta" | "teacher";

export const DEFAULT_USER_NAME = "User";

export const DAY_MS = 24 * 60 * 60 * 1000;

/** How many rows the teacher's upcoming assignments table shows. The API counts progress for as many. */
export const TEACHER_UPCOMING_LIMIT = 4;

export function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** "Dec 3", with the year when it isn't this one. */
export function shortDate(date: Date): string {
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** "Jan 8 at 9:00 AM", for the date an assignment opens. */
export function openDateText(openDate: string): string {
  const date = new Date(openDate);
  return `${shortDate(date)} at ${formatTime(date)}`;
}

export function relativeDay(date: Date, today: Date): string {
  const days = Math.round((startOfDay(today) - startOfDay(date)) / DAY_MS);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return shortDate(date);
}

/** Whole days from today to the due date: 0 today, negative when past. */
export function daysUntil(dueDate: string, today: Date): number {
  return Math.round((startOfDay(new Date(dueDate)) - startOfDay(today)) / DAY_MS);
}

/** "Due in 5 days". Null for today and overdue work, which have their own labels. */
export function dueCountdown(dueDate: string | null, today: Date | null): string | null {
  if (!dueDate || !today) return null;
  const days = daysUntil(dueDate, today);
  if (days < 1) return null;
  return days === 1 ? "Due tomorrow" : `Due in ${days} days`;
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

/** An assignment to mark on the calendar. */
export interface CalendarDeadline {
  id: number;
  title: string;
  /** Left out where the whole page is one course */
  courseTitle?: string;
  dueDate: string;
  href: string;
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
  /** Submissions waiting for a grade, in courses the user is a TA in */
  needsGrading: number;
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

export function toStudentCourse(course: CourseResponseDto, needsGrading = 0): StudentCourse {
  return {
    id: course.id,
    title: course.title,
    ...courseLabels(course),
    role: toDashboardRole(course),
    needsGrading,
  };
}

/** Finished, closed and unopened assignments return null: the dashboard only lists work left to hand in. */
export function toStudentAssignment(
  assignment: AssignmentResponseDto,
  course: StudentCourse,
  progress: AssignmentProgressDto | null
): StudentAssignment | null {
  if (progress?.isComplete || isAssignmentClosed(assignment) || opensAt(assignment)) return null;

  let status: StudentAssignmentStatus | null = null;
  if (progress) status = progress.isStarted ? "in-progress" : "not-started";

  return {
    id: assignment.id,
    title: assignment.title,
    courseId: course.id,
    courseTitle: course.title,
    courseRole: course.role,
    dueDate: progress?.dueDateOverride?.dueDate ?? assignment.due_date ?? null,
    status,
  };
}

export function toStudentFeedback(
  feedback: LatestFeedbackDto,
  assignment: AssignmentResponseDto,
  course: StudentCourse
): StudentFeedback | null {
  const excerpt = feedbackToPlainText(feedback.feedbackHtml);
  if (!excerpt) return null;
  return {
    assignmentId: assignment.id,
    courseId: course.id,
    courseRole: course.role,
    assignmentTitle: assignment.title,
    graderName: feedback.gradedBy ? formatUserName(feedback.gradedBy) : "Autograder",
    excerpt,
    date: feedback.date,
  };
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
  completed: number | null;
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

function gradingRunDetail({ active, failed, runningSince, lastFinishedAt }: GradingRunGroupDto, now: Date): string {
  if (active > 0) {
    if (!runningSince) return "Queued";
    const minutes = Math.max(0, Math.round((now.getTime() - new Date(runningSince).getTime()) / 60000));
    return minutes === 0 ? "Started just now" : `Started ${minutes} min ago`;
  }
  if (failed > 0) return `${failed} failed`;
  if (!lastFinishedAt) return "";
  const last = new Date(lastFinishedAt);
  return `${relativeDay(last, now)}, ${formatTime(last)}`;
}

/** How grading stands for one assignment. */
export function toGradingRunGroup(group: GradingRunGroupDto, now: Date): GradingRunGroup {
  let status: GradingRunGroupStatus = "completed";
  if (group.active > 0) status = "running";
  else if (group.failed > 0) status = "needs-retry";

  return {
    assignmentId: group.assignmentId,
    courseId: group.courseId,
    title: group.assignmentTitle,
    courseTitle: group.courseTitle,
    status,
    graded: group.graded,
    total: group.total,
    detail: gradingRunDetail(group, now),
  };
}

export function toGradeConfigSummary(
  config: Pick<GraderConfigResponseDto, "id" | "name" | "description" | "usageCount">
): GradeConfigSummary {
  const usage = `Used by ${config.usageCount} ${config.usageCount === 1 ? "step" : "steps"}`;
  return { id: config.id, name: config.name, detail: config.description || usage };
}
