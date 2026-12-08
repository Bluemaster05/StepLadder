'use client';

import { useCallback, useEffect, useState } from 'react';
import { pruneLabRuns, type StorageUserDto } from '@/lib/api/storage.api';
import type { ApiResponse } from '@/lib/api/types/ApiResponse.type';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { BUSY_POLL_MS } from './useAdminStoragePage';

/**
 * One person's storage page: an admin looking at anyone (getUserStorage), or a teacher
 * looking at their own (getMyStorage). `load` must be stable (a module function or memoized).
 */
export function useStorageUser(load: () => Promise<ApiResponse<StorageUserDto>>) {
  const [storage, setStorage] = useState<StorageUserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
        }
      })
      .catch(() => {
        if (!cancelled) setError(SERVER_UNREACHABLE_MESSAGE);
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
    setPendingAction(`lab:${labId}`);
    try {
      const res = await pruneLabRuns(labId);
      if (res.success) {
        setNotice(`Deleted ${res.data.deletedRuns} old runs. Measuring again...`);
        setError(null);
      } else {
        setError(res.error.message);
      }
    } catch {
      setError(SERVER_UNREACHABLE_MESSAGE);
    } finally {
      setPendingAction(null);
      setReloadToken((t) => t + 1);
    }
  }, []);

  return { storage, loading, error, notice, pendingAction, onPruneLabRuns };
}
