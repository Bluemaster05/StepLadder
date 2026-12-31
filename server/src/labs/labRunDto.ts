import type { LabRun } from './entities/lab-run.entity';
import type { LabRunDetailDto, LabRunSummaryDto } from './dto/lab.dto';
import { CHECKPOINTS } from './checkpoints';

/** `queuePosition` comes from queuePositions(); null unless the run is QUEUED. */
export function toLabRunSummary(
  run: LabRun,
  queuePosition: number | null,
): LabRunSummaryDto {
  return {
    id: run.id,
    sampleId: run.sample.id,
    status: run.status,
    phase: run.phase ?? null,
    queuedAt: run.queuedAt.toISOString(),
    queuePosition,
    startedAt: run.startedAt?.toISOString() ?? null,
    finishedAt: run.finishedAt?.toISOString() ?? null,
    durationMs:
      run.startedAt && run.finishedAt
        ? run.finishedAt.getTime() - run.startedAt.getTime()
        : null,
    score: run.score ?? null,
    exitCode: run.exitCode ?? null,
    timedOut: run.timedOut,
    errorReason: run.errorReason ?? null,
    agentName: run.agentName ?? null,
    isolated: run.isolated,
    isCheck: run.isCheck,
  };
}

/** The run with everything it found. The sample must be loaded. */
export function toLabRunDetail(
  run: LabRun,
  queuePosition: number | null,
): LabRunDetailDto {
  return {
    ...toLabRunSummary(run, queuePosition),
    labId: run.lab.id,
    sampleName: run.sample.name,
    feedbackHtml: run.feedbackHtml ?? null,
    rawOutput: run.rawOutput ?? null,
    errorDetail: run.errorDetail ?? null,
    stdout: run.stdout ?? null,
    stdoutTruncated: run.stdoutTruncated,
    stderr: run.stderr ?? null,
    stderrTruncated: run.stderrTruncated,
    report: run.report ?? null,
    reportTruncated: run.reportTruncated,
    activityStatus: run.activityStatus,
    activitySummary: run.activitySummary ?? null,
    imageTag: run.imageTag ?? null,
    imageBuildId: run.imageBuild?.id ?? null,
    configSnapshot: run.configSnapshot ?? null,
    graderFileName: run.graderFileName ?? null,
    checkpoints: CHECKPOINTS.flatMap((c) => {
      const saved = run.checkpoints?.find((r) => r.name === c.name);
      return saved
        ? [
            {
              name: c.name,
              label: c.label,
              bytes: saved.bytes,
              truncated: saved.truncated,
            },
          ]
        : [];
    }),
  };
}
