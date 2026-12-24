'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  getAppLog,
  getLoggingSettings,
  listAppLogs,
  listRequestLogs,
  updateLoggingSettings,
  type AppLogListItemDto,
  type LoggingSettingsDto,
  type RequestLogListItemDto,
} from '@/lib/api/admin-logs.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import {
  logFiltersFromSearchParams,
  logFiltersToSearchParams,
  toAppLogsQuery,
  toRequestLogsQuery,
  type AdminLogsFilters,
  type ExpandedLog,
  type LoggingSettingsDraft,
} from '@/app/components/admin-logs/types';

export const ADMIN_LOGS_PATH = '/teacher/logs';
const PAGE_SIZE = 50;
// Live mode checks for new rows this often, and fetches up to the API's page limit each time
const LIVE_POLL_MS = 3000;
const LIVE_PAGE_SIZE = 100;

interface LogsData {
  // Which filters this data was loaded for; loading is "data is for other filters"
  key: string;
  requests: RequestLogListItemDto[];
  logs: AppLogListItemDto[];
  nextCursor: number | null;
  error: string | null;
  loadedAt: number;
}

function toDraft(settings: LoggingSettingsDto): LoggingSettingsDraft {
  return {
    requestLogMode: settings.requestLogMode,
    logRetentionDays: String(settings.logRetentionDays),
    slowRequestMs: String(settings.slowRequestMs),
  };
}

/**
 * Rows never change once written, so a poll only adds rows that aren't shown yet. Ids are
 * handed out before a batch commits, so a row can turn up after rows with higher ids (the
 * worker and the API save separately); it is slotted in by id rather than skipped. If no
 * fetched row is shown yet there may be more in between, so the fresh page replaces the
 * list instead of leaving a gap.
 */
function withNewer<T extends { id: number }>(
  shown: T[],
  nextCursor: number | null,
  page: { items: T[]; nextCursor: number | null }
): { items: T[]; nextCursor: number | null } {
  const shownIds = new Set(shown.map((item) => item.id));
  const unseen = page.items.filter((item) => !shownIds.has(item.id));
  if (shown.length === 0 || (unseen.length === page.items.length && page.nextCursor !== null)) {
    return page;
  }
  if (unseen.length === 0) return { items: shown, nextCursor };
  return { items: [...unseen, ...shown].sort((a, b) => b.id - a.id), nextCursor };
}

/**
 * Container logic for the platform admin logs page: filters live in the URL, the
 * current tab's list loads (and pages) for them, a log row expands to its stack, and
 * the logging settings are edited in a modal. Only the tab on screen is fetched. In live
 * mode new rows are added at the top every few seconds while the browser tab is visible.
 */
export function useAdminLogsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = logFiltersFromSearchParams(new URLSearchParams(searchParams.toString()));
  const filtersKey = JSON.stringify(filters);

  const onFiltersChange = useCallback(
    (next: AdminLogsFilters) => {
      const query = logFiltersToSearchParams(next).toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname]
  );

  // --- The list for the current tab ---
  const [data, setData] = useState<LogsData | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    const current: AdminLogsFilters = JSON.parse(filtersKey);
    let cancelled = false;
    const now = Date.now();
    const load = async () => {
      try {
        if (current.tab === 'requests') {
          const res = await listRequestLogs({ ...toRequestLogsQuery(current, now), limit: PAGE_SIZE });
          if (cancelled) return;
          setData({
            key: filtersKey,
            requests: res.success ? res.data.items : [],
            logs: [],
            nextCursor: res.success ? res.data.nextCursor : null,
            error: res.success ? null : res.error.message,
            loadedAt: Date.now(),
          });
        } else {
          const res = await listAppLogs({ ...toAppLogsQuery(current, now), limit: PAGE_SIZE });
          if (cancelled) return;
          setData({
            key: filtersKey,
            requests: [],
            logs: res.success ? res.data.items : [],
            nextCursor: res.success ? res.data.nextCursor : null,
            error: res.success ? null : res.error.message,
            loadedAt: Date.now(),
          });
        }
      } catch {
        if (!cancelled) {
          setData({
            key: filtersKey,
            requests: [],
            logs: [],
            nextCursor: null,
            error: SERVER_UNREACHABLE_MESSAGE,
            loadedAt: Date.now(),
          });
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [filtersKey, refreshToken]);

  const isCurrent = data?.key === filtersKey;
  const nextCursor = isCurrent ? data.nextCursor : null;

  const loadMore = useCallback(async () => {
    if (nextCursor === null) return;
    const current: AdminLogsFilters = JSON.parse(filtersKey);
    const now = Date.now();
    setLoadingMore(true);
    try {
      if (current.tab === 'requests') {
        const res = await listRequestLogs({
          ...toRequestLogsQuery(current, now),
          cursor: nextCursor,
          limit: PAGE_SIZE,
        });
        if (res.success) {
          setData((prev) =>
            prev && prev.key === filtersKey
              ? {
                  ...prev,
                  requests: [...prev.requests, ...res.data.items],
                  nextCursor: res.data.nextCursor,
                  error: null,
                }
              : prev
          );
        } else {
          setData((prev) =>
            prev && prev.key === filtersKey
              ? { ...prev, error: res.error?.message ?? 'Failed to load more requests.' }
              : prev
          );
        }
      } else {
        const res = await listAppLogs({ ...toAppLogsQuery(current, now), cursor: nextCursor, limit: PAGE_SIZE });
        if (res.success) {
          setData((prev) =>
            prev && prev.key === filtersKey
              ? {
                  ...prev,
                  logs: [...prev.logs, ...res.data.items],
                  nextCursor: res.data.nextCursor,
                  error: null,
                }
              : prev
          );
        } else {
          setData((prev) =>
            prev && prev.key === filtersKey
              ? { ...prev, error: res.error?.message ?? 'Failed to load more logs.' }
              : prev
          );
        }
      }
    } catch {
      setData((prev) =>
        prev && prev.key === filtersKey
          ? { ...prev, error: 'Could not reach the server. Try again in a moment.' }
          : prev
      );
    } finally {
      setLoadingMore(false);
    }
  }, [filtersKey, nextCursor]);

  const refresh = useCallback(() => setRefreshToken((t) => t + 1), []);

  // --- Live mode ---
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!live) return;
    const current: AdminLogsFilters = JSON.parse(filtersKey);
    let cancelled = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void poll(), LIVE_POLL_MS);
    };

    const poll = async () => {
      if (inFlight) return;
      if (document.hidden) {
        schedule();
        return;
      }
      inFlight = true;
      const now = Date.now();
      try {
        if (current.tab === 'requests') {
          const res = await listRequestLogs({ ...toRequestLogsQuery(current, now), limit: LIVE_PAGE_SIZE });
          if (!cancelled && res.success) {
            setData((prev) => {
              if (!prev || prev.key !== filtersKey) return prev;
              const merged = withNewer(prev.requests, prev.nextCursor, res.data);
              return {
                ...prev,
                requests: merged.items,
                nextCursor: merged.nextCursor,
                error: null,
                loadedAt: Date.now(),
              };
            });
          }
        } else {
          const res = await listAppLogs({ ...toAppLogsQuery(current, now), limit: LIVE_PAGE_SIZE });
          if (!cancelled && res.success) {
            setData((prev) => {
              if (!prev || prev.key !== filtersKey) return prev;
              const merged = withNewer(prev.logs, prev.nextCursor, res.data);
              return {
                ...prev,
                logs: merged.items,
                nextCursor: merged.nextCursor,
                error: null,
                loadedAt: Date.now(),
              };
            });
          }
        }
      } catch {
        // The API is restarting or unreachable; the next poll tries again
      } finally {
        inFlight = false;
      }
      if (!cancelled) schedule();
    };

    const onVisible = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    schedule();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [live, filtersKey]);

  // --- An expanded log row ---
  const [expandedLog, setExpandedLog] = useState<ExpandedLog | null>(null);

  const onToggleLog = useCallback(
    (id: number) => {
      if (expandedLog?.id === id) {
        setExpandedLog(null);
        return;
      }
      setExpandedLog({ id, detail: null, error: null });
      getAppLog(id)
        .then((res) =>
          setExpandedLog((prev) =>
            prev?.id === id
              ? { id, detail: res.success ? res.data : null, error: res.success ? null : res.error.message }
              : prev
          )
        )
        .catch(() =>
          setExpandedLog((prev) =>
            prev?.id === id ? { id, detail: null, error: SERVER_UNREACHABLE_MESSAGE } : prev
          )
        );
    },
    [expandedLog]
  );

  // --- Settings ---
  const [settings, setSettings] = useState<LoggingSettingsDto | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<LoggingSettingsDraft | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Each opening starts from what is saved, not from an abandoned edit
  const onOpenSettings = useCallback(() => {
    if (settings) setSettingsDraft(toDraft(settings));
    setSettingsMessage(null);
    setSettingsOpen(true);
  }, [settings]);

  const onCloseSettings = useCallback(() => setSettingsOpen(false), []);

  useEffect(() => {
    let cancelled = false;
    getLoggingSettings()
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setSettingsMessage(res.error?.message ?? 'Failed to load logging settings.');
          return;
        }
        setSettings(res.data);
        setSettingsDraft(toDraft(res.data));
      })
      .catch(() => {
        if (!cancelled) setSettingsMessage('Could not reach the server. Try again in a moment.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSaveSettings = useCallback(async () => {
    if (!settingsDraft) return;
    const days = Number(settingsDraft.logRetentionDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setSettingsMessage('Log retention must be a whole number from 1 to 365 days.');
      return;
    }
    const slowRequestMs = Number(settingsDraft.slowRequestMs);
    if (!Number.isInteger(slowRequestMs) || slowRequestMs < 50 || slowRequestMs > 60_000) {
      setSettingsMessage('Slow request threshold must be between 50 and 60000 ms.');
      return;
    }
    setSavingSettings(true);
    setSettingsMessage(null);
    try {
      const res = await updateLoggingSettings({
        requestLogMode: settingsDraft.requestLogMode,
        logRetentionDays: days,
        slowRequestMs,
      });
      if (res.success) {
        setSettings(res.data);
        setSettingsDraft(toDraft(res.data));
        setSettingsOpen(false);
      } else {
        setSettingsMessage(res.error.message);
      }
    } catch {
      setSettingsMessage(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setSavingSettings(false);
    }
  }, [settingsDraft]);

  const requestHref = useCallback((id: number) => `${ADMIN_LOGS_PATH}/requests/${id}`, []);
  const gradingRunHref = useCallback((runId: number) => `/teacher/grading-runs/${runId}`, []);

  return {
    filters,
    onFiltersChange,
    requests: isCurrent ? data.requests : [],
    logs: isCurrent ? data.logs : [],
    loading: !isCurrent,
    error: data?.error ?? null,
    hasMore: nextCursor !== null,
    loadingMore,
    loadMore,
    refresh,
    live,
    onLiveChange: setLive,
    lastUpdatedAt: data?.loadedAt ?? null,
    requestHref,
    gradingRunHref,
    expandedLog,
    onToggleLog,
    settings,
    settingsOpen,
    onOpenSettings,
    onCloseSettings,
    settingsDraft,
    onSettingsDraftChange: setSettingsDraft,
    onSaveSettings,
    savingSettings,
    settingsMessage,
  };
}
