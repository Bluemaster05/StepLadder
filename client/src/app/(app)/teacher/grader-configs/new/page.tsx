'use client';

import { GraderConfigFormView } from '@/app/components/grader-configs';
import { useGraderConfigForm } from '@/lib/hooks/useGraderConfigForm';

export default function TeacherNewGraderConfigPage() {
  const form = useGraderConfigForm(null);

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
