'use client';

import { AppLink } from '@/app/components/app-link';
import { useState } from 'react';
import { formatSubmittedDate, initialsFor, stepLabel } from '@/app/components/assignment-grader/graderDisplay';
import { ShowMore } from '@/app/components/pager';
import { MATCH_LABELS, type SimilarityFlagStatus, type SimilarityGroupDto } from './types';
import styles from './Similarity.module.css';

const FIRST_MEMBERS = 6;

export interface SimilarityGroupCardProps {
  group: SimilarityGroupDto;
  graderHref: string;
  /** Whether the user may confirm and dismiss */
  canResolve: boolean;
  isBusy: boolean;
  /** For the whole group, or one student's matches in it */
  onReview: (status: SimilarityFlagStatus, solutionId?: number) => void;
  onRemoveFlag: (flagId: number) => void;
  onCompare: () => void;
}

/** Students whose work is alike, first submitted first, or one student staff flagged. */
export function SimilarityGroupCard({
  group,
  graderHref,
  canResolve,
  isBusy,
  onReview,
  onRemoveFlag,
  onCompare,
}: SimilarityGroupCardProps) {
  const [showAll, setShowAll] = useState(false);
  const { members, topPair, topScore, status } = group;
  const isPairOrMore = topPair !== null;
  const isLong = members.length > FIRST_MEMBERS + 1;
  const shown = isLong && !showAll ? members.slice(0, FIRST_MEMBERS) : members;
  const heading = isPairOrMore ? `${members.length} similar submissions` : 'Flagged submission';

  return (
    <li className={styles.card} aria-busy={isBusy}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitleBlock}>
          <h2 className={styles.cardTitle}>{heading}</h2>
          <p className={styles.cardMeta}>
            {stepLabel({ order: group.stepOrder, title: group.stepTitle })}
            {isPairOrMore && ` · ${MATCH_LABELS[group.matchType]}`}
          </p>
        </div>
        {topScore !== null && (
          <span className={styles.score}>
            {topScore}%<span className={styles.scoreLabel}>{members.length > 2 ? 'top match' : 'match'}</span>
          </span>
        )}
      </div>

      <ul className={styles.members}>
        {shown.map((member, index) => (
          <li key={member.solutionId} className={styles.member}>
            <span className={styles.avatar} aria-hidden="true">
              {initialsFor(member.studentName)}
            </span>
            <span className={styles.memberText}>
              <span className={styles.memberName}>
                {member.studentName}
                {index === 0 && isPairOrMore && <span className={styles.firstTag}>Submitted first</span>}
              </span>
              <span className={styles.memberMeta}>
                {formatSubmittedDate(member.submittedAt)}
                {member.grade !== null && ` · Grade ${member.grade}`}
              </span>
            </span>
            {members.length > 2 && member.topScore !== null && (
              <span className={styles.memberScore}>{member.topScore}%</span>
            )}
            {canResolve && status === 'OPEN' && members.length > 2 && (
              <button
                type="button"
                className={styles.linkButton}
                disabled={isBusy}
                aria-label={`Dismiss ${member.studentName}`}
                onClick={() => onReview('DISMISSED', member.solutionId)}
              >
                Dismiss
              </button>
            )}
          </li>
        ))}
      </ul>
      {isLong && (
        <ShowMore onClick={() => setShowAll((all) => !all)}>
          {showAll ? 'Show fewer' : `Show all ${members.length} students`}
        </ShowMore>
      )}

      {group.staffFlags.map((flag) => (
        <div key={flag.flagId} className={styles.note}>
          {isPairOrMore && <p className={styles.noteStudents}>{flag.studentNames.join(' and ')}</p>}
          {flag.note && <p className={styles.noteText}>{flag.note}</p>}
          <p className={styles.memberMeta}>
            Flagged by {flag.flaggedByName ?? 'former staff'} · {formatSubmittedDate(flag.createdAt)}
            {flag.canRemove && status === 'OPEN' && (
              <button
                type="button"
                className={styles.linkButton}
                disabled={isBusy}
                onClick={() => onRemoveFlag(flag.flagId)}
              >
                Remove flag
              </button>
            )}
          </p>
        </div>
      ))}

      <div className={styles.cardActions}>
        {status !== 'OPEN' && (
          <span className={styles.reviewed}>
            {status === 'CONFIRMED' ? 'Confirmed' : 'Dismissed'}
            {group.reviewedByName && ` by ${group.reviewedByName}`}
            {group.reviewedAt && ` · ${formatSubmittedDate(group.reviewedAt)}`}
          </span>
        )}
        {canResolve &&
          (status === 'OPEN' ? (
            <>
              <button
                type="button"
                className={styles.button}
                disabled={isBusy}
                onClick={() => onReview('DISMISSED')}
              >
                {members.length > 2 ? 'Dismiss all' : 'Dismiss'}
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={isBusy}
                onClick={() => onReview('CONFIRMED')}
              >
                {members.length > 2 ? 'Confirm all' : 'Confirm'}
              </button>
            </>
          ) : (
            <button type="button" className={styles.button} disabled={isBusy} onClick={() => onReview('OPEN')}>
              Reopen
            </button>
          ))}
        {isPairOrMore ? (
          <button type="button" className={styles.primaryButton} onClick={onCompare}>
            Compare
          </button>
        ) : (
          <AppLink href={graderHref} className={styles.button}>
            Open grader
          </AppLink>
        )}
      </div>
    </li>
  );
}
