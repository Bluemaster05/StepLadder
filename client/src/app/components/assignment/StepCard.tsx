'use client';

import type { ReactNode } from 'react';
import EditIcon from '@mui/icons-material/Edit';
import EditOffIcon from '@mui/icons-material/EditOff';
import {
  formatStepNumber,
  type StepDisplayItem,
  type StepStatusDisplay,
} from './types';
import styles from './AssignmentPage.module.css';

const STATUS_CLASS: Record<StepStatusDisplay['variant'], string> = {
  plain: styles.statusPlain,
  active: styles.statusActive,
  done: styles.statusDone,
  error: styles.statusError,
};

export function StepStatusPill({ status }: { status: StepStatusDisplay }) {
  return <span className={`${styles.statusPill} ${STATUS_CLASS[status.variant]}`}>{status.label}</span>;
}

export interface StepCardProps {
  step: StepDisplayItem;
  isExpanded: boolean;
  isLocked: boolean;
  onToggle: () => void;
  /** The line under the step title. */
  meta: string;
  /** Status pill shown before any actions. */
  status?: ReactNode;
  /** Shows a check mark instead of the step number. */
  isDone?: boolean;
  /** Role-specific buttons rendered before the chevron. */
  headerActions?: ReactNode;
  /** Step body, rendered while the step is expanded and unlocked (or when allowExpandWhenLocked is true). */
  children?: ReactNode;
  /** When true, dims the card while locked (used for student view). Defaults to false. */
  isDimmed?: boolean;
  /** When true, allows expanding/toggling the card even when isLocked is true (used for staff views). Defaults to false. */
  allowExpandWhenLocked?: boolean;
  /** A draft step (staff views): drawn dashed, since students can't see it yet. */
  isDraft?: boolean;
}

export function StepCard({
  step,
  isExpanded,
  isLocked,
  onToggle,
  meta,
  status,
  isDone = false,
  headerActions,
  children,
  isDimmed = false,
  allowExpandWhenLocked = false,
  isDraft = false,
}: StepCardProps) {
  const canToggle = !isLocked || allowExpandWhenLocked;

  return (
    <div
      className={`${styles.stepCard} ${isExpanded ? styles.stepCardExpanded : ''} ${
        isLocked && isDimmed ? styles.stepCardDimmed : ''
      } ${isDraft ? styles.stepCardDraft : ''}`}
    >
      <div
        className={`${styles.stepHeader} ${canToggle ? '' : styles.stepHeaderDisabled}`}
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
        <span className={`${styles.stepNumber} ${isDone ? styles.stepNumberDone : ''}`}>
          {isLocked && !allowExpandWhenLocked ? (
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
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          ) : isDone ? (
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            formatStepNumber(step.order)
          )}
        </span>

        <div className={styles.stepHeading}>
          <p className={styles.stepTitle}>{step.title || `Step ${step.order}`}</p>
          <p className={styles.stepMeta}>{meta}</p>
        </div>

        <div className={styles.stepRight}>
          {status}
          {headerActions}
          {canToggle && (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`${styles.chevron} ${isExpanded ? styles.chevronOpen : ''}`}
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          )}
        </div>
      </div>

      {isExpanded && canToggle && <div className={styles.stepBody}>{children}</div>}
    </div>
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
      className={`${styles.iconButton} ${isEditing ? styles.iconButtonActive : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onEdit();
      }}
      aria-label={`${isEditing ? 'Cancel editing' : 'Edit'} ${step.title || `Step ${step.order}`}`}
      title={isEditing ? 'Exit editing this step' : 'Edit step details'}
    >
      {isEditing ? <EditOffIcon sx={{ fontSize: 18 }} /> : <EditIcon sx={{ fontSize: 18 }} />}
    </button>
  );
}
