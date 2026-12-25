'use client';

import { useEffect } from 'react';
import {
  useEditor,
  EditorContent,
  type JSONContent,
} from '@tiptap/react';
import { richTextExtensions } from './extensions';

/** The part of RichTextViewer that needs the editor library, which it loads when there is content. */
export default function RichTextContent({ content }: { content: JSONContent | string }) {
  const editor = useEditor({
    extensions: richTextExtensions({ openLinks: true }),
    content,
    editable: false,
    immediatelyRender: false,
  });

  // Sync content if it changes dynamically
  useEffect(() => {
    if (editor) {
      editor.commands.setContent(content);
    }
  }, [editor, content]);

  return <EditorContent editor={editor} />;
}
