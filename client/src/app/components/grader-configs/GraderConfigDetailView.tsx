'use client';

import { ConfigPageSkeleton } from './ConfigSkeletons';
import { Skeleton } from '@/app/components/skeleton';
import { AppLink } from '@/app/components/app-link';
import type { ReactNode } from 'react';
import { LoadError } from '@/app/components/load-error';
import {
  GRADER_STATE_LABELS,
  NETWORK_LABELS,
  draftFromConfig,
  type GraderConfigBuildsDto,
  type GraderConfigResponseDto,
  type GraderConfigUsageDto,
  type GraderConfigUsageStepDto,
  type GraderImageBuildSummaryDto,
  type GraderLimitsDto,
} from './types';
import { BuildRow, ContractPreview, FullNetworkWarning, SharedFilesWarning } from './GraderConfigParts';
import { Pager } from '@/app/components/pager';
import styles from './grader-configs.module.css';

export interface GraderConfigDetailViewProps {
  backHref: string;
  editHref: string;
  loading: boolean;
  loadError: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  config: GraderConfigResponseDto | null;
  limits: GraderLimitsDto | null;
  /** Steps using this config, in the user's courses. */
  /** One page of the steps using it */
  usage: GraderConfigUsageDto | null;
  /** Why the steps using it couldn't be loaded */
  usageError: string | null;
  onRetryUsage: () => void;
  onUsagePageChange: (page: number) => void;
  /** Null for a step in a course the user can't open */
  usageHref: (step: GraderConfigUsageStepDto) => string | null;
  /** Usage covers every course (platform admins and viewers), not only the user's own */
  isPlatformWide: boolean;
  /** Whether the user can have configs of their own: a student who is a platform viewer can't */
  canCreate: boolean;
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
  onRetry,
  config,
  limits,
  usage,
  usageError,
  onRetryUsage,
  onUsagePageChange,
  usageHref,
  isPlatformWide,
  canCreate,
  onDuplicate,
  isDuplicating,
  onExport,
  exporting,
  builds,
  onBuildsPageChange,
  buildHref,
  onRebuild,
  rebuilding,
}: GraderConfigDetailViewProps) {
  const back = (
    <AppLink href={backHref} className={styles.backLink}>
      <span aria-hidden="true">←</span> All grader configs
    </AppLink>
  );

  if (!config) {
    return (
      <div className={styles.container}>
        {back}
        {loading ? (
          <ConfigPageSkeleton
            label="Loading grader config..."
            kind="facts"
            panels={[2, 4, 3, 1, 6, 5]}
            buttons={['52px', '92px', '104px']}
          />
        ) : (
          <LoadError message={loadError ?? 'This grader config could not be found.'} onRetry={onRetry} />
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
          <p className={styles.subtitle}>Default config used by autograded steps without an explicit config.</p>
        )}
        <div className={styles.titleActions}>
          {config.canEdit && (
            <AppLink href={editHref} className={`${styles.button} ${styles.buttonPrimary}`}>
              Edit
            </AppLink>
          )}
          {canCreate && (
            <button type="button" className={styles.button} onClick={onDuplicate} disabled={isDuplicating}>
              {isDuplicating ? 'Copying...' : 'Duplicate'}
            </button>
          )}
          <button type="button" className={styles.button} onClick={onExport} disabled={exporting}>
            {exporting ? 'Exporting...' : 'Export JSON'}
          </button>
        </div>
      </div>

      {!config.canEdit && canCreate && (
        <div className={styles.callout} role="note">
          <span className={styles.calloutTitle}>
            {config.isSystemDefault
              ? 'Only platform admins can change the app default.'
              : 'Only the owner can edit this config.'}
          </span>
          Duplicate it to create an editable copy.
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
            {config.networkAccess === 'FULL' && (
              <FullNetworkWarning always={config.studentNetwork === 'GRADER'} inPanel />
            )}
          </Section>

          {/* COPY-AUDIT: claude-opus */}
          <Section id="student-title" title="Student code">
            {/* COPY-AUDIT: claude-opus */}
            <p className={`${styles.hint} ${styles.panelIntro}`}>
              Used in isolated runs, where student code has its own container.
            </p>
            <dl className={styles.details}>
              {/* COPY-AUDIT: claude-opus */}
              <dt>Memory limit</dt>
              <dd>{config.studentMemoryMb} MB</dd>
              {/* COPY-AUDIT: claude-opus */}
              <dt>Network</dt>
              <dd>{config.studentNetwork === 'GRADER' ? "The grader's network" : 'No network access'}</dd>
              {/* COPY-AUDIT: claude-opus */}
              <dt>Submitted files</dt>
              <dd>{config.shareSubmission ? 'Shared with the grader (read-only)' : 'Not shared with the grader'}</dd>
            </dl>
            {config.shareSubmission && <SharedFilesWarning inPanel />}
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
              <p className={styles.detailsEmpty}>No setup command.</p>
            )}
          </Section>

          <Section id="files-title" title="Paths">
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

          <Section id="run-title" title="Execution">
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
              <dd>{config.allowDocker ? 'Allowed' : 'Off'}</dd>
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
              Workspace layout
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
            </section>
          )}

          <section className={styles.panel} aria-labelledby="usage-title">
            <h2 id="usage-title" className={styles.sectionTitle}>
              Used by {usageCount > 0 ? `${usageCount} step${usageCount === 1 ? '' : 's'}` : ''}
            </h2>
            {!usage && usageError ? (
              <LoadError message={usageError} onRetry={onRetryUsage} />
            ) : !usage ? (
              <ul className={styles.usageList}>
                {['88%', '72%', '80%'].map((width) => (
                  <li key={width}>
                    <Skeleton width={width} />
                  </li>
                ))}
              </ul>
            ) : usage.total === 0 ? (
              <p className={styles.notice}>{isPlatformWide ? 'No autograded steps use this config.' : 'None of your autograded steps use this config.'}</p>
            ) : (
              <>
                <ul className={styles.usageList}>
                  {usage.items.map((step) => {
                    const href = usageHref(step);
                    const label = `${step.courseTitle} › ${step.assignmentTitle} › Step ${step.stepOrder}`;
                    return (
                      <li key={step.stepId}>
                        {href ? (
                          <AppLink href={href} className={styles.usageLink}>
                            {label}
                          </AppLink>
                        ) : (
                          label
                        )}
                        {step.graderState && step.graderState !== 'READY' && (
                          <span
                            className={`${styles.tag} ${styles.usageTag} ${step.graderState === 'WAITING' ? styles.tagWarning : ''}`}
                          >
                            {GRADER_STATE_LABELS[step.graderState]}
                          </span>
                        )}
                      </li>
                    );
                  })}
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
