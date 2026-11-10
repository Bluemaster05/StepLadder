"use client";

import { useEffect, useState } from "react";
import { searchUsers } from "@/lib/api/users.api";
import { getGradingHealth, getGradingRunsSummary } from "@/lib/api/grading-runs.api";
import { getLoggingSettings, listAppLogs, listRequestLogs } from "@/lib/api/admin-logs.api";
import { listJobs } from "@/lib/api/admin-jobs.api";
import { getGraderLimits, listGraderConfigs } from "@/lib/api/grader-configs.api";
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

/** One page of logs; a full page with more after it is shown as "100+". */
const LOG_COUNT_LIMIT = 100;
const RECENT_LOG_ROWS = 5;

/** Runs one request; a failure leaves just that part of the page empty. */
async function attempt<T>(load: () => Promise<ApiResponse<T>>): Promise<T | null> {
  try {
    const res = await load();
    return res.success ? res.data : null;
  } catch {
    return null;
  }
}

function toCappedCount(page: { items: unknown[]; nextCursor: number | null } | null): CappedCount | null {
  return page ? { count: page.items.length, hasMore: page.nextCursor !== null } : null;
}

async function loadAdminDashboardData(): Promise<AdminDashboardData> {
  const now = Date.now();
  const dayAgo = new Date(now - DAY_MS).toISOString();
  const weekAgo = new Date(now - 7 * DAY_MS).toISOString();

  const [users, health, summary, errors, failedRequests, recentLogs, jobs, limits, settings, configs] =
    await Promise.all([
      attempt(() => searchUsers({ pageSize: 1 })),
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

  return {
    userCounts: users?.counts ?? null,
    health,
    summary,
    errors: toCappedCount(errors),
    failedRequests: toCappedCount(failedRequests),
    recentLogs: recentLogs?.items ?? [],
    jobs: jobs ?? [],
    limits,
    settings,
    configCount: configs ? configs.length : null,
  };
}

export default function AdminDashboardPage() {
  const userName = useGreetingName();
  const today = useToday();
  const [data, setData] = useState<AdminDashboardData>(EMPTY_ADMIN_DASHBOARD);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    loadAdminDashboardData()
      .then((loaded) => {
        if (!cancelled) setData(loaded);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <AdminDashboardView userName={userName} today={today} loading={loading} {...data} />;
}
