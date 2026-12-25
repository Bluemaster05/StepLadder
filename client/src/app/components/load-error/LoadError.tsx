import type { ReactNode } from 'react';
import styles from './load-error.module.css';

export interface LoadErrorProps {
  message: string;
  /** Loads it again. Leave out when trying again can't help, e.g. it was deleted. */
  onRetry?: () => void;
  /** Without its own card, for inside a dialog. */
  bare?: boolean;
  /** Another way out, e.g. a link to the dashboard. */
  children?: ReactNode;
}

/**
 * Stands where content would be when it couldn't be loaded. For something the user did that
 * failed, use a snackbar (`notifyError`) instead.
 */
export function LoadError({ message, onRetry, bare = false, children }: LoadErrorProps) {
  return (
    <div className={`${styles.loadError} ${bare ? styles.bare : ''}`} role="alert">
      <svg
        className={styles.icon}
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="12" y1="7.5" x2="12" y2="13" />
        <line x1="12" y1="16.5" x2="12" y2="16.5" />
      </svg>
      <p className={styles.message}>{message}</p>
      {(onRetry || children) && (
        <div className={styles.actions}>
          {onRetry && (
            <button type="button" className={styles.button} onClick={onRetry}>
              Try again
            </button>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
