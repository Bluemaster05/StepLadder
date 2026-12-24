'use client';

import { useCallback, useEffect, useState } from 'react';
import { followLabRunOutput, getLabRun, type LabRunDetailDto } from '@/lib/api/labs.api';
import { isLabRunActive, type LiveRunOutput } from '@/app/components/playground/types';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { useErrorSnackbar } from './useErrorSnackbar';

const POLL_MS = 2000;

const NO_LIVE_OUTPUT: LiveRunOutput = { stdout: '', stderr: '', stdoutTruncated: false, stderrTruncated: false };

/**
 * One playground run, kept current: reloaded while it runs, with the grader's output as it
 * prints. Null shows nothing. Used by the Runner tab and the shell's run details.
 */
export function useRunDetail(labId: number, runId: number | null) {
  const [run, setRun] = useState<LabRunDetailDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Changing it loads the run again
  const [reloadKey, setReloadKey] = useState(0);
  const [liveOutput, setLiveOutput] = useState<LiveRunOutput>(NO_LIVE_OUTPUT);

  const loadRun = useCallback(async () => {
    if (runId === null) return;
    const res = await getLabRun(labId, runId);
    if (res.success) {
      setRun(res.data);
      setError(null);
    } else setError(res.error.message);
  }, [labId, runId]);

  useEffect(() => {
    if (runId === null) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const res = await getLabRun(labId, runId);
        if (cancelled) return;
        if (res.success) {
          setRun(res.data);
          setError(null);
        } else {
          setRun(null);
          setError(res.error.message);
        }
      } catch {
        if (!cancelled) setError(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [labId, runId, reloadKey]);

  const onRetry = useCallback(() => {
    setError(null);
    setReloadKey((key) => key + 1);
  }, []);

  // The run shown is the one asked for; a stale one from before a switch isn't
  const shown = run !== null && run.id === runId ? run : null;
  const active = isLabRunActive(shown);
  // A failed refresh keeps showing the run
  useErrorSnackbar('lab-run-refresh', shown ? error : null);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void loadRun().catch(() => undefined), POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, loadRun]);

  // The grader's output as it runs; the saved output replaces it once the run is done
  useEffect(() => {
    if (!active || runId === null) return;
    return followLabRunOutput(labId, runId, {
      onRestart: () => setLiveOutput(NO_LIVE_OUTPUT),
      onEntry: (entry) => {
        if (entry.type === 'done') {
          void loadRun().catch(() => undefined);
        } else if (entry.type === 'truncated') {
          setLiveOutput((o) =>
            entry.stream === 'stdout' ? { ...o, stdoutTruncated: true } : { ...o, stderrTruncated: true }
          );
        } else {
          setLiveOutput((o) =>
            entry.stream === 'stdout'
              ? { ...o, stdout: o.stdout + entry.text }
              : { ...o, stderr: o.stderr + entry.text }
          );
        }
      },
    });
  }, [active, labId, runId, loadRun]);

  return {
    run: shown,
    loading: runId !== null && shown === null && loading,
    error: runId === null || shown ? null : error,
    onRetry,
    liveOutput: active ? liveOutput : NO_LIVE_OUTPUT,
    reload: loadRun,
  };
}
