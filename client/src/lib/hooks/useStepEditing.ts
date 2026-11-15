'use client';

import { isFileSubmissionType } from '@/lib/submissionFiles';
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
import {
  getStepGraderBuild,
  isBuildUnfinished,
  type StepGraderBuildDto,
} from '@/lib/api/grader-images.api';

// How often an open step editor checks on a grader image that is still building
const GRADER_BUILD_POLL_MS = 5000;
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
  const isHtml = step.contentType === 'HTML';
  const richText = step.step_rich_text;
  const initialJson: JSONContent | null =
    richText && isTipTapJson(richText) ? JSON.parse(richText.trim()) : null;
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
    // Not in step responses; the editor shows the saved one until this is edited
    buildCommand: null,
  };
}

/**
 * Teacher-only edit mode and multi-step inline editing for the assignment page.
 */
export function useStepEditing(
  steps: StepDisplayItem[],
  setSteps: Dispatch<SetStateAction<StepDisplayItem[]>>,
  expandStep?: (stepId: number) => void
) {
  const [editingStepIds, setEditingStepIds] = useState<Set<number>>(new Set());
  const [editDrafts, setEditDrafts] = useState<Record<number, StepEditDraft>>({});
  const [savingStepId, setSavingStepId] = useState<number | null>(null);
  const [deletingStepId, setDeletingStepId] = useState<number | null>(null);
  const [editErrors, setEditErrors] = useState<Record<number, string | null>>({});
  const [graderConfigOptions, setGraderConfigOptions] = useState<GraderConfigOption[]>([]);
  const [platformMaxUploadMb, setPlatformMaxUploadMb] = useState<number | null>(null);
  const [graderBuilds, setGraderBuilds] = useState<Record<number, StepGraderBuildDto>>({});

  const loadGraderBuild = useCallback(async (stepId: number) => {
    try {
      const res = await getStepGraderBuild(stepId);
      if (res.success) setGraderBuilds((prev) => ({ ...prev, [stepId]: res.data }));
    } catch {
      // The image status is extra; editing works without it
    }
  }, []);

  // The grader image of each autograded step being edited (reloaded after a save changes the step)
  useEffect(() => {
    let cancelled = false;
    for (const stepId of editingStepIds) {
      const step = steps.find((s) => s.id === stepId);
      if (step?.gradingType?.type !== 'AUTOGRADE') continue;
      getStepGraderBuild(stepId)
        .then((res) => {
          if (!cancelled && res.success) setGraderBuilds((prev) => ({ ...prev, [stepId]: res.data }));
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [editingStepIds, steps]);

  const buildingStepIds = [...editingStepIds]
    .filter((stepId) => isBuildUnfinished(graderBuilds[stepId]?.build))
    .join(',');
  useEffect(() => {
    if (!buildingStepIds) return;
    const timer = setInterval(() => {
      for (const stepId of buildingStepIds.split(',')) void loadGraderBuild(Number(stepId));
    }, GRADER_BUILD_POLL_MS);
    return () => clearInterval(timer);
  }, [buildingStepIds, loadGraderBuild]);

  const getGraderBuild = useCallback(
    (stepId: number): StepGraderBuildDto | null => graderBuilds[stepId] ?? null,
    [graderBuilds]
  );

  // Choices for autograded steps' grader config, loaded once any step enters edit mode
  useEffect(() => {
    if (editingStepIds.size === 0) return;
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
  }, [editingStepIds.size]);

  const isStepEditing = useCallback(
    (stepId: number) => editingStepIds.has(stepId),
    [editingStepIds]
  );

  const toggleEditStep = useCallback(
    (stepId: number) => {
      setEditingStepIds((prev) => {
        const next = new Set(prev);
        if (next.has(stepId)) {
          // Exiting edit mode for this step: reset draft and clear error
          const step = steps.find((s) => s.id === stepId);
          if (step) {
            setEditDrafts((d) => ({ ...d, [stepId]: initDraftFromStep(step) }));
          }
          setEditErrors((e) => ({ ...e, [stepId]: null }));
          next.delete(stepId);
        } else {
          // Entering edit mode for this step: initialize draft and ensure step is expanded
          const step = steps.find((s) => s.id === stepId);
          if (step) {
            setEditDrafts((d) => ({
              ...d,
              [stepId]: d[stepId] ?? initDraftFromStep(step),
            }));
          }
          setEditErrors((e) => ({ ...e, [stepId]: null }));
          next.add(stepId);
          expandStep?.(stepId);
        }
        return next;
      });
    },
    [steps, expandStep]
  );

  const exitAllEditing = useCallback(() => {
    setEditingStepIds(new Set());
    setEditErrors({});
  }, []);

  const toggleEditMode = () => {
    setEditingStepIds((prev) => {
      if (prev.size > 0) {
        setEditErrors({});
        return new Set();
      }
      const initialDrafts: Record<number, StepEditDraft> = {};
      for (const s of steps) {
        initialDrafts[s.id] = initDraftFromStep(s);
      }
      setEditDrafts(initialDrafts);
      setEditErrors({});
      return new Set(steps.map((s) => s.id));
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
    setEditingStepIds((prev) => {
      const next = new Set(prev);
      next.delete(stepId);
      return next;
    });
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

  const handleSaveStep = async (stepId: number, options?: { publish?: boolean }) => {
    const step = steps.find((s) => s.id === stepId);
    if (!step) return;

    const isAutogradeStep = step.gradingType?.type === 'AUTOGRADE';
    const isFileUploadStep = isFileSubmissionType(getStepSubmissionTypeName(step));
    const draft = editDrafts[stepId] ?? initDraftFromStep(step);

    const isCurrentlyDraft = Boolean(step.isDraft);
    const targetIsDraft = options?.publish !== undefined ? !options.publish : isCurrentlyDraft;

    // Validation when publishing or saving a published step:
    if (!targetIsDraft) {
      if (!draft.title.trim()) {
        setEditErrors((prev) => ({ ...prev, [stepId]: 'Step Title is required.' }));
        return;
      }
    }

    try {
      setSavingStepId(stepId);
      setEditErrors((prev) => ({ ...prev, [stepId]: null }));

      // Instructions go in the field that matches the content type
      const instructions =
        draft.contentType === 'RICH_TEXT'
          ? {
              step_rich_text: JSON.stringify(
                draft.step_json ?? {
                  type: 'doc',
                  content: [{ type: 'paragraph' }],
                }
              ),
            }
          : { step_html: draft.step_html };

      const finalMaxAttempts = draft.limitAttempts
        ? Number(draft.max_attempts) || 1
        : null;

      const finalMinScore =
        draft.min_score != null && !isNaN(draft.min_score)
          ? Number(draft.min_score)
          : null;

      const trimmedTitle = draft.title.trim();
      const effectiveTitle = trimmedTitle || (targetIsDraft ? `Step ${step.order}` : undefined);

      const res = await updateStep(stepId, {
        title: effectiveTitle,
        points: Number(draft.points) || 10,
        min_score: finalMinScore,
        max_attempts: finalMaxAttempts,
        max_upload_mb: isFileUploadStep ? Number(draft.max_upload_mb) : undefined,
        // Only when edited; an empty string clears it
        build_command:
          isAutogradeStep && draft.buildCommand !== null ? draft.buildCommand.trim() : undefined,
        ...instructions,
        content_type: draft.contentType,
        grader_config_id: isAutogradeStep ? draft.graderConfigId : undefined,
        is_draft: targetIsDraft,
      });

      if (res.success) {
        // The server strips unsafe markup, so show the HTML it saved
        const savedInstructions =
          draft.contentType === 'HTML'
            ? { step_html: res.data.step_html ?? '' }
            : { step_rich_text: instructions.step_rich_text };
        const updatedStepFields = {
          title: effectiveTitle,
          isDraft: targetIsDraft,
          points: Number(draft.points) || 10,
          min_score: finalMinScore,
          max_attempts: finalMaxAttempts,
          ...savedInstructions,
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
            title: effectiveTitle || draft.title,
            points: Number(draft.points) || 10,
            min_score: finalMinScore,
            max_attempts: finalMaxAttempts,
            step_html: savedInstructions.step_html ?? draft.step_html,
            contentType: draft.contentType,
            graderConfigId: isAutogradeStep ? draft.graderConfigId : null,
            max_upload_mb: isFileUploadStep ? Number(draft.max_upload_mb) : draft.max_upload_mb,
          },
        }));

        setEditingStepIds((prev) => {
          const next = new Set(prev);
          next.delete(stepId);
          return next;
        });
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

  const handlePublishStep = (stepId: number) => handleSaveStep(stepId, { publish: true });
  const handleSaveDraftStep = (stepId: number) => handleSaveStep(stepId, { publish: false });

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
        setEditingStepIds((prev) => {
          const next = new Set(prev);
          next.delete(stepId);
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
    isEditMode: editingStepIds.size > 0,
    editingStepIds,
    isStepEditing,
    toggleEditStep,
    exitAllEditing,
    editDrafts,
    graderConfigOptions,
    platformMaxUploadMb,
    getGraderBuild,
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
    handlePublishStep,
    handleSaveDraftStep,
    handleDeleteStep,
  };
}

