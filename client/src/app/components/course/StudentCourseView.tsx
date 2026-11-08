'use client';

import React from 'react';
import Link from 'next/link';
import { AssignmentHeader } from '../assignment/AssignmentHeader';
import { StepStatusPill } from '../assignment/StepCard';
import { formatStepNumber, type StepStatusDisplay } from '../assignment/types';
import { CourseSchedule, StudentCourseProgressPanel, toLadderEntries } from './CourseRail';
import type { CourseHeaderLabels, StudentAssignmentItem } from './types';
import assignmentStyles from '../assignment/AssignmentPage.module.css';
import styles from './CoursePage.module.css';

export interface StudentCourseViewProps {
  courseId: number;
  course: CourseHeaderLabels;
  assignments: StudentAssignmentItem[];
  loading?: boolean;
  today: Date | null;
  emptyMessage?: string;
}

function statusFor(assignment: StudentAssignmentItem): StepStatusDisplay {
  if (assignment.progressPercent === 100) return { label: 'Complete', variant: 'done' };
  if (assignment.progressPercent > 0) return { label: assignment.statusLabel, variant: 'active' };
  return { label: assignment.statusLabel, variant: 'plain' };
}

export function StudentCourseView({
  courseId,
  course,
  assignments,
  loading = false,
  today,
  emptyMessage = 'No assignments yet',
}: StudentCourseViewProps) {
  const href = (assignmentId: number) => `/student/courses/${courseId}/assignments/${assignmentId}`;
  const remaining = assignments.filter((assignment) => assignment.progressPercent < 100);

  const ladder = toLadderEntries(
    remaining,
    today,
    (_assignment, due, isToday) =>
      `${course.title} · ${isToday ? 'Today' : due.toLocaleDateString('en-US', { weekday: 'long' })}`,
    (assignment) => href(assignment.id)
  );

  return (
    <div className={assignmentStyles.page}>
      <div className={assignmentStyles.mainColumn}>
        <AssignmentHeader
          courseLabel={course.sequence}
          courseTitle={course.term}
          title={course.title}
          meta={`${assignments.length} ${assignments.length === 1 ? 'assignment' : 'assignments'}`}
        />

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
                <div className={`${assignmentStyles.stepRight} ${styles.studentProgress}`}>
                  <div
                    className={`${assignmentStyles.progressBar} ${styles.studentBar}`}
                    role="progressbar"
                    aria-valuenow={assignment.progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span
                      className={assignmentStyles.progressDone}
                      style={{ width: `${assignment.progressPercent}%` }}
                    />
                  </div>
                  <StepStatusPill status={statusFor(assignment)} />
                </div>
              </Link>
            ))
          )}
        </div>
      </div>

      <aside className={assignmentStyles.rail}>
        <StudentCourseProgressPanel assignments={assignments} />
        <CourseSchedule today={today} loading={loading} assignments={remaining} ladder={ladder} />
      </aside>
    </div>
  );
}
