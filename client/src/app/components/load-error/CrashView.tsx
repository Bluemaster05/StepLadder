'use client';

import { useEffect } from 'react';
import { LoadError } from './LoadError';
import styles from './load-error.module.css';

/** For error.tsx files: a page that threw while rendering. `retry` renders it again. */
export function CrashView({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className={styles.page}>
      <LoadError message="An unexpected error occurred on this page." onRetry={retry}>
        {/* A full load, which also clears whatever state broke the page */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/">
          Go home
        </a>
      </LoadError>
    </div>
  );
}
