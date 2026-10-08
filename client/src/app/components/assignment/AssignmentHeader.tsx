'use client';

import type { ReactNode } from 'react';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface AssignmentHeaderProps {
  title: string;
  completedStepsCount?: number;
  totalStepsCount?: number;
  /** When true, displays "{totalStepsCount} total steps" instead of completion progress. */
  showTotalOnly?: boolean;
  /** When true, hides the step count display completely. */
  hideStepsCount?: boolean;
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
  hideStepsCount = false,
  controls,
  pointsEarned,
  totalPoints,
}: AssignmentHeaderProps) {
  const renderStepsCount = () => {
    if (hideStepsCount) return null;
    if (pointsEarned !== undefined && totalPoints !== undefined) {
      return (
        <span className={styles.stepsCountText}>
          {`${pointsEarned}/${totalPoints} ${totalPoints === 1 ? 'point' : 'points'}`}
        </span>
      );
    }
    if (!showTotalOnly && completedStepsCount !== undefined && totalStepsCount !== undefined) {
      return (
        <span className={styles.stepsCountText}>
          {`${completedStepsCount}/${totalStepsCount} steps complete`}
        </span>
      );
    }
    return null;
  };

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
          {renderStepsCount()}
        </div>
      </div>
    </div>
  );
}
