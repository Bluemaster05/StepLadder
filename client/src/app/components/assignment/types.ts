import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type {
  StepResponseDto,
  StepProgressEntryDto,
} from '@/lib/api/steps.api';
import type {
  SubmissionTypeEnum,
  SubmissionTypeResponseDto,
} from '@/lib/api/submission-type.api';
import type { GradingTypeResponseDto } from '@/lib/api/grading-type.api';
import type { JSONContent } from '@/app/components/rich-text';
import {
  contentDraftFrom,
  isRichTextEmpty,
  type ContentDraft,
} from '@/app/components/content-editor';
import type { GradingStatus, GradingTimeline } from '@/app/components/grading-status/types';
import type { GradeOverride } from '@/app/components/grade-override';
import type { AttemptOverride } from '@/app/components/student-override';
import { keptAttempt, type StepGradePolicy } from '@/lib/gradePolicy';
import { MAX_STEP_WAIT_MINUTES } from './stepTiming';
import type { GraderConfigOption, StepGraderState } from '@/app/components/grader-configs/types';
import type { GradingRunGroupDto } from '@/lib/api/grading-runs.api';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import type { StepGraderBuildDto } from '@/lib/api/grader-images.api';

export interface StepAttemptItem {
  id: number;
  attemptNumber: number;
  status: 'GRADED' | 'SUBMITTED_FOR_REVIEW';
  gradingStatus: GradingStatus;
  isOnHold: boolean;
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
  /** The grade that counts: the teacher's override, or the one the step keeps. */
  grade?: number | null;
  gradeOverride?: GradeOverride | null;
  attemptOverride?: AttemptOverride | null;
  /** When the resubmission cooldown lets the student submit again; null when it isn't holding them. */
  cooldownEndsAt?: string | null;
  attempts?: StepAttemptItem[];
}

/** Total attempts allowed for the student on a step, including any granted extra attempts. */
export function effectiveStepMaxAttempts(
  step: Pick<StepDisplayItem, 'max_attempts' | 'attemptOverride'>
): number | null {
  return step.attemptOverride?.effectiveMaxAttempts ?? step.max_attempts ?? null;
}

/** The per-student progress fields of a step, from a step progress entry. */
export function stepProgressFields(entry: StepProgressEntryDto | undefined) {
  return {
    attemptsMade: entry?.attemptsMade ?? 0,
    submissionStatus: entry?.submissionStatus ?? 'IN_PROGRESS',
    gradingStatus: entry?.gradingStatus ?? null,
    grade: entry?.grade ?? null,
    gradeOverride: entry?.gradeOverride ?? null,
    attemptOverride: entry?.attemptOverride ?? null,
    cooldownEndsAt: entry?.cooldownEndsAt ?? null,
    attempts: entry?.attempts ?? [],
  } satisfies Partial<StepDisplayItem>;
}

export function timelineFromAttempt(attempt: StepAttemptItem): GradingTimeline {
  return {
    status: attempt.gradingStatus,
    errorReason: attempt.gradingError ?? null,
    submittedAt: attempt.submittedAt,
    isOnHold: attempt.isOnHold,
    queuedAt: attempt.gradingQueuedAt ?? null,
    startedAt: attempt.gradingStartedAt ?? null,
    finishedAt: attempt.gradingFinishedAt ?? null,
    queuePosition: null,
  };
}

export function getLatestAttempt(step: StepDisplayItem): StepAttemptItem | null {
  if (!step.attempts || step.attempts.length === 0) return null;
  return step.attempts.reduce((latest, a) =>
    a.attemptNumber > latest.attemptNumber ? a : latest
  );
}

/** The attempt whose grade the step keeps, under its grade policy. */
export function getKeptAttempt(step: StepDisplayItem): StepAttemptItem | null {
  const inOrder = [...(step.attempts ?? [])].sort((a, b) => a.attemptNumber - b.attemptNumber);
  return keptAttempt(inOrder, step.gradePolicy);
}

/** Upload limit a new file upload step starts with (matches the server default). */
export const DEFAULT_STEP_MAX_UPLOAD_MB = 50;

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
  /** The submit actions resolve to whether the answer was sent. */
  onSubmitRichText: (step: StepDisplayItem) => Promise<boolean>;
  onSubmitPlainText: (step: StepDisplayItem) => Promise<boolean>;
  onSubmitFile: (step: StepDisplayItem) => Promise<boolean>;
}

/** Props shared by the teacher, TA and student assignment views. */
export interface BaseAssignmentViewProps {
  assignment: AssignmentResponseDto | null;
  steps: StepDisplayItem[];
  loading: boolean;
  /** Why the steps couldn't be loaded */
  loadError: string | null;
  onRetry: () => void;
  expandedStepIds: Set<number>;
  onToggleStep: (step: StepDisplayItem) => void;
  submission: StepSubmissionState;
  /** Null until the browser's date is known */
  today: Date | null;
  /** Files and links attached to the whole assignment. */
  attachments: AttachmentsState;
  /** Files and links attached to one step. */
  stepAttachments: (stepId: number) => AttachmentsState;
  /** Opens the files inside a submitted zip. */
  onBrowseFiles?: BrowseSubmissionFiles;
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
  /** The numbers above aren't known yet */
  isLoading?: boolean;
}

export const EMPTY_ASSIGNMENT_OVERVIEW: AssignmentOverview = {
  studentCount: null,
  completed: 0,
  inProgress: 0,
  notStarted: 0,
  submittedByStep: null,
  runs: [],
};

/** How grading stands per step, most recently graded first. */
export function toStepRunSummaries(groups: GradingRunGroupDto[]): StepRunSummary[] {
  return groups.flatMap(({ stepId, stepOrder, active, failed, total }) => {
    if (stepId === null || stepOrder === null) return [];
    let status: StepRunStatus = 'completed';
    if (active > 0) status = 'running';
    else if (failed > 0) status = 'needs-retry';
    return [{ stepId, stepOrder, status, processed: total - active, total }];
  });
}

export function formatStepNumber(order: number): string {
  return String(order);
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
  if (step.gradingType?.type === 'CHECKOFF') return 'Checkoff';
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

/** Whether students can no longer hand in work. The server decides, so its clock is the one that counts. */
export function isAssignmentClosed(assignment: AssignmentResponseDto | null): boolean {
  return assignment?.acceptsSubmissions === false && opensAt(assignment) === null;
}

/** When the assignment opens to students, or null once it has. Drafts can have one too. */
export function opensAt(assignment: AssignmentResponseDto | null): string | null {
  return assignment?.isOpen === false ? (assignment.open_date ?? null) : null;
}

/** The line under the due date about handing work in late, or null when there is nothing to say. */
export function closingNote(assignment: AssignmentResponseDto | null): string | null {
  if (!assignment) return null;
  if (isAssignmentClosed(assignment)) return 'Closed to submissions';
  return assignment.due_date && assignment.allowLateSubmissions ? 'Late submissions accepted' : null;
}

/** The status pill a student sees on a step. */
export function getStudentStepStatus(
  step: StepDisplayItem,
  isLocked: boolean,
  submission: StepSubmissionState,
  isClosed = false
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

  if (isClosed) return { label: 'Closed', variant: 'plain' };

  const richText = submission.richTextSubmissions[step.id];
  const hasDraft =
    !isRichTextEmpty(richText ?? null) ||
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
      const prevMax = prevStep ? effectiveStepMaxAttempts(prevStep) : null;
      const prevReachedMax = prevMax != null && prevAttempts >= prevMax;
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

/**
 * What a student has to do to open a locked step: finish the one before it. Mirrors the
 * server's step-completion rule, but never says more than a student can act on.
 */
export function unlockRule(previous: StepDisplayItem): string {
  const name = `Step ${formatStepNumber(previous.order)}`;
  const needed = scoreToFinish(previous);
  let rule = `Complete ${name}`;
  if (!isReadOnlyStep(previous)) {
    if (needed !== null) rule = `Score at least ${needed}/${previous.points ?? 0} on ${name}`;
    else if (previous.completionCriterion === 'MANUAL_CHECKOFF') rule = `Receive a grade on ${name}`;
    const maxAttempts = effectiveStepMaxAttempts(previous);
    if (maxAttempts != null) {
      rule += maxAttempts === 1 ? ' or use your only attempt' : ` or use all ${maxAttempts} attempts`;
    }
  }
  return `${rule} to unlock`;
}

/** Whether a step takes nothing the student hands in, so they mark it complete themselves. */
export function isReadOnlyStep(step: StepDisplayItem): boolean {
  return getStepSubmissionTypeName(step) === 'None' || step.gradingType?.type === 'NONE';
}

/** The step a student should work on next: open, not finished, and not waiting on a grader. */
export function nextStepToDo(
  assignment: AssignmentResponseDto | null,
  steps: StepDisplayItem[]
): StepDisplayItem | null {
  return (
    steps.find(
      (step) =>
        !step.isComplete &&
        step.submissionStatus !== 'SUBMITTED_FOR_REVIEW' &&
        !isStepLocked(assignment, step, false, steps)
    ) ?? null
  );
}

/**
 * The score that finishes a step, when a score is what it takes: full marks, or its passing
 * score. Null when it is finished some other way (see the server's step-completion rule).
 */
export function scoreToFinish(step: StepDisplayItem): number | null {
  if (step.completionCriterion === 'FULL_POINTS') return step.points ?? 0;
  return step.min_score != null && step.min_score > 0 ? step.min_score : null;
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

/** The sections of the step editor, in tab order. */
export type StepEditorTab = 'basics' | 'scoring' | 'instructions' | 'grading-notes' | 'attachments';

export const STEP_EDITOR_TABS: { id: StepEditorTab; label: string }[] = [
  { id: 'basics', label: 'Basics' },
  { id: 'scoring', label: 'Points and attempts' },
  { id: 'instructions', label: 'Instructions' },
  { id: 'grading-notes', label: 'Grading notes' },
  { id: 'attachments', label: 'Files and links' },
];

/** Something a step still needs before it can be published, and the tab it is set on. */
export interface StepMissingPart {
  tab: StepEditorTab;
  label: string;
}

/** What `missingStepParts` checks. Fields a caller can't know are left out. */
export interface StepCompletenessInput {
  title: string;
  submissionTypeId?: number | null;
  gradingTypeId?: number | null;
  isAutograde: boolean;
  hasTestSuite: boolean;
  /** Students hand in nothing, so there is nothing to grade automatically */
  isNoSubmission?: boolean;
  isFileUpload?: boolean;
  maxUploadMb?: number;
  platformMaxUploadMb?: number | null;
  points?: number;
  minScore?: number | null;
  limitAttempts?: boolean;
  maxAttempts?: number;
  resubmitCooldownMinutes?: number | null;
  gradingDelayMinutes?: number | null;
  hasInstructions: boolean;
}

/** Longest step title, and largest points, score or attempt count (matches the server). */
export const MAX_STEP_TITLE_LENGTH = 255;
export const MAX_STEP_NUMBER = 100_000;

function isStepNumber(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_STEP_NUMBER;
}

function isStepWait(minutes: number | null | undefined): boolean {
  return minutes == null || (Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_STEP_WAIT_MINUTES);
}

/**
 * What a step still needs before students can see it. Grading notes and attachments are
 * optional. Empty when the step is ready to publish.
 */
export function missingStepParts(input: StepCompletenessInput): StepMissingPart[] {
  const missing: StepMissingPart[] = [];
  const add = (tab: StepEditorTab, label: string) => missing.push({ tab, label });

  if (!input.title.trim()) add('basics', 'Title');
  if (input.submissionTypeId === null || (input.isAutograde && input.isNoSubmission)) add('basics', 'What students submit');
  if (input.gradingTypeId === null) add('basics', 'How it is graded');
  if (input.isAutograde && !input.hasTestSuite) add('basics', 'Test suite (.zip)');
  if (
    input.isFileUpload &&
    input.maxUploadMb !== undefined &&
    (!(input.maxUploadMb >= 1) ||
      (input.platformMaxUploadMb != null && input.maxUploadMb > input.platformMaxUploadMb))
  ) {
    add('basics', 'Max upload size');
  }

  if (input.points !== undefined && !isStepNumber(input.points)) add('scoring', 'Points');
  if (
    input.points !== undefined &&
    input.minScore != null &&
    (!isStepNumber(input.minScore) || input.minScore > input.points)
  ) {
    add('scoring', 'Passing score');
  }
  const attempts = input.maxAttempts ?? 0;
  if (input.limitAttempts && !(isStepNumber(attempts) && attempts >= 1)) add('scoring', 'Attempt limit');
  if (!isStepWait(input.resubmitCooldownMinutes)) add('scoring', 'Resubmission cooldown');
  if (!isStepWait(input.gradingDelayMinutes)) add('scoring', 'Grading delay');

  if (!input.hasInstructions) add('instructions', 'Instructions');
  return missing;
}

/** What a saved step still needs, from what the steps list knows about it. */
export function missingPartsOfStep(step: StepResponseDto): StepMissingPart[] {
  const instructions = step.contentType === 'HTML' ? step.step_html : step.step_rich_text;
  const hasInstructions =
    step.contentType === 'HTML'
      ? Boolean(instructions?.trim())
      : !isRichTextEmpty(instructions ? contentDraftFrom('RICH_TEXT', instructions).richText : null);
  return missingStepParts({
    title: step.title ?? '',
    isAutograde: step.gradingType?.type === 'AUTOGRADE',
    hasTestSuite: Boolean(step.gradingFileName),
    hasInstructions,
  });
}

/** State and actions the step editor modal renders from (see useStepEditorForm). */
export interface StepEditorFormState {
  /** The saved step, or null until the first save. */
  stepId: number | null;
  /** Whether the saved step is a draft (a step not saved yet will be one). */
  isDraft: boolean;
  order: number;
  activeTab: StepEditorTab;
  setActiveTab: (tab: StepEditorTab) => void;

  title: string;
  setTitle: (title: string) => void;
  submissionTypes: SubmissionTypeResponseDto[];
  gradingTypes: GradingTypeResponseDto[];
  submissionTypeId: number | null;
  setSubmissionTypeId: (id: number) => void;
  gradingTypeId: number | null;
  setGradingTypeId: (id: number) => void;
  isAutograde: boolean;
  isUngraded: boolean;
  isFileUpload: boolean;
  /** A new test suite chosen to upload on the next save. */
  autogradeFile: File | null;
  setAutogradeFile: (file: File | null) => void;
  /** A file inside the saved test suite was changed outside this form. */
  onTestSuiteChanged: (step: StepResponseDto) => void;
  /** The test suite the saved step already has. */
  savedGradingFileName: string | null;
  /** Autograded steps: null means the app default config. */
  graderConfigId: number | null;
  setGraderConfigId: (id: number | null) => void;
  graderConfigOptions: GraderConfigOption[];
  buildCommand: string;
  setBuildCommand: (command: string) => void;
  /** Largest upload a student may submit, in MB (file upload steps only). */
  maxUploadMb: number;
  setMaxUploadMb: (mb: number) => void;
  /** Platform-wide upload maximum, or null if it couldn't be loaded. */
  platformMaxUploadMb: number | null;
  /** A saved autograded step's grader image, when its config builds one. */
  graderBuild: StepGraderBuildDto | null;
  /** How the saved step's grader stands with the grader check. */
  graderState: StepGraderState | null;
  /** Student code runs in the grader's container, where it can change its own score. */
  singleContainer: boolean;
  setSingleContainer: (on: boolean) => void;
  /** The test suite, config or build command differs from the saved step's. */
  isGraderChanged: boolean;

  points: number;
  setPoints: (points: number) => void;
  minScore: number | null;
  setMinScore: (score: number | null) => void;
  limitAttempts: boolean;
  setLimitAttempts: (limit: boolean) => void;
  maxAttempts: number;
  setMaxAttempts: (attempts: number) => void;
  /** Which grade counts when a student submits more than once. */
  gradePolicy: StepGradePolicy;
  setGradePolicy: (policy: StepGradePolicy) => void;

  /** How long after submitting a student waits before submitting again; null for no wait. */
  resubmitCooldownMinutes: number | null;
  setResubmitCooldownMinutes: (minutes: number | null) => void;
  /** Autograded steps: how long a submission waits before it is queued; null for no wait. */
  gradingDelayMinutes: number | null;
  setGradingDelayMinutes: (minutes: number | null) => void;

  /** Compare students' submissions with each other. */
  checkSimilarity: boolean;
  setCheckSimilarity: (check: boolean) => void;
  /** Share of the class above which shared work is starter code; null for the default. */
  boilerplatePercent: number | null;
  setBoilerplatePercent: (percent: number | null) => void;
  /** How similar two submissions must be to be flagged; null for the default. */
  thresholdPercent: number | null;
  setThresholdPercent: (percent: number | null) => void;
  /** False for steps nobody submits anything to. */
  hasSubmissions: boolean;

  instructions: ContentDraft;
  setInstructions: (draft: ContentDraft) => void;
  gradingNotes: ContentDraft;
  setGradingNotes: (draft: ContentDraft) => void;

  /** What the step still needs before it can be published. */
  missing: StepMissingPart[];
  isDirty: boolean;
  isSaving: boolean;
  /** Which save is running. */
  savingAs: 'draft' | 'publish' | null;
  errorMessage: string | null;
  lastSavedAt: Date | null;

  /** Saves as a draft (creating the step if needed); resolves to the step id, or null on failure. */
  saveDraft: () => Promise<number | null>;
  /** Saves and publishes (or saves a published step), then closes. Only when nothing is missing. */
  publish: () => Promise<void>;

  /** Closes, or asks first when there are unsaved changes. */
  requestClose: () => void;
  isConfirmingClose: boolean;
  cancelClose: () => void;
  discardAndClose: () => void;
  /** Keeps a published step published; see useStepEditorForm. */
  saveAndClose: () => Promise<void>;
}

/** A file or link attached to an assignment or one of its steps, with the URLs the page opens it by. */
export interface AttachmentItem {
  id: number;
  /** The step it belongs to, or null for the whole assignment. */
  stepId: number | null;
  kind: 'FILE' | 'LINK';
  /** A file's name, or a link's title. */
  fileName: string;
  /** Links only. */
  url: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  /** Images and PDFs open in the browser; the rest download. */
  isInline: boolean;
  createdAt: string;
  /** Opens the file, or the link's address. */
  viewUrl: string;
  /** Files only. */
  downloadUrl: string | null;
}

/** The attachments of one place: the assignment itself, or one step. */
export interface AttachmentsState {
  items: AttachmentItem[];
  loading: boolean;
  error: string | null;
  /** Names of files still uploading. */
  uploadingNames: string[];
  removingId: number | null;
  isAddingLink: boolean;
}

/** "120 KB", "2.1 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
