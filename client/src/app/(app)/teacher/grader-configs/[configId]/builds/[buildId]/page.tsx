'use client';

import { useParams } from 'next/navigation';
import { GraderImageBuildView } from '@/app/components/grader-configs';
import { useGraderImageBuild } from '@/lib/hooks/useGraderImageBuild';

export default function TeacherGraderImageBuildPage() {
  const params = useParams();
  const page = useGraderImageBuild(Number(params?.configId), Number(params?.buildId));

  return (
    <GraderImageBuildView
      backHref={page.backHref}
      loading={page.loading}
      loadError={page.loadError}
      onRetry={page.onRetry}
      build={page.build}
    />
  );
}
