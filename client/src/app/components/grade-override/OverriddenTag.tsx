import styles from './GradeOverride.module.css';

/** Marks a score the teacher set. */
export function OverriddenTag() {
  return <span className={styles.tag}>Overridden</span>;
}
