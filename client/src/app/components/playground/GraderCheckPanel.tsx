'use client';

import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { isolationProblems, type GraderLimitsDto } from '@/app/components/grader-configs/types';
import { SearchableSelect } from '@/app/components/searchable-select';
import {
  checkableSamples,
  formatScore,
  labCheckStatus,
  type LabCheckStatus,
  type LabDraft,
  type LabDto,
  type LabGraderCheckDto,
} from './types';
import styles from './playground.module.css';

export interface GraderCheckPanelProps {
  lab: LabDto;
  /** The settings as typed: they are saved before the check runs. */
  draft: LabDraft;
  limits: GraderLimitsDto | null;
  /** The settings can't be saved yet. */
  blocked: boolean;
  onCheck: (sampleId: number) => void;
  /** A check is waiting or running. */
  checking: boolean;
  /** A run or check request is on its way. */
  starting: boolean;
  onConfirm: () => void;
  confirming: boolean;
  runHref: (runId: number) => string;
}

const STATUS_LABELS: Record<Exclude<LabCheckStatus, 'NONE'>, string> = {
  // COPY-AUDIT: claude-opus
  PASSED: 'Passed',
  // COPY-AUDIT: claude-opus
  FAILED: 'Failed',
  // COPY-AUDIT: claude-opus
  UNCONFIRMED: 'Needs your confirmation',
  // COPY-AUDIT: claude-opus
  OUTDATED: 'Out of date',
};

/** Checks that the grader works with student code in a container of its own. */
export function GraderCheckPanel({
  lab,
  draft,
  limits,
  blocked,
  onCheck,
  checking,
  starting,
  onConfirm,
  confirming,
  runHref,
}: GraderCheckPanelProps) {
  // UI-only: the sample picked for the next check
  const [pickedId, setPickedId] = useState<number | null>(null);
  const samples = checkableSamples(lab.samples, draft);
  const sample = samples.find((s) => s.id === pickedId) ?? samples[0] ?? null;
  const problems = isolationProblems(draft.config, limits);
  const points = formatScore(Number(draft.totalPoints) || 0);

  return (
    <section className={configStyles.panel} aria-labelledby="check-title">
      {/* COPY-AUDIT: claude-opus */}
      <h2 id="check-title" className={configStyles.sectionTitle}>
        Grader check
      </h2>
      {/* COPY-AUDIT: claude-opus */}
      <p className={configStyles.hint}>
        Steps run student code in its own container only after their grader passes this check.
      </p>

      {checking ? (
        <p className={styles.checkStatus} role="status">
          {/* COPY-AUDIT: claude-opus */}
          Checking...
        </p>
      ) : (
        lab.graderCheck && (
          <CheckResult check={lab.graderCheck} onConfirm={onConfirm} confirming={confirming} runHref={runHref} />
        )
      )}

      {!lab.hasGrader ? (
        // COPY-AUDIT: claude-opus
        <p className={configStyles.hint}>Upload a grader zip first.</p>
      ) : problems.length > 0 ? (
        problems.map((problem) => (
          <div key={problem} className={`${configStyles.callout} ${configStyles.calloutInPanel}`} role="note">
            {problem}
          </div>
        ))
      ) : sample === null ? (
        <p className={configStyles.hint}>
          {/* COPY-AUDIT: claude-opus */}
          Add a {draft.config.shareSubmission ? 'zip or file ' : ''}sample that expects full marks ({points}) first.
        </p>
      ) : (
        <div className={styles.checkForm}>
          <div className={configStyles.field}>
            {/* COPY-AUDIT: claude-opus */}
            <label htmlFor="check-sample" className={configStyles.label}>
              Full-marks sample
            </label>
            <SearchableSelect
              id="check-sample"
              inputClassName={configStyles.input}
              placeholder="Search samples"
              value={String(sample.id)}
              options={samples.map((s) => ({ value: String(s.id), label: s.name }))}
              emptyText="No samples match"
              disabled={checking}
              onChange={(id) => setPickedId(Number(id))}
            />
          </div>
          <button
            type="button"
            className={configStyles.button}
            onClick={() => onCheck(sample.id)}
            disabled={checking || starting || blocked}
          >
            {/* COPY-AUDIT: claude-opus */}
            {lab.graderCheck ? 'Check again' : 'Run check'}
          </button>
        </div>
      )}
    </section>
  );
}

function CheckResult({
  check,
  onConfirm,
  confirming,
  runHref,
}: {
  check: LabGraderCheckDto;
  onConfirm: () => void;
  confirming: boolean;
  runHref: (runId: number) => string;
}) {
  const status = labCheckStatus(check);
  if (status === 'NONE') return null;
  const more = check.notCoveredCount - check.notCovered.length;

  return (
    <div className={styles.checkResult} role="status">
      <p className={styles.checkStatus}>
        <span className={`${configStyles.tag} ${styles.checkTag} ${status === 'PASSED' ? '' : configStyles.tagWarning}`}>
          {STATUS_LABELS[status]}
        </span>
        <AppLink href={runHref(check.runId)} className={styles.resultLink}>
          {check.sampleName} · run #{check.runId}
        </AppLink>
      </p>
      {status === 'OUTDATED' && (
        // COPY-AUDIT: claude-opus
        <p className={configStyles.hint}>The grader or its settings changed since this check.</p>
      )}
      {status === 'FAILED' && (
        <ul className={styles.checkProblems}>
          {check.problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      {(status === 'UNCONFIRMED' || (status === 'PASSED' && check.notCoveredCount > 0)) && (
        <details className={styles.checkFiles} open={status === 'UNCONFIRMED'}>
          <summary>
            {/* COPY-AUDIT: claude-opus */}
            {check.notCoveredCount} shared {check.notCoveredCount === 1 ? 'file' : 'files'} the check couldn&apos;t test
          </summary>
          <ul>
            {check.notCovered.map((file) => (
              <li key={file}>{file}</li>
            ))}
            {/* COPY-AUDIT: claude-opus */}
            {more > 0 && <li>and {more} more</li>}
          </ul>
        </details>
      )}
      {status === 'UNCONFIRMED' && (
        <>
          <button
            type="button"
            className={`${configStyles.button} ${configStyles.buttonPrimary}`}
            onClick={onConfirm}
            disabled={confirming}
          >
            {/* COPY-AUDIT: claude-opus */}
            {confirming ? 'Saving...' : 'My grader never runs these files'}
          </button>
          {/* COPY-AUDIT: claude-opus */}
          <p className={configStyles.hint}>Platform admins can see this confirmation.</p>
        </>
      )}
      {status === 'PASSED' && check.confirmedAt && (
        // COPY-AUDIT: claude-opus
        <p className={configStyles.hint}>You confirmed that the grader never runs them.</p>
      )}
    </div>
  );
}
