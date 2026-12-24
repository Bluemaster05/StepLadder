'use client';

import { useParams } from 'next/navigation';
import { RequestLogDetailView } from '@/app/components/admin-logs';
import { useRequestLogDetail } from '@/lib/hooks/useRequestLogDetail';

export default function RequestLogPage() {
  const params = useParams();
  const requestLogId = Number(params?.requestLogId);
  const detail = useRequestLogDetail(requestLogId);

  return (
    <RequestLogDetailView
      request={detail.request}
      loading={detail.loading}
      error={detail.error}
      onRetry={detail.onRetry}
      backHref={detail.backHref}
      gradingRunHref={detail.gradingRunHref}
      allLogsHref={detail.allLogsHref}
    />
  );
}
