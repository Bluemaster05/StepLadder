'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { listRequestLogs, type RequestLogListItemDto } from '@/lib/api/admin-logs.api';
import {
  getEndpointPerformance,
  getRequestPerformance,
  getServerPerformance,
  updateEndpointLimits,
  type EndpointPerformanceDto,
  type RequestPerformanceDto,
  type ServerPerformanceDto,
} from '@/lib/api/admin-performance.api';
import {
  draftToLimits,
  limitsToDraft,
  performanceFiltersFromSearchParams,
  performanceFiltersToSearchParams,
  rangeBounds,
  type EndpointLimitsDraft,
  type PerformanceFilters,
} from '@/app/components/admin-performance/types';
import { ADMIN_LOGS_PATH } from './useAdminLogsPage';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { useErrorSnackbar } from './useErrorSnackbar';
import { isFetchedAhead } from '@/lib/api/sharedRequest';
import { pollWhileVisible } from '@/lib/pollWhileVisible';

const SLOWEST_SHOWN = 10;
const POLL_MS = 30_000;

interface PerformanceData {
  performance: RequestPerformanceDto | null;
  endpoints: EndpointPerformanceDto[] | null;
  server: ServerPerformanceDto | null;
  slowest: RequestLogListItemDto[];
}

interface LoadResult {
  // Which load this came from; loading is "the latest load hasn't finished"
  key: string;
  data: PerformanceData | null;
  error: string | null;
  loadedAt: number;
}

async function loadPerformance(
  { range, endpoint }: PerformanceFilters,
  now: number
): Promise<{ data: PerformanceData; error: string | null; wasFetchedAhead: boolean }> {
  const bounds = rangeBounds(range, now);
  const [performance, endpoints, server, slowest] = await Promise.all([
    getRequestPerformance({ ...bounds, ...endpoint }),
    endpoint ? null : getEndpointPerformance(bounds),
    getServerPerformance(bounds),
    listRequestLogs({ ...bounds, ...endpoint, sort: 'slowest', limit: SLOWEST_SHOWN }),
  ]);
  const failed = [performance, endpoints, server, slowest].find((res) => res && !res.success);
  return {
    data: {
      performance: performance.data,
      endpoints: endpoints?.data ?? null,
      server: server.data,
      // Failed requests are logged however fast they were, so leave out the ones that weren't slow
      slowest: (slowest.data?.items ?? []).filter(
        (request) => request.durationMs >= (performance.data?.slowRequestMs ?? 0)
      ),
    },
    error: failed?.error?.message ?? null,
    wasFetchedAhead: isFetchedAhead(performance),
  };
}

/**
 * Container logic for the platform admin performance page: the range and endpoint live in
 * the URL, and everything on the page loads for them together so the numbers agree.
 */
export function useAdminPerformancePage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = performanceFiltersFromSearchParams(new URLSearchParams(searchParams.toString()));
  const filtersKey = JSON.stringify(filters);
  const [refreshToken, setRefreshToken] = useState(0);
  const loadKey = `${refreshToken} ${filtersKey}`;
  const [result, setResult] = useState<LoadResult | null>(null);

  const onFiltersChange = useCallback(
    (next: PerformanceFilters) => {
      const query = performanceFiltersToSearchParams(next).toString();
      const href = query ? `${pathname}?${query}` : pathname;
      // Back should return from one endpoint to the list
      router.push(href, { scroll: false });
    },
    [router, pathname]
  );

  useEffect(() => {
    const current: PerformanceFilters = JSON.parse(filtersKey);
    let cancelled = false;
    const load = async () => {
      const now = Date.now();
      try {
        const { data, error, wasFetchedAhead } = await loadPerformance(current, now);
        // A failed refresh keeps the numbers on screen
        if (!cancelled) {
          setResult((prev) =>
            error && prev?.key === loadKey && prev.data ? { ...prev, error } : { key: loadKey, data, error, loadedAt: now }
          );
        }
        return wasFetchedAhead;
      } catch {
        if (!cancelled) {
          setResult((prev) => ({
            key: loadKey,
            data: prev?.data ?? null,
            error: SERVER_UNREACHABLE_MESSAGE,
            loadedAt: prev?.loadedAt ?? now,
          }));
        }
        return false;
      }
    };
    const stop = pollWhileVisible(load, POLL_MS);
    return () => {
      cancelled = true;
      stop();
    };
  }, [filtersKey, loadKey]);

  const onRefresh = useCallback(() => setRefreshToken((token) => token + 1), []);
  // --- The limits of the endpoint on screen ---
  // Null while the dialog is closed
  const [limitsDraft, setLimitsDraft] = useState<EndpointLimitsDraft | null>(null);
  const [savingLimits, setSavingLimits] = useState(false);
  const [limitsMessage, setLimitsMessage] = useState<string | null>(null);
  const { endpoint } = filters;
  const limits = result?.key === loadKey ? (result.data?.performance?.limits ?? null) : null;

  const onEditLimits = () => {
    if (!limits) return;
    setLimitsDraft(limitsToDraft(limits));
    setLimitsMessage(null);
  };
  const onCloseLimits = useCallback(() => setLimitsDraft(null), []);

  const onSaveLimits = async () => {
    if (!endpoint || !limitsDraft) return;
    const next = draftToLimits(limitsDraft);
    if (!next) {
      setLimitsMessage('Thresholds must be whole numbers between 1 and 600000 ms.');
      return;
    }
    setSavingLimits(true);
    setLimitsMessage(null);
    try {
      const res = await updateEndpointLimits({ ...endpoint, ...next });
      if (res.success) {
        setLimitsDraft(null);
        onRefresh();
      } else {
        setLimitsMessage(res.error.message);
      }
    } catch {
      setLimitsMessage(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setSavingLimits(false);
    }
  };

  // Part of the page can fail while the rest loads; without the numbers there's nothing to show
  const hasData = Boolean(result?.data?.performance);
  const loadError = result?.error ?? null;
  useErrorSnackbar('performance-load', hasData ? loadError : null);

  const requestHref = useCallback((id: number) => `${ADMIN_LOGS_PATH}/requests/${id}`, []);

  return {
    filters,
    onFiltersChange,
    performance: result?.data?.performance ?? null,
    endpoints: result?.data?.endpoints ?? null,
    server: result?.data?.server ?? null,
    slowest: result?.data?.slowest ?? [],
    loading: result?.key !== loadKey,
    error: hasData ? null : loadError,
    loadedAt: result?.loadedAt ?? null,
    onRefresh,
    requestHref,
    logSettingsHref: ADMIN_LOGS_PATH,
    flaggedHref: `${ADMIN_LOGS_PATH}?range=${filters.range}&flagged=true`,
    limitsDraft,
    onEditLimits,
    onLimitsDraftChange: setLimitsDraft,
    onSaveLimits,
    onCloseLimits,
    savingLimits,
    limitsMessage,
  };
}
