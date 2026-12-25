'use client';

import { RichTextViewer } from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import { TruncatedText } from '@/app/components/tooltip';
import {
  isTipTapJson,
  getStepSubmissionTypeName,
  type StepAttemptItem,
  type StepDisplayItem,
} from './types';
import {
  isFileSubmissionType,
  submissionFileUrl,
  submittedFileName,
} from '@/lib/submissionFiles';
import { isZipName, type BrowseSubmissionFiles } from '@/app/components/zip-browser';
import { formatUserName } from '@/lib/userName';
import styles from './StepSubmission.module.css';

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
  return `${month} ${day}, ${year} · ${time}`;
}

export interface AttemptDetailsProps {
  attempt: StepAttemptItem;
  step: StepDisplayItem;
  onBrowseFiles?: BrowseSubmissionFiles;
}

/** What a student submitted for one attempt, its grade, and any feedback; shown inline under the attempt. */
export function AttemptDetails({ attempt, step, onBrowseFiles }: AttemptDetailsProps) {
  const subType = getStepSubmissionTypeName(step);
  const hasGrade = attempt.grade !== null && attempt.grade !== undefined;
  const isGraded = attempt.status === 'GRADED' || hasGrade;
  const isNoManualGrading =
    step.gradingType?.type === 'AUTOGRADE' || step.gradingType?.type === 'NONE';
  const fileName =
    submittedFileName(attempt.content) ?? (subType === 'FileUpload' ? 'Uploaded archive' : 'Uploaded file');
  const isZip = subType === 'FileUpload' || (subType === 'File' && isZipName(fileName));
  const showGrader = !isNoManualGrading && isGraded;

  return (
    <>
      <section aria-label="Attempt summary">
        <p className={styles.heading}>Summary</p>
        <div className={styles.facts}>
          <div className={styles.fact}>
            <p className={styles.factLabel}>Submitted</p>
            <p className={styles.factValue}>{formatSubmissionDate(attempt.submittedAt) || '—'}</p>
          </div>
          <div className={styles.fact}>
            <p className={styles.factLabel}>Grade</p>
            <p className={styles.factValue}>
              {hasGrade ? `${attempt.grade}/${step.points ?? 0} points` : attempt.gradingStatus === 'ERROR' ? 'Not graded' : 'Pending grading'}
            </p>
          </div>
          {showGrader && (
            <div className={styles.fact}>
              <p className={styles.factLabel}>Graded by</p>
              <p className={styles.factValue}>{formatUserName(attempt.gradedBy, 'Instructor')}</p>
            </div>
          )}
        </div>
      </section>

      <section aria-label="Submitted content">
        <p className={styles.heading}>Submitted content</p>
        <div className={styles.contentBox}>
          {subType === 'RichText' &&
            (isTipTapJson(attempt.content) ? (
              <RichTextViewer content={attempt.content} />
            ) : (
              <HtmlViewer html={attempt.content} fallbackText="No content submitted" />
            ))}

          {subType === 'PlainText' && (
            <pre className={styles.plainText}>{attempt.content || 'No text content submitted'}</pre>
          )}

          {isFileSubmissionType(subType) && (
            <a
              className={styles.fileLink}
              href={submissionFileUrl(attempt.id)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className={styles.fileIconBox} aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
              </span>
              <span className={styles.fileDetails}>
                <TruncatedText className={styles.fileName} focusable={false}>
                  {fileName}
                </TruncatedText>
                <span className={styles.fileHint}>
                  {subType === 'FileUpload' ? 'Code upload (.zip)' : 'Uploaded file'} · click to open
                </span>
              </span>
            </a>
          )}
          {isZip && onBrowseFiles && (
            <button
              type="button"
              className={styles.browseFiles}
              onClick={() => onBrowseFiles(attempt.id, fileName)}
            >
              Browse files
            </button>
          )}
        </div>
      </section>

      {attempt.feedbackHtml && (
        <section aria-label="Feedback">
          <p className={styles.heading}>{isNoManualGrading ? 'Grading feedback' : 'Instructor feedback'}</p>
          <HtmlViewer html={attempt.feedbackHtml} maxHeight="320px" />
        </section>
      )}
    </>
  );
}
