'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  getLabStepTargets,
  getLabTargetAssignments,
  getLabTargetSteps,
  saveLabToStep,
  type LabDto,
  type LabStepAssignmentOptionDto,
  type LabStepOptionDto,
  type LabStepTargetsDto,
  type SavedLabToStepDto,
} from '@/lib/api/labs.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { labCheckStatus } from '@/app/components/playground/types';
import type {
  SaveToStepConfigMode,
  SaveToStepForm,
  SaveToStepTargetMode,
} from '@/app/components/playground/SaveToStepModal';

/**
 * State for "Save config and grader to a step": which step (existing or a new draft) and
 * which config (a new one from the lab's settings, or an existing one, optionally updated).
 * Loads the choices each time it opens.
 */
export function useSaveLabToStep(
  lab: LabDto | null,
  onSaved: () => void
): SaveToStepForm & { isOpen: boolean; open: () => Promise<void>; close: () => void } {
  const labId = lab?.id ?? null;
  const [targets, setTargets] = useState<LabStepTargetsDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [targetMode, setTargetMode] = useState<SaveToStepTargetMode>('existing');
  // Loaded a level at a time: a course's assignments, then an assignment's steps
  const [assignments, setAssignments] = useState<LabStepAssignmentOptionDto[] | null>(null);
  const [steps, setSteps] = useState<LabStepOptionDto[] | null>(null);
  // Answers for a course or assignment that is no longer picked are dropped
  const pickRequest = useRef(0);
  const [courseId, setCourseId] = useState<number | null>(null);
  const [assignmentId, setAssignmentId] = useState<number | null>(null);
  const [stepId, setStepId] = useState<number | null>(null);
  const [stepTitle, setStepTitle] = useState('');
  const [usePoints, setUsePoints] = useState(false);

  const [configMode, setConfigMode] = useState<SaveToStepConfigMode>('new');
  const [configName, setConfigName] = useState('');
  const [configId, setConfigId] = useState<number | null>(null);
  const [updateConfig, setUpdateConfig] = useState(false);
  // Null until chosen, so it follows the lab and the picked step
  const [chosenSingleContainer, setChosenSingleContainer] = useState<boolean | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedLabToStepDto | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const labName = lab?.name ?? '';

  const loadSteps = useCallback(async (forAssignment: number | null, request: number) => {
    setAssignmentId(forAssignment);
    setStepId(null);
    setSteps(forAssignment === null ? [] : null);
    if (forAssignment === null) return;
    const res = await getLabTargetSteps(forAssignment).catch(() => null);
    if (request !== pickRequest.current) return;
    if (!res?.success) setError(res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE);
    const loaded = res?.success ? res.data : [];
    setSteps(loaded);
    setStepId(loaded[0]?.id ?? null);
  }, []);

  /** Picks a course, then `preferred` or its first assignment, then that one's first step. */
  const loadAssignments = useCallback(
    async (forCourse: number, preferred?: number) => {
      const request = ++pickRequest.current;
      setCourseId(forCourse);
      setAssignmentId(null);
      setAssignments(null);
      setStepId(null);
      setSteps(null);
      setError(null);
      const res = await getLabTargetAssignments(forCourse).catch(() => null);
      if (request !== pickRequest.current) return;
      if (!res?.success) setError(res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE);
      const loaded = res?.success ? res.data : [];
      setAssignments(loaded);
      await loadSteps((loaded.find((a) => a.id === preferred) ?? loaded[0])?.id ?? null, request);
    },
    [loadSteps]
  );

  /** Open the dialog with fresh choices and sensible defaults. */
  const open = useCallback(async () => {
    if (labId === null) return;
    setIsOpen(true);
    setLoading(true);
    setLoadError(null);
    setSaved(null);
    setError(null);
    // Typed names start from the lab's
    setStepTitle(labName);
    setConfigName(labName);
    try {
      const res = await getLabStepTargets(labId);
      if (!res.success) {
        setLoadError(res.error.message);
        return;
      }
      const data = res.data;
      setTargets(data);
      setTargetMode(data.suggested ? 'existing' : 'new');
      setUsePoints(false);
      // Keep using the config the lab started from only if it grades the way the lab was
      // tested; otherwise the lab's settings become a new config (updating one is opt-in)
      const source = data.configs.find((c) => c.isLabSource) ?? null;
      const sourceMatches = !!source && source.differences.length === 0;
      setConfigMode(sourceMatches ? 'existing' : 'new');
      setConfigId(source?.id ?? data.configs[0]?.id ?? null);
      setUpdateConfig(false);
      setChosenSingleContainer(null);
      // An existing step when there is one: start at the first assignment that has steps
      const firstCourseId = data.suggested?.courseId ?? data.courses[0]?.id;
      if (firstCourseId !== undefined) void loadAssignments(firstCourseId, data.suggested?.assignmentId);
    } catch {
      setLoadError(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setLoading(false);
    }
  }, [labId, labName, loadAssignments]);

  const close = useCallback(() => setIsOpen(false), []);

  const course = useMemo(() => targets?.courses.find((c) => c.id === courseId) ?? null, [targets, courseId]);
  const assignment = useMemo(() => assignments?.find((a) => a.id === assignmentId) ?? null, [assignments, assignmentId]);
  const step = useMemo(() => steps?.find((s) => s.id === stepId) ?? null, [steps, stepId]);
  const config = useMemo(() => targets?.configs.find((c) => c.id === configId) ?? null, [targets, configId]);

  const onCourseChange = useCallback((id: number) => void loadAssignments(id), [loadAssignments]);
  const onAssignmentChange = useCallback(
    (id: number) => {
      setError(null);
      void loadSteps(id, ++pickRequest.current);
    },
    [loadSteps]
  );
  const onConfigChange = useCallback((id: number) => {
    setConfigId(id);
    // Overwriting is a choice made for one config, never carried to another
    setUpdateConfig(false);
  }, []);

  const hasPassedCheck = labCheckStatus(lab?.graderCheck ?? null) === 'PASSED';
  // A step that already uses one container keeps it, unless this grader passed the check
  const stepKeepsIt = targetMode === 'existing' && step?.graderState === 'SINGLE_CONTAINER' && !hasPassedCheck;
  const singleContainer = chosenSingleContainer ?? (!!lab?.singleContainer || stepKeepsIt);

  const hasGrader = !!lab?.hasGrader;
  const targetReady = targetMode === 'existing' ? step !== null : assignment !== null;
  const configReady =
    configMode === 'new' ? configName.trim() !== '' : config !== null && (!updateConfig || config.canEdit);
  const canSubmit = hasGrader && targetReady && configReady && !saving && !loading;

  const onSubmit = useCallback(async () => {
    if (!canSubmit || labId === null) return;
    setSaving(true);
    setError(null);
    try {
      const res = await saveLabToStep(labId, {
        target: targetMode,
        ...(targetMode === 'existing'
          ? { stepId: step?.id, usePoints }
          : { assignmentId: assignment?.id, stepTitle: stepTitle.trim() }),
        config: configMode,
        ...(configMode === 'new' ? { configName: configName.trim() } : { configId: config?.id, updateConfig }),
        singleContainer,
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setSaved(res.data);
      onSaved();
    } catch {
      setError(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setSaving(false);
    }
  }, [
    canSubmit,
    labId,
    targetMode,
    step,
    usePoints,
    assignment,
    stepTitle,
    configMode,
    configName,
    config,
    updateConfig,
    singleContainer,
    onSaved,
  ]);

  return {
    isOpen,
    open,
    close,
    loading,
    loadError,
    labName,
    labPoints: lab?.totalPoints ?? 0,
    hasBuildCommand: !!lab?.buildCommand,
    graderName: lab?.graderOriginalName ?? 'grader.zip',
    hasGrader,
    hasPassedCheck,
    courses: targets?.courses ?? [],
    configs: targets?.configs ?? [],
    assignments,
    steps,
    hasSteps: Boolean(targets?.suggested),
    targetMode,
    onTargetModeChange: setTargetMode,
    course,
    onCourseChange,
    assignment,
    onAssignmentChange,
    step,
    onStepChange: setStepId,
    stepTitle,
    onStepTitleChange: setStepTitle,
    usePoints,
    onUsePointsChange: setUsePoints,
    configMode,
    onConfigModeChange: setConfigMode,
    configName,
    onConfigNameChange: setConfigName,
    config,
    onConfigChange,
    updateConfig,
    onUpdateConfigChange: setUpdateConfig,
    singleContainer,
    onSingleContainerChange: setChosenSingleContainer,
    canSubmit,
    onSubmit,
    saving,
    error,
    saved,
  };
}
