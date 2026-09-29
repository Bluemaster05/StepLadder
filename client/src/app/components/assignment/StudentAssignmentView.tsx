'use client';

import { AssignmentHeader } from './AssignmentHeader';
import { StepsSectionHeader, StepsLoadingState, StepsEmptyState } from './StepsListParts';
import { StepCard } from './StepCard';
import { StepInstructions } from './StepInstructions';
import { StepSubmissionArea } from './StepSubmissionArea';
import { countCompletedSteps, isStepLocked, type BaseAssignmentViewProps, type StepDisplayItem } from './types';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';

export interface StudentAssignmentViewProps extends BaseAssignmentViewProps {
  onCompleteStep?: (step: StepDisplayItem) => void;
  completingStepId?: number | null;
}

export function StudentAssignmentView({
  assignment,
  steps,
  loading,
  expandedStepIds,
  onToggleStep,
  submission,
  onCompleteStep,
  completingStepId,
}: StudentAssignmentViewProps) {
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
          steps.map((step, idx) => (
            <StepCard
              key={step.id}
              step={step}
              isExpanded={expandedStepIds.has(step.id)}
              isLocked={isStepLocked(assignment, step, false, steps)}
              isDimmed={true}
              allowExpandWhenLocked={false}
              onToggle={() => onToggleStep(step)}
            >
              <StepInstructions step={step} />
              <StepSubmissionArea
                step={step}
                submission={submission}
                onCompleteStep={onCompleteStep}
                isCompleting={completingStepId === step.id}
                hasNextStep={idx < steps.length - 1}
              />
            </StepCard>
          ))
        )}
      </div>
    </div>
  );
}
