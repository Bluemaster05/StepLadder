import styles from './Pager.module.css';

export interface ShowMoreProps {
  onClick: () => void;
  children: string;
  loading?: boolean;
}

/** A centered button under a list that adds more rows to it. */
export function ShowMore({ onClick, children, loading = false }: ShowMoreProps) {
  return (
    <div className={styles.pager}>
      <button type="button" className={styles.button} onClick={onClick} disabled={loading}>
        {loading ? 'Loading...' : children}
      </button>
    </div>
  );
}
