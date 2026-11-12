'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createGraderConfig,
  duplicateGraderConfig,
  exportGraderConfig,
  getGraderConfig,
  getGraderConfigUsage,
  getGraderLimits,
  listGraderConfigs,
  updateGraderConfig,
  type GraderConfigResponseDto,
  type GraderConfigUsageStepDto,
  type GraderLimitsDto,
} from '@/lib/api/grader-configs.api';
import {
  draftFromConfig,
  draftToBody,
  type GraderConfigDraft,
} from '@/app/components/grader-configs/types';
import { GRADER_CONFIGS_PATH } from './useGraderConfigs';
import {
  getGraderConfigBuilds,
  isBuildUnfinished,
  rebuildGraderConfig,
  type GraderConfigBuildsDto,
  type GraderImageBuildSummaryDto,
} from '@/lib/api/grader-images.api';

// How often the page checks on image builds that are still queued or building
const BUILD_POLL_MS = 5000;

function hasUnfinishedBuild(builds: GraderConfigBuildsDto | null): boolean {
  if (!builds) return false;
  return isBuildUnfinished(builds.setupImage) || builds.steps.some((step) => isBuildUnfinished(step.build));
}

const SAVED_NOTICE_MS = 2500;

/**
 * Container logic for creating (configId null) or editing a grader config. A new config
 * starts from the app default's values.
 */
export function useGraderConfigForm(configId: number | null) {
  const router = useRouter();
  const [config, setConfig] = useState<GraderConfigResponseDto | null>(null);
  const [draft, setDraft] = useState<GraderConfigDraft | null>(null);
  const [limits, setLimits] = useState<GraderLimitsDto | null>(null);
  const [usage, setUsage] = useState<GraderConfigUsageStepDto[] | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [builds, setBuilds] = useState<GraderConfigBuildsDto | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildMessage, setRebuildMessage] = useState<string | null>(null);

  const loadBuilds = useCallback(async () => {
    if (configId === null) return;
    try {
      const res = await getGraderConfigBuilds(configId);
      if (res.success) setBuilds(res.data);
    } catch {
      // Build status is extra; the form still works without it
    }
  }, [configId]);

  useEffect(() => {
    if (configId === null) return;
    let cancelled = false;
    getGraderConfigBuilds(configId)
      .then((res) => {
        if (!cancelled && res.success) setBuilds(res.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [configId]);

  // Keep checking while something is queued or building
  const buildsPending = hasUnfinishedBuild(builds);
  useEffect(() => {
    if (!buildsPending) return;
    const timer = setInterval(() => void loadBuilds(), BUILD_POLL_MS);
    return () => clearInterval(timer);
  }, [buildsPending, loadBuilds]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const lim = await getGraderLimits();
        if (cancelled) return;
        if (lim.success) setLimits(lim.data);

        if (configId === null) {
          const list = await listGraderConfigs();
          if (cancelled) return;
          const base = list.success ? list.data.find((c) => c.isSystemDefault) : undefined;
          if (base) {
            setDraft(draftFromConfig(base, ''));
          } else {
            setLoadError(list.success ? 'The app default config is missing.' : list.error.message);
          }
        } else {
          const [res, used] = await Promise.all([getGraderConfig(configId), getGraderConfigUsage(configId)]);
          if (cancelled) return;
          if (res.success) {
            setConfig(res.data);
            setDraft(draftFromConfig(res.data));
          } else {
            setLoadError(res.error.message);
          }
          if (used.success) setUsage(used.data);
        }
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
  }, [configId]);

  const onChange = useCallback((patch: Partial<GraderConfigDraft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setSaved(false);
  }, []);

  const onSave = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    setSaveErrors([]);
    try {
      const body = draftToBody(draft);
      const res = configId === null ? await createGraderConfig(body) : await updateGraderConfig(configId, body);
      if (!res.success) {
        setSaveErrors(res.error.message.split('\n'));
        return;
      }
      if (configId === null) {
        router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
        return;
      }
      setConfig(res.data);
      setDraft(draftFromConfig(res.data));
      // Saving queues builds for any setup or build command that changed
      void loadBuilds();
      setSaved(true);
      setTimeout(() => setSaved(false), SAVED_NOTICE_MS);
    } catch {
      setSaveErrors(['Could not reach the server. Try again in a moment.']);
    } finally {
      setSaving(false);
    }
  }, [draft, configId, router, loadBuilds]);

  const onDuplicate = useCallback(async () => {
    if (configId === null) return;
    setIsDuplicating(true);
    try {
      const res = await duplicateGraderConfig(configId);
      if (res.success) router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}`);
      else setSaveErrors([res.error.message]);
    } catch {
      setSaveErrors(['Could not reach the server.']);
    } finally {
      setIsDuplicating(false);
    }
  }, [configId, router]);

  /** Downloads the saved config as <name>.grader-config.json. */
  const onExport = useCallback(async () => {
    if (configId === null) return;
    setExporting(true);
    setExportError(null);
    try {
      const res = await exportGraderConfig(configId);
      if (!res.success) {
        setExportError(res.error.message);
        return;
      }
      const slug = res.data.config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'grader';
      const blob = new Blob([JSON.stringify(res.data, null, 2) + '\n'], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${slug}.grader-config.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError('Could not reach the server.');
    } finally {
      setExporting(false);
    }
  }, [configId]);

  const onRebuild = useCallback(async () => {
    if (configId === null) return;
    setRebuilding(true);
    setRebuildMessage(null);
    try {
      const res = await rebuildGraderConfig(configId);
      if (res.success) {
        setBuilds(res.data);
        setRebuildMessage('Rebuild queued. This can take a few minutes.');
      } else {
        setRebuildMessage(res.error.message);
      }
    } catch {
      setRebuildMessage('Could not reach the server.');
    } finally {
      setRebuilding(false);
    }
  }, [configId]);

  return {
    mode: configId === null ? ('create' as const) : ('edit' as const),
    backHref: GRADER_CONFIGS_PATH,
    loading: !loaded,
    loadError,
    config,
    draft,
    onChange,
    onSave,
    saving,
    saveErrors,
    saved,
    limits,
    usage,
    usageHref: (step: GraderConfigUsageStepDto) =>
      `/teacher/courses/${step.courseId}/assignments/${step.assignmentId}`,
    onDuplicate,
    isDuplicating,
    onExport,
    exporting,
    exportError,
    builds,
    buildHref: (build: GraderImageBuildSummaryDto) => `${GRADER_CONFIGS_PATH}/${configId}/builds/${build.id}`,
    onRebuild,
    rebuilding,
    rebuildMessage,
  };
}
