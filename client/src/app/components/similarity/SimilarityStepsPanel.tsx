'use client';

import { SimilarityStepSkeletons } from './SimilaritySkeletons';
import { useState } from 'react';
import { formatSubmittedDate, stepLabel } from '@/app/components/assignment-grader/graderDisplay';
import { ShowMore } from '@/app/components/pager';
import type { SimilarityStepSummaryDto } from './types';
import assignmentStyles from '@/app/components/assignment/AssignmentPage.module.css';
import styles from './Similarity.module.css';

const FIRST_STEPS = 8;

export interface SimilarityStepsPanelProps {
  /** Null while they load */
  steps: SimilarityStepSummaryDto[] | null;
  error: string | null;
  onRetry: () => void;
  scanningStepIds: number[];
  /** Left out when steps can't be checked, in an archived course */
  onCheckNow?: (stepId: number) => void;
}

/** Each step's last check: how much was compared, and anything a teacher should know about it. */
export function SimilarityStepsPanel({
  steps,
  error,
  onRetry,
  scanningStepIds,
  onCheckNow,
}: SimilarityStepsPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? steps : steps?.slice(0, FIRST_STEPS);

  return (
    <section className={assignmentStyles.panel} aria-labelledby="similarity-steps">
      <div className={assignmentStyles.panelHead}>
        <h2 id="similarity-steps" className={assignmentStyles.panelTitle}>
          Similarity by step
        </h2>
      </div>
      {error ? (
        <p className={assignmentStyles.panelNote} role="alert">
          {error}{' '}
          <button type="button" className={styles.linkButton} onClick={onRetry}>
            Try again
          </button>
        </p>
      ) : !shown ? (
        <SimilarityStepSkeletons />
      ) : shown.length === 0 ? (
        <p className={assignmentStyles.panelNote}>No steps yet</p>
      ) : (
        <ul className={styles.stepList}>
          {shown.map((step) => (
            <StepRow
              key={step.stepId}
              step={step}
              isScanning={scanningStepIds.includes(step.stepId)}
              onCheckNow={onCheckNow && (() => onCheckNow(step.stepId))}
            />
          ))}
        </ul>
      )}
      {steps && steps.length > FIRST_STEPS && (
        <ShowMore onClick={() => setShowAll((all) => !all)}>
          {showAll ? 'Show fewer' : `Show all ${steps.length} steps`}
        </ShowMore>
      )}
    </section>
  );
}

function StepRow({
  step,
  isScanning,
  onCheckNow,
}: {
  step: SimilarityStepSummaryDto;
  isScanning: boolean;
  onCheckNow?: () => void;
}) {
  const { scan } = step;
  return (
    <li className={styles.stepRow}>
      <div className={styles.stepTop}>
        <span className={styles.stepName}>{stepLabel({ order: step.stepOrder, title: step.stepTitle })}</span>
        {step.openCount > 0 && (
          <span className={styles.countPill} title={`${step.openCount} open ${step.openCount === 1 ? 'flag' : 'flags'}`}>
            {step.openCount}
          </span>
        )}
      </div>
      <p className={styles.stepMeta}>
        {!step.isChecked
          ? 'Similarity off'
          : scan
            ? `${scan.studentCount} ${scan.studentCount === 1 ? 'student' : 'students'} · ${formatSubmittedDate(scan.scannedAt)}`
            : 'Not checked yet'}
        {step.isChecked && onCheckNow && (
          <button type="button" className={styles.linkButton} onClick={onCheckNow} disabled={isScanning}>
            {isScanning ? 'Checking...' : 'Check now'}
          </button>
        )}
      </p>
      {step.isChecked && scan && <ScanNotes scan={scan} />}
    </li>
  );
}

function ScanNotes({ scan }: { scan: NonNullable<SimilarityStepSummaryDto['scan']> }) {
  return (
    <>
      {scan.warning === 'THRESHOLD_RAISED' && (
        <p className={styles.notice}>
          Most submissions exceeded the match threshold, so it was automatically raised to {scan.appliedThreshold}%.
        </p>
      )}
      {scan.warning === 'TOO_SIMILAR' && (
        <p className={styles.notice}>Nearly all submissions are the same, so nothing is flagged.</p>
      )}
      {scan.mostlySharedCount > 0 && (
        <p className={styles.notice}>
          {scan.mostlySharedCount} {scan.mostlySharedCount === 1 ? 'submission was' : 'submissions were'} not compared
          because almost all of the code is shared by over {scan.boilerplatePercent}% of the class. Raise the starter
          code cutoff in step settings to include them.
        </p>
      )}
      {scan.partialCount > 0 && (
        <p className={styles.stepMeta}>
          {scan.partialCount} {scan.partialCount === 1 ? 'submission was' : 'submissions were'} too large to compare in
          full.
        </p>
      )}
    </>
  );
}
