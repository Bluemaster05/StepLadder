import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import type { StepResponseDto, StepContentType } from '@/lib/api/steps.api';
import type { SubmissionTypeEnum } from '@/lib/api/submission-type.api';
import type { JSONContent } from '@/app/components/rich-text';

export interface StepDisplayItem extends StepResponseDto {
  title?: string;
  isComplete: boolean;
  isUnlocked: boolean;
  attemptsMade: number;
}

export interface StepEditDraft {
  title: string;
  points: number;
  limitAttempts: boolean;
  max_attempts: number | null;
  step_html: string;
  contentType: StepContentType;
  step_json: JSONContent | null;
}

export const DEFAULT_STEP_EDIT_DRAFT: StepEditDraft = {
  title: '',
  points: 10,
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
  isEditMode = false
): boolean {
  return (
    assignment?.stepProgressionMode === 'SEQUENTIAL' &&
    !step.isUnlocked &&
    !isEditMode
  );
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
