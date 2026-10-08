'use client';

import { StepProgressRow } from './StepProgressRow';
import type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
} from './types';
import styles from './GradeOverviewView.module.css';

export interface StudentGradeRowProps {
  student: StudentOverviewItem;
  isExpanded: boolean;
  onToggle: () => void;
  expandedStepIds: Set<string>;
  onToggleStep: (stepId: number) => void;
  rolePrefix: GradeOverviewRolePrefix;
  courseId: number;
  assignmentId: number;
}

export function StudentGradeRow({
  student,
  isExpanded,
  onToggle,
  expandedStepIds,
  onToggleStep,
  rolePrefix,
  courseId,
  assignmentId,
}: StudentGradeRowProps) {
  return (
    <div className={styles.studentRowContainer}>
      {/* Student Main Row */}
      <button
        type="button"
        className={`${styles.studentRow} ${isExpanded ? styles.studentRowExpanded : ''}`}
        onClick={onToggle}
        aria-expanded={isExpanded}
      >
        <div className={styles.studentNameCol}>
          <span className={styles.studentName} title={student.email}>
            {student.name}
          </span>
        </div>

        <div className={styles.studentScoreCol}>
          <span className={styles.studentPoints}>
            {student.pointsEarned}/{student.totalPoints}
          </span>

          <svg
            className={`${styles.studentChevron} ${
              isExpanded ? styles.studentChevronExpanded : ''
            }`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </div>
      </button>

      {/* Expanded Steps List */}
      {isExpanded && (
        <div className={styles.stepsContainer}>
          {student.isLoadingSteps ? (
            <div className={styles.stepsLoading}>Loading steps...</div>
          ) : !student.steps || student.steps.length === 0 ? (
            <div className={styles.stepsEmpty}>No steps found for this assignment.</div>
          ) : (
            student.steps.map((step) => {
              const stepKey = `${student.id}_${step.id}`;
              const isStepExpanded = expandedStepIds.has(stepKey);

              return (
                <StepProgressRow
                  key={step.id}
                  step={step}
                  student={student}
                  isExpanded={isStepExpanded}
                  onToggle={() => onToggleStep(step.id)}
                  rolePrefix={rolePrefix}
                  courseId={courseId}
                  assignmentId={assignmentId}
                />
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
