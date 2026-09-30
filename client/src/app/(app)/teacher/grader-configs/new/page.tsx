'use client';

import { GraderConfigFormView } from '@/app/components/grader-configs';
import { useGraderConfigForm } from '@/lib/hooks/useGraderConfigForm';

export default function TeacherNewGraderConfigPage() {
  const form = useGraderConfigForm(null);

  return (
    <GraderConfigFormView
      mode={form.mode}
      backHref={form.backHref}
      loading={form.loading}
      loadError={form.loadError}
      config={form.config}
      draft={form.draft}
      onChange={form.onChange}
      onSave={form.onSave}
      saving={form.saving}
      saveErrors={form.saveErrors}
      saved={form.saved}
      limits={form.limits}
      usage={form.usage}
      usageHref={form.usageHref}
      onDuplicate={form.onDuplicate}
      isDuplicating={form.isDuplicating}
    />
  );
}
