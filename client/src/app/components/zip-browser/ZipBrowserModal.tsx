'use client';

import { FileListSkeleton, FileSkeleton } from '@/app/components/playground/FileSkeletons';
import { useEffect, useRef } from 'react';
import { CodeEditor, CodeView } from '@/app/components/code';
import modalStyles from '@/app/components/assignment/ConfirmPublishModal.module.css';
import runStyles from '@/app/components/grading-runs/grading-runs.module.css';
import { formatBytes } from '@/app/components/grading-runs/types';
import { LoadError } from '@/app/components/load-error';
import { FileTree } from '@/app/components/playground/FileTree';
import browserStyles from '@/app/components/playground/playground.module.css';
import type { ZipBrowserState } from './types';
import styles from './zip-browser.module.css';

export interface ZipBrowserModalProps {
  title: string;
  browser: ZipBrowserState;
}

/** The files inside a zip, with the one picked shown as plain text or being edited. */
export function ZipBrowserModal({ title, browser }: ZipBrowserModalProps) {
  const { onClose } = browser;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => closeRef.current?.focus(), []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className={modalStyles.modalBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="zip-browser-title"
    >
      <div className={`${modalStyles.modalContainer} ${styles.container}`}>
        <div className={modalStyles.modalHeader}>
          <h2 id="zip-browser-title" className={`${modalStyles.modalTitle} ${styles.title}`}>
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className={modalStyles.modalCloseButton}
            onClick={onClose}
            aria-label="Close"
            disabled={browser.isSaving}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {browser.treeError ? (
          <div className={styles.body}>
            <LoadError bare message={browser.treeError} onRetry={browser.onRetryTree} />
          </div>
        ) : browser.entries === null ? (
          <div className={`${styles.body} ${styles.columns}`}>
            <div className={`${browserStyles.fileList} ${styles.files}`}>
              <FileListSkeleton />
            </div>
            <div className={styles.viewer}>
              <FileSkeleton label="Loading..." />
            </div>
          </div>
        ) : (
          <>
            {browser.incomplete && (
              <p className={modalStyles.modalSubtext}>
                Some files in this zip archive are not listed.
              </p>
            )}
            <div className={`${styles.body} ${styles.columns}`}>
              <div className={`${browserStyles.fileList} ${styles.files}`} role="group" aria-label="Files">
                <FileTree
                  entries={browser.entries}
                  selectedPath={browser.selectedPath}
                  onSelect={browser.onSelect}
                />
              </div>
              <div className={styles.viewer}>
                <FileViewer browser={browser} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function FileViewer({ browser }: { browser: ZipBrowserState }) {
  const { file, draft, selectedPath, isSaving } = browser;
  if (selectedPath === null) {
    return <p className={modalStyles.modalSubtext}>Select a file to view.</p>;
  }
  if (browser.fileError) {
    return <LoadError bare message={browser.fileError} onRetry={browser.onRetryFile} />;
  }
  if (!file) return <FileSkeleton label="Loading..." />;

  return (
    <>
      <div className={styles.fileHead}>
        <p className={browserStyles.viewerPath}>
          {file.path} · {formatBytes(file.size)}
        </p>
        {draft !== null ? (
          <div className={styles.fileActions}>
            <button type="button" className={runStyles.button} onClick={browser.onCancelEdit} disabled={isSaving}>
              Cancel
            </button>
            <button
              type="button"
              className={`${runStyles.button} ${runStyles.buttonPrimary}`}
              onClick={browser.onSave}
              disabled={isSaving || !browser.isDirty}
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        ) : (
          browser.canEdit && (
            <button type="button" className={runStyles.button} onClick={browser.onEdit}>
              Edit
            </button>
          )
        )}
      </div>
      {draft !== null ? (
        <CodeEditor code={draft} path={file.path} onChange={browser.onDraftChange} readOnly={isSaving} />
      ) : file.binary ? (
        <p className={modalStyles.modalSubtext}>This is a binary file. Download the zip archive to open it.</p>
      ) : file.content === '' ? (
        <p className={modalStyles.modalSubtext}>This file is empty.</p>
      ) : (
        <>
          <CodeView code={file.content ?? ''} path={file.path} />
          {file.truncated && (
            <p className={modalStyles.modalSubtext}>Only the first 1 MB is shown.</p>
          )}
        </>
      )}
    </>
  );
}
