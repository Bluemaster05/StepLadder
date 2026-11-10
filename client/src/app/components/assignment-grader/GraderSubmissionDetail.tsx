'use client';

import { useState } from 'react';
import type { StepResponseDto } from '@/lib/api/steps.api';
import { StepStatusPill } from '@/app/components/assignment/StepCard';
import { formatStepNumber } from '@/app/components/assignment/types';
import { FeedbackCommentsDisplay } from '@/app/components/grade-overview/StepSubmissionsOverview';
import { SubmissionContentDisplay } from '@/app/components/grading/SubmissionContentDisplay';
import {
  GRADING_STATUS_LABELS,
  GradingTimelineDetails,
  isAutogradeActive,
  type GradingTimeline,
} from '@/app/components/grading-status';
import { GradingPanel } from './GradingPanel';
import {
  attemptsInOrder,
  formatShortDate,
  formatSubmittedDate,
  graderItemStatus,
  initialsFor,
  isScoredAutomatically,
  stepLabel,
  stepTitleOf,
} from './graderDisplay';
import {
  extractId,
  feedbackOf,
  getGraderDisplayName,
  isSubmissionGraded,
  timelineFromSubmission,
  type GradeDraft,
  type StepSubmissionItem,
  type StudentInfo,
} from './types';
import styles from './GraderWorkspace.module.css';

export interface GraderSubmissionDetailProps {
  item: StepSubmissionItem;
  submissionItems: StepSubmissionItem[];
  steps: StepResponseDto[];
  position: number;
  total: number;
  studentMap: Map<number, StudentInfo>;
  courseTeacherId?: number | null;
  draft: GradeDraft;
  isSaving: boolean;
  saveError?: string;
  gradingTimelines: Record<number, GradingTimeline>;
  clockOffsetMs: number;
  isRegrading: boolean;
  regradeError?: string;
  onDraftChange: (subId: number, field: 'grade' | 'feedback', value: string) => void;
  onSaveGrade: (subId: number) => void;
  onRegrade: (subId: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onBackToQueue: () => void;
  onOpenItem: (item: StepSubmissionItem) => void;
}

export function GraderSubmissionDetail({
  item,
  submissionItems,
  steps,
  position,
  total,
  studentMap,
  courseTeacherId,
  draft,
  isSaving,
  saveError,
  gradingTimelines,
  clockOffsetMs,
  isRegrading,
  regradeError,
  onDraftChange,
  onSaveGrade,
  onRegrade,
  onPrevious,
  onNext,
  onBackToQueue,
  onOpenItem,
}: GraderSubmissionDetailProps) {
  const [viewedAttemptId, setViewedAttemptId] = useState<number | null>(null);

  const { step, latestSubmission: latest } = item;
  const stepPoints = step.points ?? 0;
  const attempts = attemptsInOrder(item);
  const latestIndex = attempts.length - 1;
  const foundIndex = attempts.findIndex((attempt) => attempt.id === viewedAttemptId);
  const viewedIndex = foundIndex >= 0 ? foundIndex : latestIndex;
  const viewed = attempts[viewedIndex];
  const isLatest = viewedIndex === latestIndex;

  const timeline = gradingTimelines[latest.id] ?? timelineFromSubmission(latest);
  const showTimeline = isLatest && (timeline.queuedAt !== null || timeline.status === 'ERROR');
  const isAutomatic = isScoredAutomatically(step);
  const viewedFeedback = feedbackOf(viewed).trim();
  const showAttemptFeedback =
    viewedFeedback !== '' && (!isLatest || (isAutomatic && isSubmissionGraded(latest)));

  const assignmentId = extractId(step.assignment);
  const studentSteps = steps
    .filter((candidate) => extractId(candidate.assignment) === assignmentId)
    .sort((a, b) => a.order - b.order);

  return (
    <div className={styles.detail}>
      <button type="button" className={`${styles.linkButton} ${styles.backToQueue}`} onClick={onBackToQueue}>
        ← Back to list
      </button>

      <header className={styles.studentHead}>
        <span className={styles.avatar} aria-hidden="true">
          {initialsFor(item.studentName)}
        </span>
        <div className={styles.studentText}>
          <h2 className={styles.studentName}>{item.studentName}</h2>
          <p className={styles.studentEmail}>{item.studentEmail}</p>
          <p className={styles.studentStep}>
            {item.assignmentTitle ? `${item.assignmentTitle} · ` : ''}
            {stepLabel(step)} · {stepPoints} points
          </p>
        </div>
        <div className={styles.studentNav}>
          <span className={styles.position}>
            {position} of {total}
          </span>
          <button
            type="button"
            className={styles.navButton}
            onClick={onPrevious}
            disabled={position <= 1}
            aria-label="Previous submission"
          >
            ‹
          </button>
          <button
            type="button"
            className={styles.navButton}
            onClick={onNext}
            disabled={position >= total}
            aria-label="Next submission"
          >
            ›
          </button>
        </div>
      </header>

      {studentSteps.length > 1 && (
        <div className={styles.historyBlock}>
          <p className={styles.eyebrow}>This student&apos;s steps</p>
          <div className={styles.chips}>
            {studentSteps.map((candidate) => {
              const stepItem = submissionItems.find(
                (other) => other.stepId === candidate.id && other.studentUserId === item.studentUserId
              );
              const isCurrent = candidate.id === step.id;
              const status = stepItem
                ? graderItemStatus(stepItem, gradingTimelines[stepItem.latestSubmission.id]).label
                : 'No work';
              const title = stepTitleOf(candidate);
              return (
                <button
                  key={candidate.id}
                  type="button"
                  className={`${styles.chip} ${isCurrent ? styles.chipCurrent : ''}`}
                  disabled={!stepItem}
                  aria-current={isCurrent ? 'true' : undefined}
                  title={title || undefined}
                  onClick={() => stepItem && onOpenItem(stepItem)}
                >
                  <span className={styles.chipStep}>Step {formatStepNumber(candidate.order)}</span>
                  <span className={styles.chipStatus}>{status}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.historyBlock}>
        <p className={styles.eyebrow}>
          Attempts{step.max_attempts ? ` · ${attempts.length} of ${step.max_attempts} allowed` : ''}
        </p>
        <div className={styles.chips} role="group" aria-label="Attempts">
          {attempts.map((attempt, index) => {
            const isGraded = isSubmissionGraded(attempt);
            const result = isGraded
              ? `${attempt.grade}/${stepPoints}`
              : attempt.status === 'ERROR'
                ? GRADING_STATUS_LABELS.ERROR
                : 'Not graded';
            return (
              <button
                key={attempt.id}
                type="button"
                className={`${styles.chip} ${index === viewedIndex ? styles.chipCurrent : ''}`}
                aria-pressed={index === viewedIndex}
                onClick={() => setViewedAttemptId(attempt.id)}
              >
                <span className={styles.chipStep}>
                  Attempt {index + 1}
                  {index === latestIndex ? ' · Latest' : ''}
                </span>
                <span className={styles.chipStatus}>
                  {formatShortDate(attempt.createdAt)} · {result}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.detailBody}>
        <div className={styles.attemptColumn}>
          <div className={styles.attemptHead}>
            <h3 className={styles.panelHeading}>Attempt {viewedIndex + 1}</h3>
            <span className={styles.attemptDate}>{formatSubmittedDate(viewed.createdAt)}</span>
            {isLatest && <StepStatusPill status={graderItemStatus(item, gradingTimelines[latest.id])} />}
          </div>

          {showTimeline && (
            <GradingTimelineDetails
              timeline={timeline}
              clockOffsetMs={clockOffsetMs}
              audience="staff"
              onRegrade={timeline.status === 'ERROR' ? () => onRegrade(latest.id) : undefined}
              isRegrading={isRegrading}
              regradeError={regradeError ?? null}
            />
          )}

          <section className={styles.attemptSection}>
            <p className={styles.eyebrow}>Submitted content</p>
            <SubmissionContentDisplay content={viewed.content} submissionId={viewed.id} />
          </section>

          {showAttemptFeedback && (
            <section className={styles.attemptSection}>
              <p className={styles.eyebrow}>{isAutomatic ? 'Autograder output' : 'Feedback'}</p>
              <div className={styles.feedbackBox}>
                <FeedbackCommentsDisplay content={viewedFeedback} />
              </div>
            </section>
          )}

          {!isLatest && !isAutomatic && isSubmissionGraded(viewed) && (
            <p className={styles.fieldHint}>
              Graded by <strong>{getGraderDisplayName(viewed, studentMap, courseTeacherId)}</strong>
            </p>
          )}
        </div>

        <GradingPanel
          item={item}
          latestAttemptNumber={attempts.length}
          viewedAttemptNumber={viewedIndex + 1}
          draft={draft}
          graderName={getGraderDisplayName(latest, studentMap, courseTeacherId)}
          isSaving={isSaving}
          isAutograding={isAutogradeActive(timeline.status)}
          saveError={saveError}
          onDraftChange={onDraftChange}
          onSaveGrade={onSaveGrade}
          onBackToLatest={() => setViewedAttemptId(null)}
        />
      </div>
    </div>
  );
}
