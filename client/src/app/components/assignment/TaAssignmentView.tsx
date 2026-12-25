'use client';

import { AssignmentHeader } from './AssignmentHeader';
import { AssignmentResources } from './AssignmentResources';
import { AssignmentInstructions } from './AssignmentInstructions';
import {
  StaffDetailsPanel,
  StaffGradingPanel,
  StaffProgressPanel,
  StaffSimilarityPanel,
} from './AssignmentRail';
import { StepsSectionHeader, StepsLoadingState, StepsEmptyState } from './StepsListParts';
import { StepCard, StepStatusPill } from './StepCard';
import { StaffStepBody } from './StaffStepBody';
import {
  assignmentCourseLabels,
  calculateTotalPoints,
  isAssignmentClosed,
  isStepLocked,
  opensAt,
  staffAssignmentMeta,
  staffStepMeta,
  type AssignmentOverview,
  type BaseAssignmentViewProps,
} from './types';
import styles from './AssignmentPage.module.css';
import { LoadError } from '@/app/components/load-error';

export interface TaAssignmentViewProps extends BaseAssignmentViewProps {
  overview: AssignmentOverview;
  /** Link to this assignment's unified grader page. */
  graderHref?: string;
  /** Number of step submissions that require grading. */
  needsGradingCount?: number;
  /** Link to this assignment's grading runs, if there is one. */
  gradingRunsHref?: string;
  /** Link to this assignment's progress overview page. */
  progressOverviewHref?: string;
  /** Link to this assignment's similarity page. */
  similarityHref?: string;
  /** Similarity flags waiting for review; null until it's known. */
  similarityOpenCount?: number | null;
}

export function TaAssignmentView({
  assignment,
  steps,
  loading,
  loadError,
  onRetry,
  expandedStepIds,
  onToggleStep,
  submission,
  today,
  attachments,
  stepAttachments,
  onBrowseFiles,
  overview,
  graderHref,
  needsGradingCount = 0,
  gradingRunsHref,
  progressOverviewHref,
  similarityHref,
  similarityOpenCount = null,
}: TaAssignmentViewProps) {
  const { total } = calculateTotalPoints(steps);
  const { label, title } = assignmentCourseLabels(assignment);
  const archived = Boolean(assignment?.course?.archivedAt);
  const isScheduled = Boolean(assignment?.visableToStudents && opensAt(assignment));

  return (
    <div className={styles.page}>
      <div className={styles.mainColumn}>
        <AssignmentHeader
          courseLabel={label}
          courseTitle={title}
          title={assignment?.title ?? 'Assignment'}
          meta={staffAssignmentMeta(steps.length, total, overview.studentCount)}
          actions={
            (archived || isAssignmentClosed(assignment) || isScheduled) && (
              <>
                {archived && <span className={styles.heroBadge}>Archived</span>}
                {isScheduled && <span className={styles.heroBadge}>Scheduled</span>}
                {isAssignmentClosed(assignment) && <span className={styles.heroBadge}>Closed</span>}
              </>
            )
          }
        />

        {archived && (
          <p className={styles.archivedNotice} role="status">
            This course is archived and read-only.
          </p>
        )}

        <AssignmentInstructions
          format={assignment?.instructionsFormat}
          content={assignment?.instructions}
        />

        {(attachments.loading || attachments.items.length > 0 || attachments.error) && (
          <AssignmentResources attachments={attachments} />
        )}

        <StepsSectionHeader />

        <div className={styles.stepsList}>
          {loading ? (
            <StepsLoadingState />
          ) : loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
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
                meta={staffStepMeta(step, overview)}
                isDraft={Boolean(step.isDraft)}
                status={
                  step.isDraft ? <StepStatusPill status={{ label: 'Draft', variant: 'plain' }} /> : undefined
                }
              >
                <StaffStepBody
                  step={step}
                  submission={submission}
                  attachments={stepAttachments(step.id)}
                  readOnly={archived}
                  onBrowseFiles={onBrowseFiles}
                />
              </StepCard>
            ))
          )}
        </div>
      </div>

      <aside className={styles.rail}>
        <StaffProgressPanel overview={overview} href={progressOverviewHref} />
        <StaffGradingPanel
          runs={overview.runs}
          steps={steps}
          graderHref={graderHref}
          gradingRunsHref={gradingRunsHref}
          needsGradingCount={needsGradingCount}
        />
        {similarityHref && <StaffSimilarityPanel href={similarityHref} openCount={similarityOpenCount} />}
        <StaffDetailsPanel
          assignment={assignment}
          today={today}
          totalPoints={total}
          stepCount={steps.length}
        />
      </aside>
    </div>
  );
}
