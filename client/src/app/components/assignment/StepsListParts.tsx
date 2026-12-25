'use client';

import { StepCardSkeletons } from './AssignmentSkeletons';
import { useEffect } from 'react';
import { preloadRichText } from '@/app/components/rich-text';
import type { ReactNode } from 'react';
import styles from './AssignmentPage.module.css';

function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

export interface StepsSectionHeaderProps {
  subtitle?: string;
  /** When provided, renders the "Create step" button (teacher only). */
  onAddStep?: () => void;
  /** Content rendered on the opposite end of the heading. */
  rightContent?: ReactNode;
}

export function StepsSectionHeader({ subtitle, onAddStep, rightContent }: StepsSectionHeaderProps) {
  return (
    <>
      <div className={styles.sectionHead}>
        <h2 className={styles.sectionTitle}>Assignment steps</h2>
        {onAddStep ? (
          <button type="button" className={styles.secondaryButton} onClick={onAddStep}>
            <PlusIcon />
            Create step
          </button>
        ) : (
          rightContent
        )}
      </div>
      {subtitle && <p className={styles.sectionSub}>{subtitle}</p>}
    </>
  );
}

export function StepsLoadingState() {
  // Steps are usually rich text: load what shows it while the steps themselves load
  useEffect(preloadRichText, []);

  return <StepCardSkeletons label="Loading assignment steps…" isFirstOpen />;
}

export interface StepsEmptyStateProps {
  /** When provided, renders the "Create first step" button (teacher only). */
  onCreateFirstStep?: () => void;
}

export function StepsEmptyState({ onCreateFirstStep }: StepsEmptyStateProps) {
  return (
    <div className={styles.notice}>
      <p>No steps for this assignment yet</p>
      {onCreateFirstStep && (
        <button
          type="button"
          className={`${styles.secondaryButton} ${styles.noticeAction}`}
          onClick={onCreateFirstStep}
        >
          <PlusIcon />
          Create first step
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
    <button type="button" className={styles.addStepCard} onClick={onAddStep}>
      <PlusIcon />
      Create a new step
    </button>
  );
}
