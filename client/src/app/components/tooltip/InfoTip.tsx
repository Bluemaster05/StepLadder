'use client';

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Tooltip } from './Tooltip';
import styles from './tooltip.module.css';

export interface InfoTipProps {
  /** What it explains, for screen readers: "Average score" */
  label: string;
  children: ReactNode;
}

/**
 * The small "i" after a label. It is a button, so it also works by tap and keyboard; that
 * also means it can't go inside a link or another button.
 */
export function InfoTip({ label, children }: InfoTipProps) {
  const [open, setOpen] = useState(false);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return;
    // In a dialog, only the tooltip closes
    e.nativeEvent.stopPropagation();
    setOpen(false);
  };

  return (
    <Tooltip content={children} openOnTap open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}>
      <button
        type="button"
        className={styles.info}
        aria-label={`About ${label}`}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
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
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16.5" x2="12" y2="11.5" />
          <line x1="12" y1="7.5" x2="12" y2="7.5" />
        </svg>
      </button>
    </Tooltip>
  );
}
