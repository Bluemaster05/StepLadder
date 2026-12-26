'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getGradingRun,
  gradingRunFileUrl,
  rerunGradingRun,
  type GradingRunDetailDto,
} from '@/lib/api/grading-runs.api';
import { isRunActive, type GradingRunsRole } from '@/app/components/grading-runs/types';
import { useCanOpenCourse } from './useCanOpenCourse';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE, SERVER_UNREACHABLE_RETRYING_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors } from '@/lib/notifications';
import { useErrorSnackbar } from './useErrorSnackbar';
import { isFetchedAhead } from '@/lib/api/sharedRequest';

const actionError = actionErrors('grading-rerun');

const ACTIVE_POLL_MS = 2000;
// After a failed load that may work the next time
const RETRY_MS = 5000;

interface DetailState {
  runId: number;
  run: GradingRunDetailDto | null;
  error: string | null;
  /** The load failed in a way that can pass, so it's tried again */
  willRetry: boolean;
}

/**
 * Loads one grading run (polling while it's queued or running) and re-runs it.
 * A re-run creates a new run, so the page moves to it.
 */
export function useGradingRunDetail(runId: number, role: GradingRunsRole) {
  const router = useRouter();
  const [state, setState] = useState<DetailState | null>(null);
  // Changing it loads the run again
  const [reloadKey, setReloadKey] = useState(0);
  const [isRerunning, setIsRerunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      let active = false;
      let failed = false;
      let isOld = false;
      try {
        const res = await getGradingRun(runId);
        if (cancelled) return;
        isOld = isFetchedAhead(res);
        if (res.success) {
          setState({ runId, run: res.data, error: null, willRetry: false });
          active = isRunActive(res.data.status);
        } else {
          setState((prev) => ({
            runId,
            run: prev?.runId === runId ? prev.run : null,
            // The API's own message for a bad id is about its format
            error: res.error.code === '400' ? 'Grading run not found.' : res.error.message,
            willRetry: isTemporaryFailure(res.error.code),
          }));
          active = isTemporaryFailure(res.error.code);
          failed = true;
        }
      } catch {
        if (cancelled) return;
        setState((prev) => ({
          runId,
          run: prev?.runId === runId ? prev.run : null,
          error: SERVER_UNREACHABLE_RETRYING_MESSAGE,
          willRetry: true,
        }));
        active = true;
        failed = true;
      }
      if ((active || isOld) && !cancelled) {
        timer = setTimeout(() => void load(), isOld ? 0 : failed ? RETRY_MS : ACTIVE_POLL_MS);
      }
    };

    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [runId, reloadKey]);

  // Object.is, since a bad id in the URL is NaN
  const current = state && Object.is(state.runId, runId) ? state : null;
  const run = current?.run ?? null;
  const canOpenCourse = useCanOpenCourse(run?.courseId ?? null);

  const onRetry = useCallback(() => {
    setState(null);
    setReloadKey((key) => key + 1);
  }, []);

  useErrorSnackbar('run-refresh', run ? (current?.error ?? null) : null);

  const onRerun = useCallback(async () => {
    if (!run) return;
    actionError.clear();
    setIsRerunning(true);
    try {
      const res = await rerunGradingRun(run.id);
      if (!res.success) {
        actionError.show(res.error.message);
        return;
      }
      router.push(`/${role}/grading-runs/${res.data}`);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setIsRerunning(false);
    }
  }, [run, role, router]);

  return {
    run,
    loading: current === null,
    error: run ? null : (current?.error ?? null),
    onRetry: current?.willRetry ? onRetry : undefined,
    isRerunning,
    onRerun,
    submissionFileUrl: run?.submissionFileAvailable ? gradingRunFileUrl(run.id, 'submission') : null,
    graderFileUrl: run?.graderFileAvailable ? gradingRunFileUrl(run.id, 'grader') : null,
    activityFileUrl: run?.activityFileAvailable ? gradingRunFileUrl(run.id, 'activity') : null,
    gradingPageHref: run && canOpenCourse
      ? `/${role}/courses/${run.courseId}/assignments/${run.assignmentId}/grading/${run.stepId}`
      : null,
    submissionHref: run ? `/${role}/submissions/${run.submissionId}` : null,
    backLinks: run
      ? [
          { href: `/${role}/submissions/${run.submissionId}`, label: `Submission #${run.submissionId}` },
          ...(canOpenCourse
            ? [
                {
                  href: `/${role}/courses/${run.courseId}/assignments/${run.assignmentId}/grading-runs`,
                  label: `${run.assignmentTitle} runs`,
                },
              ]
            : []),
          { href: `/${role}/grading-runs`, label: 'All grading runs' },
        ]
      : [{ href: `/${role}/grading-runs`, label: 'All grading runs' }],
    runHref: (id: number) => `/${role}/grading-runs/${id}`,
  };
}
