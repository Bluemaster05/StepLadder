'use client';

import { PlaygroundListView } from '@/app/components/playground';
import { usePlayground } from '@/lib/hooks/usePlayground';

export default function TeacherPlaygroundPage() {
  const page = usePlayground();

  return (
    <PlaygroundListView
      labs={page.labs}
      loading={page.loading}
      error={page.error}
      labHref={page.labHref}
      configOptions={page.configOptions}
      newName={page.newName}
      onNewNameChange={page.onNewNameChange}
      newFromConfigId={page.newFromConfigId}
      onNewFromConfigChange={page.onNewFromConfigChange}
      onCreate={() => void page.onCreate()}
      creating={page.creating}
      createError={page.createError}
      onDelete={(id) => void page.onDelete(id)}
      busyLabId={page.busyLabId}
    />
  );
}
