'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { SnackbarContent, SnackbarTone } from './types';
import styles from './snackbar.module.css';

export interface SnackbarProps extends SnackbarContent {
  onDismiss: () => void;
  /** Dismisses itself after this long, but not while it's hovered or focused. */
  durationMs?: number | null;
}

const TONE_CLASS: Record<SnackbarTone, string> = {
  error: styles.iconError,
  success: styles.iconSuccess,
  info: styles.iconInfo,
  notification: styles.iconInfo,
};

function ToneIcon({ tone }: { tone: SnackbarTone }) {
  return (
    <svg
      className={`${styles.icon} ${TONE_CLASS[tone]}`}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {tone === 'notification' ? (
        <>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </>
      ) : (
        <circle cx="12" cy="12" r="9" />
      )}
      {tone === 'success' && <polyline points="8 12.5 11 15.5 16 9.5" />}
      {(tone === 'error' || tone === 'info') && (
        <>
          <line x1="12" y1="7.5" x2="12" y2="13" />
          <line x1="12" y1="16.5" x2="12" y2="16.5" />
        </>
      )}
    </svg>
  );
}

/**
 * A message that floats at the bottom of the page. It stays until it's dismissed or acted on
 * unless it has a `durationMs`, and is announced to screen readers when it appears.
 */
export function Snackbar({ message, details = [], tone = 'info', action, onDismiss, durationMs = null }: SnackbarProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;

  useEffect(() => {
    if (durationMs === null || paused) return;
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [durationMs, paused, onDismiss]);

  return (
    <div
      className={styles.snackbar}
      role={tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <ToneIcon tone={tone} />
      <div className={styles.text}>
        <p className={styles.message}>{message}</p>
        {details.length === 1 && <p className={styles.detail}>{details[0]}</p>}
        {details.length > 1 && (
          <ul className={styles.details}>
            {details.map((detail, index) => (
              <li key={`${index} ${detail}`}>{detail}</li>
            ))}
          </ul>
        )}
      </div>
      {action?.href ? (
        <Link href={action.href} className={styles.action} onClick={action.onClick}>
          {action.label}
        </Link>
      ) : (
        action && (
          <button type="button" className={styles.action} onClick={action.onClick} disabled={action.disabled}>
            {action.label}
          </button>
        )
      )}
      <button type="button" className={styles.close} onClick={onDismiss} aria-label="Dismiss">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <line x1="6" y1="6" x2="18" y2="18" />
          <line x1="18" y1="6" x2="6" y2="18" />
        </svg>
      </button>
    </div>
  );
}
