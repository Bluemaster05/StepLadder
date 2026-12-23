'use client';

import React, { useRef, useState } from 'react';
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

export function HtmlViewer({
  html,
  title = 'HTML Page View',
  minHeight = '320px',
  maxHeight = '600px',
  showHeader = false,
  className = '',
  fallbackText = 'No HTML document provided.',
}: HtmlViewerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // Kept with the page it was measured from, so a new page doesn't use the old one's height
  const [measured, setMeasured] = useState<{ html: string; height: number } | null>(null);
  const calculatedHeight = measured && measured.html === html ? measured.height : null;

  const parsedMinHeight = typeof minHeight === 'number' ? `${minHeight}px` : minHeight;
  const parsedMaxHeight = typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight;

  const handleIframeLoad = () => {
    if (html && iframeRef.current && iframeRef.current.contentWindow) {
      try {
        const doc = iframeRef.current.contentWindow.document;
        if (doc && doc.body) {
          const contentHeight = Math.max(
            doc.body.scrollHeight,
            doc.documentElement.scrollHeight
          );
          if (contentHeight > 50) {
            setMeasured({ html, height: contentHeight + 24 });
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
    <div className={`${styles.viewerContainer} ${className}`}>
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
          srcDoc={html}
          title={title}
          // No allow-scripts: with allow-same-origin a script could reach the app.
          // Same-origin stays so the frame can be sized to its content.
          sandbox="allow-same-origin allow-popups"
          className={styles.iframe}
          onLoad={handleIframeLoad}
        />
      </div>
    </div>
  );
}
