'use client';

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
}

export function AssignmentHeader({ courseLabel, courseTitle, title, meta, actions }: AssignmentHeaderProps) {
  const eyebrow = [courseLabel, courseTitle].filter(Boolean).join(' · ');

  return (
    <section className={styles.hero}>
      <div className={styles.heroCopy}>
        {eyebrow && <p className={styles.heroEyebrow}>{eyebrow}</p>}
        <h1 className={styles.heroTitle}>{title}</h1>
        {meta && <p className={styles.heroMeta}>{meta}</p>}
      </div>
      {actions && <div className={styles.heroActions}>{actions}</div>}
    </section>
  );
}
