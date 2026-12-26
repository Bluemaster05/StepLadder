'use client';

import { Skeleton, SkeletonRegion, skeletonOrder, skeletonRows } from '@/app/components/skeleton';
import { AppLink } from '@/app/components/app-link';
import { LoadError } from '@/app/components/load-error';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { Pager, usePagedList } from '@/app/components/pager';
import pageWidth from '@/app/components/page-width/page-width.module.css';
import type { ExportNotice, ImportOutcome, TransferGroup, TransferGroupKey, TransferItem } from './types';
import styles from './transfer.module.css';

const ITEMS_PAGE_SIZE = 10;

export interface TransferViewProps {
  loading: boolean;
  loadError: string | null;
  /** Loads it again; undefined when that would not help. */
  onRetry: (() => void) | undefined;
  groups: TransferGroup[];
  /** Largest file this server imports. Null until it's loaded. */
  maxImportMb: number | null;
  isSelected: (key: TransferGroupKey, id: number) => boolean;
  selectedCount: number;
  onToggle: (key: TransferGroupKey, id: number) => void;
  /** Selects everything in a group, or clears it when it's all selected. */
  onToggleAll: (key: TransferGroupKey) => void;
  onExport: () => void;
  exporting: boolean;
  exportNotice: ExportNotice | null;
  onImport: (file: File) => void;
  /** The file being imported, if any. */
  importingName: string | null;
  importOutcome: ImportOutcome | null;
}

function MessageList({ title, items, warning }: { title: string; items: string[]; warning?: boolean }) {
  if (items.length === 0) return null;
  return (
    <div
      className={`${configStyles.callout} ${warning ? configStyles.calloutWarning : ''} ${styles.message}`}
      role="alert"
    >
      <span className={configStyles.calloutTitle}>{title}</span>
      <ul className={configStyles.errorList}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** One kind of thing to export. "Select all" covers every page, not just the one shown. */
function ExportGroup({
  group,
  isSelected,
  onToggle,
  onToggleAll,
}: { group: TransferGroup } & Pick<TransferViewProps, 'isSelected' | 'onToggle' | 'onToggleAll'>) {
  const { pageItems, pager, listRef } = usePagedList<TransferItem, HTMLUListElement>(group.items, {
    pageSize: ITEMS_PAGE_SIZE,
  });
  const allSelected = group.items.length > 0 && group.items.every((item) => isSelected(group.key, item.id));

  return (
    <div role="group" aria-labelledby={`export-${group.key}`} className={styles.group}>
      <div className={styles.groupHeader}>
        <h3 id={`export-${group.key}`} className={styles.groupTitle}>
          {group.title}
        </h3>
        {group.items.length > 0 && (
          <button
            type="button"
            className={styles.selectAll}
            onClick={() => onToggleAll(group.key)}
            aria-label={`${allSelected ? 'Clear' : 'Select all'} ${group.title.toLowerCase()}`}
          >
            {allSelected ? 'Clear' : 'Select all'}
          </button>
        )}
      </div>
      {group.items.length === 0 ? (
        <p className={styles.details}>{group.empty}</p>
      ) : (
        <ul className={styles.items} ref={listRef}>
          {pageItems.map((item) => (
            <li key={item.id}>
              <label className={styles.item}>
                <input
                  type="checkbox"
                  checked={isSelected(group.key, item.id)}
                  onChange={() => onToggle(group.key, item.id)}
                />
                <span className={styles.itemText}>
                  <span className={styles.itemLabel}>{item.label}</span>
                  {item.details && <span className={styles.details}>{item.details}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <Pager {...pager} label={`${group.title} pages`} />
    </div>
  );
}

/** Moves a teacher's own courses, labs and grader configs between servers as a file. */
export function TransferView({
  loading,
  loadError,
  onRetry,
  groups,
  maxImportMb,
  isSelected,
  selectedCount,
  onToggle,
  onToggleAll,
  onExport,
  exporting,
  exportNotice,
  onImport,
  importingName,
  importOutcome,
}: TransferViewProps) {
  const importing = importingName !== null;

  return (
    <div className={`${configStyles.container} ${pageWidth.narrow}`}>
      <div className={configStyles.titleWrapper}>
        <div className={configStyles.titleRow}>
          <h1 className={configStyles.title}>Import and export</h1>
          <div className={configStyles.titleLine} aria-hidden="true" />
        </div>
        <p className={configStyles.subtitle}>
          Move courses, playground labs, and grader configs between StepLadder servers.
        </p>
      </div>

      <section className={configStyles.panel} aria-labelledby="import-title">
        <h2 id="import-title" className={configStyles.sectionTitle}>
          Import
        </h2>
        <p className={styles.intro}>
          Importing adds items to your account without modifying existing ones.
        </p>
        <div className={configStyles.formActions}>
          <label
            className={`${configStyles.button} ${configStyles.buttonPrimary} ${importing ? configStyles.buttonDisabled : ''}`}
          >
            {importing ? 'Importing...' : 'Choose file'}
            <input
              type="file"
              accept=".stepladder"
              className={configStyles.visuallyHidden}
              disabled={importing}
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Cleared so picking the same file again still triggers an import
                e.target.value = '';
                if (file) onImport(file);
              }}
            />
          </label>
          <span className={configStyles.hint} role={importing ? 'status' : undefined}>
            {importing
              ? `Importing ${importingName}. Keep this page open until it finishes.`
              : `.stepladder file${maxImportMb === null ? '' : `, up to ${maxImportMb} MB`}`}
          </span>
        </div>

        {importOutcome && (
          <>
            <div className={`${configStyles.callout} ${styles.message}`} role="status">
              <span className={configStyles.calloutTitle}>Import complete</span>
              {importOutcome.items.length === 0 ? (
                'This file contained no items to import.'
              ) : (
                <ul className={styles.results}>
                  {importOutcome.items.map((item) => (
                    <li key={item.key}>
                      <AppLink href={item.href} className={styles.resultLink}>
                        {item.label}
                      </AppLink>{' '}
                      <span className={styles.details}>{item.details}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <MessageList title="Import warnings" items={importOutcome.warnings} warning />
          </>
        )}
      </section>

      <section className={configStyles.panel} aria-labelledby="export-title">
        <h2 id="export-title" className={configStyles.sectionTitle}>
          Export
        </h2>
        <p className={styles.intro}>
          Students, TAs, submissions, and grades are excluded; grader configs used by selected
          courses and labs are included automatically.
        </p>

        {loadError ? (
          <LoadError message={loadError} onRetry={onRetry} />
        ) : loading ? (
          <SkeletonRegion label="Loading...">
            {skeletonRows(3).map((group) => (
              <div key={group} className={styles.group}>
                <div className={styles.groupHeader}>
                  <p className={styles.groupTitle}>
                    <Skeleton width="13ch" />
                  </p>
                </div>
                <div className={styles.items}>
                  {skeletonRows(3).map((row) => (
                    <div key={row} className={styles.item} style={skeletonOrder(group * 3 + row)}>
                      <Skeleton variant="block" width="16px" />
                      <span className={styles.itemText}>
                        <span className={styles.itemLabel}>
                          <Skeleton width={`${13 + row * 3}ch`} />
                        </span>
                        <span className={styles.details}>
                          <Skeleton width="20ch" />
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </SkeletonRegion>
        ) : (
          <>
            {groups.map((group) => (
              <ExportGroup
                key={group.key}
                group={group}
                isSelected={isSelected}
                onToggle={onToggle}
                onToggleAll={onToggleAll}
              />
            ))}
            <div className={configStyles.formActions}>
              <button
                type="button"
                className={`${configStyles.button} ${configStyles.buttonPrimary}`}
                onClick={onExport}
                disabled={exporting || selectedCount === 0}
              >
                {exporting ? 'Preparing...' : 'Export'}
              </button>
              <span className={configStyles.hint}>
                {selectedCount === 0 ? 'Select items to export' : `${selectedCount} selected`}
              </span>
            </div>
            {exportNotice && (
              <>
                <p className={configStyles.notice} role="status">
                  {exportNotice.text}
                </p>
                <MessageList title="Export warnings" items={exportNotice.warnings} warning />
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
