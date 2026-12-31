'use client';

import { useCallback, useEffect, useState } from 'react';
import { listCheckConfirmations, type CheckConfirmationsDto } from '@/lib/api/grader-configs.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { useErrorSnackbar } from './useErrorSnackbar';

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

/** Confirmed grader checks across the platform, searched and paged on the server. */
export function useCheckConfirmations() {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CheckConfirmationsDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  // A new search starts again from the first page
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    listCheckConfirmations({ search: debounced || undefined, page, pageSize: PAGE_SIZE })
      .then((res) => {
        if (cancelled) return;
        if (res.success) setData(res.data);
        setError(res.success ? null : res.error.message);
      })
      .catch(() => {
        if (!cancelled) setError(SERVER_UNREACHABLE_MESSAGE);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, page, reloadToken]);

  const onRetry = useCallback(() => {
    setError(null);
    setReloadToken((t) => t + 1);
  }, []);

  useErrorSnackbar('confirmations-refresh', data ? error : null);

  return {
    confirmations: data,
    error: data ? null : error,
    onRetry,
    search,
    onSearchChange: setSearch,
    /** The search the rows shown are for. */
    isSearching: debounced !== '',
    onPageChange: setPage,
  };
}
