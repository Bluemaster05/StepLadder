'use client';

import type { ReactNode } from 'react';
import {
  formatStepNumber,
  type StepDisplayItem,
  type StepStatusDisplay,
} from './types';
import styles from './AssignmentPage.module.css';

function LockIcon() {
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
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function CheckIcon() {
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
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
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
      className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function PencilIcon() {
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
      <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  );
}

function CloseIcon() {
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
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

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
  step: Pick<StepDisplayItem, 'id' | 'order' | 'title'>;
  isExpanded: boolean;
  isLocked: boolean;
  onToggle: () => void;
  /** The line under the step title. */
  meta: string;
  /** Shown under `meta`: what opens this step, while it is locked. */
  lockReason?: string;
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
  /** There is nothing to open: only the header is shown, without a chevron. */
  isHeaderOnly?: boolean;
}

export function StepCard({
  step,
  isExpanded,
  isLocked,
  onToggle,
  meta,
  lockReason,
  status,
  isDone = false,
  headerActions,
  children,
  isDimmed = false,
  allowExpandWhenLocked = false,
  isDraft = false,
  isHeaderOnly = false,
}: StepCardProps) {
  const canToggle = !isHeaderOnly && (!isLocked || allowExpandWhenLocked);

  return (
    <div
      // Read by useStepActivity to tell which step is being worked on
      data-step-id={step.id}
      className={`${styles.stepCard} ${isExpanded ? styles.stepCardExpanded : ''} ${
        isLocked && isDimmed ? styles.stepCardDimmed : ''
      } ${isDraft ? styles.stepCardDraft : ''}`}
    >
      <div
        className={`${styles.stepHeader} ${
          isHeaderOnly ? styles.stepHeaderOnly : canToggle ? '' : styles.stepHeaderDisabled
        }`}
        onClick={canToggle ? onToggle : undefined}
        role={isHeaderOnly ? undefined : 'button'}
        tabIndex={isHeaderOnly ? undefined : canToggle ? 0 : -1}
        onKeyDown={(e) => {
          // Keys pressed on a button inside the header are that button's
          if (e.target !== e.currentTarget) return;
          if (canToggle && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onToggle();
          }
        }}
        aria-expanded={isHeaderOnly ? undefined : isExpanded}
        aria-disabled={isHeaderOnly ? undefined : !canToggle}
      >
        <span className={`${styles.stepNumber} ${isDone ? styles.stepNumberDone : ''}`}>
          {isLocked && !allowExpandWhenLocked ? (
            <LockIcon />
          ) : isDone ? (
            <CheckIcon />
          ) : (
            formatStepNumber(step.order)
          )}
        </span>

        <div className={styles.stepHeading}>
          <p className={styles.stepTitle}>{step.title || `Step ${step.order}`}</p>
          <p className={styles.stepMeta}>{meta}</p>
          {lockReason && <p className={styles.stepLockReason}>{lockReason}</p>}
        </div>

        <div className={styles.stepRight}>
          {status}
          {headerActions}
          {canToggle && <ChevronIcon open={isExpanded} />}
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
      {isEditing ? <CloseIcon /> : <PencilIcon />}
    </button>
  );
}
