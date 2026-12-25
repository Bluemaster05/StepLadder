'use client';

import { AppLink } from '@/app/components/app-link';
import type { SolutionSimilarityDto, SubmissionPair } from './types';
import styles from './Similarity.module.css';

const FIRST_FLAGS = 3;

export interface SubmissionSimilarityProps {
  /** Null while it loads, or when it couldn't be */
  similarity: SolutionSimilarityDto | null;
  /** The assignment's similarity page */
  similarityHref: string;
  onCompare: (pair: SubmissionPair) => void;
  /** Left out when flags can't be added, in an archived course */
  onFlag?: () => void;
}

/** In the grader: who this student's work is similar to, and flagging it by hand. */
export function SubmissionSimilarity({ similarity, similarityHref, onCompare, onFlag }: SubmissionSimilarityProps) {
  const flags = similarity?.flags ?? [];
  if (flags.length === 0 && !onFlag) return null;
  const hidden = (similarity?.total ?? 0) - Math.min(flags.length, FIRST_FLAGS);

  return (
    <div className={`${styles.strip} ${flags.length > 0 ? styles.stripFlagged : ''}`}>
      {flags.length > 0 && (
        <ul className={styles.stripList}>
          {flags.slice(0, FIRST_FLAGS).map((flag) => (
            <li key={flag.flagId} className={styles.stripRow}>
              <span>
                {flag.otherStudentName === null
                  ? 'Flagged by staff'
                  : flag.score === null
                    ? `Flagged as similar to ${flag.otherStudentName}`
                    : `${flag.score}% similar to ${flag.otherStudentName}`}
                {flag.note && <span className={styles.memberMeta}> · {flag.note}</span>}
                {flag.status === 'CONFIRMED' && <span className={styles.firstTag}>Confirmed</span>}
              </span>
              {flag.otherSubmissionId !== null && (
                <button
                  type="button"
                  className={styles.linkButton}
                  aria-label={`Compare with ${flag.otherStudentName}`}
                  onClick={() =>
                    onCompare({ submissionAId: flag.submissionId, submissionBId: flag.otherSubmissionId as number })
                  }
                >
                  Compare
                </button>
              )}
            </li>
          ))}
          {hidden > 0 && (
            <li>
              <AppLink href={similarityHref} className={styles.linkButton}>
                View {hidden} more
              </AppLink>
            </li>
          )}
        </ul>
      )}
      {onFlag && (
        <button type="button" className={styles.linkButton} onClick={onFlag}>
          Flag similarity
        </button>
      )}
    </div>
  );
}
