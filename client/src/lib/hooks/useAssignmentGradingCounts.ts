'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getGraderQueueCounts, type GraderQueueCountsDto } from '@/lib/api/grader-queue.api';
import { SUBMISSION_GRADED_EVENT, SUBMISSION_GRADED_STORAGE_KEY } from '@/lib/submissionEvents';

/** While work on this assignment is being autograded */
const ACTIVE_POLL_MS = 10_000;
/** Otherwise; grading elsewhere, or in another tab, still shows up within a minute */
const IDLE_POLL_MS = 60_000;
/** Switching tabs can fire several events at once; they share one request */
const MIN_REFRESH_GAP_MS = 2_000;

/**
 * The staff assignment pages' grading counts per step; null until they load. They refresh when a
 * submission is graded (here or in another tab) and when the tab comes back, and poll only while
 * the tab is visible.
 */
export function useAssignmentGradingCounts(assignmentId: number): GraderQueueCountsDto | null {
  const [loaded, setLoaded] = useState<{ assignmentId: number; counts: GraderQueueCountsDto } | null>(null);
  const counts = loaded?.assignmentId === assignmentId ? loaded.counts : null;
  const lastFetchRef = useRef(0);

  const refresh = useCallback(async () => {
    lastFetchRef.current = Date.now();
    const res = await getGraderQueueCounts({ assignmentId }).catch(() => null);
    if (res?.success) setLoaded({ assignmentId, counts: res.data });
  }, [assignmentId]);

  useEffect(() => {
    // State is only set after the request resolves
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const isAutograding = counts?.steps.some((step) => step.autograding > 0) ?? false;

  useEffect(() => {
    const onGraded = () => void refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === SUBMISSION_GRADED_STORAGE_KEY) void refresh();
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastFetchRef.current >= MIN_REFRESH_GAP_MS) void refresh();
    };
    const timer = setInterval(onVisible, isAutograding ? ACTIVE_POLL_MS : IDLE_POLL_MS);

    window.addEventListener(SUBMISSION_GRADED_EVENT, onGraded);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener(SUBMISSION_GRADED_EVENT, onGraded);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAutograding, refresh]);

  return counts;
}
