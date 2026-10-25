'use client';

import { useParams } from 'next/navigation';
import { JobDetailView } from '@/app/components/jobs';
import { useAdminJobDetail } from '@/lib/hooks/useAdminJobDetail';

export default function AdminJobPage() {
  const params = useParams<{ jobKey: string }>();
  const detail = useAdminJobDetail(decodeURIComponent(params?.jobKey ?? ''));

  return (
    <JobDetailView
      job={detail.job}
      loading={detail.loading}
      error={detail.error}
      actionError={detail.actionError}
      runs={detail.runs}
      runsLoading={detail.runsLoading}
      page={detail.page}
      totalPages={detail.totalPages}
      onPreviousPage={detail.onPreviousPage}
      onNextPage={detail.onNextPage}
      starting={detail.starting}
      onRunNow={detail.onRunNow}
      saving={detail.saving}
      onEnabledChange={detail.onEnabledChange}
      onScheduleChange={detail.onScheduleChange}
      cronDraft={detail.cronDraft}
      onEditCron={detail.onEditCron}
      onCronDraftChange={detail.onCronDraftChange}
      onSaveCron={detail.onSaveCron}
      onCancelCron={detail.onCancelCron}
      relatedLink={detail.relatedLink}
      backHref={detail.backHref}
    />
  );
}
