import { daysUntil, formatTime, openDateText } from "@/app/components/dashboard/types";

export type AssignmentListRole = "teacher" | "ta";
export type AssignmentStatusFilter = "all" | "upcoming" | "past" | "draft";

export interface AssignmentListItem {
  id: number;
  title: string;
  courseId: number;
  courseTitle: string;
  role: AssignmentListRole;
  dueDate: string | null;
  published: boolean;
  /** Students can't hand in work any more */
  isClosed: boolean;
  /** When it opens to students; null once it has */
  opensAt: string | null;
  /** Submissions waiting for a grade; null when they couldn't be counted */
  toGrade: number | null;
}

export interface AssignmentListCourse {
  id: number;
  title: string;
  /** "Sequence 465" or the term */
  label: string;
  role: AssignmentListRole;
  assignmentCount: number;
  toGrade: number | null;
}

export function assignmentHref(item: Pick<AssignmentListItem, "role" | "courseId" | "id">): string {
  return `/${item.role}/courses/${item.courseId}/assignments/${item.id}`;
}

export function isPastDue(item: AssignmentListItem, today: Date): boolean {
  return item.dueDate !== null && daysUntil(item.dueDate, today) < 0;
}

export function isDueWithinWeek(item: AssignmentListItem, today: Date): boolean {
  if (!item.dueDate || !item.published) return false;
  const days = daysUntil(item.dueDate, today);
  return days >= 0 && days < 7;
}

/** "Opens Jan 8 at 9:00 AM" for a published assignment that hasn't opened yet. */
export function opensLabel(item: AssignmentListItem): string | null {
  return item.published && item.opensAt ? `Opens ${openDateText(item.opensAt)}` : null;
}

export function dueLabel(item: AssignmentListItem, today: Date | null): string {
  if (!item.dueDate) return "No due date";
  const due = new Date(item.dueDate);
  const date = due.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (!today) return `Due ${date}`;
  const days = daysUntil(item.dueDate, today);
  if (days < 0) return `Was due ${date}`;
  if (days === 0) return `Due today · ${formatTime(due)}`;
  if (days === 1) return `Due tomorrow · ${formatTime(due)}`;
  return `Due ${date} · ${formatTime(due)}`;
}

export function matchesStatus(
  item: AssignmentListItem,
  status: AssignmentStatusFilter,
  today: Date | null
): boolean {
  if (status === "all") return true;
  if (status === "draft") return !item.published;
  if (!item.published) return false;
  const past = today !== null && isPastDue(item, today);
  return status === "past" ? past : !past;
}

/** Upcoming work first by due date, then undated, then past work with the most recent first. */
export function sortAssignments(items: AssignmentListItem[], today: Date | null): AssignmentListItem[] {
  const rank = (item: AssignmentListItem) =>
    !item.dueDate ? 1 : today && isPastDue(item, today) ? 2 : 0;
  const time = (item: AssignmentListItem) => (item.dueDate ? new Date(item.dueDate).getTime() : 0);
  return [...items].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    const byDue = rank(a) === 2 ? time(b) - time(a) : time(a) - time(b);
    return byDue || a.title.localeCompare(b.title);
  });
}
