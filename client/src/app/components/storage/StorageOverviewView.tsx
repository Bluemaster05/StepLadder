'use client';

import { StorageOverviewSkeleton } from './StorageSkeletons';
import { LoadingText } from '@/app/components/skeleton';
import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import { useNow } from '@/app/components/grading-status';
import { formatDateTime, formatRelativeTime } from '@/app/components/grading-runs/types';
import styles from '@/app/components/grading-runs/grading-runs.module.css';
import { Pager, usePagedList } from '@/app/components/pager';
import { InfoTip, TIPS, TipText } from '@/app/components/tooltip';
import storageStyles from './storage.module.css';
import { ImagesTable } from './ImagesTable';
import { LabsTable } from './LabsTable';
import { CoursesTable } from './CoursesTable';
import { UsageMeter } from './UsageMeter';
import {
  formatBytes,
  ownerTotalBytes,
  percentOf,
  sortOwners,
  STORAGE_PAGE_SIZE,
  type ImageUsageDto,
  type OwnerSort,
  type StorageOverviewDto,
} from './types';

export interface StorageOverviewViewProps {
  overview: StorageOverviewDto | null;
  loading: boolean;
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  /** The action being sent: "refresh", "dangling", "image:<id>" or "lab:<id>" */
  pendingAction: string | null;
  onRefresh: () => void;
  onPruneDangling: () => void;
  onRemoveImage: (imageId: string) => void;
  onPruneLabRuns: (labId: number) => void;
  /** False for platform viewers, who can't measure again or free space */
  canManage: boolean;
  userHref: (userId: number) => string;
  /** Null when the user can't open other people's labs */
  labHref: ((labId: number) => string) | null;
}

const TOP_TABLES = 8;

/** The platform's Storage page, for admins and viewers: files, Docker images, database, by person, course and lab. */
export function StorageOverviewView({
  overview,
  loading,
  error,
  onRetry,
  pendingAction,
  onRefresh,
  onPruneDangling,
  onRemoveImage,
  onPruneLabRuns,
  canManage,
  userHref,
  labHref,
}: StorageOverviewViewProps) {
  const now = useNow(true);
  // UI-only: people table sort and the cleanup confirmation
  const [sort, setSort] = useState<OwnerSort>('total');
  const [personSearch, setPersonSearch] = useState('');
  const [confirmCleanup, setConfirmCleanup] = useState(false);

  const files = overview?.files;
  const docker = overview?.docker;
  const refreshing = Boolean(files?.refreshing || docker?.refreshing);
  const removingId = pendingAction?.startsWith('image:') ? pendingAction.slice(6) : null;
  const pruningLabId = pendingAction?.startsWith('lab:') ? Number(pendingAction.slice(4)) : null;
  const usageHref = (usage: ImageUsageDto) =>
    usage.type === 'LAB' && usage.id !== null
      ? (labHref?.(usage.id) ?? null)
      : usage.type === 'CONFIG' && usage.id !== null
        ? `/teacher/grader-configs/${usage.id}`
        : null;

  const personQuery = personSearch.trim().toLowerCase();
  const people = sortOwners(overview?.owners ?? [], sort).filter(
    ({ user }) =>
      !personQuery || user.name.toLowerCase().includes(personQuery) || user.email.toLowerCase().includes(personQuery)
  );
  const { pageItems: peopleRows, pager: peoplePager, listRef: peopleRef } = usePagedList(people, { pageSize: STORAGE_PAGE_SIZE, resetKey: `${sort} ${personQuery}` });

  const sortHeader = (key: OwnerSort, label: string, info?: string) => (
    <th scope="col" className={key === 'name' ? undefined : storageStyles.numeric} aria-sort={sort === key ? 'descending' : 'none'}>
      <button
        type="button"
        className={`${storageStyles.sortButton} ${sort === key ? storageStyles.sortActive : ''}`}
        onClick={() => setSort(key)}
      >
        {label}
      </button>
      {info && (
        <>
          {' '}
          <InfoTip label={label}>{info}</InfoTip>
        </>
      )}
    </th>
  );

  return (
    <div className={styles.container}>
      <div className={styles.titleWrapper}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Storage</h1>
          <div className={styles.titleLine} aria-hidden="true" />
        </div>
        <div className={storageStyles.headerActions}>
          {canManage && (
            <button
              type="button"
              className={styles.button}
              disabled={refreshing || pendingAction === 'refresh'}
              onClick={onRefresh}
            >
              {refreshing ? 'Measuring...' : 'Measure again'}
            </button>
          )}
          <span className={storageStyles.measured}>
            <LoadingText loading={loading && !overview} width="min(44ch, 70vw)">
              Files measured{' '}
              {files?.measuredAt ? (
                <span title={formatDateTime(files.measuredAt)}>{formatRelativeTime(files.measuredAt, now)}</span>
              ) : (
                'never'
              )}
              {' · '}Docker measured{' '}
              {docker?.measuredAt ? (
                <span title={formatDateTime(docker.measuredAt)}>{formatRelativeTime(docker.measuredAt, now)}</span>
              ) : (
                'never'
              )}
            </LoadingText>
          </span>
        </div>
      </div>

      {docker?.error && (
        <div className={`${styles.callout} ${styles.calloutWarning}`} role="alert">
          {docker.error}
        </div>
      )}

      {loading && !overview ? (
        <StorageOverviewSkeleton />
      ) : !overview || !files || !docker ? (
        error && <LoadError message={error} onRetry={onRetry} />
      ) : (
        <>
          <div className={storageStyles.meters}>
            <UsageMeter
              title="Storage volume"
              location={files.storageRoot}
              segments={[
                { label: 'StepLadder files', bytes: files.totalBytes, tone: 'main' },
                // Docker's data shares this drive: its disk file (Docker Desktop) or data root
                ...(docker.host?.sameDriveAsFiles
                  ? [
                      {
                        label: docker.host.kind === 'DISK_FILE' ? "Docker's disk file" : 'Docker images and cache',
                        bytes: docker.host.bytes,
                        tone: 'second' as const,
                      },
                    ]
                  : []),
              ]}
              disk={files.disk}
            />
            <UsageMeter
              title="Docker disk"
              location={docker.disk ? docker.disk.path : docker.rootDir}
              segments={[
                { label: `Images (${overview.images.length})`, bytes: docker.imagesBytes + docker.containersBytes, tone: 'main' },
                { label: 'Build cache', bytes: docker.buildCacheBytes, tone: 'second' },
              ]}
              disk={docker.disk}
              unknownNote={canManage ? 'Free space unknown: measure again with the worker running' : 'Free space unknown'}
            />
          </div>
          <div className={styles.counters}>
            <div className={styles.counter}>
              <span className={styles.counterValue}>{formatBytes(docker.danglingBytes + docker.buildCacheReclaimableBytes)}</span>
              <span className={styles.counterLabel}>Reclaimable Docker cache</span>
            </div>
            <div className={styles.counter}>
              <span className={styles.counterValue}>{formatBytes(files.unattributedBytes)}</span>
              <span className={styles.counterLabel}>Unattributed files</span>
            </div>
            <div className={styles.counter}>
              <span className={styles.counterValue}>{formatBytes(overview.database.totalBytes)}</span>
              <span className={styles.counterLabel}>Database</span>
            </div>
          </div>

          <section className={styles.section} aria-labelledby="storage-images">
            <h2 id="storage-images" className={styles.sectionTitle}>
              Docker image cache
            </h2>
            <p className={storageStyles.sectionNote}>
              {canManage && 'Removing an image is safe; the next run rebuilds it if needed.'}
              <span className={storageStyles.phoneOnly}>
                {' '}
                &apos;Frees&apos; excludes layers shared with other images.
              </span>
            </p>
            <div className={`${styles.panel} ${storageStyles.cleanupPanel}`}>
              <div className={storageStyles.cleanupFacts}>
                <span>
                  <strong>{docker.danglingImages}</strong> <TipText tip={TIPS.dangling}>dangling</TipText> images ({formatBytes(docker.danglingBytes)})
                </span>
                <span>
                  Build cache <strong>{formatBytes(docker.buildCacheBytes)}</strong> (
                  {formatBytes(docker.buildCacheReclaimableBytes)} unused)
                </span>
                <span>
                  <strong>{docker.stoppedContainers}</strong> stopped of {docker.containers} containers
                </span>
                {docker.lastCleanup && (
                  <span className={styles.cellSub} title={formatDateTime(docker.lastCleanup.at)}>
                    Last cleanup {formatRelativeTime(docker.lastCleanup.at, now)}: freed{' '}
                    {formatBytes(docker.lastCleanup.imageBytesReclaimed + docker.lastCleanup.buildCacheBytesReclaimed)}
                  </span>
                )}
                {docker.lastRemoval && (
                  <span className={styles.cellSub} title={formatDateTime(docker.lastRemoval.at)}>
                    Last removal {formatRelativeTime(docker.lastRemoval.at, now)}: {docker.lastRemoval.removed} removed
                    {docker.lastRemoval.kept > 0 ? `, ${docker.lastRemoval.kept} kept (still in use)` : ''}
                  </span>
                )}
              </div>
              {!canManage ? null : confirmCleanup ? (
                <span className={storageStyles.confirmActions}>
                  <button
                    type="button"
                    className={`${styles.button} ${styles.buttonPrimary}`}
                    onClick={() => {
                      setConfirmCleanup(false);
                      onPruneDangling();
                    }}
                  >
                    Confirm
                  </button>
                  <button type="button" className={styles.button} onClick={() => setConfirmCleanup(false)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className={`${styles.button} ${storageStyles.longButton}`}
                  disabled={pendingAction === 'dangling' || docker.refreshing}
                  onClick={() => setConfirmCleanup(true)}
                >
                  Remove dangling images and build cache
                </button>
              )}
            </div>
            {docker.measuredAt ? (
              <ImagesTable
                images={overview.images}
                now={now}
                filterable
                onRemove={canManage ? onRemoveImage : undefined}
                removingId={removingId}
                usageHref={usageHref}
              />
            ) : (
              <div className={styles.emptyState}>
                {docker.refreshing
                  ? 'The worker is measuring Docker...'
                  : canManage
                    ? "Docker hasn't been measured yet. Measure again with a grading worker running."
                    : "Docker hasn't been measured yet."}
              </div>
            )}
          </section>

          <section className={styles.section} aria-labelledby="storage-files">
            <h2 id="storage-files" className={styles.sectionTitle}>
              Files
            </h2>
            {files.storageRoot && (
              <p className={storageStyles.sectionNote}>
                <span className={styles.mono}>{files.storageRoot}</span>
                {files.unattributedBytes > 0 &&
                  ` · ${formatBytes(files.unattributedBytes)} unattributed (orphaned or incomplete uploads).`}
              </p>
            )}
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Category</th>
                    <th scope="col" className={storageStyles.numeric}>
                      Files
                    </th>
                    <th scope="col" className={storageStyles.numeric}>
                      Size
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {files.categories.map((category) => (
                    <tr key={category.key}>
                      <td data-label="Category">
                        <span className={styles.cellMain}>{category.label}</span>
                        <div className={storageStyles.bar} aria-hidden="true">
                          <div
                            className={storageStyles.barFill}
                            style={{ width: `${percentOf(category.bytes, files.totalBytes)}%` }}
                          />
                        </div>
                      </td>
                      <td data-label="Files" className={storageStyles.numeric}>
                        {category.files}
                      </td>
                      <td data-label="Size" className={storageStyles.numeric}>
                        {formatBytes(category.bytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={styles.section} aria-labelledby="storage-people">
            <h2 id="storage-people" className={styles.sectionTitle}>
              By person
            </h2>
            <p className={storageStyles.sectionNote}>
              <span className={storageStyles.phoneOnly}>
                Owned includes course materials, labs, and student submissions; Uploads counts direct uploads.{' '}
              </span>
              Shared images are counted per user.
            </p>
            {overview.owners.length === 0 ? (
              <div className={styles.emptyState}>Nothing measured yet.</div>
            ) : (
              <>
                <input
                  type="search"
                  className={storageStyles.peopleSearch}
                  placeholder="Search by name or email"
                  aria-label="Search people"
                  value={personSearch}
                  onChange={(e) => setPersonSearch(e.target.value)}
                />
                <div className={styles.tableWrapper} ref={peopleRef}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        {sortHeader('name', 'Person')}
                        {sortHeader('files', 'Owned files', TIPS.ownedFiles)}
                        {sortHeader('own', 'Uploads', TIPS.uploads)}
                        {sortHeader('images', 'Images')}
                        {sortHeader('total', 'Total')}
                      </tr>
                    </thead>
                    <tbody>
                      {peopleRows.map((owner) => (
                        <tr key={owner.user.id}>
                          <td data-label="Person">
                            <AppLink href={userHref(owner.user.id)} className={styles.rowLink} isRow>
                              <span className={styles.cellMain}>{owner.user.name}</span>
                            </AppLink>
                            <span className={styles.cellSub}>{owner.user.email}</span>
                          </td>
                          <td data-label="Owned files" className={storageStyles.numeric}>
                            {formatBytes(owner.filesBytes)}
                          </td>
                          <td data-label="Uploads" className={storageStyles.numeric}>
                            {formatBytes(owner.ownBytes)}
                          </td>
                          <td data-label="Images" className={storageStyles.numeric}>
                            <span className={styles.cellMain}>{formatBytes(owner.imagesBytes)}</span>
                            {owner.images > 0 && (
                              <span className={styles.cellSub}>
                                {owner.images} image{owner.images === 1 ? '' : 's'}
                                {owner.sharedImages > 0 ? `, ${owner.sharedImages} shared` : ''}
                              </span>
                            )}
                          </td>
                          <td data-label="Total" className={storageStyles.numeric}>
                            <span className={styles.cellMain}>{formatBytes(ownerTotalBytes(owner))}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {people.length === 0 && <div className={styles.emptyState}>No one matches your search.</div>}
                <Pager {...peoplePager} label="People pages" />
              </>
            )}
          </section>

          <section className={styles.section} aria-labelledby="storage-labs">
            <h2 id="storage-labs" className={styles.sectionTitle}>
              Playground labs
            </h2>
            <LabsTable
              labs={overview.labs}
              showOwner
              pruningLabId={pruningLabId}
              onPruneRuns={canManage ? onPruneLabRuns : undefined}
              labHref={labHref}
            />
          </section>

          <section className={styles.section} aria-labelledby="storage-courses">
            <h2 id="storage-courses" className={styles.sectionTitle}>
              Courses
            </h2>
            <CoursesTable courses={overview.courses} showTeacher />
          </section>

          <section className={styles.section} aria-labelledby="storage-database">
            <h2 id="storage-database" className={styles.sectionTitle}>
              Database
            </h2>
            <p className={storageStyles.sectionNote}>
              Largest tables by size.
            </p>
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Table</th>
                    <th scope="col" className={storageStyles.numeric}>
                      Size
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {overview.database.tables.slice(0, TOP_TABLES).map((table) => (
                    <tr key={table.name}>
                      <td data-label="Table">
                        <span className={styles.mono}>{table.name}</span>
                      </td>
                      <td data-label="Size" className={storageStyles.numeric}>
                        {formatBytes(table.bytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
