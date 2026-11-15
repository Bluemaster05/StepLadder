'use client';

import { isFileSubmissionType } from '@/lib/submissionFiles';
import { useState, useEffect, type ChangeEvent, type SubmitEvent } from 'react';
import {
  createStep,
  getSteps,
  type StepResponseDto,
  type CreateStepDto,
  type StepContentType,
  type StepCompletionCriterion,
} from '@/lib/api/steps.api';
import {
  getSubmissionTypes,
  type SubmissionTypeResponseDto,
} from '@/lib/api/submission-type.api';
import {
  getGradingTypes,
  type GradingTypeResponseDto,
} from '@/lib/api/grading-type.api';
import type { JSONContent } from '@/app/components/rich-text';
import {
  DEFAULT_STEP_MAX_UPLOAD_MB,
  type CreateStepFormState,
} from '@/app/components/assignment/types';
import { getGraderLimits, listGraderConfigs } from '@/lib/api/grader-configs.api';
import {
  toConfigOptions,
  type GraderConfigOption,
} from '@/app/components/grader-configs/types';

interface UseCreateStepFormOptions {
  isOpen: boolean;
  onClose: () => void;
  assignmentId: number;
  nextOrder?: number;
  onStepCreated?: (newStep: StepResponseDto) => void;
}

/**
 * Form state, dropdown option loading and create submit for the Create Step modal.
 */
export function useCreateStepForm({
  isOpen,
  onClose,
  assignmentId,
  nextOrder,
  onStepCreated,
}: UseCreateStepFormOptions): CreateStepFormState {
  const [title, setTitle] = useState('');
  const [order, setOrder] = useState<number>(nextOrder ?? 1);
  const [points, setPoints] = useState<number>(10);
  const [minScore, setMinScore] = useState<number | null>(0);
  const [limitAttempts, setLimitAttempts] = useState<boolean>(false);
  const [maxAttempts, setMaxAttempts] = useState<number>(3);
  const [maxUploadMb, setMaxUploadMb] = useState<number>(DEFAULT_STEP_MAX_UPLOAD_MB);
  const [platformMaxUploadMb, setPlatformMaxUploadMb] = useState<number | null>(null);

  const [submissionTypes, setSubmissionTypes] = useState<SubmissionTypeResponseDto[]>([]);
  const [gradingTypes, setGradingTypes] = useState<GradingTypeResponseDto[]>([]);
  const [submissionTypeId, setSubmissionTypeId] = useState<number | null>(null);
  const [gradingTypeId, setGradingTypeId] = useState<number | null>(null);

  const [completionCriterion, setCompletionCriterion] = useState<StepCompletionCriterion>('MANUAL_CHECKOFF');
  const [unlockedAttempts, setUnlockedAttempts] = useState<number>(3);

  const [contentType, setContentType] = useState<StepContentType>('RICH_TEXT');
  const [richTextJson, setRichTextJson] = useState<JSONContent | null>(null);
  const [htmlContent, setHtmlContent] = useState('');
  const [uploadedHtmlFileName, setUploadedHtmlFileName] = useState<string | null>(null);
  const [showRawHtmlTextarea, setShowRawHtmlTextarea] = useState(false);

  const [autogradeFile, setAutogradeFile] = useState<File | null>(null);
  const [graderConfigId, setGraderConfigId] = useState<number | null>(null);
  const [buildCommand, setBuildCommand] = useState('');
  const [graderConfigOptions, setGraderConfigOptions] = useState<GraderConfigOption[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Fetch dropdown options and initialize fields on open
  useEffect(() => {
    if (!isOpen) return;

    async function loadData() {
      setErrorMessage(null);
      setIsSubmitting(false);
      try {
        const [subRes, gradRes, stepsRes, configsRes, limitsRes] = await Promise.all([
          getSubmissionTypes(),
          getGradingTypes(),
          getSteps(assignmentId),
          listGraderConfigs(),
          // Only used for the upload limit hint; the server still enforces the maximum
          getGraderLimits().catch(() => null),
        ]);
        if (configsRes.success) {
          setGraderConfigOptions(toConfigOptions(configsRes.data));
        }
        setPlatformMaxUploadMb(limitsRes?.success ? limitsRes.data.maxUploadMb : null);

        let resolvedOrder = 1;
        if (stepsRes.success && stepsRes.data && stepsRes.data.length > 0) {
          resolvedOrder = Math.max(...stepsRes.data.map((s) => s.order)) + 1;
        } else if (nextOrder) {
          resolvedOrder = nextOrder;
        }
        setOrder(resolvedOrder);
        setTitle(`Step ${resolvedOrder}`);
        setPoints(10);
        setMinScore(0);
        setLimitAttempts(false);
        setMaxAttempts(3);
        setMaxUploadMb(DEFAULT_STEP_MAX_UPLOAD_MB);
        setCompletionCriterion('MANUAL_CHECKOFF');
        setUnlockedAttempts(3);
        setContentType('RICH_TEXT');
        setRichTextJson(null);
        setHtmlContent('');
        setUploadedHtmlFileName(null);
        setShowRawHtmlTextarea(false);
        setAutogradeFile(null);
        setGraderConfigId(null);
        setBuildCommand('');

        if (subRes.success && subRes.data) {
          setSubmissionTypes(subRes.data);
          // Default to FileUpload or RichText or first available
          const defaultSub =
            subRes.data.find((s) => s.type === 'FileUpload') ??
            subRes.data.find((s) => s.type === 'RichText') ??
            subRes.data.find((s) => s.type === 'PlainText') ??
            subRes.data[0];
          if (defaultSub) {
            setSubmissionTypeId(defaultSub.id);
          }
        }

        if (gradRes.success && gradRes.data) {
          setGradingTypes(gradRes.data);
          // Default to CHECKOFF or NONE
          const defaultGrad =
            gradRes.data.find((g) => g.type === 'CHECKOFF') ??
            gradRes.data.find((g) => g.type === 'NONE') ??
            gradRes.data[0];
          if (defaultGrad) {
            setGradingTypeId(defaultGrad.id);
          }
        }
      } catch {
        setErrorMessage('Failed to load step configuration types.');
      }
    }

    loadData();
  }, [isOpen, assignmentId, nextOrder]);

  const handleHtmlFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') {
        setHtmlContent(text);
        setUploadedHtmlFileName(file.name);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const clearHtmlFile = () => {
    setHtmlContent('');
    setUploadedHtmlFileName(null);
  };

  const selectedGradingType = gradingTypes.find((g) => g.id === gradingTypeId);
  const isAutograde = selectedGradingType?.type === 'AUTOGRADE';
  const isFileUpload = isFileSubmissionType(
    submissionTypes.find((s) => s.id === submissionTypeId)?.type
  );

  // Instructions go in the field that matches the content type
  const getInstructionFields = (): Pick<CreateStepDto, 'step_html' | 'step_rich_text'> => {
    if (contentType === 'RICH_TEXT') {
      const hasContent = Boolean(richTextJson?.content && richTextJson.content.length > 0);
      return { step_rich_text: hasContent ? JSON.stringify(richTextJson) : undefined };
    }
    return { step_html: htmlContent || undefined };
  };

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage('Step Title is required.');
      return;
    }

    if (!submissionTypeId) {
      setErrorMessage('Please select a submission type.');
      return;
    }

    if (!gradingTypeId) {
      setErrorMessage('Please select a grading type.');
      return;
    }

    if (isAutograde && !autogradeFile) {
      setErrorMessage('Autograde steps require a zip file containing test files.');
      return;
    }

    const instructions = getInstructionFields();

    const payload: CreateStepDto = {
      title: trimmedTitle,
      order: Number(order),
      points: Number(points),
      min_score: minScore !== null && !isNaN(minScore) ? Number(minScore) : null,
      max_attempts: limitAttempts ? Number(maxAttempts) : null,
      max_upload_mb: isFileUpload ? Number(maxUploadMb) : undefined,
      assignment_id: assignmentId,
      submission_type_id: submissionTypeId,
      grading_type_id: gradingTypeId,
      ...instructions,
      content_type: contentType,
      completion_criterion: completionCriterion,
      unlocked_attempts:
        completionCriterion === 'ATTEMPT_THRESHOLD' ? Number(unlockedAttempts) : undefined,
      grader_config_id: isAutograde ? graderConfigId : undefined,
      build_command: isAutograde && buildCommand.trim() ? buildCommand.trim() : undefined,
    };

    try {
      setIsSubmitting(true);
      const res = await createStep(payload, autogradeFile ?? undefined);

      if (res.success && res.data) {
        onStepCreated?.(res.data);
        onClose();
      } else {
        setErrorMessage(res.error?.message || 'Failed to create step.');
      }
    } catch {
      setErrorMessage('An unexpected error occurred while creating the step.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveAsDraft = async () => {
    setErrorMessage(null);

    const trimmedTitle = title.trim();
    const effectiveTitle = trimmedTitle || `Step ${order}`;

    const instructions = getInstructionFields();

    // Default submission type if not selected
    const effectiveSubmissionTypeId =
      submissionTypeId ??
      (submissionTypes.length > 0 ? submissionTypes[0].id : undefined);

    // Default grading type if not selected
    const effectiveGradingTypeId =
      gradingTypeId ??
      (gradingTypes.length > 0 ? gradingTypes[0].id : undefined);

    const payload: CreateStepDto = {
      title: effectiveTitle,
      order: Number(order) || 1,
      points: Number(points) || 10,
      min_score: minScore !== null && !isNaN(minScore) ? Number(minScore) : null,
      max_attempts: limitAttempts ? Number(maxAttempts) : null,
      max_upload_mb: isFileUpload ? Number(maxUploadMb) : undefined,
      assignment_id: assignmentId,
      submission_type_id: effectiveSubmissionTypeId,
      grading_type_id: effectiveGradingTypeId,
      ...instructions,
      content_type: contentType,
      completion_criterion: completionCriterion,
      unlocked_attempts:
        completionCriterion === 'ATTEMPT_THRESHOLD' ? Number(unlockedAttempts) : undefined,
      grader_config_id: isAutograde ? graderConfigId : undefined,
      build_command: isAutograde && buildCommand.trim() ? buildCommand.trim() : undefined,
      is_draft: true,
    };

    try {
      setIsSubmitting(true);
      const res = await createStep(payload, autogradeFile ?? undefined);

      if (res.success && res.data) {
        onStepCreated?.(res.data);
        onClose();
      } else {
        setErrorMessage(res.error?.message || 'Failed to save step as draft.');
      }
    } catch {
      setErrorMessage('An unexpected error occurred while saving the draft.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    title,
    setTitle,
    order,
    points,
    setPoints,
    minScore,
    setMinScore,
    limitAttempts,
    setLimitAttempts,
    maxAttempts,
    setMaxAttempts,
    maxUploadMb,
    setMaxUploadMb,
    platformMaxUploadMb,
    isFileUpload,
    submissionTypes,
    gradingTypes,
    submissionTypeId,
    setSubmissionTypeId,
    gradingTypeId,
    setGradingTypeId,
    completionCriterion,
    setCompletionCriterion,
    unlockedAttempts,
    setUnlockedAttempts,
    contentType,
    setContentType,
    richTextJson,
    setRichTextJson,
    htmlContent,
    setHtmlContent,
    uploadedHtmlFileName,
    setUploadedHtmlFileName,
    showRawHtmlTextarea,
    setShowRawHtmlTextarea,
    autogradeFile,
    setAutogradeFile,
    graderConfigId,
    setGraderConfigId,
    buildCommand,
    setBuildCommand,
    graderConfigOptions,
    isAutograde,
    isSubmitting,
    errorMessage,
    handleHtmlFileUpload,
    clearHtmlFile,
    handleSubmit,
    handleSaveAsDraft,
  };
}
