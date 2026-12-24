'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getJob,
  listJobRuns,
  runJobNow,
  updateJob,
  type JobRunDto,
  type PlatformJobDto,
  type UpdatePlatformJobDto,
} from '@/lib/api/admin-jobs.api';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import {
  browserTimezone,
  CRON_PRESETS,
  type CronDraft,
  type JobRelatedLink,
} from '@/app/components/jobs/types';
import { ADMIN_JOBS_PATH, IDLE_POLL_MS, RUNNING_POLL_MS } from './useAdminJobsPage';
import { actionErrors } from '@/lib/notifications';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('job');

const PAGE_SIZE = 20;

// Settings that live on other pages but change what a job does
const RELATED_LINKS: Record<string, JobRelatedLink> = {
  'prune-old-logs': {
    href: '/teacher/logs',
    label: 'Manage log retention in Logs settings',
  },
};

interface RunsPage {
  /** The job and page these runs are for */
  key: string;
  runs: JobRunDto[];
  totalPages: number;
}

/** One platform job: its schedule, Run now, and its runs a page at a time. */
export function useAdminJobDetail(key: string) {
  const [job, setJob] = useState<{ key: string; job: PlatformJobDto | null } | null>(null);
  const [error, setError] = useState<{ message: string; canRetry: boolean } | null>(null);
  const [page, setPage] = useState(1);
  const [runsPage, setRunsPage] = useState<RunsPage | null>(null);
  const [starting, setStarting] = useState(false);
  const [saving, setSaving] = useState(false);
  // The cron schedule being edited; null when not editing one
  const [cronDraft, setCronDraft] = useState<CronDraft | null>(null);
  // Bumped to load the job and runs again now
  const [reloadToken, setReloadToken] = useState(0);

  const currentJob = job?.key === key ? job.job : null;
  const running = Boolean(currentJob?.runningSince);
  const runsKey = JSON.stringify({ key, page });

  useEffect(() => {
    let cancelled = false;
    getJob(key)
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setJob({ key, job: res.data });
          setError(null);
          return;
        }
        // A failed refresh keeps showing the job; only a missing job or a failed first load clears it
        const notFound = res.error.code === '404';
        setJob((prev) => (notFound || prev?.key !== key ? { key, job: null } : prev));
        setError({ message: res.error.message, canRetry: isTemporaryFailure(res.error.code) });
      })
      .catch(() => {
        if (cancelled) return;
        setJob((prev) => (prev?.key === key ? prev : { key, job: null }));
        setError({ message: SERVER_UNREACHABLE_MESSAGE, canRetry: true });
      });
    return () => {
      cancelled = true;
    };
  }, [key, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    listJobRuns(key, { page, pageSize: PAGE_SIZE })
      .then((res) => {
        if (cancelled || !res.success) return;
        // Old runs were deleted while on a later page: go to the last page there is
        if (page > res.data.totalPages) {
          setPage(res.data.totalPages);
          return;
        }
        setRunsPage({ key: runsKey, runs: res.data.items, totalPages: res.data.totalPages });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key, page, runsKey, reloadToken]);

  useEffect(() => {
    const timer = setTimeout(
      () => setReloadToken((t) => t + 1),
      running ? RUNNING_POLL_MS : IDLE_POLL_MS
    );
    return () => clearTimeout(timer);
  }, [running, reloadToken]);

  const onRunNow = useCallback(async () => {
    actionError.clear();
    setStarting(true);
    try {
      const res = await runJobNow(key);
      if (!res.success) actionError.show(res.error.message);
      // The new run is on the first page
      if (res.success) setPage(1);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setStarting(false);
      setReloadToken((t) => t + 1);
    }
  }, [key]);

  const save = useCallback(
    async (body: UpdatePlatformJobDto): Promise<boolean> => {
      actionError.clear();
      setSaving(true);
      try {
        const res = await updateJob(key, body);
        if (res.success) {
          setJob({ key, job: res.data });
          return true;
        }
        actionError.show(res.error.message);
        return false;
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [key]
  );

  // Starts from the job's cron schedule, or a common one in the admin's own timezone
  const onEditCron = useCallback(() => {
    setCronDraft({
      cron: currentJob?.cron ?? CRON_PRESETS[0].cron,
      timezone: currentJob?.timezone ?? browserTimezone(),
    });
  }, [currentJob]);

  const onSaveCron = useCallback(async () => {
    if (!cronDraft) return;
    if (await save({ cron: cronDraft.cron, timezone: cronDraft.timezone })) {
      setCronDraft(null);
    }
  }, [cronDraft, save]);

  const onRetry = useCallback(() => {
    setJob(null);
    setError(null);
    setReloadToken((t) => t + 1);
  }, []);

  useErrorSnackbar('job-refresh', currentJob ? (error?.message ?? null) : null);

  const runsCurrent = runsPage?.key === runsKey;
  return {
    job: currentJob,
    loading: job?.key !== key,
    error: currentJob ? null : (error?.message ?? null),
    onRetry: error?.canRetry ? onRetry : undefined,
    runs: runsCurrent ? runsPage.runs : [],
    runsLoading: !runsCurrent,
    page,
    totalPages: runsCurrent ? runsPage.totalPages : 1,
    onPreviousPage: () => setPage((p) => Math.max(1, p - 1)),
    onNextPage: () => setPage((p) => p + 1),
    starting,
    onRunNow,
    saving,
    onEnabledChange: (enabled: boolean) => save({ enabled }),
    // Also switches a cron job back to running every so often
    onScheduleChange: (everyMinutes: number) => {
      setCronDraft(null);
      void save({ everyMinutes });
    },
    cronDraft,
    onEditCron,
    onCronDraftChange: setCronDraft,
    onSaveCron,
    onCancelCron: () => setCronDraft(null),
    relatedLink: RELATED_LINKS[key] ?? null,
    backHref: ADMIN_JOBS_PATH,
  };
}
