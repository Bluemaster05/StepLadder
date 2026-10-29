'use client';

import Link from 'next/link';
import { styled } from '@mui/material/styles';
import Badge, { badgeClasses } from '@mui/material/Badge';
import EditNoteIcon from '@mui/icons-material/EditNote';
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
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

const CartBadge = styled(Badge)`
  & .${badgeClasses.badge} {
    top: -12px;
    right: -6px;
  }
`;

export interface TaAssignmentViewProps extends BaseAssignmentViewProps {
  onGradeStep?: (step: StepDisplayItem) => void;
  /** Link to this assignment's unified grader page. */
  graderHref?: string;

  /** Number of step submissions that require grading. */
  needsGradingCount?: number;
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
  needsGradingCount = 0,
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
                className={styles.actionIconButton}
                title={
                  needsGradingCount > 0
                    ? `Grader (${needsGradingCount} require grading)`
                    : 'Grader'
                }
                aria-label={
                  needsGradingCount > 0
                    ? `Grader, ${needsGradingCount} require grading`
                    : 'Grader'
                }
              >
                <EditNoteIcon sx={{ fontSize: 20 }} />
                <CartBadge
                  badgeContent={needsGradingCount}
                  color="primary"
                  overlap="circular"
                />
              </Link>
            )}
            {gradingRunsHref && (
              <Link
                href={gradingRunsHref}
                className={styles.actionIconButton}
                title="Grading runs"
                aria-label="Grading runs"
              >
                <DirectionsRunIcon sx={{ fontSize: 20 }} />
              </Link>
            )}
            {effectiveProgressOverviewHref && (
              <Link
                href={effectiveProgressOverviewHref}
                className={styles.actionIconButton}
                title="Progress overview"
                aria-label="Progress overview"
              >
                <LeaderboardIcon sx={{ fontSize: 20 }} />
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
