'use client';

import { useEffect } from 'react';
import { CrashView } from '@/app/components/load-error';
import { ACCENT_STORAGE_KEY } from '@/lib/accentColors';
import { dmSans } from './fonts';
import './globals.css';

/** A crash in the root layout. It replaces that layout, so it brings its own document. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  // ThemeScript only runs in a page the server rendered, so the saved look is applied here
  useEffect(() => {
    try {
      const theme = localStorage.getItem('theme');
      if (theme) document.documentElement.setAttribute('data-theme', theme);
      const accent = localStorage.getItem(ACCENT_STORAGE_KEY);
      if (accent) document.documentElement.setAttribute('data-accent', accent);
    } catch {
      // Storage is blocked: the default theme stays
    }
  }, []);

  return (
    <html lang="en" data-theme="dark" className={dmSans.variable}>
      <head>
        <title>StepLadder</title>
      </head>
      <body>
        <CrashView error={error} retry={retry} />
      </body>
    </html>
  );
}
