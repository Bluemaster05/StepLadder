'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getStorageOverview,
  pruneDanglingImages,
  pruneLabRuns,
  refreshStorage,
  removeStorageImage,
  type StorageOverviewDto,
} from '@/lib/api/storage.api';
import { SERVER_UNREACHABLE_MESSAGE } from '@/lib/api/errorMessage';
import { actionErrors, notifySuccess } from '@/lib/notifications';
import { useErrorSnackbar } from './useErrorSnackbar';

const actionError = actionErrors('storage');

export const ADMIN_STORAGE_PATH = '/teacher/storage';
// While something is being measured or removed, check often so the page shows the result
export const BUSY_POLL_MS = 3000;

export function storageUserHref(userId: number): string {
  return `${ADMIN_STORAGE_PATH}/users/${userId}`;
}

export function labHref(labId: number): string {
  return `/teacher/playground/${labId}`;
}

/** Whether the page is waiting on a measurement, a cleanup or an image removal. */
export function storageBusy(overview: StorageOverviewDto | null): boolean {
  if (!overview) return false;
  return (
    overview.files.refreshing ||
    overview.docker.refreshing ||
    overview.images.some((image) => image.pendingRemoval)
  );
}

/** The platform admin Storage page: usage, and the actions that free space. */
export function useAdminStoragePage() {
  const [overview, setOverview] = useState<StorageOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The action being sent, e.g. "refresh", "dangling", "image:<id>", "lab:<id>"
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const busy = storageBusy(overview);

  useEffect(() => {
    let cancelled = false;
    getStorageOverview()
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setOverview(res.data);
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
  }, [reloadToken]);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setReloadToken((t) => t + 1), BUSY_POLL_MS);
    return () => clearTimeout(timer);
  }, [busy, reloadToken]);

  const act = useCallback(
    async (
      key: string,
      send: () => Promise<{ success: boolean; error: { message: string } | null }>,
      done?: string
    ) => {
      actionError.clear();
      setPendingAction(key);
      try {
        const res = await send();
        if (res.success) {
          if (done) notifySuccess(done);
        } else {
          actionError.show(res.error?.message ?? 'Action failed.');
        }
      } catch {
        actionError.show(SERVER_UNREACHABLE_MESSAGE);
      } finally {
        setPendingAction(null);
        setReloadToken((t) => t + 1);
      }
    },
    []
  );

  const onRefresh = useCallback(
    () => act('refresh', refreshStorage, 'Recalculating storage usage...'),
    [act]
  );
  const onPruneDangling = useCallback(
    () => act('dangling', pruneDanglingImages, 'Removing dangling images and unused build cache...'),
    [act]
  );
  const onRemoveImage = useCallback(
    (imageId: string) =>
      act(`image:${imageId}`, () => removeStorageImage(imageId), 'Removing image...'),
    [act]
  );
  const onPruneLabRuns = useCallback(
    (labId: number) =>
      act(
        `lab:${labId}`,
        async () => {
          const res = await pruneLabRuns(labId);
          if (res.success) notifySuccess(`Deleted ${res.data.deletedRuns} old runs. Recalculating storage usage...`);
          return res;
        }
      ),
    [act]
  );

  const onRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadToken((t) => t + 1);
  }, []);

  useErrorSnackbar('storage-refresh', overview ? error : null);

  return {
    overview,
    loading,
    error: overview ? null : error,
    onRetry,
    pendingAction,
    busy,
    onRefresh,
    onPruneDangling,
    onRemoveImage,
    onPruneLabRuns,
    userHref: storageUserHref,
    labHref,
  };
}
