'use client';

import { ConfigPageSkeleton } from './ConfigSkeletons';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import { ImageBuildStatusPill } from '@/app/components/grading-runs/ImageBuildStatusPill';
import { RunLogViewer } from '@/app/components/grading-runs/RunLogViewer';
import type { GraderImageBuildDto } from './types';
import styles from './grader-configs.module.css';

export interface GraderImageBuildViewProps {
  backHref: string;
  loading: boolean;
  loadError: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  build: GraderImageBuildDto | null;
}

const KIND_TITLES: Record<GraderImageBuildDto['kind'], string> = {
  SETUP: 'Setup image',
  GRADER: 'Grader image',
};

const KIND_DESCRIPTIONS: Record<GraderImageBuildDto['kind'], string> = {
  SETUP: 'Shared across all steps using this config.',
  GRADER: "Built from the step's grader archive and build command.",
};

function formatTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : '–';
}

function formatSize(bytes: number | null): string {
  if (bytes === null) return '–';
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

/** One setup or grader image build: its status, Docker's output and the Dockerfile. */
export function GraderImageBuildView({ backHref, loading, loadError, onRetry, build }: GraderImageBuildViewProps) {
  const back = (
    <AppLink href={backHref} className={styles.backLink}>
      <span aria-hidden="true">←</span> Back to the grader config
    </AppLink>
  );

  if (!build) {
    return (
      <div className={styles.container}>
        {back}
        {loading ? (
          <ConfigPageSkeleton label="Loading image build..." kind="facts" panels={[6, 8]} hasSubtitle hasRail={false} />
        ) : (
          <LoadError message={loadError ?? 'This image build was not found.'} onRetry={onRetry} />
        )}
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {back}
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{KIND_TITLES[build.kind]}</h1>
          <ImageBuildStatusPill status={build.status} queuePosition={build.queuePosition} />
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <p className={styles.subtitle}>{KIND_DESCRIPTIONS[build.kind]}</p>
      </div>

      {build.status === 'FAILED' && build.error && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          <span className={styles.calloutTitle}>
            {build.retryable
              ? 'Server build error. The image will rebuild on the next submission.'
              : 'The build failed.'}
          </span>
          {build.error}
        </div>
      )}

      <section className={styles.panel} aria-labelledby="build-details-title">
        <h2 id="build-details-title" className={styles.sectionTitle}>
          Details
        </h2>
        <dl className={styles.buildDetails}>
          <dt>Image</dt>
          <dd className={styles.mono}>{build.tag}</dd>
          <dt>Queued</dt>
          <dd>{formatTime(build.queuedAt)}</dd>
          <dt>Started</dt>
          <dd>{formatTime(build.startedAt)}</dd>
          <dt>Finished</dt>
          <dd>{formatTime(build.finishedAt)}</dd>
          <dt>Size</dt>
          <dd>{formatSize(build.sizeBytes)}</dd>
          <dt>Last used by a run</dt>
          <dd>{formatTime(build.lastUsedAt)}</dd>
        </dl>
      </section>

      <section className={styles.panel} aria-labelledby="build-output-title">
        <h2 id="build-output-title" className={styles.sectionTitle}>
          Build output
        </h2>
        <RunLogViewer
          key={build.id}
          tabs={[
            {
              key: 'log',
              label: 'Log',
              content: build.log,
              truncated: build.logTruncated,
              emptyText: build.status === 'QUEUED' ? 'Waiting to start.' : 'No output yet.',
            },
            { key: 'dockerfile', label: 'Dockerfile', content: build.dockerfile, emptyText: '' },
          ]}
        />
      </section>
    </div>
  );
}
