'use client';

import React from 'react';
import Link from 'next/link';
import type { TeacherAssignmentItem, TeacherCourseStats } from './types';
import { ConfirmPublishModal } from '../assignment/ConfirmPublishModal';
import styles from '@/app/(app)/courses/[id]/course.module.css';

export interface TeacherCourseViewProps {
  courseId: number;
  courseTitle: string;
  sequenceSubtitle: string;
  stats: TeacherCourseStats;
  assignments: TeacherAssignmentItem[];
  loading?: boolean;
  publishingAssignmentId?: number | null;
  onTogglePublish: (
    e: React.MouseEvent | undefined,
    assignmentId: number,
    currentPublished: boolean
  ) => void;
  onOpenCreate: () => void;
  onOpenEdit: (assignmentId: number) => void;
}

export function TeacherCourseView({
  courseId,
  courseTitle,
  sequenceSubtitle,
  stats,
  assignments,
  loading = false,
  publishingAssignmentId = null,
  onTogglePublish,
  onOpenCreate,
  onOpenEdit,
}: TeacherCourseViewProps) {
  const [confirmAssignment, setConfirmAssignment] = React.useState<TeacherAssignmentItem | null>(null);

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

      {/* Top 3 Summary Cards Grid */}
      <div className={styles.teacherGrid}>
        {/* Card 1: Students Summary Card (clickable to view full student list) */}
        <Link
          href={`/teacher/courses/${courseId}/students`}
          className={`${styles.teacherCard} ${styles.studentsSummaryCard}`}
          aria-label="View and manage enrolled students"
        >
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Students</h2>
          </div>
          <div className={styles.summaryStatsRow}>
            <div className={styles.summaryStatItem}>
              <span className={styles.summaryStatNumber}>
                {stats.enrolledStudentsCount}
              </span>
              <span className={styles.summaryStatLabel}>enrolled students</span>
            </div>
            <div className={styles.summaryStatItem}>
              <span className={styles.summaryStatNumber}>{stats.taCount}</span>
              <span className={styles.summaryStatLabel}>TAs assigned</span>
            </div>
          </div>
          <div className={styles.summaryCardFooter}>
            <span>View &amp; manage roster</span>
            <span className={styles.summaryFooterArrow} aria-hidden="true">
              →
            </span>
          </div>
        </Link>

        {/* Card 2: Needs grading */}
        <div className={`${styles.teacherCard} ${styles.gradingCard}`}>
          <h2 className={styles.cardTitle}>Needs grading</h2>
          <div className={styles.gradingCount}>{stats.needsGradingCount}</div>
        </div>

        {/* Card 3: Create assignment */}
        <div className={`${styles.teacherCard} ${styles.createAssignmentCard}`}>
          <h2 className={styles.cardTitle}>Create assignment</h2>
          <button
            type="button"
            className={styles.createAssignmentSquare}
            aria-label="Create new assignment"
            onClick={onOpenCreate}
          >
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Assignments Section */}
      <h2 className={styles.assignmentsHeading}>Assignments</h2>
      <div className={styles.assignmentsList}>
        {!loading && assignments.length === 0 ? (
          <div className={styles.emptyMessage}>No assignments yet</div>
        ) : (
          assignments.map((assignment) => (
            <Link
              key={assignment.id}
              href={`/teacher/courses/${courseId}/assignments/${assignment.id}`}
              className={styles.assignmentCard}
            >
              <div className={styles.assignmentInfo}>
                <span className={styles.assignmentTitle}>{assignment.title}</span>
                <span className={styles.dueDate}>{assignment.dueDateText}</span>
              </div>

              <div className={styles.assignmentActions}>
                <button
                  type="button"
                  className={`${styles.publishBtn} ${
                    assignment.visableToStudents ? styles.publishBtnPublished : ''
                  }`}
                  onClick={(e) => {
                    if (assignment.visableToStudents) {
                      onTogglePublish(e, assignment.id, true);
                    } else {
                      e.preventDefault();
                      e.stopPropagation();
                      setConfirmAssignment(assignment);
                    }
                  }}
                  disabled={publishingAssignmentId === assignment.id}
                  title={
                    assignment.visableToStudents
                      ? 'Assignment is published to students (click to unpublish)'
                      : 'Assignment is not published (click to publish)'
                  }
                >
                  {assignment.visableToStudents ? (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                    </svg>
                  )}
                  <span>
                    {publishingAssignmentId === assignment.id
                      ? 'Updating...'
                      : assignment.visableToStudents
                      ? 'Published'
                      : 'Not Published'}
                  </span>
                </button>

                <button
                  type="button"
                  className={styles.editIconButton}
                  aria-label={`Edit ${assignment.title}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onOpenEdit(assignment.id);
                  }}
                  title="Modify assignment"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                </button>
              </div>
            </Link>
          ))
        )}

        {/* Bottom Full-Width Create Assignment Bar */}
        <button
          type="button"
          className={styles.bottomAddCard}
          aria-label="Add new assignment"
          onClick={onOpenCreate}
          title="Create assignment"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      </div>

      <ConfirmPublishModal
        isOpen={Boolean(confirmAssignment)}
        assignmentTitle={confirmAssignment?.title}
        isPublishing={publishingAssignmentId === confirmAssignment?.id}
        onConfirm={() => {
          if (confirmAssignment) {
            onTogglePublish(undefined, confirmAssignment.id, false);
            setConfirmAssignment(null);
          }
        }}
        onClose={() => setConfirmAssignment(null)}
      />
    </div>
  );
}
