import type { SubmissionResponseDto } from "@/lib/api/submissions.api";
import type { StepResponseDto } from "@/lib/api/steps.api";
import type {
  GraderQueueItemDto,
  GraderQueueLatestDto,
  GraderQueueStudentDto,
  GraderQueueTotalsDto,
  GraderStudentWorkDto,
} from "@/lib/api/grader-queue.api";
import type { GradingTimeline } from "@/app/components/grading-status/types";
import { formatUserName } from "@/lib/userName";

/** The grader's three lists */
export type GraderView = "needs-grading" | "students" | "graded";
export type GraderSortOption = "recent" | "waiting" | "step" | "assignment";

export interface GradeDraft {
  grade: string;
  feedback: string;
}

/** A step's settings and the student's attempts on it, loaded when its card is opened. */
export interface GraderDetail {
  step: StepResponseDto;
  /** Newest first */
  attempts: SubmissionResponseDto[];
}

export interface GraderFilterOption {
  id: number;
  title: string;
}

export interface GraderAssignmentOption extends GraderFilterOption {
  courseId: number;
}

/** What the lists are narrowed to. The search and filters are the same for all three. */
export interface GraderFilters {
  search: string;
  onSearchChange: (search: string) => void;
  courseFilter: number | null;
  onCourseFilterChange: (courseId: number | null) => void;
  assignmentFilter: number | null;
  onAssignmentFilterChange: (assignmentId: number | null) => void;
  stepFilter: number | null;
  onStepFilterChange: (stepId: number | null) => void;
  /** Steps of the one assignment being shown; empty until there is just one */
  stepOptions: GraderFilterOption[];
}

/** Submissions, one row per student and step: the ones waiting for a grade, or the graded ones. */
export interface GraderSubmissionList {
  /** Only work graded by hand, with new submissions added as they come in */
  live: boolean;
  onLiveChange: (live: boolean) => void;
  sortBy: GraderSortOption;
  onSortByChange: (sort: GraderSortOption) => void;

  /** The rows loaded so far that belong in this view */
  rows: GraderQueueItemDto[];
  /** Rows matching the search and filters, loaded or not */
  totals: GraderQueueTotalsDto;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onOpen: (item: GraderQueueItemDto) => void;
}

/** One page of students. */
export interface GraderStudentList {
  rows: GraderQueueStudentDto[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPageChange: (page: number) => void;
}

/** Grading any of the open student's steps. Attempts are found by submission id. */
export interface GraderActions {
  gradeDrafts: Record<number, GradeDraft>;
  savingSubIds: Set<number>;
  saveErrors: Record<number, string>;
  gradingTimelines: Record<number, GradingTimeline>;
  gradingClockOffsetMs: number;
  regradingSubIds: Set<number>;
  regradeErrors: Record<number, string>;
  onDraftChange: (subId: number, field: "grade" | "feedback", value: string) => void;
  onSaveGrade: (item: GraderQueueItemDto) => void;
  onRegrade: (subId: number) => void;
  /** Sets the step's grade; null goes back to the earned one. Resolves to what went wrong, or null. */
  onOverrideGrade: (item: GraderQueueItemDto, grade: number | null) => Promise<string | null>;
  /** Grants extra attempts on the step; null removes them. */
  onOverrideAttempts: (item: GraderQueueItemDto, extraAttempts: number | null) => Promise<string | null>;
}

/** The step to bring into view. A new object each time, so the same step can be shown again. */
export interface GraderFocus {
  stepId: number;
}

/** The open student: their work on every step, and where they are in the list they came from. */
export interface GraderStudentPage {
  /** Null while it loads */
  work: GraderStudentWorkDto | null;
  error: string | null;
  onRetry: () => void;

  expandedStepIds: Set<number>;
  onToggleStep: (stepId: number) => void;
  focus: GraderFocus | null;
  /** By solution id; left out while they load */
  details: Record<number, GraderDetail>;
  detailErrors: Record<number, string>;
  onLoadDetail: (solutionId: number) => void;

  /** "3 of 32"; null when the student isn't in the list */
  position: string | null;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
  onClose: () => void;
  /** Saving a grade moves on to the next submission in the list */
  advancesOnSave: boolean;
  actions: GraderActions;
}

export interface GraderQueue {
  view: GraderView;
  onViewChange: (view: GraderView) => void;
  filters: GraderFilters;
  submissions: GraderSubmissionList;
  /** Autograding being followed, by submission id */
  gradingTimelines: Record<number, GradingTimeline>;
  students: GraderStudentList;
  onOpenStudent: (student: GraderQueueStudentDto) => void;
  /** Null while a list is shown */
  student: GraderStudentPage | null;
}

export function isSubmissionGraded(submission: { grade?: number | null }): boolean {
  return submission.grade !== undefined && submission.grade !== null;
}

/**
 * GET /api/submissions sends `feedback_html`, while the generated type only declares `feedbackHtml`.
 * Read both, so stored feedback is shown and is not blanked by the next save.
 */
export function feedbackOf(submission: SubmissionResponseDto): string {
  const { feedback_html: listFeedback } = submission as { feedback_html?: string | null };
  return submission.feedbackHtml ?? listFeedback ?? "";
}

/** Simple paragraphs become plain text for the textarea. Anything richer is left untouched. */
export function feedbackDraftOf(submission: SubmissionResponseDto): string {
  const feedback = feedbackOf(submission);
  // One \s* between paragraphs, not two, which takes exponentially long when it doesn't match
  if (!/^\s*<p>[^<&]*<\/p>(?:\s*<p>[^<&]*<\/p>)*\s*$/.test(feedback)) return feedback;
  return feedback
    .replace(/^\s*<p>|<\/p>\s*$/g, "")
    .split(/<\/p>\s*<p>/)
    .join("\n\n");
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Plain text with blank lines between paragraphs, as simple paragraph HTML. */
function paragraphsToHtml(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/**
 * What to store for a feedback draft. An unchanged draft keeps the stored feedback exactly, and
 * feedback that was stored as paragraphs is saved as paragraphs again, so a save never flattens it.
 */
export function feedbackToSave(submission: SubmissionResponseDto, draftText: string): string {
  const stored = feedbackOf(submission);
  const shown = feedbackDraftOf(submission);
  if (draftText === shown) return stored;
  return stored !== shown ? paragraphsToHtml(draftText) : draftText;
}

/** The draft a submission starts with: its grade and its feedback as shown in the textarea. */
export function draftFrom(submission: SubmissionResponseDto): GradeDraft {
  return {
    grade: isSubmissionGraded(submission) ? String(submission.grade) : "",
    feedback: feedbackDraftOf(submission),
  };
}

/** True when the grader hasn't changed the draft since it was made from this submission. */
export function isDraftUntouched(draft: GradeDraft | undefined, submission: SubmissionResponseDto): boolean {
  if (!draft) return true;
  const initial = draftFrom(submission);
  return draft.grade === initial.grade && draft.feedback === initial.feedback;
}

export function extractId(val: unknown): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val !== null && 'id' in val) {
    const idVal = (val as { id: unknown }).id;
    return typeof idVal === 'number' ? idVal : Number(idVal);
  }
  const parsed = Number(val);
  return isNaN(parsed) ? 0 : parsed;
}

/** The part of an attempt the list shows, from a newer copy of the whole attempt. */
export function latestFromSubmission(submission: SubmissionResponseDto): GraderQueueLatestDto {
  return {
    id: submission.id,
    grade: submission.grade ?? null,
    status: submission.status,
    gradingError: submission.gradingError ?? null,
    createdAt: submission.createdAt,
    gradingQueuedAt: submission.gradingQueuedAt ?? null,
    gradingStartedAt: submission.gradingStartedAt ?? null,
    gradingFinishedAt: submission.gradingFinishedAt ?? null,
  };
}

export function timelineFromLatest(latest: GraderQueueLatestDto): GradingTimeline {
  return {
    status: latest.status,
    errorReason: latest.gradingError,
    submittedAt: latest.createdAt,
    queuedAt: latest.gradingQueuedAt,
    startedAt: latest.gradingStartedAt,
    finishedAt: latest.gradingFinishedAt,
    // Filled in by the status polling
    isOnHold: false,
    queuePosition: null,
  };
}

export function getGraderDisplayName(submission: SubmissionResponseDto): string {
  return submission.gradedBy ? formatUserName(submission.gradedBy, "Instructor") : "Instructor";
}
