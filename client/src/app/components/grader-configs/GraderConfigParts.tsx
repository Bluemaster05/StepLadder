'use client';

import { AppLink } from '@/app/components/app-link';
import { ImageBuildStatusPill } from '@/app/components/grading-runs/ImageBuildStatusPill';
import type { GraderConfigDraft, GraderImageBuildSummaryDto } from './types';
import styles from './grader-configs.module.css';

/** How the workspace looks to the grader with these settings. */
export function ContractPreview({ draft }: { draft: GraderConfigDraft }) {
  const path = (value: string) => value.trim().replace(/^\.?\/+/, '') || '.';
  const entries: { name: string; notes: string[] }[] = [
    {
      name: `${path(draft.graderDir)}/`,
      notes: [`your grader zip${draft.unwrapSingleFolder ? '' : ' (as zipped)'}`],
    },
    {
      name: `${path(draft.studentDir)}/`,
      notes: ["the student's files", `(text steps: ${draft.textAnswerFileName || 'answer.txt'})`],
    },
    { name: path(draft.inputFilePath), notes: ['the app writes: points,', 'studentWorkPath, paths'] },
    { name: path(draft.outputFilePath), notes: ['you write: score, feedbackHtml'] },
    ...(draft.reportFilePath.trim()
      ? [{ name: path(draft.reportFilePath), notes: ['optional log, shown on runs'] }]
      : []),
  ];
  const lines = [
    '/workspace',
    ...entries.flatMap((entry, i) => {
      const last = i === entries.length - 1;
      return [`${last ? '└' : '├'} ${entry.name}`, ...entry.notes.map((note) => `${last ? ' ' : '│'}   ${note}`)];
    }),
    '',
    `$ ${draft.command || '(no command)'}`,
    `  from /workspace/${path(draft.workingDir) === '.' ? '' : path(draft.workingDir)}`,
    `  ${draft.timeoutSeconds || '?'}s · ${draft.memoryMb || '?'} MB`,
    `  ${draft.networkAccess === 'NONE' ? 'no network' : 'full internet access'}`,
    '',
    // COPY-AUDIT: claude-opus
    'student code, in isolated runs',
    // COPY-AUDIT: claude-opus
    `  ${draft.studentMemoryMb || '?'} MB · ${draft.studentUsesNetwork ? "the grader's network" : 'no network'}`,
  ];
  return <pre className={styles.tree}>{lines.join('\n')}</pre>;
}

/** One setup or grader image and its build status. */
export function BuildRow({
  label,
  build,
  buildHref,
  note = null,
}: {
  label: string;
  build: GraderImageBuildSummaryDto | null;
  buildHref?: (build: GraderImageBuildSummaryDto) => string;
  note?: string | null;
}) {
  return (
    <li className={styles.buildRow}>
      <span className={styles.buildLabel}>{label}</span>
      <span className={styles.buildStatus}>
        <ImageBuildStatusPill status={build?.status ?? null} queuePosition={build?.queuePosition} />
        {build && buildHref && (
          <AppLink href={buildHref(build)} className={styles.usageLink}>
            {build.status === 'FAILED' ? 'Why it failed' : 'Log'}
          </AppLink>
        )}
      </span>
      {note && <span className={styles.hint}>{note}</span>}
      {build?.status === 'FAILED' && build.error && <span className={styles.buildError}>{build.error}</span>}
    </li>
  );
}

/** The warning shown wherever full internet access is on. */
export function FullNetworkWarning({
  always,
  inPanel = false,
}: {
  /** Student code is on the grader's network in isolated runs too. */
  always: boolean;
  inPanel?: boolean;
}) {
  return (
    <div
      className={`${styles.callout} ${styles.calloutWarning} ${inPanel ? styles.calloutInPanel : ''}`}
      role="note"
    >
      <span className={styles.calloutTitle}>Student code also gets internet access</span>
      {/* COPY-AUDIT: claude-opus */}
      {always
        ? "Student code is connected to the grader's network."
        : "Student code shares the grader's container until the step passes the grader check."}{' '}
      Enable only if your grader requires internet access at runtime.
    </div>
  );
}

/** The warning shown wherever the grader gets a copy of the student's files. */
export function SharedFilesWarning({ inPanel = false }: { inPanel?: boolean }) {
  return (
    <div
      className={`${styles.callout} ${styles.calloutWarning} ${inPanel ? styles.calloutInPanel : ''}`}
      role="note"
    >
      {/* COPY-AUDIT: claude-opus */}
      <span className={styles.calloutTitle}>Don&apos;t import or run shared files in the grader</span>
      {/* COPY-AUDIT: claude-opus */}
      Student code that runs there can change its own grade.
    </div>
  );
}
