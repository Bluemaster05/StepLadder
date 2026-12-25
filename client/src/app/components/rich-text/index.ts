'use client';

import dynamic from 'next/dynamic';
import { loadRichTextEditor } from './loaders';

export const RichTextEditor = dynamic(loadRichTextEditor, { ssr: false });
export type { RichTextEditorProps } from './RichTextEditor';

export { RichTextViewer } from './RichTextViewer';
export type { RichTextViewerProps } from './RichTextViewer';

export { preloadRichText } from './loaders';

export type { JSONContent } from '@tiptap/react';
