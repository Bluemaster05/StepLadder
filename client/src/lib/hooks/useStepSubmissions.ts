'use client';

import { useState, type Dispatch, type SetStateAction } from 'react';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getStepProgress } from '@/lib/api/steps.api';
import { createSubmission } from '@/lib/api/submissions.api';
import type { JSONContent } from '@/app/components/rich-text';
import type {
  StepDisplayItem,
  StepFeedback,
  StepSubmissionState,
} from '@/app/components/assignment/types';

/**
 * Per-step submission drafts and submit actions (rich text, plain text, file upload).
 * Shared by the teacher, TA and student assignment pages.
 */
export function useStepSubmissions(
  assignmentId: number,
  assignment: AssignmentResponseDto | null,
  setSteps: Dispatch<SetStateAction<StepDisplayItem[]>>,
  reload: () => Promise<void>
): StepSubmissionState {
  // Per-step file selection for testing/submitting
  const [codeFiles, setCodeFiles] = useState<Record<number, File | null>>({});
  const [submittingStepId, setSubmittingStepId] = useState<number | null>(null);
  const [feedbacks, setFeedbacks] = useState<
    Record<number, StepFeedback>
  >({});

  // Per-step rich text submission drafts (JSONContent)
  const [richTextSubmissions, setRichTextSubmissions] = useState<Record<number, JSONContent>>({});
  // Per-step plain text submission drafts
  const [plainTextSubmissions, setPlainTextSubmissions] = useState<Record<number, string>>({});

  const handleRichTextChange = (stepId: number, json: JSONContent) => {
    setRichTextSubmissions((prev) => ({
      ...prev,
      [stepId]: json,
    }));
  };

  const handlePlainTextChange = (stepId: number, text: string) => {
    setPlainTextSubmissions((prev) => ({
      ...prev,
      [stepId]: text,
    }));
  };

  const handleFileSelect = (stepId: number, file: File | null) => {
    setCodeFiles((prev) => ({ ...prev, [stepId]: file }));
    setFeedbacks((prev) => {
      const next = { ...prev };
      delete next[stepId];
      return next;
    });
  };

  const handleSubmitRichText = async (step: StepDisplayItem, isTestOnly = false) => {
    const jsonContent = richTextSubmissions[step.id];
    if (!jsonContent || !jsonContent.content || jsonContent.content.length === 0) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Please enter content for your rich text submission.',
        },
      }));
      return;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      setFeedbacks((prev) => {
        const next = { ...prev };
        delete next[step.id];
        return next;
      });

      const res = await createSubmission({
        step_id: step.id,
        content: isTestOnly ? 'TEST_RUN' : JSON.stringify(jsonContent),
      });

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isTestOnly
              ? 'Test execution completed successfully!'
              : isCheckoff
                ? 'Checkoff request submitted successfully! An instructor will review your work.'
                : 'Rich text submission sent successfully!',
          },
        }));
        await reload();
      } else {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: false,
            message: res.error?.message ?? 'Failed to submit rich text solution.',
          },
        }));
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while submitting.';
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message,
        },
      }));
    } finally {
      setSubmittingStepId(null);
    }
  };

  const handleSubmitPlainText = async (step: StepDisplayItem, isTestOnly = false) => {
    const text = plainTextSubmissions[step.id]?.trim();
    if (!text) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Please enter content for your plain text submission.',
        },
      }));
      return;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      setFeedbacks((prev) => {
        const next = { ...prev };
        delete next[step.id];
        return next;
      });

      const res = await createSubmission({
        step_id: step.id,
        content: isTestOnly ? 'TEST_RUN' : text,
      });

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isTestOnly
              ? 'Test execution completed successfully!'
              : isCheckoff
                ? 'Checkoff request submitted successfully! An instructor will review your work.'
                : 'Plain text submission sent successfully!',
          },
        }));
        await reload();
      } else {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: false,
            message: res.error?.message ?? 'Failed to submit plain text solution.',
          },
        }));
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while submitting.';
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message,
        },
      }));
    } finally {
      setSubmittingStepId(null);
    }
  };

  const handleSubmitStep = async (step: StepDisplayItem, isTestOnly = false) => {
    const file = codeFiles[step.id];
    if (!file) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Please select a code file first.',
        },
      }));
      return;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      setFeedbacks((prev) => {
        const next = { ...prev };
        delete next[step.id];
        return next;
      });

      const res = await createSubmission(
        {
          step_id: step.id,
          content: isTestOnly
            ? 'TEST_RUN'
            : isCheckoff
              ? 'CHECKOFF_REQUEST'
              : 'OFFICIAL_SUBMISSION',
        },
        file,
      );

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isTestOnly
              ? 'Test execution completed successfully!'
              : isCheckoff
                ? 'Checkoff request submitted successfully! An instructor will review your work.'
                : 'Step submitted successfully! Your submission is being evaluated.',
          },
        }));

        // Refresh progress
        const progRes = await getStepProgress(assignmentId);
        if (progRes.success && progRes.data) {
          setSteps((prev) =>
            prev.map((s) => {
              const entry = progRes.data?.steps?.find((p) => p.stepId === s.id);
              return {
                ...s,
                isComplete: entry?.isComplete ?? s.isComplete,
                isUnlocked:
                  assignment?.stepProgressionMode === 'SEQUENTIAL'
                    ? entry?.isUnlocked ?? s.isUnlocked
                    : true,
                attemptsMade: entry?.attemptsMade ?? s.attemptsMade,
                submissionStatus: entry?.submissionStatus ?? s.submissionStatus,
                grade: entry?.grade !== undefined ? entry.grade : s.grade,
                attempts: entry?.attempts ?? s.attempts,
              };
            }),
          );
        }
      } else {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: false,
            message: res.error?.message ?? 'Failed to submit solution.',
          },
        }));
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'An unexpected error occurred.';
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message,
        },
      }));
    } finally {
      setSubmittingStepId(null);
    }
  };

  return {
    feedbacks,
    richTextSubmissions,
    plainTextSubmissions,
    codeFiles,
    submittingStepId,
    onRichTextChange: handleRichTextChange,
    onPlainTextChange: handlePlainTextChange,
    onFileSelect: handleFileSelect,
    onSubmitRichText: handleSubmitRichText,
    onSubmitPlainText: handleSubmitPlainText,
    onSubmitFile: handleSubmitStep,
  };
}
