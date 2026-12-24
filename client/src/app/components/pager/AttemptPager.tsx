import styles from './Pager.module.css';

export interface AttemptPagerProps {
  /** Place in a newest-first list, from 0 */
  index: number;
  count: number;
  onChange: (index: number) => void;
}

/** ‹ 1 of 13 › for looking through attempts one at a time, newest first. */
export function AttemptPager({ index, count, onChange }: AttemptPagerProps) {
  if (count <= 1) return null;
  return (
    <div className={styles.stepper} role="group" aria-label="Browse attempts">
      <button
        type="button"
        className={styles.stepButton}
        onClick={() => onChange(index - 1)}
        disabled={index === 0}
        aria-label="Newer attempt"
      >
        <Arrow points="15 18 9 12 15 6" />
      </button>
      <span className={styles.stepLabel} aria-live="polite">
        {index + 1} of {count}
      </span>
      <button
        type="button"
        className={styles.stepButton}
        onClick={() => onChange(index + 1)}
        disabled={index === count - 1}
        aria-label="Older attempt"
      >
        <Arrow points="9 18 15 12 9 6" />
      </button>
    </div>
  );
}

function Arrow({ points }: { points: string }) {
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
      <polyline points={points} />
    </svg>
  );
}
