'use client';

import React from 'react';
import Link from 'next/link';
import type { TaAssignmentItem, TaCourseStats } from './types';
import styles from '@/app/(app)/courses/[id]/course.module.css';

export interface TaCourseViewProps {
  courseId: number;
  courseTitle: string;
  sequenceSubtitle: string;
  stats?: TaCourseStats;
  needsGradingCount?: number;
  assignments: TaAssignmentItem[];
  loading?: boolean;
  emptyMessage?: string;
}

export function TaCourseView({
  courseId,
  courseTitle,
  sequenceSubtitle,
  stats,
  needsGradingCount = 0,
  assignments,
  loading = false,
  emptyMessage = 'No assignments yet',
}: TaCourseViewProps) {
  const displayNeedsGrading = stats?.needsGradingCount ?? needsGradingCount;
  const enrolledStudentsCount = stats?.enrolledStudentsCount ?? 0;
  const taCount = stats?.taCount ?? 0;

  return (
    <div className={styles.courseContainer}>
      {/* Course Header with Title, horizontal line, and subtitle */}
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{courseTitle}</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.courseSubtitle}>{sequenceSubtitle}</p>
      </div>

      {/* TA Summary Cards */}
      <div
        className={styles.teacherGrid}
        style={{ marginBottom: '32px' }}
      >
        <Link
          href={`/ta/courses/${courseId}/students`}
          className={`${styles.teacherCard} ${styles.studentsSummaryCard}`}
          aria-label="View enrolled students"
        >
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Students</h2>
          </div>
          <div className={styles.summaryStatsRow}>
            <div className={styles.summaryStatItem}>
              <span className={styles.summaryStatNumber}>
                {enrolledStudentsCount}
              </span>
              <span className={styles.summaryStatLabel}>enrolled students</span>
            </div>
            <div className={styles.summaryStatItem}>
              <span className={styles.summaryStatNumber}>{taCount}</span>
              <span className={styles.summaryStatLabel}>TAs assigned</span>
            </div>
          </div>
          <div className={styles.summaryCardFooter}>
            <span>View course roster &amp; grades</span>
            <span className={styles.summaryFooterArrow} aria-hidden="true">
              →
            </span>
          </div>
        </Link>

        <Link
          href={`/courses/${courseId}/grader`}
          className={`${styles.teacherCard} ${styles.gradingCard}`}
          aria-label="View steps needing grading"
        >
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Needs grading</h2>
          </div>
          <div className={styles.gradingCount}>{displayNeedsGrading}</div>
          <div className={styles.summaryCardFooter}>
            <span>View grader</span>
            <span className={styles.summaryFooterArrow} aria-hidden="true">
              →
            </span>
          </div>
        </Link>
      </div>

      {/* Assignments Section */}
      <h2 className={styles.assignmentsHeading}>Assignments</h2>
      <div className={styles.assignmentsList}>
        {!loading && assignments.length === 0 ? (
          <div className={styles.emptyMessage}>{emptyMessage}</div>
        ) : (
          assignments.map((assignment) => (
            <Link
              key={assignment.id}
              href={`/ta/courses/${courseId}/assignments/${assignment.id}`}
              className={styles.assignmentCard}
            >
              <div className={styles.assignmentInfo}>
                <span className={styles.assignmentTitle}>{assignment.title}</span>
                <span className={styles.dueDate}>{assignment.dueDateText}</span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: 'var(--color-subtext)',
                  fontSize: '13px',
                }}
              >
                <span>View Submissions</span>
                <span aria-hidden="true">→</span>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
