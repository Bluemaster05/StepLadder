'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  listGraderStudents,
  type GraderQueueStudentDto,
  type GraderStudentsQuery,
  type GraderStudentsResponseDto,
} from '@/lib/api/grader-queue.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import type { GraderStudentList } from '@/app/components/assignment-grader/types';

export const STUDENTS_PAGE_SIZE = 50;
const NO_STUDENTS: GraderQueueStudentDto[] = [];

interface LoadedPage {
  key: string;
  data: GraderStudentsResponseDto | null;
  error: string | null;
}

interface UseGraderStudentsOptions {
  /** The students are listed, or being paged through one by one */
  enabled: boolean;
  /** A student is open: their row is refreshed once they are closed */
  paused: boolean;
}

/** The grader's students, a page at a time. The server searches, sorts and counts. */
export function useGraderStudents(
  filters: Omit<GraderStudentsQuery, 'page' | 'pageSize'>,
  { enabled, paused }: UseGraderStudentsOptions
): GraderStudentList {
  const filterKey = JSON.stringify(filters);
  // A page belongs to its filters, so new filters start at the first one
  const [chosen, setChosen] = useState({ filterKey, page: 1 });
  const page = chosen.filterKey === filterKey ? chosen.page : 1;
  const [loaded, setLoaded] = useState<LoadedPage | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const loadedKey = useRef<string | null>(null);

  const query = useMemo<GraderStudentsQuery>(
    () => ({ ...(JSON.parse(filterKey) as typeof filters), page, pageSize: STUDENTS_PAGE_SIZE }),
    [filterKey, page]
  );
  const key = JSON.stringify([query, reloadToken]);

  useEffect(() => {
    if (!enabled || (paused && loadedKey.current === key)) return;
    let cancelled = false;
    listGraderStudents(query)
      .catch(() => null)
      .then((res) => {
        if (cancelled) return;
        // Rows already on screen stay when only refreshing them fails
        if (!res?.success && loadedKey.current === key) return;
        loadedKey.current = res?.success ? key : null;
        setLoaded(
          res?.success
            ? { key, data: res.data, error: null }
            : { key, data: null, error: res?.error?.message ?? SERVER_UNREACHABLE_MESSAGE }
        );
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, paused, query, key]);

  const loading = loaded?.key !== key;
  const data = loading ? null : loaded.data;
  return {
    rows: data?.items ?? NO_STUDENTS,
    page,
    pageSize: STUDENTS_PAGE_SIZE,
    // Kept while the next page loads, so the pager doesn't disappear
    total: loaded?.data?.total ?? 0,
    totalPages: loaded?.data?.totalPages ?? 1,
    loading,
    error: loading ? null : loaded.error,
    onRetry: () => setReloadToken((token) => token + 1),
    onPageChange: (next) => setChosen({ filterKey, page: next }),
  };
}
