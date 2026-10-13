'use client';

import { StepProgressRow } from '@/app/components/grade-overview';
import type {
  StudentGradesRolePrefix,
  StudentOverviewItem,
  StudentAssignmentGradeItem,
} from './types';
import styles from '@/app/components/grade-overview/GradeOverviewView.module.css';

export interface AssignmentGradeRowProps {
  assignment: StudentAssignmentGradeItem;
  student: StudentOverviewItem;
  isExpanded: boolean;
  onToggle: () => void;
  expandedStepIds: Set<string>;
  onToggleStep: (stepId: number) => void;
  rolePrefix: StudentGradesRolePrefix;
  courseId: number;
}

export function AssignmentGradeRow({
  assignment,
  student,
  isExpanded,
  onToggle,
  expandedStepIds,
  onToggleStep,
  rolePrefix,
  courseId,
}: AssignmentGradeRowProps) {
  return (
    <div className={styles.studentRowContainer}>
      {/* Assignment Main Row */}
      <button
        type="button"
        className={`${styles.studentRow} ${isExpanded ? styles.studentRowExpanded : ''}`}
        onClick={onToggle}
        aria-expanded={isExpanded}
      >
        <div className={styles.studentNameCol}>
          <span className={styles.studentName}>
            {assignment.title}
          </span>
        </div>

        <div className={styles.studentScoreCol}>
          <span className={styles.studentPoints}>
            {assignment.pointsEarned}/{assignment.totalPoints}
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
          {assignment.isLoadingSteps ? (
            <div className={styles.stepsLoading}>Loading steps...</div>
          ) : !assignment.steps || assignment.steps.length === 0 ? (
            <div className={styles.stepsEmpty}>No steps found for this assignment.</div>
          ) : (
            assignment.steps.map((step) => {
              const stepKey = `${assignment.id}_${step.id}`;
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
                  assignmentId={assignment.id}
                />
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
