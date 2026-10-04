'use client';

import type { ReactNode } from 'react';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface StepsSectionHeaderProps {
  /** When provided, renders the "Add Step" button (teacher only). */
  onAddStep?: () => void;
  /** Content rendered on the opposite end of the Steps heading. */
  rightContent?: ReactNode;
}

export function StepsSectionHeader({ onAddStep, rightContent }: StepsSectionHeaderProps) {
  return (
    <div className={styles.stepsSectionHeader}>
      <h2 className={styles.stepsSectionTitle}>Steps</h2>
      {onAddStep ? (
        <button
          type="button"
          className={styles.addStepSecondaryBtn}
          onClick={onAddStep}
          title="Add a new step"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Add Step</span>
        </button>
      ) : rightContent ? (
        rightContent
      ) : null}
    </div>
  );
}

export function StepsLoadingState() {
  return (
    <div className={styles.emptyState}>Loading assignment steps...</div>
  );
}

export interface StepsEmptyStateProps {
  /** When provided, renders the "Create First Step" button (teacher only). */
  onCreateFirstStep?: () => void;
}

export function StepsEmptyState({ onCreateFirstStep }: StepsEmptyStateProps) {
  return (
    <div className={styles.emptyState}>
      <p>No steps for this assignment yet.</p>
      {onCreateFirstStep && (
        <button
          type="button"
          className={styles.emptyStateCreateBtn}
          onClick={onCreateFirstStep}
        >
          Create First Step
        </button>
      )}
    </div>
  );
}

export interface AddStepCardProps {
  onAddStep: () => void;
}

export function AddStepCard({ onAddStep }: AddStepCardProps) {
  return (
    <button
      type="button"
      className={styles.addStepCard}
      onClick={onAddStep}
      title="Add a new step"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      <span>Add Step</span>
    </button>
  );
}
