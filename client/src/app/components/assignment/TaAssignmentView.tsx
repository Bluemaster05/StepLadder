'use client';

import Link from 'next/link';
import { AssignmentHeader } from './AssignmentHeader';
import { StepsSectionHeader, StepsLoadingState, StepsEmptyState } from './StepsListParts';
import { StepCard, StepGradeButton } from './StepCard';
import { StepInstructions } from './StepInstructions';
import { StepSubmissionArea } from './StepSubmissionArea';
import {
  isStepLocked,
  type BaseAssignmentViewProps,
  type StepDisplayItem,
} from './types';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface TaAssignmentViewProps extends BaseAssignmentViewProps {
  onGradeStep: (step: StepDisplayItem) => void;
  /** Link to this assignment's grading runs, if there is one. */
  gradingRunsHref?: string;
  /** Link to this assignment's grade overview page. */
  gradeOverviewHref?: string;
}

export function TaAssignmentView({
  assignment,
  steps,
  loading,
  expandedStepIds,
  onToggleStep,
  submission,
  onGradeStep,
  gradingRunsHref,
  gradeOverviewHref,
}: TaAssignmentViewProps) {
  return (
    <div className={styles.assignmentContainer}>
      <AssignmentHeader
        title={assignment?.title ?? 'Assignment'}
        totalStepsCount={steps.length}
        showTotalOnly={true}
        controls={
          <div className={styles.taControls}>
            {gradingRunsHref && (
              <Link href={gradingRunsHref} className={styles.gradingRunsLink}>
                Grading runs
              </Link>
            )}
            {gradeOverviewHref && (
              <Link
                href={gradeOverviewHref}
                className={styles.gradingRunsLink}
                title="View student grade and progress overview"
              >
                Grade Overview
              </Link>
            )}
            <span
              className={`${styles.publicationBadge} ${
                assignment?.visableToStudents ? styles.publicationBadgePublished : ''
              }`}
            >
              {assignment?.visableToStudents ? (
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
              <span>{assignment?.visableToStudents ? 'Published' : 'Unpublished'}</span>
            </span>
          </div>
        }
      />

      <StepsSectionHeader />

      <div className={styles.stepsList}>
        {loading ? (
          <StepsLoadingState />
        ) : steps.length === 0 ? (
          <StepsEmptyState />
        ) : (
          steps.map((step) => (
            <StepCard
              key={step.id}
              step={step}
              isExpanded={expandedStepIds.has(step.id)}
              isLocked={isStepLocked(assignment, step)}
              allowExpandWhenLocked={true}
              isDimmed={false}
              onToggle={() => onToggleStep(step)}
              headerActions={<StepGradeButton step={step} onGrade={() => onGradeStep(step)} />}
            >
              <StepInstructions step={step} />
              <StepSubmissionArea step={step} submission={submission} />
            </StepCard>
          ))
        )}
      </div>
    </div>
  );
}
