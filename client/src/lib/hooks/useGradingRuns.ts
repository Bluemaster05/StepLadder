'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getGradingHealth,
  getGradingRunsSummary,
  listGradingRuns,
  type GradingHealthDto,
  type GradingRunListItemDto,
  type GradingRunsSummaryDto,
} from '@/lib/api/grading-runs.api';
import {
  toFilterQuery,
  toScopeQuery,
  type GradingRunsFilters,
} from '@/app/components/grading-runs/types';
import { SERVER_UNREACHABLE_MESSAGE, SERVER_UNREACHABLE_RETRYING_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors } from '@/lib/notifications';
import { useErrorSnackbar } from './useErrorSnackbar';
import { isFetchedAhead } from '@/lib/api/sharedRequest';

const actionError = actionErrors('grading-runs-more');

const PAGE_SIZE = 50;
// The list endpoint returns at most this many rows per request
const MAX_REFRESH_ROWS = 100;
// Refresh often enough that the page tracks runs as they change, and new runs show up promptly
const POLL_MS = 2000;

interface RunsData {
  // Which filters this data was loaded for; loading is "data is for other filters"
  key: string;
  health: GradingHealthDto | null;
  summary: GradingRunsSummaryDto | null;
  runs: GradingRunListItemDto[];
  nextCursor: number | null;
  error: string | null;
  lastUpdatedAt: number;
}

/**
 * Loads the runs table, summary and queue health for `filters`, and keeps them fresh:
 * right away if they were fetched ahead, then every 2s while the tab is visible, and right away when it becomes visible again.
 * Network errors are retried rather than stopping the poll.
 */
export function useGradingRuns(filters: GradingRunsFilters) {
  const filtersKey = JSON.stringify(filters);
  const [data, setData] = useState<RunsData | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  // Rows currently shown, so a refresh re-fetches all of them (up to one request's worth)
  const shownRowsRef = useRef(0);

  useEffect(() => {
    const current: GradingRunsFilters = JSON.parse(filtersKey);
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    let isFirstLoad = true;

    const schedule = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), delay);
    };

    const load = async () => {
      if (inFlight) return;
      if (document.hidden && !isFirstLoad) {
        schedule(POLL_MS);
        return;
      }
      inFlight = true;
      let nextDelay = POLL_MS;
      const query = toFilterQuery(current, Date.now());
      const limit = isFirstLoad
        ? PAGE_SIZE
        : Math.min(MAX_REFRESH_ROWS, Math.max(PAGE_SIZE, shownRowsRef.current));
      try {
        const [health, summary, list] = await Promise.all([
          getGradingHealth(toScopeQuery(current)),
          getGradingRunsSummary(query),
          listGradingRuns({ ...query, limit }),
        ]);
        if (cancelled) return;
        if (isFetchedAhead(list)) nextDelay = 0;

        // More rows than one request can bring back: refresh the newest and keep the rest
        const keepExtraPages = !isFirstLoad && shownRowsRef.current > MAX_REFRESH_ROWS;
        setData((prev) => {
          let runs = prev?.runs ?? [];
          let nextCursor = prev?.nextCursor ?? null;
          if (list.success && keepExtraPages) {
            const fresh = new Set(list.data.items.map((run) => run.id));
            const oldest = Math.min(...fresh);
            runs = [...list.data.items, ...runs.filter((run) => run.id < oldest)];
          } else if (list.success) {
            runs = list.data.items;
            nextCursor = list.data.nextCursor;
          }
          shownRowsRef.current = runs.length;
          return {
            key: filtersKey,
            health: health.success ? health.data : (prev?.health ?? null),
            summary: summary.success ? summary.data : (prev?.summary ?? null),
            runs,
            nextCursor,
            error: [health, summary, list].find((r) => !r.success)?.error?.message ?? null,
            lastUpdatedAt: Date.now(),
          };
        });
      } catch {
        // "Failed to fetch": the API is restarting or unreachable
        if (!cancelled) {
          setData((prev) =>
            prev
              ? { ...prev, error: SERVER_UNREACHABLE_RETRYING_MESSAGE }
              : {
                  key: filtersKey,
                  health: null,
                  summary: null,
                  runs: [],
                  nextCursor: null,
                  error: SERVER_UNREACHABLE_RETRYING_MESSAGE,
                  lastUpdatedAt: Date.now(),
                }
          );
        }
      } finally {
        inFlight = false;
        isFirstLoad = false;
      }
      if (!cancelled) schedule(nextDelay);
    };

    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    void load();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [filtersKey, refreshToken]);

  const nextCursor = data?.key === filtersKey ? data.nextCursor : null;

  const loadMore = useCallback(async () => {
    if (nextCursor === null) return;
    actionError.clear();
    setLoadingMore(true);
    try {
      const current: GradingRunsFilters = JSON.parse(filtersKey);
      const res = await listGradingRuns({
        ...toFilterQuery(current, Date.now()),
        cursor: nextCursor,
        limit: PAGE_SIZE,
      });
      if (res.success) {
        setData((prev) => {
          if (!prev || prev.key !== filtersKey) return prev;
          const seen = new Set(prev.runs.map((r) => r.id));
          const runs = [...prev.runs, ...res.data.items.filter((r) => !seen.has(r.id))];
          shownRowsRef.current = runs.length;
          return { ...prev, runs, nextCursor: res.data.nextCursor };
        });
      } else {
        actionError.show(res.error.message);
      }
    } catch {
      // The button stays in place, so it can be tried again
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setLoadingMore(false);
    }
  }, [filtersKey, nextCursor]);

  const refresh = useCallback(() => setRefreshToken((t) => t + 1), []);

  const onRetry = useCallback(() => {
    setData(null);
    refresh();
  }, [refresh]);

  const isCurrent = data?.key === filtersKey;
  const loadError = data?.error ?? null;
  // It keeps trying every few seconds; rows from before the failure stay on screen
  const hasRuns = isCurrent && data.runs.length > 0;
  useErrorSnackbar('grading-runs-refresh', hasRuns ? loadError : null);

  return {
    health: data?.health ?? null,
    summary: isCurrent ? data.summary : null,
    runs: isCurrent ? data.runs : [],
    hasMore: nextCursor !== null,
    loading: !isCurrent,
    loadingMore,
    error: hasRuns ? null : loadError,
    onRetry,
    lastUpdatedAt: data?.lastUpdatedAt ?? null,
    loadMore,
    refresh,
  };
}
