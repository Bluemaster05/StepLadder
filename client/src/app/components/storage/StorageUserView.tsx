'use client';

import { StorageUserSkeleton } from './StorageSkeletons';
import { LoadingText } from '@/app/components/skeleton';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import { useNow } from '@/app/components/grading-status';
import { formatDateTime, formatRelativeTime } from '@/app/components/grading-runs/types';
import styles from '@/app/components/grading-runs/grading-runs.module.css';
import { Pager, usePagedList } from '@/app/components/pager';
import storageStyles from './storage.module.css';
import { ImagesTable } from './ImagesTable';
import { LabsTable } from './LabsTable';
import { CoursesTable } from './CoursesTable';
import { formatBytes, OWN_LABELS, OWNED_LABELS, type OwnedUsageDto, type OwnUsageDto, type StorageUserDto,
  STORAGE_PAGE_SIZE,
} from './types';

export interface StorageUserViewProps {
  storage: StorageUserDto | null;
  loading: boolean;
  error: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  /** "lab:<id>" while a Delete old runs is being sent */
  pendingAction: string | null;
  /** Left out for platform viewers, who can't delete runs */
  onPruneLabRuns?: (labId: number) => void;
  /** Null when the user can't open other people's labs */
  labHref: ((labId: number) => string) | null;
  /** "My storage" for a teacher's own page, the person's name for an admin */
  title: string;
  /** Where "Storage" goes back to, for admins */
  backHref?: string;
}

const OWNED_KEYS = Object.keys(OWNED_LABELS) as (keyof OwnedUsageDto)[];
const OWN_KEYS = Object.keys(OWN_LABELS) as (keyof OwnUsageDto)[];

/** One person's storage: what they own, what they uploaded, their images, labs and courses. */
export function StorageUserView({
  storage,
  loading,
  error,
  onRetry,
  pendingAction,
  onPruneLabRuns,
  labHref,
  title,
  backHref,
}: StorageUserViewProps) {
  const now = useNow(true);
  const pruningLabId = pendingAction?.startsWith('lab:') ? Number(pendingAction.slice(4)) : null;
  const { pageItems: assignmentRows, pager: assignmentPager, listRef: assignmentsRef } = usePagedList(storage?.assignments.filter((a) => a.bytes > 0) ?? [], {
    pageSize: STORAGE_PAGE_SIZE,
  });
  const imagesBytes = storage?.images.reduce((t, image) => t + image.uniqueBytes, 0) ?? 0;

  return (
    <div className={styles.container}>
      {backHref && (
        <AppLink href={backHref} className={styles.backLink}>
          ← Storage
        </AppLink>
      )}
      {(storage || !error) && (
        <div className={styles.titleWrapper}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{title}</h1>
            <div className={styles.titleLine} aria-hidden="true" />
          </div>
          <p className={styles.subtitle}>
            <LoadingText loading={loading && !storage} width="42ch">
              {storage ? `${storage.user.email} · ` : ''}
              Files measured{' '}
              {storage?.measuredAt ? (
                <span title={formatDateTime(storage.measuredAt)}>{formatRelativeTime(storage.measuredAt, now)}</span>
              ) : (
                'never'
              )}
              {storage?.refreshing ? ' (measuring now)' : ''}
            </LoadingText>
          </p>
        </div>
      )}

      {loading && !storage ? (
        <StorageUserSkeleton panelRows={[OWNED_KEYS.length, OWN_KEYS.length]} />
      ) : !storage ? (
        error && <LoadError message={error} onRetry={onRetry} />
      ) : (
        <>
          <div className={styles.counters}>
            <div className={styles.counter}>
              <span className={styles.counterValue}>{formatBytes(storage.ownedBytes)}</span>
              <span className={styles.counterLabel}>Owned files</span>
            </div>
            <div className={styles.counter}>
              <span className={styles.counterValue}>{formatBytes(storage.ownBytes)}</span>
              <span className={styles.counterLabel}>Own uploads and runs</span>
            </div>
            <div className={styles.counter}>
              <span className={styles.counterValue}>{formatBytes(imagesBytes)}</span>
              <span className={styles.counterLabel}>Images ({storage.images.length})</span>
            </div>
          </div>

          <div className={`${styles.grid} ${styles.section}`}>
            <div className={styles.panel}>
              <h2 className={styles.sectionTitle}>Owned</h2>
              <dl className={styles.facts}>
                {OWNED_KEYS.map((key) => (
                  <div key={key} style={{ display: 'contents' }}>
                    <dt>{OWNED_LABELS[key]}</dt>
                    <dd>{formatBytes(storage.owned[key])}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className={styles.panel}>
              <h2 className={styles.sectionTitle}>Uploads and runs</h2>
              <dl className={styles.facts}>
                {OWN_KEYS.map((key) => (
                  <div key={key} style={{ display: 'contents' }}>
                    <dt>{OWN_LABELS[key]}</dt>
                    <dd>{formatBytes(storage.own[key])}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <section className={styles.section} aria-labelledby="user-images">
            <h2 id="user-images" className={styles.sectionTitle}>
              Docker images
            </h2>
            <p className={storageStyles.sectionNote}>
              Images used by configs, steps, and labs. Shared images appear for each user.
            </p>
            <ImagesTable
              images={storage.images}
              now={now}
              usageHref={(usage) => (usage.type === 'LAB' && usage.id !== null ? (labHref?.(usage.id) ?? null) : null)}
            />
          </section>

          <section className={styles.section} aria-labelledby="user-labs">
            <h2 id="user-labs" className={styles.sectionTitle}>
              Playground labs
            </h2>
            <LabsTable
              labs={storage.labs}
              showOwner={false}
              pruningLabId={pruningLabId}
              onPruneRuns={onPruneLabRuns}
              labHref={labHref}
            />
          </section>

          {storage.courses.length > 0 && (
            <section className={styles.section} aria-labelledby="user-courses">
              <h2 id="user-courses" className={styles.sectionTitle}>
                Courses
              </h2>
              <CoursesTable courses={storage.courses} showTeacher={false} />
            </section>
          )}

          {assignmentPager.total > 0 && (
            <section className={styles.section} aria-labelledby="user-assignments">
              <h2 id="user-assignments" className={styles.sectionTitle}>
                Assignments
              </h2>
              <div className={styles.tableWrapper} ref={assignmentsRef}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Assignment</th>
                      <th scope="col" className={storageStyles.numeric}>
                        Size
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignmentRows.map((assignment) => (
                      <tr key={assignment.id}>
                        <td data-label="Assignment">
                          <span className={styles.cellMain}>{assignment.title}</span>
                          <span className={styles.cellSub}>
                            {storage.courses.find((c) => c.id === assignment.courseId)?.title ?? ''}
                          </span>
                        </td>
                        <td data-label="Size" className={storageStyles.numeric}>
                          {formatBytes(assignment.bytes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager {...assignmentPager} label="Assignment pages" />
            </section>
          )}
        </>
      )}
    </div>
  );
}
