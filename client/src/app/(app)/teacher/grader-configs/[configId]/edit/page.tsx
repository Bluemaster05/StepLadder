'use client';

import { useParams } from 'next/navigation';
import { GraderConfigFormView } from '@/app/components/grader-configs';
import { useGraderConfigForm } from '@/lib/hooks/useGraderConfigForm';

export default function TeacherEditGraderConfigPage() {
  const params = useParams();
  const configId = Number(params?.configId);
  const form = useGraderConfigForm(configId);

  return (
    <GraderConfigFormView
      mode={form.mode}
      backHref={form.backHref}
      backLabel={form.backLabel}
      loading={form.loading}
      loadError={form.loadError}
      config={form.config}
      draft={form.draft}
      onChange={form.onChange}
      activeTab={form.activeTab}
      onTabChange={form.onTabChange}
      onSave={form.onSave}
      onCancel={form.onCancel}
      saving={form.saving}
      saveErrors={form.saveErrors}
      isDirty={form.isDirty}
      limits={form.limits}
      usageCount={form.usageCount}
    />
  );
}
