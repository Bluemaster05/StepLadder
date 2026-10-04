'use client';

import { useEffect, useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import { updateStep } from '@/lib/api/steps.api';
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
 * Teacher-only edit mode and inline step editing for the assignment page.
 */
export function useStepEditing(
  setSteps: Dispatch<SetStateAction<StepDisplayItem[]>>,
  expandStep: (stepId: number) => void
) {
  const [isEditMode, setIsEditMode] = useState(false);

  // Step Editing State
  const [editingStepId, setEditingStepId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<StepEditDraft>(DEFAULT_STEP_EDIT_DRAFT);
  const [savingStepId, setSavingStepId] = useState<number | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [graderConfigOptions, setGraderConfigOptions] = useState<GraderConfigOption[]>([]);
  // Only autograded steps have a grader config to save
  const [editingIsAutograde, setEditingIsAutograde] = useState(false);
  // Only file upload steps have an upload limit to save
  const [editingIsFileUpload, setEditingIsFileUpload] = useState(false);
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
      if (!next) {
        setEditingStepId(null);
      }
      return next;
    });
  };

  // Close the edit form when its step is collapsed
  const handleStepCollapsed = (stepId: number) => {
    if (editingStepId === stepId) {
      setEditingStepId(null);
    }
  };

  const handleEditDraftChange = (patch: Partial<StepEditDraft>) => {
    setEditDraft((d) => ({ ...d, ...patch }));
  };

  const handleStartEditStep = (step: StepDisplayItem) => {
    expandStep(step.id);
    setEditingStepId(step.id);
    setEditingIsAutograde(step.gradingType?.type === 'AUTOGRADE');
    setEditingIsFileUpload(getStepSubmissionTypeName(step) === 'FileUpload');
    setEditError(null);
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
    setEditDraft({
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
    });
  };

  const handleCancelEditStep = () => {
    setEditingStepId(null);
    setEditError(null);
  };

  const handleEditHtmlFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') {
        setEditDraft((d) => ({ ...d, step_html: text }));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveStep = async (stepId: number) => {
    const isAutogradeStep = editingIsAutograde;
    const isFileUploadStep = editingIsFileUpload;
    try {
      setSavingStepId(stepId);
      setEditError(null);

      let finalContent: string;
      if (editDraft.contentType === 'RICH_TEXT') {
        finalContent = JSON.stringify(
          editDraft.step_json ?? {
            type: 'doc',
            content: [{ type: 'paragraph' }],
          }
        );
      } else {
        finalContent = editDraft.step_html;
      }

      const finalMaxAttempts = editDraft.limitAttempts
        ? Number(editDraft.max_attempts) || 1
        : null;

      const finalMinScore =
        editDraft.min_score != null && !isNaN(editDraft.min_score)
          ? Number(editDraft.min_score)
          : null;

      const res = await updateStep(stepId, {
        title: editDraft.title.trim() || undefined,
        points: Number(editDraft.points) || 10,
        min_score: finalMinScore,
        max_attempts: finalMaxAttempts,
        max_upload_mb: isFileUploadStep ? Number(editDraft.max_upload_mb) : undefined,
        step_html: finalContent,
        content_type: editDraft.contentType,
        grader_config_id: isAutogradeStep ? editDraft.graderConfigId : undefined,
      });

      if (res.success) {
        setSteps((prev) =>
          prev.map((s) => {
            if (s.id === stepId) {
              return {
                ...s,
                title: editDraft.title.trim(),
                points: Number(editDraft.points) || 10,
                min_score: finalMinScore,
                max_attempts: finalMaxAttempts,
                step_html: finalContent,
                contentType: editDraft.contentType,
                ...(isAutogradeStep && { graderConfig: editDraft.graderConfigId }),
                ...(isFileUploadStep && { maxUploadMb: Number(editDraft.max_upload_mb) }),
              };
            }
            return s;
          })
        );
        setEditingStepId(null);
      } else {
        setEditError(res.error?.message ?? 'Failed to update step.');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'An unexpected error occurred while saving.';
      setEditError(message);
    } finally {
      setSavingStepId(null);
    }
  };

  return {
    isEditMode,
    editingStepId,
    editDraft,
    graderConfigOptions,
    platformMaxUploadMb,
    savingStepId,
    editError,
    toggleEditMode,
    handleStepCollapsed,
    handleStartEditStep,
    handleCancelEditStep,
    handleEditDraftChange,
    handleEditHtmlFileUpload,
    handleSaveStep,
  };
}
