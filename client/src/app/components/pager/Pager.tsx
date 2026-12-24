import styles from './Pager.module.css';

export interface PagerProps {
  /** 1-based */
  page: number;
  totalPages: number;
  pageSize: number;
  /** Rows on every page together */
  total: number;
  onPageChange: (page: number) => void;
  /** What is being paged, for screen readers, e.g. "User pages" */
  label: string;
  /** A page is loading */
  disabled?: boolean;
}

/** Previous / Next with "Page 2 of 5 · 26–50 of 112". Shows nothing when everything fits on one page. */
export function Pager({ page, totalPages, pageSize, total, onPageChange, label, disabled = false }: PagerProps) {
  if (totalPages <= 1) return null;
  return (
    <nav className={styles.pager} aria-label={label}>
      <button
        type="button"
        className={styles.button}
        onClick={() => onPageChange(page - 1)}
        disabled={disabled || page <= 1}
      >
        Previous
      </button>
      <span className={styles.status} aria-live="polite">
        Page {page} of {totalPages} · {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </span>
      <button
        type="button"
        className={styles.button}
        onClick={() => onPageChange(page + 1)}
        disabled={disabled || page >= totalPages}
      >
        Next
      </button>
    </nav>
  );
}
