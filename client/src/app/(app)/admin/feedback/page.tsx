'use client';

import { AdminUserFeedbackView } from '@/app/components/user-feedback';
import { useAdminUserFeedbackPage } from '@/lib/hooks/useAdminUserFeedbackPage';

/** Platform admins: the feedback users sent about StepLadder. */
export default function AdminFeedbackPage() {
  const page = useAdminUserFeedbackPage();

  return (
    <AdminUserFeedbackView
      items={page.items}
      counts={page.counts}
      loading={page.loading}
      error={page.error}
      typeFilter={page.typeFilter}
      onTypeFilterChange={page.onTypeFilterChange}
      page={page.page}
      totalPages={page.totalPages}
      pageSize={page.pageSize}
      onPageChange={page.onPageChange}
      deletingId={page.deletingId}
      deleteError={page.deleteError}
      onDelete={page.onDelete}
    />
  );
}
