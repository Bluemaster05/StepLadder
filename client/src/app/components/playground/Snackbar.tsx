'use client';

import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import styles from './playground.module.css';

export interface SnackbarProps {
  message: string;
  /** A button beside the message, e.g. Restart shell. */
  action?: { label: string; onClick: () => void; disabled?: boolean };
  onDismiss: () => void;
}

/**
 * A message that floats at the bottom of the page until it's dismissed or acted on. It's
 * announced to screen readers when it appears.
 */
export function Snackbar({ message, action, onDismiss }: SnackbarProps) {
  return (
    <div className={styles.snackbar} role="status" aria-live="polite">
      <span className={styles.snackbarMessage}>{message}</span>
      {action && (
        <button
          type="button"
          className={`${configStyles.button} ${configStyles.buttonPrimary} ${styles.smallButton}`}
          onClick={action.onClick}
          disabled={action.disabled}
        >
          {action.label}
        </button>
      )}
      <button type="button" className={styles.snackbarClose} onClick={onDismiss} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
