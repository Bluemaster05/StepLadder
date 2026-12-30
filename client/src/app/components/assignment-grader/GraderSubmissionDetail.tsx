'use client';

import { AttemptSkeleton } from './GraderSkeletons';
import { useState, type ReactNode } from 'react';
import type { GraderQueueItemDto } from '@/lib/api/grader-queue.api';
import type { SaveGradeOverride } from '@/app/components/grade-override';
import type { SaveAttemptOverride } from '@/app/components/student-override';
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
import { keptAttempt } from '@/lib/gradePolicy';
import { StudentHoverCard, type StudentCards } from '@/app/components/student-card';
import { TIPS, TipText } from '@/app/components/tooltip';
import type { BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { GradingPanel } from './GradingPanel';
import {
  formatShortDate,
  formatSubmittedDate,
  graderItemStatus,
  initialsFor,
  isScoredAutomatically,
  rowStep,
  stepLabel,
} from './graderDisplay';
import {
  feedbackOf,
  getGraderDisplayName,
  isSubmissionGraded,
  latestFromSubmission,
  timelineFromLatest,
  type GradeDraft,
  type GraderDetail,
} from './types';
import styles from './GraderWorkspace.module.css';

/** Attempt buttons shown before "Show older" */
const RECENT_ATTEMPTS = 6;

export interface GraderSubmissionDetailProps {
  item: GraderQueueItemDto;
  /** Archived courses are read-only, so grading and regrading are disabled. */
  readOnly?: boolean;
  studentCards?: StudentCards;
  similarity?: ReactNode;
  /** Null while it loads */
  detail: GraderDetail | null;
  error: string | null;
  /** Null when the whole grader is for one assignment */
  assignmentTitle: string | null;
  /** 0 when this isn't one of the listed rows */
  position: number;
  total: number;
  hasNext: boolean;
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
  onOverrideGrade: SaveGradeOverride;
  onOverrideAttempts: SaveAttemptOverride;
  onPrevious: () => void;
  onNext: () => void;
  onBackToQueue: () => void;
  onOpenStep: (item: GraderQueueItemDto) => void;
  onBrowseFiles?: BrowseSubmissionFiles;
}

/** The open row: who it is, their steps and attempts, and the grading panel. */
export function GraderSubmissionDetail({
  item,
  readOnly = false,
  studentCards,
  similarity,
  detail,
  error,
  assignmentTitle,
  position,
  total,
  hasNext,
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
  onOverrideGrade,
  onOverrideAttempts,
  onPrevious,
  onNext,
  onBackToQueue,
  onOpenStep,
  onBrowseFiles,
}: GraderSubmissionDetailProps) {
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
          <h2 className={styles.studentName}>
            {studentCards && !item.isStaffSubmission ? (
              <StudentHoverCard
                courseId={item.courseId}
                studentId={item.studentId}
                name={item.studentName}
                email={item.studentEmail}
                courseTitle={item.courseTitle}
                cards={studentCards}
              />
            ) : (
              item.studentName
            )}
            {item.isStaffSubmission && (
              <TipText tip={TIPS.staffSubmission} className={styles.staffTag}>
                staff
              </TipText>
            )}
          </h2>
          <p className={styles.studentEmail}>{item.studentEmail}</p>
          <p className={styles.studentStep}>
            {assignmentTitle ? `${assignmentTitle} · ` : ''}
            {stepLabel(rowStep(item))} · {item.stepPoints} points
          </p>
        </div>
        <div className={styles.studentNav}>
          {position > 0 && (
            <span className={styles.position}>
              {position} of {total}
            </span>
          )}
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
            disabled={!hasNext}
            aria-label="Next submission"
          >
            ›
          </button>
        </div>
      </header>

      {similarity}

      {detail ? (
        <AttemptsAndGrade
          item={item}
          readOnly={readOnly}
          detail={detail}
          draft={draft}
          isSaving={isSaving}
          saveError={saveError}
          gradingTimelines={gradingTimelines}
          clockOffsetMs={clockOffsetMs}
          isRegrading={isRegrading}
          regradeError={regradeError}
          onDraftChange={onDraftChange}
          onSaveGrade={onSaveGrade}
          onRegrade={onRegrade}
          onOverrideGrade={onOverrideGrade}
          onOverrideAttempts={onOverrideAttempts}
          onOpenStep={onOpenStep}
          onBrowseFiles={onBrowseFiles}
        />
      ) : error ? (
        <p className={styles.detailEmpty} role="alert">
          {error}
        </p>
      ) : (
        <AttemptSkeleton />
      )}
    </div>
  );
}

type AttemptsAndGradeProps = Omit<
  GraderSubmissionDetailProps,
  'studentCards' | 'similarity' | 'detail' | 'error' | 'assignmentTitle' | 'position' | 'total' | 'hasNext' | 'onPrevious' | 'onNext' | 'onBackToQueue'
> & { detail: GraderDetail };

function AttemptsAndGrade({
  item,
  readOnly = false,
  detail,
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
  onOverrideGrade,
  onOverrideAttempts,
  onOpenStep,
  onBrowseFiles,
}: AttemptsAndGradeProps) {
  const [viewedAttemptId, setViewedAttemptId] = useState<number | null>(null);
  const [showOlder, setShowOlder] = useState(false);

  const { step, attempts, studentSteps, canOverrideGrade } = detail;
  const { stepPoints } = item;
  const latest = attempts[0];
  const foundIndex = attempts.findIndex((attempt) => attempt.id === viewedAttemptId);
  const viewedIndex = Math.max(foundIndex, 0);
  const viewed = attempts[viewedIndex];
  const isLatest = viewedIndex === 0;
  // Newest first, so an attempt's number counts from the end
  const numberOf = (index: number) => attempts.length - index;

  // A single hidden attempt takes the same room as the button that would show it
  const isLong = attempts.length > RECENT_ATTEMPTS + 1;
  const shownAttempts = isLong && !showOlder ? attempts.slice(0, RECENT_ATTEMPTS) : attempts;

  const timeline = gradingTimelines[latest.id] ?? timelineFromLatest(latestFromSubmission(latest));
  const showTimeline = isLatest && (timeline.queuedAt !== null || timeline.status === 'ERROR');
  // What a person graded can be changed by hand, on an autograded step too
  const isAutomatic = isScoredAutomatically(item) && !latest.gradedBy;
  const viewedFeedback = feedbackOf(viewed).trim();
  const showAttemptFeedback =
    viewedFeedback !== '' && (!isLatest || (isAutomatic && isSubmissionGraded(latest)));

  return (
    <>
      {studentSteps.length > 1 && (
        <div className={styles.historyBlock}>
          <p className={styles.eyebrow}>This student&apos;s steps</p>
          <div className={styles.chips}>
            {studentSteps.map(({ stepId, stepOrder, stepTitle, item: stepItem }) => {
              const isCurrent = stepId === item.stepId;
              return (
                <button
                  key={stepId}
                  type="button"
                  className={`${styles.chip} ${isCurrent ? styles.chipCurrent : ''}`}
                  disabled={!stepItem}
                  aria-current={isCurrent ? 'true' : undefined}
                  title={stepTitle || undefined}
                  onClick={() => stepItem && !isCurrent && onOpenStep(stepItem)}
                >
                  <span className={styles.chipStep}>Step {formatStepNumber(stepOrder)}</span>
                  <span className={styles.chipStatus}>
                    {stepItem
                      ? graderItemStatus(stepItem, gradingTimelines[stepItem.latest.id]).label
                      : 'No work'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.historyBlock}>
        <p className={styles.eyebrow}>
          Attempts
          {step.max_attempts != null
            ? ` · ${attempts.length} of ${step.max_attempts + (item.extraAttempts ?? 0)} allowed${
                item.extraAttempts ? ` (+${item.extraAttempts} extra)` : ''
              }`
            : ''}
        </p>
        <div className={styles.chips} role="group" aria-label="Attempts">
          {shownAttempts.map((attempt, index) => {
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
                  Attempt {numberOf(index)}
                  {index === 0 ? ' · Latest' : ''}
                </span>
                <span className={styles.chipStatus}>
                  {formatShortDate(attempt.createdAt)} · {result}
                </span>
              </button>
            );
          })}
          {isLong && (
            <button
              type="button"
              className={styles.chip}
              aria-expanded={showOlder}
              onClick={() => setShowOlder((shown) => !shown)}
            >
              <span className={styles.chipStep}>
                {showOlder ? 'Show fewer' : `Show ${attempts.length - RECENT_ATTEMPTS} older`}
              </span>
            </button>
          )}
        </div>
      </div>

      <div className={styles.detailBody}>
        <div className={styles.attemptColumn}>
          <div className={styles.attemptHead}>
            <h3 className={styles.panelHeading}>Attempt {numberOf(viewedIndex)}</h3>
            <span className={styles.attemptDate}>{formatSubmittedDate(viewed.createdAt)}</span>
            {/* This heads the attempt, so it shows the attempt's own grade, not the step's override */}
            {isLatest && (
              <StepStatusPill
                status={graderItemStatus({ ...item, gradeOverride: null }, gradingTimelines[latest.id])}
              />
            )}
          </div>

          {showTimeline && (
            <GradingTimelineDetails
              timeline={timeline}
              clockOffsetMs={clockOffsetMs}
              audience="staff"
              onRegrade={!readOnly && timeline.status === 'ERROR' ? () => onRegrade(latest.id) : undefined}
              isRegrading={isRegrading}
              regradeError={regradeError ?? null}
            />
          )}

          <section className={styles.attemptSection}>
            <p className={styles.eyebrow}>Submitted content</p>
            <SubmissionContentDisplay
              content={viewed.content}
              submissionId={viewed.id}
              onBrowseFiles={onBrowseFiles}
            />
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
              Graded by <strong>{getGraderDisplayName(viewed)}</strong>
            </p>
          )}
        </div>

        <GradingPanel
          latest={latest}
          step={step}
          readOnly={readOnly}
          isScoredAutomatically={isAutomatic}
          latestAttemptNumber={attempts.length}
          viewedAttemptNumber={numberOf(viewedIndex)}
          draft={draft}
          graderName={getGraderDisplayName(latest)}
          isSaving={isSaving}
          isAutograding={isAutogradeActive(timeline.status)}
          saveError={saveError}
          onDraftChange={onDraftChange}
          onSaveGrade={onSaveGrade}
          onBackToLatest={() => setViewedAttemptId(null)}
          earnedGrade={keptAttempt([...attempts].reverse(), step.gradePolicy)?.grade ?? null}
          gradeOverride={item.gradeOverride}
          onOverrideGrade={!readOnly && canOverrideGrade ? onOverrideGrade : undefined}
          extraAttempts={item.extraAttempts}
          onOverrideAttempts={
            !readOnly && canOverrideGrade && !item.isStaffSubmission ? onOverrideAttempts : undefined
          }
        />
      </div>
    </>
  );
}
