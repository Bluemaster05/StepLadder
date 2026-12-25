'use client';

import { LoadingText } from '@/app/components/skeleton';
import { AppLink } from '@/app/components/app-link';
import { HoverCard } from '@/app/components/tooltip';
import type { StudentCards } from './types';
import styles from './StudentHoverCard.module.css';

export interface StudentHoverCardProps {
  courseId: number;
  studentId: number;
  name: string;
  email: string;
  courseTitle: string;
  cards: StudentCards;
}

/** A student's name that opens a card with their progress in the course and a link to their grades. */
export function StudentHoverCard({ courseId, studentId, name, email, courseTitle, cards }: StudentHoverCardProps) {
  const summary = cards.summaryFor(courseId, studentId);

  return (
    <HoverCard
      label={name}
      trigger={name}
      placement="bottom-start"
      onOpen={() => cards.onOpen(courseId, studentId)}
    >
      <p className={styles.name}>{name}</p>
      {email !== name && <p className={styles.sub}>{email}</p>}
      <p className={styles.sub}>{courseTitle}</p>
      <dl className={styles.facts}>
        {summary === 'failed' ? (
          <div className={styles.fact}>
            <dt>Unable to load progress</dt>
          </div>
        ) : (
          <>
            <div className={styles.fact}>
              <dt>Assignments completed</dt>
              <dd>
                <LoadingText loading={!summary} width="5ch">
                  {summary && `${summary.completedAssignments} of ${summary.totalAssignments}`}
                </LoadingText>
              </dd>
            </div>
            <div className={styles.fact}>
              <dt>Points</dt>
              <dd>
                <LoadingText loading={!summary} width="6ch">
                  {summary && `${summary.pointsEarned} / ${summary.totalPoints}`}
                </LoadingText>
              </dd>
            </div>
          </>
        )}
      </dl>
      <AppLink href={cards.gradesHref(courseId, studentId)} className={styles.link}>
        Grade overview →
      </AppLink>
    </HoverCard>
  );
}
