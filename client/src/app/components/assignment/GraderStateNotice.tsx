import { AppLink } from '@/app/components/app-link';
import { GRADER_STATE_LABELS, type StepGraderState } from '@/app/components/grader-configs/types';
import styles from './AssignmentPage.module.css';

export interface GraderStateNoticeProps {
  /** Null or missing for a step with no grader. */
  state: StepGraderState | null | undefined;
  /** Where the course's teacher runs the grader check; leave out for TAs, who can't. */
  playgroundHref?: string;
}

/** Why a step's submissions are on hold, or can change their own scores. */
export function GraderStateNotice({ state, playgroundHref }: GraderStateNoticeProps) {
  if (!state || state === 'READY') return null;
  return (
    <div
      className={`${styles.graderNotice} ${styles.graderNoticeWarning}`}
      role="note"
    >
      <p className={styles.graderNoticeTitle}>{GRADER_STATE_LABELS[state]}</p>
      <p>
        {/* COPY-AUDIT: claude-opus */}
        {state === 'SINGLE_CONTAINER'
          ? 'Student code runs with the grader and can change its own score.'
          : 'New submissions wait until this grader passes the grader check.'}
      </p>
      {playgroundHref && (
        <AppLink href={playgroundHref} className={styles.graderNoticeLink}>
          {/* COPY-AUDIT: claude-opus */}
          Open the playground
        </AppLink>
      )}
    </div>
  );
}
