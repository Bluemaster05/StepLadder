import type { ChangeEvent, Dispatch, SetStateAction, SubmitEvent } from 'react';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type {
  StepResponseDto,
  StepContentType,
  StepCompletionCriterion,
  StepProgressEntryDto,
} from '@/lib/api/steps.api';
import type {
  SubmissionTypeEnum,
  SubmissionTypeResponseDto,
} from '@/lib/api/submission-type.api';
import type { GradingTypeResponseDto } from '@/lib/api/grading-type.api';
import type { JSONContent } from '@/app/components/rich-text';
import type { GradingStatus, GradingTimeline } from '@/app/components/grading-status/types';
import type { GraderConfigOption } from '@/app/components/grader-configs/types';
import type { GradingRunListItemDto } from '@/lib/api/grading-runs.api';

export interface StepAttemptItem {
  id: number;
  attemptNumber: number;
  status: 'GRADED' | 'SUBMITTED_FOR_REVIEW';
  gradingStatus: GradingStatus;
  gradingError?: string | null;
  submittedAt: string;
  gradingQueuedAt?: string | null;
  gradingStartedAt?: string | null;
  gradingFinishedAt?: string | null;
  grade?: number | null;
  content?: string | null;
  feedbackHtml?: string | null;
  gradedBy?: {
    id: number;
    email: string;
    firstName?: string;
    lastName?: string;
  } | null;
}

export type StepSubmissionStatus = 'IN_PROGRESS' | 'SUBMITTED_FOR_REVIEW' | 'GRADED';

export interface StepDisplayItem extends StepResponseDto {
  isComplete: boolean;
  isUnlocked: boolean;
  attemptsMade: number;
  submissionStatus?: StepSubmissionStatus;
  /** Grading status of the latest attempt, or null before the first submission. */
  gradingStatus?: GradingStatus | null;
  grade?: number | null;
  attempts?: StepAttemptItem[];
}

/** The per-student progress fields of a step, from a step progress entry. */
export function stepProgressFields(entry: StepProgressEntryDto | undefined) {
  const attempts = entry?.attempts ?? [];
  const gradedAttempts = attempts.filter(
    (a) => a.grade !== null && a.grade !== undefined
  );
  const highestAttemptGrade =
    gradedAttempts.length > 0
      ? Math.max(...gradedAttempts.map((a) => a.grade!))
      : null;

  return {
    attemptsMade: entry?.attemptsMade ?? 0,
    submissionStatus: entry?.submissionStatus ?? 'IN_PROGRESS',
    gradingStatus: entry?.gradingStatus ?? null,
    grade: entry?.grade ?? highestAttemptGrade,
    attempts,
  } satisfies Partial<StepDisplayItem>;
}

export function timelineFromAttempt(attempt: StepAttemptItem): GradingTimeline {
  return {
    status: attempt.gradingStatus,
    errorReason: attempt.gradingError ?? null,
    submittedAt: attempt.submittedAt,
    queuedAt: attempt.gradingQueuedAt ?? null,
    startedAt: attempt.gradingStartedAt ?? null,
    finishedAt: attempt.gradingFinishedAt ?? null,
  };
}

export function getLatestAttempt(step: StepDisplayItem): StepAttemptItem | null {
  if (!step.attempts || step.attempts.length === 0) return null;
  return step.attempts.reduce((latest, a) =>
    a.attemptNumber > latest.attemptNumber ? a : latest
  );
}

/** Upload limit a new file upload step starts with (matches the server default). */
export const DEFAULT_STEP_MAX_UPLOAD_MB = 50;

export interface StepEditDraft {
  title: string;
  points: number;
  min_score: number | null;
  limitAttempts: boolean;
  max_attempts: number | null;
  /** File upload steps: largest upload a student may submit, in MB. */
  max_upload_mb: number;
  step_html: string;
  contentType: StepContentType;
  step_json: JSONContent | null;
  /** Autograded steps: null means the app default config. */
  graderConfigId: number | null;
  /**
   * Autograded steps: the build command as edited. Null until the teacher changes it; the
   * saved one comes from the step's grader image info (step responses leave it out).
   */
  buildCommand: string | null;
}

export const DEFAULT_STEP_EDIT_DRAFT: StepEditDraft = {
  title: '',
  points: 10,
  min_score: 0,
  limitAttempts: false,
  max_attempts: 3,
  max_upload_mb: DEFAULT_STEP_MAX_UPLOAD_MB,
  step_html: '',
  contentType: 'RICH_TEXT',
  step_json: null,
  graderConfigId: null,
  buildCommand: null,
};

export interface StepFeedback {
  success: boolean;
  message: string;
}

/** Per-step submission drafts, status and actions shared by every role's assignment view. */
export interface StepSubmissionState {
  feedbacks: Record<number, StepFeedback>;
  /** Live grading status of attempts being autograded, keyed by submission id. */
  gradingTimelines: Record<number, GradingTimeline>;
  gradingClockOffsetMs: number;
  richTextSubmissions: Record<number, JSONContent>;
  plainTextSubmissions: Record<number, string>;
  codeFiles: Record<number, File | null>;
  submittingStepId: number | null;
  onRichTextChange: (stepId: number, json: JSONContent) => void;
  onPlainTextChange: (stepId: number, text: string) => void;
  onFileSelect: (stepId: number, file: File | null) => void;
  onSubmitRichText: (step: StepDisplayItem) => void;
  onSubmitPlainText: (step: StepDisplayItem) => void;
  onSubmitFile: (step: StepDisplayItem) => void;
}

/** Props shared by the teacher, TA and student assignment views. */
export interface BaseAssignmentViewProps {
  assignment: AssignmentResponseDto | null;
  steps: StepDisplayItem[];
  loading: boolean;
  expandedStepIds: Set<number>;
  onToggleStep: (step: StepDisplayItem) => void;
  submission: StepSubmissionState;
  /** Null until the browser's date is known */
  today: Date | null;
  /** Files attached to the whole assignment. */
  attachments: AttachmentsState;
}

export type StepRunStatus = 'running' | 'completed' | 'needs-retry';

export interface StepRunSummary {
  stepId: number;
  stepOrder: number;
  status: StepRunStatus;
  processed: number;
  total: number;
}

/** Class-wide numbers shown to teachers and TAs. Counts stay 0 or null until loaded. */
export interface AssignmentOverview {
  studentCount: number | null;
  completed: number;
  inProgress: number;
  notStarted: number;
  /** Students with at least one submission, keyed by step id */
  submittedByStep: Record<number, number> | null;
  runs: StepRunSummary[];
}

export const EMPTY_ASSIGNMENT_OVERVIEW: AssignmentOverview = {
  studentCount: null,
  completed: 0,
  inProgress: 0,
  notStarted: 0,
  submittedByStep: null,
  runs: [],
};

/** Groups individual runs by step, keeping the order of each step's newest run. */
export function toStepRunSummaries(runs: GradingRunListItemDto[]): StepRunSummary[] {
  const byStep = new Map<number, GradingRunListItemDto[]>();
  for (const run of runs) {
    byStep.set(run.stepId, [...(byStep.get(run.stepId) ?? []), run]);
  }

  return [...byStep.values()].map((group) => {
    const failed = group.filter((run) => run.status === 'ERROR').length;
    const active = group.filter((run) => run.status === 'QUEUED' || run.status === 'RUNNING').length;
    let status: StepRunStatus = 'completed';
    if (active > 0) status = 'running';
    else if (failed > 0) status = 'needs-retry';
    return {
      stepId: group[0].stepId,
      stepOrder: group[0].stepOrder,
      status,
      processed: group.length - active,
      total: group.length,
    };
  });
}

export function formatStepNumber(order: number): string {
  return String(order).padStart(2, '0');
}

/** "Written response", "Code upload", "File upload" or "No submission". */
export function stepTypeLabel(step: StepDisplayItem): string {
  const type = getStepSubmissionTypeName(step);
  if (type === 'FileUpload') return 'Code upload';
  if (type === 'File') return 'File upload';
  if (type === 'None') return 'No submission';
  return 'Written response';
}

export function gradingTypeLabel(step: StepDisplayItem): string {
  if (step.gradingType?.type === 'AUTOGRADE') return 'Automated';
  if (step.gradingType?.type === 'CHECKOFF') return 'Teacher check-off';
  return 'Not graded';
}

export function assignmentCourseLabels(
  assignment: AssignmentResponseDto | null
): { label: string; title: string } {
  const course = assignment?.course;
  const term = course?.semester && course?.year ? `${course.semester} ${course.year}` : '';
  return {
    label: course?.sequence_number ? `Sequence ${course.sequence_number}` : term,
    title: course?.title ?? '',
  };
}

function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** "5 steps · 10 points · 48 students"; students are left out until known. */
export function staffAssignmentMeta(
  stepCount: number,
  totalPoints: number,
  studentCount: number | null
): string {
  return [
    pluralize(stepCount, 'step'),
    pluralize(totalPoints, 'point'),
    studentCount === null ? '' : pluralize(studentCount, 'student'),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "File upload · 2 points · 40/48 submitted"; the count is left out until known. */
export function staffStepMeta(step: StepDisplayItem, overview: AssignmentOverview): string {
  const parts = [stepTypeLabel(step), pluralize(step.points ?? 0, 'point')];
  if (
    overview.submittedByStep &&
    overview.studentCount !== null &&
    getStepSubmissionTypeName(step) !== 'None'
  ) {
    parts.push(`${overview.submittedByStep[step.id] ?? 0}/${overview.studentCount} submitted`);
  }
  return parts.join(' · ');
}

export type StepStatusVariant = 'plain' | 'active' | 'done' | 'error';

export interface StepStatusDisplay {
  label: string;
  variant: StepStatusVariant;
}

/** The status pill a student sees on a step. */
export function getStudentStepStatus(
  step: StepDisplayItem,
  isLocked: boolean,
  submission: StepSubmissionState
): StepStatusDisplay {
  if (isLocked) return { label: 'Locked', variant: 'plain' };

  const latest = getLatestAttempt(step);
  const latestStatus = latest
    ? submission.gradingTimelines[latest.id]?.status ?? latest.gradingStatus
    : null;
  if (latestStatus === 'ERROR') return { label: 'Error', variant: 'error' };

  if (step.isComplete && getStepSubmissionTypeName(step) === 'None') {
    return { label: 'Completed', variant: 'done' };
  }
  if (step.submissionStatus === 'GRADED' || step.isComplete) return { label: 'Graded', variant: 'done' };
  if (step.submissionStatus === 'SUBMITTED_FOR_REVIEW') return { label: 'Submitted', variant: 'done' };

  const richText = submission.richTextSubmissions[step.id];
  const hasDraft =
    Boolean(richText?.content?.length) ||
    Boolean(submission.plainTextSubmissions[step.id]?.trim()) ||
    Boolean(submission.codeFiles[step.id]);
  if (step.attemptsMade > 0 || hasDraft) return { label: 'In progress', variant: 'active' };

  return { label: 'Not started', variant: 'plain' };
}

export function isStepLocked(
  assignment: AssignmentResponseDto | null,
  step: StepDisplayItem,
  isEditMode = false,
  allSteps?: StepDisplayItem[]
): boolean {
  if (assignment?.stepProgressionMode !== 'SEQUENTIAL' || isEditMode) {
    return false;
  }
  if (!step.isUnlocked) {
    return true;
  }
  if (allSteps && allSteps.length > 0) {
    const idx = allSteps.findIndex((s) => s.id === step.id);
    if (idx > 0) {
      const prevStep = allSteps[idx - 1];
      const prevMinScore =
        prevStep?.min_score ??
        (prevStep as unknown as { minScore?: number | null })?.minScore ??
        null;
      const prevAttempts =
        prevStep?.attempts?.length ?? prevStep?.attemptsMade ?? 0;
      const prevReachedMax =
        prevStep?.max_attempts != null && prevAttempts >= prevStep.max_attempts;
      const prevPassed =
        prevMinScore != null &&
        prevMinScore > 0 &&
        prevStep?.grade !== null &&
        prevStep?.grade !== undefined &&
        prevStep.grade >= prevMinScore;
      // Same rule as the server: passing score reached or every attempt used
      const prevSatisfied = Boolean(prevStep?.isComplete) || prevPassed || prevReachedMax;
      if (!prevSatisfied) {
        return true;
      }
    }
  }
  return false;
}

export function countCompletedSteps(steps: StepDisplayItem[]): number {
  return steps.filter((s) => s.isComplete).length;
}

export function calculateTotalPoints(steps: StepDisplayItem[]): { earned: number; total: number } {
  let earned = 0;
  let total = 0;

  for (const step of steps) {
    const stepMax = step.points ?? 0;
    total += stepMax;

    if (step.grade !== null && step.grade !== undefined) {
      earned += step.grade;
    } else if (
      step.isComplete &&
      (step.gradingType?.type === 'NONE' || getStepSubmissionTypeName(step) === 'None')
    ) {
      earned += stepMax;
    }
  }

  return { earned, total };
}

export function isTipTapJson(content?: string | null): boolean {
  if (!content) return false;
  const trimmed = content.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
  try {
    const parsed = JSON.parse(trimmed);
    return Boolean(parsed && typeof parsed === 'object' && parsed.type === 'doc');
  } catch {
    return false;
  }
}

export function getStepSubmissionTypeName(step: StepDisplayItem): SubmissionTypeEnum {
  const typeStr = step.submissionType?.type?.toLowerCase();
  if (typeStr === 'richtext') return 'RichText';
  if (typeStr === 'plaintext') return 'PlainText';
  if (typeStr === 'none') return 'None';
  if (typeStr === 'fileupload') return 'FileUpload';
  if (typeStr === 'file') return 'File';

  // Fallback by ID if type relation is unpopulated:
  // 1 = None, 2 = FileUpload, 3 = PlainText, 4 = RichText
  const subId =
    step.submissionType?.id ??
    (step as unknown as { submission_type_id?: number }).submission_type_id;
  if (subId === 1) return 'None';
  if (subId === 2) return 'FileUpload';
  if (subId === 3) return 'PlainText';
  if (subId === 4) return 'RichText';

  return 'FileUpload';
}

/** State and actions the Create Step modal renders from (see useCreateStepForm). */
export interface CreateStepFormState {
  title: string;
  setTitle: Dispatch<SetStateAction<string>>;
  order: number;
  points: number;
  setPoints: Dispatch<SetStateAction<number>>;
  minScore: number | null;
  setMinScore: Dispatch<SetStateAction<number | null>>;
  limitAttempts: boolean;
  setLimitAttempts: Dispatch<SetStateAction<boolean>>;
  maxAttempts: number;
  setMaxAttempts: Dispatch<SetStateAction<number>>;
  /** Largest upload a student may submit, in MB (file upload steps only). */
  maxUploadMb: number;
  setMaxUploadMb: Dispatch<SetStateAction<number>>;
  /** Platform-wide upload maximum, or null if it couldn't be loaded. */
  platformMaxUploadMb: number | null;
  isFileUpload: boolean;
  submissionTypes: SubmissionTypeResponseDto[];
  gradingTypes: GradingTypeResponseDto[];
  submissionTypeId: number | null;
  setSubmissionTypeId: Dispatch<SetStateAction<number | null>>;
  gradingTypeId: number | null;
  setGradingTypeId: Dispatch<SetStateAction<number | null>>;
  completionCriterion: StepCompletionCriterion;
  setCompletionCriterion: Dispatch<SetStateAction<StepCompletionCriterion>>;
  unlockedAttempts: number;
  setUnlockedAttempts: Dispatch<SetStateAction<number>>;
  contentType: StepContentType;
  setContentType: Dispatch<SetStateAction<StepContentType>>;
  richTextJson: JSONContent | null;
  setRichTextJson: Dispatch<SetStateAction<JSONContent | null>>;
  htmlContent: string;
  setHtmlContent: Dispatch<SetStateAction<string>>;
  uploadedHtmlFileName: string | null;
  setUploadedHtmlFileName: Dispatch<SetStateAction<string | null>>;
  showRawHtmlTextarea: boolean;
  setShowRawHtmlTextarea: Dispatch<SetStateAction<boolean>>;
  autogradeFile: File | null;
  setAutogradeFile: Dispatch<SetStateAction<File | null>>;
  /** Autograded steps: null means the app default config. */
  graderConfigId: number | null;
  setGraderConfigId: Dispatch<SetStateAction<number | null>>;
  buildCommand: string;
  setBuildCommand: Dispatch<SetStateAction<string>>;
  graderConfigOptions: GraderConfigOption[];
  isAutograde: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  handleHtmlFileUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  clearHtmlFile: () => void;
  handleSubmit: (e: SubmitEvent<HTMLFormElement>) => void;
  handleSaveAsDraft: () => Promise<void>;
}

/** An assignment attachment with the links the page opens it by. */
export interface AttachmentItem {
  id: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Images and PDFs open in the browser; the rest download. */
  isInline: boolean;
  createdAt: string;
  viewUrl: string;
  downloadUrl: string;
}

export interface AttachmentsState {
  items: AttachmentItem[];
  loading: boolean;
  error: string | null;
  /** Names of files still uploading. */
  uploadingNames: string[];
  removingId: number | null;
}

/** "120 KB", "2.1 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
