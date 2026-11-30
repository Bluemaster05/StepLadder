'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  getLabStepTargets,
  saveLabToStep,
  type LabDto,
  type LabStepTargetsDto,
  type SavedLabToStepDto,
} from '@/lib/api/labs.api';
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
  const [courseId, setCourseId] = useState<number | null>(null);
  const [assignmentId, setAssignmentId] = useState<number | null>(null);
  const [stepId, setStepId] = useState<number | null>(null);
  const [stepTitle, setStepTitle] = useState('');
  const [usePoints, setUsePoints] = useState(false);

  const [configMode, setConfigMode] = useState<SaveToStepConfigMode>('new');
  const [configName, setConfigName] = useState('');
  const [configId, setConfigId] = useState<number | null>(null);
  const [updateConfig, setUpdateConfig] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedLabToStepDto | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const labName = lab?.name ?? '';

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
      // An existing step when there is one: start at the first assignment that has steps
      const withSteps = data.courses
        .flatMap((c) => c.assignments.map((a) => ({ course: c, assignment: a })))
        .find((place) => place.assignment.steps.length > 0);
      const firstCourse = withSteps?.course ?? data.courses[0] ?? null;
      const firstAssignment = withSteps?.assignment ?? firstCourse?.assignments[0] ?? null;
      setCourseId(firstCourse?.id ?? null);
      setAssignmentId(firstAssignment?.id ?? null);
      setStepId(firstAssignment?.steps[0]?.id ?? null);
      setTargetMode(withSteps ? 'existing' : 'new');
      setUsePoints(false);
      // Keep using the config the lab started from only if it grades the way the lab was
      // tested; otherwise the lab's settings become a new config (updating one is opt-in)
      const source = data.configs.find((c) => c.isLabSource) ?? null;
      const sourceMatches = !!source && source.differences.length === 0;
      setConfigMode(sourceMatches ? 'existing' : 'new');
      setConfigId(source?.id ?? data.configs[0]?.id ?? null);
      setUpdateConfig(false);
    } catch {
      setLoadError('Could not reach the server. Try again in a moment.');
    } finally {
      setLoading(false);
    }
  }, [labId, labName]);

  const close = useCallback(() => setIsOpen(false), []);

  const course = useMemo(() => targets?.courses.find((c) => c.id === courseId) ?? null, [targets, courseId]);
  const assignment = useMemo(
    () => course?.assignments.find((a) => a.id === assignmentId) ?? null,
    [course, assignmentId]
  );
  const step = useMemo(() => assignment?.steps.find((s) => s.id === stepId) ?? null, [assignment, stepId]);
  const config = useMemo(() => targets?.configs.find((c) => c.id === configId) ?? null, [targets, configId]);

  const onCourseChange = useCallback(
    (id: number) => {
      const next = targets?.courses.find((c) => c.id === id);
      const firstAssignment = next?.assignments[0] ?? null;
      setCourseId(id);
      setAssignmentId(firstAssignment?.id ?? null);
      setStepId(firstAssignment?.steps[0]?.id ?? null);
    },
    [targets]
  );
  const onAssignmentChange = useCallback(
    (id: number) => {
      setAssignmentId(id);
      setStepId(course?.assignments.find((a) => a.id === id)?.steps[0]?.id ?? null);
    },
    [course]
  );
  const onConfigChange = useCallback((id: number) => {
    setConfigId(id);
    // Overwriting is a choice made for one config, never carried to another
    setUpdateConfig(false);
  }, []);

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
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setSaved(res.data);
      onSaved();
    } catch {
      setError('Could not reach the server. Try again in a moment.');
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
    courses: targets?.courses ?? [],
    configs: targets?.configs ?? [],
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
    canSubmit,
    onSubmit,
    saving,
    error,
    saved,
  };
}
