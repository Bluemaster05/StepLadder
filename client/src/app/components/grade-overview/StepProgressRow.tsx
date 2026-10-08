'use client';

import { StepStatusBadge } from './StepStatusBadge';
import { StepSubmissionsOverview } from './StepSubmissionsOverview';
import type {
  GradeOverviewRolePrefix,
  StudentOverviewItem,
  StudentStepProgressItem,
} from './types';
import styles from './GradeOverviewView.module.css';

export interface StepProgressRowProps {
  step: StudentStepProgressItem;
  student: StudentOverviewItem;
  isExpanded: boolean;
  onToggle: () => void;
  rolePrefix: GradeOverviewRolePrefix;
  courseId: number;
  assignmentId: number;
}

export function StepProgressRow({
  step,
  student,
  isExpanded,
  onToggle,
  rolePrefix,
  courseId,
  assignmentId,
}: StepProgressRowProps) {
  const stepLabel = step.title || `Step ${step.order}`;

  return (
    <div className={styles.stepRowContainer}>
      <button
        type="button"
        className={`${styles.stepRow} ${isExpanded ? styles.stepRowExpanded : ''}`}
        onClick={onToggle}
        aria-expanded={isExpanded}
      >
        <div className={styles.stepNameCol}>
          <span className={styles.stepName}>{stepLabel}</span>
        </div>

        <div className={styles.stepRightCol}>
          <StepStatusBadge status={step.status} />

          <span className={styles.stepScore}>
            {step.score}/{step.points}
          </span>

          <svg
            className={`${styles.stepChevron} ${
              isExpanded ? styles.stepChevronExpanded : ''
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

      {isExpanded && (
        <StepSubmissionsOverview
          step={step}
          student={student}
          rolePrefix={rolePrefix}
          courseId={courseId}
          assignmentId={assignmentId}
        />
      )}
    </div>
  );
}
