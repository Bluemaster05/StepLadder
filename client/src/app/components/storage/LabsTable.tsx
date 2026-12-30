'use client';

import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import styles from '@/app/components/grading-runs/grading-runs.module.css';
import { Pager, usePagedList } from '@/app/components/pager';
import storageStyles from './storage.module.css';
import { formatBytes, STORAGE_PAGE_SIZE, labTotalBytes, type StorageLabDto } from './types';

export interface LabsTableProps {
  labs: StorageLabDto[];
  showOwner: boolean;
  /** The lab a Delete old runs is being sent for */
  pruningLabId: number | null;
  /** Leave out to show the table without Delete old runs */
  onPruneRuns?: (labId: number) => void;
  /** Null when the user can't open other people's labs */
  labHref: ((labId: number) => string) | null;
}

/** Playground labs by size, with "Delete old runs" (keeps each sample's newest run). */
export function LabsTable({ labs, showOwner, pruningLabId, onPruneRuns, labHref }: LabsTableProps) {
  const [confirmId, setConfirmId] = useState<number | null>(null);

  const { pageItems, pager, listRef } = usePagedList(labs, { pageSize: STORAGE_PAGE_SIZE });

  if (labs.length === 0) return <div className={styles.emptyState}>No playground labs.</div>;

  return (
    <>
      <div className={styles.tableWrapper} ref={listRef}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Lab</th>
              <th scope="col" className={storageStyles.numeric}>
                Samples
              </th>
              <th scope="col" className={storageStyles.numeric}>
                Runs
              </th>
              <th scope="col" className={storageStyles.numeric}>
                Images
              </th>
              <th scope="col" className={storageStyles.numeric}>
                Total
              </th>
              {onPruneRuns && (
                <th scope="col">
                  <span className={storageStyles.visuallyHidden}>Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {pageItems.map((lab) => (
              <tr key={lab.id}>
                <td data-label="Lab">
                  {labHref ? (
                    <AppLink href={labHref(lab.id)} className={styles.rowLink} isRow>
                      <span className={styles.cellMain}>{lab.name}</span>
                    </AppLink>
                  ) : (
                    <span className={styles.cellMain}>{lab.name}</span>
                  )}
                  {showOwner && lab.ownerName && <span className={styles.cellSub}>{lab.ownerName}</span>}
                </td>
                <td data-label="Samples" className={storageStyles.numeric}>
                  {formatBytes(lab.samplesBytes)}
                </td>
                <td data-label="Runs" className={storageStyles.numeric}>
                  <span className={styles.cellMain}>{formatBytes(lab.runsBytes)}</span>
                  <span className={styles.cellSub}>
                    {lab.runs} run{lab.runs === 1 ? '' : 's'}
                    {lab.oldRuns > 0 ? `, ${lab.oldRuns} old` : ''}
                  </span>
                </td>
                <td data-label="Images" className={storageStyles.numeric}>
                  {formatBytes(lab.imagesBytes)}
                </td>
                <td data-label="Total" className={storageStyles.numeric}>
                  <span className={styles.cellMain}>{formatBytes(labTotalBytes(lab))}</span>
                </td>
                {onPruneRuns && (
                  <td data-label="" className={storageStyles.actionCell}>
                    {confirmId === lab.id ? (
                      <span className={storageStyles.confirmActions}>
                        <button
                          type="button"
                          className={`${styles.button} ${styles.buttonPrimary}`}
                          onClick={() => {
                            setConfirmId(null);
                            onPruneRuns(lab.id);
                          }}
                        >
                          Delete {lab.oldRuns} runs
                        </button>
                        <button type="button" className={styles.button} onClick={() => setConfirmId(null)}>
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={styles.button}
                        disabled={lab.oldRuns === 0 || pruningLabId === lab.id}
                        title="Deletes finished runs and their checkpoints, keeping each sample's newest run"
                        onClick={() => setConfirmId(lab.id)}
                      >
                        {pruningLabId === lab.id
                          ? 'Deleting...'
                          : lab.oldRuns > 0
                            ? `Delete old runs (${formatBytes(lab.oldRunsBytes)})`
                            : 'No old runs'}
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pager} label="Lab pages" />
    </>
  );
}
