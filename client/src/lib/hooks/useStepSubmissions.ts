'use client';

import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getStepProgress } from '@/lib/api/steps.api';
import { createSubmission } from '@/lib/api/submissions.api';
import type { JSONContent } from '@/app/components/rich-text';
import {
  stepProgressFields,
  type StepDisplayItem,
  type StepFeedback,
  type StepSubmissionState,
} from '@/app/components/assignment/types';
import { isAutogradeActive } from '@/app/components/grading-status/types';
import { useGradingStatusPolling } from './useGradingStatusPolling';

const BYTES_PER_MB = 1024 * 1024;

/**
 * Per-step submission drafts and submit actions (rich text, plain text, file upload),
 * plus live grading status for attempts that are being autograded.
 * Shared by the teacher, TA and student assignment pages.
 */
export function useStepSubmissions(
  assignmentId: number,
  assignment: AssignmentResponseDto | null,
  steps: StepDisplayItem[],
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

  const isSequential = assignment?.stepProgressionMode === 'SEQUENTIAL';

  // Re-read step progress without a full reload, so expanded steps and drafts are kept
  const refreshProgress = useCallback(async () => {
    const progRes = await getStepProgress(assignmentId);
    if (!progRes.success || !progRes.data) return;
    const entries = progRes.data.steps ?? [];
    setSteps((prev) =>
      prev.map((s) => {
        const entry = entries.find((p) => p.stepId === s.id);
        if (!entry) return s;
        return {
          ...s,
          isComplete: entry.isComplete,
          isUnlocked: isSequential ? entry.isUnlocked : true,
          ...stepProgressFields(entry),
        };
      })
    );
  }, [assignmentId, isSequential, setSteps]);

  const autogradingIds = useMemo(
    () =>
      steps.flatMap((s) =>
        (s.attempts ?? [])
          .filter((a) => isAutogradeActive(a.gradingStatus))
          .map((a) => a.id)
      ),
    [steps]
  );

  // When a job finishes, pull in the grade, feedback and any newly unlocked steps
  const { timelines: gradingTimelines, clockOffsetMs: gradingClockOffsetMs } =
    useGradingStatusPolling(autogradingIds, () => {
      // The pill already shows the final status; the next reload or poll picks up the rest
      refreshProgress().catch((err) => console.error('Failed to refresh step progress:', err));
    });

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
    // Catch a too-large file before uploading it (the server enforces the same limit)
    const maxUploadMb = steps.find((s) => s.id === stepId)?.maxUploadMb;
    if (file && maxUploadMb != null && file.size > maxUploadMb * BYTES_PER_MB) {
      setCodeFiles((prev) => ({ ...prev, [stepId]: null }));
      setFeedbacks((prev) => ({
        ...prev,
        [stepId]: {
          success: false,
          message: `${file.name} is ${(file.size / BYTES_PER_MB).toFixed(1)} MB. This step accepts uploads of at most ${maxUploadMb} MB.`,
        },
      }));
      return;
    }
    setCodeFiles((prev) => ({ ...prev, [stepId]: file }));
    setFeedbacks((prev) => {
      const next = { ...prev };
      delete next[stepId];
      return next;
    });
  };

  const handleSubmitRichText = async (step: StepDisplayItem) => {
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
        content: JSON.stringify(jsonContent),
      });

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isCheckoff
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

  const handleSubmitPlainText = async (step: StepDisplayItem) => {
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
        content: text,
      });

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isCheckoff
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

  const handleSubmitStep = async (step: StepDisplayItem) => {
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
          content: isCheckoff ? 'CHECKOFF_REQUEST' : 'OFFICIAL_SUBMISSION',
        },
        file,
      );

      if (res.success) {
        setFeedbacks((prev) => ({
          ...prev,
          [step.id]: {
            success: true,
            message: isCheckoff
              ? 'Checkoff request submitted successfully! An instructor will review your work.'
              : 'Step submitted successfully! Your submission is being evaluated.',
          },
        }));

        // Refresh progress so the new attempt (and its grading status) shows up
        await refreshProgress();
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
    gradingTimelines,
    gradingClockOffsetMs,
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
