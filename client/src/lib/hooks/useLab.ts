'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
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

// While a run is waiting or running, the lab is reloaded this often
const POLL_MS = 2000;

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
  const [activeTab, setActiveTab] = useState<GraderConfigTab>('run');
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  const [uploadingGrader, setUploadingGrader] = useState(false);
  const [graderError, setGraderError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [busySampleId, setBusySampleId] = useState<number | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMessage, setConfigMessage] = useState<string | null>(null);
  const [savedConfigHref, setSavedConfigHref] = useState<string | null>(null);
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
        } else setLoadError(labRes.error.message);
      } catch {
        if (!cancelled) setLoadError('Could not reach the server.');
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [labId, applyLab]);

  // Follow runs that are waiting or running until they finish
  const hasActiveRun = lab?.samples.some((s) => isLabRunActive(s.latestRun)) ?? false;
  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = window.setInterval(() => {
      void reload().catch(() => undefined);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [hasActiveRun, reload]);

  // Ask before closing the tab or reloading with unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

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
      setSaveErrors(['Fix the settings marked on the tabs first.']);
      return null;
    }
    setSaving(true);
    setSaveErrors([]);
    try {
      const res = await updateLab(labId, draftToLabUpdate(draft));
      if (!res.success) {
        setSaveErrors(res.error.message.split('\n'));
        return null;
      }
      markDirty(false);
      setLab(res.data);
      setDraft(labToDraft(res.data));
      onSavedRef.current?.(res.data);
      return res.data;
    } catch {
      setSaveErrors(['Could not reach the server. Try again in a moment.']);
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
    setSaveErrors([]);
    setDraft(labToDraft(lab));
  }, [lab]);

  const onUploadGrader = useCallback(
    async (file: File) => {
      setUploadingGrader(true);
      setGraderError(null);
      try {
        const res = await uploadLabGrader(labId, file);
        if (res.success) {
          setLab(res.data);
          onSavedRef.current?.(res.data);
        } else setGraderError(res.error.message);
      } catch {
        setGraderError('Could not reach the server. Try again in a moment.');
      } finally {
        setUploadingGrader(false);
      }
    },
    [labId]
  );

  const onRun = useCallback(
    async (sampleIds?: number[]) => {
      setRunError(null);
      if (!(await saveIfDirty())) return;
      setStarting(true);
      try {
        const res = await runLab(labId, sampleIds);
        if (!res.success) {
          setRunError(res.error.message);
          return;
        }
        await reload();
      } catch {
        setRunError('Could not reach the server. Try again in a moment.');
      } finally {
        setStarting(false);
      }
    },
    [labId, saveIfDirty, reload]
  );

  const onDeleteSample = useCallback(
    async (sampleId: number) => {
      setBusySampleId(sampleId);
      setRunError(null);
      try {
        const res = await deleteLabSample(labId, sampleId);
        if (!res.success) setRunError(res.error.message);
        await reload();
      } catch {
        setRunError('Could not reach the server. Try again in a moment.');
      } finally {
        setBusySampleId(null);
      }
    },
    [labId, reload]
  );

  const saveConfig = useCallback(
    async (body: { mode: 'new'; name: string } | { mode: 'update' }) => {
      setConfigMessage(null);
      setSavedConfigHref(null);
      if (!(await saveIfDirty())) return;
      setSavingConfig(true);
      try {
        const res = await saveLabAsConfig(labId, body);
        if (!res.success) {
          setConfigMessage(res.error.message);
          return;
        }
        setConfigMessage(body.mode === 'new' ? `Saved as ${res.data.name}.` : `Updated ${res.data.name}.`);
        setSavedConfigHref(`${GRADER_CONFIGS_PATH}/${res.data.configId}`);
        await reload();
      } catch {
        setConfigMessage('Could not reach the server. Try again in a moment.');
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
    limits,
    draft,
    onConfigChange,
    onBuildCommandChange,
    onPointsChange,
    activeTab,
    onTabChange: setActiveTab,
    isDirty,
    saving,
    saveErrors,
    onSave,
    onDiscard,
    onUploadGrader: (file: File) => void onUploadGrader(file),
    uploadingGrader,
    graderError,
    graderUrl: lab?.hasGrader ? labGraderUrl(labId) : null,
    runHref: (runId: number) => labRunHref(labId, runId),
    onRun: (sampleIds?: number[]) => void onRun(sampleIds),
    starting,
    runError,
    onDeleteSample: (sampleId: number) => void onDeleteSample(sampleId),
    busySampleId,
    onSaveAsConfig: (name: string) => void saveConfig({ mode: 'new', name: name.trim() }),
    onUpdateSourceConfig: () => void saveConfig({ mode: 'update' }),
    savingConfig,
    configMessage,
    savedConfigHref,
    isAddSampleOpen,
    onOpenAddSample: () => setIsAddSampleOpen(true),
    onCloseAddSample: () => setIsAddSampleOpen(false),
    reload,
  };
}
