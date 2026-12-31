'use client';

import { useState, type ReactNode } from 'react';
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
  /** Off when the lab runs student code in the grader's container, which needs no check. */
  isolated: boolean;
  /** Changes `isolated` (IsolatedOption). */
  isolatedOption: ReactNode;
}

const STATUS_LABELS: Record<Exclude<LabCheckStatus, 'NONE'>, string> = {
  PASSED: 'Passed',
  FAILED: 'Failed',
  UNCONFIRMED: 'Needs confirmation',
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
  isolated,
  isolatedOption,
}: GraderCheckPanelProps) {
  // UI-only: the sample picked for the next check
  const [pickedId, setPickedId] = useState<number | null>(null);
  const samples = checkableSamples(lab.samples, draft);
  const sample = samples.find((s) => s.id === pickedId) ?? samples[0] ?? null;
  const problems = isolationProblems(draft.config, limits);
  const points = formatScore(Number(draft.totalPoints) || 0);

  // A check that was started before the switch still shows its progress
  if (!isolated && !checking) {
    return (
      <section className={configStyles.panel} aria-labelledby="check-title">
        <h2 id="check-title" className={configStyles.sectionTitle}>
          Grader check
        </h2>
        {isolatedOption}
        <div className={`${configStyles.callout} ${configStyles.calloutWarning} ${configStyles.calloutInPanel}`} role="note">
          <span className={configStyles.calloutTitle}>Not tamper-resistant</span>
          Steps saved this way do not require a grader check, but student code can read tests or change its own score.
        </div>
      </section>
    );
  }

  return (
    <section className={configStyles.panel} aria-labelledby="check-title">
      <h2 id="check-title" className={configStyles.sectionTitle}>
        Grader check
      </h2>
      <p className={configStyles.hint}>
        A step&apos;s submissions stay on hold until its grader passes this check.
      </p>

      {isolatedOption}

      {checking ? (
        <p className={styles.checkStatus} role="status">
          Running check...
        </p>
      ) : (
        lab.graderCheck && (
          <CheckResult check={lab.graderCheck} onConfirm={onConfirm} confirming={confirming} runHref={runHref} />
        )
      )}

      {!lab.hasGrader ? (
        <p className={configStyles.hint}>Upload a grader zip first.</p>
      ) : problems.length > 0 ? (
        problems.map((problem) => (
          <div key={problem} className={`${configStyles.callout} ${configStyles.calloutInPanel}`} role="note">
            {problem}
          </div>
        ))
      ) : sample === null ? (
        <p className={configStyles.hint}>
          Add a {draft.config.shareSubmission ? 'zip or file ' : ''}sample with an expected score of {points} first.
        </p>
      ) : (
        <div className={styles.checkForm}>
          <div className={configStyles.field}>
            <label htmlFor="check-sample" className={configStyles.label}>
              Full-credit sample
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
            {lab.graderCheck ? 'Re-run check' : 'Run check'}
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
        <p className={configStyles.hint}>The grader, build command, or settings changed since this check.</p>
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
            {check.notCoveredCount} shared {check.notCoveredCount === 1 ? 'file' : 'files'} the check could not test
          </summary>
          <ul>
            {check.notCovered.map((file) => (
              <li key={file}>{file}</li>
            ))}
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
            {confirming ? 'Saving...' : 'Confirm grader never runs these files'}
          </button>
          <p className={configStyles.hint}>Platform admins can see this confirmation.</p>
        </>
      )}
    </div>
  );
}
