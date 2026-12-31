import type { GradingStatus, GradingStatusResponseDto } from '@/lib/api/submissions.api';

export type { GradingStatus };

/**
 * Where a submission is in grading, with the raw timestamps needed to show live timers.
 * Built from a polled status response, a submission, or a step attempt.
 */
export interface GradingTimeline {
  status: GradingStatus;
  errorReason: string | null;
  submittedAt: string;
  /** Waiting for its grader to pass the grader check. It uses no attempt until it is graded. */
  isOnHold: boolean;
  /** When it joined the queue, or will: it is in the future while grading is delayed. */
  queuedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  /** Place in the grading queue (1 is next). Null unless queued, and until the first poll answers. */
  queuePosition: number | null;
}

export interface GradingTimings {
  sinceSubmissionMs: number;
  queueWaitMs: number | null;
  gradingDurationMs: number | null;
}

/** Statuses the autograder is still working on. These are the only ones worth polling. */
export function isAutogradeActive(status: GradingStatus | null | undefined): boolean {
  return status === 'QUEUED' || status === 'RUNNING';
}

/** Submitted, but the step's grading delay is still holding it out of the queue. */
export function isGradingDelayed(
  { status, queuedAt }: Pick<GradingTimeline, 'status' | 'queuedAt'>,
  nowMs: number
): boolean {
  return status === 'QUEUED' && queuedAt !== null && new Date(queuedAt).getTime() > nowMs;
}

export function timelineFromStatusResponse(dto: GradingStatusResponseDto): GradingTimeline {
  return {
    status: dto.status,
    errorReason: dto.errorReason ?? null,
    submittedAt: dto.submittedAt,
    isOnHold: dto.isOnHold,
    queuedAt: dto.queuedAt ?? null,
    startedAt: dto.startedAt ?? null,
    finishedAt: dto.finishedAt ?? null,
    queuePosition: dto.queuePosition,
  };
}

function msBetween(from: string, to: number): number {
  return Math.max(0, to - new Date(from).getTime());
}

/**
 * Durations as of `nowMs`. Pass the client clock corrected by the server offset
 * (see useGradingStatusPolling) so timers don't drift with a wrong client clock.
 */
export function computeGradingTimings(timeline: GradingTimeline, nowMs: number): GradingTimings {
  const finishedMs = timeline.finishedAt ? new Date(timeline.finishedAt).getTime() : null;
  const startedMs = timeline.startedAt ? new Date(timeline.startedAt).getTime() : null;

  return {
    sinceSubmissionMs: msBetween(timeline.submittedAt, nowMs),
    queueWaitMs: timeline.queuedAt
      ? msBetween(timeline.queuedAt, startedMs ?? finishedMs ?? nowMs)
      : null,
    gradingDurationMs: timeline.startedAt
      ? msBetween(timeline.startedAt, finishedMs ?? nowMs)
      : null,
  };
}

// COPY-AUDIT: claude-opus
export const ON_HOLD_TEXT = {
  student: 'Your instructor needs to update the autograder. This has not used an attempt.',
  staff: 'Waits for the grader to pass the grader check. It can be graded by hand.',
};

/** "8s", "1m 05s", "2h 03m", "3d 4h". Rounded down to the second. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;

  const totalMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (totalMinutes < 60) return `${totalMinutes}m ${String(seconds).padStart(2, '0')}s`;

  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 24) return `${totalHours}h ${String(minutes).padStart(2, '0')}m`;

  return `${Math.floor(totalHours / 24)}d ${totalHours % 24}h`;
}

const ORDINAL_RULES = new Intl.PluralRules('en', { type: 'ordinal' });
const ORDINAL_SUFFIXES: Partial<Record<Intl.LDMLPluralRule, string>> = { one: 'st', two: 'nd', few: 'rd' };

/** "Next in queue", "2nd in queue", "11th in queue". Null when the position isn't known. */
export function formatQueuePosition(position: number | null | undefined): string | null {
  if (position == null) return null;
  if (position <= 1) return 'Next in queue';
  return `${position}${ORDINAL_SUFFIXES[ORDINAL_RULES.select(position)] ?? 'th'} in queue`;
}

/**
 * What's worth showing next to a status label: "3rd in queue · waiting 12s", "7s", "in 10s",
 * "after 10s", "2h 03m ago". Null when there's nothing to time.
 */
export function formatStatusDuration(timeline: GradingTimeline, nowMs: number): string | null {
  const t = computeGradingTimings(timeline, nowMs);
  switch (timeline.status) {
    case 'QUEUED':
      if (timeline.isOnHold) return null;
      if (timeline.queuedAt && isGradingDelayed(timeline, nowMs)) {
        return `starts in ${formatDuration(new Date(timeline.queuedAt).getTime() - nowMs)}`;
      }
      return (
        [
          formatQueuePosition(timeline.queuePosition),
          t.queueWaitMs != null ? `waiting ${formatDuration(t.queueWaitMs)}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || null
      );
    case 'RUNNING':
      return t.gradingDurationMs != null ? formatDuration(t.gradingDurationMs) : null;
    case 'GRADED':
      return t.gradingDurationMs != null ? `in ${formatDuration(t.gradingDurationMs)}` : null;
    case 'ERROR':
      return t.gradingDurationMs != null ? `after ${formatDuration(t.gradingDurationMs)}` : null;
    case 'AWAITING_REVIEW':
      return `${formatDuration(t.sinceSubmissionMs)} ago`;
  }
}

export const GRADING_STATUS_LABELS: Record<GradingStatus, string> = {
  QUEUED: 'Queued for grading',
  RUNNING: 'Autograding',
  AWAITING_REVIEW: 'Submitted for grading',
  GRADED: 'Graded',
  ERROR: 'Grading failed',
};

/** The label for where an attempt is in grading, with delayed ones told apart from queued ones. */
export function gradingStatusLabel(
  timeline: Pick<GradingTimeline, 'status' | 'queuedAt' | 'isOnHold'>,
  nowMs: number
): string {
  // COPY-AUDIT: claude-opus
  if (timeline.status === 'QUEUED' && timeline.isOnHold) return 'Grading on hold';
  return isGradingDelayed(timeline, nowMs) ? 'Grading scheduled' : GRADING_STATUS_LABELS[timeline.status];
}
