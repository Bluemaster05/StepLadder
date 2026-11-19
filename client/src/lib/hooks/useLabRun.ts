'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  followLabRunOutput,
  getLab,
  getLabRun,
  runLab,
  type LabDto,
  type LabRunDetailDto,
} from '@/lib/api/labs.api';
import { isLabRunActive, labHref, labRunHref, type LiveRunOutput } from '@/app/components/playground/types';

const POLL_MS = 2000;

const NO_LIVE_OUTPUT: LiveRunOutput = { stdout: '', stderr: '', stdoutTruncated: false, stderrTruncated: false };

/** Container logic for one playground run: loads it (and its lab), follows it while it runs. */
export function useLabRun(labId: number, runId: number) {
  const router = useRouter();
  const [run, setRun] = useState<LabRunDetailDto | null>(null);
  const [lab, setLab] = useState<LabDto | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runningAgain, setRunningAgain] = useState(false);
  const [liveOutput, setLiveOutput] = useState<LiveRunOutput>(NO_LIVE_OUTPUT);

  const loadRun = useCallback(async () => {
    const res = await getLabRun(labId, runId);
    if (res.success) setRun(res.data);
    else setError(res.error.message);
  }, [labId, runId]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [runRes, labRes] = await Promise.all([getLabRun(labId, runId), getLab(labId)]);
        if (cancelled) return;
        if (runRes.success) setRun(runRes.data);
        else setError(runRes.error.message);
        if (labRes.success) setLab(labRes.data);
      } catch {
        if (!cancelled) setError('Could not reach the server.');
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [labId, runId]);

  const active = isLabRunActive(run);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void loadRun().catch(() => undefined), POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, loadRun]);

  // The grader's output as it runs; the saved output replaces it once the run is done
  useEffect(() => {
    if (!active) return;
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

  const onRunAgain = useCallback(async () => {
    if (!run) return;
    setRunningAgain(true);
    setError(null);
    try {
      const res = await runLab(labId, [run.sampleId]);
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      const next = res.data[0];
      if (next) router.push(labRunHref(labId, next.id));
    } catch {
      setError('Could not reach the server. Try again in a moment.');
    } finally {
      setRunningAgain(false);
    }
  }, [labId, run, router]);

  const sample = lab?.samples.find((s) => s.id === run?.sampleId) ?? null;
  return {
    run,
    loading: !loaded,
    error,
    labHref: labHref(labId),
    labName: lab?.name ?? null,
    totalPoints: lab?.totalPoints ?? null,
    expectedScore: sample?.expectedScore ?? null,
    onRunAgain: () => void onRunAgain(),
    runningAgain,
    liveOutput,
  };
}
