'use client';

import { AdminUserFeedbackView } from '@/app/components/user-feedback';
import { useCanManagePlatform } from '@/lib/hooks/useAccountRoles';
import { useAdminUserFeedbackPage } from '@/lib/hooks/useAdminUserFeedbackPage';

/** Platform admins and viewers: the feedback users sent about StepLadder. */
export default function AdminFeedbackPage() {
  const page = useAdminUserFeedbackPage();
  const canManage = useCanManagePlatform();

  return (
    <AdminUserFeedbackView
      items={page.items}
      counts={page.counts}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      typeFilter={page.typeFilter}
      onTypeFilterChange={page.onTypeFilterChange}
      page={page.page}
      totalPages={page.totalPages}
      pageSize={page.pageSize}
      onPageChange={page.onPageChange}
      deletingId={page.deletingId}
      onDelete={canManage ? page.onDelete : undefined}
    />
  );
}
