'use client';

import { useParams } from 'next/navigation';
import { GraderConfigFormView } from '@/app/components/grader-configs';
import { useGraderConfigForm } from '@/lib/hooks/useGraderConfigForm';

export default function TeacherGraderConfigPage() {
  const params = useParams();
  const configId = Number(params?.configId);
  const form = useGraderConfigForm(configId);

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
      onExport={form.onExport}
      exporting={form.exporting}
      exportError={form.exportError}
      builds={form.builds}
      buildHref={form.buildHref}
      onRebuild={form.onRebuild}
      rebuilding={form.rebuilding}
      rebuildMessage={form.rebuildMessage}
    />
  );
}
