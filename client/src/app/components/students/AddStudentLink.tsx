'use client';

import React from 'react';
import styles from '@/app/(app)/teacher/courses/[courseId]/students/students.module.css';

export interface AddStudentLinkProps {
  onAddStudent: () => void;
  label?: string;
}

/**
 * "Add Student" link component rendered in the toolbar on the students page.
 * Styled identically to "Add Assignment" on the course page and "Add Course" on the dashboard.
 */
export function AddStudentLink({
  onAddStudent,
  label = 'Add students',
}: AddStudentLinkProps) {
  return (
    <button
      type="button"
      className={styles.addStudentSecondaryBtn}
      onClick={onAddStudent}
      title="Add students"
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
