'use client';

import { useCallback, useEffect, useState } from 'react';
import { deleteUserFeedback, listUserFeedback } from '@/lib/api/user-feedback.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors } from '@/lib/notifications';
import {
  toFeedbackItem,
  type FeedbackCounts,
  type FeedbackItem,
  type FeedbackTypeFilter,
} from '@/app/components/user-feedback/types';

const actionError = actionErrors('admin-feedback');

const PAGE_SIZE = 25;

interface FeedbackData {
  /** The tab and page this is for; anything else means a load is in flight */
  key: string;
  items: FeedbackItem[];
  totalPages: number;
  counts: FeedbackCounts | null;
  error: string | null;
}

/** The platform admin Feedback page: what users sent, 25 at a time, by type, and deleting it. */
export function useAdminUserFeedbackPage() {
  const [typeFilter, setTypeFilter] = useState<FeedbackTypeFilter>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<FeedbackData | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  // Bumped after a delete to load the page again. It isn't in the key, so the list stays
  // on screen meanwhile
  const [reloadToken, setReloadToken] = useState(0);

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
        if (page > res.data.totalPages) {
          // The last page emptied (its only feedback was deleted): show the new last page
          setPage(res.data.totalPages);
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
        if (!cancelled) fail(SERVER_UNREACHABLE_MESSAGE);
      });
    return () => {
      cancelled = true;
    };
  }, [key, typeFilter, page, reloadToken]);

  const onTypeFilterChange = useCallback((filter: FeedbackTypeFilter) => {
    setTypeFilter(filter);
    setPage(1);
  }, []);

  const onPageChange = useCallback((next: number) => {
    setPage(next);
  }, []);

  const onDelete = useCallback(async (id: number) => {
    actionError.clear();
    setDeletingId(id);
    try {
      const res = await deleteUserFeedback(id);
      if (res.success) {
        setData((prev) => prev && { ...prev, items: prev.items.filter((item) => item.id !== id) });
      } else {
        actionError.show(res.error.message);
      }
      // Also after a failure: another admin may have deleted it first
      setReloadToken((n) => n + 1);
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    }
    setDeletingId(null);
  }, []);

  const onRetry = useCallback(() => {
    setData(null);
    setReloadToken((n) => n + 1);
  }, []);

  const current = data?.key === key ? data : null;

  return {
    items: current?.items ?? [],
    counts: data?.counts ?? null,
    loading: current === null,
    error: current?.error ?? null,
    onRetry,
    typeFilter,
    onTypeFilterChange,
    page,
    totalPages: data?.totalPages ?? 1,
    pageSize: PAGE_SIZE,
    onPageChange,
    deletingId,
    onDelete,
  };
}
