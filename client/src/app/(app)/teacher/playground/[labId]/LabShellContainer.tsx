'use client';

import { useMemo } from 'react';
import { LabShellPanel, type LabSampleDto } from '@/app/components/playground';
import { useLabShell } from '@/lib/hooks/useLabShell';

interface LabShellContainerProps {
  labId: number;
  samples: LabSampleDto[];
  hasGrader: boolean;
  runHref: (runId: number) => string;
  /** A grader run started from the shell; the lab's results should refresh. */
  onRunStarted: () => void;
}

export function LabShellContainer({ labId, samples, hasGrader, runHref, onRunStarted }: LabShellContainerProps) {
  const sampleIds = useMemo(() => samples.map((sample) => sample.id), [samples]);
  const shell = useLabShell(labId, sampleIds, onRunStarted);

  return (
    <LabShellPanel
      shellEnabled={shell.shellEnabled}
      hasGrader={hasGrader}
      samples={samples}
      selectedSampleId={shell.selectedSampleId}
      onSelectSample={shell.onSelectSample}
      session={shell.session}
      now={shell.now}
      busy={shell.busy}
      error={shell.error}
      lastRunHref={shell.lastRunId === null ? null : runHref(shell.lastRunId)}
      terminals={shell.terminals}
      activeTerminal={shell.activeTerminal}
      onSelectTerminal={shell.onSelectTerminal}
      onNewTerminal={shell.onNewTerminal}
      onCloseTerminal={shell.onCloseTerminal}
      onStart={shell.onStart}
      onRunGrader={shell.onRunGrader}
      onReset={shell.onReset}
      onEnd={shell.onEnd}
    />
  );
}
