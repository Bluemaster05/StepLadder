'use client';

import { useParams } from 'next/navigation';
import { LabRunView, isLabRunActive } from '@/app/components/playground';
import { useLabRun } from '@/lib/hooks/useLabRun';
import { useCheckpointBrowser } from '@/lib/hooks/useCheckpointBrowser';

export default function TeacherLabRunPage() {
  const params = useParams();
  const labId = Number(params?.labId);
  const runId = Number(params?.runId);
  const page = useLabRun(labId, runId);
  const checkpointBrowser = useCheckpointBrowser(
    labId,
    runId,
    page.run?.checkpoints ?? [],
    isLabRunActive(page.run)
  );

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
      checkpointBrowser={checkpointBrowser}
      liveOutput={page.liveOutput}
    />
  );
}
