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
  onGradeStep?: (step: StepDisplayItem) => void;
  /** Link to this assignment's unified grader page. */
  graderHref?: string;
  /** Link to this assignment's grading runs, if there is one. */
  gradingRunsHref?: string;
  /** Link to this assignment's progress overview page. */
  gradeOverviewHref?: string;
  progressOverviewHref?: string;
}

export function TaAssignmentView({
  assignment,
  steps,
  loading,
  expandedStepIds,
  onToggleStep,
  submission,
  onGradeStep: _onGradeStep,
  graderHref,
  gradingRunsHref,
  gradeOverviewHref,
  progressOverviewHref,
}: TaAssignmentViewProps) {
  const effectiveProgressOverviewHref = progressOverviewHref || gradeOverviewHref;

  return (
    <div className={styles.assignmentContainer}>
      <AssignmentHeader
        title={assignment?.title ?? 'Assignment'}
        controls={
          <div className={styles.taControls}>
            {graderHref && (
              <Link
                href={graderHref}
                className={styles.gradingRunsLink}
                title="Grade assignment submissions"
              >
                Grader
              </Link>
            )}
            {gradingRunsHref && (
              <Link href={gradingRunsHref} className={styles.gradingRunsLink}>
                Grading runs
              </Link>
            )}
            {effectiveProgressOverviewHref && (
              <Link
                href={effectiveProgressOverviewHref}
                className={styles.gradingRunsLink}
                title="View student progress overview"
              >
                Progress Overview
              </Link>
            )}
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
