import type { LiveCooldownDto, LiveSubmissionDto } from '@/lib/api/live-grading.api';
import { isGradingDelayed } from '@/app/components/grading-status/types';

export type LiveSubmission = LiveSubmissionDto;
export type LiveCooldown = LiveCooldownDto;

/** Where a submission is: held back by a grading delay, in line, being graded, or just finished. */
export type LiveStage = 'scheduled' | 'queued' | 'running' | 'done';

export const LIVE_STAGES: LiveStage[] = ['scheduled', 'queued', 'running', 'done'];

export const LIVE_STAGE_LABELS: Record<LiveStage, string> = {
  scheduled: 'Scheduled',
  queued: 'Queued',
  running: 'Running',
  done: 'Finished (last 5 min)',
};

export function liveStageOf(item: Pick<LiveSubmission, 'status' | 'queuedAt'>, nowMs: number): LiveStage {
  if (item.status === 'RUNNING') return 'running';
  if (item.status === 'QUEUED') return isGradingDelayed(item, nowMs) ? 'scheduled' : 'queued';
  return 'done';
}

const STAGE_ORDER: LiveStage[] = ['running', 'queued', 'scheduled', 'done'];

function timeOf(iso: string | null): number {
  return iso ? new Date(iso).getTime() : 0;
}

/** Running first, then in the order they will run, then the newest finished. */
export function sortLiveSubmissions(items: LiveSubmission[], nowMs: number): LiveSubmission[] {
  return [...items].sort((a, b) => {
    const stage = liveStageOf(a, nowMs);
    const byStage = STAGE_ORDER.indexOf(stage) - STAGE_ORDER.indexOf(liveStageOf(b, nowMs));
    if (byStage !== 0) return byStage;
    const byTime =
      stage === 'done' ? timeOf(b.finishedAt) - timeOf(a.finishedAt) : timeOf(a.queuedAt) - timeOf(b.queuedAt);
    return byTime || a.submissionId - b.submissionId;
  });
}

export function matchesStudent(
  item: Pick<LiveSubmission, 'studentName' | 'studentEmail'>,
  search: string
): boolean {
  const wanted = search.trim().toLowerCase();
  return `${item.studentName} ${item.studentEmail}`.toLowerCase().includes(wanted);
}
