'use client';

import type { ReactNode } from 'react';
import { getStepSubmissionTypeName, type StepDisplayItem } from './types';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface StepCardProps {
  step: StepDisplayItem;
  isExpanded: boolean;
  isLocked: boolean;
  onToggle: () => void;
  /** Role-specific buttons rendered after the step badge (Grade / Edit). */
  headerActions?: ReactNode;
  /** Step body, rendered while the step is expanded and unlocked (or when allowExpandWhenLocked is true). */
  children?: ReactNode;
  /** When true, dims the card opacity (used for student view). Defaults to false. */
  isDimmed?: boolean;
  /** When true, allows expanding/toggling the card even when isLocked is true (used for staff/teacher/TA views). Defaults to false. */
  allowExpandWhenLocked?: boolean;
}

export function StepCard({
  step,
  isExpanded,
  isLocked,
  onToggle,
  headerActions,
  children,
  isDimmed = false,
  allowExpandWhenLocked = false,
}: StepCardProps) {
  const canToggle = !isLocked || allowExpandWhenLocked;
  const lockedCardClass = isLocked
    ? isDimmed
      ? styles.stepCardLockedDimmed
      : styles.stepCardLocked
    : '';

  return (
    <div
      className={`${styles.stepCard} ${isExpanded ? styles.stepCardExpanded : ''} ${lockedCardClass}`}
    >
      {/* Step Header */}
      <div
        className={`${styles.stepHeader} ${isLocked && !allowExpandWhenLocked ? styles.stepHeaderLocked : ''
          }`}
        onClick={canToggle ? onToggle : undefined}
        role="button"
        tabIndex={canToggle ? 0 : -1}
        onKeyDown={(e) => {
          if (canToggle && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onToggle();
          }
        }}
        aria-expanded={isExpanded}
        aria-disabled={!canToggle}
      >
        <div className={styles.stepHeaderLeft}>
          {isLocked ? (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={styles.lockIcon}
              aria-hidden="true"
            >
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          ) : (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`${styles.chevron} ${isExpanded ? styles.chevronOpen : ''
                }`}
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          )}

          <span className={styles.stepName}>
            {step.title || `Step ${step.order}`}
            {step.isDraft && <span className={styles.stepDraftBadge}> (Draft)</span>}
          </span>
        </div>

        <div className={styles.stepHeaderRight}>
          {step.isComplete ? (
            <span className={styles.stepCompleteBadge}>
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              {step.grade !== null && step.grade !== undefined
                ? `${step.grade}/${step.points} pts`
                : step.gradingType?.type === 'NONE' || getStepSubmissionTypeName(step) === 'None'
                ? `${step.points}/${step.points} pts`
                : `${step.points} pts`}
            </span>
          ) : isLocked ? (
            <span className={styles.stepLockedBadge}>Locked</span>
          ) : step.grade !== null && step.grade !== undefined ? (
            <span className={styles.stepPointsBadge}>
              {step.grade}/{step.points} pts
            </span>
          ) : (
            <span className={styles.stepPointsBadge}>
              {step.points} pts
            </span>
          )}

          {headerActions}
        </div>
      </div>

      {/* Step Body */}
      {isExpanded && (!isLocked || allowExpandWhenLocked) && (
        <div className={styles.stepBody}>
          {children}
        </div>
      )}
    </div>
  );
}

export interface StepGradeButtonProps {
  step: StepDisplayItem;
  onGrade: () => void;
}

export function StepGradeButton({ step, onGrade }: StepGradeButtonProps) {
  return (
    <button
      type="button"
      className={styles.stepGradeBtn}
      onClick={(e) => {
        e.stopPropagation();
        onGrade();
      }}
      aria-label={`Grade submissions for ${step.title || `Step ${step.order}`}`}
      title="Grade Submissions"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
        <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
        <path d="m9 14 2 2 4-4" />
      </svg>
      <span>Grade</span>
    </button>
  );
}

export interface StepEditButtonProps {
  step: StepDisplayItem;
  isEditing?: boolean;
  onEdit: () => void;
}

export function StepEditButton({ step, isEditing = false, onEdit }: StepEditButtonProps) {
  return (
    <button
      type="button"
      className={`${styles.stepEditBtn} ${isEditing ? styles.stepEditBtnActive : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onEdit();
      }}
      aria-label={`${isEditing ? 'Cancel editing' : 'Edit'} ${step.title || `Step ${step.order}`}`}
      title={isEditing ? 'Exit editing this step' : 'Edit step details'}
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
      </svg>
      <span>{isEditing ? 'Exit Editing' : 'Edit'}</span>
    </button>
  );
}


