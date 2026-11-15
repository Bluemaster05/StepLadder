'use client';

import { useEffect, useRef } from 'react';
import { RichTextViewer } from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import {
  isTipTapJson,
  getStepSubmissionTypeName,
  type StepAttemptItem,
  type StepDisplayItem,
} from './types';
import { GRADING_STATUS_LABELS } from '@/app/components/grading-status';
import styles from '@/app/(app)/assignments/[id]/assignment.module.css';
import {
  isFileSubmissionType,
  submissionFileUrl,
  submittedFileName,
} from '@/lib/submissionFiles';
import { formatUserName } from '@/lib/userName';

export interface PastSubmissionModalProps {
  isOpen: boolean;
  attempt: StepAttemptItem | null;
  step: StepDisplayItem;
  onClose: () => void;
}

export function formatSubmissionDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const month = d.toLocaleDateString('en-US', { month: 'short' });
  const day = d.getDate();
  const year = d.getFullYear();
  const time = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${month} ${day}, ${year}   ${time}`;
}

export function PastSubmissionModal({
  isOpen,
  attempt,
  step,
  onClose,
}: PastSubmissionModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !attempt) return null;

  const subType = getStepSubmissionTypeName(step);
  const isGraded = attempt.status === 'GRADED' || (attempt.grade !== null && attempt.grade !== undefined);
  const isFailed = attempt.gradingStatus === 'ERROR';
  const isNoManualGrading =
    step.gradingType?.type === 'AUTOGRADE' || step.gradingType?.type === 'NONE';

  return (
    <div
      className={styles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="submission-modal-title"
    >
      <div className={styles.submissionModalContainer} ref={modalRef}>
        <button
          type="button"
          className={styles.modalCloseButton}
          onClick={onClose}
          aria-label="Close modal"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        <h2 id="submission-modal-title" className={styles.submissionModalTitle}>
          Attempt {attempt.attemptNumber} Submission
        </h2>

        <div className={styles.modalMetaRow}>
          <div className={styles.modalMetaItem}>
            <span className={styles.modalMetaLabel}>Status:</span>
            <span
              className={`${styles.statusBadge} ${
                isFailed
                  ? styles.statusBadgeError
                  : isGraded
                  ? styles.statusBadgeGraded
                  : styles.statusBadgeSubmitted
              }`}
            >
              <span
                className={`${styles.statusDot} ${
                  isFailed
                    ? styles.statusDotError
                    : isGraded
                    ? styles.statusDotGraded
                    : styles.statusDotSubmitted
                }`}
              />
              {GRADING_STATUS_LABELS[attempt.gradingStatus]}
            </span>
          </div>

          <div className={styles.modalMetaItem}>
            <span className={styles.modalMetaLabel}>Submitted:</span>
            <span className={styles.modalMetaValue}>
              {formatSubmissionDate(attempt.submittedAt)}
            </span>
          </div>

          <div className={styles.modalMetaItem}>
            <span className={styles.modalMetaLabel}>Grade:</span>
            <span className={styles.modalMetaGrade}>
              {attempt.grade !== null && attempt.grade !== undefined
                ? `${attempt.grade}/${step.points ?? 0} points`
                : 'Pending grading'}
            </span>
          </div>

          {!isNoManualGrading && isGraded && (
            <div className={styles.modalMetaItem}>
              <span className={styles.modalMetaLabel}>Graded by:</span>
              <span className={styles.modalMetaValue}>
                {formatUserName(attempt.gradedBy, 'Instructor')}
              </span>
            </div>
          )}
        </div>

        <div className={styles.modalContentSection}>
          <h3 className={styles.modalSectionTitle}>Submitted Content</h3>
          <div className={styles.modalContentBox}>
            {subType === 'RichText' && (
              isTipTapJson(attempt.content) ? (
                <RichTextViewer content={attempt.content} />
              ) : (
                <HtmlViewer html={attempt.content} fallbackText="No content submitted." />
              )
            )}

            {subType === 'PlainText' && (
              <pre className={styles.plainTextPre}>
                {attempt.content || 'No text content submitted.'}
              </pre>
            )}

            {isFileSubmissionType(subType) && (
              <a
                className={`${styles.fileSubmissionBox} ${styles.fileSubmissionLink}`}
                href={submissionFileUrl(attempt.id)}
                target="_blank"
                rel="noopener noreferrer"
                title="Open the submitted file"
              >
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                <div className={styles.fileSubmissionDetails}>
                  <span className={styles.fileSubmissionName}>
                    {submittedFileName(attempt.content) ??
                      (subType === 'FileUpload' ? 'Uploaded archive' : 'Uploaded file')}
                  </span>
                  <span className={styles.fileSubmissionHint}>
                    {subType === 'FileUpload' ? 'Code upload (.zip)' : 'Uploaded file'} · click to open
                  </span>
                </div>
              </a>
            )}
          </div>
        </div>

        {attempt.feedbackHtml && (
          <div className={styles.modalFeedbackSection}>
            <h3 className={styles.modalSectionTitle}>
              {isNoManualGrading ? 'Grading Feedback' : 'Instructor Feedback'}
            </h3>
            <div className={styles.modalFeedbackBox}>
              <HtmlViewer html={attempt.feedbackHtml} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
