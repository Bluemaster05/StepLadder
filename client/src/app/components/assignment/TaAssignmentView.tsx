'use client';

import { AssignmentHeader } from './AssignmentHeader';
import { StepsSectionHeader, StepsLoadingState, StepsEmptyState } from './StepsListParts';
import { StepCard, StepGradeButton } from './StepCard';
import { StepInstructions } from './StepInstructions';
import { StepSubmissionArea } from './StepSubmissionArea';
import {
  countCompletedSteps,
  isStepLocked,
  type BaseAssignmentViewProps,
  type StepDisplayItem,
} from './types';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface TaAssignmentViewProps extends BaseAssignmentViewProps {
  onGradeStep: (step: StepDisplayItem) => void;
}

export function TaAssignmentView({
  assignment,
  steps,
  loading,
  expandedStepIds,
  onToggleStep,
  submission,
  onGradeStep,
}: TaAssignmentViewProps) {
  return (
    <div className={styles.assignmentContainer}>
      <AssignmentHeader
        title={assignment?.title ?? 'Assignment'}
        completedStepsCount={countCompletedSteps(steps)}
        totalStepsCount={steps.length}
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
