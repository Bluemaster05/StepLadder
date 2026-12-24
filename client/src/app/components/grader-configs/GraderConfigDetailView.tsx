'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  NETWORK_LABELS,
  draftFromConfig,
  type GraderConfigBuildsDto,
  type GraderConfigResponseDto,
  type GraderConfigUsageDto,
  type GraderConfigUsageStepDto,
  type GraderImageBuildSummaryDto,
  type GraderLimitsDto,
} from './types';
import { BuildRow, ContractPreview, FullNetworkWarning } from './GraderConfigParts';
import { Pager } from '@/app/components/pager';
import styles from './grader-configs.module.css';

export interface GraderConfigDetailViewProps {
  backHref: string;
  editHref: string;
  loading: boolean;
  loadError: string | null;
  config: GraderConfigResponseDto | null;
  limits: GraderLimitsDto | null;
  /** Steps using this config, in the user's courses. */
  /** One page of the steps using it */
  usage: GraderConfigUsageDto | null;
  onUsagePageChange: (page: number) => void;
  usageHref: (step: GraderConfigUsageStepDto) => string;
  actionError: string | null;
  onDuplicate: () => void;
  isDuplicating: boolean;
  onExport: () => void;
  exporting: boolean;
  /** One page of the steps with built images */
  builds: GraderConfigBuildsDto | null;
  onBuildsPageChange: (page: number) => void;
  buildHref: (build: GraderImageBuildSummaryDto) => string;
  onRebuild: () => void;
  rebuilding: boolean;
  rebuildMessage: string | null;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <h2 id={id} className={styles.sectionTitle}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A path or file name, or a muted "Not set" when empty. */
function Value({ value, mono = true }: { value: string | null | undefined; mono?: boolean }) {
  if (!value?.trim()) return <span className={styles.detailsEmpty}>Not set</span>;
  return mono ? <code>{value}</code> : <>{value}</>;
}

/** Everything about one grader config on a single page. Changes happen on the edit page. */
export function GraderConfigDetailView({
  backHref,
  editHref,
  loading,
  loadError,
  config,
  limits,
  usage,
  onUsagePageChange,
  usageHref,
  actionError,
  onDuplicate,
  isDuplicating,
  onExport,
  exporting,
  builds,
  onBuildsPageChange,
  buildHref,
  onRebuild,
  rebuilding,
  rebuildMessage,
}: GraderConfigDetailViewProps) {
  const back = (
    <Link href={backHref} className={styles.backLink}>
      <span aria-hidden="true">←</span> All grader configs
    </Link>
  );

  if (!config) {
    return (
      <div className={styles.container}>
        {back}
        {loading ? (
          <div className={styles.emptyState}>Loading grader config...</div>
        ) : (
          <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
            {loadError ?? 'This grader config could not be found.'}
          </div>
        )}
      </div>
    );
  }

  const image = limits?.images.find((i) => i.image === config.image);
  const usageCount = usage?.total ?? config.usageCount;

  return (
    <div className={styles.container}>
      {back}

      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{config.name}</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        {config.isSystemDefault && (
          <p className={styles.subtitle}>The app default, used by every autograded step that doesn&apos;t choose its own config.</p>
        )}
        <div className={styles.titleActions}>
          {config.canEdit && (
            <Link href={editHref} className={`${styles.button} ${styles.buttonPrimary}`}>
              Edit
            </Link>
          )}
          <button type="button" className={styles.button} onClick={onDuplicate} disabled={isDuplicating}>
            {isDuplicating ? 'Copying...' : 'Duplicate'}
          </button>
          <button type="button" className={styles.button} onClick={onExport} disabled={exporting}>
            {exporting ? 'Exporting...' : 'Export JSON'}
          </button>
        </div>
      </div>

      {!config.canEdit && (
        <div className={styles.callout} role="note">
          <span className={styles.calloutTitle}>Only platform admins can change the app default.</span>
          Duplicate it to make your own version you can edit.
        </div>
      )}

      {actionError && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          {actionError}
        </div>
      )}

      <div className={styles.formLayout}>
        <div>
          <Section id="overview-title" title="Name and notes">
            <dl className={styles.details}>
              <dt>Description</dt>
              <dd>
                {config.description?.trim() ? (
                  <p className={styles.detailsBlock}>{config.description}</p>
                ) : (
                  <span className={styles.detailsEmpty}>None</span>
                )}
              </dd>
              <dt>Notes</dt>
              <dd>
                {config.notes?.trim() ? (
                  <p className={styles.detailsBlock}>{config.notes}</p>
                ) : (
                  <span className={styles.detailsEmpty}>None</span>
                )}
              </dd>
            </dl>
          </Section>

          <Section id="environment-title" title="Environment">
            <dl className={styles.details}>
              <dt>Image</dt>
              <dd>
                {image ? (
                  <>
                    {image.name} <span className={styles.hint}>({image.environment})</span>
                    <br />
                    <code>{config.image}</code>
                  </>
                ) : (
                  <code>{config.image}</code>
                )}
              </dd>
              <dt>Time limit</dt>
              <dd>{config.timeoutSeconds} seconds</dd>
              <dt>Memory limit</dt>
              <dd>{config.memoryMb} MB</dd>
              <dt>Network access</dt>
              <dd>{NETWORK_LABELS[config.networkAccess]}</dd>
            </dl>
            {config.networkAccess === 'FULL' && <FullNetworkWarning inPanel />}
          </Section>

          <Section id="setup-title" title="Setup">
            {config.setupCommand?.trim() ? (
              <>
                <p className={`${styles.hint} ${styles.panelIntro}`}>
                  Runs once as root and is saved into the grader&apos;s image.
                </p>
                <pre className={styles.codeBlock}>{config.setupCommand}</pre>
              </>
            ) : (
              <p className={styles.detailsEmpty}>No setup command. Graders run on the image as it is.</p>
            )}
          </Section>

          <Section id="files-title" title="Files in and out">
            <p className={`${styles.hint} ${styles.panelIntro}`}>
              Relative to <code>/workspace</code> in the container.
            </p>
            <dl className={styles.details}>
              <dt>Grader folder</dt>
              <dd><Value value={config.graderDir} /></dd>
              <dt>Student folder</dt>
              <dd><Value value={config.studentDir} /></dd>
              <dt>Input file</dt>
              <dd><Value value={config.inputFilePath} /></dd>
              <dt>Output file</dt>
              <dd><Value value={config.outputFilePath} /></dd>
              <dt>Report file</dt>
              <dd><Value value={config.reportFilePath} /></dd>
              <dt>Text answer file</dt>
              <dd><Value value={config.textAnswerFileName} /></dd>
            </dl>
          </Section>

          <Section id="run-title" title="Starting the grader">
            <dl className={styles.details}>
              <dt>Command</dt>
              <dd><Value value={config.command} /></dd>
              <dt>Working directory</dt>
              <dd><Value value={config.workingDir} /></dd>
              <dt>Single-folder zips</dt>
              <dd>{config.unwrapSingleFolder ? 'Unpacked from inside the folder' : 'Unpacked as zipped'}</dd>
              <dt>Activity log</dt>
              <dd>
                {!config.recordActivity
                  ? 'Off'
                  : config.recordFileOpens
                    ? 'On, including every file opened'
                    : 'On'}
              </dd>
              <dt>Docker</dt>
              <dd>{config.allowDocker ? 'Allowed: each run has its own Docker daemon' : 'Off'}</dd>
              {config.allowDocker && (
                <>
                  <dt>Docker images</dt>
                  <dd><Value value={config.dockerImages?.split('\n').join(', ') ?? null} /></dd>
                </>
              )}
            </dl>
          </Section>
        </div>

        <aside className={styles.contract} aria-labelledby="contract-title">
          <section className={styles.panel}>
            <h2 id="contract-title" className={styles.sectionTitle}>
              What your grader receives
            </h2>
            <ContractPreview draft={draftFromConfig(config)} />
          </section>

          {builds?.usesSetupImages && (
            <section className={styles.panel} aria-labelledby="image-title">
              <h2 id="image-title" className={styles.sectionTitle}>
                Image
              </h2>
              <ul className={styles.buildList}>
                {builds.setupImage !== null || config.setupCommand?.trim() || config.allowDocker ? (
                  <BuildRow label="Setup image" build={builds.setupImage} buildHref={buildHref} />
                ) : null}
                {builds.steps.map((step) => (
                  <BuildRow
                    key={step.stepId}
                    label={`${step.assignmentTitle} › Step ${step.stepOrder}`}
                    build={step.build}
                    buildHref={buildHref}
                    note={step.hasGradingFile ? null : 'No grader zip uploaded yet'}
                  />
                ))}
              </ul>
              <Pager {...builds} onPageChange={onBuildsPageChange} label="Image pages" />
              {config.canEdit && (
                <div className={styles.formActions}>
                  <button type="button" className={styles.button} onClick={onRebuild} disabled={rebuilding}>
                    {rebuilding ? 'Starting...' : 'Rebuild from scratch'}
                  </button>
                </div>
              )}
              {rebuildMessage && (
                <p className={styles.hint} role="status">
                  {rebuildMessage}
                </p>
              )}
            </section>
          )}

          <section className={styles.panel} aria-labelledby="usage-title">
            <h2 id="usage-title" className={styles.sectionTitle}>
              Used by {usageCount > 0 ? `${usageCount} step${usageCount === 1 ? '' : 's'}` : ''}
            </h2>
            {!usage ? (
              <p className={styles.notice}>Loading...</p>
            ) : usage.total === 0 ? (
              <p className={styles.notice}>None of your autograded steps use this config.</p>
            ) : (
              <>
                <ul className={styles.usageList}>
                  {usage.items.map((step) => (
                    <li key={step.stepId}>
                      <Link href={usageHref(step)} className={styles.usageLink}>
                        {step.courseTitle} › {step.assignmentTitle} › Step {step.stepOrder}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Pager {...usage} onPageChange={onUsagePageChange} label="Usage pages" />
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
