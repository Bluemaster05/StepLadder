'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getGradingRun,
  gradingRunFileUrl,
  type GradingRunDetailDto,
} from '@/lib/api/grading-runs.api';
import { regradeSubmission } from '@/lib/api/submissions.api';
import { isRunActive, type GradingRunsRole } from '@/app/components/grading-runs/types';

const ACTIVE_POLL_MS = 2000;

interface DetailState {
  runId: number;
  run: GradingRunDetailDto | null;
  error: string | null;
}

/**
 * Loads one grading run (polling while it's queued or running) and re-runs it.
 * A re-run creates a new run, so the page moves to it.
 */
export function useGradingRunDetail(runId: number, role: GradingRunsRole) {
  const router = useRouter();
  const [state, setState] = useState<DetailState | null>(null);
  const [isRerunning, setIsRerunning] = useState(false);
  const [rerunError, setRerunError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      let active = false;
      try {
        const res = await getGradingRun(runId);
        if (cancelled) return;
        if (res.success) {
          setState({ runId, run: res.data, error: null });
          active = isRunActive(res.data.status);
        } else {
          setState((prev) => ({
            runId,
            run: prev?.runId === runId ? prev.run : null,
            error: res.error.message,
          }));
        }
      } catch {
        if (cancelled) return;
        setState((prev) => ({
          runId,
          run: prev?.runId === runId ? prev.run : null,
          error: 'Could not reach the server. Retrying...',
        }));
        active = true;
      }
      if (active && !cancelled) {
        timer = setTimeout(() => void load(), ACTIVE_POLL_MS);
      }
    };

    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [runId]);

  const current = state?.runId === runId ? state : null;
  const run = current?.run ?? null;

  const onRerun = useCallback(async () => {
    if (!run) return;
    setIsRerunning(true);
    setRerunError(null);
    try {
      const res = await regradeSubmission(run.submissionId);
      if (!res.success) {
        setRerunError(res.error.message);
        return;
      }
      // The new run is now the submission's latest
      const refreshed = await getGradingRun(run.id);
      const newest = refreshed.success ? refreshed.data.submissionRuns[0] : null;
      if (newest && newest.id !== run.id) {
        router.push(`/${role}/grading-runs/${newest.id}`);
      }
    } catch {
      setRerunError('Could not reach the server. Try again in a moment.');
    } finally {
      setIsRerunning(false);
    }
  }, [run, role, router]);

  return {
    run,
    loading: current === null,
    error: current?.error ?? null,
    isRerunning,
    rerunError,
    onRerun,
    submissionFileUrl: run?.submissionFileAvailable ? gradingRunFileUrl(run.id, 'submission') : null,
    graderFileUrl: run?.graderFileAvailable ? gradingRunFileUrl(run.id, 'grader') : null,
    activityFileUrl: run?.activityFileAvailable ? gradingRunFileUrl(run.id, 'activity') : null,
    gradingPageHref: run
      ? `/${role}/courses/${run.courseId}/assignments/${run.assignmentId}/grading/${run.stepId}`
      : null,
    backLinks: run
      ? [
          {
            href: `/${role}/courses/${run.courseId}/assignments/${run.assignmentId}/grading-runs`,
            label: `${run.assignmentTitle} runs`,
          },
          { href: `/${role}/grading-runs`, label: 'All grading runs' },
        ]
      : [{ href: `/${role}/grading-runs`, label: 'All grading runs' }],
    runHref: (id: number) => `/${role}/grading-runs/${id}`,
  };
}
