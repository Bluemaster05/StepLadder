'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { TeacherAssignmentItem, TeacherCourseStats } from './types';
import { ConfirmPublishModal } from '../assignment/ConfirmPublishModal';
import { AddAssignmentLink } from './AddAssignmentLink';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
import PublishedWithChangesIcon from '@mui/icons-material/PublishedWithChanges';
import UnpublishedIcon from '@mui/icons-material/Unpublished';
import EditIcon from '@mui/icons-material/Edit';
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
  const router = useRouter();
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
        <Link
          href={`/courses/${courseId}/grader`}
          className={`${styles.teacherCard} ${styles.gradingCard}`}
          aria-label="View steps needing grading"
        >
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Needs grading</h2>
          </div>
          <div className={styles.gradingCount}>{stats.needsGradingCount}</div>
          <div className={styles.summaryCardFooter}>
            <span>View grader</span>
            <span className={styles.summaryFooterArrow} aria-hidden="true">
              →
            </span>
          </div>
        </Link>
      </div>

      {/* Assignments Section */}
      <div className={styles.assignmentsSectionHeader}>
        <h2 className={styles.assignmentsHeading}>Assignments</h2>
        <AddAssignmentLink onAddAssignment={onOpenCreate} />
      </div>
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
                  className={styles.actionIconButton}
                  aria-label={`Progress overview for ${assignment.title}`}
                  title="Progress overview"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    router.push(
                      `/teacher/courses/${courseId}/assignments/${assignment.id}/progress-overview`
                    );
                  }}
                >
                  <LeaderboardIcon sx={{ fontSize: 20 }} />
                </button>

                <button
                  type="button"
                  className={`${styles.publishIconButton} ${
                    assignment.visableToStudents ? styles.publishIconButtonPublished : ''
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
                  aria-label={
                    assignment.visableToStudents
                      ? `Unpublish ${assignment.title}`
                      : `Publish ${assignment.title}`
                  }
                  title={
                    publishingAssignmentId === assignment.id
                      ? 'Updating status...'
                      : assignment.visableToStudents
                      ? 'Assignment is published to students (click to unpublish)'
                      : 'Assignment is not published (click to publish)'
                  }
                >
                  {assignment.visableToStudents ? (
                    <PublishedWithChangesIcon sx={{ fontSize: 20 }} />
                  ) : (
                    <UnpublishedIcon sx={{ fontSize: 20 }} />
                  )}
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
                  <EditIcon sx={{ fontSize: 20 }} />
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
