'use client';

import { useParams } from 'next/navigation';
import { GraderConfigDetailView } from '@/app/components/grader-configs';
import { useGraderConfigDetail } from '@/lib/hooks/useGraderConfigDetail';

export default function TeacherGraderConfigPage() {
  const params = useParams();
  const configId = Number(params?.configId);
  const detail = useGraderConfigDetail(configId);

  return (
    <GraderConfigDetailView
      backHref={detail.backHref}
      editHref={detail.editHref}
      loading={detail.loading}
      loadError={detail.loadError}
      onRetry={detail.onRetry}
      config={detail.config}
      limits={detail.limits}
      usage={detail.usage}
      usageError={detail.usageError}
      onRetryUsage={detail.onRetryUsage}
      onUsagePageChange={detail.onUsagePageChange}
      usageHref={detail.usageHref}
      isPlatformWide={detail.isPlatformWide}
      canCreate={detail.canCreate}
      onDuplicate={detail.onDuplicate}
      isDuplicating={detail.isDuplicating}
      onExport={detail.onExport}
      exporting={detail.exporting}
      builds={detail.builds}
      onBuildsPageChange={detail.onBuildsPageChange}
      buildHref={detail.buildHref}
      onRebuild={detail.onRebuild}
      rebuilding={detail.rebuilding}
    />
  );
}
