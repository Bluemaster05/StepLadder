'use client';

import React, { useState } from 'react';
import styles from './plain-text.module.css';

export interface PlainTextViewerProps {
  content?: string | null;
  fallbackText?: string;
  title?: string;
  className?: string;
  showCopyButton?: boolean;
}

export const PlainTextViewer: React.FC<PlainTextViewerProps> = ({
  content,
  fallbackText = 'No text content provided.',
  title = 'Plain Text',
  className,
  showCopyButton = true,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback or ignore
    }
  };

  const hasContent = Boolean(content && content.trim());

  return (
    <div className={`${styles.viewerContainer} ${className ?? ''}`}>
      <div className={styles.viewerHeader}>
        <span className={styles.viewerBadge}>{title}</span>
        {showCopyButton && hasContent && (
          <button
            type="button"
            className={styles.copyBtn}
            onClick={handleCopy}
            title="Copy text to clipboard"
          >
            {copied ? (
              <>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Copied</span>
              </>
            ) : (
              <>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>Copy</span>
              </>
            )}
          </button>
        )}
      </div>

      {hasContent ? (
        <pre className={styles.viewerPre}>{content}</pre>
      ) : (
        <div className={styles.emptyFallback}>{fallbackText}</div>
      )}
    </div>
  );
};
