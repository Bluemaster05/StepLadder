'use client';

import { useEffect, useRef } from 'react';
import { StairMark } from '@/app/components/header/icons';
import type { ServerUnavailableViewProps } from './types';
import styles from './server-status.module.css';

/** Covers the app while the API can't be reached. Goes away on its own when it's back. */
export function ServerUnavailableView({ retrying, pollSeconds, onRetry }: ServerUnavailableViewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus off the (now inert) page, so keyboard and screen reader users land here
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div
      className={styles.overlay}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="server-unavailable-title"
      aria-describedby="server-unavailable-body"
    >
      <div className={styles.panel}>
        <span className={styles.mark} aria-hidden="true">
          <StairMark size={32} />
        </span>
        <p className={styles.eyebrow}>Connection lost</p>
        <h1 id="server-unavailable-title" className={styles.title} ref={headingRef} tabIndex={-1}>
          Can&apos;t reach StepLadder
        </h1>
        <p id="server-unavailable-body" className={styles.body}>
          The server isn&apos;t answering right now. Your page is still here, and anything you
          typed is kept. This screen goes away as soon as the server is back.
        </p>
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={onRetry} disabled={retrying}>
            {retrying ? 'Checking…' : 'Try now'}
          </button>
          <p className={styles.status} aria-live="polite">
            <span className={styles.pulse} aria-hidden="true" />
            {retrying ? 'Checking the server…' : `Checking again every ${pollSeconds} seconds`}
          </p>
        </div>
      </div>
    </div>
  );
}
