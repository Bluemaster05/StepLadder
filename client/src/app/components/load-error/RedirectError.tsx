import { LoadError } from './LoadError';
import styles from './load-error.module.css';

/** For a page that only sends the user on: nothing, or why it couldn't tell where to. */
export function RedirectError({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) return null;
  return (
    <div className={styles.page}>
      <LoadError message={error} onRetry={onRetry} />
    </div>
  );
}
