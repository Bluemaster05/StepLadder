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
      newHref={page.newHref}
      configHref={page.configHref}
      onDuplicate={page.onDuplicate}
      onDelete={page.onDelete}
      onImport={page.onImport}
      importing={page.importing}
      importErrors={page.importErrors}
      busyConfigId={page.busyConfigId}
      actionMessage={page.actionMessage}
      isAdmin={page.isAdmin}
      limits={page.limits}
      limitsDraft={page.limitsDraft}
      onLimitsDraftChange={page.onLimitsDraftChange}
      onSaveLimits={page.onSaveLimits}
      savingLimits={page.savingLimits}
      limitsMessage={page.limitsMessage}
    />
  );
}
