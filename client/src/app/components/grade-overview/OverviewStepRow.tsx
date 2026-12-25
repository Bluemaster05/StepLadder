'use client';

import { StepStatusPill } from '@/app/components/assignment/StepCard';
import { formatStepNumber, type StepStatusDisplay } from '@/app/components/assignment/types';
import { OverriddenTag, type SaveGradeOverride } from '@/app/components/grade-override';
import { ExtraAttemptsTag, type SaveAttemptOverride } from '@/app/components/student-override';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { StepSubmissionsOverview } from './StepSubmissionsOverview';
import type {
  GradeOverviewRolePrefix,
  StepProgressStatus,
  StudentOverviewItem,
  StudentStepProgressItem,
} from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './ProgressOverview.module.css';

export function toStatusDisplay(status: StepProgressStatus): StepStatusDisplay {
  if (status === 'Completed') return { label: status, variant: 'done' };
  if (status === 'In progress') return { label: status, variant: 'active' };
  return { label: status, variant: 'plain' };
}

export interface OverviewStepRowProps {
  step: StudentStepProgressItem;
  student: StudentOverviewItem;
  isExpanded: boolean;
  onToggle: () => void;
  /** Left out for people who can't manage overrides */
  onOverrideGrade?: SaveGradeOverride;
  onOverrideAttempts?: SaveAttemptOverride;
  rolePrefix: GradeOverviewRolePrefix;
  courseId: number;
  assignmentId: number;
  onBrowseFiles?: BrowseSubmissionFiles;
}

export function OverviewStepRow({
  step,
  student,
  isExpanded,
  onToggle,
  onOverrideGrade,
  onOverrideAttempts,
  rolePrefix,
  courseId,
  assignmentId,
  onBrowseFiles,
}: OverviewStepRowProps) {
  return (
    <div className={`${assignmentStyles.stepCard} ${isExpanded ? assignmentStyles.stepCardExpanded : ''}`}>
      <button
        type="button"
        className={`${styles.rowButton} ${assignmentStyles.stepHeader}`}
        onClick={onToggle}
        aria-expanded={isExpanded}
      >
        <span className={assignmentStyles.stepNumber}>{formatStepNumber(step.order)}</span>
        <span className={assignmentStyles.stepHeading}>
          <span className={assignmentStyles.stepTitle}>{step.title || `Step ${step.order}`}</span>
        </span>
        <span className={assignmentStyles.stepRight}>
          <StepStatusPill status={toStatusDisplay(step.status)} />
          {step.attemptOverride && <ExtraAttemptsTag extraAttempts={step.attemptOverride.extraAttempts} />}
          {step.gradeOverride && <OverriddenTag />}
          <span className={styles.stepPoints}>
            {step.score}/{step.points}
          </span>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`${assignmentStyles.chevron} ${isExpanded ? assignmentStyles.chevronOpen : ''}`}
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
      </button>

      {isExpanded && (
        <StepSubmissionsOverview
          step={step}
          student={student}
          rolePrefix={rolePrefix}
          courseId={courseId}
          assignmentId={assignmentId}
          showNotGraded
          onOverrideGrade={onOverrideGrade}
          onOverrideAttempts={onOverrideAttempts}
          onBrowseFiles={onBrowseFiles}
        />
      )}
    </div>
  );
}
