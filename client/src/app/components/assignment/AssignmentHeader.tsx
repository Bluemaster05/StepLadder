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
}

export function AssignmentHeader({
  title,
  completedStepsCount,
  totalStepsCount,
  showTotalOnly = false,
  controls,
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
              : `${completedStepsCount ?? 0}/${totalStepsCount} steps complete`}
          </span>
        </div>
      </div>
    </div>
  );
}
