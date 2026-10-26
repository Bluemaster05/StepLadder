'use client';

import React from 'react';
import styles from '@/app/(app)/courses/[id]/course.module.css';

export interface AddAssignmentLinkProps {
  onAddAssignment: () => void;
  label?: string;
}

/**
 * "Add Assignment" link component rendered next to the Assignments header on the course page.
 * Styled similarly to the "Add Step" button inside the assignments page and "Add Course" on the dashboard.
 */
export function AddAssignmentLink({
  onAddAssignment,
  label = 'Add Assignment',
}: AddAssignmentLinkProps) {
  return (
    <button
      type="button"
      className={styles.addAssignmentSecondaryBtn}
      onClick={onAddAssignment}
      title="Add a new assignment"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
