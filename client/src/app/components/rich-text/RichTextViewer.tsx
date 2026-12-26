'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import type { JSONContent } from '@tiptap/react';
import { loadedRichTextContent, loadRichTextContent } from './loaders';
import styles from './rich-text.module.css';

const LazyRichTextContent = dynamic(loadRichTextContent, { ssr: false });

export interface RichTextViewerProps {
  content?: JSONContent | string | null;
  className?: string;
  fallbackText?: string;
  maxHeight?: string | number;
}

function parseViewerContent(content?: JSONContent | string | null): JSONContent | string | null {
  if (!content) return null;

  if (typeof content === 'object') {
    return content;
  }

  const trimmed = content.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && parsed.type === 'doc') {
        return parsed as JSONContent;
      }
    } catch {
      // Fall through to string
    }
  }

  return trimmed;
}

export function RichTextViewer({
  content,
  className = '',
  fallbackText = 'No content yet.',
  maxHeight,
}: RichTextViewerProps) {
  // Decided once, so text on screen isn't replaced when the code arrives
  const [RichTextContent] = useState(() => loadedRichTextContent() ?? LazyRichTextContent);
  const parsedContent = useMemo(
    () => parseViewerContent(content),
    [content]
  );

  if (!parsedContent) {
    return (
      <div className={`${styles.viewerContainer} ${className}`}>
        <p className={styles.viewerEmpty}>{fallbackText}</p>
      </div>
    );
  }

  return (
    <div
      className={`${styles.viewerContainer} ${className}`}
      style={
        maxHeight
          ? {
              maxHeight: typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight,
              overflowY: 'auto',
            }
          : undefined
      }
    >
      <div className={styles.editorProse}>
        <RichTextContent content={parsedContent} />
      </div>
    </div>
  );
}
