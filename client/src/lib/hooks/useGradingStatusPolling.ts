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

    const schedule = () => {
      timer = setTimeout(poll, delay);
    };

    const poll = async () => {
      // Don't hit the API from a background tab; check again on the next tick
      if (typeof document !== 'undefined' && document.hidden) {
        schedule();
        return;
      }

      const requestedAt = Date.now();
      const res = await getSubmissionGradingStatuses([...pending]);
      if (cancelled) return;

      if (res.success && res.data) {
        delay = POLL_INTERVAL_MS;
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

    poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [idsKey]);

  return { timelines, clockOffsetMs };
}
