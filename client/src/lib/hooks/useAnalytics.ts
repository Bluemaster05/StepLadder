'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  exportAssignmentAnalytics,
  getAssignmentAnalytics,
  getAssignmentTimeline,
  getCourseAnalytics,
  getStepAnalytics,
  type AssignmentAnalyticsDto,
  type CourseAnalyticsDto,
  type StepAnalyticsDto,
  type TimelineDto,
} from '@/lib/api/analytics.api';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import { loadErrorMessage, required } from '@/lib/api/required';
import { actionErrors } from '@/lib/notifications';
import { saveFile } from '@/lib/saveFile';

interface Loaded<T> {
  /** Which load this came from; loading is "the latest load hasn't finished" */
  key: string;
  data: T | null;
  error: string | null;
}

/** Loads something again whenever `key` changes, keeping only the newest answer. */
function useLoaded<T>(key: string, load: () => Promise<ApiResponse<T>>, enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const loadKey = `${key} ${attempt}`;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    load()
      .then((res) => {
        const data = required(res);
        if (!cancelled) setLoaded({ key: loadKey, data, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoaded({ key: loadKey, data: null, error: loadErrorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
    // `load` is a new function on every render; `key` says when it would load something else
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey, enabled]);

  const onRetry = useCallback(() => setAttempt((n) => n + 1), []);
  const loading = loaded?.key !== loadKey;
  return { data: loaded?.data ?? null, loading, loadError: loading ? null : (loaded?.error ?? null), onRetry };
}

const TIMELINE_PAGE_SIZE = 15;
const exportError = actionErrors('export-analytics');

/** The assignment's analytics. The timeline loads once it is `showTimeline`, a page at a time. */
export function useAssignmentAnalytics(assignmentId: number, showTimeline: boolean) {
  const analytics = useLoaded<AssignmentAnalyticsDto>(`assignment ${assignmentId}`, () =>
    getAssignmentAnalytics(assignmentId)
  );
  const [page, setPage] = useState(1);
  const timeline = useLoaded<TimelineDto>(
    `timeline ${assignmentId} ${page}`,
    () => getAssignmentTimeline(assignmentId, page, TIMELINE_PAGE_SIZE),
    showTimeline
  );
  const [isExporting, setIsExporting] = useState(false);

  const onExport = async () => {
    exportError.clear();
    setIsExporting(true);
    // COPY-AUDIT: claude-opus
    const failed = 'Could not export analytics.';
    try {
      const res = await exportAssignmentAnalytics(assignmentId);
      if (res.success) saveFile(res.data.file, res.data.fileName);
      else exportError.show(failed, { details: [res.error.message] });
    } catch {
      exportError.show(failed);
    } finally {
      setIsExporting(false);
    }
  };

  return {
    ...analytics,
    timeline: {
      data: timeline.data,
      loading: timeline.loading,
      error: timeline.loadError,
      onRetry: timeline.onRetry,
      onPageChange: setPage,
    },
    isExporting,
    onExport: () => void onExport(),
  };
}

export function useStepAnalytics(stepId: number) {
  return useLoaded<StepAnalyticsDto>(`step ${stepId}`, () => getStepAnalytics(stepId));
}

export function useCourseAnalytics(courseId: number) {
  return useLoaded<CourseAnalyticsDto>(`course ${courseId}`, () => getCourseAnalytics(courseId));
}
