import { AppLink } from '@/app/components/app-link';
import { GRADER_STATE_LABELS, type StepGraderState } from '@/app/components/grader-configs/types';
import styles from './AssignmentPage.module.css';

export interface GraderStateNoticeProps {
  /** Null or missing for a step with no grader. */
  state: StepGraderState | null | undefined;
  /** Where the course's teacher runs the grader check; leave out for TAs, who can't. */
  playgroundHref?: string;
}

/** Why a step's submissions aren't graded in isolation, or are on hold. */
export function GraderStateNotice({ state, playgroundHref }: GraderStateNoticeProps) {
  // Converting is up to the teacher, but TAs also see why submissions aren't being graded
  if (state !== 'WAITING' && !(state === 'NOT_CHECKED' && playgroundHref)) return null;
  return (
    <div
      className={`${styles.graderNotice} ${state === 'WAITING' ? styles.graderNoticeWarning : ''}`}
      role="note"
    >
      <p className={styles.graderNoticeTitle}>{GRADER_STATE_LABELS[state]}</p>
      <p>
        {/* COPY-AUDIT: claude-opus */}
        {state === 'WAITING'
          ? 'New submissions wait until this grader passes the grader check.'
          : 'Submissions can change their own grade until this grader passes the grader check.'}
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
