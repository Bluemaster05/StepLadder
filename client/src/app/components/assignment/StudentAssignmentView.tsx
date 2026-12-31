'use client';

import { Skeleton, useRevealClass } from '@/app/components/skeleton';
import type { GradeOverride } from '@/app/components/grade-override';
import type { DueDateOverride } from '@/app/components/student-override';
import { AssignmentHeader } from './AssignmentHeader';
import { AssignmentResources } from './AssignmentResources';
import { AssignmentInstructions } from './AssignmentInstructions';
import { StudentDetailsPanel, StudentProgressPanel } from './AssignmentRail';
import { StepsSectionHeader, StepsLoadingState, StepsEmptyState } from './StepsListParts';
import { openDateText } from '@/app/components/dashboard/types';
import { StepCard, StepStatusPill } from './StepCard';
import { StepInstructions } from './StepInstructions';
import { StepSubmissionArea } from './StepSubmissionArea';
import {
  assignmentCourseLabels,
  calculateTotalPoints,
  getStudentStepStatus,
  isAssignmentClosed,
  isStepLocked,
  nextStepToDo,
  opensAt,
  stepTypeLabel,
  unlockRule,
  type BaseAssignmentViewProps,
  type StepDisplayItem,
} from './types';
import styles from './AssignmentPage.module.css';
import { LoadError } from '@/app/components/load-error';

export interface StudentAssignmentViewProps extends BaseAssignmentViewProps {
  /** Set when the teacher replaced the assignment's grade. */
  gradeOverride: GradeOverride | null;
  /** Set when the teacher gave this student a custom due date. */
  dueDateOverride?: DueDateOverride | null;
  onCompleteStep?: (step: StepDisplayItem) => void;
  completingStepId?: number | null;
}

function stepMeta(step: StepDisplayItem): string {
  const points = step.points ?? 0;
  const score = step.grade !== null && step.grade !== undefined ? `${step.grade}/${points}` : points;
  return `${stepTypeLabel(step)} · ${score} ${points === 1 ? 'point' : 'points'}`;
}

export function StudentAssignmentView({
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
  gradeOverride,
  dueDateOverride = null,
  onCompleteStep,
  completingStepId,
}: StudentAssignmentViewProps) {
  // The files above the steps load by themselves; waiting for both means the steps don't move
  const isFirstLoad = (loading && steps.length === 0) || attachments.loading;
  const reveal = useRevealClass(isFirstLoad);
  const isClosed = isAssignmentClosed(assignment);
  const openDate = opensAt(assignment);
  const { earned, total } = calculateTotalPoints(steps);
  const { label, title } = assignmentCourseLabels(assignment);
  const archived = Boolean(assignment?.course?.archivedAt);
  // An attempt on hold isn't counted in attemptsMade yet
  const submittedCount = steps.filter(
    (step) => step.isComplete || step.attemptsMade > 0 || (step.attempts?.length ?? 0) > 0
  ).length;
  const handleSelectNextStep = (step: StepDisplayItem) => {
    if (!expandedStepIds.has(step.id)) onToggleStep(step);
  };

  return (
    <div className={styles.page}>
      <div className={styles.mainColumn}>
        <AssignmentHeader
          courseLabel={label}
          courseTitle={title}
          isLoading={isFirstLoad}
          hasMeta={false}
          title={assignment?.title ?? (isFirstLoad ? '' : 'Assignment')}
          actions={archived ? <span className={styles.heroBadge}>Archived</span> : undefined}
        />

        {archived && (
          <p className={styles.archivedNotice} role="status">
            This course is archived and read-only. Submissions are closed.
          </p>
        )}

        {!isFirstLoad && (
          <AssignmentInstructions
            format={assignment?.instructionsFormat}
            content={assignment?.instructions}
          />
        )}

        {!isFirstLoad && attachments.items.length > 0 && <AssignmentResources attachments={attachments} />}

        <StepsSectionHeader
          rightContent={
            !openDate && (
              <span className={styles.sectionCount}>
                {isFirstLoad ? <Skeleton width="16ch" /> : `${submittedCount} of ${steps.length} submitted`}
              </span>
            )
          }
        />


        <div className={`${styles.stepsList} ${reveal}`}>
          {isFirstLoad ? (
            <StepsLoadingState />
          ) : loadError ? (
            <LoadError message={loadError} onRetry={onRetry} />
          ) : openDate ? (
            <div className={styles.notice}>
              Steps open {openDateText(openDate)}
            </div>
          ) : steps.length === 0 ? (
            <StepsEmptyState />
          ) : (
            steps.map((step, idx) => {
              const locked = isStepLocked(assignment, step, false, steps);
              return (
                <StepCard
                  key={step.id}
                  step={step}
                  isExpanded={expandedStepIds.has(step.id)}
                  isLocked={locked}
                  isDimmed={true}
                  allowExpandWhenLocked={false}
                  onToggle={() => onToggleStep(step)}
                  meta={stepMeta(step)}
                  lockReason={locked && idx > 0 && !isClosed ? unlockRule(steps[idx - 1]) : undefined}
                  isDone={step.isComplete}
                  status={<StepStatusPill status={getStudentStepStatus(step, locked, submission, isClosed)} />}
                >
                  <StepInstructions step={step} />
                  {stepAttachments(step.id).items.length > 0 && (
                    <AssignmentResources
                      attachments={stepAttachments(step.id)}
                      title="Files and links"
                      headingId={`step-${step.id}-resources`}
                      compact
                    />
                  )}
                  <StepSubmissionArea
                    onBrowseFiles={onBrowseFiles}
                    step={step}
                    submission={submission}
                    isClosed={isClosed}
                    readOnly={archived}
                    onCompleteStep={archived ? undefined : onCompleteStep}
                    isCompleting={completingStepId === step.id}
                    hasNextStep={idx < steps.length - 1}
                    isNextStepOpen={
                      idx < steps.length - 1 && !isStepLocked(assignment, steps[idx + 1], false, steps)
                    }
                  />
                </StepCard>
              );
            })
          )}
        </div>
      </div>

      <aside className={styles.rail}>
        {!openDate && (
          <StudentProgressPanel
            loading={isFirstLoad}
            steps={steps}
            next={isClosed ? null : nextStepToDo(assignment, steps)}
            onSelectStep={handleSelectNextStep}
          />
        )}
        <StudentDetailsPanel
          loading={isFirstLoad}
          assignment={assignment}
          today={today}
          pointsEarned={earned}
          gradeOverride={gradeOverride}
          dueDateOverride={dueDateOverride}
          totalPoints={total}
          courseText={[label, title].filter(Boolean).join(' · ')}
        />
      </aside>
    </div>
  );
}
