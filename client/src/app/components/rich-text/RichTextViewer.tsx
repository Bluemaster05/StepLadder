'use client';

import React, { useMemo, useEffect } from 'react';
import {
  useEditor,
  EditorContent,
  type JSONContent,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Image } from '@tiptap/extension-image';

import styles from './rich-text.module.css';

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
  fallbackText = 'No content available.',
  maxHeight,
}: RichTextViewerProps) {
  const parsedContent = useMemo(
    () => parseViewerContent(content),
    [content]
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
      }),
      Underline,
      Link.configure({
        openOnClick: true,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      Image.configure({
        inline: false,
        allowBase64: true,
      }),
    ],
    content: parsedContent ?? undefined,
    editable: false,
    immediatelyRender: false,
  });

  // Sync content if it changes dynamically
  useEffect(() => {
    if (editor && parsedContent) {
      editor.commands.setContent(parsedContent);
    }
  }, [editor, parsedContent]);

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
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
