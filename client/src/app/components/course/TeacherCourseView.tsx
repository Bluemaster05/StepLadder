'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
import PublishedWithChangesIcon from '@mui/icons-material/PublishedWithChanges';
import UnpublishedIcon from '@mui/icons-material/Unpublished';
import EditIcon from '@mui/icons-material/Edit';
import { AssignmentHeader } from '../assignment/AssignmentHeader';
import { ConfirmPublishModal } from '../assignment/ConfirmPublishModal';
import { StepStatusPill } from '../assignment/StepCard';
import { formatStepNumber } from '../assignment/types';
import { CourseSchedule, StaffCoursePanels, StatIcon, toLadderEntries } from './CourseRail';
import type { CourseHeaderLabels, TeacherAssignmentItem, TeacherCourseStats } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';

export interface TeacherCourseViewProps {
  courseId: number;
  course: CourseHeaderLabels;
  stats: TeacherCourseStats;
  assignments: TeacherAssignmentItem[];
  loading?: boolean;
  today: Date | null;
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
  course,
  stats,
  assignments,
  loading = false,
  today,
  publishingAssignmentId = null,
  onTogglePublish,
  onOpenCreate,
  onOpenEdit,
}: TeacherCourseViewProps) {
  const router = useRouter();
  const [confirmAssignment, setConfirmAssignment] = React.useState<TeacherAssignmentItem | null>(null);

  const published = assignments.filter((assignment) => assignment.visableToStudents);
  const href = (assignmentId: number) => `/teacher/courses/${courseId}/assignments/${assignmentId}`;

  const ladder = toLadderEntries(
    published,
    today,
    () => `${course.title} · Submissions close`,
    (assignment) => href(assignment.id)
  );

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel={course.sequence}
          courseTitle={course.term}
          title={course.title}
          meta={`${stats.enrolledStudentsCount} students · ${assignments.length} assignments`}
        />

        <section className={`${panelStyles.stats} ${styles.stats}`} aria-label="Summary">
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Enrolled students</span>
              <StatIcon>
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
              </StatIcon>
            </div>
            <p className={panelStyles.statValue}>{stats.enrolledStudentsCount}</p>
            <Link
              href={`/teacher/courses/${courseId}/students`}
              className={panelStyles.statLink}
              aria-label="View and manage enrolled students"
            >
              View students
            </Link>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>TAs assigned</span>
            </div>
            <p className={panelStyles.statValue}>{stats.taCount}</p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Requires grading</span>
            </div>
            <p className={`${panelStyles.statValue} ${panelStyles.statValueAccent}`}>{stats.needsGradingCount}</p>
            <Link href={`/courses/${courseId}/grader`} className={panelStyles.statLink}>
              Open grader
            </Link>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Published assignments</span>
            </div>
            <p className={panelStyles.statValue}>{published.length}</p>
            <p className={panelStyles.statSub}>{assignments.length - published.length} not published</p>
          </div>
        </section>

        <div className={assignmentStyles.sectionHead}>
          <h2 className={assignmentStyles.sectionTitle}>Assignments</h2>
          <button
            type="button"
            className={assignmentStyles.textButton}
            onClick={onOpenCreate}
            title="Add a new assignment"
          >
            + Create assignment
          </button>
        </div>

        <div className={`${assignmentStyles.stepsList} ${styles.list}`}>
          {!loading && assignments.length === 0 ? (
            <div className={assignmentStyles.notice}>No assignments yet</div>
          ) : (
            assignments.map((assignment, index) => (
              <Link
                key={assignment.id}
                href={href(assignment.id)}
                className={`${assignmentStyles.stepCard} ${assignmentStyles.stepHeader} ${styles.row}`}
              >
                <span className={assignmentStyles.stepNumber}>{formatStepNumber(index + 1)}</span>
                <div className={assignmentStyles.stepHeading}>
                  <p className={assignmentStyles.stepTitle}>{assignment.title}</p>
                  <p className={assignmentStyles.stepMeta}>
                    {assignment.dueDate ? assignment.dueDateText : 'No due date'}
                  </p>
                </div>

                <div className={assignmentStyles.stepRight}>
                  <StepStatusPill
                    status={
                      assignment.visableToStudents
                        ? { label: 'Published', variant: 'done' }
                        : { label: 'Not published', variant: 'plain' }
                    }
                  />
                  <button
                    type="button"
                    className={assignmentStyles.iconButton}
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
                    className={assignmentStyles.iconButton}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setConfirmAssignment(assignment);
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
                    className={assignmentStyles.iconButton}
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

          <button
            type="button"
            className={assignmentStyles.addStepCard}
            aria-label="Add new assignment"
            onClick={onOpenCreate}
            title="Create assignment"
          >
            + Create a new assignment
          </button>
        </div>
      </div>

      <aside className={assignmentStyles.rail}>
        <CourseSchedule today={today} loading={loading} assignments={published} ladder={ladder} />
        <StaffCoursePanels
          enrolledCount={stats.enrolledStudentsCount}
          taCount={stats.taCount}
          needsGradingCount={stats.needsGradingCount}
          rosterHref={`/teacher/courses/${courseId}/students`}
          rosterLabel="View & manage roster"
          graderHref={`/courses/${courseId}/grader`}
        />
      </aside>

      <ConfirmPublishModal
        isOpen={Boolean(confirmAssignment)}
        assignmentTitle={confirmAssignment?.title}
        isPublishing={publishingAssignmentId === confirmAssignment?.id}
        isUnpublish={confirmAssignment?.visableToStudents ?? false}
        onConfirm={() => {
          if (confirmAssignment) {
            onTogglePublish(undefined, confirmAssignment.id, confirmAssignment.visableToStudents);
            setConfirmAssignment(null);
          }
        }}
        onClose={() => setConfirmAssignment(null)}
      />
    </div>
  );
}
