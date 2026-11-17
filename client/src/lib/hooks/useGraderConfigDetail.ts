'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  duplicateGraderConfig,
  exportGraderConfig,
  getGraderConfig,
  getGraderConfigUsage,
  getGraderLimits,
  type GraderConfigResponseDto,
  type GraderConfigUsageStepDto,
  type GraderLimitsDto,
} from '@/lib/api/grader-configs.api';
import {
  getGraderConfigBuilds,
  isBuildUnfinished,
  rebuildGraderConfig,
  type GraderConfigBuildsDto,
  type GraderImageBuildSummaryDto,
} from '@/lib/api/grader-images.api';
import { GRADER_CONFIGS_PATH } from './useGraderConfigs';

// How often the page checks on image builds that are still queued or building
const BUILD_POLL_MS = 5000;

function hasUnfinishedBuild(builds: GraderConfigBuildsDto | null): boolean {
  if (!builds) return false;
  return isBuildUnfinished(builds.setupImage) || builds.steps.some((step) => isBuildUnfinished(step.build));
}

/** Container logic for the read-only page of one grader config. */
export function useGraderConfigDetail(configId: number) {
  const router = useRouter();
  const [config, setConfig] = useState<GraderConfigResponseDto | null>(null);
  const [limits, setLimits] = useState<GraderLimitsDto | null>(null);
  const [usage, setUsage] = useState<GraderConfigUsageStepDto[] | null>(null);
  const [builds, setBuilds] = useState<GraderConfigBuildsDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildMessage, setRebuildMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [res, used, lim, built] = await Promise.all([
          getGraderConfig(configId),
          getGraderConfigUsage(configId),
          getGraderLimits(),
          // Build status is extra; the page still works without it
          getGraderConfigBuilds(configId).catch(() => null),
        ]);
        if (cancelled) return;
        if (res.success) setConfig(res.data);
        else setLoadError(res.error.message);
        if (used.success) setUsage(used.data);
        if (lim.success) setLimits(lim.data);
        if (built?.success) setBuilds(built.data);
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

  const loadBuilds = useCallback(async () => {
    try {
      const res = await getGraderConfigBuilds(configId);
      if (res.success) setBuilds(res.data);
    } catch {
      // Try again on the next tick
    }
  }, [configId]);

  // Keep checking while something is queued or building
  const buildsPending = hasUnfinishedBuild(builds);
  useEffect(() => {
    if (!buildsPending) return;
    const timer = setInterval(() => void loadBuilds(), BUILD_POLL_MS);
    return () => clearInterval(timer);
  }, [buildsPending, loadBuilds]);

  const onDuplicate = useCallback(async () => {
    setIsDuplicating(true);
    setActionError(null);
    try {
      const res = await duplicateGraderConfig(configId);
      if (res.success) router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}/edit`);
      else setActionError(res.error.message);
    } catch {
      setActionError('Could not reach the server.');
    } finally {
      setIsDuplicating(false);
    }
  }, [configId, router]);

  /** Downloads the saved config as <name>.grader-config.json. */
  const onExport = useCallback(async () => {
    setExporting(true);
    setActionError(null);
    try {
      const res = await exportGraderConfig(configId);
      if (!res.success) {
        setActionError(res.error.message);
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
      setActionError('Could not reach the server.');
    } finally {
      setExporting(false);
    }
  }, [configId]);

  const onRebuild = useCallback(async () => {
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
    backHref: GRADER_CONFIGS_PATH,
    editHref: `${GRADER_CONFIGS_PATH}/${configId}/edit`,
    loading: !loaded,
    loadError,
    config,
    limits,
    usage,
    usageHref: (step: GraderConfigUsageStepDto) =>
      `/teacher/courses/${step.courseId}/assignments/${step.assignmentId}`,
    actionError,
    onDuplicate,
    isDuplicating,
    onExport,
    exporting,
    builds,
    buildHref: (build: GraderImageBuildSummaryDto) => `${GRADER_CONFIGS_PATH}/${configId}/builds/${build.id}`,
    onRebuild,
    rebuilding,
    rebuildMessage,
  };
}
