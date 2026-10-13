'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { AssignmentGradeRow } from './AssignmentGradeRow';
import type {
  StudentGradesViewProps,
  StudentOverviewItem,
} from './types';
import overviewStyles from '@/app/components/grade-overview/GradeOverviewView.module.css';
import localStyles from './StudentGradesView.module.css';

export function StudentGradesView({
  rolePrefix,
  courseId,
  studentId,
  studentName,
  studentEmail,
  assignments,
  loading,
  expandedAssignmentIds,
  expandedStepIds,
  onToggleAssignment,
  onToggleStep,
}: StudentGradesViewProps) {
  const studentItem: StudentOverviewItem = useMemo(
    () => ({
      id: studentId,
      name: studentName,
      email: studentEmail,
      completedSteps: 0,
      totalSteps: 0,
      progressPercent: 0,
      isComplete: false,
      pointsEarned: 0,
      totalPoints: 0,
    }),
    [studentId, studentName, studentEmail]
  );

  return (
    <div className={overviewStyles.container}>
      {/* Back Link to Students List */}
      <Link
        href={`/${rolePrefix}/courses/${courseId}/students`}
        className={localStyles.backLink}
        aria-label="Back to students list"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
        <span>Back to students</span>
      </Link>

      {/* Header: Grade Overview with student name under it */}
      <div className={overviewStyles.titleWrapper}>
        <h1 className={overviewStyles.title}>Grade Overview</h1>
        {studentName && (
          <p className={overviewStyles.subtitle}>{studentName}</p>
        )}
      </div>

      {/* Assignments List */}
      {loading ? (
        <div className={overviewStyles.loadingState}>Loading assignments...</div>
      ) : assignments.length === 0 ? (
        <div className={overviewStyles.emptyState}>No assignments found in this course.</div>
      ) : (
        <div className={overviewStyles.overviewList}>
          {assignments.map((assignment) => (
            <AssignmentGradeRow
              key={assignment.id}
              assignment={assignment}
              student={studentItem}
              isExpanded={expandedAssignmentIds.has(assignment.id)}
              onToggle={() => onToggleAssignment(assignment.id)}
              expandedStepIds={expandedStepIds}
              onToggleStep={(stepId) => onToggleStep(assignment.id, stepId)}
              rolePrefix={rolePrefix}
              courseId={courseId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
