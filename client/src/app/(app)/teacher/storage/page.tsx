'use client';

import { GuardedContent } from '@/app/components/guarded-content';
import { StorageOverviewView } from '@/app/components/storage';
import { useCanManagePlatform } from '@/lib/hooks/useAccountRoles';
import { useRequirePlatformViewer } from '@/lib/hooks/useRequirePlatformAccess';
import { useAdminStoragePage } from '@/lib/hooks/useAdminStoragePage';

function AdminStorage() {
  const page = useAdminStoragePage();
  const canManage = useCanManagePlatform();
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
      canManage={canManage}
      userHref={page.userHref}
      labHref={canManage ? page.labHref : null}
    />
  );
}

// The whole platform's storage is for platform admins and viewers; teachers use /teacher/storage/mine
export default function AdminStoragePage() {
  return (
    <GuardedContent status={useRequirePlatformViewer()}>
      <AdminStorage />
    </GuardedContent>
  );
}
