'use client';

import { useCallback, useEffect, useState } from 'react';
import { listUserFeedback } from '@/lib/api/user-feedback.api';
import {
  toFeedbackItem,
  type FeedbackCounts,
  type FeedbackItem,
  type FeedbackTypeFilter,
} from '@/app/components/user-feedback/types';

const PAGE_SIZE = 25;

interface FeedbackData {
  /** The tab and page this is for; anything else means a load is in flight */
  key: string;
  items: FeedbackItem[];
  totalPages: number;
  counts: FeedbackCounts | null;
  error: string | null;
}

/** The platform admin Feedback page: what users sent, 25 at a time, by type. */
export function useAdminUserFeedbackPage() {
  const [typeFilter, setTypeFilter] = useState<FeedbackTypeFilter>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<FeedbackData | null>(null);

  const key = `${typeFilter}:${page}`;

  useEffect(() => {
    let cancelled = false;
    const fail = (error: string) => setData({ key, items: [], totalPages: 1, counts: null, error });
    listUserFeedback({
      type: typeFilter === 'all' ? undefined : typeFilter,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          fail(res.error.message);
          return;
        }
        setData({
          key,
          items: res.data.items.map(toFeedbackItem),
          totalPages: res.data.totalPages,
          counts: res.data.counts,
          error: null,
        });
      })
      .catch(() => {
        if (!cancelled) fail('Could not reach the server. Try again in a moment.');
      });
    return () => {
      cancelled = true;
    };
  }, [key, typeFilter, page]);

  const onTypeFilterChange = useCallback((filter: FeedbackTypeFilter) => {
    setTypeFilter(filter);
    setPage(1);
  }, []);

  const totalPages = data?.totalPages ?? 1;
  const onPreviousPage = useCallback(() => setPage((p) => Math.max(1, p - 1)), []);
  const onNextPage = useCallback(() => setPage((p) => Math.min(totalPages, p + 1)), [totalPages]);

  const current = data?.key === key ? data : null;

  return {
    items: current?.items ?? [],
    counts: data?.counts ?? null,
    loading: current === null,
    error: current?.error ?? null,
    typeFilter,
    onTypeFilterChange,
    page,
    totalPages,
    onPreviousPage,
    onNextPage,
  };
}
