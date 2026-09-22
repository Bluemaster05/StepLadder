'use client';

import React from 'react';
import Link from 'next/link';
import type { StudentAssignmentItem } from './types';
import styles from '@/app/(app)/courses/[id]/course.module.css';

export interface StudentCourseViewProps {
  courseId: number;
  courseTitle?: string;
  assignments: StudentAssignmentItem[];
  loading?: boolean;
  emptyMessage?: string;
}

export function StudentCourseView({
  courseId,
  courseTitle = 'Assignments',
  assignments,
  loading = false,
  emptyMessage = 'No assignments yet',
}: StudentCourseViewProps) {
  return (
    <div className={styles.courseContainer}>
      {/* Page Title with horizontal line spanning right across the content column */}
      <div className={styles.titleRow}>
        <h1 className={styles.title}>{courseTitle}</h1>
        <div className={styles.titleLine} aria-hidden="true" />
      </div>

      {/* Assignment Cards List */}
      <div className={styles.assignmentsList}>
        {!loading && assignments.length === 0 ? (
          <div className={styles.emptyMessage}>{emptyMessage}</div>
        ) : (
          assignments.map((assignment) => (
            <Link
              key={assignment.id}
              href={`/student/courses/${courseId}/assignments/${assignment.id}`}
              className={styles.assignmentCard}
            >
              {/* Left Column: Title and Due Date */}
              <div className={styles.assignmentInfo}>
                <span className={styles.assignmentTitle}>{assignment.title}</span>
                <span className={styles.dueDate}>{assignment.dueDateText}</span>
              </div>

              {/* Right Column: Progress Track & Status Label */}
              <div className={styles.progressGroup}>
                <div
                  className={styles.progressBarTrack}
                  role="progressbar"
                  aria-valuenow={assignment.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={styles.progressBarFill}
                    style={{ width: `${assignment.progressPercent}%` }}
                  />
                </div>
                <span className={styles.statusLabel}>{assignment.statusLabel}</span>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
