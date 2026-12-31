'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkLabGrader,
  confirmLabCheck,
  deleteLabSample,
  getLab,
  labGraderUrl,
  recordLabVisit,
  runLab,
  saveLabAsConfig,
  updateLab,
  uploadLabGrader,
  type LabDto,
} from '@/lib/api/labs.api';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import { getGraderLimits, type GraderLimitsDto } from '@/lib/api/grader-configs.api';
import type { GraderConfigDraft, GraderConfigTab } from '@/app/components/grader-configs/types';
import {
  draftToLabUpdate,
  isLabRunActive,
  labDraftProblems,
  labNameProblem,
  labRunHref,
  labToDraft,
  type LabDraft,
} from '@/app/components/playground/types';
import { GRADER_CONFIGS_PATH } from './useGraderConfigs';
import { useUnsavedChangesWarning } from './useUnsavedChangesWarning';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors, dismissNotification, notifyError, notifySuccess } from '@/lib/notifications';

const actionError = actionErrors('lab');

// While a run is waiting or running, the lab is reloaded this often
const POLL_MS = 2000;

const SAVE_FAILED_KEY = 'lab-save';

function notifySaveFailed(reasons: string[]): void {
  notifyError("The settings weren't saved.", { key: SAVE_FAILED_KEY, details: reasons });
}

/**
 * Container logic for one playground lab: its settings draft (saved on Save, and before every
 * run), the grader zip, samples and runs. The lab reloads while any run is in progress.
 */
export function useLab(labId: number, onSaved?: (lab: LabDto) => void) {
  // Told about every save and grader upload, e.g. to say an open shell is on older settings
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);
  const [lab, setLab] = useState<LabDto | null>(null);
  const [draft, setDraft] = useState<LabDraft | null>(null);
  const [limits, setLimits] = useState<GraderLimitsDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  // Changing it loads the lab again
  const [reloadKey, setReloadKey] = useState(0);
  const [activeTab, setActiveTab] = useState<GraderConfigTab>('run');
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingGrader, setUploadingGrader] = useState(false);
  const [starting, setStarting] = useState(false);
  const [confirmingCheck, setConfirmingCheck] = useState(false);
  // Shown while a changed choice is being saved on the lab
  const [chosenIsolated, setChosenIsolated] = useState<boolean | null>(null);
  const [busySampleId, setBusySampleId] = useState<number | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [isAddSampleOpen, setIsAddSampleOpen] = useState(false);

  // Read by reloads, so a background refresh never overwrites what the teacher is typing
  const dirtyRef = useRef(false);
  const markDirty = (dirty: boolean) => {
    dirtyRef.current = dirty;
    setIsDirty(dirty);
  };

  const applyLab = useCallback((next: LabDto) => {
    setLab(next);
    if (!dirtyRef.current) setDraft(labToDraft(next));
  }, []);

  const reload = useCallback(async () => {
    const res = await getLab(labId);
    if (res.success) applyLab(res.data);
    return res;
  }, [labId, applyLab]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [labRes, limitsRes] = await Promise.all([getLab(labId), getGraderLimits()]);
        if (cancelled) return;
        if (limitsRes.success) setLimits(limitsRes.data);
        if (labRes.success) {
          applyLab(labRes.data);
          // Only orders the lab list, so a failure is not worth showing
          void recordLabVisit(labId).catch(() => undefined);
        } else {
          setLoadError(labRes.error.message);
          setCanRetry(isTemporaryFailure(labRes.error.code));
        }
      } catch {
        if (cancelled) return;
        setLoadError(SERVER_UNREACHABLE_MESSAGE);
        setCanRetry(true);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [labId, applyLab, reloadKey]);

  const onRetryLoad = useCallback(() => {
    setLoaded(false);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  // What was wrong with this lab's settings is no use on the next page
  useEffect(() => () => dismissNotification(SAVE_FAILED_KEY), []);

  // Follow runs that are waiting or running until they finish
  const hasActiveRun = lab?.samples.some((s) => isLabRunActive(s.latestRun)) ?? false;
  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = window.setInterval(() => {
      void reload().catch(() => undefined);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [hasActiveRun, reload]);

  useUnsavedChangesWarning(isDirty);

  const onConfigChange = useCallback((patch: Partial<GraderConfigDraft>) => {
    setDraft((d) => (d ? { ...d, config: { ...d.config, ...patch } } : d));
    markDirty(true);
  }, []);
  const onBuildCommandChange = useCallback((buildCommand: string) => {
    setDraft((d) => (d ? { ...d, buildCommand } : d));
    markDirty(true);
  }, []);
  const onPointsChange = useCallback((totalPoints: string) => {
    setDraft((d) => (d ? { ...d, totalPoints } : d));
    markDirty(true);
  }, []);

  /**
   * Saves the draft when it has changes: the saved lab, 'unchanged' when there was nothing to
   * save, or null when it couldn't be saved.
   */
  const saveDraft = useCallback(async (): Promise<LabDto | 'unchanged' | null> => {
    if (!draft || !dirtyRef.current) return 'unchanged';
    if (labNameProblem(draft) || labDraftProblems(draft, limits).length > 0) {
      notifySaveFailed(['Fix the highlighted errors before saving.']);
      return null;
    }
    setSaving(true);
    dismissNotification(SAVE_FAILED_KEY);
    try {
      const res = await updateLab(labId, draftToLabUpdate(draft));
      if (!res.success) {
        notifySaveFailed(res.error.message.split('\n'));
        return null;
      }
      markDirty(false);
      setLab(res.data);
      setDraft(labToDraft(res.data));
      onSavedRef.current?.(res.data);
      return res.data;
    } catch {
      notifySaveFailed([SERVER_UNREACHABLE_MESSAGE]);
      return null;
    } finally {
      setSaving(false);
    }
  }, [draft, labId, limits]);

  /** Saves the draft when it has changes. True when the lab is saved. */
  const saveIfDirty = useCallback(async (): Promise<boolean> => (await saveDraft()) !== null, [saveDraft]);

  const onSave = useCallback(() => void saveDraft(), [saveDraft]);

  const onDiscard = useCallback(() => {
    if (!lab) return;
    markDirty(false);
    dismissNotification(SAVE_FAILED_KEY);
    setDraft(labToDraft(lab));
  }, [lab]);

  const onUploadGrader = useCallback(
    async (file: File) => {
      actionError.clear();
      setUploadingGrader(true);
      try {
        const res = await uploadLabGrader(labId, file);
        if (res.success) {
          setLab(res.data);
          onSavedRef.current?.(res.data);
        } else actionError.show(res.error.message);
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setUploadingGrader(false);
      }
    },
    [labId]
  );

  const isolated = chosenIsolated ?? !(lab?.singleContainer ?? false);

  /** Saved right away, apart from the settings draft, so it holds for the next visit too. */
  const onIsolatedChange = useCallback(
    async (next: boolean) => {
      actionError.clear();
      setChosenIsolated(next);
      try {
        const res = await updateLab(labId, { singleContainer: !next });
        if (res.success) applyLab(res.data);
        else actionError.show(res.error.message);
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setChosenIsolated(null);
      }
    },
    [labId, applyLab]
  );

  /** Saves the settings, starts something on the lab, then shows it. */
  const start = useCallback(
    async (request: () => Promise<ApiResponse<unknown>>) => {
      actionError.clear();
      if (!(await saveIfDirty())) return;
      setStarting(true);
      try {
        const res = await request();
        if (!res.success) {
          actionError.show(res.error.message);
          return;
        }
        await reload();
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setStarting(false);
      }
    },
    [saveIfDirty, reload]
  );

  /** `asIsolated` runs it that way whatever is chosen, e.g. to repeat an earlier run. */
  const onRun = useCallback(
    (sampleIds?: number[], asIsolated = isolated) => void start(() => runLab(labId, sampleIds, asIsolated)),
    [labId, isolated, start]
  );

  const onCheck = useCallback((sampleId: number) => void start(() => checkLabGrader(labId, sampleId)), [labId, start]);

  const onConfirmCheck = useCallback(async () => {
    actionError.clear();
    setConfirmingCheck(true);
    try {
      const res = await confirmLabCheck(labId);
      if (res.success) applyLab(res.data);
      else actionError.show(res.error.message);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setConfirmingCheck(false);
    }
  }, [labId, applyLab]);

  const onDeleteSample = useCallback(
    async (sampleId: number) => {
      actionError.clear();
      setBusySampleId(sampleId);
      try {
        const res = await deleteLabSample(labId, sampleId);
        if (!res.success) actionError.show(res.error.message);
        await reload();
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setBusySampleId(null);
      }
    },
    [labId, reload]
  );

  const saveConfig = useCallback(
    async (body: { mode: 'new'; name: string } | { mode: 'update' }) => {
      actionError.clear();
      if (!(await saveIfDirty())) return;
      setSavingConfig(true);
      try {
        const res = await saveLabAsConfig(labId, body);
        if (!res.success) {
          actionError.show(res.error.message);
          return;
        }
        notifySuccess(body.mode === 'new' ? `Saved as ${res.data.name}.` : `Updated ${res.data.name}.`, {
          action: { label: 'Open it', href: `${GRADER_CONFIGS_PATH}/${res.data.configId}` },
        });
        await reload();
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setSavingConfig(false);
      }
    },
    [labId, saveIfDirty, reload]
  );

  return {
    lab,
    loading: !loaded,
    loadError,
    onRetryLoad: canRetry ? onRetryLoad : undefined,
    limits,
    draft,
    onConfigChange,
    onBuildCommandChange,
    onPointsChange,
    activeTab,
    onTabChange: setActiveTab,
    isDirty,
    saving,
    onSave,
    onDiscard,
    onUploadGrader: (file: File) => void onUploadGrader(file),
    uploadingGrader,
    graderUrl: lab?.hasGrader ? labGraderUrl(labId) : null,
    runHref: (runId: number) => labRunHref(labId, runId),
    onRun,
    isolated,
    onIsolatedChange: (next: boolean) => void onIsolatedChange(next),
    savingIsolated: chosenIsolated !== null,
    onCheck,
    checking: lab?.samples.some((s) => s.latestRun?.isCheck && isLabRunActive(s.latestRun)) ?? false,
    onConfirmCheck: () => void onConfirmCheck(),
    confirmingCheck,
    starting,
    onDeleteSample: (sampleId: number) => void onDeleteSample(sampleId),
    busySampleId,
    onSaveAsConfig: (name: string) => void saveConfig({ mode: 'new', name: name.trim() }),
    onUpdateSourceConfig: () => void saveConfig({ mode: 'update' }),
    savingConfig,
    isAddSampleOpen,
    onOpenAddSample: () => setIsAddSampleOpen(true),
    onCloseAddSample: () => setIsAddSampleOpen(false),
    reload,
  };
}
