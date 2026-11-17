'use client';

import { RichTextViewer } from '@/app/components/rich-text';
import { HtmlViewer } from '@/app/components/html-viewer';
import type { ContentFormat } from './types';
import styles from './content-editor.module.css';

export interface ContentViewerProps {
  format: ContentFormat | null | undefined;
  content: string | null | undefined;
  fallbackText?: string;
}

/** Shows teacher-written text saved in any content format. */
export function ContentViewer({ format, content, fallbackText = 'Nothing written yet.' }: ContentViewerProps) {
  switch (format ?? 'RICH_TEXT') {
    case 'HTML':
      return <HtmlViewer html={content} fallbackText={fallbackText} minHeight="120px" />;
    case 'PLAIN_TEXT':
      return content?.trim() ? (
        <p className={styles.plainText}>{content}</p>
      ) : (
        <p className={styles.fallback}>{fallbackText}</p>
      );
    case 'RICH_TEXT':
      return <RichTextViewer content={content} fallbackText={fallbackText} />;
  }
}
