'use client';

import { useEffect, useState } from 'react';
import { getRequestLog, type RequestLogDetailDto } from '@/lib/api/admin-logs.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { ADMIN_LOGS_PATH } from './useAdminLogsPage';

/** Container logic for one recorded request: the request, its bodies and the logs it produced. */
export function useRequestLogDetail(id: number) {
  const [loaded, setLoaded] = useState<{
    id: number;
    request: RequestLogDetailDto | null;
    error: string | null;
  } | null>(null);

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
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({ id, request: null, error: SERVER_UNREACHABLE_MESSAGE });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const isCurrent = loaded?.id === id;
  const invalid = !Number.isInteger(id) || id <= 0;
  return {
    request: isCurrent ? loaded.request : null,
    loading: !invalid && !isCurrent,
    error: invalid ? 'Invalid request log link.' : isCurrent ? loaded.error : null,
    backHref: ADMIN_LOGS_PATH,
    gradingRunHref: (runId: number) => `/teacher/grading-runs/${runId}`,
    allLogsHref: (requestId: string) => `${ADMIN_LOGS_PATH}?tab=logs&requestId=${encodeURIComponent(requestId)}`,
  };
}
