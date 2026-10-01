'use client';

import { useState } from 'react';
import styles from './grading-runs.module.css';

export interface RunDownloadsProps {
  submissionUrl: string | null;
  graderUrl: string | null;
  /** Why the grader can't be downloaded, when graderUrl is null. */
  graderUnavailableReason: string | null;
}

/**
 * Download links for the files a run used. The student's zip is untrusted code, so it
 * takes a second click past a warning.
 */
export function RunDownloads({ submissionUrl, graderUrl, graderUnavailableReason }: RunDownloadsProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div>
      <div className={styles.downloadButtons}>
        {submissionUrl ? (
          <button
            type="button"
            className={styles.button}
            onClick={() => setConfirming(true)}
            aria-expanded={confirming}
          >
            Download student submission
          </button>
        ) : (
          <span className={styles.notice}>No uploaded file for this submission.</span>
        )}
        {graderUrl ? (
          <a className={styles.button} href={graderUrl} download>
            Download grader
          </a>
        ) : (
          <span className={styles.notice}>{graderUnavailableReason}</span>
        )}
      </div>

      {confirming && submissionUrl && (
        <div className={styles.downloadWarning} role="alert">
          <p>
            <strong>This is a student&apos;s code.</strong> It hasn&apos;t been checked and could be
            harmful, and it may contain private files (for example <code>.env</code> files or keys).
            Don&apos;t run it on your own computer outside a container or virtual machine, and
            don&apos;t share it.
          </p>
          <div className={styles.downloadButtons}>
            <a
              className={`${styles.button} ${styles.buttonPrimary}`}
              href={submissionUrl}
              download
              onClick={() => setConfirming(false)}
            >
              I understand, download
            </a>
            <button type="button" className={styles.button} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
