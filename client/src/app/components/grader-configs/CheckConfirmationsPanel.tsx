'use client';

import { LoadError } from '@/app/components/load-error';
import { Pager } from '@/app/components/pager';
import { Skeleton, SkeletonRegion } from '@/app/components/skeleton';
import type { CheckConfirmationsDto } from '@/lib/api/grader-configs.api';
import styles from './grader-configs.module.css';

export interface CheckConfirmationsPanelProps {
  /** One page of them; null until loaded. */
  confirmations: CheckConfirmationsDto | null;
  error: string | null;
  onRetry: () => void;
  search: string;
  onSearchChange: (search: string) => void;
  /** The rows are for a search, so none doesn't mean there are none. */
  isSearching: boolean;
  onPageChange: (page: number) => void;
}

/** Platform admins and viewers: steps graded on a teacher's word about files the check couldn't test. */
export function CheckConfirmationsPanel({
  confirmations,
  error,
  onRetry,
  search,
  onSearchChange,
  isSearching,
  onPageChange,
}: CheckConfirmationsPanelProps) {
  return (
    <section className={`${styles.panel} ${styles.confirmations}`} aria-labelledby="confirmations-title">
      {/* COPY-AUDIT: claude-opus */}
      <h2 id="confirmations-title" className={styles.sectionTitle}>
        Grader check confirmations
      </h2>
      {/* COPY-AUDIT: claude-opus */}
      <p className={`${styles.hint} ${styles.panelIntro}`}>
        Teachers confirmed that these graders never run the shared files the check couldn&apos;t test.
      </p>
      {error ? (
        <LoadError message={error} onRetry={onRetry} />
      ) : !confirmations ? (
        <SkeletonRegion label="Loading confirmations...">
          <Skeleton variant="block" height="38px" className={styles.searchSkeleton} />
          <ul className={styles.confirmationList}>
            {['64%', '52%', '70%'].map((width) => (
              <li key={width}>
                <span>
                  <Skeleton width={width} />
                </span>
                <span className={styles.configMeta}>
                  <Skeleton width="45%" />
                </span>
                <span className={styles.confirmationFiles}>
                  <Skeleton width="6ch" />
                </span>
              </li>
            ))}
          </ul>
        </SkeletonRegion>
      ) : confirmations.total === 0 && !isSearching && search === '' ? (
        // COPY-AUDIT: claude-opus
        <p className={styles.notice}>No confirmations yet.</p>
      ) : (
        <>
          {/* COPY-AUDIT: claude-opus */}
          <input
            type="search"
            className={`${styles.input} ${styles.listSearch}`}
            placeholder="Search by course, assignment or teacher"
            aria-label="Search confirmations"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {confirmations.total === 0 && (
            // COPY-AUDIT: claude-opus
            <p className={styles.notice}>No confirmations match your search.</p>
          )}
          <ul className={styles.confirmationList}>
            {confirmations.items.map((item) => {
              const more = item.notCoveredCount - item.notCovered.length;
              return (
                <li key={item.stepId}>
                  <span>
                    {item.courseTitle} › {item.assignmentTitle} › Step {item.stepOrder}
                  </span>
                  <span className={styles.configMeta}>
                    {item.confirmedByName ?? 'Deleted account'} ·{' '}
                    {new Date(item.confirmedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                  </span>
                  <details className={styles.confirmationFiles}>
                    <summary>
                      {item.notCoveredCount} {item.notCoveredCount === 1 ? 'file' : 'files'}
                    </summary>
                    <span className={styles.mono}>
                      {item.notCovered.join(', ')}
                      {more > 0 && ` and ${more} more`}
                    </span>
                  </details>
                </li>
              );
            })}
          </ul>
          <Pager {...confirmations} onPageChange={onPageChange} label="Confirmation pages" />
        </>
      )}
    </section>
  );
}
