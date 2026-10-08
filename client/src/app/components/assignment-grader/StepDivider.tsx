'use client';

import type { StepResponseDto } from '@/lib/api/steps.api';
import styles from './AssignmentGraderView.module.css';

export interface StepDividerProps {
  step: StepResponseDto;
  count: number;
}

export function StepDivider({ step, count }: StepDividerProps) {
  const customTitle = (step as { title?: string }).title;
  const stepTitle = customTitle ? `Step ${step.order}: ${customTitle}` : `Step ${step.order}`;
  const stepPoints = step.points ?? 0;

  return (
    <div className={styles.stepDivider}>
      <div className={styles.stepDividerHeader}>
        <div className={styles.stepDividerLeft}>
          <span className={styles.stepDividerTitle}>{stepTitle}</span>
          <span className={styles.stepDividerCount}>
            ({count} {count === 1 ? 'submission' : 'submissions'})
          </span>
        </div>
        <div className={styles.stepDividerRight}>
          <span className={styles.stepDividerPoints}>Worth: {stepPoints} pts</span>
        </div>
      </div>
      <div className={styles.stepDividerLine} aria-hidden="true" />
    </div>
  );
}
