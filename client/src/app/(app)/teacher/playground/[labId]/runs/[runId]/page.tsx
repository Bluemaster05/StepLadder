'use client';

import { useParams } from 'next/navigation';
import { LabRunView } from '@/app/components/playground';
import { useLabRun } from '@/lib/hooks/useLabRun';

export default function TeacherLabRunPage() {
  const params = useParams();
  const page = useLabRun(Number(params?.labId), Number(params?.runId));

  return (
    <LabRunView
      run={page.run}
      loading={page.loading}
      error={page.error}
      labHref={page.labHref}
      labName={page.labName}
      totalPoints={page.totalPoints}
      expectedScore={page.expectedScore}
      onRunAgain={page.onRunAgain}
      runningAgain={page.runningAgain}
    />
  );
}
