'use client';

import { useState } from 'react';
import type { GraderQueueItemDto, GraderQueueStudentStepDto } from '@/lib/api/grader-queue.api';
import { StepCard, StepStatusPill } from '@/app/components/assignment/StepCard';
import { FeedbackCommentsDisplay } from '@/app/components/grade-overview/StepSubmissionsOverview';
import { OverriddenTag } from '@/app/components/grade-override';
import { SubmissionContentDisplay } from '@/app/components/grading/SubmissionContentDisplay';
import { GradingNotes } from '@/app/components/grading-notes';
import {
  GRADING_STATUS_LABELS,
  GradingTimelineDetails,
  isAutogradeActive,
} from '@/app/components/grading-status';
import { useNow } from '@/app/components/grading-status/useNow';
import { LoadError } from '@/app/components/load-error';
import { SearchableSelect } from '@/app/components/searchable-select';
import { ExtraAttemptsTag } from '@/app/components/student-override';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { GradeForm } from './GradeForm';
import { StepWorkSkeleton } from './GraderSkeletons';
import { StepActionsMenu } from './StepActionsMenu';
import {
  formatShortDate,
  formatSubmittedDate,
  formatWaiting,
  graderItemStatus,
  isScoredAutomatically,
  plural,
} from './graderDisplay';
import type { GraderWorkspaceProps } from './GraderWorkspace';
import {
  feedbackOf,
  getGraderDisplayName,
  isSubmissionGraded,
  latestFromSubmission,
  timelineFromLatest,
  type GraderDetail,
  type GraderStudentPage,
} from './types';
import styles from './GraderWorkspace.module.css';

interface SharedProps {
  student: GraderStudentPage;
  readOnly: boolean;
  similarity?: GraderWorkspaceProps['similarity'];
  onBrowseFiles?: BrowseSubmissionFiles;
}

export interface GraderStepCardProps extends SharedProps {
  step: GraderQueueStudentStepDto;
  /** Only the teacher can change a step's grade or attempts, and not in an archived course */
  canOverride: boolean;
}

/** A step of the student's assignment: closed it says where the work stands, open it can be graded. */
export function GraderStepCard({ step, canOverride, student, ...shared }: GraderStepCardProps) {
  const { stepId, stepOrder, stepTitle, stepPoints, item } = step;
  const now = useNow(false);
  const card = { id: stepId, order: stepOrder, title: stepTitle ?? undefined };
  const points = plural(stepPoints, 'point');

  if (!item) {
    return (
      <StepCard
        step={card}
        isExpanded={false}
        isLocked={false}
        isHeaderOnly
        onToggle={() => undefined}
        meta={points}
        status={<span className={styles.muted}>Not submitted</span>}
      />
    );
  }

  const status = graderItemStatus(item, student.actions.gradingTimelines[item.latest.id]);
  const detail = student.details[item.solutionId];
  return (
    <StepCard
      step={card}
      isExpanded={student.expandedStepIds.has(stepId)}
      isLocked={false}
      isDone={isSubmissionGraded(item.latest)}
      onToggle={() => student.onToggleStep(stepId)}
      meta={[points, plural(item.attemptCount, 'attempt'), `Submitted ${formatShortDate(item.latest.createdAt)}`].join(
        ' · '
      )}
      status={
        <>
          {item.extraAttempts !== null && item.extraAttempts > 0 && (
            <ExtraAttemptsTag extraAttempts={item.extraAttempts} />
          )}
          {item.gradeOverride !== null && <OverriddenTag />}
          {status.variant === 'plain' ? (
            <span className={styles.waiting}>Waiting {formatWaiting(item.latest.createdAt, now)}</span>
          ) : (
            <StepStatusPill status={status} />
          )}
        </>
      }
      headerActions={
        canOverride && (
          <StepActionsMenu
            stepName={stepTitle ?? `Step ${stepOrder}`}
            item={item}
            detail={detail}
            error={student.detailErrors[item.solutionId]}
            onOpen={() => student.onLoadDetail(item.solutionId)}
            onOverrideGrade={(grade) => student.actions.onOverrideGrade(item, grade)}
            onOverrideAttempts={(extra) => student.actions.onOverrideAttempts(item, extra)}
          />
        )
      }
    >
      {detail ? (
        <StepWork item={item} detail={detail} student={student} {...shared} />
      ) : student.detailErrors[item.solutionId] ? (
        <LoadError
          bare
          message={student.detailErrors[item.solutionId]}
          onRetry={() => student.onLoadDetail(item.solutionId)}
        />
      ) : (
        <StepWorkSkeleton />
      )}
    </StepCard>
  );
}

/** What was handed in, one attempt at a time, and the form to grade the latest. */
function StepWork({
  item,
  detail: { step, attempts },
  student,
  readOnly,
  similarity,
  onBrowseFiles,
}: SharedProps & { item: GraderQueueItemDto; detail: GraderDetail }) {
  const [viewedId, setViewedId] = useState<number | null>(null);
  const { actions } = student;
  const latest = attempts[0];
  const viewedIndex = Math.max(
    attempts.findIndex((attempt) => attempt.id === viewedId),
    0
  );
  const viewed = attempts[viewedIndex];
  const isLatest = viewedIndex === 0;
  // Newest first, so an attempt's number counts from the end
  const numberOf = (index: number) => attempts.length - index;

  const timeline = actions.gradingTimelines[latest.id] ?? timelineFromLatest(latestFromSubmission(latest));
  const showTimeline = isLatest && (timeline.queuedAt !== null || timeline.status === 'ERROR');
  // What a person graded can be changed by hand, on an autograded step too
  const isAutomatic = isScoredAutomatically(item) && !latest.gradedBy;
  const feedback = feedbackOf(viewed).trim();
  const showFeedback = feedback !== '' && (!isLatest || (isAutomatic && isSubmissionGraded(latest)));
  const allowed = step.max_attempts == null ? null : step.max_attempts + (item.extraAttempts ?? 0);

  return (
    <div className={styles.work}>
      <div className={styles.attemptRow}>
        {attempts.length > 1 ? (
          <div className={styles.attemptSelect}>
            <SearchableSelect
              inputClassName={styles.control}
              ariaLabel="Attempt"
              placeholder="Search attempts"
              emptyText="No attempts match"
              value={String(viewed.id)}
              options={attempts.map((attempt, index) => {
                const result = isSubmissionGraded(attempt)
                  ? `${attempt.grade}/${item.stepPoints}`
                  : attempt.status === 'ERROR'
                    ? GRADING_STATUS_LABELS.ERROR
                    : 'Not graded';
                return {
                  value: String(attempt.id),
                  label: `Attempt ${numberOf(index)}${index === 0 ? ' (latest)' : ''} · ${result}`,
                };
              })}
              onChange={(id) => setViewedId(Number(id))}
            />
          </div>
        ) : (
          <span className={styles.attemptName}>Attempt 1</span>
        )}
        <span className={styles.muted}>
          {formatSubmittedDate(viewed.createdAt)}
          {allowed !== null && ` · ${attempts.length} of ${allowed} attempts used`}
        </span>
      </div>

      {similarity?.(item, readOnly)}

      <GradingNotes format={step.gradingNotesFormat} content={step.gradingNotes} collapsed />

      {showTimeline && (
        <GradingTimelineDetails
          timeline={timeline}
          clockOffsetMs={actions.gradingClockOffsetMs}
          audience="staff"
          onRegrade={!readOnly && timeline.status === 'ERROR' ? () => actions.onRegrade(latest.id) : undefined}
          isRegrading={actions.regradingSubIds.has(latest.id)}
          regradeError={actions.regradeErrors[latest.id] ?? null}
        />
      )}

      <SubmissionContentDisplay content={viewed.content} submissionId={viewed.id} onBrowseFiles={onBrowseFiles} />

      {showFeedback && (
        <section>
          <h3 className={styles.workHeading}>{isAutomatic ? 'Autograder output' : 'Feedback'}</h3>
          <div className={styles.feedbackBox}>
            <FeedbackCommentsDisplay content={feedback} />
          </div>
          {!isAutomatic && (
            <p className={styles.hint}>
              Graded by <strong>{getGraderDisplayName(viewed)}</strong>
            </p>
          )}
        </section>
      )}

      {isLatest ? (
        <GradeForm
          item={item}
          latest={latest}
          points={step.points ?? 0}
          readOnly={readOnly}
          isScoredAutomatically={isAutomatic}
          isAutograding={isAutogradeActive(timeline.status)}
          advances={student.advancesOnSave}
          actions={actions}
        />
      ) : (
        <p className={styles.olderNotice}>
          Only the latest attempt can be graded.
          <button type="button" className={styles.linkButton} onClick={() => setViewedId(null)}>
            Back to latest
          </button>
        </p>
      )}
    </div>
  );
}
