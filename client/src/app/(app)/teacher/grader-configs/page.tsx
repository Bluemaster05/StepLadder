'use client';

import { GraderConfigsListView } from '@/app/components/grader-configs';
import { useGraderConfigs } from '@/lib/hooks/useGraderConfigs';

export default function TeacherGraderConfigsPage() {
  const page = useGraderConfigs();

  return (
    <GraderConfigsListView
      configs={page.configs}
      loading={page.loading}
      error={page.error}
      onRetry={page.onRetry}
      newHref={page.newHref}
      configHref={page.configHref}
      onDuplicate={page.onDuplicate}
      onDelete={page.onDelete}
      onImport={page.onImport}
      importing={page.importing}
      busyConfigId={page.busyConfigId}
      isAdmin={page.isAdmin}
      limits={page.limits}
      limitsDraft={page.limitsDraft}
      onLimitsDraftChange={page.onLimitsDraftChange}
      onSaveLimits={page.onSaveLimits}
      savingLimits={page.savingLimits}
    />
  );
}
