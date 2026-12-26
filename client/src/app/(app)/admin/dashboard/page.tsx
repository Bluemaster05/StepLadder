"use client";

import { useEffect, useState } from "react";
import { getPlatformCourseTotals } from "@/lib/api/courses.api";
import { searchUsers } from "@/lib/api/users.api";
import { getGradingHealth, getGradingRunsSummary } from "@/lib/api/grading-runs.api";
import { getLoggingSettings, listAppLogs, listRequestLogs } from "@/lib/api/admin-logs.api";
import { listJobs } from "@/lib/api/admin-jobs.api";
import { getGraderLimits, listGraderConfigs } from "@/lib/api/grader-configs.api";
import { isFetchedAhead } from "@/lib/api/sharedRequest";
import { pollWhileVisible } from "@/lib/pollWhileVisible";
import { useErrorSnackbar } from "@/lib/hooks/useErrorSnackbar";
import type { ApiResponse } from "@/lib/api/types/ApiResponse.type";
import {
  AdminDashboardView,
  DAY_MS,
  EMPTY_ADMIN_DASHBOARD,
  type AdminDashboardData,
  type CappedCount,
} from "@/app/components/dashboard";
import { useGreetingName } from "@/lib/hooks/useGreetingName";
import { useToday } from "@/lib/hooks/useToday";
import { loadErrorMessage } from "@/lib/api/required";

/** One page of logs; a full page with more after it is shown as "100+". */
const LOG_COUNT_LIMIT = 100;
const RECENT_LOG_ROWS = 5;
const POLL_MS = 30_000;

function toCappedCount(page: { items: unknown[]; nextCursor: number | null } | null): CappedCount | null {
  return page ? { count: page.items.length, hasMore: page.nextCursor !== null } : null;
}

async function loadAdminDashboardData(): Promise<{ data: AdminDashboardData; wasFetchedAhead: boolean }> {
  let wasFetchedAhead = false;
  // Runs one request; a failure leaves just that part of the page empty
  const attempt = async <T,>(load: () => Promise<ApiResponse<T>>): Promise<T | null> => {
    try {
      const res = await load();
      if (isFetchedAhead(res)) wasFetchedAhead = true;
      return res.success ? res.data : null;
    } catch {
      return null;
    }
  };

  const now = Date.now();
  const dayAgo = new Date(now - DAY_MS).toISOString();
  const weekAgo = new Date(now - 7 * DAY_MS).toISOString();

  const [users, courseTotals, health, summary, errors, failedRequests, recentLogs, jobs, limits, settings, configs] =
    await Promise.all([
      attempt(() => searchUsers({ pageSize: 1 })),
      attempt(getPlatformCourseTotals),
      attempt(() => getGradingHealth({})),
      attempt(() => getGradingRunsSummary({ from: weekAgo })),
      attempt(() => listAppLogs({ level: "ERROR", from: dayAgo, limit: LOG_COUNT_LIMIT })),
      attempt(() => listRequestLogs({ status: "5xx", from: dayAgo, limit: LOG_COUNT_LIMIT })),
      attempt(() => listAppLogs({ limit: RECENT_LOG_ROWS })),
      attempt(listJobs),
      attempt(getGraderLimits),
      attempt(getLoggingSettings),
      attempt(listGraderConfigs),
    ]);

  // Any one of these can fail on its own and shows as a dash
  if (!users && !courseTotals && !health && !summary && !errors && !jobs) {
    throw new Error("Nothing on the admin dashboard could be loaded");
  }

  return {
    data: {
      userCounts: users?.counts ?? null,
      courseTotals,
      health,
      summary,
      errors: toCappedCount(errors),
      failedRequests: toCappedCount(failedRequests),
      recentLogs: recentLogs?.items ?? null,
      jobs,
      limits,
      settings,
      configCount: configs ? configs.length : null,
    },
    wasFetchedAhead,
  };
}

/** What a refresh couldn't load stays as it was. */
function withRefreshed(shown: AdminDashboardData, loaded: AdminDashboardData): AdminDashboardData {
  return {
    userCounts: loaded.userCounts ?? shown.userCounts,
    courseTotals: loaded.courseTotals ?? shown.courseTotals,
    health: loaded.health ?? shown.health,
    summary: loaded.summary ?? shown.summary,
    errors: loaded.errors ?? shown.errors,
    failedRequests: loaded.failedRequests ?? shown.failedRequests,
    recentLogs: loaded.recentLogs ?? shown.recentLogs,
    jobs: loaded.jobs ?? shown.jobs,
    limits: loaded.limits ?? shown.limits,
    settings: loaded.settings ?? shown.settings,
    configCount: loaded.configCount ?? shown.configCount,
  };
}

export default function AdminDashboardPage() {
  const userName = useGreetingName();
  const today = useToday();
  const [data, setData] = useState<AdminDashboardData>(EMPTY_ADMIN_DASHBOARD);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  useErrorSnackbar("admin-dashboard-refresh", refreshError);
  // Changing it loads the page again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let hasData = false;
    const load = async () => {
      try {
        const { data: loaded, wasFetchedAhead } = await loadAdminDashboardData();
        if (cancelled) return false;
        hasData = true;
        setData((shown) => withRefreshed(shown, loaded));
        setLoadError(null);
        setRefreshError(null);
        return wasFetchedAhead;
      } catch (err: unknown) {
        if (cancelled) return false;
        if (hasData) setRefreshError(loadErrorMessage(err));
        else setLoadError(loadErrorMessage(err));
        return false;
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    const stop = pollWhileVisible(load, POLL_MS);
    return () => {
      cancelled = true;
      stop();
    };
  }, [reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  };

  return (
    <AdminDashboardView
      userName={userName}
      today={today}
      loading={loading}
      loadError={loadError}
      onRetry={handleRetry}
      {...data}
    />
  );
}
