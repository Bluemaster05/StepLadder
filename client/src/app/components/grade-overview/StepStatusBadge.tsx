'use client';

import type { StepProgressStatus } from './types';
import styles from './GradeOverviewView.module.css';

export interface StepStatusBadgeProps {
  status: StepProgressStatus;
}

export function StepStatusBadge({ status }: StepStatusBadgeProps) {
  let badgeClass = styles.statusNotStarted;
  let dotClass = styles.statusDotNotStarted;

  if (status === 'Completed') {
    badgeClass = styles.statusCompleted;
    dotClass = styles.statusDotCompleted;
  } else if (status === 'In progress') {
    badgeClass = styles.statusInProgress;
    dotClass = styles.statusDotInProgress;
  }

  return (
    <span className={`${styles.statusBadge} ${badgeClass}`}>
      <span className={`${styles.statusDot} ${dotClass}`} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
