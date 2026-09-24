'use client';

import type { ReactNode } from 'react';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface AssignmentHeaderProps {
  title: string;
  completedStepsCount: number;
  totalStepsCount: number;
  /** Role-specific controls rendered before the steps counter (teacher only). */
  controls?: ReactNode;
}

export function AssignmentHeader({
  title,
  completedStepsCount,
  totalStepsCount,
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
            {completedStepsCount}/{totalStepsCount} steps complete
          </span>
        </div>
      </div>
    </div>
  );
}
