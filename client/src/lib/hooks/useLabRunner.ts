'use client';

import { useCallback, useEffect, useState } from 'react';
import { listLabRuns, type LabRunSummaryDto, type LabSampleDto } from '@/lib/api/labs.api';
import { useRunDetail } from './useRunDetail';

/**
 * The Runner tab: which sample is chosen, its runs, and the run shown. A run picked from the
 * history (or opened by a link) is kept in the URL and shown with its sample; otherwise the
 * chosen sample's latest run is shown, so a new run appears as soon as it starts.
 */
export function useLabRunner(
  labId: number,
  samples: LabSampleDto[],
  /** The run in the URL, if any. */
  urlRunId: number | null,
  setUrlRunId: (runId: number | null) => void,
  runSamples: (sampleIds?: number[], isolated?: boolean) => void
) {
  const [chosenSampleId, setChosenSampleId] = useState<number | null>(null);
  const [runs, setRuns] = useState<LabRunSummaryDto[]>([]);

  const ids = samples.map((s) => s.id);
  const fallbackSampleId = chosenSampleId !== null && ids.includes(chosenSampleId) ? chosenSampleId : (ids[0] ?? null);
  const fallbackLatest = samples.find((s) => s.id === fallbackSampleId)?.latestRun ?? null;

  const runId = urlRunId ?? fallbackLatest?.id ?? null;
  const detail = useRunDetail(labId, runId);

  // A run from the URL brings its sample along
  const urlSampleId = urlRunId !== null && detail.run ? detail.run.sampleId : null;
  const sampleId = urlSampleId !== null && ids.includes(urlSampleId) ? urlSampleId : fallbackSampleId;
  const sample = samples.find((s) => s.id === sampleId) ?? null;

  // The history reloads when the sample's latest run changes (a new run, or one finishing)
  const latest = sample?.latestRun ?? null;
  const latestKey = latest ? `${latest.id}:${latest.status}` : '';
  useEffect(() => {
    if (sampleId === null) return;
    let cancelled = false;
    void listLabRuns(labId, sampleId).then((res) => {
      if (!cancelled && res.success) setRuns(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [labId, sampleId, latestKey]);

  const onSelectSample = useCallback(
    (id: number) => {
      setChosenSampleId(id);
      setUrlRunId(null);
    },
    [setUrlRunId]
  );

  /** Run samples, then follow them: a single sample's new run shows right away. */
  const onRun = useCallback(
    (sampleIds?: number[], isolated?: boolean) => {
      if (sampleIds?.length === 1) setChosenSampleId(sampleIds[0]);
      setUrlRunId(null);
      runSamples(sampleIds, isolated);
    },
    [runSamples, setUrlRunId]
  );

  return {
    sampleId,
    sample,
    onSelectSample,
    runs: runs.filter((r) => r.sampleId === sampleId),
    runId,
    onSelectRun: (id: number) => setUrlRunId(id),
    onRun,
    detail,
  };
}
