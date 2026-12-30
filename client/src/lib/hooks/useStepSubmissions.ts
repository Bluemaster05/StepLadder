'use client';

import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { AssignmentResponseDto } from '@/lib/api/assignments.api';
import { getStepProgress, getSteps } from '@/lib/api/steps.api';
import { createSubmission } from '@/lib/api/submissions.api';
import type { JSONContent } from '@/app/components/rich-text';
import {
  stepProgressFields,
  type StepDisplayItem,
  type StepFeedback,
  type StepSubmissionState,
} from '@/app/components/assignment/types';
import { isRichTextEmpty } from '@/app/components/content-editor';
import { isAutogradeActive } from '@/app/components/grading-status/types';
import { useGradingStatusPolling } from './useGradingStatusPolling';
import { loadErrorMessage } from '@/lib/api/required';
import { pollWhileVisible } from '@/lib/pollWhileVisible';
import { dismissNotification, notifyError } from '@/lib/notifications';

const BYTES_PER_MB = 1024 * 1024;
const COOLDOWN_POLL_MS = 15_000;

/** One failed submit per step is shown, until it's dismissed or the step is submitted again. */
const submitKey = (stepId: number) => `submit-step-${stepId}`;

/**
 * Per-step submission drafts and submit actions (rich text, plain text, file upload),
 * plus live grading status for attempts that are being autograded.
 * Shared by the teacher, TA and student assignment pages. `onUnlocked` runs when a locked step
 * opens, for whatever else of it the server held back.
 */
export function useStepSubmissions(
  assignmentId: number,
  assignment: AssignmentResponseDto | null,
  steps: StepDisplayItem[],
  setSteps: Dispatch<SetStateAction<StepDisplayItem[]>>,
  onUnlocked?: () => void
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

  // As text, so refreshProgress stays the same until a step opens: the poll below starts over,
  // asking right away, whenever it changes
  const lockedIds = steps
    .filter((s) => !s.isUnlocked)
    .map((s) => s.id)
    .join(',');

  // Re-read step progress without a full reload, so expanded steps and drafts are kept
  const refreshProgress = useCallback(async () => {
    const progRes = await getStepProgress(assignmentId);
    if (!progRes.success || !progRes.data) return;
    const entries = progRes.data.steps ?? [];
    // Locked steps come without their instructions, so one that just opened needs them
    const isUnlocking =
      isSequential &&
      entries.some((e) => e.isUnlocked && lockedIds.split(',').includes(String(e.stepId)));
    const stepsRes = isUnlocking ? await getSteps(assignmentId) : null;
    const fresh = stepsRes?.success ? stepsRes.data : [];
    if (stepsRes?.success) onUnlocked?.();
    if (stepsRes && !stepsRes.success) notifyError(stepsRes.error.message, { key: 'unlock-step' });
    setSteps((prev) =>
      prev.map((s) => {
        const entry = entries.find((p) => p.stepId === s.id);
        if (!entry) return s;
        return {
          ...s,
          ...fresh.find((f) => f.id === s.id),
          isComplete: entry.isComplete,
          // Without its instructions it stays locked, and the next refresh tries again
          isUnlocked: isSequential ? entry.isUnlocked && (s.isUnlocked || fresh.length > 0) : true,
          ...stepProgressFields(entry),
        };
      })
    );
  }, [assignmentId, isSequential, lockedIds, setSteps, onUnlocked]);

  // An instructor may reset a cooldown while the student waits it out
  const isCoolingDown = steps.some((s) => s.cooldownEndsAt);
  useEffect(() => {
    if (!isCoolingDown) return;
    return pollWhileVisible(async () => {
      await refreshProgress().catch(() => undefined);
      return false;
    }, COOLDOWN_POLL_MS);
  }, [isCoolingDown, refreshProgress]);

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
      refreshProgress().catch(() => undefined);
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
          message: `${file.name} is ${(file.size / BYTES_PER_MB).toFixed(1)} MB (maximum ${maxUploadMb} MB).`,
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

  const handleSubmitRichText = async (step: StepDisplayItem): Promise<boolean> => {
    const jsonContent = richTextSubmissions[step.id];
    if (!jsonContent || isRichTextEmpty(jsonContent)) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Enter a response before submitting.',
        },
      }));
      return false;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      dismissNotification(submitKey(step.id));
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
              ? 'Checkoff requested. An instructor or TA will review your work.'
              : 'Submission received.',
          },
        }));
        await refreshProgress();
        return true;
      } else {
        notifyError(res.error.message, { key: submitKey(step.id) });
      }
    } catch (err: unknown) {
      notifyError(loadErrorMessage(err), { key: submitKey(step.id) });
    } finally {
      setSubmittingStepId(null);
    }
    return false;
  };

  const handleSubmitPlainText = async (step: StepDisplayItem): Promise<boolean> => {
    const text = plainTextSubmissions[step.id]?.trim();
    if (!text) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Enter a response before submitting.',
        },
      }));
      return false;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      dismissNotification(submitKey(step.id));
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
              ? 'Checkoff requested. An instructor or TA will review your work.'
              : 'Submission received.',
          },
        }));
        await refreshProgress();
        return true;
      } else {
        notifyError(res.error.message, { key: submitKey(step.id) });
      }
    } catch (err: unknown) {
      notifyError(loadErrorMessage(err), { key: submitKey(step.id) });
    } finally {
      setSubmittingStepId(null);
    }
    return false;
  };

  const handleSubmitStep = async (step: StepDisplayItem): Promise<boolean> => {
    const file = codeFiles[step.id];
    if (!file) {
      setFeedbacks((prev) => ({
        ...prev,
        [step.id]: {
          success: false,
          message: 'Please select a file first.',
        },
      }));
      return false;
    }

    const isCheckoff = step.gradingType?.type === 'CHECKOFF';

    try {
      setSubmittingStepId(step.id);
      dismissNotification(submitKey(step.id));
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
              ? 'Checkoff requested. An instructor or TA will review your work.'
              : 'Submitted for grading.',
          },
        }));

        // The next attempt starts without this one's file
        setCodeFiles((prev) => ({ ...prev, [step.id]: null }));
        // Refresh progress so the new attempt (and its grading status) shows up
        await refreshProgress();
        return true;
      } else {
        notifyError(res.error.message, { key: submitKey(step.id) });
      }
    } catch (err: unknown) {
      notifyError(loadErrorMessage(err), { key: submitKey(step.id) });
    } finally {
      setSubmittingStepId(null);
    }
    return false;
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
