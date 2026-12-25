'use client';

import { LoadingText } from '@/app/components/skeleton';
import type { ReactNode } from 'react';
import styles from './AssignmentPage.module.css';

export interface AssignmentHeaderProps {
  courseLabel: string;
  courseTitle: string;
  title: string;
  /** Line under the title, such as "5 steps · 10 points · 48 students". */
  meta?: string;
  /** Badge and buttons in the top corner (teacher only). */
  actions?: ReactNode;
  /** Shows skeletons for the parts that are still empty. */
  isLoading?: boolean;
  /** Whether there will be a line under the title. */
  hasMeta?: boolean;
}

export function AssignmentHeader({ courseLabel, courseTitle, title, meta, actions, isLoading = false, hasMeta = true }: AssignmentHeaderProps) {
  const eyebrow = [courseLabel, courseTitle].filter(Boolean).join(' · ');

  return (
    <section className={styles.hero}>
      <div className={styles.heroCopy}>
        {(eyebrow || isLoading) && (
          <p className={styles.heroEyebrow}>
            <LoadingText loading={!eyebrow} width="26ch">
              {eyebrow}
            </LoadingText>
          </p>
        )}
        <h1 className={styles.heroTitle}>
          <LoadingText loading={isLoading && !title} width="min(14ch, 100%)">
            {title}
          </LoadingText>
        </h1>
        {(meta || (isLoading && hasMeta)) && (
          <p className={styles.heroMeta}>
            <LoadingText loading={!meta} width="30ch">
              {meta}
            </LoadingText>
          </p>
        )}
      </div>
      {actions && <div className={styles.heroActions}>{actions}</div>}
    </section>
  );
}
