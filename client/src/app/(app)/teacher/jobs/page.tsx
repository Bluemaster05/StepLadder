'use client';

import { JobsView } from '@/app/components/jobs';
import { useCanManagePlatform } from '@/lib/hooks/useAccountRoles';
import { useAdminJobsPage } from '@/lib/hooks/useAdminJobsPage';

export default function AdminJobsPage() {
  const page = useAdminJobsPage();
  const canManage = useCanManagePlatform();

  return (
    <JobsView
      jobs={page.jobs}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      startingKey={page.startingKey}
      onRunNow={page.onRunNow}
      canManage={canManage}
      jobHref={page.jobHref}
    />
  );
}
