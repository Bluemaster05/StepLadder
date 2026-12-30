'use client';

import { useCallback } from 'react';
import { useParams } from 'next/navigation';
import { GuardedContent } from '@/app/components/guarded-content';
import { StorageUserView } from '@/app/components/storage';
import { getUserStorage } from '@/lib/api/storage.api';
import { useCanManagePlatform } from '@/lib/hooks/useAccountRoles';
import { useRequirePlatformViewer } from '@/lib/hooks/useRequirePlatformAccess';
import { ADMIN_STORAGE_PATH, labHref } from '@/lib/hooks/useAdminStoragePage';
import { useStorageUser } from '@/lib/hooks/useStorageUser';

function UserStorage({ userId }: { userId: number }) {
  const load = useCallback(() => getUserStorage(userId), [userId]);
  const page = useStorageUser(load);
  const canManage = useCanManagePlatform();
  return (
    <StorageUserView
      storage={page.storage}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      pendingAction={page.pendingAction}
      onPruneLabRuns={canManage ? page.onPruneLabRuns : undefined}
      labHref={canManage ? labHref : null}
      title={page.storage?.user.name ?? 'Storage'}
      backHref={ADMIN_STORAGE_PATH}
    />
  );
}

/** One person's storage, for platform admins and viewers. */
export default function AdminUserStoragePage() {
  const params = useParams<{ userId: string }>();
  return (
    <GuardedContent status={useRequirePlatformViewer()}>
      <UserStorage userId={Number(params.userId)} />
    </GuardedContent>
  );
}
