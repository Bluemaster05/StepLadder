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
  type GraderConfigUsageDto,
  type GraderConfigUsageStepDto,
  type GraderLimitsDto,
} from '@/lib/api/grader-configs.api';
import {
  getGraderConfigBuilds,
  rebuildGraderConfig,
  type GraderConfigBuildsDto,
  type GraderImageBuildSummaryDto,
} from '@/lib/api/grader-images.api';
import { canViewPlatform, isStaffAccount } from '@/lib/routeAccess';
import { useAccountRoles } from './useAccountRoles';
import { getCourses } from '@/lib/api/courses.api';
import { GRADER_CONFIGS_PATH } from './useGraderConfigs';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors, notifySuccess } from '@/lib/notifications';

const actionError = actionErrors('grader-config');

// How often the page checks on image builds that are still queued or building
const BUILD_POLL_MS = 5000;
/** Steps per page in the "Used by" and "Image" lists */
const STEPS_PAGE_SIZE = 15;

/** Container logic for the read-only page of one grader config. */
export function useGraderConfigDetail(configId: number) {
  const router = useRouter();
  const roles = useAccountRoles();
  const isPlatformWide = roles !== null && canViewPlatform(roles);
  const [taughtCourseIds, setTaughtCourseIds] = useState<ReadonlySet<number>>(new Set());
  const [config, setConfig] = useState<GraderConfigResponseDto | null>(null);
  const [limits, setLimits] = useState<GraderLimitsDto | null>(null);
  const [usage, setUsage] = useState<GraderConfigUsageDto | null>(null);
  const [usagePage, setUsagePage] = useState(1);
  const [buildsPage, setBuildsPage] = useState(1);
  const [builds, setBuilds] = useState<GraderConfigBuildsDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  // Changing it loads the config again
  const [reloadKey, setReloadKey] = useState(0);
  const [usageReloadKey, setUsageReloadKey] = useState(0);

  // Read from the app shell's data, so it isn't a request of its own
  useEffect(() => {
    let cancelled = false;
    getCourses()
      .then((res) => {
        if (cancelled || !res.success) return;
        setTaughtCourseIds(new Set(res.data.filter((c) => c.role === 'TEACHER').map((c) => c.id)));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [res, lim] = await Promise.all([getGraderConfig(configId), getGraderLimits()]);
        if (cancelled) return;
        if (res.success) setConfig(res.data);
        else {
          setLoadError(res.error.message);
          setCanRetry(isTemporaryFailure(res.error.code));
        }
        if (lim.success) setLimits(lim.data);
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
  }, [configId, reloadKey]);

  useEffect(() => {
    let cancelled = false;
    getGraderConfigUsage(configId, { page: usagePage, pageSize: STEPS_PAGE_SIZE })
      .then((res) => {
        if (cancelled) return;
        if (res.success) setUsage(res.data);
        setUsageError(res.success ? null : res.error.message);
      })
      .catch(() => {
        if (!cancelled) setUsageError(SERVER_UNREACHABLE_MESSAGE);
      });
    return () => {
      cancelled = true;
    };
  }, [configId, usagePage, usageReloadKey]);

  // Build status is extra; the page still works without it
  const loadBuilds = useCallback(async () => {
    try {
      const res = await getGraderConfigBuilds(configId, { page: buildsPage, pageSize: STEPS_PAGE_SIZE });
      if (res.success) setBuilds(res.data);
    } catch {
      // Try again on the next tick
    }
  }, [configId, buildsPage]);

  useEffect(() => {
    // State is only set after the request resolves
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadBuilds();
  }, [loadBuilds]);

  // Keep checking while something is queued or building
  const buildsPending = builds?.unfinished ?? false;
  useEffect(() => {
    if (!buildsPending) return;
    const timer = setInterval(() => void loadBuilds(), BUILD_POLL_MS);
    return () => clearInterval(timer);
  }, [buildsPending, loadBuilds]);

  const onDuplicate = useCallback(async () => {
    actionError.clear();
    setIsDuplicating(true);
    try {
      const res = await duplicateGraderConfig(configId);
      if (res.success) router.push(`${GRADER_CONFIGS_PATH}/${res.data.id}/edit`);
      else actionError.show(res.error.message);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setIsDuplicating(false);
    }
  }, [configId, router]);

  /** Downloads the saved config as <name>.grader-config.json. */
  const onExport = useCallback(async () => {
    actionError.clear();
    setExporting(true);
    try {
      const res = await exportGraderConfig(configId);
      if (!res.success) {
        actionError.show(res.error.message);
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
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setExporting(false);
    }
  }, [configId]);

  const onRebuild = useCallback(async () => {
    actionError.clear();
    setRebuilding(true);
    try {
      const res = await rebuildGraderConfig(configId);
      if (res.success) {
        void loadBuilds();
        notifySuccess('Rebuild queued. This can take a few minutes.');
      } else {
        actionError.show(res.error.message);
      }
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setRebuilding(false);
    }
  }, [configId, loadBuilds]);

  const retry = useCallback(() => {
    setLoaded(false);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }, []);

  return {
    backHref: GRADER_CONFIGS_PATH,
    editHref: `${GRADER_CONFIGS_PATH}/${configId}/edit`,
    loading: !loaded,
    loadError,
    onRetry: canRetry ? retry : undefined,
    config,
    limits,
    usage,
    usageError,
    onRetryUsage: () => {
      setUsageError(null);
      setUsageReloadKey((key) => key + 1);
    },
    onUsagePageChange: setUsagePage,
    // A teacher's list is only their own courses; admins and viewers also see ones they can't open
    usageHref: (step: GraderConfigUsageStepDto) =>
      !isPlatformWide || taughtCourseIds.has(step.courseId)
        ? `/teacher/courses/${step.courseId}/assignments/${step.assignmentId}`
        : null,
    isPlatformWide,
    canCreate: roles === null || isStaffAccount(roles),
    onDuplicate,
    isDuplicating,
    onExport,
    exporting,
    builds,
    onBuildsPageChange: setBuildsPage,
    buildHref: (build: GraderImageBuildSummaryDto) => `${GRADER_CONFIGS_PATH}/${configId}/builds/${build.id}`,
    onRebuild,
    rebuilding,
  };
}
