'use client';

import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { updateStep, deleteStep } from '@/lib/api/steps.api';
import { getGraderLimits, listGraderConfigs } from '@/lib/api/grader-configs.api';
import { toConfigOptions, type GraderConfigOption } from '@/app/components/grader-configs/types';
import type { JSONContent } from '@/app/components/rich-text';
import {
  DEFAULT_STEP_EDIT_DRAFT,
  DEFAULT_STEP_MAX_UPLOAD_MB,
  getStepSubmissionTypeName,
  isTipTapJson,
  type StepDisplayItem,
  type StepEditDraft,
} from '@/app/components/assignment/types';

/**
 * Initializes a step edit draft from a step display item.
 */
export function initDraftFromStep(step: StepDisplayItem): StepEditDraft {
  const isHtml =
    step.contentType === 'HTML' ||
    (!step.contentType && !isTipTapJson(step.step_html));
  let initialJson: JSONContent | null = null;
  if (!isHtml && step.step_html) {
    try {
      initialJson = JSON.parse(step.step_html.trim());
    } catch {
      initialJson = null;
    }
  }
  return {
    title: step.title || `Step ${step.order}`,
    points: step.points ?? 10,
    min_score: step.min_score ?? 0,
    limitAttempts: step.max_attempts != null,
    max_attempts: step.max_attempts ?? 3,
    max_upload_mb: step.maxUploadMb ?? DEFAULT_STEP_MAX_UPLOAD_MB,
    step_html: step.step_html || '',
    contentType: isHtml ? 'HTML' : 'RICH_TEXT',
    step_json: initialJson,
    graderConfigId: step.graderConfig ?? null,
  };
}

/**
 * Teacher-only edit mode and multi-step inline editing for the assignment page.
 */
export function useStepEditing(
  steps: StepDisplayItem[],
  setSteps: Dispatch<SetStateAction<StepDisplayItem[]>>
) {
  const [isEditMode, setIsEditMode] = useState(false);
  const [editDrafts, setEditDrafts] = useState<Record<number, StepEditDraft>>({});
  const [savingStepId, setSavingStepId] = useState<number | null>(null);
  const [deletingStepId, setDeletingStepId] = useState<number | null>(null);
  const [editErrors, setEditErrors] = useState<Record<number, string | null>>({});
  const [graderConfigOptions, setGraderConfigOptions] = useState<GraderConfigOption[]>([]);
  const [platformMaxUploadMb, setPlatformMaxUploadMb] = useState<number | null>(null);

  // Choices for autograded steps' grader config, loaded once edit mode is on
  useEffect(() => {
    if (!isEditMode) return;
    let cancelled = false;
    listGraderConfigs()
      .then((res) => {
        if (!cancelled && res.success) setGraderConfigOptions(toConfigOptions(res.data));
      })
      .catch(() => undefined);
    // Platform upload maximum, for the upload limit hint (the server enforces it)
    getGraderLimits()
      .then((res) => {
        if (!cancelled && res.success) setPlatformMaxUploadMb(res.data.maxUploadMb);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isEditMode]);

  const toggleEditMode = () => {
    setIsEditMode((prev) => {
      const next = !prev;
      if (next) {
        // Entering edit mode: initialize drafts for all steps without changing expansion state
        const initialDrafts: Record<number, StepEditDraft> = {};
        for (const s of steps) {
          initialDrafts[s.id] = initDraftFromStep(s);
        }
        setEditDrafts(initialDrafts);
        setEditErrors({});
      } else {
        setEditErrors({});
      }
      return next;
    });
  };

  const getEditDraft = useCallback(
    (step: StepDisplayItem): StepEditDraft => {
      return editDrafts[step.id] ?? initDraftFromStep(step);
    },
    [editDrafts]
  );

  const getEditError = useCallback(
    (stepId: number): string | null => {
      return editErrors[stepId] ?? null;
    },
    [editErrors]
  );

  const handleEditDraftChange = (stepId: number, patch: Partial<StepEditDraft>) => {
    setEditDrafts((prev) => {
      const step = steps.find((s) => s.id === stepId);
      const currentDraft = prev[stepId] ?? (step ? initDraftFromStep(step) : DEFAULT_STEP_EDIT_DRAFT);
      return {
        ...prev,
        [stepId]: { ...currentDraft, ...patch },
      };
    });
  };

  const handleCancelEditStep = (stepId: number) => {
    const step = steps.find((s) => s.id === stepId);
    if (step) {
      setEditDrafts((prev) => ({
        ...prev,
        [stepId]: initDraftFromStep(step),
      }));
    }
    setEditErrors((prev) => ({ ...prev, [stepId]: null }));
  };

  const handleEditHtmlFileUpload = (stepId: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') {
        handleEditDraftChange(stepId, { step_html: text });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveStep = async (stepId: number) => {
    const step = steps.find((s) => s.id === stepId);
    if (!step) return;

    const isAutogradeStep = step.gradingType?.type === 'AUTOGRADE';
    const isFileUploadStep = getStepSubmissionTypeName(step) === 'FileUpload';
    const draft = editDrafts[stepId] ?? initDraftFromStep(step);

    try {
      setSavingStepId(stepId);
      setEditErrors((prev) => ({ ...prev, [stepId]: null }));

      let finalContent: string;
      if (draft.contentType === 'RICH_TEXT') {
        finalContent = JSON.stringify(
          draft.step_json ?? {
            type: 'doc',
            content: [{ type: 'paragraph' }],
          }
        );
      } else {
        finalContent = draft.step_html;
      }

      const finalMaxAttempts = draft.limitAttempts
        ? Number(draft.max_attempts) || 1
        : null;

      const finalMinScore =
        draft.min_score != null && !isNaN(draft.min_score)
          ? Number(draft.min_score)
          : null;

      const res = await updateStep(stepId, {
        title: draft.title.trim() || undefined,
        points: Number(draft.points) || 10,
        min_score: finalMinScore,
        max_attempts: finalMaxAttempts,
        max_upload_mb: isFileUploadStep ? Number(draft.max_upload_mb) : undefined,
        step_html: finalContent,
        content_type: draft.contentType,
        grader_config_id: isAutogradeStep ? draft.graderConfigId : undefined,
      });

      if (res.success) {
        const updatedStepFields = {
          title: draft.title.trim(),
          points: Number(draft.points) || 10,
          min_score: finalMinScore,
          max_attempts: finalMaxAttempts,
          step_html: finalContent,
          contentType: draft.contentType,
          ...(isAutogradeStep && { graderConfig: draft.graderConfigId }),
          ...(isFileUploadStep && { maxUploadMb: Number(draft.max_upload_mb) }),
        };

        setSteps((prev) =>
          prev.map((s) => {
            if (s.id === stepId) {
              return {
                ...s,
                ...updatedStepFields,
              };
            }
            return s;
          })
        );

        setEditDrafts((prev) => ({
          ...prev,
          [stepId]: {
            ...draft,
            title: draft.title.trim(),
            points: Number(draft.points) || 10,
            min_score: finalMinScore,
            max_attempts: finalMaxAttempts,
            step_html: finalContent,
            contentType: draft.contentType,
            graderConfigId: isAutogradeStep ? draft.graderConfigId : null,
            max_upload_mb: isFileUploadStep ? Number(draft.max_upload_mb) : draft.max_upload_mb,
          },
        }));
      } else {
        setEditErrors((prev) => ({
          ...prev,
          [stepId]: res.error?.message ?? 'Failed to update step.',
        }));
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while saving.';
      setEditErrors((prev) => ({
        ...prev,
        [stepId]: message,
      }));
    } finally {
      setSavingStepId(null);
    }
  };

  const handleDeleteStep = async (stepId: number): Promise<boolean> => {
    try {
      setDeletingStepId(stepId);
      setEditErrors((prev) => ({ ...prev, [stepId]: null }));

      const res = await deleteStep(stepId);
      if (res.success) {
        setSteps((prev) => prev.filter((s) => s.id !== stepId));
        setEditDrafts((prev) => {
          const next = { ...prev };
          delete next[stepId];
          return next;
        });
        setEditErrors((prev) => {
          const next = { ...prev };
          delete next[stepId];
          return next;
        });
        return true;
      } else {
        setEditErrors((prev) => ({
          ...prev,
          [stepId]: res.error?.message ?? 'Failed to delete step.',
        }));
        return false;
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while deleting the step.';
      setEditErrors((prev) => ({
        ...prev,
        [stepId]: message,
      }));
      return false;
    } finally {
      setDeletingStepId(null);
    }
  };

  return {
    isEditMode,
    editDrafts,
    graderConfigOptions,
    platformMaxUploadMb,
    savingStepId,
    deletingStepId,
    editErrors,
    toggleEditMode,
    getEditDraft,
    getEditError,
    handleCancelEditStep,
    handleEditDraftChange,
    handleEditHtmlFileUpload,
    handleSaveStep,
    handleDeleteStep,
  };
}
