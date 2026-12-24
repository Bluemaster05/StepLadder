'use client';

import Link from 'next/link';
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
          <Link href={buildHref(build)} className={styles.usageLink}>
            {build.status === 'FAILED' ? 'Why it failed' : 'Log'}
          </Link>
        )}
      </span>
      {note && <span className={styles.hint}>{note}</span>}
      {build?.status === 'FAILED' && build.error && <span className={styles.buildError}>{build.error}</span>}
    </li>
  );
}

/** The warning shown wherever full internet access is on. */
export function FullNetworkWarning({ inPanel = false }: { inPanel?: boolean }) {
  return (
    <div
      className={`${styles.callout} ${styles.calloutWarning} ${inPanel ? styles.calloutInPanel : ''}`}
      role="note"
    >
      <span className={styles.calloutTitle}>The student&apos;s code gets internet access too.</span>
      Student code runs in the same container as your grader, so with full access it can download
      tools, send data out, or reach other machines. Only turn this on if your grader really needs the
      internet while it runs.
    </div>
  );
}
