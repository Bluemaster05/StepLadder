'use client';

import { useCallback, useEffect, useState } from 'react';
import { isFileSubmissionType } from '@/lib/submissionFiles';
import {
  createStep,
  updateStep,
  type CreateStepDto,
  type StepContentType,
  type StepResponseDto,
} from '@/lib/api/steps.api';
import type { StepGradePolicy } from '@/lib/gradePolicy';
import { getSubmissionTypes, type SubmissionTypeResponseDto } from '@/lib/api/submission-type.api';
import { getGradingTypes, type GradingTypeResponseDto } from '@/lib/api/grading-type.api';
import { getGraderLimits, listGraderConfigs } from '@/lib/api/grader-configs.api';
import {
  getStepGraderBuild,
  isBuildUnfinished,
  type StepGraderBuildDto,
} from '@/lib/api/grader-images.api';

// How often an open editor checks on a grader image that is still building
const GRADER_BUILD_POLL_MS = 5000;
import { toConfigOptions, type GraderConfigOption } from '@/app/components/grader-configs/types';
import {
  contentDraftFrom,
  contentDraftValue,
  emptyContentDraft,
  isContentDraftEmpty,
  type ContentDraft,
} from '@/app/components/content-editor';
import {
  DEFAULT_STEP_MAX_UPLOAD_MB,
  missingStepParts,
  type StepEditorFormState,
  type StepEditorTab,
} from '@/app/components/assignment/types';

interface UseStepEditorFormOptions {
  /** A saved step to keep working on, or null to start a new one. */
  step: StepResponseDto | null;
  assignmentId: number;
  /** Order a new step gets. */
  nextOrder: number;
  /** Called after every successful save with the saved step. */
  onSaved: (step: StepResponseDto) => void;
  onClose: () => void;
}

function instructionsOf(step: StepResponseDto | null): ContentDraft {
  if (!step) return emptyContentDraft();
  return step.contentType === 'HTML'
    ? contentDraftFrom('HTML', step.step_html)
    : contentDraftFrom('RICH_TEXT', step.step_rich_text);
}

/**
 * State, saving and the unsaved-changes guard for the step editor. A step can be saved as a
 * draft at any point (the first save creates it) and published once nothing is missing.
 * Mount it fresh each time the editor opens: it starts from `step`.
 */
export function useStepEditorForm({
  step,
  assignmentId,
  nextOrder,
  onSaved,
  onClose,
}: UseStepEditorFormOptions): StepEditorFormState {
  // Fixed when the editor opens: the page's next order moves once this step is saved
  const [order, setOrder] = useState(step?.order ?? nextOrder);
  const [stepId, setStepId] = useState<number | null>(step?.id ?? null);
  const [isDraft, setIsDraft] = useState(step ? Boolean(step.isDraft) : true);
  const [activeTab, setActiveTab] = useState<StepEditorTab>('basics');

  const [title, setTitle] = useState(step?.title ?? `Step ${order}`);
  const [submissionTypes, setSubmissionTypes] = useState<SubmissionTypeResponseDto[]>([]);
  const [gradingTypes, setGradingTypes] = useState<GradingTypeResponseDto[]>([]);
  const [submissionTypeId, setSubmissionTypeId] = useState<number | null>(step?.submissionType?.id ?? null);
  const [gradingTypeId, setGradingTypeId] = useState<number | null>(step?.gradingType?.id ?? null);
  const [autogradeFile, setAutogradeFile] = useState<File | null>(null);
  const [savedGradingFileName, setSavedGradingFileName] = useState<string | null>(
    step?.gradingFileName ?? null
  );
  const [graderConfigId, setGraderConfigId] = useState<number | null>(step?.graderConfig ?? null);
  const [graderConfigOptions, setGraderConfigOptions] = useState<GraderConfigOption[]>([]);
  const [buildCommand, setBuildCommand] = useState('');
  const [maxUploadMb, setMaxUploadMb] = useState(step?.maxUploadMb ?? DEFAULT_STEP_MAX_UPLOAD_MB);
  const [platformMaxUploadMb, setPlatformMaxUploadMb] = useState<number | null>(null);
  const [graderState, setGraderState] = useState(step?.graderState ?? null);
  const [singleContainer, setSingleContainer] = useState(step?.isSingleContainer ?? false);
  const [savedConfigId, setSavedConfigId] = useState<number | null>(step?.graderConfig ?? null);
  const [graderBuild, setGraderBuild] = useState<StepGraderBuildDto | null>(null);

  const [points, setPoints] = useState(step?.points ?? 10);
  const [minScore, setMinScore] = useState<number | null>(step?.min_score ?? 0);
  const [limitAttempts, setLimitAttempts] = useState(step?.max_attempts != null);
  const [maxAttempts, setMaxAttempts] = useState(step?.max_attempts ?? 3);
  const [gradePolicy, setGradePolicy] = useState<StepGradePolicy>(step?.gradePolicy ?? 'HIGHEST');
  const [resubmitCooldownMinutes, setResubmitCooldownMinutes] = useState<number | null>(
    step?.resubmitCooldownMinutes ?? null
  );
  const [gradingDelayMinutes, setGradingDelayMinutes] = useState<number | null>(step?.gradingDelayMinutes ?? null);
  const [checkSimilarity, setCheckSimilarity] = useState(step?.similarityCheckEnabled ?? true);
  const [boilerplatePercent, setBoilerplatePercent] = useState<number | null>(
    step?.similarityBoilerplatePercent ?? null
  );
  const [thresholdPercent, setThresholdPercent] = useState<number | null>(step?.similarityThresholdPercent ?? null);

  const [instructions, setInstructions] = useState<ContentDraft>(() => instructionsOf(step));
  const [gradingNotes, setGradingNotes] = useState<ContentDraft>(() =>
    step ? contentDraftFrom(step.gradingNotesFormat, step.gradingNotes) : emptyContentDraft()
  );

  const [savingAs, setSavingAs] = useState<'draft' | 'publish' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  // Set by the teacher's edits (not by defaults filled in on load), cleared by a save
  const [isDirty, setIsDirty] = useState(false);

  /** A setter that also marks the form as changed. */
  const edited =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      setter(value);
      setIsDirty(true);
    };

  // The choices to pick from, and a new step's defaults
  const loadStepId = step?.id ?? null;
  const loadIsAutograde = step?.gradingType?.type === 'AUTOGRADE';
  const [isBuildCommandKnown, setIsBuildCommandKnown] = useState(loadStepId === null || !loadIsAutograde);
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getSubmissionTypes(),
      getGradingTypes(),
      listGraderConfigs(),
      // Only used for the upload limit hint; the server still enforces the maximum
      getGraderLimits().catch(() => null),
      // Step responses leave out the build command, so a saved autograded step's comes from here
      loadStepId !== null && loadIsAutograde
        ? getStepGraderBuild(loadStepId).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([subRes, gradRes, configsRes, limitsRes, buildRes]) => {
        if (cancelled) return;
        const firstFailure = [subRes, gradRes, configsRes].find((r) => !r.success);
        if (firstFailure && !firstFailure.success) {
          setErrorMessage(
            firstFailure.error?.message ?? 'Could not load the step options. Close and try again.'
          );
        }
        if (configsRes.success) setGraderConfigOptions(toConfigOptions(configsRes.data));
        setPlatformMaxUploadMb(limitsRes?.success ? limitsRes.data.maxUploadMb : null);
        if (buildRes?.success) {
          setGraderBuild(buildRes.data);
          setBuildCommand(buildRes.data.buildCommand ?? '');
          setIsBuildCommandKnown(true);
        }

        if (subRes.success) {
          setSubmissionTypes(subRes.data);
          const preferred =
            subRes.data.find((s) => s.type === 'None') ?? subRes.data[0];
          if (preferred) setSubmissionTypeId((current) => current ?? preferred.id);
        }
        if (gradRes.success) {
          setGradingTypes(gradRes.data);
          const preferred =
            gradRes.data.find((g) => g.type === 'CHECKOFF') ??
            gradRes.data.find((g) => g.type === 'NONE') ??
            gradRes.data[0];
          if (preferred) setGradingTypeId((current) => current ?? preferred.id);
        }
      })
      .catch(() => {
        if (!cancelled) setErrorMessage('Could not load the step options. Close and try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [loadStepId, loadIsAutograde]);

  // A saved step's grader image is checked again while it builds
  const isBuilding = stepId !== null && isBuildUnfinished(graderBuild?.build);
  useEffect(() => {
    if (!isBuilding || stepId === null) return;
    const timer = setInterval(() => {
      getStepGraderBuild(stepId)
        .then((res) => {
          if (res.success) setGraderBuild(res.data);
        })
        .catch(() => undefined);
    }, GRADER_BUILD_POLL_MS);
    return () => clearInterval(timer);
  }, [isBuilding, stepId]);

  const gradingType = gradingTypes.find((g) => g.id === gradingTypeId)?.type;
  const isAutograde = gradingType === 'AUTOGRADE';
  const isUngraded = gradingType === 'NONE';
  const submissionType = submissionTypes.find((s) => s.id === submissionTypeId)?.type;
  const hasSubmissions = submissionType !== undefined && submissionType !== 'None';
  const isFileUpload = isFileSubmissionType(submissionType);

  const missing = missingStepParts({
    title,
    submissionTypeId,
    gradingTypeId,
    isAutograde,
    hasTestSuite: Boolean(autogradeFile || savedGradingFileName),
    isNoSubmission: submissionType === 'None',
    isFileUpload,
    maxUploadMb,
    platformMaxUploadMb,
    points,
    minScore: isUngraded ? null : minScore,
    limitAttempts,
    maxAttempts,
    resubmitCooldownMinutes: isUngraded ? null : resubmitCooldownMinutes,
    gradingDelayMinutes: isAutograde ? gradingDelayMinutes : null,
    hasInstructions: !isContentDraftEmpty(instructions),
  });

  // Leaving the page with unsaved changes asks first
  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const save = useCallback(
    async (asDraft: boolean): Promise<StepResponseDto | null> => {
      setErrorMessage(null);
      setSavingAs(asDraft ? 'draft' : 'publish');

      const instructionsValue = contentDraftValue(instructions);
      const fields = {
        title: title.trim() || `Step ${order}`,
        points: Number.isFinite(points) ? points : 0,
        min_score: isUngraded || minScore === null || Number.isNaN(minScore) ? null : minScore,
        max_attempts: limitAttempts ? maxAttempts : null,
        grade_policy: gradePolicy,
        resubmit_cooldown_minutes: isUngraded ? null : resubmitCooldownMinutes,
        grading_delay_minutes: isAutograde ? gradingDelayMinutes : null,
        similarity_check_enabled: checkSimilarity,
        similarity_boilerplate_percent: boilerplatePercent,
        similarity_threshold_percent: thresholdPercent,
        max_upload_mb: isFileUpload ? maxUploadMb : undefined,
        submission_type_id: submissionTypeId ?? undefined,
        grading_type_id: gradingTypeId ?? undefined,
        content_type: instructions.format as StepContentType,
        ...(instructions.format === 'HTML'
          ? { step_html: instructionsValue }
          : { step_rich_text: instructionsValue }),
        grader_config_id: isAutograde ? graderConfigId : undefined,
        single_container: isAutograde ? singleContainer : undefined,
        grading_notes_format: gradingNotes.format,
        grading_notes: contentDraftValue(gradingNotes),
        is_draft: asDraft,
      };
      const testSuite = isAutograde ? (autogradeFile ?? undefined) : undefined;

      try {
        const res =
          stepId === null
            ? await createStep(
                {
                  ...fields,
                  assignment_id: assignmentId,
                  order,
                  completion_criterion: 'MANUAL_CHECKOFF',
                  build_command: isAutograde && buildCommand.trim() ? buildCommand.trim() : undefined,
                } satisfies CreateStepDto,
                testSuite
              )
            : await updateStep(
                stepId,
                // An empty build command clears a saved one
                // When it couldn't be loaded, an empty box doesn't mean there's none
                {
                  ...fields,
                  build_command:
                    isAutograde && (isBuildCommandKnown || buildCommand.trim()) ? buildCommand.trim() : undefined,
                },
                testSuite
              );
        if (!res.success) {
          setErrorMessage(res.error.message);
          return null;
        }
        const saved = res.data;
        setStepId(saved.id);
        setOrder(saved.order);
        setIsDraft(Boolean(saved.isDraft));
        setSavedGradingFileName(saved.gradingFileName ?? null);
        setGraderState(saved.graderState ?? null);
        setSavedConfigId(saved.graderConfig ?? null);
        setAutogradeFile(null);
        // The server cleans HTML, so keep what it saved
        if (instructions.format === 'HTML') {
          setInstructions((prev) => ({ ...prev, html: saved.step_html ?? '' }));
        }
        if (gradingNotes.format === 'HTML') {
          setGradingNotes((prev) => ({ ...prev, html: saved.gradingNotes ?? '' }));
        }
        setLastSavedAt(new Date());
        setIsDirty(false);
        // A new grader zip, config or build command may queue an image build
        if (isAutograde) {
          getStepGraderBuild(saved.id)
            .then((buildRes) => {
              if (buildRes.success) setGraderBuild(buildRes.data);
            })
            .catch(() => undefined);
        }
        onSaved(saved);
        return saved;
      } catch {
        setErrorMessage('Failed to save changes. Try again.');
        return null;
      } finally {
        setSavingAs(null);
      }
    },
    [
      assignmentId,
      autogradeFile,
      boilerplatePercent,
      buildCommand,
      checkSimilarity,
      gradePolicy,
      gradingDelayMinutes,
      gradingNotes,
      gradingTypeId,
      graderConfigId,
      instructions,
      isAutograde,
      isBuildCommandKnown,
      isFileUpload,
      isUngraded,
      limitAttempts,
      maxAttempts,
      maxUploadMb,
      minScore,
      onSaved,
      order,
      points,
      resubmitCooldownMinutes,
      singleContainer,
      stepId,
      submissionTypeId,
      thresholdPercent,
      title,
    ]
  );

  // The rest of the form may hold unsaved edits, so only the test suite is taken from it
  const onTestSuiteChanged = useCallback(
    (saved: StepResponseDto) => {
      setSavedGradingFileName(saved.gradingFileName ?? null);
      setGraderState(saved.graderState ?? null);
      getStepGraderBuild(saved.id)
        .then((res) => {
          if (res.success) setGraderBuild(res.data);
        })
        .catch(() => undefined);
      onSaved(saved);
    },
    [onSaved]
  );

  const saveDraft = useCallback(async () => (await save(true))?.id ?? null, [save]);

  const publish = useCallback(async () => {
    if (missing.length > 0) {
      setActiveTab(missing[0].tab);
      setErrorMessage(`Add ${missing.map((m) => m.label.toLowerCase()).join(', ')} before publishing.`);
      return;
    }
    if (await save(false)) onClose();
  }, [missing, save, onClose]);

  const requestClose = useCallback(() => {
    if (savingAs) return;
    if (isDirty) setIsConfirmingClose(true);
    else onClose();
  }, [isDirty, savingAs, onClose]);

  // A published step stays published, or saving a small fix would take it from students. When
  // it's no longer complete, publish() says what is missing instead
  const saveAndClose = useCallback(async () => {
    setIsConfirmingClose(false);
    if (!isDraft) await publish();
    else if ((await save(true)) !== null) onClose();
  }, [isDraft, publish, save, onClose]);

  return {
    stepId,
    isDraft,
    order,
    activeTab,
    setActiveTab,
    title,
    setTitle: edited(setTitle),
    submissionTypes,
    gradingTypes,
    submissionTypeId,
    setSubmissionTypeId: edited(setSubmissionTypeId),
    gradingTypeId,
    setGradingTypeId: edited(setGradingTypeId),
    isAutograde,
    isUngraded,
    isFileUpload,
    autogradeFile,
    setAutogradeFile: edited(setAutogradeFile),
    savedGradingFileName,
    onTestSuiteChanged,
    graderConfigId,
    setGraderConfigId: edited(setGraderConfigId),
    graderConfigOptions,
    buildCommand,
    setBuildCommand: edited(setBuildCommand),
    maxUploadMb,
    setMaxUploadMb: edited(setMaxUploadMb),
    platformMaxUploadMb,
    graderBuild,
    graderState,
    singleContainer,
    setSingleContainer: edited(setSingleContainer),
    isGraderChanged:
      autogradeFile !== null ||
      graderConfigId !== savedConfigId ||
      (graderBuild !== null && buildCommand.trim() !== (graderBuild.buildCommand ?? '')),
    points,
    setPoints: edited(setPoints),
    minScore,
    setMinScore: edited(setMinScore),
    limitAttempts,
    setLimitAttempts: edited(setLimitAttempts),
    maxAttempts,
    setMaxAttempts: edited(setMaxAttempts),
    gradePolicy,
    setGradePolicy: edited(setGradePolicy),
    resubmitCooldownMinutes,
    setResubmitCooldownMinutes: edited(setResubmitCooldownMinutes),
    gradingDelayMinutes,
    setGradingDelayMinutes: edited(setGradingDelayMinutes),
    checkSimilarity,
    setCheckSimilarity: edited(setCheckSimilarity),
    boilerplatePercent,
    setBoilerplatePercent: edited(setBoilerplatePercent),
    thresholdPercent,
    setThresholdPercent: edited(setThresholdPercent),
    hasSubmissions,
    instructions,
    setInstructions: edited(setInstructions),
    gradingNotes,
    setGradingNotes: edited(setGradingNotes),
    missing,
    isDirty,
    isSaving: savingAs !== null,
    savingAs,
    errorMessage,
    lastSavedAt,
    saveDraft,
    publish,
    requestClose,
    isConfirmingClose,
    cancelClose: () => setIsConfirmingClose(false),
    discardAndClose: () => {
      setIsConfirmingClose(false);
      onClose();
    },
    saveAndClose,
  };
}
