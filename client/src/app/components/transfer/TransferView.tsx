'use client';

import Link from 'next/link';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { Pager, usePagedList } from '@/app/components/pager';
import pageWidth from '@/app/components/page-width/page-width.module.css';
import type { ExportNotice, ImportOutcome, TransferGroup, TransferGroupKey, TransferItem } from './types';
import styles from './transfer.module.css';

const ITEMS_PAGE_SIZE = 10;

export interface TransferViewProps {
  loading: boolean;
  loadError: string | null;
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
  exportErrors: string[];
  exportNotice: ExportNotice | null;
  onImport: (file: File) => void;
  /** The file being imported, if any. */
  importingName: string | null;
  importErrors: string[];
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
  groups,
  maxImportMb,
  isSelected,
  selectedCount,
  onToggle,
  onToggleAll,
  onExport,
  exporting,
  exportErrors,
  exportNotice,
  onImport,
  importingName,
  importErrors,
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
          Move your courses, playground labs and grader configs to another StepLadder server. Export
          them here, then sign in to the other server and import the file on this same page.
        </p>
      </div>

      <section className={configStyles.panel} aria-labelledby="import-title">
        <h2 id="import-title" className={configStyles.sectionTitle}>
          Import
        </h2>
        <p className={styles.intro}>
          Everything in the file is added to your account as new. Nothing you already have is
          changed.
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
              ? `Importing ${importingName}. A large file can take a few minutes, so keep this page open.`
              : `A .stepladder file${maxImportMb === null ? '' : `, up to ${maxImportMb} MB`}`}
          </span>
        </div>

        <MessageList title="That file couldn't be imported. Nothing was added." items={importErrors} warning />
        {importOutcome && (
          <>
            <div className={`${configStyles.callout} ${styles.message}`} role="status">
              <span className={configStyles.calloutTitle}>Import finished</span>
              {importOutcome.items.length === 0 ? (
                'The file was empty, so nothing was added.'
              ) : (
                <ul className={styles.results}>
                  {importOutcome.items.map((item) => (
                    <li key={item.key}>
                      <Link href={item.href} className={styles.resultLink}>
                        {item.label}
                      </Link>{' '}
                      <span className={styles.details}>{item.details}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <MessageList title="Check these" items={importOutcome.warnings} warning />
          </>
        )}
      </section>

      <section className={configStyles.panel} aria-labelledby="export-title">
        <h2 id="export-title" className={configStyles.sectionTitle}>
          Export
        </h2>
        <p className={styles.intro}>
          Includes assignments, steps, attachments and grading files. Students, submissions and
          grades are left out. Grader configs used by the courses and labs you choose are added for
          you.
        </p>

        {loadError ? (
          <div className={`${configStyles.callout} ${configStyles.calloutWarning}`} role="alert">
            {loadError}
          </div>
        ) : loading ? (
          <div className={configStyles.emptyState}>Loading your courses and labs...</div>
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
                {selectedCount === 0 ? 'Choose what to export' : `${selectedCount} selected`}
              </span>
            </div>
            <MessageList title="The export couldn't be made" items={exportErrors} warning />
            {exportNotice && (
              <>
                <p className={configStyles.notice} role="status">
                  {exportNotice.text}
                </p>
                <MessageList title="Check these" items={exportNotice.warnings} warning />
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
