'use client';

import { ComparePanesSkeleton } from './SimilaritySkeletons';
import { LoadingText, Skeleton } from '@/app/components/skeleton';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatSubmittedDate } from '@/app/components/assignment-grader/graderDisplay';
import { LoadError } from '@/app/components/load-error';
import { SearchableSelect } from '@/app/components/searchable-select';
import type {
  SimilarityFilePairDto,
  SimilarityGroupMemberDto,
  SimilarityMemberDto,
} from '@/lib/api/similarity.api';
import { CodePane, type CodePaneHandle } from './CodePane';
import type {
  SimilarityComparisonDto,
  SimilarityFileComparisonDto,
  SimilarityFlagStatus,
  SubmissionPair,
} from './types';
import styles from './Similarity.module.css';

export interface SimilarityCompareModalProps {
  /** Everyone who can be picked on either side; empty for a fixed pair */
  members: SimilarityGroupMemberDto[];
  pair: SubmissionPair;
  onPairChange: (pair: SubmissionPair) => void;
  /** Null while it loads */
  comparison: SimilarityComparisonDto | null;
  error: string | null;
  fileIndex: number;
  onFileChange: (index: number) => void;
  /** Null while it loads */
  file: SimilarityFileComparisonDto | null;
  fileKey: string | null;
  fileError: string | null;
  onRetry: () => void;
  isSaving: boolean;
  onReview: (status: SimilarityFlagStatus) => void;
  fileUrl: (submissionId: number) => string;
  onClose: () => void;
}

/** Two submissions side by side with what they share marked. */
export function SimilarityCompareModal({
  members,
  pair,
  onPairChange,
  comparison,
  error,
  fileIndex,
  onFileChange,
  file,
  fileKey,
  fileError,
  onRetry,
  isSaving,
  onReview,
  fileUrl,
  onClose,
}: SimilarityCompareModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Back to where the user was once it closes
    const opener = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isComparing = !comparison && !error;
  const flag = comparison?.flag ?? null;
  return (
    <div className={styles.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.compareModal} role="dialog" aria-modal="true" aria-labelledby="similarity-compare-title">
        <header className={styles.modalHead}>
          <h2 id="similarity-compare-title" className={styles.modalTitle}>
            Compare submissions
          </h2>
          {isComparing && (
            <span className={styles.score}>
              <Skeleton width="4ch" />
            </span>
          )}
          {comparison && (
          <span className={styles.score}>
              {comparison.score}%<span className={styles.scoreLabel}>match</span>
            </span>
          )}
          <button ref={closeRef} type="button" className={styles.closeButton} onClick={onClose} aria-label="Close">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </header>

        <div className={styles.sides}>
          <SideHead
            label="First student"
            isLoading={isComparing} member={comparison?.a ?? null}
            submissionId={pair.submissionAId}
            otherId={pair.submissionBId}
            members={members}
            onChange={(submissionAId) => onPairChange({ ...pair, submissionAId })}
          />
          <SideHead
            label="Second student"
            isLoading={isComparing} member={comparison?.b ?? null}
            submissionId={pair.submissionBId}
            otherId={pair.submissionAId}
            members={members}
            onChange={(submissionBId) => onPairChange({ ...pair, submissionBId })}
          />
        </div>

        <div className={styles.modalBody}>
          {error ? (
            <LoadError bare message={error} onRetry={onRetry} />
          ) : !comparison ? (
            <ComparePanesSkeleton label="Comparing..." />
          ) : !comparison.hasText ? (
            <NoText comparison={comparison} fileUrl={fileUrl} />
          ) : comparison.files.length === 0 ? (
            <p className={styles.empty}>No matching code or text found.</p>
          ) : (
            <>
              <div className={styles.fileBar}>
                {comparison.files.length > 1 && (
                  <SearchableSelect
                    ariaLabel="File"
                    inputClassName={styles.control}
                    value={String(fileIndex)}
                    options={comparison.files.map((pairOfFiles, index) => ({
                      value: String(index),
                      label: fileLabel(pairOfFiles),
                    }))}
                    onChange={(value) => onFileChange(Number(value))}
                  />
                )}
                <p className={styles.legend}>
                  <span className={`${styles.swatch} ${styles.swatchMatch}`} aria-hidden="true" /> Match
                  <span className={`${styles.swatch} ${styles.swatchCommon}`} aria-hidden="true" /> Shared across class
                </p>
              </div>
              {fileError ? (
                <LoadError bare message={fileError} onRetry={onRetry} />
              ) : file ? (
                <FileComparison key={fileKey} file={file} a={comparison.a} b={comparison.b} />
              ) : (
                <ComparePanesSkeleton label="Loading file..." />
              )}
              {comparison.isPartial && (
                <p className={styles.stepMeta}>Some files were too large to compare.</p>
              )}
            </>
          )}
        </div>

        {flag && (
          <footer className={styles.modalFoot}>
            <span className={styles.reviewed}>
              {flag.status === 'OPEN' ? flag.note : flag.status === 'CONFIRMED' ? 'Confirmed' : 'Dismissed'}
            </span>
            {comparison?.canResolve &&
              (flag.status === 'OPEN' ? (
                <>
                  <button
                    type="button"
                    className={styles.button}
                    disabled={isSaving}
                    onClick={() => onReview('DISMISSED')}
                  >
                    Dismiss pair
                  </button>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={isSaving}
                    onClick={() => onReview('CONFIRMED')}
                  >
                    Confirm pair
                  </button>
                </>
              ) : (
                <button type="button" className={styles.button} disabled={isSaving} onClick={() => onReview('OPEN')}>
                  Reopen
                </button>
              ))}
          </footer>
        )}
      </div>
    </div>
  );
}

function fileLabel({ fileA, fileB, score, isIdentical }: SimilarityFilePairDto): string {
  const name = fileA === fileB ? fileA : `${fileA} ↔ ${fileB}`;
  return `${name} · ${isIdentical ? 'identical' : `${score}%`}`;
}

function SideHead({
  label,
  isLoading,
  member,
  submissionId,
  otherId,
  members,
  onChange,
}: {
  label: string;
  isLoading: boolean;
  member: SimilarityMemberDto | null;
  submissionId: number;
  otherId: number;
  members: SimilarityGroupMemberDto[];
  onChange: (submissionId: number) => void;
}) {
  const known = member ?? members.find((m) => m.submissionId === submissionId);
  return (
    <div className={styles.side}>
      {members.length > 2 ? (
        <SearchableSelect
          ariaLabel={label}
          inputClassName={styles.control}
          value={String(submissionId)}
          options={members
            .filter((m) => m.submissionId !== otherId)
            .map((m) => ({ value: String(m.submissionId), label: m.studentName }))}
          onChange={(value) => onChange(Number(value))}
        />
      ) : (
        <p className={styles.memberName}>{known?.studentName ?? (isLoading ? <Skeleton width="16ch" /> : ' ')}</p>
      )}
      <p className={styles.memberMeta}>
        <LoadingText loading={isLoading && !known} width="22ch">
          {known && formatSubmittedDate(known.submittedAt)}
          {known && known.grade !== null && ` · Grade ${known.grade}`}
        </LoadingText>
      </p>
    </div>
  );
}

/** Room above a match that was jumped to */
const MATCH_OFFSET_PX = 60;

function FileComparison({
  file,
  a,
  b,
}: {
  file: SimilarityFileComparisonDto;
  a: SimilarityMemberDto;
  b: SimilarityMemberDto;
}) {
  const paneA = useRef<CodePaneHandle>(null);
  const paneB = useRef<CodePaneHandle>(null);
  const [activeBlock, setActiveBlock] = useState<number | null>(null);

  // Matches in the order they appear on the left, for the previous and next buttons
  const blocks = useMemo(
    () => [...new Set(file.a.ranges.filter((range) => !range.isCommon).map((range) => range.block))],
    [file]
  );
  const position = activeBlock === null ? -1 : blocks.indexOf(activeBlock);

  // Opens at the first match, which can be far below the starter code
  const firstBlock = blocks[0];
  useEffect(() => {
    if (firstBlock === undefined) return;
    paneA.current?.showBlock(firstBlock, MATCH_OFFSET_PX);
    paneB.current?.showBlock(firstBlock, MATCH_OFFSET_PX);
  }, [firstBlock]);

  const goTo = (index: number) => {
    const block = blocks[index];
    setActiveBlock(block);
    paneA.current?.showBlock(block, MATCH_OFFSET_PX);
    paneB.current?.showBlock(block, MATCH_OFFSET_PX);
  };

  return (
    <>
      <div className={styles.panes}>
        <CodePane
          ref={paneA}
          label={`${a.studentName}: ${file.a.path || 'submission'}`}
          side={file.a}
          activeBlock={activeBlock}
          onSelectBlock={(block, offset) => {
            setActiveBlock(block);
            paneB.current?.showBlock(block, offset);
          }}
        />
        <CodePane
          ref={paneB}
          label={`${b.studentName}: ${file.b.path || 'submission'}`}
          side={file.b}
          activeBlock={activeBlock}
          onSelectBlock={(block, offset) => {
            setActiveBlock(block);
            paneA.current?.showBlock(block, offset);
          }}
        />
      </div>
      {blocks.length > 0 && (
        <div className={styles.matchNav}>
          <button type="button" className={styles.button} disabled={position <= 0} onClick={() => goTo(position - 1)}>
            Previous match
          </button>
          <span className={styles.memberMeta} aria-live="polite">
            {position === -1
              ? `${blocks.length} ${blocks.length === 1 ? 'match' : 'matches'}`
              : `${position + 1} of ${blocks.length}`}
          </span>
          <button
            type="button"
            className={styles.button}
            disabled={position === blocks.length - 1}
            onClick={() => goTo(position + 1)}
          >
            Next match
          </button>
        </div>
      )}
    </>
  );
}

/** PDFs, images and Office files are only ever the same or not. */
function NoText({
  comparison,
  fileUrl,
}: {
  comparison: SimilarityComparisonDto;
  fileUrl: (submissionId: number) => string;
}) {
  return (
    <div className={styles.empty}>
      <p>
        {comparison.score === 100
          ? 'These files are identical.'
          : 'Side-by-side preview is unavailable for these files. Open them to compare.'}
      </p>
      <p className={styles.fileLinks}>
        {[comparison.a, comparison.b].map((member) => (
          <a
            key={member.submissionId}
            href={fileUrl(member.submissionId)}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.button}
          >
            Open {member.studentName}&apos;s file
          </a>
        ))}
      </p>
    </div>
  );
}
