'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getAssignmentById } from '@/lib/api/assignments.api';
import { getCourseById } from '@/lib/api/courses.api';
import { SERVER_UNREACHABLE_MESSAGE, SERVER_UNREACHABLE_RETRYING_MESSAGE } from '@/lib/api/errorMessage';
import {
  getLiveGrading,
  resetCooldown,
  startGrading,
  type LiveCooldownDto,
  type LiveGradingDto,
} from '@/lib/api/live-grading.api';
import { isFetchedAhead } from '@/lib/api/sharedRequest';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import { actionErrors } from '@/lib/notifications';
import { pollWhileVisible } from '@/lib/pollWhileVisible';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('live-grading');
const POLL_MS = 2000;

/** Runs an action for one row at a time per row, tracking which rows are busy. */
function useRowAction(refresh: () => Promise<boolean>) {
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  const run = useCallback(
    async (id: number, action: () => Promise<ApiResponse<true>>) => {
      actionError.clear();
      setBusyIds((prev) => new Set(prev).add(id));
      try {
        const res = await action();
        if (!res.success) actionError.show(res.error.message);
        // Also after a refusal: the row has probably moved on
        await refresh();
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setBusyIds((prev) => new Set([...prev].filter((busy) => busy !== id)));
      }
    },
    [refresh]
  );
  return [busyIds, run] as const;
}

/**
 * An assignment's live grading page: what is scheduled, queued, running and just done, and who
 * is waiting on a cooldown, refreshed every 2s while the tab is visible.
 */
export function useLiveGrading(courseId: number, assignmentId: number) {
  const [data, setData] = useState<LiveGradingDto | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [course, setCourse] = useState<{ title: string; archived: boolean } | null>(null);
  const [assignmentTitle, setAssignmentTitle] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCourseById(courseId), getAssignmentById(assignmentId)])
      .then(([courseRes, assignmentRes]) => {
        if (cancelled) return;
        if (courseRes.success && courseRes.data) {
          setCourse({ title: courseRes.data.title, archived: Boolean(courseRes.data.archivedAt) });
        }
        if (assignmentRes.success && assignmentRes.data) setAssignmentTitle(assignmentRes.data.title);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [courseId, assignmentId]);

  // Counts loads, so an answer from before an action can't put the old rows back
  const latestLoad = useRef(0);
  const load = useCallback(async (): Promise<boolean> => {
    const thisLoad = ++latestLoad.current;
    const requestedAt = Date.now();
    try {
      const res = await getLiveGrading(assignmentId);
      if (latestLoad.current !== thisLoad) return false;
      if (!res.success) {
        setError(res.error.message);
        return false;
      }
      setData(res.data);
      setError(null);
      if (isFetchedAhead(res)) return true;
      // Midpoint of the request approximates when the server read its clock
      setClockOffsetMs(new Date(res.data.serverTime).getTime() - (requestedAt + Date.now()) / 2);
    } catch {
      if (latestLoad.current === thisLoad) setError(SERVER_UNREACHABLE_RETRYING_MESSAGE);
    }
    return false;
  }, [assignmentId]);

  useEffect(() => {
    const stop = pollWhileVisible(load, POLL_MS);
    return () => {
      stop();
      latestLoad.current += 1;
    };
  }, [load]);

  const [startingIds, runStart] = useRowAction(load);
  const [resettingIds, runReset] = useRowAction(load);

  // Rows from before a failed refresh stay on screen
  useErrorSnackbar('live-grading-refresh', data ? error : null);

  return {
    courseTitle: course?.title,
    assignmentTitle,
    archived: course?.archived ?? false,
    submissions: data?.submissions ?? null,
    cooldowns: data?.cooldowns ?? [],
    clockOffsetMs,
    error: data ? null : error,
    onRetry: () => {
      setError(null);
      void load();
    },
    startingIds,
    onStartGrading: (submissionId: number) => void runStart(submissionId, () => startGrading(submissionId)),
    resettingIds,
    onResetCooldown: ({ submissionId, stepId, studentId }: LiveCooldownDto) =>
      void runReset(submissionId, () => resetCooldown(stepId, studentId)),
  };
}
