'use client';

import { useEffect, useState } from 'react';
import {
  computeGradingTimings,
  formatDuration,
  formatQueuePosition,
  isAutogradeActive,
  isGradingDelayed,
  ON_HOLD_TEXT,
  type GradingTimeline,
} from './types';
import styles from './GradingTimelineDetails.module.css';

const TICK_MS = 1000;

export interface GradingTimelineDetailsProps {
  timeline: GradingTimeline;
  /** serverTime - client time, from the last poll. Keeps timers right when the client clock is off. */
  clockOffsetMs?: number;
  /** Explains what a failure means for whoever is looking. */
  audience: 'student' | 'staff';
  /** Staff only: re-run a failed grading job. */
  onRegrade?: () => void;
  isRegrading?: boolean;
  regradeError?: string | null;
  /** Show the failure reason as a plain line instead of the full notice (for attempt history). */
  compact?: boolean;
}

/** Live timing line (time since submission, queue wait, grading time) and the failure reason, if any. */
export function GradingTimelineDetails({
  timeline,
  clockOffsetMs = 0,
  audience,
  onRegrade,
  isRegrading = false,
  regradeError = null,
  compact = false,
}: GradingTimelineDetailsProps) {
  const isActive = isAutogradeActive(timeline.status);
  const isOpen = isActive || timeline.status === 'AWAITING_REVIEW';

  // Visual-only clock so the timers tick between polls
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isOpen) return;
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, [isOpen]);

  const nowMs = now + clockOffsetMs;
  const timings = computeGradingTimings(timeline, nowMs);
  const parts: string[] = [];
  const queuePosition = formatQueuePosition(timeline.queuePosition);

  switch (timeline.status) {
    case 'QUEUED':
      parts.push(`Submitted ${formatDuration(timings.sinceSubmissionMs)} ago`);
      if (timeline.isOnHold) {
        parts.push(ON_HOLD_TEXT[audience]);
        break;
      }
      if (timeline.queuedAt && isGradingDelayed(timeline, nowMs)) {
        parts.push(`Grading starts in ${formatDuration(new Date(timeline.queuedAt).getTime() - nowMs)}`);
        break;
      }
      if (queuePosition) parts.push(queuePosition);
      if (timings.queueWaitMs != null) {
        parts.push(`Waiting in queue ${formatDuration(timings.queueWaitMs)}`);
      }
      break;
    case 'RUNNING':
      parts.push(`Submitted ${formatDuration(timings.sinceSubmissionMs)} ago`);
      if (timings.queueWaitMs != null) {
        parts.push(`Queued ${formatDuration(timings.queueWaitMs)}`);
      }
      if (timings.gradingDurationMs != null) {
        parts.push(`Grading for ${formatDuration(timings.gradingDurationMs)}`);
      }
      break;
    case 'AWAITING_REVIEW':
      parts.push(`Submitted ${formatDuration(timings.sinceSubmissionMs)} ago`);
      break;
    case 'GRADED':
      if (timings.queueWaitMs != null) {
        parts.push(`Queued ${formatDuration(timings.queueWaitMs)}`);
      }
      if (timings.gradingDurationMs != null) {
        parts.push(`Graded in ${formatDuration(timings.gradingDurationMs)}`);
      }
      break;
    case 'ERROR':
      if (timings.queueWaitMs != null) {
        parts.push(`Queued ${formatDuration(timings.queueWaitMs)}`);
      }
      if (timings.gradingDurationMs != null) {
        parts.push(`Failed after ${formatDuration(timings.gradingDurationMs)}`);
      }
      break;
  }

  if (parts.length === 0 && timeline.status !== 'ERROR') {
    return null;
  }

  return (
    <div className={`${styles.wrapper} ${compact ? styles.compact : ''}`}>
      {parts.length > 0 && (
        <div className={styles.timingRow}>
          {isActive && !compact && <span className={styles.activeDot} aria-hidden="true" />}
          {parts.map((part, idx) => (
            <span key={idx} className={styles.timingPart}>
              {part}
            </span>
          ))}
        </div>
      )}

      {timeline.status === 'ERROR' && compact && (
        <span className={styles.errorInline}>
          {timeline.errorReason ?? 'Grading failed for an unknown reason.'}
        </span>
      )}

      {timeline.status === 'ERROR' && !compact && (
        <div className={styles.errorBox} role="alert">
          <div className={styles.errorText}>
            <span className={styles.errorTitle}>
              {timeline.errorReason ?? 'Grading failed for an unknown reason.'}
            </span>
            <span className={styles.errorHint}>
              {audience === 'student'
                ? 'This attempt was not scored. You can submit again, or ask your instructor to re-run grading.'
                : 'No grade was recorded. Re-run grading after fixing the cause, or grade it manually.'}
            </span>
            {regradeError && <span className={styles.errorHint}>{regradeError}</span>}
          </div>
          {onRegrade && (
            <button
              type="button"
              className={styles.regradeBtn}
              onClick={onRegrade}
              disabled={isRegrading}
            >
              {isRegrading ? 'Re-queuing…' : 'Re-run grading'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
