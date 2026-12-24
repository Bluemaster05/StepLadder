'use client';

import { useState } from 'react';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { FileSearch, ROWS_SHOWN, showMoreLabel } from './FileTree';
import type { CheckpointChangeDto } from './types';
import styles from './playground.module.css';

/** Fewer than this are quicker to read than to search */
const SEARCH_FROM = 20;

export interface ChangedFilesProps {
  changes: CheckpointChangeDto[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
}

/** What the grader added, removed and changed. */
export function ChangedFiles({ changes, selectedPath, onSelect }: ChangedFilesProps) {
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(ROWS_SHOWN);
  const query = search.trim().toLowerCase();
  const matching = changes.filter((change) => !query || change.path.toLowerCase().includes(query));

  if (changes.length === 0) {
    return <p className={configStyles.hint}>The grader didn&apos;t change any files.</p>;
  }
  return (
    <>
      {changes.length > SEARCH_FROM && <FileSearch value={search} onChange={setSearch} />}
      {matching.length === 0 && <p className={configStyles.hint}>No files match.</p>}
      <ul className={styles.fileItems}>
        {matching.slice(0, shown).map((c) => (
          <li key={c.path}>
            <button
              type="button"
              className={`${styles.fileItem} ${selectedPath === c.path ? styles.fileItemActive : ''}`}
              onClick={() => onSelect(c.path)}
              disabled={c.type === 'dir'}
            >
              <span className={`${styles.changeBadge} ${styles[`change_${c.change}`]}`}>{c.change}</span>
              <span className={styles.fileName}>{c.path}</span>
            </button>
          </li>
        ))}
        {matching.length > shown && (
          <li>
            <button
              type="button"
              className={`${styles.fileItem} ${styles.moreFiles}`}
              onClick={() => setShown((count) => count + ROWS_SHOWN)}
            >
              {showMoreLabel(matching.length - shown)}
            </button>
          </li>
        )}
      </ul>
    </>
  );
}
