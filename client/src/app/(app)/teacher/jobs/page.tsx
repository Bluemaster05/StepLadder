'use client';

import { JobsView } from '@/app/components/jobs';
import { useAdminJobsPage } from '@/lib/hooks/useAdminJobsPage';

export default function AdminJobsPage() {
  const page = useAdminJobsPage();

  return (
    <JobsView
      jobs={page.jobs}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      startingKey={page.startingKey}
      onRunNow={page.onRunNow}
      jobHref={page.jobHref}
    />
  );
}
