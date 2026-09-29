import type { ChangeEvent, Dispatch, SetStateAction, SubmitEvent } from 'react';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type {
  StepResponseDto,
  StepContentType,
  StepCompletionCriterion,
} from '@/lib/api/steps.api';
import type {
  SubmissionTypeEnum,
  SubmissionTypeResponseDto,
} from '@/lib/api/submission-type.api';
import type { GradingTypeResponseDto } from '@/lib/api/grading-type.api';
import type { JSONContent } from '@/app/components/rich-text';

export interface StepAttemptItem {
  id: number;
  attemptNumber: number;
  status: 'GRADED' | 'SUBMITTED_FOR_REVIEW';
  submittedAt: string;
  grade?: number | null;
  content?: string | null;
  feedbackHtml?: string | null;
}

export type StepSubmissionStatus = 'IN_PROGRESS' | 'SUBMITTED_FOR_REVIEW' | 'GRADED';

export interface StepDisplayItem extends StepResponseDto {
  title?: string;
  isComplete: boolean;
  isUnlocked: boolean;
  attemptsMade: number;
  submissionStatus?: StepSubmissionStatus;
  grade?: number | null;
  attempts?: StepAttemptItem[];
}

export interface StepEditDraft {
  title: string;
  points: number;
  min_score: number | null;
  limitAttempts: boolean;
  max_attempts: number | null;
  step_html: string;
  contentType: StepContentType;
  step_json: JSONContent | null;
}

export const DEFAULT_STEP_EDIT_DRAFT: StepEditDraft = {
  title: '',
  points: 10,
  min_score: 0,
  limitAttempts: false,
  max_attempts: 3,
  step_html: '',
  contentType: 'RICH_TEXT',
  step_json: null,
};

export interface StepFeedback {
  success: boolean;
  message: string;
}

/** Per-step submission drafts, status and actions shared by every role's assignment view. */
export interface StepSubmissionState {
  feedbacks: Record<number, StepFeedback>;
  richTextSubmissions: Record<number, JSONContent>;
  plainTextSubmissions: Record<number, string>;
  codeFiles: Record<number, File | null>;
  submittingStepId: number | null;
  onRichTextChange: (stepId: number, json: JSONContent) => void;
  onPlainTextChange: (stepId: number, text: string) => void;
  onFileSelect: (stepId: number, file: File | null) => void;
  onSubmitRichText: (step: StepDisplayItem, isTestOnly?: boolean) => void;
  onSubmitPlainText: (step: StepDisplayItem, isTestOnly?: boolean) => void;
  onSubmitFile: (step: StepDisplayItem, isTestOnly?: boolean) => void;
}

/** Props shared by the teacher, TA and student assignment views. */
export interface BaseAssignmentViewProps {
  assignment: AssignmentResponseDto | null;
  steps: StepDisplayItem[];
  loading: boolean;
  expandedStepIds: Set<number>;
  onToggleStep: (step: StepDisplayItem) => void;
  submission: StepSubmissionState;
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
        prevStep?.grade !== null &&
        prevStep?.grade !== undefined &&
        (prevMinScore != null && prevMinScore > 0
          ? prevStep.grade >= prevMinScore
          : true);
      const prevSatisfied =
        prevMinScore != null && prevMinScore > 0
          ? prevPassed || prevReachedMax
          : prevStep?.isComplete;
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
  if (typeStr === 'fileupload' || typeStr === 'file') return 'FileUpload';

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
  isAutograde: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  handleHtmlFileUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  clearHtmlFile: () => void;
  handleSubmit: (e: SubmitEvent<HTMLFormElement>) => void;
}
