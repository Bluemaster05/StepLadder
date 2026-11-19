'use client';

import type { ReactNode } from 'react';
import {
  RunDetailView,
  isLabRunActive,
  type LabRunDetailDto,
  type LiveRunOutput,
} from '@/app/components/playground';
import { useCheckpointBrowser } from '@/lib/hooks/useCheckpointBrowser';

interface RunDetailContainerProps {
  labId: number;
  run: LabRunDetailDto;
  liveOutput: LiveRunOutput;
  totalPoints: number | null;
  expectedScore: number | null;
  settingsStatus?: ReactNode;
  actions?: ReactNode;
}

/** One run's details with its workspace files. Key it by run id so the file browser starts fresh. */
export function RunDetailContainer({ labId, run, ...rest }: RunDetailContainerProps) {
  const checkpointBrowser = useCheckpointBrowser(labId, run.id, run.checkpoints, isLabRunActive(run));
  return <RunDetailView run={run} checkpointBrowser={checkpointBrowser} {...rest} />;
}
