'use client';

import { useState } from 'react';
import { AppLink } from '@/app/components/app-link';
import { formatDateTime, formatRelativeTime } from '@/app/components/grading-runs/types';
import styles from '@/app/components/grading-runs/grading-runs.module.css';
import { Pager, usePagedList } from '@/app/components/pager';
import { InfoTip, TIPS } from '@/app/components/tooltip';
import storageStyles from './storage.module.css';
import {
  filterImages,
  formatBytes,
  IMAGE_FILTERS,
  IMAGE_KIND_LABELS,
  shortImageId,
  STORAGE_PAGE_SIZE,
  USAGE_TYPE_LABELS,
  type ImageFilter,
  type ImageUsageDto,
  type StorageImageDto,
} from './types';

export interface ImagesTableProps {
  images: StorageImageDto[];
  now: number;
  /** Leave out to show the table without Remove buttons (teachers) */
  onRemove?: (imageId: string) => void;
  /** The image a Remove is being sent for */
  removingId?: string | null;
  /** Show the filter tabs (platform page) */
  filterable?: boolean;
  usageHref?: (usage: ImageUsageDto) => string | null;
}

/** The Docker image cache: what each image is for, its size, and removing it. */
export function ImagesTable({
  images,
  now,
  onRemove,
  removingId = null,
  filterable = false,
  usageHref,
}: ImagesTableProps) {
  // UI-only: which images to show, and the Remove waiting for a second click
  const [filter, setFilter] = useState<ImageFilter>('all');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const shown = filterable ? filterImages(images, filter) : images;
  const { pageItems, pager, listRef } = usePagedList(shown, { pageSize: STORAGE_PAGE_SIZE, resetKey: filter });

  return (
    <>
      {filterable && (
        <div className={storageStyles.filterTabs} role="group" aria-label="Show images">
          {IMAGE_FILTERS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={filter === tab.key}
              className={`${storageStyles.filterTab} ${filter === tab.key ? storageStyles.filterTabActive : ''}`}
              onClick={() => setFilter(tab.key)}
            >
              {tab.label} ({filterImages(images, tab.key).length})
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <div className={styles.emptyState}>No images here.</div>
      ) : (
        <div className={styles.tableWrapper} ref={listRef}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Image</th>
                <th scope="col">Used by</th>
                <th scope="col" className={storageStyles.numeric}>
                  Frees <InfoTip label="Frees">{TIPS.frees}</InfoTip>
                </th>
                <th scope="col" className={storageStyles.numeric}>
                  Full size
                </th>
                <th scope="col">Last used</th>
                {onRemove && (
                  <th scope="col">
                    <span className={storageStyles.visuallyHidden}>Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {pageItems.map((image) => (
                <tr key={image.id}>
                  <td data-label="Image">
                    <div className={storageStyles.kindRow}>
                      <span className={`${styles.pill} ${storageStyles[`kind${image.kind}`] ?? ''}`}>
                        {IMAGE_KIND_LABELS[image.kind]}
                      </span>
                      {image.containers > 0 && (
                        <span className={styles.cellSub}>
                          {image.containers} container{image.containers === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                    <div className={storageStyles.tags}>
                      {image.tags.length > 0 ? (
                        image.tags.map((tag) => <span key={tag}>{tag}</span>)
                      ) : (
                        <span>&lt;none&gt; {shortImageId(image.id)}</span>
                      )}
                    </div>
                  </td>
                  <td data-label="Used by">
                    <span className={storageStyles.purpose}>{image.purpose}</span>
                    <UsedBy usages={image.usedBy} usageHref={usageHref} />
                  </td>
                  <td data-label="Frees" className={storageStyles.numeric}>
                    <span className={styles.cellMain}>{formatBytes(image.uniqueBytes)}</span>
                  </td>
                  <td data-label="Full size" className={storageStyles.numeric}>
                    <span className={styles.cellMain}>{formatBytes(image.sizeBytes)}</span>
                    {image.sharedBytes > 0 && (
                      <span className={styles.cellSub}>{formatBytes(image.sharedBytes)} shared</span>
                    )}
                  </td>
                  <td data-label="Last used">
                    {image.lastUsedAt ? (
                      <span className={styles.cellSub} title={formatDateTime(image.lastUsedAt)}>
                        {formatRelativeTime(image.lastUsedAt, now)}
                      </span>
                    ) : (
                      <span className={styles.cellSub} title="When the image was built">
                        Built {formatRelativeTime(image.createdAt, now)}
                      </span>
                    )}
                  </td>
                  {onRemove && (
                    <td data-label="" className={storageStyles.actionCell}>
                      {image.pendingRemoval ? (
                        <span className={styles.cellSub}>Removing...</span>
                      ) : !image.removable ? (
                        <span className={styles.cellSub}>Kept</span>
                      ) : confirmId === image.id ? (
                        <span className={storageStyles.confirmActions}>
                          <button
                            type="button"
                            className={`${styles.button} ${styles.buttonPrimary}`}
                            onClick={() => {
                              setConfirmId(null);
                              onRemove(image.id);
                            }}
                          >
                            Confirm
                          </button>
                          <button type="button" className={styles.button} onClick={() => setConfirmId(null)}>
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={styles.button}
                          disabled={removingId === image.id}
                          onClick={() => setConfirmId(image.id)}
                        >
                          {removingId === image.id ? 'Sending...' : 'Remove'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager {...pager} label="Image pages" />
    </>
  );
}

/** Uses listed before "Show more"; an image for the app default can have hundreds */
const USES_SHOWN = 5;

interface UsedByProps {
  usages: ImageUsageDto[];
  usageHref?: (usage: ImageUsageDto) => string | null;
}

/** The configs, steps and labs an image is for, the first few until asked for the rest. */
function UsedBy({ usages, usageHref }: UsedByProps) {
  const [showAll, setShowAll] = useState(false);
  if (usages.length === 0) return null;

  const isLong = usages.length > USES_SHOWN + 1;
  const shown = isLong && !showAll ? usages.slice(0, USES_SHOWN) : usages;
  return (
    <>
      <ul className={storageStyles.usageList}>
        {shown.map((usage) => {
          const href = usageHref?.(usage) ?? null;
          return (
            <li key={`${usage.type}-${usage.id}`} className={usage.current ? '' : storageStyles.earlier}>
              <span className={storageStyles.usageType}>{USAGE_TYPE_LABELS[usage.type]}</span>{' '}
              {href ? (
                <AppLink href={href} className={styles.rowLink} isRow>
                  {usage.label}
                </AppLink>
              ) : (
                usage.label
              )}
              {usage.ownerName ? ` · ${usage.ownerName}` : ''}
              {usage.current ? '' : ' (earlier runs)'}
            </li>
          );
        })}
      </ul>
      {isLong && (
        <button
          type="button"
          className={storageStyles.showMore}
          aria-expanded={showAll}
          onClick={() => setShowAll((all) => !all)}
        >
          {showAll ? 'Show fewer' : `Show ${usages.length - USES_SHOWN} more`}
        </button>
      )}
    </>
  );
}
