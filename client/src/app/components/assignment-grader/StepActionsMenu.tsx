'use client';

import { useEffect, useState } from 'react';
import Popper, { type PopperProps } from '@mui/material/Popper';
import type { GraderQueueItemDto } from '@/lib/api/grader-queue.api';
import { GradeOverrideControl, type SaveGradeOverride } from '@/app/components/grade-override';
import { AttemptOverrideControl, type SaveAttemptOverride } from '@/app/components/student-override';
import { Skeleton, SkeletonRegion } from '@/app/components/skeleton';
import { keptAttempt } from '@/lib/gradePolicy';
import type { GraderDetail } from './types';
import styles from './GraderWorkspace.module.css';

const MODIFIERS: PopperProps['modifiers'] = [
  { name: 'offset', options: { offset: [0, 6] } },
  { name: 'preventOverflow', options: { padding: 12 } },
];

export interface StepActionsMenuProps {
  stepName: string;
  item: GraderQueueItemDto;
  /** Undefined while it loads */
  detail?: GraderDetail;
  error?: string;
  /** Loads the detail if the card hasn't been opened yet */
  onOpen: () => void;
  onOverrideGrade: SaveGradeOverride;
  onOverrideAttempts: SaveAttemptOverride;
}

/** The step's "⋯" button: this student's grade override and extra attempts. */
export function StepActionsMenu({
  stepName,
  item,
  detail,
  error,
  onOpen,
  onOverrideGrade,
  onOverrideAttempts,
}: StepActionsMenuProps) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  // The panel is at the end of the page, so keyboards are taken there
  useEffect(() => {
    panel?.focus({ preventScroll: true });
  }, [panel]);

  useEffect(() => {
    if (!isOpen) return;
    const onLeave = (e: Event) => {
      if (e.target instanceof Node && !panel?.contains(e.target) && !button?.contains(e.target)) setIsOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setIsOpen(false);
      button?.focus();
    };
    document.addEventListener('pointerdown', onLeave);
    document.addEventListener('focusin', onLeave);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onLeave);
      document.removeEventListener('focusin', onLeave);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, panel, button]);

  const earned = detail ? (keptAttempt([...detail.attempts].reverse(), detail.step.gradePolicy)?.grade ?? null) : null;

  return (
    // Clicks in here, and in the panel, are not on the card's header
    <span className={styles.menu} onClick={(e) => e.stopPropagation()}>
      <button
        ref={setButton}
        type="button"
        className={styles.menuButton}
        aria-label={`Options for ${stepName}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => {
          if (!isOpen) onOpen();
          setIsOpen(!isOpen);
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      <Popper open={isOpen} anchorEl={button} placement="bottom-end" modifiers={MODIFIERS} className={styles.menuLayer}>
        <div ref={setPanel} role="dialog" aria-label={`Options for ${stepName}`} tabIndex={-1} className={styles.menuPanel}>
          {detail ? (
            <>
              {earned !== null || item.gradeOverride !== null ? (
                <GradeOverrideControl
                  label="Step grade"
                  points={item.stepPoints}
                  grade={item.gradeOverride ?? earned}
                  isOverridden={item.gradeOverride !== null}
                  originalGrade={earned}
                  onSave={onOverrideGrade}
                />
              ) : (
                <p className={styles.menuNote}>This step needs a grade before you can override it.</p>
              )}
              {!item.isStaffSubmission && (
                <AttemptOverrideControl
                  attemptsUsed={item.attemptCount}
                  baseMaxAttempts={detail.step.max_attempts ?? null}
                  extraAttempts={item.extraAttempts}
                  onSave={onOverrideAttempts}
                />
              )}
            </>
          ) : error ? (
            <p className={styles.fieldError} role="alert">
              {error}{' '}
              <button type="button" className={styles.linkButton} onClick={onOpen}>
                Try again
              </button>
            </p>
          ) : (
            <SkeletonRegion label="Loading options...">
              <Skeleton variant="block" width="100%" height="52px" />
            </SkeletonRegion>
          )}
        </div>
      </Popper>
    </span>
  );
}
