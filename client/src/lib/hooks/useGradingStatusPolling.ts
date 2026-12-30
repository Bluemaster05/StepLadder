'use client';

import { useEffect, useRef, useState } from 'react';
import {
  getSubmissionGradingStatuses,
  type GradingStatusResponseDto,
} from '@/lib/api/submissions.api';
import {
  isAutogradeActive,
  timelineFromStatusResponse,
  type GradingTimeline,
} from '@/app/components/grading-status/types';

const POLL_INTERVAL_MS = 2000;
const MAX_POLL_INTERVAL_MS = 15000;
// While every submission is on hold or held back by a grading delay, nothing changes until the first is due
const MAX_DELAYED_POLL_INTERVAL_MS = 60000;

/** How long until the next poll could show something new. */
function nextPollDelay(statuses: GradingStatusResponseDto[]): number {
  const waits = statuses
    .filter((s) => isAutogradeActive(s.status))
    .map((s) =>
      s.isOnHold
        ? MAX_DELAYED_POLL_INTERVAL_MS
        : s.status === 'QUEUED' && s.queuedAt
          ? new Date(s.queuedAt).getTime() - new Date(s.serverTime).getTime()
          : 0
    );
  return Math.min(Math.max(POLL_INTERVAL_MS, Math.min(...waits)), MAX_DELAYED_POLL_INTERVAL_MS);
}

/**
 * Polls the grading status of the given submissions while the autograder is working on them
 * (QUEUED or RUNNING). Each submission stops being polled once it leaves those statuses, and
 * `onSettled` is called with the ones that just finished so the container can reload grades
 * and feedback. Pass only ids that are currently being autograded.
 */
export function useGradingStatusPolling(
  submissionIds: number[],
  onSettled?: (settled: GradingStatusResponseDto[]) => void,
) {
  const [timelines, setTimelines] = useState<Record<number, GradingTimeline>>({});
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const onSettledRef = useRef(onSettled);
  useEffect(() => {
    onSettledRef.current = onSettled;
  });

  // Stable key so a new array with the same ids doesn't restart polling
  const idsKey = [...new Set(submissionIds)].sort((a, b) => a - b).join(',');

  useEffect(() => {
    if (!idsKey) return;
    const pending = new Set(idsKey.split(',').map(Number));
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = POLL_INTERVAL_MS;
    let inFlight = false;

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(poll, delay);
    };

    const poll = async () => {
      if (inFlight || pending.size === 0) return;
      // Don't hit the API from a background tab; check again on the next tick
      if (typeof document !== 'undefined' && document.hidden) {
        schedule();
        return;
      }

      inFlight = true;
      const requestedAt = Date.now();
      let res: Awaited<ReturnType<typeof getSubmissionGradingStatuses>> | null = null;
      try {
        res = await getSubmissionGradingStatuses([...pending]);
      } catch {
        // Network error ("Failed to fetch"): the API is restarting or unreachable.
        // Handled like any other failed poll below, so polling keeps going.
      } finally {
        inFlight = false;
      }
      if (cancelled) return;

      if (res?.success && res.data) {
        delay = nextPollDelay(res.data);
        const receivedAt = Date.now();
        const returned = new Set(res.data.map((s) => s.submissionId));
        const settled = res.data.filter((s) => !isAutogradeActive(s.status));

        if (res.data.length > 0) {
          // Midpoint of the request approximates when the server read its clock
          const clientMid = (requestedAt + receivedAt) / 2;
          setClockOffsetMs(new Date(res.data[0].serverTime).getTime() - clientMid);
          setTimelines((prev) => {
            const next = { ...prev };
            res.data.forEach((s) => {
              next[s.submissionId] = timelineFromStatusResponse(s);
            });
            return next;
          });
        }

        settled.forEach((s) => pending.delete(s.submissionId));
        // Deleted, or no longer visible to this user
        pending.forEach((id) => {
          if (!returned.has(id)) pending.delete(id);
        });

        if (settled.length > 0) {
          onSettledRef.current?.(settled);
        }
      } else {
        // Back off while the API is unreachable
        delay = Math.min(delay * 2, MAX_POLL_INTERVAL_MS);
      }

      if (pending.size > 0) schedule();
    };

    // Check right away when the connection or the tab comes back, instead of waiting out a backoff
    const pollNow = () => {
      if (document.hidden) return;
      delay = POLL_INTERVAL_MS;
      clearTimeout(timer);
      void poll();
    };
    window.addEventListener('online', pollNow);
    document.addEventListener('visibilitychange', pollNow);

    // A submission that was re-run is back in the list; drop its old final result
    setTimelines((prev) => {
      let changed = false;
      const next = { ...prev };
      pending.forEach((id) => {
        if (next[id] && !isAutogradeActive(next[id].status)) {
          delete next[id];
          changed = true;
        }
      });
      return changed ? next : prev;
    });

    void poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener('online', pollNow);
      document.removeEventListener('visibilitychange', pollNow);
    };
  }, [idsKey]);

  return { timelines, clockOffsetMs };
}
