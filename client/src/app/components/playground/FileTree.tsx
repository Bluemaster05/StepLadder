'use client';

import { useMemo, useState } from 'react';
import configStyles from '@/app/components/grader-configs/grader-configs.module.css';
import { formatBytes } from '@/app/components/grading-runs/types';
import { buildFileTree, isFolder, type FileTreeEntry, type TreeNode } from './buildFileTree';
import styles from './playground.module.css';

/** With this few files, every folder starts open */
const OPEN_ALL_UP_TO = 100;
/** Rows drawn at once in one folder, or as search matches; a workspace can hold 20,000 files */
export const ROWS_SHOWN = 200;

/** A folder's arrow (14px) and the gap after it (6px) */
const ARROW_SPACE = 20;

/** "Show 200 more of 250", or "Show 50 more" when that is the rest */
export function showMoreLabel(left: number): string {
  return left > ROWS_SHOWN ? `Show ${ROWS_SHOWN} more of ${left}` : `Show ${left} more`;
}

export interface FileTreeProps {
  entries: FileTreeEntry[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
}

/** A workspace's files in folders that open and close, or as a flat list of search matches. */
export function FileTree({ entries, selectedPath, onSelect }: FileTreeProps) {
  const [search, setSearch] = useState('');
  // Folders switched from how they start
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const roots = useMemo(() => buildFileTree(entries), [entries]);
  const openByDefault = entries.length <= OPEN_ALL_UP_TO;

  const query = search.trim().toLowerCase();
  const matches = query
    ? entries.filter((entry) => entry.type !== 'dir' && entry.path.toLowerCase().includes(query))
    : [];

  const isOpen = (path: string) => toggled.has(path) !== openByDefault;
  const toggle = (path: string) =>
    setToggled((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  if (entries.length === 0) return <p className={configStyles.hint}>No files.</p>;

  return (
    <>
      <FileSearch value={search} onChange={setSearch} />
      {query ? (
        <>
          <ul className={styles.fileItems}>
            {matches.slice(0, ROWS_SHOWN).map((entry) => (
              <li key={entry.path}>
                <FileRow entry={entry} label={entry.path} depth={0} selectedPath={selectedPath} onSelect={onSelect} />
              </li>
            ))}
          </ul>
          {matches.length === 0 && <p className={configStyles.hint}>No files match.</p>}
          {matches.length > ROWS_SHOWN && (
            <p className={configStyles.hint}>
              {matches.length - ROWS_SHOWN} more match. Keep typing to narrow them down.
            </p>
          )}
        </>
      ) : (
        <FolderContents
          nodes={roots}
          depth={0}
          isOpen={isOpen}
          onToggle={toggle}
          selectedPath={selectedPath}
          onSelect={onSelect}
        />
      )}
    </>
  );
}

export interface FileSearchProps {
  value: string;
  onChange: (value: string) => void;
}

export function FileSearch({ value, onChange }: FileSearchProps) {
  return (
    <input
      type="search"
      className={styles.fileSearch}
      placeholder="Search files"
      aria-label="Search files"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

interface FolderContentsProps {
  nodes: TreeNode[];
  depth: number;
  isOpen: (path: string) => boolean;
  onToggle: (path: string) => void;
  selectedPath: string | null;
  onSelect: (path: string) => void;
}

function FolderContents({ nodes, depth, isOpen, onToggle, selectedPath, onSelect }: FolderContentsProps) {
  const [shown, setShown] = useState(ROWS_SHOWN);
  const hasFolders = depth > 0 || nodes.some(isFolder);
  return (
    <ul className={styles.fileItems}>
      {nodes.slice(0, shown).map((node) => {
        if (!isFolder(node) && node.entry) {
          return (
            <li key={node.path}>
              <FileRow
                entry={node.entry}
                label={node.name}
                depth={depth}
                inTree={hasFolders}
                selectedPath={selectedPath}
                onSelect={onSelect}
              />
            </li>
          );
        }
        const open = isOpen(node.path);
        return (
          <li key={node.path}>
            <button
              type="button"
              className={`${styles.fileItem} ${styles.folderItem}`}
              style={{ paddingLeft: 8 + depth * 14 }}
              onClick={() => onToggle(node.path)}
              aria-expanded={open}
              title={node.path}
            >
              <FolderIcons open={open} />
              <span className={styles.fileName}>{node.name}/</span>
              <span className={styles.fileSize}>{node.children.length}</span>
            </button>
            {open && (
              <FolderContents
                nodes={node.children}
                depth={depth + 1}
                isOpen={isOpen}
                onToggle={onToggle}
                selectedPath={selectedPath}
                onSelect={onSelect}
              />
            )}
          </li>
        );
      })}
      {nodes.length > shown && (
        <li>
          <button
            type="button"
            className={`${styles.fileItem} ${styles.moreFiles}`}
            style={{ paddingLeft: 8 + depth * 14 }}
            onClick={() => setShown((count) => count + ROWS_SHOWN)}
          >
            {showMoreLabel(nodes.length - shown)}
          </button>
        </li>
      )}
    </ul>
  );
}

function FolderIcons({ open }: { open: boolean }) {
  const line = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  } as const;
  return (
    <>
      <svg
        {...line}
        className={`${styles.folderArrow} ${open ? styles.folderArrowOpen : ''}`}
        width="14"
        height="14"
        strokeWidth="2.5"
      >
        <polyline points="9 18 15 12 9 6" />
      </svg>
      <svg {...line} className={styles.folderIcon} width="16" height="16" strokeWidth="1.75">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
      </svg>
    </>
  );
}

interface FileRowProps {
  entry: FileTreeEntry;
  label: string;
  depth: number;
  /** Listed among folders, so its name lines up with their icons. */
  inTree?: boolean;
  selectedPath: string | null;
  onSelect: (path: string) => void;
}

function FileRow({ entry, label, depth, inTree = false, selectedPath, onSelect }: FileRowProps) {
  const style = { paddingLeft: 8 + depth * 14 + (inTree ? ARROW_SPACE : 0) };
  if (entry.type !== 'file') {
    return (
      <span
        className={`${styles.fileItem} ${styles.dirItem}`}
        style={style}
        title={entry.linkTarget ? `${entry.path} → ${entry.linkTarget}` : entry.path}
      >
        <span className={styles.fileName}>
          {label}
          {entry.linkTarget ? ` → ${entry.linkTarget}` : ''}
        </span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`${styles.fileItem} ${selectedPath === entry.path ? styles.fileItemActive : ''}`}
      style={style}
      onClick={() => onSelect(entry.path)}
      title={entry.path}
    >
      <span className={styles.fileName}>{label}</span>
      <span className={styles.fileSize}>{formatBytes(entry.size)}</span>
    </button>
  );
}
