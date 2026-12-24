'use client';

import { useCallback, useEffect, useState } from 'react';
import { pruneLabRuns, type StorageUserDto } from '@/lib/api/storage.api';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import { isTemporaryFailure, SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { BUSY_POLL_MS } from './useAdminStoragePage';
import { actionErrors, notifySuccess } from '@/lib/notifications';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('storage');

/**
 * One person's storage page: an admin looking at anyone (getUserStorage), or a teacher
 * looking at their own (getMyStorage). `load` must be stable (a module function or memoized).
 */
export function useStorageUser(load: () => Promise<ApiResponse<StorageUserDto>>) {
  const [storage, setStorage] = useState<StorageUserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const busy = Boolean(storage?.refreshing || storage?.images.some((i) => i.pendingRemoval));

  useEffect(() => {
    let cancelled = false;
    load()
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setStorage(res.data);
          setError(null);
        } else {
          setError(res.error.message);
          setCanRetry(isTemporaryFailure(res.error.code));
        }
      })
      .catch(() => {
        if (cancelled) return;
        setError(SERVER_UNREACHABLE_MESSAGE);
        setCanRetry(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load, reloadToken]);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setReloadToken((t) => t + 1), BUSY_POLL_MS);
    return () => clearTimeout(timer);
  }, [busy, reloadToken]);

  const onPruneLabRuns = useCallback(async (labId: number) => {
    actionError.clear();
    setPendingAction(`lab:${labId}`);
    try {
      const res = await pruneLabRuns(labId);
      if (res.success) {
        notifySuccess(`Deleted ${res.data.deletedRuns} old runs. Recalculating storage usage...`);
      } else {
        actionError.show(res.error.message);
      }
    } catch {
      actionError.show(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setPendingAction(null);
      setReloadToken((t) => t + 1);
    }
  }, []);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadToken((t) => t + 1);
  }, []);

  useErrorSnackbar('storage-refresh', storage ? error : null);

  return {
    storage,
    loading,
    error: storage ? null : error,
    onRetry: canRetry ? retry : undefined,
    pendingAction,
    onPruneLabRuns,
  };
}
