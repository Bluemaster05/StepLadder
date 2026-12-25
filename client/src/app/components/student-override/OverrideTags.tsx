import styles from './StudentOverride.module.css';

/** Marks extra attempts granted to a student on a step. */
export function ExtraAttemptsTag({ extraAttempts }: { extraAttempts: number }) {
  return (
    <span className={styles.tag}>
      +{extraAttempts} {extraAttempts === 1 ? 'attempt' : 'attempts'}
    </span>
  );
}

/** Marks a custom or extended due date granted to a student on an assignment. */
export function ExtendedDueTag() {
  return <span className={styles.tag}>Extended</span>;
}
