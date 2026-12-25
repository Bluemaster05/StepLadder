'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { StorageOverviewView } from '@/app/components/storage';
import { useRequirePlatformAdmin } from '@/lib/hooks/useRequirePlatformAdmin';
import { useAdminStoragePage } from '@/lib/hooks/useAdminStoragePage';

function AdminStorage() {
  const page = useAdminStoragePage();
  return (
    <StorageOverviewView
      overview={page.overview}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      pendingAction={page.pendingAction}
      onRefresh={page.onRefresh}
      onPruneDangling={page.onPruneDangling}
      onRemoveImage={page.onRemoveImage}
      onPruneLabRuns={page.onPruneLabRuns}
      userHref={page.userHref}
      labHref={page.labHref}
    />
  );
}

// The whole platform's storage is for platform admins; teachers use /teacher/storage/mine
export default function AdminStoragePage() {
  return (
    <GuardedContent status={useRequirePlatformAdmin()}>
      <AdminStorage />
    </GuardedContent>
  );
}
