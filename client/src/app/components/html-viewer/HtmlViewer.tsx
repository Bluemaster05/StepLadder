'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useTheme } from '@/lib/hooks/useTheme';
import styles from './html-viewer.module.css';

export interface HtmlViewerProps {
  html?: string | null;
  title?: string;
  minHeight?: string | number;
  maxHeight?: string | number;
  showHeader?: boolean;
  className?: string;
  fallbackText?: string;
}

/** Whether the page sets its own look. Its colors were picked for a white page, so it gets one. */
function hasOwnStyles(html: string): boolean {
  return /<style|<link|<font|\sstyle\s*=|\sbgcolor\s*=/i.test(html);
}

/**
 * The page as the frame gets it: links open in a new tab (most sites refuse to load inside a
 * frame), and a page without styles of its own is drawn in the app's colors. `:where` keeps
 * these rules weaker than anything the page says.
 */
function frameDocument(html: string, theme: 'light' | 'dark' | null, themed: boolean): string {
  const base = '<base target="_blank">';
  if (!themed || theme === null) return base + html;
  const tokens = getComputedStyle(document.documentElement);
  const token = (name: string) => tokens.getPropertyValue(name).trim();
  return `${base}<style>
:where(html) { color-scheme: ${theme}; background: ${token('--bg')}; color: ${token('--text')};
  font: 14px/1.6 system-ui, sans-serif; overflow-wrap: anywhere; }
:where(body) { margin: 12px 16px; }
:where(a) { color: ${token('--accent')}; }
:where(pre) { overflow-x: auto; }
:where(img) { max-width: 100%; height: auto; }
:where(body > :first-child) { margin-top: 0; }
:where(body > :last-child) { margin-bottom: 0; }
</style>${html}`;
}

export function HtmlViewer({
  html,
  title = 'HTML Page View',
  minHeight = '48px',
  maxHeight = '600px',
  showHeader = false,
  className = '',
  fallbackText = 'No HTML provided.',
}: HtmlViewerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // Kept with the page it was measured from, so a new page doesn't use the old one's height
  const [measured, setMeasured] = useState<{ html: string; height: number } | null>(null);
  const theme = useTheme();
  const themed = Boolean(html) && !hasOwnStyles(html ?? '');
  const srcDoc = useMemo(() => frameDocument(html ?? '', theme, themed), [html, theme, themed]);
  const calculatedHeight = measured && measured.html === html ? measured.height : null;

  const parsedMinHeight = typeof minHeight === 'number' ? `${minHeight}px` : minHeight;
  const parsedMaxHeight = typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight;

  const handleIframeLoad = () => {
    const frame = iframeRef.current;
    if (html && frame && frame.contentWindow) {
      try {
        const doc = frame.contentWindow.document;
        if (doc && doc.body) {
          // Links within the page stay in it
          for (const link of doc.querySelectorAll('a[href^="#"]')) {
            link.setAttribute('target', '_self');
          }
          // A page is never reported shorter than its frame, so measure it in an empty one
          frame.style.height = '0px';
          const contentHeight = doc.documentElement.scrollHeight;
          frame.style.height = '';
          if (contentHeight > 0) {
            setMeasured({ html, height: contentHeight });
          }
        }
      } catch {
        // Fall back gracefully if contentWindow cannot be read
      }
    }
  };

  if (!html || !html.trim()) {
    return (
      <div className={`${styles.viewerContainer} ${className}`}>
        <div className={styles.emptyState}>{fallbackText}</div>
      </div>
    );
  }

  const wrapperHeight = calculatedHeight
    ? `clamp(${parsedMinHeight}, ${calculatedHeight}px, ${parsedMaxHeight})`
    : parsedMinHeight;

  return (
    <div className={`${styles.viewerContainer} ${themed ? styles.themed : ''} ${className}`}>
      {showHeader && (
        <div className={styles.viewerHeader}>
          <div className={styles.viewerHeaderLeft}>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="16 18 22 12 16 6" />
              <polyline points="8 6 2 12 8 18" />
            </svg>
            <span className={styles.badge}>{title}</span>
          </div>
        </div>
      )}

      <div
        className={styles.iframeWrapper}
        style={{
          height: wrapperHeight,
          maxHeight: parsedMaxHeight,
        }}
      >
        <iframe
          ref={iframeRef}
          srcDoc={srcDoc}
          title={title}
          // No allow-scripts: with allow-same-origin a script could reach the app.
          // Same-origin stays so the frame can be sized to its content. Links open in tabs
          // of their own, which aren't held to the sandbox.
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          className={styles.iframe}
          onLoad={handleIframeLoad}
        />
      </div>
    </div>
  );
}
