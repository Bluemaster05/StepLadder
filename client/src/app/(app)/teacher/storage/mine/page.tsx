'use client';

import { StorageUserView } from '@/app/components/storage';
import { getMyStorage } from '@/lib/api/storage.api';
import { labHref } from '@/lib/hooks/useAdminStoragePage';
import { useStorageUser } from '@/lib/hooks/useStorageUser';

/** A teacher's own storage: their labs, configs' images, courses and uploads. */
export default function MyStoragePage() {
  const page = useStorageUser(getMyStorage);
  return (
    <StorageUserView
      storage={page.storage}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      pendingAction={page.pendingAction}
      onPruneLabRuns={page.onPruneLabRuns}
      labHref={labHref}
      title="My storage"
    />
  );
}
