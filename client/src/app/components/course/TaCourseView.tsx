'use client';

import React from 'react';
import Link from 'next/link';
import { AssignmentHeader } from '../assignment/AssignmentHeader';
import { formatStepNumber } from '../assignment/types';
import { CourseSchedule, StaffCoursePanels, StatIcon, toLadderEntries } from './CourseRail';
import type { CourseHeaderLabels, TaAssignmentItem, TaCourseStats } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import panelStyles from '../dashboard/DashboardPanels.module.css';
import styles from './CoursePage.module.css';

export interface TaCourseViewProps {
  courseId: number;
  course: CourseHeaderLabels;
  stats?: TaCourseStats;
  needsGradingCount?: number;
  assignments: TaAssignmentItem[];
  loading?: boolean;
  today: Date | null;
  emptyMessage?: string;
}

export function TaCourseView({
  courseId,
  course,
  stats,
  needsGradingCount = 0,
  assignments,
  loading = false,
  today,
  emptyMessage = 'No assignments yet',
}: TaCourseViewProps) {
  const displayNeedsGrading = stats?.needsGradingCount ?? needsGradingCount;
  const enrolledStudentsCount = stats?.enrolledStudentsCount ?? 0;
  const taCount = stats?.taCount ?? 0;
  const href = (assignmentId: number) => `/ta/courses/${courseId}/assignments/${assignmentId}`;

  const ladder = toLadderEntries(
    assignments,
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
          meta={`${enrolledStudentsCount} students · ${assignments.length} assignments`}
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
            <p className={panelStyles.statValue}>{enrolledStudentsCount}</p>
            <Link href={`/ta/courses/${courseId}/students`} className={panelStyles.statLink}>
              View course roster
            </Link>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>TAs assigned</span>
            </div>
            <p className={panelStyles.statValue}>{taCount}</p>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Requires grading</span>
            </div>
            <p className={`${panelStyles.statValue} ${panelStyles.statValueAccent}`}>{displayNeedsGrading}</p>
            <Link href={`/courses/${courseId}/grader`} className={panelStyles.statLink}>
              Open grader
            </Link>
          </div>
          <div className={panelStyles.statCard}>
            <div className={panelStyles.statTop}>
              <span>Assignments</span>
            </div>
            <p className={panelStyles.statValue}>{assignments.length}</p>
          </div>
        </section>

        <div className={assignmentStyles.sectionHead}>
          <h2 className={assignmentStyles.sectionTitle}>Assignments</h2>
        </div>

        <div className={`${assignmentStyles.stepsList} ${styles.list}`}>
          {!loading && assignments.length === 0 ? (
            <div className={assignmentStyles.notice}>{emptyMessage}</div>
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
                  <span className={styles.rowLink}>View submissions →</span>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>

      <aside className={assignmentStyles.rail}>
        <CourseSchedule today={today} loading={loading} assignments={assignments} ladder={ladder} />
        <StaffCoursePanels
          enrolledCount={enrolledStudentsCount}
          taCount={taCount}
          needsGradingCount={displayNeedsGrading}
          rosterHref={`/ta/courses/${courseId}/students`}
          rosterLabel="View course roster & grades"
          graderHref={`/courses/${courseId}/grader`}
        />
      </aside>
    </div>
  );
}
