'use client';

import React from 'react';
import styles from '@/app/(app)/dashboard/dashboard.module.css';

export interface AddCourseLinkProps {
  onAddCourse: () => void;
}

/**
 * "Add Course" link component rendered next to the Courses header on the dashboard.
 * Styled identically to the "Add Step" button inside the assignments page.
 */
export function AddCourseLink({ onAddCourse }: AddCourseLinkProps) {
  return (
    <button
      type="button"
      className={styles.addCourseSecondaryBtn}
      onClick={onAddCourse}
      title="Add a new course"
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
      <span>Add Course</span>
    </button>
  );
}
