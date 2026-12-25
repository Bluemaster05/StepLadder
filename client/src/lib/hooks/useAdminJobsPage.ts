'use client';

import { useCallback, useEffect, useState } from 'react';
import { listJobs, runJobNow, type PlatformJobDto } from '@/lib/api/admin-jobs.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors } from '@/lib/notifications';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('jobs');

export const ADMIN_JOBS_PATH = '/teacher/jobs';
// While a job runs, check often so the page shows when it finishes
export const RUNNING_POLL_MS = 3000;
// Otherwise often enough to notice scheduled runs
export const IDLE_POLL_MS = 60_000;

export function jobHref(key: string): string {
  return `${ADMIN_JOBS_PATH}/${encodeURIComponent(key)}`;
}

/** The platform admin Jobs page: every job, refreshed while any of them runs. */
export function useAdminJobsPage() {
  const [jobs, setJobs] = useState<PlatformJobDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingKey, setStartingKey] = useState<string | null>(null);
  // Bumped to load again now, e.g. after Run now
  const [reloadToken, setReloadToken] = useState(0);

  const anyRunning = jobs.some((job) => job.runningSince);

  useEffect(() => {
    let cancelled = false;
    listJobs()
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setJobs(res.data);
          setError(null);
        } else {
          setError(res.error.message);
        }
      })
      .catch(() => {
        if (!cancelled) setError(SERVER_UNREACHABLE_MESSAGE);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  useEffect(() => {
    const timer = setTimeout(
      () => setReloadToken((t) => t + 1),
      anyRunning ? RUNNING_POLL_MS : IDLE_POLL_MS
    );
    return () => clearTimeout(timer);
  }, [anyRunning, reloadToken]);

  const onRunNow = useCallback(async (key: string) => {
    actionError.clear();
    setStartingKey(key);
    try {
      const res = await runJobNow(key);
      if (!res.success) actionError.show(res.error.message);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setStartingKey(null);
      setReloadToken((t) => t + 1);
    }
  }, []);

  const onRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadToken((t) => t + 1);
  }, []);

  const hasJobs = jobs.length > 0;
  useErrorSnackbar('jobs-refresh', hasJobs ? error : null);

  return { jobs, loading, error: hasJobs ? null : error, onRetry, startingKey, onRunNow, jobHref };
}
