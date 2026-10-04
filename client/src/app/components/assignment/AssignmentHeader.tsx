'use client';

import type { ReactNode } from 'react';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface AssignmentHeaderProps {
  title: string;
  completedStepsCount?: number;
  totalStepsCount: number;
  /** When true, displays "{totalStepsCount} total steps" instead of completion progress. */
  showTotalOnly?: boolean;
  /** Role-specific controls rendered before the steps counter (teacher only). */
  controls?: ReactNode;
  /** Total points earned by the student, if applicable. */
  pointsEarned?: number;
  /** Total points possible for the assignment. */
  totalPoints?: number;
}

export function AssignmentHeader({
  title,
  completedStepsCount,
  totalStepsCount,
  showTotalOnly = false,
  controls,
  pointsEarned,
  totalPoints,
}: AssignmentHeaderProps) {
  return (
    <div className={styles.titleWrapper}>
      <div className={styles.titleRow}>
        <h1 className={styles.title}>
          {title}
        </h1>
        <div className={styles.titleLine} aria-hidden="true" />
      </div>
      <div className={styles.titleMetaRow}>
        <p className={styles.description}>
          {/* Optional description */}
        </p>

        <div className={styles.titleMetaRight}>
          {controls}

          <span className={styles.stepsCountText}>
            {showTotalOnly
              ? `${totalStepsCount} ${totalStepsCount === 1 ? 'total step' : 'total steps'}`
              : pointsEarned !== undefined && totalPoints !== undefined
              ? `${pointsEarned}/${totalPoints} ${totalPoints === 1 ? 'point' : 'points'}`
              : `${completedStepsCount ?? 0}/${totalStepsCount} steps complete`}
          </span>
        </div>
      </div>
    </div>
  );
}
