'use client';

import { StudentGradeRow } from './StudentGradeRow';
import type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
} from './types';
import styles from './GradeOverviewView.module.css';

export interface GradeOverviewViewProps {
  rolePrefix: GradeOverviewRolePrefix;
  courseId: number;
  assignmentId: number;
  assignmentTitle: string;
  courseTitle: string;
  totalPossiblePoints: number;
  students: StudentOverviewItem[];
  loading: boolean;
  expandedStudentIds: Set<number>;
  expandedStepIds: Set<string>;
  onToggleStudent: (studentId: number) => void;
  onToggleStep: (studentId: number, stepId: number) => void;
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
}

export type ProgressOverviewViewProps = GradeOverviewViewProps;

export function GradeOverviewView({
  rolePrefix,
  courseId,
  assignmentId,
  assignmentTitle,
  courseTitle: _courseTitle,
  totalPossiblePoints: _totalPossiblePoints,
  students,
  loading,
  expandedStudentIds,
  expandedStepIds,
  onToggleStudent,
  onToggleStep,
}: GradeOverviewViewProps) {
  return (
    <div className={styles.container}>
      {/* Title: Progress Overview with assignment title below in smaller, greyer font */}
      <div className={styles.titleWrapper}>
        <h1 className={styles.title}>Progress Overview</h1>
        {assignmentTitle && (
          <p className={styles.subtitle}>{assignmentTitle}</p>
        )}
      </div>

      {/* Students List */}
      {loading ? (
        <div className={styles.loadingState}>Loading student progress overview...</div>
      ) : students.length === 0 ? (
        <div className={styles.emptyState}>No students enrolled in this course.</div>
      ) : (
        <div className={styles.overviewList}>
          {students.map((student) => (
            <StudentGradeRow
              key={student.id}
              student={student}
              isExpanded={expandedStudentIds.has(student.id)}
              onToggle={() => onToggleStudent(student.id)}
              expandedStepIds={expandedStepIds}
              onToggleStep={(stepId) => onToggleStep(student.id, stepId)}
              rolePrefix={rolePrefix}
              courseId={courseId}
              assignmentId={assignmentId}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export const ProgressOverviewView = GradeOverviewView;
