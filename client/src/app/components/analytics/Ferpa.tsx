'use client';

import { useState } from 'react';
import { TEXT } from './copy';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './analytics.module.css';

/** What a view needs to hide what is about a single student. */
export interface FerpaProps {
  isFerpaHidden: boolean;
  onToggleFerpa: () => void;
}

export function FerpaToggle({ isFerpaHidden, onToggleFerpa }: FerpaProps) {
  return (
    <button type="button" className={assignmentStyles.secondaryButton} onClick={onToggleFerpa}>
      {isFerpaHidden ? TEXT.showFerpa : TEXT.hideFerpa}
    </button>
  );
}

/** Only their shapes are seen; nobody can read them */
const STAND_IN = { name: 'Student name', number: '00%', label: 'Some label', text: 'Some text about a student' };

/**
 * A blurred stand-in for a value. The real one is never drawn: short blurred text can be read
 * back, and its length alone can give a name away.
 */
export function Blurred({ kind = 'number' }: { kind?: keyof typeof STAND_IN }) {
  return (
    <span className={styles.blurredValue}>
      <span className={styles.blurred} aria-hidden="true">
        {STAND_IN[kind]}
      </span>
      <span className={assignmentStyles.visuallyHidden}>{TEXT.hiddenValue}</span>
    </span>
  );
}

function rank(id: number, salt: number): number {
  const x = Math.sin((id + salt) * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * The rows as they are, or in a random order while hidden: rows in name order could be matched
 * with a class list. The order holds for as long as the view is open.
 */
export function useFerpaOrder<T extends { id: number }>(rows: T[], isFerpaHidden: boolean): T[] {
  const [salt] = useState(() => Math.random() * 1000);
  return isFerpaHidden ? [...rows].sort((a, b) => rank(a.id, salt) - rank(b.id, salt)) : rows;
}
