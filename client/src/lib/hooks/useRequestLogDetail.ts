'use client';

import { useCallback, useEffect, useState } from 'react';
import { getRequestLog, type RequestLogDetailDto } from '@/lib/api/admin-logs.api';
import { ADMIN_LOGS_PATH } from './useAdminLogsPage';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';

/** Container logic for one recorded request: the request, its bodies and the logs it produced. */
export function useRequestLogDetail(id: number) {
  const [loaded, setLoaded] = useState<{
    id: number;
    request: RequestLogDetailDto | null;
    error: string | null;
    canRetry?: boolean;
  } | null>(null);
  // Changing it loads the request again
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) return;
    let cancelled = false;
    getRequestLog(id)
      .then((res) => {
        if (cancelled) return;
        setLoaded({
          id,
          request: res.success ? res.data : null,
          error: res.success ? null : res.error.message,
          canRetry: !res.success && isTemporaryFailure(res.error.code),
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({ id, request: null, error: SERVER_UNREACHABLE_MESSAGE, canRetry: true });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  const retry = useCallback(() => {
    setLoaded(null);
    setReloadKey((key) => key + 1);
  }, []);

  const isCurrent = loaded?.id === id;
  const invalid = !Number.isInteger(id) || id <= 0;
  return {
    request: isCurrent ? loaded.request : null,
    loading: !invalid && !isCurrent,
    error: invalid ? 'Invalid request log link.' : isCurrent ? loaded.error : null,
    onRetry: isCurrent && loaded.canRetry ? retry : undefined,
    backHref: ADMIN_LOGS_PATH,
    gradingRunHref: (runId: number) => `/teacher/grading-runs/${runId}`,
    allLogsHref: (requestId: string) => `${ADMIN_LOGS_PATH}?tab=logs&requestId=${encodeURIComponent(requestId)}`,
  };
}
